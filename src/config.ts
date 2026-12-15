import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { STOCK_PHRASES } from "./rules/phrases.js";
import type { Config, FormatRules, Plugin, ResolvedConfig, Rule, RuleSetting } from "./types.js";

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

export const CONFIG_FILES = ["honest-lint.config.mjs", "honest-lint.config.js", "honest-lint.config.json"] as const;

/** Forums, Q&A sites, social networks and slide decks: anyone can post there, so they are not evidence. */
export const DEFAULT_DENIED_SOURCES: readonly string[] = [
  "reddit.com",
  "quora.com",
  "facebook.com",
  "instagram.com",
  "threads.net",
  "tiktok.com",
  "pinterest.com",
  "x.com",
  "twitter.com",
  "slideshare.net",
];

/** Slugs made by bolting a stock modifier onto another page's keyword. */
export const DEFAULT_TEMPLATE_SLUGS: readonly string[] = [
  // Any number except a year from 1900 to 2099: "-guide-289" is a variant, "-guide-2027" is not.
  "-guide-(?!(?:19|20)\\d{2}$)\\d+$",
  "-at-home-tips-that-work$",
  "-costs-and-options-explained$",
  "-common-mistakes-to-avoid$",
  "-complete-checklist$",
  "-\\d{4}-updated-guide$",
];

const BASE_FORMAT: FormatRules = { minWords: 900, minSources: 3, requirePrimarySource: false, requireOwnWork: false };

export const DEFAULT_FORMATS: Readonly<Record<string, FormatRules>> = {
  guide: { ...BASE_FORMAT },
  comparison: { ...BASE_FORMAT },
  // Short formats report someone else's rule, price or announcement, so they must cite that party
  // and add something of their own: a table or a worked figure.
  news: { minWords: 600, minSources: 3, requirePrimarySource: true, requireOwnWork: true },
  explainer: { minWords: 600, minSources: 3, requirePrimarySource: true, requireOwnWork: true },
};

export const DEFAULT_EXCLUDE: readonly string[] = [
  "**/node_modules/**",
  "**/.*/**",
  "**/README.md",
  "**/CHANGELOG.md",
  "**/CONTRIBUTING.md",
  "**/CODE_OF_CONDUCT.md",
  "**/SECURITY.md",
  "**/LICENSE.md",
  "**/AGENTS.md",
  "**/CLAUDE.md",
];

const resolved = new WeakSet<object>();

/** True for a config that came out of `resolveConfig` or `loadConfig`. */
export function isResolvedConfig(config: Config | ResolvedConfig): config is ResolvedConfig {
  return resolved.has(config);
}

export function defaultConfig(): ResolvedConfig {
  const config: ResolvedConfig = {
    include: ["**/*.md", "**/*.mdx", "**/*.markdown"],
    exclude: [...DEFAULT_EXCLUDE],
    fields: {
      format: "format",
      slug: "slug",
      sources: "sources",
      date: "date",
      updated: "updated",
      checked: "checked",
      description: "description",
    },
    requiredFields: ["title", "description", "date"],
    defaultFormat: "guide",
    formats: structuredClone(DEFAULT_FORMATS) as Record<string, FormatRules>,
    sources: {
      deny: [...DEFAULT_DENIED_SOURCES],
      allow: [],
      denyForumHosts: true,
      primaryDomains: ["*.gov", "gov.uk", "europa.eu"],
      sectionHeadings: ["sources", "references", "sources and references"],
    },
    phrases: { ban: [], allow: [] },
    duplicates: { threshold: 0.45, shingleSize: 5, minWords: 50 },
    freshness: { warnAfterDays: 60, errorAfterDays: 90 },
    description: { minLength: 50, maxLength: 160 },
    codes: { allowed: [], allowedFile: null },
    slugs: { templatePatterns: [...DEFAULT_TEMPLATE_SLUGS] },
    rules: {},
    plugins: [],
    settings: {},
  };
  resolved.add(config);
  return config;
}

const TOP_LEVEL = new Set<keyof Config>([
  "include",
  "exclude",
  "fields",
  "requiredFields",
  "defaultFormat",
  "formats",
  "sources",
  "phrases",
  "duplicates",
  "freshness",
  "description",
  "codes",
  "slugs",
  "rules",
  "plugins",
  "settings",
]);

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

function strings(value: unknown, name: string): string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) throw new ConfigError(`${name} must be a list of strings`);
  return value as string[];
}

function number(value: unknown, name: string, min: number, max = Number.POSITIVE_INFINITY): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
    throw new ConfigError(`${name} must be a number${Number.isFinite(max) ? ` from ${min} to ${max}` : ` of at least ${min}`}`);
  }
  return value;
}

