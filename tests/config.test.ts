import { afterEach, describe, expect, it } from "vitest";
import { ConfigError, DEFAULT_DENIED_SOURCES, defaultConfig, loadConfig, resolveConfig } from "../src/config.js";
import { cleanup, tempProject } from "./helpers.js";

afterEach(cleanup);

describe("resolveConfig", () => {
  it("has sensible defaults", () => {
    const config = defaultConfig();
    expect(config.defaultFormat).toBe("guide");
    expect(config.formats.guide).toEqual({ minWords: 900, minSources: 3, requirePrimarySource: false, requireOwnWork: false });
    expect(config.formats.news).toEqual({ minWords: 600, minSources: 3, requirePrimarySource: true, requireOwnWork: true });
    expect(config.duplicates.threshold).toBe(0.45);
    expect(config.freshness).toEqual({ warnAfterDays: 60, errorAfterDays: 90 });
    expect(config.sources.deny).toEqual([...DEFAULT_DENIED_SOURCES]);
    expect(config.requiredFields).toEqual(["title", "description", "date"]);
  });

  it("merges a format over the built-in one and adds new formats on the base", () => {
    const config = resolveConfig({ formats: { news: { minWords: 400 }, note: { minWords: 200, minSources: 1 } } });
    expect(config.formats.news).toEqual({ minWords: 400, minSources: 3, requirePrimarySource: true, requireOwnWork: true });
    expect(config.formats.note).toEqual({ minWords: 200, minSources: 1, requirePrimarySource: false, requireOwnWork: false });
    expect(config.formats.guide?.minWords).toBe(900);
  });

  it("merges sections key by key and keeps the built-in excludes", () => {
    const config = resolveConfig({
      sources: { allow: ["forum.example.org"] },
      exclude: ["**/drafts/**"],
      fields: { checked: "factsChecked" },
    });
    expect(config.sources.allow).toEqual(["forum.example.org"]);
    expect(config.sources.deny).toEqual([...DEFAULT_DENIED_SOURCES]);
    expect(config.exclude).toContain("**/node_modules/**");
    expect(config.exclude).toContain("**/drafts/**");
    expect(config.fields).toMatchObject({ checked: "factsChecked", date: "date" });
  });

  it("does not share state between resolved configs", () => {
    const first = resolveConfig();
    first.formats.guide = { minWords: 1, minSources: 0, requirePrimarySource: false, requireOwnWork: false };
    first.sources.deny.push("example.org");
    expect(resolveConfig().formats.guide?.minWords).toBe(900);
    expect(resolveConfig().sources.deny).not.toContain("example.org");
  });

  it("names the mistake in a bad config", () => {
    const bad = (input: unknown) => {
      try {
        resolveConfig(input as never);
      } catch (error) {
        expect(error).toBeInstanceOf(ConfigError);
        return (error as Error).message;
      }
      throw new Error("expected a ConfigError");
    };
    expect(bad({ minWords: 900 })).toMatch(/^Unknown option minWords\. Known: include, exclude/);
    expect(bad({ formats: { guide: { minWord: 5 } } })).toMatch(/Unknown option formats\.guide\.minWord\. Known: minWords, minSources/);
    expect(bad({ formats: { guide: { minWords: "900" } } })).toBe("formats.guide.minWords must be a number of at least 0");
    expect(bad({ duplicates: { threshold: 45 } })).toBe("duplicates.threshold must be a number from 0 to 1");
    expect(bad({ sources: { deny: "reddit.com" } })).toBe("sources.deny must be a list of strings");
    expect(bad({ sources: { denyForumHosts: "yes" } })).toBe("sources.denyForumHosts must be true or false");
    expect(bad({ defaultFormat: "essay" })).toMatch(/defaultFormat "essay" is not in formats \(guide, comparison, news, explainer\)/);
    expect(bad({ rules: { "phrases/stock": "warning" } })).toBe('rules.phrases/stock must be "error", "warn" or "off"');
    expect(bad({ slugs: { templatePatterns: ["("] } })).toMatch(/is not a valid regular expression/);
    expect(bad({ phrases: { allow: ["not a built-in phrase"] } })).toMatch(/is not a built-in phrase/);
    expect(bad([])).toBe("The config must be an object");
    expect(bad({ settings: [] })).toBe("settings must be an object");
  });
});

