export type Severity = "error" | "warn";
export type RuleSetting = Severity | "off";

export interface Source {
  /** The URL as written. Empty when the entry had none. */
  url: string;
  /** Publisher or title given with the URL, when there is one. */
  name?: string;
  /** 1-based line in the file. */
  line: number;
  /** `frontmatter` for the `sources:` field, `body` for links under a Sources or References heading. */
  from: "frontmatter" | "body";
}

export interface Heading {
  level: number;
  text: string;
  /** 1-based line in the file. */
  line: number;
}

/** One markdown file, parsed once and handed to every rule. */
export interface Doc {
  /** Path as given on the command line or to `lintText`, with forward slashes. */
  path: string;
  /** The front matter `slug`, or the file name without its extension. */
  slug: string;
  /** The front matter `format`, or the configured default. */
  format: string;
  /** Front matter, parsed. Empty when the file has none. */
  data: Record<string, unknown>;
  /** The whole file. */
  raw: string;
  /** Markdown after the front matter. */
  body: string;
  /** 1-based line of the first body line in the file. */
  bodyLine: number;
  /** The body as a reader sees it: no markup, no code blocks, no Sources section. */
  text: string;
  /**
   * The body with code, URLs, quoted passages, HTML comments and the Sources section blanked out.
   * Same length and line breaks as `body`, so a match offset maps straight to a line.
   */
  prose: string;
  /**
   * The body with only code blocks, comments, URLs and the Sources section blanked out.
   * Inline code and quoted text are kept. Same offsets as `body`.
   */
  copy: string;
  /** Words in `text`, not counting URLs or raw HTML tag names. */
  words: number;
  headings: Heading[];
  /** True when the body has a markdown table that renders as a table. */
  hasTable: boolean;
  /** Sources from the front matter and from the Sources or References section. */
  sources: Source[];
  /** Set when the front matter could not be read. `data` is then empty. */
  frontmatterError?: { message: string; line: number };
  /** 1-based line of a front matter field, or 1 when it is absent. */
  fieldLine(name: string): number;
  /** 1-based file line for an offset into `body` or `prose`. */
  lineAt(offset: number): number;
}

export interface Finding {
  ruleId: string;
  severity: Severity;
  message: string;
  /** Path of the file, as in `Doc.path`. */
  file: string;
  /** 1-based line. */
  line: number;
}

export interface Report {
  message: string;
  /** 1-based file line. Default 1. */
  line?: number;
  /** Required in `checkAll`; in `check` it defaults to the document being checked. */
  doc?: Doc;
  /** A rule may report a warning even when it is configured as an error. It cannot raise a warning to an error. */
  severity?: Severity;
}

export interface RuleContext {
  config: ResolvedConfig;
  /** The time the run treats as "now". Fixed with `--now` so freshness checks are repeatable. */
  now: Date;
  /** Free-form `settings` from the config file, for plugin rules. */
  settings: Record<string, unknown>;
  /** The resolved format definition for a document. */
  formatOf(doc: Doc): FormatRules;
  report(report: Report): void;
}

export interface Rule {
  /** Unique id, by convention `group/name`. Plugin rules use the plugin name as the group. */
  id: string;
  /** One sentence, shown by `honest-lint --list-rules`. */
  description: string;
  /** Severity when the config does not set one. Default `error`. */
  severity?: Severity;
  /** Called once per document. */
  check?(doc: Doc, ctx: RuleContext): void;
  /** Called once with every document, for rules that compare files. */
  checkAll?(docs: readonly Doc[], ctx: RuleContext): void;
}

export interface Plugin {
  name: string;
  rules: Rule[];
}

export interface FormatRules {
  /** Minimum words in the body. */
  minWords: number;
  /** Minimum usable sources. */
  minSources: number;
  /** At least one source must be on `sources.primaryDomains`. */
  requirePrimarySource: boolean;
  /** The body must have a rendered table or a worked figure. */
  requireOwnWork: boolean;
}

