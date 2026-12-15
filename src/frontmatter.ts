/**
 * A small reader for the YAML that front matter actually uses: scalars, quoted strings,
 * inline lists, block lists, lists of maps, one level of nested maps, and block scalars.
 * It is not a full YAML parser. Anchors, tags, multi-document files and flow maps are not supported.
 */

export class FrontmatterError extends Error {
  /** 1-based line in the file. */
  readonly line: number;
  constructor(message: string, line: number) {
    super(message);
    this.name = "FrontmatterError";
    this.line = line;
  }
}

export interface Frontmatter {
  data: Record<string, unknown>;
  /** Markdown after the closing `---`. */
  body: string;
  /** 1-based line of the first body line. */
  bodyLine: number;
  /** 1-based line of each top-level field. */
  lines: Record<string, number>;
  /** 1-based line of each item of a top-level list, by field. */
  itemLines: Record<string, number[]>;
}

function scalar(raw: string): unknown {
  let text = raw.trim();
  // A quoted value may be followed by a comment: `title: "Hello" # draft`.
  const commented = text.match(/^("(?:\\.|[^"\\])*"|'(?:''|[^'])*')\s+#.*$/);
  if (commented) text = commented[1] as string;
  if (text.startsWith('"') && text.endsWith('"') && text.length >= 2) {
    return text.slice(1, -1).replace(/\\(["\\nt])/g, (_, char: string) => (char === "n" ? "\n" : char === "t" ? "\t" : char));
  }
  if (text.startsWith("'") && text.endsWith("'") && text.length >= 2) return text.slice(1, -1).replace(/''/g, "'");
  // A trailing comment needs a space before the #, so URLs with fragments survive.
  const plain = text.replace(/\s+#.*$/, "");
  if (plain === "" || plain === "~" || plain === "null") return null;
  if (plain === "true") return true;
  if (plain === "false") return false;
  if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(plain)) return Number(plain);
  return plain;
}

function inlineList(text: string): unknown[] {
  const inner = text.trim().slice(1, -1).trim();
  if (!inner) return [];
  // Commas inside quotes (a URL query, a title) are part of the item.
  return (inner.match(/"(?:\\.|[^"\\])*"|'(?:''|[^'])*'|[^,]+/g) ?? []).map((item) => scalar(item)).filter((item) => item !== null);
}

function value(raw: string): unknown {
  const text = raw.trim();
  if (text.startsWith("[") && text.replace(/\s+#.*$/, "").endsWith("]")) return inlineList(text.replace(/\s+#.*$/, ""));
  return scalar(text);
}

const indentOf = (line: string): number => line.length - line.trimStart().length;
const KEY = /^([A-Za-z_][\w.-]*)\s*:(?:\s+(.*)|\s*)$/;

/** Splits a file into front matter and body. A file with no front matter returns empty data. */
export function parseFrontmatter(source: string): Frontmatter {
  const text = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const match = text.match(/^---[ \t]*\n(?:([\s\S]*?)\n)?---[ \t]*(?:\n|$)/);
  if (!match) return { data: {}, body: text, bodyLine: 1, lines: {}, itemLines: {} };

  const block = match[1] ?? "";
  const lines = block === "" ? [] : block.split("\n");
  const data: Record<string, unknown> = {};
  const fieldLines: Record<string, number> = {};
  const itemLines: Record<string, number[]> = {};
  const fileLine = (index: number) => index + 2;
  const blank = (line: string | undefined) => line === undefined || !line.trim() || /^\s*#/.test(line);

  let i = 0;
  while (i < lines.length) {
    const line = lines[i] as string;
    if (blank(line)) {
      i += 1;
      continue;
    }
    if (indentOf(line) > 0) throw new FrontmatterError(`unexpected indented line: ${line.trim()}`, fileLine(i));
    const field = line.match(KEY);
    if (!field) throw new FrontmatterError(`not a "key: value" line: ${line.trim()}`, fileLine(i));
    const key = field[1] as string;
    const rest = (field[2] ?? "").trim();
    if (key in data) throw new FrontmatterError(`duplicate field ${key}`, fileLine(i));
    fieldLines[key] = fileLine(i);
    i += 1;

    if (/^[|>][+-]?$/.test(rest)) {
      // Block scalar: | keeps line breaks, > folds them into spaces.
      const parts: string[] = [];
      while (i < lines.length && (blank(lines[i]) || indentOf(lines[i] as string) > 0)) {
        parts.push((lines[i] as string).trim());
        i += 1;
      }
      data[key] = rest.startsWith("|") ? parts.join("\n").trim() : parts.join(" ").replace(/\s+/g, " ").trim();
      continue;
    }
    if (rest !== "" && !rest.startsWith("#")) {
      data[key] = value(rest);
      continue;
    }

    // Nothing after the colon: a block list, a nested map, or an empty value.
    let next = i;
    while (next < lines.length && blank(lines[next])) next += 1;
    const first = lines[next];
    if (first === undefined || (indentOf(first) === 0 && !/^-\s/.test(first))) {
      data[key] = null;
      continue;
    }
    i = next;
    if (/^\s*-(\s|$)/.test(first)) {
      const items: unknown[] = [];
      const positions: number[] = [];
      const listIndent = indentOf(first);
      while (i < lines.length) {
        const current = lines[i] as string;
        if (blank(current)) {
          i += 1;
          continue;
        }
        if (indentOf(current) < listIndent || (indentOf(current) === listIndent && !/^\s*-(\s|$)/.test(current))) break;
        if (indentOf(current) > listIndent) throw new FrontmatterError(`unexpected indented line: ${current.trim()}`, fileLine(i));
        const content = current.trim().replace(/^-\s*/, "");
        positions.push(fileLine(i));
        i += 1;
        const pair = content.match(KEY);
        // "- https://example.com" looks like key: value to a naive reader; a URL scheme is not a key.
        if (pair && !/^[A-Za-z][A-Za-z0-9+.-]*:\/\//.test(content)) {
          const map: Record<string, unknown> = { [pair[1] as string]: value(pair[2] ?? "") };
          while (i < lines.length) {
            const more = lines[i] as string;
            if (blank(more)) {
              i += 1;
              continue;
            }
            if (indentOf(more) <= listIndent) break;
            const inner = more.trim().match(KEY);
            if (!inner) throw new FrontmatterError(`not a "key: value" line: ${more.trim()}`, fileLine(i));
            map[inner[1] as string] = value(inner[2] ?? "");
            i += 1;
          }
          items.push(map);
        } else {
          items.push(scalar(content));
        }
      }
      data[key] = items;
      itemLines[key] = positions;
      continue;
    }
    const map: Record<string, unknown> = {};
    while (i < lines.length) {
      const current = lines[i] as string;
      if (blank(current)) {
        i += 1;
        continue;
      }
      if (indentOf(current) === 0) break;
      const inner = current.trim().match(KEY);
      if (!inner) throw new FrontmatterError(`not a "key: value" line: ${current.trim()}`, fileLine(i));
      map[inner[1] as string] = value(inner[2] ?? "");
      i += 1;
    }
    data[key] = map;
  }

  const consumed = match[0];
  const bodyLine = consumed.split("\n").length;
  return { data, body: text.slice(consumed.length), bodyLine, lines: fieldLines, itemLines };
}
