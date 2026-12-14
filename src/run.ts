import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { defaultConfig, loadConfig } from "./config.js";
import { lint } from "./engine.js";
import { findFiles } from "./files.js";
import type { LintResult, ResolvedConfig, RuleSetting } from "./types.js";

export interface RunFilesOptions {
  /** Files and folders to lint. Default: the working folder. */
  paths?: readonly string[];
  cwd?: string;
  /** Path to a config file. Default: honest-lint.config.{mjs,js,json} in `cwd`. */
  configFile?: string;
  /** A config that is already resolved; skips the config file. */
  config?: ResolvedConfig;
  /** Rule settings that override the config file, as from `--rule id=off`. */
  rules?: Record<string, RuleSetting>;
  now?: Date;
}

/** Loads the config, finds the files, reads them and lints them. What the CLI and the Action run. */
export async function runFiles(options: RunFilesOptions = {}): Promise<LintResult & { configFile: string | null }> {
  const cwd = options.cwd ?? process.cwd();
  const loaded = options.config ? { config: options.config, file: null } : await loadConfig({ cwd, file: options.configFile });
  const config: ResolvedConfig = options.rules ? { ...loaded.config, rules: { ...loaded.config.rules, ...options.rules } } : loaded.config;
  const files = findFiles(options.paths ?? ["."], config, cwd);
  const inputs = files.map((path) => ({ path, content: readFileSync(resolve(cwd, path), "utf8") }));
  const result = lint(inputs, { config: markResolved(config), now: options.now });
  return { ...result, configFile: loaded.file };
}

/** A copy made with spread loses the "resolved" mark; rebuild it on a fresh default so `lint` does not re-resolve. */
function markResolved(config: ResolvedConfig): ResolvedConfig {
  return Object.assign(defaultConfig(), config);
}
