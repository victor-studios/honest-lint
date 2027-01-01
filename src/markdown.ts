/**
 * A small markdown reader. It does not render HTML: it works out what a reader would see
 * (plain text, headings, tables) and where the Sources section is.
 */

export type Block =
  | { kind: "heading"; level: number; text: string; line: number }
  | { kind: "paragraph" | "code"; text: string; line: number }
  | { kind: "list"; items: string[]; line: number }
  | { kind: "quote"; blocks: Block[]; line: number }
  | { kind: "table"; headers: string[]; rows: string[][]; line: number }
  | { kind: "rule"; line: number };

const INLINE =
  /(`+)([^\n]+?)\1|!?\[([^\]\n]*)\]\(([^\s()<>]*(?:\([^\s()<>]*\)[^\s()<>]*)*)(?:\s+"[^"]*")?\)|<(https?:\/\/[^\s<>]+)>|\b(https?:\/\/[^\s<>"\]]+)|(?<!\w)\*\*\*(\S.*?\S|\S)\*\*\*|\*\*(\S.*?\S|\S)\*\*|__(\S.*?\S|\S)__|\*(\S[^*]*?)(?<!\s)\*|(?<!\w)_(\S[^_]*?)(?<!\s)_(?!\w)/g;

/** Inline markdown as plain text: link labels are kept, destinations and emphasis marks are dropped. */
export function plainInline(text: string): string {
  let output = "";
  let end = 0;
  for (const match of text.matchAll(INLINE)) {
    const [token, code, codeText, label, link, autolink, bareUrl, both, bold, underscore, italic, slanted] = match;
    output += text.slice(end, match.index);
    end = match.index + token.length;
    if (code) output += codeText;
    else if (link !== undefined) output += label && !token.startsWith("!") ? plainInline(label) : "";
    else if (autolink || bareUrl) output += autolink ?? bareUrl;
    else output += plainInline((both ?? bold ?? underscore ?? italic ?? slanted) as string);
  }
  return output + text.slice(end);
}

const blankOut = (text: string): string => text.replace(/[^\n]/g, " ");

const HEADING = /^ {0,3}(#{1,6})\s+(.+?)(?:\s+#+)?\s*$/;
const FENCE = /^ {0,3}(`{3,}|~{3,})[ \t]*([^\s`~]*)?.*$/;
const LIST = /^ {0,3}([-+*]|\d{1,9}[.)])\s+(.*)$/;
const QUOTE = /^ {0,3}> ?/;
const RULE = /^ {0,3}(?:(?:-\s*){3,}|(?:\*\s*){3,}|(?:_\s*){3,})$/;

/** The line under a heading written as `Title` with `=====` or `-----` below it. */
const UNDERLINE = /^ {0,3}(=+|-+)\s*$/;
/** A code fence inside a list item: indented with the item's text, or right after its marker. */
const DEEP_FENCE = /^(?: {4,}| {0,3}\t\s*|\s*(?:[-+*]|\d{1,9}[.)])\s+)(`{3,}|~{3,})[^`]*$/;

const matchesAny = (line: string, patterns: readonly RegExp[]): boolean => patterns.some((pattern) => pattern.test(line));

interface UnderlinedHeading {
  level: number;
  text: string;
  /** Index of the underline. */
  end: number;
}

/** The underlined heading whose text starts at `index`, if there is one. The text may take several lines. */
function underlinedHeadingAt(lines: readonly string[], index: number): UnderlinedHeading | null {
  const text: string[] = [];
  for (let end = index; end < lines.length; end += 1) {
    const line = lines[end] as string;
    const mark = text.length ? line.match(UNDERLINE) : null;
    if (mark) return { level: (mark[1] as string).startsWith("=") ? 1 : 2, text: text.join(" "), end };
    if (!line.trim() || matchesAny(line, [HEADING, FENCE, LIST, QUOTE, RULE]) || isTable(line, lines[end + 1])) return null;
    text.push(line.trim());
  }
  return null;
}

/** All underlined headings by the line they start on. Text that goes on from the line before does not start one. */
function underlinedHeadings(lines: readonly string[]): Map<number, UnderlinedHeading> {
  const found = new Map<number, UnderlinedHeading>();
  let open = false; // the line before is text that this line would go on from
  let inList = false;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] as string;
    const fence = line.match(FENCE)?.[1];
    if (/^\S/.test(line) && (!open || matchesAny(line, [HEADING, FENCE, RULE]))) inList = false;
    if (!line.trim()) open = false;
    else if (fence) {
      const close = new RegExp(`^ {0,3}${fence[0]}{${fence.length},}\\s*$`);
      i += 1;
      while (i < lines.length && !close.test(lines[i] as string)) i += 1;
      open = false;
    } else if (matchesAny(line, [HEADING, RULE])) open = false;
    else if (matchesAny(line, [LIST, QUOTE, /^\s*(?:[-+*]|\d{1,9}[.)])\s*$/])) {
      inList = !QUOTE.test(line);
      let content = line;
      for (let inner = ""; inner !== content; ) {
        inner = content;
        content = content.replace(/^\s*(?:> ?|(?:[-+*]|\d{1,9}[.)])(?:\s+|$))/, "");
      }
      open = content.trim() !== "" && !matchesAny(content, [HEADING, FENCE, RULE]);
    } else if (!open) {
      const indented = !/^ {0,3}\S/.test(line);
      const heading = indented ? null : underlinedHeadingAt(lines, i);
      if (heading) {
        found.set(i, heading);
        i = heading.end;
      } else open = !indented || inList;
    }
  }
  return found;
}

/** Empties code fenced inside list items. The code ends at its closing fence, or where the list does. */
function withoutDeepCode(lines: readonly string[]): string[] {
  const out = [...lines];
  let fence: RegExp | null = null;
  let close: RegExp | null = null;
  for (const [index, line] of lines.entries()) {
    if (fence) {
      if (fence.test(line)) fence = null;
      continue;
    }
    if (close && /^\S/.test(line)) close = null;
    if (close) {
      if (close.test(line)) close = null;
      out[index] = blankOut(line);
      continue;
    }
    const top = line.match(FENCE);
    const deep = line.match(DEEP_FENCE);
    const mark = (top?.[1] ?? deep?.[1]) as string | undefined;
    if (!mark) continue;
    const end = `${mark[0]}{${mark.length},}\\s*$`;
    if (top) fence = new RegExp(`^ {0,3}${end}`);
    else {
      close = new RegExp(`^\\s*${end}`);
      out[index] = blankOut(line);
    }
  }
  return out;
}

const cells = (line: string): string[] =>
  line
    .trim()
    .replace(/^\||(?<!\\)\|$/g, "")
    .split(/(?<!\\)\|/)
    .map((part) => part.trim().replace(/\\\|/g, "|"));

function isTable(line: string, next: string | undefined): boolean {
  if (!line.includes("|") || !next?.includes("|")) return false;
  const headers = cells(line);
  const separator = cells(next);
  return separator.length === headers.length && separator.every((cell) => /^:?-{3,}:?$/.test(cell));
}

/** Splits markdown lines into blocks. `offset` is the 0-based index of the first line. */
export function parseBlocks(lines: readonly string[], offset = 0): Block[] {
  const blocks: Block[] = [];
  const underlinedAt = underlinedHeadings(lines);
  let i = 0;
  const at = (index: number): string => lines[index] as string;
  while (i < lines.length) {
    const start = i;
    const line = at(i++);
    if (!line.trim()) continue;
    const lineNo = offset + start;
    const marker = line.match(FENCE);
    const title = line.match(HEADING);
    const item = line.match(LIST);
    const underlined = underlinedAt.get(start);
    if (marker) {
      const fence = marker[1] as string;
      const close = new RegExp(`^ {0,3}${fence[0] === "`" ? "`" : "~"}{${fence.length},}\\s*$`);
      const code: string[] = [];
      while (i < lines.length && !close.test(at(i))) code.push(at(i++));
      if (i < lines.length) i++;
      blocks.push({ kind: "code", text: code.join("\n"), line: lineNo });
    } else if (title) {
      blocks.push({ kind: "heading", level: (title[1] as string).length, text: title[2] as string, line: lineNo });
    } else if (underlined) {
      blocks.push({ kind: "heading", level: underlined.level, text: underlined.text, line: lineNo });
      i = underlined.end + 1;
    } else if (RULE.test(line)) {
      blocks.push({ kind: "rule", line: lineNo });
    } else if (QUOTE.test(line)) {
      const quoted = [line.replace(QUOTE, "")];
      while (i < lines.length && QUOTE.test(at(i))) quoted.push(at(i++).replace(QUOTE, ""));
      blocks.push({ kind: "quote", blocks: parseBlocks(quoted, lineNo), line: lineNo });
    } else if (item) {
      const ordered = /^\d/.test(item[1] as string);
      const items = [item[2] as string];
      while (i < lines.length && !RULE.test(at(i))) {
        const next = at(i).match(LIST);
        if (!next || /^\d/.test(next[1] as string) !== ordered) break;
        items.push(next[2] as string);
        i++;
      }
      blocks.push({ kind: "list", items, line: lineNo });
    } else if (isTable(line, lines[i])) {
      const headers = cells(line);
      const rows: string[][] = [];
      i++;
      while (i < lines.length && at(i).includes("|") && at(i).trim()) rows.push(cells(at(i++)));
      blocks.push({ kind: "table", headers, rows, line: lineNo });
    } else {
      const paragraph = [line.trim()];
      while (
        i < lines.length &&
        at(i).trim() &&
        !underlinedAt.has(i) &&
        !HEADING.test(at(i)) &&
        !FENCE.test(at(i)) &&
        !RULE.test(at(i)) &&
        !LIST.test(at(i)) &&
        !QUOTE.test(at(i)) &&
        !isTable(at(i), lines[i + 1])
      ) {
        paragraph.push(at(i++).trim());
      }
      blocks.push({ kind: "paragraph", text: paragraph.join(" "), line: lineNo });
    }
  }
  return blocks;
}

function blockText(block: Block): string {
  switch (block.kind) {
    case "heading":
    case "paragraph":
      return plainInline(block.text);
    case "code":
      return block.text;
    case "list":
      return block.items.map(plainInline).join(" ");
    case "quote":
      return block.blocks.map(blockText).join(" ");
    case "table":
      return [...block.headers, ...block.rows.flat()].map(plainInline).join(" ");
    case "rule":
      return "";
  }
}

/** True when the markdown has a table that renders as one. A raw HTML `<table>` does not count. */
export function hasRenderedTable(markdown: string): boolean {
  const contains = (blocks: Block[]): boolean =>
    blocks.some((block) => block.kind === "table" || (block.kind === "quote" && contains(block.blocks)));
  return contains(parseBlocks(markdown.split(/\r?\n/)));
}

export interface BodyLink {
  url: string;
  name?: string;
  /** 0-based line in the body. */
  line: number;
}

export interface Analysis {
  /** Plain text a reader sees, without code blocks or the Sources section. */
  text: string;
  /** Same length as the input; code, URLs, quotes, comments and the Sources section are spaces. */
  prose: string;
  /** Same length as the input; only code blocks, comments, URLs and the Sources section are spaces. */
  copy: string;
  headings: { level: number; text: string; line: number }[];
  hasTable: boolean;
  /** Links found under a Sources or References heading. */
  sourceLinks: BodyLink[];
}

function linksIn(line: string, lineNo: number): BodyLink[] {
  const links: BodyLink[] = [];
  const pattern =
    /\[([^\]\n]*)\]\(\s*<?([^\s)>]+)>?(?:\s+"[^"]*")?\s*\)|<((?:https?|ftp):\/\/[^\s<>]+)>|\b((?:https?|ftp):\/\/[^\s<>"\])]+)/g;
  for (const match of line.matchAll(pattern)) {
    const url = (match[2] ?? match[3] ?? match[4] ?? "").replace(/[.,;:!?]+$/, "");
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) continue;
    const before = line
      .slice(0, match.index)
      .replace(/^\s*(?:[-+*]|\d+[.)])\s+/, "")
      .replace(/[\s:,–—-]+$/, "")
      .trim();
    const name = plainInline(match[1] || before).trim();
    links.push(name ? { url, name, line: lineNo } : { url, line: lineNo });
  }
  return links;
}

/** Reads a markdown body once and returns everything the rules need. */
export function analyzeMarkdown(body: string, sectionHeadings: readonly string[] = ["sources", "references"]): Analysis {
  const lines = withoutDeepCode(body.split("\n"));
  const isSourcesHeading = (text: string) => sectionHeadings.includes(plainInline(text).trim().replace(/:$/, "").toLowerCase());

  // Pass 1: find fenced code and the Sources section, line by line.
  const masked: string[] = [];
  const inSourcesLine: boolean[] = [];
  const sourceLinks: BodyLink[] = [];
  let fence: RegExp | null = null;
  let sourcesLevel = 0;
  const underlinedAt = underlinedHeadings(lines);
  let headingEnd = -1;
  for (const [index, line] of lines.entries()) {
    if (fence) {
      if (fence.test(line)) fence = null;
      masked.push(blankOut(line));
      inSourcesLine.push(sourcesLevel > 0);
      continue;
    }
    const marker = line.match(FENCE);
    if (marker) {
      const mark = marker[1] as string;
      fence = new RegExp(`^ {0,3}${mark[0] === "`" ? "`" : "~"}{${mark.length},}\\s*$`);
      masked.push(blankOut(line));
      inSourcesLine.push(sourcesLevel > 0);
      continue;
    }
    const title = line.match(HEADING);
    const heading = title ? { level: (title[1] as string).length, text: title[2] as string, end: index } : underlinedAt.get(index);
    if (heading) {
      const { level, text } = heading;
      headingEnd = heading.end;
      if (sourcesLevel > 0 && level <= sourcesLevel) sourcesLevel = 0;
      if (sourcesLevel === 0 && isSourcesHeading(text)) sourcesLevel = level;
    }
    const inSources = sourcesLevel > 0;
    inSourcesLine.push(inSources);
    if (inSources) {
      if (index > headingEnd) sourceLinks.push(...linksIn(line, index));
      masked.push(blankOut(line));
    } else masked.push(line);
  }

  // Pass 2: blank what is not the writer's own prose, keeping every offset.
  const blank = (match: string) => blankOut(match);
  const copy = masked
    .join("\n")
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/<!--[\s\S]*?-->/g, blank)
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, blank)
    .replace(/\]\([^)\n]*\)/g, blank)
    .replace(/https?:\/\/[^\s<>"`]+/gi, blank);
  const prose = copy.replace(/(`+)[^`\n]+?\1/g, blank).replace(/"[^"\n]*"/g, blank);

  // Pass 3: blocks, for the reader's text, headings and tables.
  const visible = lines.map((line, index) => (inSourcesLine[index] ? "" : line));
  const blocks = parseBlocks(visible);
  const headings: Analysis["headings"] = [];
  const parts: string[] = [];
  let hasTable = false;
  const walk = (list: Block[]) => {
    for (const block of list) {
      if (block.kind === "heading") headings.push({ level: block.level, text: plainInline(block.text), line: block.line });
      if (block.kind === "table") hasTable = true;
      if (block.kind === "quote") walk(block.blocks);
    }
  };
  walk(blocks);
  for (const block of blocks) if (block.kind !== "code") parts.push(blockText(block));
  const text = parts
    .join(" ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, " ");

  return { text, prose, copy, headings, hasTable, sourceLinks };
}
