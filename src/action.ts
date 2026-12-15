import { appendFileSync } from "node:fs";
import { EOL } from "node:os";
import { ConfigError } from "./config.js";
import { formatGithub, formatMarkdown, formatPretty } from "./format.js";
import { runFiles } from "./run.js";

type Env = Record<string, string | undefined>;

/** GitHub passes `with: max-warnings:` as the env var `INPUT_MAX-WARNINGS`. */
export function getInput(env: Env, name: string): string {
  return (env[`INPUT_${name.replace(/ /g, "_").toUpperCase()}`] ?? "").trim();
}

const escapeData = (text: string): string => text.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");

/** Runs the Action and returns the process exit code. */
export async function runAction(io: { env: Env; out: (text: string) => void; cwd?: string }): Promise<number> {
  const { env, out } = io;
  const setOutput = (name: string, value: string | number) => {
    if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `${name}=${value}${EOL}`);
  };
  try {
    const paths = getInput(env, "paths")
      .split(/\r?\n/)
      .map((path) => path.trim())
      .filter(Boolean);
    const maxWarningsInput = getInput(env, "max-warnings");
    const maxWarnings = maxWarningsInput === "" ? Number.POSITIVE_INFINITY : Number(maxWarningsInput);
    if (maxWarningsInput !== "" && (!Number.isInteger(maxWarnings) || maxWarnings < 0))
      throw new ConfigError(`max-warnings must be a whole number (got "${maxWarningsInput}")`);
    const nowInput = getInput(env, "now");
    const now = nowInput ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(nowInput) ? `${nowInput}T12:00:00Z` : nowInput) : undefined;
    if (now && Number.isNaN(now.getTime())) throw new ConfigError(`now must be a date such as 2026-01-31 (got "${nowInput}")`);

    const result = await runFiles({
      paths: paths.length > 0 ? paths : ["."],
      cwd: io.cwd,
      configFile: getInput(env, "config") || undefined,
      now,
    });
    const { configFile: _configFile, ...lintResult } = result;
    out(formatPretty(lintResult));
    out(formatGithub(lintResult));
    setOutput("errors", result.errors);
    setOutput("warnings", result.warnings);
    setOutput("files", result.files);
    if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, `${formatMarkdown(lintResult)}${EOL}`);
    if (result.files === 0) {
      out("::warning::honest-lint found no markdown files in the given paths");
      return 0;
    }
    return result.errors > 0 || result.warnings > maxWarnings ? 1 : 0;
  } catch (error) {
    out(`::error::${escapeData(error instanceof Error ? error.message : String(error))}`);
    return 2;
  }
}
