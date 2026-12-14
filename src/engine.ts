import { ConfigError, isResolvedConfig, resolveConfig } from "./config.js";
import { parseDoc } from "./document.js";
import { builtinRules } from "./rules/index.js";
import type { Config, Doc, Finding, FormatRules, LintResult, ResolvedConfig, Rule, RuleContext, Severity } from "./types.js";

export interface LintInput {
  path: string;
  content: string;
}

export interface LintOptions {
  /** A raw config object or one already resolved by `loadConfig`. Default: the built-in defaults. */
  config?: Config | ResolvedConfig;
  /** The time treated as "now" by the freshness and date rules. Default: the real time. */
  now?: Date;
}

/** Built-in rules followed by plugin rules. Throws on a duplicate id or a setting for a rule that does not exist. */
export function allRules(config: ResolvedConfig): Rule[] {
  const rules: Rule[] = [...builtinRules];
  const ids = new Set(rules.map((rule) => rule.id));
  for (const plugin of config.plugins) {
    for (const rule of plugin.rules) {
      if (ids.has(rule.id)) throw new ConfigError(`Rule id "${rule.id}" (plugin ${plugin.name}) is already taken`);
      ids.add(rule.id);
      rules.push(rule);
    }
  }
  for (const id of Object.keys(config.rules)) {
    if (!ids.has(id)) throw new ConfigError(`rules: there is no rule called "${id}". Run honest-lint --list-rules to see them.`);
  }
  return rules;
}

interface Disables {
  /** Rule ids switched off for the whole file. `*` means all. */
  file: Set<string>;
  /** Line number to rule ids switched off on that line. */
  lines: Map<number, Set<string>>;
}

const DIRECTIVE = /(?:<!--|\{\/\*)\s*honest-lint-(disable-next-line|disable)\b([^>*]*?)(?:-->|\*\/\})/g;

/** Reads `<!-- honest-lint-disable rule-id -->` and `<!-- honest-lint-disable-next-line rule-id -->` comments. */
export function readDisables(raw: string): Disables {
  const disables: Disables = { file: new Set(), lines: new Map() };
  for (const match of raw.matchAll(DIRECTIVE)) {
    const ids = (match[2] ?? "")
      .split(/[\s,]+/)
      .map((id) => id.trim())
      .filter(Boolean);
    const set = ids.length > 0 ? ids : ["*"];
    if (match[1] === "disable") for (const id of set) disables.file.add(id);
    else {
      const end = match.index + match[0].length;
      const line = raw.slice(0, end).split("\n").length + 1;
      const existing = disables.lines.get(line) ?? new Set<string>();
      for (const id of set) existing.add(id);
      disables.lines.set(line, existing);
    }
  }
  return disables;
}

function isDisabled(disables: Disables, ruleId: string, line: number): boolean {
  if (disables.file.has("*") || disables.file.has(ruleId)) return true;
  const onLine = disables.lines.get(line);
  return onLine !== undefined && (onLine.has("*") || onLine.has(ruleId));
}

/** Lints documents that are already parsed. Use `lint` unless you build `Doc` objects yourself. */
export function lintDocs(docs: readonly Doc[], config: ResolvedConfig, now: Date = new Date()): LintResult {
  const rules = allRules(config);
  const findings: Finding[] = [];
  const disables = new Map<Doc, Disables>(docs.map((doc) => [doc, readDisables(doc.raw)]));
  const formatOf = (doc: Doc): FormatRules => config.formats[doc.format] ?? (config.formats[config.defaultFormat] as FormatRules);

  for (const rule of rules) {
    const setting = config.rules[rule.id] ?? rule.severity ?? "error";
    if (setting === "off") continue;
    const contextFor = (current: Doc | null): RuleContext => ({
      config,
      now,
      settings: config.settings,
      formatOf,
      report(report) {
        const doc = report.doc ?? current;
        if (!doc) throw new Error(`Rule ${rule.id}: report() inside checkAll needs a doc`);
        const line = Math.max(1, Math.floor(report.line ?? 1));
        if (isDisabled(disables.get(doc) ?? { file: new Set(), lines: new Map() }, rule.id, line)) return;
        const severity: Severity = setting === "warn" || report.severity === "warn" ? "warn" : "error";
        findings.push({ ruleId: rule.id, severity, message: report.message, file: doc.path, line });
      },
    });
    const crashed = (doc: Doc | undefined, error: unknown) => {
      findings.push({
        ruleId: rule.id,
        severity: "error",
        message: `rule crashed: ${error instanceof Error ? error.message : String(error)}`,
        file: doc?.path ?? docs[0]?.path ?? "",
        line: 1,
      });
    };
    if (rule.check) {
      for (const doc of docs) {
        try {
          rule.check(doc, contextFor(doc));
        } catch (error) {
          crashed(doc, error);
        }
      }
    }
    if (rule.checkAll && docs.length > 0) {
      try {
        rule.checkAll(docs, contextFor(null));
      } catch (error) {
        crashed(undefined, error);
      }
    }
  }

  const order = new Map(rules.map((rule, index) => [rule.id, index]));
  // The sort is stable, so findings from one rule on one line stay in the order they were reported.
  findings.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || (order.get(a.ruleId) ?? 0) - (order.get(b.ruleId) ?? 0));
  const errors = findings.filter((finding) => finding.severity === "error").length;
  return { findings, files: docs.length, errors, warnings: findings.length - errors };
}

/** Lints markdown given as text. This is the whole library in one call. */
export function lint(inputs: readonly LintInput[], options: LintOptions = {}): LintResult {
  const config = options.config && isResolvedConfig(options.config) ? options.config : resolveConfig(options.config);
  const docs = inputs.map((input) => parseDoc(input.path, input.content, config));
  return lintDocs(docs, config, options.now);
}

/** Lints one piece of markdown. Rules that compare files (near-duplicates) have nothing to compare against. */
export function lintText(content: string, options: LintOptions & { path?: string } = {}): LintResult {
  return lint([{ path: options.path ?? "untitled.md", content }], options);
}
