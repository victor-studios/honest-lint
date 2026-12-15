/**
 * A small reader for the YAML that front matter actually uses: scalars, quoted strings,
 * inline lists, block lists, lists of maps, one level of nested maps, and block scalars.
 * It is not a full YAML parser. Anchors, tags, multi-document files and flow maps are not supported.
 *
 * TOML front matter between `+++` lines (Hugo, Zola) is read too, for the common subset: top-level
 * `key = value` with strings, numbers, booleans, dates and arrays. Tables, inline tables and dotted
 * keys are reported as unsupported.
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
  const toml = text.match(/^\+\+\+[ \t]*\n(?:([\s\S]*?)\n)?\+\+\+[ \t]*(?:\n|$)/);
  if (toml) {
    const consumed = toml[0];
    return { ...parseToml(toml[1] ?? "", 2), body: text.slice(consumed.length), bodyLine: consumed.split("\n").length };
  }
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

const TOML_BARE_KEY = /^[A-Za-z0-9_-]+/;
const TOML_DATE = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?)?$/i;
const TOML_TIME = /^\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/;
const TOML_INTEGER = /^[+-]?(?:0|[1-9](?:_?\d)*)$/;
const TOML_RADIX = /^0(?:x[0-9A-Fa-f](?:_?[0-9A-Fa-f])*|o[0-7](?:_?[0-7])*|b[01](?:_?[01])*)$/;
const TOML_FLOAT = /^[+-]?(?:0|[1-9](?:_?\d)*)(?:\.\d(?:_?\d)*)?(?:[eE][+-]?\d(?:_?\d)*)?$/;
const TOML_ESCAPES: Record<string, string> = { b: "\b", t: "\t", n: "\n", f: "\f", r: "\r", '"': '"', "\\": "\\" };

/**
 * Reads the common subset of TOML used in front matter. Dates and times are kept as the text
 * written, as the YAML reader does. `firstLine` is the file line of the block's first line.
 */
