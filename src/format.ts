import type { Finding, LintResult } from "./types.js";

export type OutputFormat = "pretty" | "summary" | "json" | "github";

const plural = (count: number, word: string): string => `${count} ${word}${count === 1 ? "" : "s"}`;

function byFile(findings: readonly Finding[]): Map<string, Finding[]> {
  const groups = new Map<string, Finding[]>();
  for (const finding of findings) {
    const list = groups.get(finding.file);
    if (list) list.push(finding);
    else groups.set(finding.file, [finding]);
  }
  return groups;
}

export function summaryLine(result: LintResult): string {
  if (result.findings.length === 0) return `${plural(result.files, "file")} checked, no problems`;
  const files = new Set(result.findings.map((finding) => finding.file)).size;
  return `${plural(result.findings.length, "problem")} (${plural(result.errors, "error")}, ${plural(result.warnings, "warning")}) in ${files} of ${plural(result.files, "file")}`;
}

function lastLine(result: LintResult, paint: (code: number, text: string) => string): string {
  const summary = summaryLine(result);
  return result.errors > 0 ? paint(31, `✖ ${summary}`) : result.warnings > 0 ? paint(33, `⚠ ${summary}`) : paint(32, `✔ ${summary}`);
}

/** Findings grouped by file, one per line, with the rule id at the end. */
export function formatPretty(result: LintResult, options: { color?: boolean; quiet?: boolean } = {}): string {
  const paint = (code: number, text: string) => (options.color ? `\u001b[${code}m${text}\u001b[0m` : text);
  const findings = options.quiet ? result.findings.filter((finding) => finding.severity === "error") : result.findings;
  const lines: string[] = [];
  const lineWidth = Math.max(1, ...findings.map((finding) => String(finding.line).length));
  for (const [file, group] of byFile(findings)) {
    lines.push(paint(4, file));
    for (const finding of group) {
      const level = finding.severity === "error" ? paint(31, "error") : paint(33, "warn ");
      lines.push(`  ${String(finding.line).padStart(lineWidth)}  ${level}  ${finding.message}  ${paint(2, finding.ruleId)}`);
    }
    lines.push("");
  }
  lines.push(lastLine(result, paint));
  return lines.join("\n");
}

/**
 * One line per rule: its level, how many findings and how many files, most findings first.
 * A rule that reported both errors and warnings shows as error, with the warnings counted after.
 */
export function formatSummary(result: LintResult, options: { color?: boolean; quiet?: boolean } = {}): string {
  const paint = (code: number, text: string) => (options.color ? `\u001b[${code}m${text}\u001b[0m` : text);
  const findings = options.quiet ? result.findings.filter((finding) => finding.severity === "error") : result.findings;
  const rules = new Map<string, { count: number; errors: number; files: Set<string> }>();
  for (const finding of findings) {
    let rule = rules.get(finding.ruleId);
    if (!rule) {
      rule = { count: 0, errors: 0, files: new Set() };
      rules.set(finding.ruleId, rule);
    }
    rule.count += 1;
    if (finding.severity === "error") rule.errors += 1;
    rule.files.add(finding.file);
  }
  const rows = [...rules].sort(([a, x], [b, y]) => y.count - x.count || (a < b ? -1 : a > b ? 1 : 0));
  const idWidth = Math.max(0, ...rows.map(([id]) => id.length));
  const countWidth = Math.max(0, ...rows.map(([, rule]) => String(rule.count).length));
  const lines = rows.map(([id, rule]) => {
    const level = rule.errors > 0 ? paint(31, "error") : paint(33, "warn ");
    const warnings = rule.errors > 0 && rule.errors < rule.count ? ` (${plural(rule.count - rule.errors, "warning")})` : "";
    const count = `${String(rule.count).padStart(countWidth)} finding${rule.count === 1 ? "" : "s"}`;
    return `${id.padEnd(idWidth)}  ${level}  ${count} in ${plural(rule.files.size, "file")}${warnings}`;
  });
  if (lines.length) lines.push("");
  lines.push(lastLine(result, paint));
  return lines.join("\n");
}

export function formatJson(result: LintResult): string {
  return JSON.stringify(result, null, 2);
}

const escapeData = (text: string): string => text.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
const escapeProperty = (text: string): string => escapeData(text).replace(/:/g, "%3A").replace(/,/g, "%2C");

/** GitHub Actions workflow commands: each finding becomes an annotation on the file and line. */
export function formatGithub(result: LintResult): string {
  const lines = result.findings.map(
    (finding) =>
      `::${finding.severity === "error" ? "error" : "warning"} file=${escapeProperty(finding.file)},line=${finding.line},title=${escapeProperty(finding.ruleId)}::${escapeData(finding.message)}`,
  );
  lines.push(summaryLine(result));
  return lines.join("\n");
}

/** A markdown table for the GitHub step summary. */
export function formatMarkdown(result: LintResult, limit = 100): string {
  const lines = [`### honest-lint`, "", summaryLine(result), ""];
  if (result.findings.length > 0) {
    lines.push("| File | Line | Level | Problem | Rule |", "| --- | --- | --- | --- | --- |");
    for (const finding of result.findings.slice(0, limit)) {
      lines.push(
        `| ${finding.file} | ${finding.line} | ${finding.severity} | ${finding.message.replace(/\|/g, "\\|")} | \`${finding.ruleId}\` |`,
      );
    }
    if (result.findings.length > limit) lines.push("", `...and ${result.findings.length - limit} more.`);
  }
  return lines.join("\n");
}

export function format(result: LintResult, kind: OutputFormat, options: { color?: boolean; quiet?: boolean } = {}): string {
  if (kind === "json") return formatJson(result);
  if (kind === "github") return formatGithub(result);
  if (kind === "summary") return formatSummary(result, options);
  return formatPretty(result, options);
}
