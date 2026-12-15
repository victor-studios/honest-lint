import { basename, extname } from "node:path";
import { FrontmatterError, parseFrontmatter } from "./frontmatter.js";
import { analyzeMarkdown } from "./markdown.js";
import { countWords } from "./text.js";
import type { Doc, ResolvedConfig, Source } from "./types.js";

function sourceFromItem(item: unknown, line: number): Source {
  if (typeof item === "string") {
    const link = item.match(/^\[([^\]]*)\]\(\s*(\S+?)\s*\)$/);
    if (link) return { name: (link[1] as string).trim() || undefined, url: link[2] as string, line, from: "frontmatter" };
    const url = item.match(/[a-z][a-z0-9+.-]*:\/\/\S+/i);
    if (!url) return { url: "", name: item.trim(), line, from: "frontmatter" };
    const name = item
      .slice(0, url.index)
      .replace(/[\s:,–—-]+$/, "")
      .trim();
    return { url: url[0], name: name || undefined, line, from: "frontmatter" };
  }
  if (typeof item === "object" && item !== null) {
    const map = item as Record<string, unknown>;
    // "- Reuters: https://example.com/a" reads as a one-key map; the key is the name and the value the link.
    const entries = Object.entries(map);
    const [[onlyKey, onlyValue] = []] = entries.length === 1 ? [entries[0]] : [];
    if (onlyKey !== undefined && typeof onlyValue === "string" && /^[a-z][a-z0-9+.-]*:\/\//i.test(onlyValue.trim())) {
      return { url: onlyValue.trim(), name: onlyKey, line, from: "frontmatter" };
    }
    const url = [map.url, map.href, map.link].find((value) => typeof value === "string") as string | undefined;
    const name = [map.name, map.title, map.label, map.publisher].find((value) => typeof value === "string") as string | undefined;
    return { url: url?.trim() ?? "", name: name?.trim(), line, from: "frontmatter" };
  }
  return { url: "", name: String(item), line, from: "frontmatter" };
}

/** Parses one markdown file into the shape every rule works on. Never throws on bad content. */
export function parseDoc(path: string, raw: string, config: ResolvedConfig): Doc {
  const normalPath = path.replace(/\\/g, "/");
  let frontmatterError: Doc["frontmatterError"];
  let fm: ReturnType<typeof parseFrontmatter>;
  try {
    fm = parseFrontmatter(raw);
  } catch (error) {
    if (!(error instanceof FrontmatterError)) throw error;
    frontmatterError = { message: error.message, line: error.line };
    // Fall back to the text after the closing fence so the body rules still run.
    const text = raw.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
    const fence = text.startsWith("+++") ? "+++" : "---";
    const end = text.indexOf(`\n${fence}`, 3);
    const consumed = end === -1 ? "" : text.slice(0, text.indexOf("\n", end + 1) + 1 || text.length);
    fm = { data: {}, body: text.slice(consumed.length), bodyLine: consumed.split("\n").length, lines: {}, itemLines: {} };
  }

  let body = fm.body;
  if (/\.mdx$/i.test(normalPath)) {
    // ESM lines in MDX are code, not copy. Blank them and keep the line count.
    body = body.replace(/^(?:import|export)\s.*$/gm, (line) => " ".repeat(line.length));
  }
  const analysis = analyzeMarkdown(body, config.sources.sectionHeadings);

  const sources: Source[] = [];
  const seen = new Set<string>();
  const add = (source: Source) => {
    const key = source.url || `\0${source.name ?? ""}\0${source.line}`;
    if (seen.has(key)) return;
    seen.add(key);
    sources.push(source);
  };
  const field = fm.data[config.fields.sources];
  const fieldLine = fm.lines[config.fields.sources] ?? 1;
  if (Array.isArray(field)) {
    const lines = fm.itemLines[config.fields.sources] ?? [];
    for (const [index, item] of field.entries()) add(sourceFromItem(item, lines[index] ?? fieldLine));
  } else if (typeof field === "string" && field.trim()) add(sourceFromItem(field, fieldLine));
  for (const link of analysis.sourceLinks) add({ url: link.url, name: link.name, line: fm.bodyLine + link.line, from: "body" });

  const lineStarts = [0];
  for (let i = 0; i < body.length; i += 1) if (body[i] === "\n") lineStarts.push(i + 1);
  const lineAt = (offset: number): number => {
    let low = 0;
    let high = lineStarts.length - 1;
    while (low < high) {
      const mid = (low + high + 1) >> 1;
      if ((lineStarts[mid] as number) <= offset) low = mid;
      else high = mid - 1;
    }
    return fm.bodyLine + low;
  };

  const slugField = fm.data[config.fields.slug];
  const formatField = fm.data[config.fields.format];
  const doc: Doc = {
    path: normalPath,
    slug: typeof slugField === "string" && slugField.trim() ? slugField.trim() : basename(normalPath, extname(normalPath)),
    format: typeof formatField === "string" && formatField.trim() ? formatField.trim() : config.defaultFormat,
    data: fm.data,
    raw,
    body,
    bodyLine: fm.bodyLine,
    text: analysis.text,
    prose: analysis.prose,
    copy: analysis.copy,
    words: countWords(analysis.text),
    headings: analysis.headings.map((heading) => ({ ...heading, line: fm.bodyLine + heading.line })),
    hasTable: analysis.hasTable,
    sources,
    fieldLine: (name) => fm.lines[name] ?? 1,
    lineAt,
  };
  if (frontmatterError) doc.frontmatterError = frontmatterError;
  return doc;
}
