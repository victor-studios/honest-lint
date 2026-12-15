import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { getInput, runAction } from "../src/action.js";
import { HELP, STARTER_CONFIG, runCli } from "../src/cli.js";
import { resolveConfig } from "../src/config.js";
import { findFiles } from "../src/files.js";
import { formatMarkdown, formatPretty, formatSummary } from "../src/format.js";
import { cleanup, post, tempProject, words } from "./helpers.js";

afterEach(cleanup);

async function cli(args: string[], cwd: string, extra: { isTTY?: boolean; env?: Record<string, string> } = {}) {
  const out: string[] = [];
  const err: string[] = [];
  const code = await runCli(["--now", "2026-06-15", ...args], {
    out: (text) => out.push(text),
    err: (text) => err.push(text),
    cwd,
    ...extra,
  });
  return { code, out: out.join("\n"), err: err.join("\n") };
}

const good = post();
const bad = post({ body: `${words(900, "bad")}\n\nLet us delve into it.` });
const warned = post({ body: `${words(900, "warned")}\n\nIn my view it is high.` });

describe("findFiles", () => {
  it("lints a folder outside the working folder, or one that is itself a dot folder", () => {
    const dir = tempProject({
      "site/content/a.md": "a",
      "site/content/.drafts/skipped.md": "no",
      "other/b.md": "b",
      ".content/c.md": "c",
    });
    const config = resolveConfig();
    expect(findFiles(["../other"], config, join(dir, "site"))).toEqual(["../other/b.md"]);
    expect(findFiles([join(dir, "other")], config, join(dir, "site"))).toEqual(["../other/b.md"]);
    expect(findFiles([".content"], config, dir)).toEqual([".content/c.md"]);
    // Dot folders inside the folder you name are still skipped.
    expect(findFiles(["../site/content"], config, join(dir, "other"))).toEqual(["../site/content/a.md"]);
  });

  it("walks folders, keeps markdown, and skips the usual non-content files", () => {
    const dir = tempProject({
      "content/a.md": "a",
      "content/deep/b.mdx": "b",
      "content/c.markdown": "c",
      "content/notes.txt": "no",
      "content/README.md": "no",
      "node_modules/pkg/readme.md": "no",
      ".github/pull_request_template.md": "no",
      "CHANGELOG.md": "no",
      "top.md": "top",
    });
    const config = resolveConfig();
    expect(findFiles(["."], config, dir)).toEqual(["content/a.md", "content/c.markdown", "content/deep/b.mdx", "top.md"]);
    expect(findFiles(["content/deep", "top.md"], config, dir)).toEqual(["content/deep/b.mdx", "top.md"]);
    // A file named directly is linted even when a glob would skip it.
    expect(findFiles(["content/README.md"], config, dir)).toEqual(["content/README.md"]);
    expect(findFiles(["."], resolveConfig({ exclude: ["content/deep/**"], include: ["**/*.md", "**/*.mdx"] }), dir)).toEqual([
      "content/a.md",
      "top.md",
    ]);
    expect(() => findFiles(["missing"], config, dir)).toThrow(/No such file or folder: missing/);
  });
});

