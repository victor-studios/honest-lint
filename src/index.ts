export {
  CONFIG_FILES,
  ConfigError,
  DEFAULT_DENIED_SOURCES,
  DEFAULT_FORMATS,
  DEFAULT_TEMPLATE_SLUGS,
  defaultConfig,
  defineConfig,
  definePlugin,
  defineRule,
  isResolvedConfig,
  loadConfig,
  resolveConfig,
} from "./config.js";
export type { LoadedConfig } from "./config.js";
export { parseDoc } from "./document.js";
export { allRules, lint, lintDocs, lintText, readDisables } from "./engine.js";
export type { LintInput, LintOptions } from "./engine.js";
export { findFiles } from "./files.js";
export { format, formatGithub, formatJson, formatMarkdown, formatPretty, formatSummary, summaryLine } from "./format.js";
export type { OutputFormat } from "./format.js";
export { FrontmatterError, parseFrontmatter } from "./frontmatter.js";
export type { Frontmatter } from "./frontmatter.js";
export { analyzeMarkdown, hasRenderedTable, parseBlocks, plainInline } from "./markdown.js";
export { couponMentions, normalizeCode, unlistedCodes } from "./rules/codes.js";
export { hasOwnWork, hasWorkedFigure } from "./rules/depth.js";
export { similarPairs } from "./rules/duplicates.js";
export { checkedDate, dateValue, hasPriceFacts } from "./rules/freshness.js";
export { builtinRules } from "./rules/index.js";
export { STOCK_PHRASES, findStockPhrases } from "./rules/phrases.js";
export { isDeniedSource, isPrimarySource, isUsableSource, usableSources } from "./rules/sources.js";
export { isBylineLine, isTemplateSlug, stripBylineLines } from "./rules/structure.js";
export { runFiles } from "./run.js";
export type { RunFilesOptions } from "./run.js";
export {
  ageInDays,
  countWords,
  globToRegExp,
  hostOf,
  isHttpsUrl,
  jaccard,
  matchesAnyDomain,
  matchesDomain,
  maxSimilarity,
  shingles,
  slugify,
  wordsOf,
} from "./text.js";
export type {
  CodesConfig,
  Config,
  Doc,
  DuplicatesConfig,
  FieldNames,
  Finding,
  FormatRules,
  FreshnessConfig,
  Heading,
  LintResult,
  PhrasesConfig,
  Plugin,
  Report,
  ResolvedConfig,
  Rule,
  RuleContext,
  RuleSetting,
  Severity,
  SlugsConfig,
  Source,
  SourcesConfig,
} from "./types.js";
