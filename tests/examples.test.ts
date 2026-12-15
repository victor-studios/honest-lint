import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.js";
import { builtinRules } from "../src/rules/index.js";
import { STOCK_PHRASES } from "../src/rules/phrases.js";
import { runFiles } from "../src/run.js";
import { post, words, findings } from "./helpers.js";

const now = new Date("2026-12-15T12:00:00Z");

describe("examples", () => {
  it("the example config loads, with its plugin", async () => {
    const { config } = await loadConfig({ file: "examples/honest-lint.config.mjs" });
    expect(config.plugins.map((plugin) => plugin.name)).toEqual(["health"]);
    expect(config.formats.note).toMatchObject({ minWords: 250, minSources: 2 });
  });

  it("the good example passes and the bad one trips the rules the README shows", async () => {
    const result = await runFiles({ paths: ["examples/content"], configFile: "examples/honest-lint.config.mjs", now });
    expect(result.files).toBe(2);
    const byFile = (name: string) => result.findings.filter((finding) => finding.file.endsWith(name)).map((finding) => finding.ruleId);
    expect(byFile("how-near-duplicate-detection-works.md")).toEqual([]);
    expect([...new Set(byFile("best-budgeting-apps-guide-289.md"))].sort()).toEqual(
      [
        "codes/unlisted",
        "depth/min-words",
        "frontmatter/description-length",
        "depth/own-work",
        "freshness/stale-prices",
        "phrases/stock",
        "sources/https-only",
        "sources/min-count",
        "sources/no-forums",
        "sources/primary-required",
        "structure/byline-in-body",
        "structure/template-slug",
        "voice/first-hand-claim",
        "voice/first-person-opinion",
        "voice/review-claim",
      ].sort(),
    );
    // The title and description are checked for stock phrases too.
    expect(result.findings.filter((finding) => finding.message.includes("in the title")).map((finding) => finding.line)).toEqual([2]);
  });

  it("the example plugin asks health pages for health sources", async () => {
    const { config } = await loadConfig({ file: "examples/honest-lint.config.mjs" });
    const rule = "health/authoritative-sources";
    const health = post({ front: "category: Pet Health", body: words(900) });
    expect(findings(health, { config, rule }).map((finding) => finding.message)).toEqual([
      "a health page needs 2 sources from who.int, nih.gov, cdc.gov, nhs.uk (has 0)",
    ]);
    const cited = post({
      front: "category: Pet Health",
      sources: ["https://www.who.int/a", "https://pubmed.ncbi.nlm.nih.gov/1/", "https://example.org/c"],
    });
    expect(findings(cited, { config, rule })).toEqual([]);
    expect(findings(post({ front: "category: Travel" }), { config, rule })).toEqual([]);
  });
});

describe("docs stay in step with the code", () => {
  const rules = readFileSync("docs/rules.md", "utf8");
  const readme = readFileSync("README.md", "utf8");

  it("docs/rules.md has a section for every built-in rule, and no others", () => {
    const documented = [...rules.matchAll(/^### `([a-z]+\/[a-z-]+)`/gm)].map((match) => match[1]);
    expect(documented).toEqual(builtinRules.map((rule) => rule.id));
  });

  it("the README names every built-in rule", () => {
    for (const rule of builtinRules) expect(readme, rule.id).toContain(`\`${rule.id}\``);
  });

  it("docs/rules.md lists every stock phrase", () => {
    const section = rules.slice(rules.indexOf("<!-- phrases:start -->"), rules.indexOf("<!-- phrases:end -->"));
    const listed = [...section.matchAll(/^- (.+)$/gm)].map((match) => match[1]);
    expect(listed).toEqual([...STOCK_PHRASES]);
  });
});