function parseToml(block: string, firstLine: number): Pick<Frontmatter, "data" | "lines" | "itemLines"> {
  const data: Record<string, unknown> = {};
  const fieldLines: Record<string, number> = {};
  const itemLines: Record<string, number[]> = {};
  let pos = 0;
  const lineAt = (at: number): number => {
    let line = firstLine;
    for (let i = 0; i < at && i < block.length; i += 1) if (block[i] === "\n") line += 1;
    return line;
  };
  const fail = (message: string, at = pos): never => {
    throw new FrontmatterError(message, lineAt(at));
  };
  const lineText = (at: number): string => {
    const start = block.lastIndexOf("\n", at - 1) + 1;
    const end = block.indexOf("\n", at);
    return block.slice(start, end === -1 ? block.length : end).trim();
  };
  const skipSpaces = (): void => {
    while (pos < block.length && (block[pos] === " " || block[pos] === "\t")) pos += 1;
  };
  const skipComment = (): void => {
    if (block[pos] === "#") while (pos < block.length && block[pos] !== "\n") pos += 1;
  };
  /** Spaces, comments and line breaks, as allowed between the items of an array. */
  const skipBlank = (): void => {
    for (;;) {
      skipSpaces();
      skipComment();
      if (block[pos] !== "\n") return;
      pos += 1;
    }
  };

  const basicString = (multiline: boolean): string => {
    const close = multiline ? '"""' : '"';
    pos += close.length;
    if (multiline && block[pos] === "\n") pos += 1;
    let out = "";
    for (;;) {
      if (pos >= block.length || (!multiline && block[pos] === "\n")) fail("a string is not closed");
      if (block.startsWith(close, pos)) {
        pos += close.length;
        return out;
      }
      const char = block[pos] as string;
      if (char !== "\\") {
        out += char;
        pos += 1;
        continue;
      }
      const next = block[pos + 1] ?? "";
      if (multiline && /[ \t\n]/.test(next) && /^\\[ \t]*\n/.test(block.slice(pos))) {
        // A backslash at the end of a line joins it to the next non-blank text.
        pos += 1;
        while (pos < block.length && /[ \t\n]/.test(block[pos] as string)) pos += 1;
        continue;
      }
      if (next === "u" || next === "U") {
        const size = next === "u" ? 4 : 8;
        const hex = block.slice(pos + 2, pos + 2 + size);
        if (!new RegExp(`^[0-9A-Fa-f]{${size}}$`).test(hex)) fail(`bad escape \\${next}${hex}`);
        out += String.fromCodePoint(Number.parseInt(hex, 16));
        pos += 2 + size;
        continue;
      }
      const escaped = TOML_ESCAPES[next];
      if (escaped === undefined) fail(`bad escape \\${next}`);
      out += escaped;
      pos += 2;
    }
  };

  const literalString = (multiline: boolean): string => {
    const close = multiline ? "'''" : "'";
    pos += close.length;
    if (multiline && block[pos] === "\n") pos += 1;
    const end = block.indexOf(close, pos);
    if (end === -1 || (!multiline && block.slice(pos, end).includes("\n"))) fail("a string is not closed");
    const out = block.slice(pos, end);
    pos = end + close.length;
    return out;
  };

  const bareValue = (): unknown => {
    const start = pos;
    while (pos < block.length && !/[\s,\]#]/.test(block[pos] as string)) pos += 1;
    let token = block.slice(start, pos);
    // A date and a time may be separated by a space: 2026-06-01 09:30:00Z.
    if (/^\d{4}-\d{2}-\d{2}$/.test(token) && /^ \d{2}:/.test(block.slice(pos))) {
      pos += 1;
      while (pos < block.length && !/[\s,\]#]/.test(block[pos] as string)) pos += 1;
      token = block.slice(start, pos);
    }
    if (token === "true") return true;
    if (token === "false") return false;
    if (TOML_DATE.test(token) || TOML_TIME.test(token)) return token;
    if (TOML_RADIX.test(token)) {
      const radix = token[1] === "x" ? 16 : token[1] === "o" ? 8 : 2;
      return Number.parseInt(token.slice(2).replace(/_/g, ""), radix);
    }
    if (TOML_INTEGER.test(token) || TOML_FLOAT.test(token)) return Number(token.replace(/_/g, ""));
    if (/^[+-]?(?:inf|nan)$/.test(token)) return token.endsWith("nan") ? Number.NaN : token.startsWith("-") ? -Infinity : Infinity;
    return fail(token ? `not a TOML value: ${token}` : `a value is missing: ${lineText(start)}`, start);
  };

  const parseValue = (positions?: number[]): unknown => {
    if (block.startsWith('"""', pos)) return basicString(true);
    if (block.startsWith("'''", pos)) return literalString(true);
    if (block[pos] === '"') return basicString(false);
    if (block[pos] === "'") return literalString(false);
    if (block[pos] === "{") return fail("inline tables ({ ... }) in TOML front matter are not supported");
    if (block[pos] !== "[") return bareValue();
    pos += 1;
    const items: unknown[] = [];
    for (;;) {
      skipBlank();
      if (pos >= block.length) fail("an array is not closed");
      if (block[pos] === "]") {
        pos += 1;
        return items;
      }
      positions?.push(lineAt(pos));
      items.push(parseValue());
      skipBlank();
      if (block[pos] === ",") pos += 1;
      else if (block[pos] !== "]") fail("expected , or ] in an array");
    }
  };

  for (;;) {
    skipBlank();
    if (pos >= block.length) break;
    const start = pos;
    if (block[pos] === "[") {
      fail(`TOML tables are not supported in front matter yet: ${lineText(start)}. Move the fields to the top level.`);
    }
    let key: string;
    if (block[pos] === '"') key = basicString(false);
    else if (block[pos] === "'") key = literalString(false);
    else {
      const bare = block.slice(pos).match(TOML_BARE_KEY);
      if (!bare) fail(`not a "key = value" line: ${lineText(start)}`);
      key = (bare as RegExpMatchArray)[0];
      pos += key.length;
    }
    skipSpaces();
    if (block[pos] === ".") fail(`dotted keys are not supported in front matter yet: ${lineText(start)}`);
    if (block[pos] !== "=") fail(`not a "key = value" line: ${lineText(start)}`);
    pos += 1;
    skipSpaces();
    if (key in data) fail(`duplicate field ${key}`, start);
    fieldLines[key] = lineAt(start);
    const positions: number[] = [];
    const parsed = parseValue(positions);
    data[key] = parsed;
    if (Array.isArray(parsed)) itemLines[key] = positions;
    skipSpaces();
    skipComment();
    if (pos < block.length && block[pos] !== "\n") fail(`unexpected text after the value of ${key}: ${lineText(pos)}`);
  }
  return { data, lines: fieldLines, itemLines };
}
