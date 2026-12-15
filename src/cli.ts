#!/usr/bin/env node
import { existsSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { CONFIG_FILES, ConfigError, loadConfig } from "./config.js";
import { allRules } from "./engine.js";
import { type OutputFormat, format } from "./format.js";
import { runFiles } from "./run.js";
import type { RuleSetting } from "./types.js";

export const HELP = `Usage: honest-lint [options] [file-or-folder ...]

Checks markdown articles for evidence and substance: real sources, enough depth,
stock phrasing, unverifiable first-hand claims, stale prices, near-duplicate pages
and coupon codes that are not on your list. With no path it checks the current folder.

Options:
  -c, --config <file>     Config file (default: honest-lint.config.mjs, .js or .json)
  -f, --format <name>     Output: pretty (default), summary (findings counted by rule),
                          json or github (workflow annotations)
      --rule <id=level>   Set one rule to error, warn or off. Repeatable.
      --max-warnings <n>  Exit 1 when there are more than n warnings (default: no limit)
      --quiet             Show errors only
      --now <date>        Treat this date as today (YYYY-MM-DD), for repeatable freshness checks
      --no-color          Plain output
      --list-rules        Print every rule with its default level and exit
      --init              Write a starter honest-lint.config.mjs and exit
  -h, --help              Show this help
  -v, --version           Show the version

Exit codes: 0 no errors, 1 errors found (or too many warnings), 2 bad usage or config.`;

export const STARTER_CONFIG = `// honest-lint configuration. Every option is optional; these are the defaults you are most likely to change.
// Full reference: https://github.com/victor-studios/honest-lint/blob/main/docs/configuration.md

/** @type {import("@victor-studios/honest-lint").Config} */
export default {
  // Format used when a file has no "format:" in its front matter.
  defaultFormat: "guide",

  // What each format must reach. A format lists only what it changes.
  formats: {
    guide: { minWords: 900, minSources: 3 },
    news: { minWords: 600, minSources: 3, requirePrimarySource: true, requireOwnWork: true },
  },

  sources: {
    // Hosts that count as a primary source for formats with requirePrimarySource.
    primaryDomains: ["*.gov", "gov.uk", "europa.eu"],
    // Hosts that count even though they look like a forum or social site.
    allow: [],
  },

  // Coupon codes your articles are allowed to name. Anything else that looks like a code is reported.
  codes: { allowed: [] },

  // error, warn or off, per rule. Run "honest-lint --list-rules" to see them all.
  rules: {
    // "voice/first-person-opinion": "off",
  },
};
`;

export interface CliIo {
  out: (text: string) => void;
  err: (text: string) => void;
  cwd?: string;
  env?: Record<string, string | undefined>;
  isTTY?: boolean;
}

class UsageError extends Error {}

function version(): string {
  try {
    return (JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version?: string }).version ?? "unknown";
  } catch {
    return "unknown";
  }
}

/** Runs the CLI and returns the exit code. Never calls process.exit. */
export async function runCli(argv: readonly string[], io: CliIo): Promise<number> {
  const cwd = io.cwd ?? process.cwd();
  try {
    let parsed: ReturnType<typeof parse>;
    try {
      parsed = parse(argv);
    } catch (error) {
      throw new UsageError(error instanceof Error ? error.message : String(error));
    }
    const { values, positionals } = parsed;
    if (values.help) {
      io.out(HELP);
      return 0;
    }
    if (values.version) {
      io.out(version());
      return 0;
    }
    if (values.init) {
      const existing = CONFIG_FILES.find((name) => existsSync(join(cwd, name)));
      if (existing) throw new UsageError(`${existing} already exists`);
      writeFileSync(join(cwd, "honest-lint.config.mjs"), STARTER_CONFIG);
      io.out("Wrote honest-lint.config.mjs");
      return 0;
    }
    if (values["list-rules"]) {
      const { config } = await loadConfig({ cwd, file: values.config });
      const rules = allRules(config);
      const width = Math.max(...rules.map((rule) => rule.id.length));
      for (const rule of rules) {
        const level = config.rules[rule.id] ?? rule.severity ?? "error";
        io.out(`${rule.id.padEnd(width)}  ${level.padEnd(5)}  ${rule.description}`);
      }
      return 0;
    }

    const kind = (values.format ?? "pretty") as OutputFormat;
    if (!["pretty", "summary", "json", "github"].includes(kind))
      throw new UsageError(`--format must be pretty, summary, json or github (got "${values.format}")`);
    const rules: Record<string, RuleSetting> = {};
    for (const item of values.rule ?? []) {
      const match = item.match(/^([^=]+)=(error|warn|off)$/);
      if (!match) throw new UsageError(`--rule expects id=error, id=warn or id=off (got "${item}")`);
      rules[match[1] as string] = match[2] as RuleSetting;
    }
    let maxWarnings = Number.POSITIVE_INFINITY;
    if (values["max-warnings"] !== undefined) {
      maxWarnings = Number(values["max-warnings"]);
      if (!Number.isInteger(maxWarnings) || maxWarnings < 0) throw new UsageError("--max-warnings must be a whole number");
    }
    let now: Date | undefined;
    if (values.now !== undefined) {
      now = new Date(/^\d{4}-\d{2}-\d{2}$/.test(values.now) ? `${values.now}T12:00:00Z` : values.now);
      if (Number.isNaN(now.getTime())) throw new UsageError(`--now must be a date such as 2026-01-31 (got "${values.now}")`);
    }

    let result: Awaited<ReturnType<typeof runFiles>>;
    try {
      result = await runFiles({ paths: positionals, cwd, configFile: values.config, rules, now });
    } catch (error) {
      if (error instanceof ConfigError) throw error;
      throw new UsageError(error instanceof Error ? error.message : String(error));
    }
    if (result.files === 0)
      throw new UsageError(`No markdown files found in ${positionals.length > 0 ? positionals.join(", ") : "the current folder"}`);
    const { configFile: _configFile, ...lintResult } = result;
    const color = (kind === "pretty" || kind === "summary") && !values["no-color"] && io.isTTY === true && !io.env?.NO_COLOR;
    io.out(format(lintResult, kind, { color, quiet: values.quiet }));
    return result.errors > 0 || result.warnings > maxWarnings ? 1 : 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (error instanceof ConfigError) io.err(`Config error: ${message}`);
    else if (error instanceof UsageError) io.err(`${message}\nRun honest-lint --help for usage.`);
    else io.err(message);
    return 2;
  }
}

function parse(argv: readonly string[]) {
  return parseArgs({
    args: [...argv],
    allowPositionals: true,
    options: {
      config: { type: "string", short: "c" },
      format: { type: "string", short: "f" },
      rule: { type: "string", multiple: true },
      "max-warnings": { type: "string" },
      quiet: { type: "boolean" },
      now: { type: "string" },
      "no-color": { type: "boolean" },
      "list-rules": { type: "boolean" },
      init: { type: "boolean" },
      help: { type: "boolean", short: "h" },
      version: { type: "boolean", short: "v" },
    },
  });
}

function isMain(): boolean {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMain()) {
  runCli(process.argv.slice(2), {
    out: (text) => console.log(text),
    err: (text) => console.error(text),
    env: process.env,
    isTTY: process.stdout.isTTY,
  }).then(
    (code) => {
      process.exitCode = code;
    },
    (error: unknown) => {
      console.error(error instanceof Error ? error.message : error);
      process.exitCode = 2;
    },
  );
}