export interface Config {
  /** Globs of files to lint inside the given paths. Default: every .md, .mdx and .markdown file. */
  include?: string[];
  /** Globs to skip. Added to the built-in list (node_modules, dot folders, README, CHANGELOG, LICENSE...). */
  exclude?: string[];
  /** Front matter field names. */
  fields?: Partial<FieldNames>;
  /** Front matter fields every file must have. Default `["title", "description", "date"]`. */
  requiredFields?: string[];
  /** Format used when a file has no `format` field. Default `guide`. */
  defaultFormat?: string;
  /** Format definitions. Merged over the built-in ones; a format lists only what it changes. */
  formats?: Record<string, Partial<FormatRules>>;
  sources?: Partial<SourcesConfig>;
  phrases?: Partial<PhrasesConfig>;
  duplicates?: Partial<DuplicatesConfig>;
  freshness?: Partial<FreshnessConfig>;
  /** Length bounds for the description field. */
  description?: Partial<DescriptionConfig>;
  codes?: Partial<CodesConfig>;
  slugs?: Partial<SlugsConfig>;
  /** Severity per rule id: `error`, `warn` or `off`. */
  rules?: Record<string, RuleSetting>;
  /** Plugin objects, or module names / paths to import (resolved from the config file's folder). */
  plugins?: (Plugin | string)[];
  /** Anything your plugin rules need. Passed through untouched. */
  settings?: Record<string, unknown>;
}

export interface FieldNames {
  format: string;
  slug: string;
  sources: string;
  /** Publication date. */
  date: string;
  /** Last content change. */
  updated: string;
  /** The day the facts were last checked against their sources. */
  checked: string;
  /** The summary shown in search results and link previews. */
  description: string;
}

export interface SourcesConfig {
  /** Hosts that never count as a source. Replaces the built-in list (forums and social sites). */
  deny: string[];
  /** Hosts that count even though `deny` or the forum-host check would refuse them. */
  allow: string[];
  /** Refuse hosts that look like a forum (`forum.example.com`, `forums.example.com`). Default true. */
  denyForumHosts: boolean;
  /** Hosts that count as a primary source: the organisation itself, a regulator, a government body. */
  primaryDomains: string[];
  /** Headings (lower case) whose links are read as sources and whose text is not body copy. */
  sectionHeadings: string[];
}

export interface PhrasesConfig {
  /** Extra stock phrases to reject. */
  ban: string[];
  /** Built-in phrases to permit. */
  allow: string[];
}

export interface DuplicatesConfig {
  /** Jaccard similarity of word shingles at or above which two files are near-duplicates. Default 0.45. */
  threshold: number;
  /** Words per shingle. Default 5. */
  shingleSize: number;
  /** Files with fewer words than this are not compared. Default 50. */
  minWords: number;
}

export interface FreshnessConfig {
  /** A file with price facts warns when its checked date is older than this. Default 60. */
  warnAfterDays: number;
  /** ...and fails when older than this. Default 90. */
  errorAfterDays: number;
}

export interface DescriptionConfig {
  /** Fewer characters than this is reported. Default 50. */
  minLength: number;
  /** More characters than this is reported. Default 160. */
  maxLength: number;
}

export interface CodesConfig {
  /** Coupon codes the text may name. Anything else that looks like a code is reported. */
  allowed: string[];
  /** A text file of allowed codes, one per line (`#` comments allowed). Resolved from the config file's folder. */
  allowedFile: string | null;
}

export interface SlugsConfig {
  /** Regular expressions (as strings) for slugs that mark a mass-produced variant of another page. */
  templatePatterns: string[];
}

export interface ResolvedConfig {
  include: string[];
  exclude: string[];
  fields: FieldNames;
  requiredFields: string[];
  defaultFormat: string;
  formats: Record<string, FormatRules>;
  sources: SourcesConfig;
  phrases: PhrasesConfig;
  duplicates: DuplicatesConfig;
  freshness: FreshnessConfig;
  description: DescriptionConfig;
  codes: CodesConfig;
  slugs: SlugsConfig;
  rules: Record<string, RuleSetting>;
  plugins: Plugin[];
  settings: Record<string, unknown>;
}

export interface LintResult {
  findings: Finding[];
  /** Number of files checked. */
  files: number;
  errors: number;
  warnings: number;
}
