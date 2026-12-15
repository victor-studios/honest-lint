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
    expect(error("sources:\n  - a\n      deeper")).toMatchObject({ line: 4 });
  });
});