function section<T extends object>(
  target: T,
  input: unknown,
  name: string,
  readers: { [K in keyof T]: (value: unknown, name: string) => T[K] },
): void {
  if (input === undefined) return;
  if (!isObject(input)) throw new ConfigError(`${name} must be an object`);
  for (const [key, value] of Object.entries(input)) {
    const reader = (readers as Record<string, ((value: unknown, name: string) => unknown) | undefined>)[key];
    if (!reader) throw new ConfigError(`Unknown option ${name}.${key}. Known: ${Object.keys(readers).join(", ")}`);
    (target as Record<string, unknown>)[key] = reader(value, `${name}.${key}`);
  }
}

const text = (value: unknown, name: string): string => {
  if (typeof value !== "string" || !value.trim()) throw new ConfigError(`${name} must be a non-empty string`);
  return value;
};
const flag = (value: unknown, name: string): boolean => {
  if (typeof value !== "boolean") throw new ConfigError(`${name} must be true or false`);
  return value;
};

export function isRule(value: unknown): value is Rule {
  return (
    isObject(value) &&
    typeof value.id === "string" &&
    typeof value.description === "string" &&
    (typeof value.check === "function" || typeof value.checkAll === "function")
  );
}

function checkPlugin(value: unknown, where: string): Plugin {
  if (!isObject(value) || typeof value.name !== "string" || !Array.isArray(value.rules)) {
    throw new ConfigError(`${where} is not a plugin: expected { name, rules: [...] }`);
  }
  for (const rule of value.rules) {
    if (!isRule(rule)) throw new ConfigError(`Plugin ${value.name} has a rule without an id, a description, or a check function`);
  }
  return value as unknown as Plugin;
}

/**
 * Checks a config object and fills in every default. Plugins given as strings must already be
 * loaded (see `loadConfig`); pass plugin objects when calling this directly.
 */
