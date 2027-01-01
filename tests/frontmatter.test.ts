import { describe, expect, it } from "vitest";
import { type FrontmatterError, parseFrontmatter } from "../src/frontmatter.js";

const fm = (yaml: string, body = "Body.\n") => parseFrontmatter(`---\n${yaml}\n---\n${body}`);

describe("parseFrontmatter", () => {
  it("reads plain, quoted and typed scalars", () => {
    const { data } = fm(
      [
        "title: A plain title",
        'quoted: "He said \\"hi\\": twice"',
        "single: 'It''s fine'",
        "count: 42",
        "ratio: 0.45",
        "draft: false",
        "live: true",
        "nothing: null",
        "date: 2026-06-01",
        "version: 1.2.3",
        "zip: 01234",
      ].join("\n"),
    );
    expect(data).toEqual({
      title: "A plain title",
      quoted: 'He said "hi": twice',
      single: "It's fine",
      count: 42,
      ratio: 0.45,
      draft: false,
      live: true,
      nothing: null,
      date: "2026-06-01",
      version: "1.2.3",
      zip: "01234",
    });
  });

  it("keeps a colon and a # inside a value, and drops a trailing comment", () => {
    const { data } = fm("title: Fees: what changed\nurl: https://example.com/a#section\nformat: news # short format\n# a comment line");
    expect(data).toEqual({ title: "Fees: what changed", url: "https://example.com/a#section", format: "news" });
  });

  it("drops a trailing comment after a quoted value", () => {
    const { data } = parseFrontmatter(
      `---\ntitle: "Hello there" # draft\ndescription: 'It''s fine' # note\nurl: "https://example.com/#top"\n---\n`,
    );
    expect(data).toEqual({ title: "Hello there", description: "It's fine", url: "https://example.com/#top" });
  });

  it("reads an inline list without splitting a quoted comma", () => {
    const { data } = fm("sources: [\"https://example.org/a?x=1,2\", https://example.net/b, 'Name: https://example.com/c']\ntags: []");
    expect(data.sources).toEqual(["https://example.org/a?x=1,2", "https://example.net/b", "Name: https://example.com/c"]);
    expect(data.tags).toEqual([]);
  });

  it("reads a block list of URLs and of named sources, with the line of each item", () => {
    const parsed = fm(
      'title: T\nsources:\n  - https://example.org/a\n  - Example Office: https://example.net/b\n  - "https://example.com/c"\nafter: 1',
    );
    expect(parsed.data.sources).toEqual(["https://example.org/a", "Example Office: https://example.net/b", "https://example.com/c"]);
    expect(parsed.itemLines.sources).toEqual([4, 5, 6]);
    expect(parsed.lines).toMatchObject({ title: 2, sources: 3, after: 7 });
    expect(parsed.data.after).toBe(1);
  });

  it("reads a list of maps and a list that is not indented", () => {
    const { data } = fm(
      "sources:\n  - name: Example Office\n    url: https://example.org/a\n  - url: https://example.net/b\ntags:\n- one\n- two",
    );
    expect(data.sources).toEqual([{ name: "Example Office", url: "https://example.org/a" }, { url: "https://example.net/b" }]);
    expect(data.tags).toEqual(["one", "two"]);
  });

  it("reads one level of nested map and block scalars", () => {
    const { data } = fm(
      "author:\n  name: Alex Example\n  role: Editor\nsummary: >\n  Folded onto\n  one line.\nnote: |\n  Kept on\n  two lines.\nempty:",
    );
    expect(data).toEqual({
      author: { name: "Alex Example", role: "Editor" },
      summary: "Folded onto one line.",
      note: "Kept on\ntwo lines.",
      empty: null,
    });
  });

  it.each([
    ["a long list as Prettier writes it", 'tags:\n  [\n    "a, b",\n    c, # note\n  ]', { tags: ["a, b", "c"] }],
    ["a list with its closing bracket at the edge", "tags: [\n  a,\n  b\n]", { tags: ["a", "b"] }],
    ["a # in a quoted list item", 'tags: ["C #1", b] # note', { tags: ["C #1", "b"] }],
    ["an inline map", 'author: { name: "A, B", url: https://example.com/a }', { author: { name: "A, B", url: "https://example.com/a" } }],
    ["plain text on more lines", "text: One\n  two\n  three", { text: "One two three" }],
    ["quoted text on more lines", 'text: "One: a\n  # two"', { text: "One: a # two" }],
    ["text that starts on the next line", "text:\n  One\n  two", { text: "One two" }],
    ["an escaped backslash at the end of a line", 'text: "One \\\\\n  two"', { text: "One \\ two" }],
    ["comments at the left edge of an open list", "tags: [a,\n# note, with ] and a comma\n  b,\n# end\n]", { tags: ["a", "b"] }],
    ["a comment after a block text marker", "text: >- # note\n  One\n  two", { text: "One two" }],
    ["block text in a list of maps", "faq:\n  - q: >-\n      One\n      two\n    a: b", { faq: [{ q: "One two", a: "b" }] }],
    ["a list in a map", "seo:\n  tags:\n    - a\n    - b\n  n: 1", { seo: { tags: ["a", "b"], n: 1 } }],
    ["a quoted key", '"og:title": T', { "og:title": "T" }],
    ["a markdown link", "sources:\n  - [A, B](https://example.com/a)", { sources: ["[A, B](https://example.com/a)"] }],
  ])("reads %s, and the field after it", (_name, yaml, data) => {
    const parsed = fm(`${yaml}\nafter: 1`);
    expect(parsed.data).toEqual({ ...data, after: 1 });
    expect(parsed.lines.after).toBe(yaml.split("\n").length + 2);
  });

  it("returns the body and the line it starts on", () => {
    const parsed = parseFrontmatter("---\ntitle: T\n---\n\n# Heading\n");
    expect(parsed.body).toBe("\n# Heading\n");
    expect(parsed.bodyLine).toBe(4);
  });

  it("treats a file with no front matter as all body", () => {
    const parsed = parseFrontmatter("# Just a heading\n\n---\n\nA rule above, not front matter.\n");
    expect(parsed.data).toEqual({});
    expect(parsed.bodyLine).toBe(1);
    expect(parsed.body).toContain("# Just a heading");
  });

  it("handles empty front matter, a BOM and Windows line endings", () => {
    expect(parseFrontmatter("---\n---\nBody").data).toEqual({});
    const parsed = parseFrontmatter("﻿---\r\ntitle: T\r\n---\r\nBody\r\n");
    expect(parsed.data).toEqual({ title: "T" });
    expect(parsed.body).toBe("Body\n");
  });

  it("does not end the front matter at dashes inside a value", () => {
    const parsed = fm("title: before---\ndescription: after");
    expect(parsed.data).toEqual({ title: "before---", description: "after" });
  });

  it("reports a duplicate field, a line that is not key: value, and a stray indent, with the line", () => {
    const error = (yaml: string): FrontmatterError => {
      try {
        fm(yaml);
      } catch (caught) {
        return caught as FrontmatterError;
      }
      throw new Error("expected a FrontmatterError");
    };
    expect(error("title: A\ntitle: B")).toMatchObject({ name: "FrontmatterError", message: "duplicate field title", line: 3 });
    expect(error("title: A\njust some words")).toMatchObject({ message: 'not a "key: value" line: just some words', line: 3 });
    expect(error("  indented: 1")).toMatchObject({ message: "unexpected indented line: indented: 1", line: 2 });
    expect(error("sources:\n  - a\n      deeper: b")).toMatchObject({ line: 4 });
    expect(error("title: T\ntags: [a,\n  b\nlast: 1")).toMatchObject({ message: "a list or map is not closed: tags: [a,", line: 3 });
  });
});