describe("CLI", () => {
  it("prints help, the version and the rule list", async () => {
    const dir = tempProject({});
    expect((await cli(["--help"], dir)).out).toBe(HELP);
    expect((await cli(["-v"], dir)).out).toMatch(/^\d+\.\d+\.\d+$/);
    const rules = await cli(["--list-rules"], dir);
    expect(rules.code).toBe(0);
    expect(rules.out.split("\n")).toHaveLength(20);
    expect(rules.out).toMatch(/^frontmatter\/description-length\s+warn /m);
    expect(rules.out).toMatch(/^phrases\/stock\s+error\s+Stock phrases/m);
    expect(rules.out).toMatch(/^voice\/first-person-opinion\s+warn /m);
  });

  it("exits 0 on clean files and says how many were checked", async () => {
    const dir = tempProject({ "content/good.md": good });
    const result = await cli(["content"], dir);
    expect(result).toMatchObject({ code: 0, err: "" });
    expect(result.out).toBe("✔ 1 file checked, no problems");
  });

  it("exits 1 on an error and prints file, line, level, message and rule", async () => {
    const dir = tempProject({ "content/good.md": good, "content/bad.md": bad });
    const result = await cli(["content"], dir);
    expect(result.code).toBe(1);
    expect(result.out.split("\n")).toEqual([
      "content/bad.md",
      '  13  error  stock phrase "delve into": say the specific thing instead  phrases/stock',
      "",
      "✖ 1 problem (1 error, 0 warnings) in 1 of 2 files",
    ]);
  });

  it("exits 0 with warnings unless --max-warnings is exceeded; --quiet hides them", async () => {
    const dir = tempProject({ "content/warned.md": warned });
    const result = await cli(["content"], dir);
    expect(result.code).toBe(0);
    expect(result.out).toContain("⚠ 1 problem (0 errors, 1 warning) in 1 of 1 file");
    expect((await cli(["content", "--max-warnings", "0"], dir)).code).toBe(1);
    expect((await cli(["content", "--max-warnings", "1"], dir)).code).toBe(0);
    expect((await cli(["content", "--quiet"], dir)).out).not.toContain("first-person");
  });

  it("prints --format summary with the same exit codes", async () => {
    const dir = tempProject({ "content/bad.md": bad, "content/warned.md": warned });
    const result = await cli(["content", "--format", "summary"], dir);
    expect(result.code).toBe(1);
    expect(result.out.split("\n")).toEqual([
      "phrases/stock               error  1 finding in 1 file",
      "voice/first-person-opinion  warn   1 finding in 1 file",
      "",
      "✖ 2 problems (1 error, 1 warning) in 2 of 2 files",
    ]);
    const onlyWarned = tempProject({ "content/warned.md": warned });
    expect((await cli(["content", "-f", "summary"], onlyWarned)).code).toBe(0);
    expect((await cli(["content", "-f", "summary", "--max-warnings", "0"], onlyWarned)).code).toBe(1);
    const colored = await cli(["content", "-f", "summary"], onlyWarned, { isTTY: true });
    expect(colored.out).toContain("\u001b[33mwarn \u001b[0m");
    const wrong = await cli(["content", "-f", "table"], onlyWarned);
    expect(wrong.code).toBe(2);
    expect(wrong.err).toContain("--format must be pretty, summary, json or github");
  });

  it("checks the current folder when no path is given, and reads the config file there", async () => {
    const dir = tempProject({
      "content/bad.md": bad,
      "honest-lint.config.json": JSON.stringify({ rules: { "phrases/stock": "off" } }),
    });
    expect((await cli([], dir)).code).toBe(0);
    expect((await cli(["--rule", "phrases/stock=error"], dir)).code).toBe(1);
  });

  it("applies --rule and --config", async () => {
    const dir = tempProject({ "content/bad.md": bad, "strict.json": JSON.stringify({ formats: { guide: { minWords: 2000 } } }) });
    expect((await cli(["content", "--rule", "phrases/stock=off"], dir)).code).toBe(0);
    expect((await cli(["content", "--rule", "phrases/stock=warn"], dir)).code).toBe(0);
    const strict = await cli(["content", "-c", "strict.json", "--rule", "phrases/stock=off"], dir);
    expect(strict.code).toBe(1);
    expect(strict.out).toContain("the guide format needs at least 2000");
  });

  it("prints JSON and GitHub annotations", async () => {
    const dir = tempProject({ "content/bad.md": bad });
    const json = JSON.parse((await cli(["content", "-f", "json"], dir)).out);
    expect(json).toEqual({
      findings: [
        {
          ruleId: "phrases/stock",
          severity: "error",
          message: 'stock phrase "delve into": say the specific thing instead',
          file: "content/bad.md",
          line: 13,
        },
      ],
      files: 1,
      errors: 1,
      warnings: 0,
    });
    const github = (await cli(["content", "-f", "github"], dir)).out.split("\n");
    expect(github[0]).toBe(
      '::error file=content/bad.md,line=13,title=phrases/stock::stock phrase "delve into": say the specific thing instead',
    );
  });

  it("uses colour only on a terminal, and not with NO_COLOR or --no-color", async () => {
    const dir = tempProject({ "content/bad.md": bad });
    const esc = String.fromCharCode(27);
    expect((await cli(["content"], dir, { isTTY: true })).out).toContain(esc);
    expect((await cli(["content"], dir)).out).not.toContain(esc);
    expect((await cli(["content"], dir, { isTTY: true, env: { NO_COLOR: "1" } })).out).not.toContain(esc);
    expect((await cli(["content", "--no-color"], dir, { isTTY: true })).out).not.toContain(esc);
  });

  it("exits 2 on bad usage, a bad config or no files", async () => {
    const dir = tempProject({ "content/good.md": good, "empty/notes.txt": "x", "bad.json": JSON.stringify({ nope: 1 }) });
    for (const args of [
      ["--nope"],
      ["content", "-f", "xml"],
      ["content", "--rule", "phrases/stock"],
      ["content", "--max-warnings", "few"],
      ["missing-folder"],
      ["empty"],
    ]) {
      const result = await cli(args, dir);
      expect(result.code, args.join(" ")).toBe(2);
      expect(result.err).toContain("--help");
    }
    const config = await cli(["content", "-c", "bad.json"], dir);
    expect(config).toMatchObject({ code: 2, out: "" });
    expect(config.err).toMatch(/^Config error: Unknown option nope/);
    expect((await cli(["content", "--rule", "no/such-rule=off"], dir)).err).toMatch(
      /Config error: rules: there is no rule called "no\/such-rule"/,
    );
    const out: string[] = [];
    expect(await runCli(["content", "--now", "someday"], { out: (text) => out.push(text), err: (text) => out.push(text), cwd: dir })).toBe(
      2,
    );
  });

  it("--init writes a starter config that loads, and refuses to overwrite one", async () => {
    const dir = tempProject({ "content/good.md": good });
    expect((await cli(["--init"], dir)).out).toBe("Wrote honest-lint.config.mjs");
    expect(readFileSync(join(dir, "honest-lint.config.mjs"), "utf8")).toBe(STARTER_CONFIG);
    expect((await cli(["content"], dir)).code).toBe(0);
    const again = await cli(["--init"], dir);
    expect(again.code).toBe(2);
    expect(again.err).toContain("already exists");
  });

  it("finds near-duplicates across the files of one run", async () => {
    const body = Array.from({ length: 900 }, (_, i) => `w${i}`).join(" ");
    const dir = tempProject({ "content/a.md": post({ body }), "content/b.md": post({ body: `${body} and a few more words` }) });
    const result = await cli(["content"], dir);
    expect(result.code).toBe(1);
    expect(result.out).toMatch(/99% the same as content\/b\.md/);
    expect(result.out).toMatch(/2 problems \(2 errors, 0 warnings\) in 2 of 2 files/);
  });
});

