import { describe, expect, it } from "vitest";
import { ConfigError, defaultConfig, resolveConfig } from "../src/config.js";
import { allRules, lint, lintText, readDisables } from "../src/engine.js";
import { builtinRules } from "../src/rules/index.js";
import type { Plugin } from "../src/types.js";
import { NOW, findings, post, words } from "./helpers.js";

const stock = `${words(900)}\n\nLet us delve into it.`;

describe("rule settings", () => {
  it("has unique rule ids, each with a description", () => {
    const ids = builtinRules.map((rule) => rule.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const rule of builtinRules) {
      expect(rule.id).toMatch(/^[a-z]+\/[a-z-]+$/);
      expect(rule.description.length).toBeGreaterThan(20);
    }
  });

  it("turns a rule off, down to a warning, or up to an error", () => {
    expect(findings(post({ body: stock }), { config: { rules: { "phrases/stock": "off" } } })).toEqual([]);
    expect(findings(post({ body: stock }), { config: { rules: { "phrases/stock": "warn" } } })[0]?.severity).toBe("warn");
    const opinion = post({ body: `${words(900)}\n\nIn my view it is high.` });
    expect(findings(opinion)[0]?.severity).toBe("warn");
    expect(findings(opinion, { config: { rules: { "voice/first-person-opinion": "error" } } })[0]?.severity).toBe("error");
  });

  it("refuses a setting for a rule that does not exist", () => {
    expect(() => findings(post(), { config: { rules: { "phrases/stok": "off" } } })).toThrow(ConfigError);
    expect(() => findings(post(), { config: { rules: { "phrases/stok": "off" } } })).toThrow(/no rule called "phrases\/stok"/);
  });

  it("counts errors and warnings and sorts by file, then line", () => {
    const result = lint(
      [
        { path: "b.md", content: post({ body: `In my view it is high.\n\n${words(900, "other")}\n\nLet us delve into it.` }) },
        { path: "a.md", content: post({ body: stock }) },
      ],
      { now: NOW },
    );
    expect(result).toMatchObject({ files: 2, errors: 2, warnings: 1 });
    expect(result.findings.map((finding) => `${finding.file}:${finding.line}:${finding.ruleId}`)).toEqual([
      "a.md:13:phrases/stock",
      "b.md:11:voice/first-person-opinion",
      "b.md:15:phrases/stock",
    ]);
  });

  it("accepts a resolved config as well as a raw one", () => {
    const config = resolveConfig({ rules: { "phrases/stock": "off" } });
    expect(lintText(post({ body: stock }), { config, now: NOW }).findings).toEqual([]);
    expect(lintText(post({ body: stock }), { config: defaultConfig(), now: NOW }).findings).toHaveLength(1);
  });
});

describe("disable comments", () => {
  it("switches a rule off for the next line only", () => {
    const body = `${words(900)}\n\n<!-- honest-lint-disable-next-line phrases/stock -->\nLet us delve into it.\n\nThen delve into more.`;
    expect(findings(post({ body })).map((finding) => finding.line)).toEqual([16]);
  });

  it("switches rules off for the whole file, by id or all at once", () => {
    const body = `<!-- honest-lint-disable phrases/stock, voice/first-hand-claim -->\n\n${words(900)}\n\nWe tested it. Let us delve into it. In my view it is fine.`;
    expect(findings(post({ body })).map((finding) => finding.ruleId)).toEqual(["voice/first-person-opinion"]);
    expect(findings(post({ body: `<!-- honest-lint-disable -->\n\nShort. Let us delve into it.`, sources: [] }))).toEqual([]);
  });

  it("reads MDX comments too", () => {
    const body = `${words(900)}\n\n{/* honest-lint-disable-next-line phrases/stock */}\nLet us delve into it.`;
    expect(findings(post({ body }), { path: "content/post.mdx" })).toEqual([]);
    expect(readDisables("{/* honest-lint-disable depth/min-words */}").file.has("depth/min-words")).toBe(true);
  });

  it("leaves other rules on the same line alone", () => {
    const body = `${words(900)}\n\n<!-- honest-lint-disable-next-line voice/first-hand-claim -->\nWe tested it and will delve into it.`;
    expect(findings(post({ body })).map((finding) => finding.ruleId)).toEqual(["phrases/stock"]);
  });
});

