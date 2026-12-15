import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { lintText } from "../src/engine.js";
import type { Config, Finding } from "../src/types.js";

export const NOW = new Date("2026-06-15T12:00:00Z");

export const words = (count: number, word = "word"): string => `${word} `.repeat(count).trim();

export const THREE_SOURCES = ["https://example.org/a", "https://example.net/b", "https://example.com/c"];

export interface PostOptions {
  title?: string | null;
  description?: string | null;
  date?: string | null;
  format?: string;
  sources?: string[];
  /** Extra front matter lines, written as given. */
  front?: string;
  body?: string;
}

/** A markdown file that passes every default rule unless an option breaks it. */
export function post(options: PostOptions = {}): string {
  const {
    title = "A sample post",
    description = "What the sample post covers, and the sources it is based on.",
    date = "2026-06-01",
    format,
    sources = THREE_SOURCES,
    front = "",
    body = words(900),
  } = options;
  const lines = ["---"];
  if (title !== null) lines.push(`title: "${title}"`);
  if (description !== null) lines.push(`description: "${description}"`);
  if (date !== null) lines.push(`date: ${date}`);
  if (format) lines.push(`format: ${format}`);
  if (sources.length > 0) lines.push("sources:", ...sources.map((url) => `  - ${url}`));
  if (front) lines.push(front.trimEnd());
  lines.push("---", "", body, "");
  return lines.join("\n");
}

/** Lints one file and returns its findings, optionally for one rule only. */
export function findings(content: string, options: { rule?: string; config?: Config; path?: string; now?: Date } = {}): Finding[] {
  const result = lintText(content, { path: options.path ?? "content/sample-post.md", config: options.config, now: options.now ?? NOW });
  return options.rule ? result.findings.filter((finding) => finding.ruleId === options.rule) : result.findings;
}

export const messages = (content: string, options: Parameters<typeof findings>[1] = {}): string[] =>
  findings(content, options).map((finding) => finding.message);

const dirs: string[] = [];

/** Writes files into a fresh temp folder and returns its path. Call `cleanup()` in afterEach. */
export function tempProject(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "honest-lint-"));
  dirs.push(dir);
  for (const [name, body] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), body);
  }
  return dir;
}

export function cleanup(): void {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
}