describe("output", () => {
  const result = {
    files: 3,
    errors: 1,
    warnings: 1,
    findings: [
      { ruleId: "depth/min-words", severity: "error" as const, message: "too short", file: "a.md", line: 9 },
      { ruleId: "voice/first-person-opinion", severity: "warn" as const, message: "a | b", file: "b.md", line: 120 },
    ],
  };

  it("aligns line numbers", () => {
    expect(formatPretty(result).split("\n")).toEqual([
      "a.md",
      "    9  error  too short  depth/min-words",
      "",
      "b.md",
      "  120  warn   a | b  voice/first-person-opinion",
      "",
      "✖ 2 problems (1 error, 1 warning) in 2 of 3 files",
    ]);
  });

  it("counts findings by rule in the summary format, most first", () => {
    const many = {
      files: 20,
      errors: 5,
      warnings: 3,
      findings: [
        { ruleId: "voice/first-person-opinion", severity: "warn" as const, message: "m", file: "a.md", line: 1 },
        { ruleId: "depth/min-words", severity: "error" as const, message: "m", file: "a.md", line: 1 },
        { ruleId: "phrases/stock", severity: "error" as const, message: "m", file: "a.md", line: 2 },
        { ruleId: "phrases/stock", severity: "error" as const, message: "m", file: "a.md", line: 3 },
        { ruleId: "phrases/stock", severity: "error" as const, message: "m", file: "b.md", line: 3 },
        { ruleId: "freshness/stale-prices", severity: "error" as const, message: "m", file: "c.md", line: 1 },
        { ruleId: "freshness/stale-prices", severity: "warn" as const, message: "m", file: "d.md", line: 1 },
        { ruleId: "depth/min-words", severity: "error" as const, message: "m", file: "b.md", line: 1 },
        { ruleId: "voice/first-person-opinion", severity: "warn" as const, message: "m", file: "a.md", line: 7 },
      ],
    };
    // Ten more of one rule, so the count column has to line up.
    for (let i = 0; i < 10; i += 1)
      many.findings.push({ ruleId: "sources/min-count", severity: "error", message: "m", file: `f${i}.md`, line: 1 });
    many.errors += 10;
    expect(formatSummary(many).split("\n")).toEqual([
      "sources/min-count           error  10 findings in 10 files",
      "phrases/stock               error   3 findings in 2 files",
      "depth/min-words             error   2 findings in 2 files",
      "freshness/stale-prices      error   2 findings in 2 files (1 warning)",
      "voice/first-person-opinion  warn    2 findings in 1 file",
      "",
      "✖ 19 problems (15 errors, 3 warnings) in 14 of 20 files",
    ]);
    expect(formatSummary(result).split("\n")).toEqual([
      "depth/min-words             error  1 finding in 1 file",
      "voice/first-person-opinion  warn   1 finding in 1 file",
      "",
      "✖ 2 problems (1 error, 1 warning) in 2 of 3 files",
    ]);
    expect(formatSummary(result, { quiet: true }).split("\n")[0]).toBe("depth/min-words  error  1 finding in 1 file");
    expect(formatSummary({ files: 2, errors: 0, warnings: 0, findings: [] })).toBe("✔ 2 files checked, no problems");
  });

  it("writes a markdown summary and escapes table pipes", () => {
    const markdown = formatMarkdown(result);
    expect(markdown).toContain("| a.md | 9 | error | too short | `depth/min-words` |");
    expect(markdown).toContain("a \\| b");
    expect(formatMarkdown({ files: 2, errors: 0, warnings: 0, findings: [] })).toBe("### honest-lint\n\n2 files checked, no problems\n");
  });
});