describe("loadConfig", () => {
  it("uses the defaults when there is no config file", async () => {
    const dir = tempProject({ "post.md": "x" });
    const loaded = await loadConfig({ cwd: dir });
    expect(loaded.file).toBeNull();
    expect(loaded.config.defaultFormat).toBe("guide");
  });

  it("reads a JSON config", async () => {
    const dir = tempProject({
      "honest-lint.config.json": JSON.stringify({ formats: { guide: { minWords: 300 } }, rules: { "codes/unlisted": "off" } }),
    });
    const loaded = await loadConfig({ cwd: dir });
    expect(loaded.file).toMatch(/honest-lint\.config\.json$/);
    expect(loaded.config.formats.guide?.minWords).toBe(300);
    expect(loaded.config.rules).toEqual({ "codes/unlisted": "off" });
  });

  it("reads a JavaScript config and prefers it to JSON", async () => {
    const dir = tempProject({
      "honest-lint.config.mjs": "export default { defaultFormat: 'news' };",
      "honest-lint.config.json": JSON.stringify({ defaultFormat: "comparison" }),
    });
    expect((await loadConfig({ cwd: dir })).config.defaultFormat).toBe("news");
  });

  it("reads the file named with --config, and fails when it is missing or broken", async () => {
    const dir = tempProject({
      "configs/strict.json": JSON.stringify({ duplicates: { threshold: 0.3 } }),
      "broken.json": "{ nope",
      "empty.mjs": "export const x = 1;",
    });
    expect((await loadConfig({ cwd: dir, file: "configs/strict.json" })).config.duplicates.threshold).toBe(0.3);
    await expect(loadConfig({ cwd: dir, file: "missing.json" })).rejects.toThrow(/Config file not found: missing\.json/);
    await expect(loadConfig({ cwd: dir, file: "broken.json" })).rejects.toThrow(/Cannot read .*broken\.json/);
    await expect(loadConfig({ cwd: dir, file: "empty.mjs" })).rejects.toThrow(/no default export/);
  });

  it("imports plugins named by path, relative to the config file", async () => {
    const plugin = `export default { name: "local", rules: [{ id: "local/always", description: "Always reports, for the test.", check(doc, ctx) { ctx.report({ message: "hello" }); } }] };`;
    const dir = tempProject({
      "config/honest-lint.config.json": JSON.stringify({ plugins: ["./plugins/local.mjs"] }),
      "config/plugins/local.mjs": plugin,
    });
    const loaded = await loadConfig({ cwd: dir, file: "config/honest-lint.config.json" });
    expect(loaded.config.plugins.map((item) => item.name)).toEqual(["local"]);
    expect(loaded.config.plugins[0]?.rules[0]?.id).toBe("local/always");
  });

  it("fails clearly when a plugin cannot be found or is not a plugin", async () => {
    const dir = tempProject({
      "a/honest-lint.config.json": JSON.stringify({ plugins: ["honest-lint-plugin-that-does-not-exist"] }),
      "b/honest-lint.config.json": JSON.stringify({ plugins: ["./not-a-plugin.mjs"] }),
      "b/not-a-plugin.mjs": "export default { rules: 'none' };",
    });
    await expect(loadConfig({ cwd: `${dir}/a` })).rejects.toThrow(/Cannot find plugin "honest-lint-plugin-that-does-not-exist"/);
    await expect(loadConfig({ cwd: `${dir}/b` })).rejects.toThrow(/is not a plugin: expected \{ name, rules/);
  });

  it("reads allowed codes from a file next to the config, with comments", async () => {
    const dir = tempProject({
      "honest-lint.config.json": JSON.stringify({ codes: { allowed: ["EXAMPLE10"], allowedFile: "codes.txt" } }),
      "codes.txt": "# live codes\nEXAMPLE20\n\nEXAMPLE30 # ends in March\n",
    });
    expect((await loadConfig({ cwd: dir })).config.codes.allowed).toEqual(["EXAMPLE10", "EXAMPLE20", "EXAMPLE30"]);
    const missing = tempProject({ "honest-lint.config.json": JSON.stringify({ codes: { allowedFile: "nope.txt" } }) });
    await expect(loadConfig({ cwd: missing })).rejects.toThrow(/codes\.allowedFile: cannot read/);
  });
});
