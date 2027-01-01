/**
 * A small reader for the YAML that front matter actually uses: scalars, quoted strings, lists and
 * maps in block form or inline, values that wrap onto more lines, and block scalars.
 * It is not a full YAML parser. Anchors, tags and multi-document files are not supported.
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
    return text
      .slice(1, -1)
      .replace(/\\(?:x([\dA-Fa-f]{2})|u([\dA-Fa-f]{4})|(["\\/ nt]))/g, (_, two?: string, four?: string, char?: string) => {
        const hex = two ?? four;
        if (hex) return String.fromCharCode(Number.parseInt(hex, 16));
        return char === "n" ? "\n" : char === "t" ? "\t" : (char as string);
      });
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

const QUOTED = /^(?:"(?:\\[\s\S]|[^"\\])*"|'(?:''|[^'])*'(?!'))/;
/** `[Name](https://example.com)`: not YAML, but people write sources this way. */
const MARKDOWN_LINK = /^\[[^\]]*\]\([^)]*\)/;
const indentOf = (line: string): number => line.length - line.trimStart().length;
const KEY = /^([A-Za-z_][\w.:-]*|"[^"\\]*"|'[^']*')\s*:(?:\s+(.*)|\s*)$/;
const ITEM = /^-(?:\s+|$)/;
const BLOCK_SCALAR = /^[|>](?:[+-]?[1-9]?|[1-9][+-])(?:\s+#.*)?$/;

/** An inline list or map that starts at `text[0]`, and where it ends. Null when it is not closed. */
function readInline(text: string): { value: unknown; end: number } | null {
  let pos = 0;
  const skip = (): void => {
    while (pos < text.length && (/\s/.test(text[pos] as string) || (text[pos] === "#" && /\s/.test(text[pos - 1] ?? " ")))) {
      if (text[pos] !== "#") pos += 1;
      else while (pos < text.length && text[pos] !== "\n") pos += 1;
    }
  };
  /** A list, a map or a scalar. A character in `stop` ends a scalar that has no quotes. */
  const read = (stop: string, isKey = false): unknown => {
    const open = text[pos];
    if (open === "[" || open === "{") {
      pos += 1;
      const close = open === "[" ? "]" : "}";
      const items: unknown[] = [];
      const map: Record<string, unknown> = {};
      for (;;) {
        skip();
        if (pos >= text.length) return undefined;
        if (text[pos] === close) {
          pos += 1;
          return open === "[" ? items : map;
        }
        if (text[pos] === ",") {
          pos += 1;
          continue;
        }
        if (open === "[") {
          const item = read(",]");
          if (item === undefined) return undefined;
          if (item !== null) items.push(item);
          continue;
        }
        const key = read(",}", true);
        if (key === undefined) return undefined;
        skip();
        map[String(key)] = null;
        if (text[pos] !== ":") continue;
        pos += 1;
        skip();
        const item = read(",}");
        if (item === undefined) return undefined;
        map[String(key)] = item;
      }
    }
    const quoted = text.slice(pos).match(QUOTED);
    if (quoted) {
      pos += quoted[0].length;
      return scalar(fold(quoted[0]));
    }
    if (open === '"' || open === "'") return undefined;
    const start = pos;
    while (pos < text.length && !stop.includes(text[pos] as string)) {
      if (isKey && /^:(?:\s|$)/.test(text.slice(pos, pos + 2))) break;
      if (text[pos] === "#" && /\s/.test(text[pos - 1] ?? "")) break;
      pos += 1;
    }
    return scalar(fold(text.slice(start, pos)));
  };
  const value = read("");
  return value === undefined ? null : { value, end: pos };
}

/** Joins a value that wraps onto more lines: a line break is a space, an empty line is a line break. */
function fold(text: string): string {
  // In double quotes, a backslash at the end of a line joins it to the next one.
  const joined = text.startsWith('"') ? text.replace(/\\(?:\n\s*|.)/g, (escape) => (escape[1] === "\n" ? "" : escape)) : text;
  return joined.replace(/[ \t]*\n(?:[ \t]*\n)*[ \t]*/g, (gap) => "\n".repeat(gap.split("\n").length - 2) || " ");
}

/** Reads the lines of a YAML block. `firstLine` is the file line of the block's first line. */
function parseYaml(lines: string[], firstLine: number): Pick<Frontmatter, "data" | "lines" | "itemLines"> {
  const fieldLines: Record<string, number> = {};
  const itemLines: Record<string, number[]> = {};
  let i = 0;
  const at = (index: number): string => lines[index] as string;
  const blank = (index: number): boolean => !at(index).trim() || /^\s*#/.test(at(index));
  const skipBlank = (): void => {
    while (i < lines.length && blank(i)) i += 1;
  };
  const fail = (message: string, index: number): never => {
    throw new FrontmatterError(`${message}: ${at(index).trim()}`, firstLine + index);
  };

  /** Adds the next line to `text` while it belongs to a value of something at `indent`. */
  const nextWrapped = (text: string, indent: number): string | null => {
    if (i >= lines.length || (at(i).trim() && indentOf(at(i)) <= indent)) return null;
    i += 1;
    return `${text}\n${at(i - 1).trim()}`;
  };

  /** The value that starts with `first` on line `i - 1` and belongs to a key or list item at `indent`. */
  const parseValue = (first: string, indent: number): unknown => {
    const start = i - 1;
    if (BLOCK_SCALAR.test(first)) {
      // | keeps line breaks, > folds them into spaces.
      const parts: string[] = [];
      while (i < lines.length && (!at(i).trim() || indentOf(at(i)) > indent)) {
        parts.push(at(i).trim());
        i += 1;
      }
      return first.startsWith("|") ? parts.join("\n").trim() : parts.join(" ").replace(/\s+/g, " ").trim();
    }
    if (/^["']/.test(first)) {
      let text: string | null = first;
      while (text !== null && !QUOTED.test(text)) text = nextWrapped(text, indent);
      if (text === null) {
        i = start + 1;
        return scalar(first);
      }
      return scalar(fold(text));
    }
    if (/^[[{]/.test(first) && !MARKDOWN_LINK.test(first)) {
      let text = first;
      let found = readInline(text);
      while (!found) {
        // The closing bracket and comments may stand at the left edge.
        const atEdge = i < lines.length && /^\s*[\]}#]/.test(at(i));
        const more = nextWrapped(text, atEdge ? -1 : indent);
        if (more === null) fail("a list or map is not closed", start);
        text = more as string;
        found = readInline(text);
      }
      if (/^\s*(?:#.*)?$/.test(text.slice(found.end))) return found.value;
      return scalar(first);
    }
    let text = first;
    while (!/\s#/.test(text)) {
      let next = i;
      while (next < lines.length && !at(next).trim()) next += 1;
      if (next >= lines.length || blank(next) || indentOf(at(next)) <= indent) break;
      if (KEY.test(at(next).trim())) fail("unexpected indented line", next);
      while (i <= next) text = nextWrapped(text, indent) as string;
    }
    return scalar(fold(text));
  };

  /** What follows a key or a list item with nothing after it. */
  const parseBelow = (indent: number, listAtSameIndent: boolean): unknown => {
    skipBlank();
    if (i >= lines.length) return null;
    const line = at(i);
    const depth = indentOf(line);
    const isItem = ITEM.test(line.trim());
    if (depth < indent || (depth === indent && !(listAtSameIndent && isItem))) return null;
    if (isItem) return parseList(depth).items;
    if (KEY.test(line.trim())) return parseMap(depth, false);
    i += 1;
    return parseValue(line.trim(), indent);
  };

  const parseList = (indent: number): { items: unknown[]; positions: number[] } => {
    const items: unknown[] = [];
    const positions: number[] = [];
    for (;;) {
      skipBlank();
      if (i >= lines.length || indentOf(at(i)) < indent) break;
      const text = at(i).trim();
      if (indentOf(at(i)) > indent) fail("unexpected indented line", i);
      if (!ITEM.test(text)) break;
      positions.push(firstLine + i);
      const content = text.replace(ITEM, "");
      if (ITEM.test(content) || KEY.test(content)) {
        // "- name: A" starts a map, and "- - a" a list, at the column after the dash.
        const column = indent + text.length - content.length;
        lines[i] = " ".repeat(column) + content;
        items.push(ITEM.test(content) ? parseList(column).items : parseMap(column, false));
        continue;
      }
      i += 1;
      items.push(content === "" || content.startsWith("#") ? parseBelow(indent, false) : parseValue(content, indent));
    }
    return { items, positions };
  };

  const parseMap = (indent: number, top: boolean): Record<string, unknown> => {
    const map: Record<string, unknown> = {};
    for (;;) {
      skipBlank();
      if (i >= lines.length || indentOf(at(i)) < indent) return map;
      const index = i;
      if (indentOf(at(i)) > indent) fail("unexpected indented line", i);
      const field = at(i).trim().match(KEY);
      if (!field) {
        fail('not a "key: value" line', i);
        return map;
      }
      const key = (field[1] as string).replace(/^(["'])(.*)\1$/, "$2");
      const rest = (field[2] ?? "").trim();
      if (top && Object.hasOwn(map, key)) throw new FrontmatterError(`duplicate field ${key}`, firstLine + index);
      if (top) fieldLines[key] = firstLine + index;
      i += 1;
      if (rest !== "" && !rest.startsWith("#")) {
        map[key] = parseValue(rest, indent);
        continue;
      }
      skipBlank();
      if (top && i < lines.length && ITEM.test(at(i).trim())) {
        const list = parseList(indentOf(at(i)));
        map[key] = list.items;
        itemLines[key] = list.positions;
      } else map[key] = parseBelow(indent, true);
    }
  };

  return { data: parseMap(0, true), lines: fieldLines, itemLines };
}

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

  const consumed = match[0];
  const block = match[1] ?? "";
  return { ...parseYaml(block.split("\n"), 2), body: text.slice(consumed.length), bodyLine: consumed.split("\n").length };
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