describe("Action", () => {
  function setup(files: Record<string, string>, inputs: Record<string, string>) {
    const dir = tempProject({ ...files, "gh/output": "", "gh/summary": "" });
    const env: Record<string, string> = { GITHUB_OUTPUT: join(dir, "gh/output"), GITHUB_STEP_SUMMARY: join(dir, "gh/summary") };
    for (const [name, value] of Object.entries({ now: "2026-06-15", ...inputs })) env[`INPUT_${name.toUpperCase()}`] = value;
    const lines: string[] = [];
    const run = () => runAction({ env, out: (text) => lines.push(text), cwd: dir });
    const outputs = () =>
      Object.fromEntries(
        readFileSync(env.GITHUB_OUTPUT as string, "utf8")
          .trim()
          .split(/\r?\n/)
          .map((line) => line.split("=")),
      );
    return { dir, env, lines, run, outputs };
  }

  it("reads inputs the way the runner passes them", () => {
    expect(getInput({ "INPUT_MAX-WARNINGS": " 3 " }, "max-warnings")).toBe("3");
  });

  it("passes clean content and writes outputs and a summary", async () => {
    const action = setup({ "content/good.md": good }, { paths: "content" });
    expect(await action.run()).toBe(0);
    expect(action.outputs()).toEqual({ errors: "0", warnings: "0", files: "1" });
    expect(readFileSync(action.env.GITHUB_STEP_SUMMARY as string, "utf8")).toContain("1 file checked, no problems");
  });

  it("fails on errors and annotates the file and line", async () => {
    const action = setup({ "content/bad.md": bad, "docs/warned.md": warned }, { paths: "content\ndocs" });
    expect(await action.run()).toBe(1);
    const output = action.lines.join("\n");
    expect(output).toContain("::error file=content/bad.md,line=13,title=phrases/stock::");
    expect(output).toContain("::warning file=docs/warned.md,line=13,title=voice/first-person-opinion::");
    expect(action.outputs()).toEqual({ errors: "1", warnings: "1", files: "2" });
  });

  it("honours max-warnings and a named config file", async () => {
    const files = { "content/warned.md": warned, "lint.json": JSON.stringify({ rules: { "voice/first-person-opinion": "off" } }) };
    expect(await setup(files, { paths: "content" }).run()).toBe(0);
    expect(await setup(files, { paths: "content", "max-warnings": "0" }).run()).toBe(1);
    expect(await setup(files, { paths: "content", "max-warnings": "0", config: "lint.json" }).run()).toBe(0);
  });

  it("reports a bad config or input as an error annotation", async () => {
    const config = setup({ "content/good.md": good, "honest-lint.config.json": JSON.stringify({ nope: true }) }, { paths: "content" });
    expect(await config.run()).toBe(2);
    expect(config.lines[0]).toMatch(/^::error::Unknown option nope/);
    const input = setup({ "content/good.md": good }, { paths: "content", "max-warnings": "lots" });
    expect(await input.run()).toBe(2);
    expect(existsSync(join(input.dir, "content/good.md"))).toBe(true);
    for (const value of ["1.5", "-1", "Infinity"]) {
      expect(await setup({ "content/good.md": good }, { paths: "content", "max-warnings": value }).run()).toBe(2);
    }
  });

  it("warns, without failing, when there is nothing to lint", async () => {
    const action = setup({ "content/notes.txt": "x" }, { paths: "content" });
    writeFileSync(join(action.dir, "content/notes.txt"), "still not markdown");
    expect(await action.run()).toBe(0);
    expect(action.lines.join("\n")).toContain("::warning::honest-lint found no markdown files");
  });
});