describe("parseFrontmatter with TOML (+++)", () => {
  const toml = (text: string, body = "Body.\n") => parseFrontmatter(`+++\n${text}\n+++\n${body}`);
  const error = (text: string): FrontmatterError => {
    try {
      toml(text);
    } catch (caught) {
      return caught as FrontmatterError;
    }
    throw new Error("expected a FrontmatterError");
  };

  it("reads strings, numbers, booleans and dates", () => {
    const { data } = toml(
      [
        'title = "He said \\"hi\\" \\u00e9" # a comment',
        "single = 'C:\\path'",
        "count = 1_000",
        "negative = -3",
        "hex = 0xff",
        "ratio = 0.45",
        "big = 1e3",
        "draft = false",
        "live = true",
        "date = 2026-06-01",
        "updated = 2026-06-02T09:30:00Z",
        "spaced = 2026-06-02 09:30:00",
        "at = 07:30:00",
        '"quoted key" = "x"',
        'empty = ""',
      ].join("\n"),
    );
    expect(data).toEqual({
      title: 'He said "hi" é',
      single: "C:\\path",
      count: 1000,
      negative: -3,
      hex: 255,
      ratio: 0.45,
      big: 1000,
      draft: false,
      live: true,
      date: "2026-06-01",
      updated: "2026-06-02T09:30:00Z",
      spaced: "2026-06-02 09:30:00",
      at: "07:30:00",
      "quoted key": "x",
      empty: "",
    });
  });

  it("reads multi-line strings", () => {
    const { data, lines } = toml(
      ['description = """', "Line one", 'line two."""', "raw = '''", "keep \\n as is'''", 'joined = """a \\', '   b"""'].join("\n"),
    );
    expect(data).toEqual({ description: "Line one\nline two.", raw: "keep \\n as is", joined: "a b" });
    expect(lines).toEqual({ description: 2, raw: 5, joined: 7 });
  });

  it("reads arrays of strings, on one line or several, with the line of each item", () => {
    const parsed = toml(
      [
        'title = "T"',
        'tags = ["a", "b, c"]',
        "sources = [",
        '  "https://example.com/a", # first',
        "",
        "  'https://example.com/b',",
        "]",
        "none = []",
      ].join("\n"),
    );
    expect(parsed.data).toEqual({ title: "T", tags: ["a", "b, c"], sources: ["https://example.com/a", "https://example.com/b"], none: [] });
    expect(parsed.lines).toEqual({ title: 2, tags: 3, sources: 4, none: 9 });
    expect(parsed.itemLines).toEqual({ tags: [3, 3], sources: [5, 7], none: [] });
  });

  it("returns the body and the line it starts on, with a BOM and Windows line endings", () => {
    const parsed = parseFrontmatter('\uFEFF+++\r\ntitle = "T"\r\ndate = 2026-01-02\r\n+++\r\n\r\n# Heading\r\n');
    expect(parsed.data).toEqual({ title: "T", date: "2026-01-02" });
    expect(parsed.body).toBe("\n# Heading\n");
    expect(parsed.bodyLine).toBe(5);
    expect(parseFrontmatter("+++\n+++\nBody").data).toEqual({});
  });

  it("does not take +++ lower in the file as front matter", () => {
    expect(parseFrontmatter("# Title\n\n+++\na = 1\n+++\n").data).toEqual({});
  });

  it("reports tables, inline tables, dotted keys and bad lines as unsupported, with the line", () => {
    expect(error('title = "T"\n[params]\nx = 1')).toMatchObject({
      name: "FrontmatterError",
      message: "TOML tables are not supported in front matter yet: [params]. Move the fields to the top level.",
      line: 3,
    });
    expect(error("[[links]]\nurl = 'x'")).toMatchObject({ line: 2, message: expect.stringContaining("tables are not supported") });
    expect(error("author = { name = 'A' }")).toMatchObject({ line: 2, message: expect.stringContaining("inline tables") });
    expect(error("params.x = 1")).toMatchObject({ line: 2, message: expect.stringContaining("dotted keys") });
    expect(error('title = "A"\ntitle = "B"')).toMatchObject({ message: "duplicate field title", line: 3 });
    expect(error("title: A")).toMatchObject({ message: 'not a "key = value" line: title: A', line: 2 });
    expect(error("title = A plain word")).toMatchObject({ message: "not a TOML value: A", line: 2 });
    expect(error('title = "open\nmore')).toMatchObject({ message: "a string is not closed", line: 2 });
    expect(error('tags = ["a"\n"b"]')).toMatchObject({ message: "expected , or ] in an array", line: 3 });
    expect(error('title = "T" extra')).toMatchObject({ message: 'unexpected text after the value of title: title = "T" extra', line: 2 });
  });
});
