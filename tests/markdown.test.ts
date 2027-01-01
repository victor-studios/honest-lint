import { describe, expect, it } from "vitest";
import { analyzeMarkdown, hasRenderedTable, parseBlocks, plainInline } from "../src/markdown.js";
import { countWords } from "../src/text.js";
import { words } from "./helpers.js";

describe("plainInline", () => {
  it("keeps link labels and drops destinations, emphasis and code marks", () => {
    expect(plainInline("See [the **fee** page](https://example.com/fees) and `npm test`.")).toBe("See the fee page and npm test.");
    expect(plainInline("***both*** **bold** __bold__ *slanted* _slanted_ snake_case_name")).toBe(
      "both bold bold slanted slanted snake_case_name",
    );
    expect(plainInline("![A chart of fees](/images/fees.webp) after")).toBe(" after");
  });
});

describe("parseBlocks", () => {
  it("splits headings, paragraphs, lists, quotes, tables, code and rules, with line numbers", () => {
    const blocks = parseBlocks(
      [
        "# Title",
        "",
        "First line",
        "second line.",
        "",
        "- one",
        "- two",
        "",
        "> quoted",
        "",
        "| A | B |",
        "|---|---|",
        "| 1 | 2 |",
        "",
        "```js",
        "const x = 1;",
        "```",
        "",
        "---",
      ]
        .join("\n")
        .split("\n"),
    );
    expect(blocks.map((block) => [block.kind, block.line])).toEqual([
      ["heading", 0],
      ["paragraph", 2],
      ["list", 5],
      ["quote", 8],
      ["table", 10],
      ["code", 14],
      ["rule", 18],
    ]);
  });
});

describe("hasRenderedTable", () => {
  it("counts a markdown table, alone or inside a quote, and not a raw HTML table", () => {
    expect(hasRenderedTable("| Fee | Amount |\n|---|---|\n| Listing | $0.20 |")).toBe(true);
    expect(hasRenderedTable("| Fee | Amount |\n|:---|---:|\n| Listing | $0.20 |")).toBe(true);
    expect(hasRenderedTable("> | Fee | Amount |\n> |---|---|\n> | Listing | $0.20 |")).toBe(true);
    expect(hasRenderedTable("<table>\n<tr><td>Fee</td><td>Amount</td></tr>\n</table>")).toBe(false);
    expect(hasRenderedTable("a | b\nno separator row")).toBe(false);
    expect(hasRenderedTable("| A | B |\n|---|\n| 1 | 2 |")).toBe(false);
  });
});