export function resolveConfig(input: Config = {}, baseDir = process.cwd()): ResolvedConfig {
  if (!isObject(input)) throw new ConfigError("The config must be an object");
  for (const key of Object.keys(input)) {
    if (!TOP_LEVEL.has(key as keyof Config)) throw new ConfigError(`Unknown option ${key}. Known: ${[...TOP_LEVEL].join(", ")}`);
  }
  const config = defaultConfig();
  if (input.include !== undefined) config.include = strings(input.include, "include");
  if (input.exclude !== undefined) config.exclude = [...DEFAULT_EXCLUDE, ...strings(input.exclude, "exclude")];
  if (input.requiredFields !== undefined) config.requiredFields = strings(input.requiredFields, "requiredFields");
  if (input.defaultFormat !== undefined) config.defaultFormat = text(input.defaultFormat, "defaultFormat");
  section(config.fields, input.fields, "fields", {
    format: text,
    slug: text,
    sources: text,
    date: text,
    updated: text,
    checked: text,
    description: text,
  });

  if (input.formats !== undefined) {
    if (!isObject(input.formats)) throw new ConfigError("formats must be an object of format name to rules");
    for (const [name, rules] of Object.entries(input.formats)) {
      const format: FormatRules = { ...(config.formats[name] ?? BASE_FORMAT) };
      section(format, rules, `formats.${name}`, {
        minWords: (value, label) => number(value, label, 0),
        minSources: (value, label) => number(value, label, 0),
        requirePrimarySource: flag,
        requireOwnWork: flag,
      });
      config.formats[name] = format;
    }
  }
  if (!config.formats[config.defaultFormat]) {
    throw new ConfigError(`defaultFormat "${config.defaultFormat}" is not in formats (${Object.keys(config.formats).join(", ")})`);
  }

  section(config.sources, input.sources, "sources", {
    deny: strings,
    allow: strings,
    denyForumHosts: flag,
    primaryDomains: strings,
    sectionHeadings: (value, name) => strings(value, name).map((item) => item.toLowerCase()),
  });
  section(config.phrases, input.phrases, "phrases", { ban: strings, allow: strings });
  section(config.duplicates, input.duplicates, "duplicates", {
    threshold: (value, name) => number(value, name, 0, 1),
    shingleSize: (value, name) => number(value, name, 1, 20),
    minWords: (value, name) => number(value, name, 0),
  });
  section(config.freshness, input.freshness, "freshness", {
    warnAfterDays: (value, name) => number(value, name, 0),
    errorAfterDays: (value, name) => number(value, name, 0),
  });
  section(config.description, input.description, "description", {
    minLength: (value, name) => number(value, name, 0),
    maxLength: (value, name) => number(value, name, 1),
  });
  if (config.description.minLength > config.description.maxLength) {
    throw new ConfigError(
      `description.minLength (${config.description.minLength}) must not be more than description.maxLength (${config.description.maxLength})`,
    );
  }
  section(config.codes, input.codes, "codes", {
    allowed: strings,
    allowedFile: (value, name) => (value === null ? null : text(value, name)),
  });
  section(config.slugs, input.slugs, "slugs", {
    templatePatterns: (value, name) => {
      const patterns = strings(value, name);
      for (const pattern of patterns) {
        try {
          new RegExp(pattern);
        } catch {
          throw new ConfigError(`${name}: "${pattern}" is not a valid regular expression`);
        }
      }
      return patterns;
    },
  });

  for (const phrase of config.phrases.allow) {
    if (!STOCK_PHRASES.includes(phrase.toLowerCase())) throw new ConfigError(`phrases.allow: "${phrase}" is not a built-in phrase`);
  }

  if (config.codes.allowedFile) {
    const file = isAbsolute(config.codes.allowedFile) ? config.codes.allowedFile : join(baseDir, config.codes.allowedFile);
    let body: string;
    try {
      body = readFileSync(file, "utf8");
    } catch {
      throw new ConfigError(`codes.allowedFile: cannot read ${file}`);
    }
    const fromFile = body
      .split(/\r?\n/)
      .map((line) => line.replace(/#.*$/, "").trim())
      .filter(Boolean);
    config.codes.allowed = [...config.codes.allowed, ...fromFile];
  }

  if (input.rules !== undefined) {
    if (!isObject(input.rules)) throw new ConfigError("rules must be an object of rule id to error, warn or off");
    for (const [id, setting] of Object.entries(input.rules)) {
      if (setting !== "error" && setting !== "warn" && setting !== "off") {
        throw new ConfigError(`rules.${id} must be "error", "warn" or "off"`);
      }
      config.rules[id] = setting as RuleSetting;
    }
  }
  if (input.plugins !== undefined) {
    if (!Array.isArray(input.plugins)) throw new ConfigError("plugins must be a list");
    config.plugins = input.plugins.map((plugin, index) => {
      if (typeof plugin === "string") throw new ConfigError(`Plugin "${plugin}" is a module name; use loadConfig() so it can be imported`);
      return checkPlugin(plugin, `plugins[${index}]`);
    });
  }
  if (input.settings !== undefined) {
    if (!isObject(input.settings)) throw new ConfigError("settings must be an object");
    config.settings = input.settings;
  }
  return config;
}

async function importPlugin(specifier: string, baseDir: string): Promise<Plugin> {
  let target: string;
  if (specifier.startsWith(".") || isAbsolute(specifier)) target = pathToFileURL(resolve(baseDir, specifier)).href;
  else {
    try {
      target = pathToFileURL(createRequire(join(baseDir, "noop.js")).resolve(specifier)).href;
    } catch {
      throw new ConfigError(`Cannot find plugin "${specifier}" from ${baseDir}`);
    }
  }
  let module: Record<string, unknown>;
  try {
    module = (await import(target)) as Record<string, unknown>;
  } catch (error) {
    throw new ConfigError(`Cannot load plugin "${specifier}": ${error instanceof Error ? error.message : String(error)}`);
  }
  return checkPlugin(module.default ?? module.plugin ?? module, `Plugin "${specifier}"`);
}

export interface LoadedConfig {
  config: ResolvedConfig;
  /** The file the config came from, or null when the defaults were used. */
  file: string | null;
}

/** Finds and loads the config file (or the one named), imports string plugins, and resolves defaults. */
export async function loadConfig(options: { cwd?: string; file?: string } = {}): Promise<LoadedConfig> {
  const cwd = options.cwd ?? process.cwd();
  let file: string | null = null;
  if (options.file) {
    file = resolve(cwd, options.file);
    if (!existsSync(file)) throw new ConfigError(`Config file not found: ${options.file}`);
  } else {
    file = CONFIG_FILES.map((name) => join(cwd, name)).find((candidate) => existsSync(candidate)) ?? null;
  }
  if (!file) return { config: resolveConfig({}, cwd), file: null };

  let raw: unknown;
  try {
    if (file.endsWith(".json")) raw = JSON.parse(readFileSync(file, "utf8"));
    else {
      const module = (await import(pathToFileURL(file).href)) as { default?: unknown };
      raw = module.default;
      if (raw === undefined) throw new Error("the file has no default export");
    }
  } catch (error) {
    throw new ConfigError(`Cannot read ${file}: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (!isObject(raw)) throw new ConfigError(`${file} must export an object`);
  const baseDir = dirname(file);
  const input = { ...(raw as Config) };
  if (Array.isArray(input.plugins)) {
    input.plugins = await Promise.all(input.plugins.map((plugin) => (typeof plugin === "string" ? importPlugin(plugin, baseDir) : plugin)));
  }
  return { config: resolveConfig(input, baseDir), file };
}

/** Identity helper so editors can type-check a config file. */
export function defineConfig(config: Config): Config {
  return config;
}

/** Identity helper for a plugin. */
export function definePlugin(plugin: Plugin): Plugin {
  return plugin;
}

/** Identity helper for a rule. */
export function defineRule(rule: Rule): Rule {
  return rule;
}