describe("MDX", () => {
  it("does not count import and export lines or component tags as words", () => {
    const body = `import Chart from "../components/Chart.astro";\nexport const meta = { a: 1 };\n\n${words(899)}\n\n<Chart data={fees} />\n`;
    expect(findings(post({ body }), { path: "content/post.mdx", rule: "depth/min-words" })[0]?.message).toContain("body has 899 words");
  });
});

describe("plugins", () => {
  const plugin: Plugin = {
    name: "house",
    rules: [
      {
        id: "house/needs-author",
        description: "Every page names its author in front matter.",
        check(doc, ctx) {
          if (!doc.data.author) ctx.report({ message: `no author (${String(ctx.settings.team)})`, line: doc.fieldLine("title") });
        },
      },
      {
        id: "house/max-files",
        description: "A cross-file rule: no more than one page per run.",
        severity: "warn",
        checkAll(docs, ctx) {
          for (const doc of docs.slice(1)) ctx.report({ doc, message: "one page too many" });
        },
      },
    ],
  };
  const config = { plugins: [plugin], settings: { team: "docs" } };

  it("runs plugin rules next to the built-in ones, with settings", () => {
    const result = lint(
      [
        { path: "a.md", content: post() },
        { path: "b.md", content: post({ front: "author: Alex Example", body: words(900, "other") }) },
      ],
      { config, now: NOW },
    );
    expect(result.findings).toEqual([
      { ruleId: "house/needs-author", severity: "error", message: "no author (docs)", file: "a.md", line: 2 },
      { ruleId: "house/max-files", severity: "warn", message: "one page too many", file: "b.md", line: 1 },
    ]);
  });

  it("lets the config set a plugin rule's level, and disable comments reach it", () => {
    expect(findings(post(), { config: { ...config, rules: { "house/needs-author": "off" } } })).toEqual([]);
    expect(findings(post({ body: `<!-- honest-lint-disable house/needs-author -->\n\n${words(900)}` }), { config })).toEqual([]);
  });

  it("refuses a plugin rule that reuses an id, and a malformed plugin", () => {
    const clash: Plugin = { name: "clash", rules: [{ id: "phrases/stock", description: "A second rule with a taken id.", check() {} }] };
    expect(() => allRules(resolveConfig({ plugins: [clash] }))).toThrow(/already taken/);
    expect(() => resolveConfig({ plugins: [{ name: "broken" } as unknown as Plugin] })).toThrow(/not a plugin/);
    expect(() => resolveConfig({ plugins: [{ name: "broken", rules: [{ id: "x/y" }] } as unknown as Plugin] })).toThrow(
      /without an id, a description, or a check/,
    );
    expect(() => resolveConfig({ plugins: ["some-module"] })).toThrow(/use loadConfig/);
  });

  it("reports a rule that throws instead of crashing the run", () => {
    const broken: Plugin = {
      name: "broken",
      rules: [
        {
          id: "broken/throws",
          description: "A rule with a bug in it, for the test.",
          check() {
            throw new Error("boom");
          },
        },
      ],
    };
    const found = findings(post({ body: stock }), { config: { plugins: [broken] } });
    expect(found.map((finding) => [finding.ruleId, finding.message])).toEqual([
      ["broken/throws", "rule crashed: boom"],
      ["phrases/stock", 'stock phrase "delve into": say the specific thing instead'],
    ]);
  });

  it("cannot raise a warning-level rule to an error from inside the rule", () => {
    const loud: Plugin = {
      name: "loud",
      rules: [
        {
          id: "loud/shout",
          description: "Tries to report an error although it is set to warn.",
          check(_doc, ctx) {
            ctx.report({ message: "loud", severity: "error" });
          },
        },
      ],
    };
    expect(findings(post(), { config: { plugins: [loud], rules: { "loud/shout": "warn" } } })[0]?.severity).toBe("warn");
  });
});