describe("analyzeMarkdown", () => {
  it("leaves the Sources section and code blocks out of the reader's text", () => {
    const body = `${words(899)}\n\n\`\`\`\n${words(50, "code")}\n\`\`\`\n\n## Sources\n\n${words(100, "cited")}\n`;
    const { text } = analyzeMarkdown(body);
    expect(countWords(text)).toBe(899);
  });

  it("ends the Sources section at the next heading of the same or a higher level", () => {
    const { text, sourceLinks } = analyzeMarkdown(
      "Intro words.\n\n## References\n\n### Official\n\n- https://example.org/a\n\n## After\n\nMore words here.\n",
    );
    expect(text).toBe("Intro words. After More words here.");
    expect(sourceLinks).toEqual([{ url: "https://example.org/a", line: 6 }]);
  });

  it("collects source links in every usual form, with names and lines", () => {
    const body = [
      "## Sources",
      "",
      "- [Example Office fee schedule](https://example.org/fees)",
      "- Example Bureau: https://example.net/data.",
      "- <https://example.com/report>",
      "1. Old site, http://example.edu/page",
    ].join("\n");
    expect(analyzeMarkdown(body).sourceLinks).toEqual([
      { url: "https://example.org/fees", name: "Example Office fee schedule", line: 2 },
      { url: "https://example.net/data", name: "Example Bureau", line: 3 },
      { url: "https://example.com/report", line: 4 },
      { url: "http://example.edu/page", name: "Old site", line: 5 },
    ]);
  });

  it("accepts custom section headings", () => {
    const { sourceLinks } = analyzeMarkdown("## Further reading\n\n- https://example.org/a\n", ["further reading"]);
    expect(sourceLinks).toHaveLength(1);
    expect(analyzeMarkdown("## Further reading\n\n- https://example.org/a\n").sourceLinks).toHaveLength(0);
  });

  it("blanks quotes, code, URLs, comments and the Sources section in prose, keeping every offset", () => {
    const body = [
      'They call it a "game changer" in ads.',
      "Run `delve into` as a command.",
      "See https://example.com/ultimate-guide today.",
      "<!-- in conclusion -->",
      "Plain line stays.",
      "```",
      "let's dive in",
      "```",
      "## Sources",
      "- The ultimate guide: https://example.org/x",
    ].join("\n");
    const { prose, copy } = analyzeMarkdown(body);
    expect(prose).toHaveLength(body.length);
    expect(copy).toHaveLength(body.length);
    expect(prose.split("\n")).toHaveLength(body.split("\n").length);
    for (const gone of ["game changer", "delve into", "ultimate", "in conclusion", "dive in"]) expect(prose).not.toContain(gone);
    expect(prose).toContain("Plain line stays.");
    expect(prose.indexOf("Plain")).toBe(body.indexOf("Plain"));
    // `copy` keeps quoted text and inline code, for the coupon-code rule.
    expect(copy).toContain('"game changer"');
    expect(copy).toContain("`delve into`");
    expect(copy).not.toContain("example.com");
  });

  it("treats curly quotes like straight ones", () => {
    const { prose } = analyzeMarkdown("Sellers call it a “game changer” and it’s not.");
    expect(prose).not.toContain("game changer");
    expect(prose).toContain("it's not");
  });

  it("records headings with their lines and finds tables", () => {
    const analysis = analyzeMarkdown("# One\n\ntext\n\n## Two\n\n| A | B |\n|---|---|\n| 1 | 2 |\n");
    expect(analysis.headings).toEqual([
      { level: 1, text: "One", line: 0 },
      { level: 2, text: "Two", line: 4 },
    ]);
    expect(analysis.hasTable).toBe(true);
  });

  it("leaves out code fenced inside list items, and ends it with the list", () => {
    const list = "1. Step one\n\n    ```bash\n    # in conclusion\n    ```\n\n2. Step two\n\n\t~~~\n\tgame changer\n\nAfter the list.\n";
    const { text, prose, headings } = analyzeMarkdown(list);
    expect(prose).toHaveLength(list.length);
    for (const copy of [text, prose]) {
      expect(copy).toContain("Step two");
      expect(copy).toContain("After the list.");
      expect(copy).not.toMatch(/conclusion|changer|bash/);
    }
    expect(headings).toEqual([]);
  });

  it("does not take a code block at the left edge for one inside a list", () => {
    const { prose } = analyzeMarkdown("```md\n    ```\ncode\n```\n\nText after.\n");
    expect(prose).toContain("Text after.");
    expect(prose).not.toContain("code");
  });

  it("reads underlined headings, and the Sources section under one", () => {
    const analysis = analyzeMarkdown("One\n===\n\nText.\n\nSources\n-------\n\n- [A](https://example.com/a)\n\nNext\n----\n\nMore.\n");
    expect(analysis.headings).toEqual([
      { level: 1, text: "One", line: 0 },
      { level: 2, text: "Next", line: 10 },
    ]);
    expect(analysis.sourceLinks).toEqual([{ url: "https://example.com/a", name: "A", line: 8 }]);
    expect(analysis.prose).toContain("More.");
  });

  it("leaves out code whose fence starts right after a list marker", () => {
    const { text, prose } = analyzeMarkdown("- ```js\n  game changer\n  ```\n- Item two\n  1. ~~~\n     conclusion\n     ~~~\n\nAfter.\n");
    for (const copy of [text, prose]) {
      expect(copy).toMatch(/Item two[\s\S]*After\./);
      expect(copy).not.toMatch(/changer|conclusion|js/);
    }
  });

  it("reads underlined headings after a heading, a fence or a rule, and on several lines", () => {
    const { headings, sourceLinks, text } = analyzeMarkdown(
      "# One\nTwo\n---\n```\ncode\n```\nThree\n===\nFour\nand more\n---\nText.\n\n***\nSources\n---\n[A](https://example.com/a)\n",
    );
    expect(headings).toEqual([
      { level: 1, text: "One", line: 0 },
      { level: 2, text: "Two", line: 1 },
      { level: 1, text: "Three", line: 6 },
      { level: 2, text: "Four and more", line: 8 },
    ]);
    expect(sourceLinks).toEqual([{ url: "https://example.com/a", name: "A", line: 16 }]);
    expect(text).toContain("Text.");
  });

  it.each([
    ["indented code", "Text.\n\n    code\nSources\n---\n", true],
    ["indented code after a list and a heading", "- a\n\n# Title\n\n    code\nSources\n---\n", true],
    ["a quote that ends with a heading", "> # Title\nSources\n---\n", true],
    ["a quote that ends with code", "> ```\n> code\n> ```\nSources\n---\n", true],
    ["an empty list item", "- a\n-\nSources\n---\n", true],
    ["a list item that ends with text", "- a\n\n    more\nSources\n---\n", false],
    ["a list item that goes on at the left edge", "- a\nlazy\n\n    more\nSources\n---\n", false],
    ["a quote that ends with text", "> quote\nSources\n---\n", false],
    ["a line of = that goes on from a list", "- item\n===\nSources\n---\n", false],
  ])("after %s", (_name, body, isHeading) => {
    expect(analyzeMarkdown(`${body}[A](https://example.com/a)\n`).sourceLinks).toHaveLength(isHeading ? 1 : 0);
    expect(analyzeMarkdown(body.replace("Sources", "Next")).headings.some(({ text }) => text === "Next")).toBe(isHeading);
  });

  it("does not take a rule, a list or a table for an underlined heading", () => {
    const body = "Text.\n\n---\n\n- item\n---\n\n> quote\n---\n\n| A | B |\n|---|---|\n| 1 | 2 |\n";
    expect(analyzeMarkdown(body)).toMatchObject({ headings: [], hasTable: true });
  });
});
