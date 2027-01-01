// src/action.ts
import { appendFileSync } from "node:fs";
import { EOL } from "node:os";

// src/config.ts
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

// src/text.ts
function isHttpsUrl(value) {
  if (!/^https:\/\/[^\s\\]+$/i.test(value)) return false;
  try {
    const url = new URL(value);
    return Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}
function hostOf(url) {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}
function matchesDomain(hostname, pattern) {
  const host = hostname.toLowerCase().replace(/^www\./, "");
  const entry = pattern.trim().toLowerCase().replace(/^www\./, "");
  if (!entry) return false;
  if (entry.startsWith("*.")) return host.endsWith(entry.slice(1));
  if (entry.endsWith(".*")) {
    const name = entry.slice(0, -2).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(?:^|\\.)${name}\\.(?:(?:co|com)\\.)?[a-z]{2,}$`).test(host);
  }
  return host === entry || host.endsWith(`.${entry}`);
}
function matchesAnyDomain(hostname, patterns) {
  return patterns.some((pattern) => matchesDomain(hostname, pattern));
}
var HTML_TAG = /<\/?[A-Za-z][A-Za-z0-9-]*(?:\s[^<>]*)?\/?>/g;
var withoutHtmlTags = (text2) => text2.replace(HTML_TAG, " ");
function countWords(text2) {
  return withoutHtmlTags(text2).replace(/https?:\/\/\S+/gi, "").match(/[\p{L}\p{N}]+(?:['’‑-][\p{L}\p{N}]+)*/gu)?.length ?? 0;
}
function wordsOf(text2) {
  const cleaned = text2.replace(/https?:\/\/\S+/g, " ").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return cleaned ? cleaned.split(/\s+/) : [];
}
function shingles(text2, size = 5) {
  const words = wordsOf(text2);
  const out = /* @__PURE__ */ new Set();
  if (words.length === 0) return out;
  if (words.length < size) {
    out.add(words.join(" "));
    return out;
  }
  for (let i = 0; i <= words.length - size; i += 1) out.add(words.slice(i, i + size).join(" "));
  return out;
}
function ageInDays(value, now) {
  const time = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00Z` : value).getTime();
  if (!Number.isFinite(time)) return Number.POSITIVE_INFINITY;
  return Math.floor((now.getTime() - time) / 864e5);
}
function escapeRegExp(text2) {
  return text2.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function globToRegExp(glob) {
  let out = "";
  for (let i = 0; i < glob.length; i += 1) {
    const char = glob[i];
    if (char === "*") {
      if (glob[i + 1] === "*") {
        const slash = glob[i + 2] === "/";
        out += slash ? "(?:.*/)?" : ".*";
        i += slash ? 2 : 1;
      } else out += "[^/]*";
    } else if (char === "?") out += "[^/]";
    else out += escapeRegExp(char);
  }
  return new RegExp(`^${out}$`);
}

// src/rules/phrases.ts
var STOCK_PHRASES = [
  "in today's fast-paced world",
  "in today's digital age",
  "in the ever-evolving landscape",
  "ever-changing landscape",
  "navigating the complexities",
  "navigate the world of",
  "delve into",
  "let's dive in",
  "dive deep into",
  "unlock the power of",
  "harness the power",
  "elevate your",
  "game-changer",
  "game changer",
  "a testament to",
  "realm of",
  "embark on a journey",
  "look no further",
  "whether you're a beginner or a seasoned pro",
  "it's important to note that",
  "it's worth noting",
  "it is worth noting",
  "it is essential to",
  "plays a crucial role",
  "plays a pivotal role",
  "a myriad of",
  "a plethora of",
  "in conclusion",
  "to sum up",
  "when it comes to",
  "comprehensive guide",
  "ultimate guide",
  "everything you need to know",
  "we've got you covered",
  "stay tuned",
  "without further ado",
  "buckle up",
  "hidden gem",
  "the answer may surprise you",
  "cutting-edge",
  "state-of-the-art",
  "best-in-class",
  "you won't believe",
  "feel free to",
  "i hope this helps",
  "in this article, we will",
  "this guide will walk you through"
];
function phrasePattern(phrase) {
  const words = phrase.trim().toLowerCase().split(/\s+/).map(escapeRegExp).join("\\s+");
  return new RegExp(`(?<![a-z0-9])${words}(?![a-z0-9])`, "gi");
}
function findStockPhrases(prose, phrases = STOCK_PHRASES) {
  const hits = [];
  for (const phrase of phrases) {
    for (const match of prose.matchAll(phrasePattern(phrase))) hits.push({ phrase, index: match.index });
  }
  return hits.sort((a, b) => a.index - b.index);
}
var stockPhrases = {
  id: "phrases/stock",
  description: `Stock phrases that add no information ("delve into", "in today's fast-paced world", "game-changer").`,
  check(doc, ctx) {
    const allowed = new Set(ctx.config.phrases.allow.map((phrase) => phrase.toLowerCase()));
    const phrases = [
      ...STOCK_PHRASES.filter((phrase) => !allowed.has(phrase)),
      ...ctx.config.phrases.ban.map((phrase) => phrase.toLowerCase())
    ];
    const list = [...new Set(phrases)];
    for (const field of ["title", "description"]) {
      const value = doc.data[field];
      if (typeof value !== "string") continue;
      const found = new Set(findStockPhrases(value.replace(/[’‘]/g, "'"), list).map((hit) => hit.phrase));
      for (const phrase of found)
        ctx.report({ message: `stock phrase "${phrase}" in the ${field}: say the specific thing instead`, line: doc.fieldLine(field) });
    }
    const seen = /* @__PURE__ */ new Set();
    for (const hit of findStockPhrases(doc.prose, list)) {
      const line = doc.lineAt(hit.index);
      if (seen.has(`${line}:${hit.phrase}`)) continue;
      seen.add(`${line}:${hit.phrase}`);
      ctx.report({ message: `stock phrase "${hit.phrase}": say the specific thing instead`, line });
    }
  }
};

// src/config.ts
var ConfigError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "ConfigError";
  }
};
var CONFIG_FILES = ["honest-lint.config.mjs", "honest-lint.config.js", "honest-lint.config.json"];
var DEFAULT_DENIED_SOURCES = [
  "reddit.com",
  "quora.com",
  "facebook.com",
  "instagram.com",
  "threads.net",
  "tiktok.com",
  "pinterest.com",
  "x.com",
  "twitter.com",
  "slideshare.net"
];
var DEFAULT_TEMPLATE_SLUGS = [
  // Any number except a year from 1900 to 2099: "-guide-289" is a variant, "-guide-2027" is not.
  "-guide-(?!(?:19|20)\\d{2}$)\\d+$",
  "-at-home-tips-that-work$",
  "-costs-and-options-explained$",
  "-common-mistakes-to-avoid$",
  "-complete-checklist$",
  "-\\d{4}-updated-guide$"
];
var BASE_FORMAT = { minWords: 900, minSources: 3, requirePrimarySource: false, requireOwnWork: false };
var DEFAULT_FORMATS = {
  guide: { ...BASE_FORMAT },
  comparison: { ...BASE_FORMAT },
  // Short formats report someone else's rule, price or announcement, so they must cite that party
  // and add something of their own: a table or a worked figure.
  news: { minWords: 600, minSources: 3, requirePrimarySource: true, requireOwnWork: true },
  explainer: { minWords: 600, minSources: 3, requirePrimarySource: true, requireOwnWork: true }
};
var DEFAULT_EXCLUDE = [
  "**/node_modules/**",
  "**/.*/**",
  "**/README.md",
  "**/CHANGELOG.md",
  "**/CONTRIBUTING.md",
  "**/CODE_OF_CONDUCT.md",
  "**/SECURITY.md",
  "**/LICENSE.md",
  "**/AGENTS.md",
  "**/CLAUDE.md"
];
var resolved = /* @__PURE__ */ new WeakSet();
function isResolvedConfig(config) {
  return resolved.has(config);
}
function defaultConfig() {
  const config = {
    include: ["**/*.md", "**/*.mdx", "**/*.markdown"],
    exclude: [...DEFAULT_EXCLUDE],
    fields: {
      format: "format",
      slug: "slug",
      sources: "sources",
      date: "date",
      updated: "updated",
      checked: "checked",
      description: "description"
    },
    requiredFields: ["title", "description", "date"],
    defaultFormat: "guide",
    formats: structuredClone(DEFAULT_FORMATS),
    sources: {
      deny: [...DEFAULT_DENIED_SOURCES],
      allow: [],
      denyForumHosts: true,
      primaryDomains: ["*.gov", "gov.uk", "europa.eu"],
      sectionHeadings: ["sources", "references", "sources and references"]
    },
    phrases: { ban: [], allow: [] },
    duplicates: { threshold: 0.45, shingleSize: 5, minWords: 50 },
    freshness: { warnAfterDays: 60, errorAfterDays: 90 },
    description: { minLength: 50, maxLength: 160 },
    codes: { allowed: [], allowedFile: null },
    slugs: { templatePatterns: [...DEFAULT_TEMPLATE_SLUGS] },
    rules: {},
    plugins: [],
    settings: {}
  };
  resolved.add(config);
  return config;
}
var TOP_LEVEL = /* @__PURE__ */ new Set([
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
  "settings"
]);
var isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
function strings(value, name) {
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) throw new ConfigError(`${name} must be a list of strings`);
  return value;
}
function number(value, name, min, max = Number.POSITIVE_INFINITY) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
    throw new ConfigError(`${name} must be a number${Number.isFinite(max) ? ` from ${min} to ${max}` : ` of at least ${min}`}`);
  }
  return value;
}
function section(target, input, name, readers) {
  if (input === void 0) return;
  if (!isObject(input)) throw new ConfigError(`${name} must be an object`);
  for (const [key, value] of Object.entries(input)) {
    const reader = readers[key];
    if (!reader) throw new ConfigError(`Unknown option ${name}.${key}. Known: ${Object.keys(readers).join(", ")}`);
    target[key] = reader(value, `${name}.${key}`);
  }
}
var text = (value, name) => {
  if (typeof value !== "string" || !value.trim()) throw new ConfigError(`${name} must be a non-empty string`);
  return value;
};
var flag = (value, name) => {
  if (typeof value !== "boolean") throw new ConfigError(`${name} must be true or false`);
  return value;
};
function isRule(value) {
  return isObject(value) && typeof value.id === "string" && typeof value.description === "string" && (typeof value.check === "function" || typeof value.checkAll === "function");
}
function checkPlugin(value, where) {
  if (!isObject(value) || typeof value.name !== "string" || !Array.isArray(value.rules)) {
    throw new ConfigError(`${where} is not a plugin: expected { name, rules: [...] }`);
  }
  for (const rule of value.rules) {
    if (!isRule(rule)) throw new ConfigError(`Plugin ${value.name} has a rule without an id, a description, or a check function`);
  }
  return value;
}
function resolveConfig(input = {}, baseDir = process.cwd()) {
  if (!isObject(input)) throw new ConfigError("The config must be an object");
  for (const key of Object.keys(input)) {
    if (!TOP_LEVEL.has(key)) throw new ConfigError(`Unknown option ${key}. Known: ${[...TOP_LEVEL].join(", ")}`);
  }
  const config = defaultConfig();
  if (input.include !== void 0) config.include = strings(input.include, "include");
  if (input.exclude !== void 0) config.exclude = [...DEFAULT_EXCLUDE, ...strings(input.exclude, "exclude")];
  if (input.requiredFields !== void 0) config.requiredFields = strings(input.requiredFields, "requiredFields");
  if (input.defaultFormat !== void 0) config.defaultFormat = text(input.defaultFormat, "defaultFormat");
  section(config.fields, input.fields, "fields", {
    format: text,
    slug: text,
    sources: text,
    date: text,
    updated: text,
    checked: text,
    description: text
  });
  if (input.formats !== void 0) {
    if (!isObject(input.formats)) throw new ConfigError("formats must be an object of format name to rules");
    for (const [name, rules] of Object.entries(input.formats)) {
      const format = { ...config.formats[name] ?? BASE_FORMAT };
      section(format, rules, `formats.${name}`, {
        minWords: (value, label) => number(value, label, 0),
        minSources: (value, label) => number(value, label, 0),
        requirePrimarySource: flag,
        requireOwnWork: flag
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
    sectionHeadings: (value, name) => strings(value, name).map((item) => item.toLowerCase())
  });
  section(config.phrases, input.phrases, "phrases", { ban: strings, allow: strings });
  section(config.duplicates, input.duplicates, "duplicates", {
    threshold: (value, name) => number(value, name, 0, 1),
    shingleSize: (value, name) => number(value, name, 1, 20),
    minWords: (value, name) => number(value, name, 0)
  });
  section(config.freshness, input.freshness, "freshness", {
    warnAfterDays: (value, name) => number(value, name, 0),
    errorAfterDays: (value, name) => number(value, name, 0)
  });
  section(config.description, input.description, "description", {
    minLength: (value, name) => number(value, name, 0),
    maxLength: (value, name) => number(value, name, 1)
  });
  if (config.description.minLength > config.description.maxLength) {
    throw new ConfigError(
      `description.minLength (${config.description.minLength}) must not be more than description.maxLength (${config.description.maxLength})`
    );
  }
  section(config.codes, input.codes, "codes", {
    allowed: strings,
    allowedFile: (value, name) => value === null ? null : text(value, name)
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
    }
  });
  for (const phrase of config.phrases.allow) {
    if (!STOCK_PHRASES.includes(phrase.toLowerCase())) throw new ConfigError(`phrases.allow: "${phrase}" is not a built-in phrase`);
  }
  if (config.codes.allowedFile) {
    const file = isAbsolute(config.codes.allowedFile) ? config.codes.allowedFile : join(baseDir, config.codes.allowedFile);
    let body;
    try {
      body = readFileSync(file, "utf8");
    } catch {
      throw new ConfigError(`codes.allowedFile: cannot read ${file}`);
    }
    const fromFile = body.split(/\r?\n/).map((line) => line.replace(/#.*$/, "").trim()).filter(Boolean);
    config.codes.allowed = [...config.codes.allowed, ...fromFile];
  }
  if (input.rules !== void 0) {
    if (!isObject(input.rules)) throw new ConfigError("rules must be an object of rule id to error, warn or off");
    for (const [id, setting] of Object.entries(input.rules)) {
      if (setting !== "error" && setting !== "warn" && setting !== "off") {
        throw new ConfigError(`rules.${id} must be "error", "warn" or "off"`);
      }
      config.rules[id] = setting;
    }
  }
  if (input.plugins !== void 0) {
    if (!Array.isArray(input.plugins)) throw new ConfigError("plugins must be a list");
    config.plugins = input.plugins.map((plugin, index) => {
      if (typeof plugin === "string") throw new ConfigError(`Plugin "${plugin}" is a module name; use loadConfig() so it can be imported`);
      return checkPlugin(plugin, `plugins[${index}]`);
    });
  }
  if (input.settings !== void 0) {
    if (!isObject(input.settings)) throw new ConfigError("settings must be an object");
    config.settings = input.settings;
  }
  return config;
}
async function importPlugin(specifier, baseDir) {
  let target;
  if (specifier.startsWith(".") || isAbsolute(specifier)) target = pathToFileURL(resolve(baseDir, specifier)).href;
  else {
    try {
      target = pathToFileURL(createRequire(join(baseDir, "noop.js")).resolve(specifier)).href;
    } catch {
      throw new ConfigError(`Cannot find plugin "${specifier}" from ${baseDir}`);
    }
  }
  let module;
  try {
    module = await import(target);
  } catch (error) {
    throw new ConfigError(`Cannot load plugin "${specifier}": ${error instanceof Error ? error.message : String(error)}`);
  }
  return checkPlugin(module.default ?? module.plugin ?? module, `Plugin "${specifier}"`);
}
async function loadConfig(options = {}) {
  const cwd = options.cwd ?? process.cwd();
  let file = null;
  if (options.file) {
    file = resolve(cwd, options.file);
    if (!existsSync(file)) throw new ConfigError(`Config file not found: ${options.file}`);
  } else {
    file = CONFIG_FILES.map((name) => join(cwd, name)).find((candidate) => existsSync(candidate)) ?? null;
  }
  if (!file) return { config: resolveConfig({}, cwd), file: null };
  let raw;
  try {
    if (file.endsWith(".json")) raw = JSON.parse(readFileSync(file, "utf8"));
    else {
      const module = await import(pathToFileURL(file).href);
      raw = module.default;
      if (raw === void 0) throw new Error("the file has no default export");
    }
  } catch (error) {
    throw new ConfigError(`Cannot read ${file}: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (!isObject(raw)) throw new ConfigError(`${file} must export an object`);
  const baseDir = dirname(file);
  const input = { ...raw };
  if (Array.isArray(input.plugins)) {
    input.plugins = await Promise.all(input.plugins.map((plugin) => typeof plugin === "string" ? importPlugin(plugin, baseDir) : plugin));
  }
  return { config: resolveConfig(input, baseDir), file };
}

// src/format.ts
var plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
function byFile(findings) {
  const groups = /* @__PURE__ */ new Map();
  for (const finding of findings) {
    const list = groups.get(finding.file);
    if (list) list.push(finding);
    else groups.set(finding.file, [finding]);
  }
  return groups;
}
function summaryLine(result) {
  if (result.findings.length === 0) return `${plural(result.files, "file")} checked, no problems`;
  const files = new Set(result.findings.map((finding) => finding.file)).size;
  return `${plural(result.findings.length, "problem")} (${plural(result.errors, "error")}, ${plural(result.warnings, "warning")}) in ${files} of ${plural(result.files, "file")}`;
}
function lastLine(result, paint) {
  const summary = summaryLine(result);
  return result.errors > 0 ? paint(31, `\u2716 ${summary}`) : result.warnings > 0 ? paint(33, `\u26A0 ${summary}`) : paint(32, `\u2714 ${summary}`);
}
function formatPretty(result, options = {}) {
  const paint = (code, text2) => options.color ? `\x1B[${code}m${text2}\x1B[0m` : text2;
  const findings = options.quiet ? result.findings.filter((finding) => finding.severity === "error") : result.findings;
  const lines = [];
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
var escapeData = (text2) => text2.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
var escapeProperty = (text2) => escapeData(text2).replace(/:/g, "%3A").replace(/,/g, "%2C");
function formatGithub(result) {
  const lines = result.findings.map(
    (finding) => `::${finding.severity === "error" ? "error" : "warning"} file=${escapeProperty(finding.file)},line=${finding.line},title=${escapeProperty(finding.ruleId)}::${escapeData(finding.message)}`
  );
  lines.push(summaryLine(result));
  return lines.join("\n");
}
function formatMarkdown(result, limit = 100) {
  const lines = [`### honest-lint`, "", summaryLine(result), ""];
  if (result.findings.length > 0) {
    lines.push("| File | Line | Level | Problem | Rule |", "| --- | --- | --- | --- | --- |");
    for (const finding of result.findings.slice(0, limit)) {
      lines.push(
        `| ${finding.file} | ${finding.line} | ${finding.severity} | ${finding.message.replace(/\|/g, "\\|")} | \`${finding.ruleId}\` |`
      );
    }
    if (result.findings.length > limit) lines.push("", `...and ${result.findings.length - limit} more.`);
  }
  return lines.join("\n");
}

// src/run.ts
import { readFileSync as readFileSync2 } from "node:fs";
import { resolve as resolve3 } from "node:path";

// src/document.ts
import { basename, extname } from "node:path";

// src/frontmatter.ts
var FrontmatterError = class extends Error {
  /** 1-based line in the file. */
  line;
  constructor(message, line) {
    super(message);
    this.name = "FrontmatterError";
    this.line = line;
  }
};
function scalar(raw) {
  let text2 = raw.trim();
  const commented = text2.match(/^("(?:\\.|[^"\\])*"|'(?:''|[^'])*')\s+#.*$/);
  if (commented) text2 = commented[1];
  if (text2.startsWith('"') && text2.endsWith('"') && text2.length >= 2) {
    return text2.slice(1, -1).replace(/\\(?:x([\dA-Fa-f]{2})|u([\dA-Fa-f]{4})|(["\\/ nt]))/g, (_, two, four, char) => {
      const hex = two ?? four;
      if (hex) return String.fromCharCode(Number.parseInt(hex, 16));
      return char === "n" ? "\n" : char === "t" ? "	" : char;
    });
  }
  if (text2.startsWith("'") && text2.endsWith("'") && text2.length >= 2) return text2.slice(1, -1).replace(/''/g, "'");
  const plain = text2.replace(/\s+#.*$/, "");
  if (plain === "" || plain === "~" || plain === "null") return null;
  if (plain === "true") return true;
  if (plain === "false") return false;
  if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(plain)) return Number(plain);
  return plain;
}
var QUOTED = /^(?:"(?:\\[\s\S]|[^"\\])*"|'(?:''|[^'])*'(?!'))/;
var MARKDOWN_LINK = /^\[[^\]]*\]\([^)]*\)/;
var indentOf = (line) => line.length - line.trimStart().length;
var KEY = /^([A-Za-z_][\w.:-]*|"[^"\\]*"|'[^']*')\s*:(?:\s+(.*)|\s*)$/;
var ITEM = /^-(?:\s+|$)/;
var BLOCK_SCALAR = /^[|>](?:[+-]?[1-9]?|[1-9][+-])(?:\s+#.*)?$/;
function readInline(text2) {
  let pos = 0;
  const skip = () => {
    while (pos < text2.length && (/\s/.test(text2[pos]) || text2[pos] === "#" && /\s/.test(text2[pos - 1] ?? " "))) {
      if (text2[pos] !== "#") pos += 1;
      else while (pos < text2.length && text2[pos] !== "\n") pos += 1;
    }
  };
  const read = (stop, isKey = false) => {
    const open = text2[pos];
    if (open === "[" || open === "{") {
      pos += 1;
      const close = open === "[" ? "]" : "}";
      const items = [];
      const map = {};
      for (; ; ) {
        skip();
        if (pos >= text2.length) return void 0;
        if (text2[pos] === close) {
          pos += 1;
          return open === "[" ? items : map;
        }
        if (text2[pos] === ",") {
          pos += 1;
          continue;
        }
        if (open === "[") {
          const item2 = read(",]");
          if (item2 === void 0) return void 0;
          if (item2 !== null) items.push(item2);
          continue;
        }
        const key = read(",}", true);
        if (key === void 0) return void 0;
        skip();
        map[String(key)] = null;
        if (text2[pos] !== ":") continue;
        pos += 1;
        skip();
        const item = read(",}");
        if (item === void 0) return void 0;
        map[String(key)] = item;
      }
    }
    const quoted = text2.slice(pos).match(QUOTED);
    if (quoted) {
      pos += quoted[0].length;
      return scalar(fold(quoted[0]));
    }
    if (open === '"' || open === "'") return void 0;
    const start = pos;
    while (pos < text2.length && !stop.includes(text2[pos])) {
      if (isKey && /^:(?:\s|$)/.test(text2.slice(pos, pos + 2))) break;
      if (text2[pos] === "#" && /\s/.test(text2[pos - 1] ?? "")) break;
      pos += 1;
    }
    return scalar(fold(text2.slice(start, pos)));
  };
  const value = read("");
  return value === void 0 ? null : { value, end: pos };
}
function fold(text2) {
  const joined = text2.startsWith('"') ? text2.replace(/\\(?:\n\s*|.)/g, (pair) => pair[1] === "\n" ? "" : pair) : text2;
  return joined.replace(/[ \t]*\n(?:[ \t]*\n)*[ \t]*/g, (gap) => "\n".repeat(gap.split("\n").length - 2) || " ");
}
function parseYaml(lines, firstLine) {
  const fieldLines = {};
  const itemLines = {};
  let i = 0;
  const at = (index) => lines[index];
  const blank = (index) => !at(index).trim() || /^\s*#/.test(at(index));
  const skipBlank = () => {
    while (i < lines.length && blank(i)) i += 1;
  };
  const fail = (message, index) => {
    throw new FrontmatterError(`${message}: ${at(index).trim()}`, firstLine + index);
  };
  const nextWrapped = (text2, indent) => {
    if (i >= lines.length || at(i).trim() && indentOf(at(i)) <= indent) return null;
    i += 1;
    return `${text2}
${at(i - 1).trim()}`;
  };
  const parseValue = (first, indent) => {
    const start = i - 1;
    if (BLOCK_SCALAR.test(first)) {
      const parts = [];
      while (i < lines.length && (!at(i).trim() || indentOf(at(i)) > indent)) {
        parts.push(at(i).trim());
        i += 1;
      }
      return first.startsWith("|") ? parts.join("\n").trim() : parts.join(" ").replace(/\s+/g, " ").trim();
    }
    if (/^["']/.test(first)) {
      let text3 = first;
      while (text3 !== null && !QUOTED.test(text3)) text3 = nextWrapped(text3, indent);
      if (text3 === null) {
        i = start + 1;
        return scalar(first);
      }
      return scalar(fold(text3));
    }
    if (/^[[{]/.test(first) && !MARKDOWN_LINK.test(first)) {
      let text3 = first;
      let found = readInline(text3);
      while (!found) {
        const atEdge = i < lines.length && /^\s*[\]}#]/.test(at(i));
        const more = nextWrapped(text3, atEdge ? -1 : indent);
        if (more === null) fail("a list or map is not closed", start);
        text3 = more;
        found = readInline(text3);
      }
      if (/^\s*(?:#.*)?$/.test(text3.slice(found.end))) return found.value;
      return scalar(first);
    }
    let text2 = first;
    while (!/\s#/.test(text2)) {
      let next = i;
      while (next < lines.length && !at(next).trim()) next += 1;
      if (next >= lines.length || blank(next) || indentOf(at(next)) <= indent) break;
      if (KEY.test(at(next).trim())) fail("unexpected indented line", next);
      while (i <= next) text2 = nextWrapped(text2, indent);
    }
    return scalar(fold(text2));
  };
  const parseBelow = (indent, listAtSameIndent) => {
    skipBlank();
    if (i >= lines.length) return null;
    const line = at(i);
    const depth = indentOf(line);
    const isItem = ITEM.test(line.trim());
    if (depth < indent || depth === indent && !(listAtSameIndent && isItem)) return null;
    if (isItem) return parseList(depth).items;
    if (KEY.test(line.trim())) return parseMap(depth, false);
    i += 1;
    return parseValue(line.trim(), indent);
  };
  const parseList = (indent) => {
    const items = [];
    const positions = [];
    for (; ; ) {
      skipBlank();
      if (i >= lines.length || indentOf(at(i)) < indent) break;
      const text2 = at(i).trim();
      if (indentOf(at(i)) > indent) fail("unexpected indented line", i);
      if (!ITEM.test(text2)) break;
      positions.push(firstLine + i);
      const content = text2.replace(ITEM, "");
      if (ITEM.test(content) || KEY.test(content)) {
        const column = indent + text2.length - content.length;
        lines[i] = " ".repeat(column) + content;
        items.push(ITEM.test(content) ? parseList(column).items : parseMap(column, false));
        continue;
      }
      i += 1;
      items.push(content === "" || content.startsWith("#") ? parseBelow(indent, false) : parseValue(content, indent));
    }
    return { items, positions };
  };
  const parseMap = (indent, top) => {
    const map = {};
    for (; ; ) {
      skipBlank();
      if (i >= lines.length || indentOf(at(i)) < indent) return map;
      const index = i;
      if (indentOf(at(i)) > indent) fail("unexpected indented line", i);
      const field = at(i).trim().match(KEY);
      if (!field) {
        fail('not a "key: value" line', i);
        return map;
      }
      const key = field[1].replace(/^(["'])(.*)\1$/, "$2");
      const rest = (field[2] ?? "").trim();
      if (top && Object.hasOwn(map, key)) throw new FrontmatterError(`duplicate field ${key}`, firstLine + index);
      if (top) fieldLines[key] = firstLine + index;
      i += 1;
      if (rest !== "" && !rest.startsWith("#")) {
        map[key] = parseValue(rest, indent);
        continue;
      }
      skipBlank();
      if (top && i < lines.length && ITEM.test(at(i).trim())) {
        const list = parseList(indentOf(at(i)));
        map[key] = list.items;
        itemLines[key] = list.positions;
      } else map[key] = parseBelow(indent, true);
    }
  };
  return { data: parseMap(0, true), lines: fieldLines, itemLines };
}
function parseFrontmatter(source) {
  const text2 = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const toml = text2.match(/^\+\+\+[ \t]*\n(?:([\s\S]*?)\n)?\+\+\+[ \t]*(?:\n|$)/);
  if (toml) {
    const consumed2 = toml[0];
    return { ...parseToml(toml[1] ?? "", 2), body: text2.slice(consumed2.length), bodyLine: consumed2.split("\n").length };
  }
  const match = text2.match(/^---[ \t]*\n(?:([\s\S]*?)\n)?---[ \t]*(?:\n|$)/);
  if (!match) return { data: {}, body: text2, bodyLine: 1, lines: {}, itemLines: {} };
  const consumed = match[0];
  const block = match[1] ?? "";
  return { ...parseYaml(block.split("\n"), 2), body: text2.slice(consumed.length), bodyLine: consumed.split("\n").length };
}
var TOML_BARE_KEY = /^[A-Za-z0-9_-]+/;
var TOML_DATE = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?)?$/i;
var TOML_TIME = /^\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/;
var TOML_INTEGER = /^[+-]?(?:0|[1-9](?:_?\d)*)$/;
var TOML_RADIX = /^0(?:x[0-9A-Fa-f](?:_?[0-9A-Fa-f])*|o[0-7](?:_?[0-7])*|b[01](?:_?[01])*)$/;
var TOML_FLOAT = /^[+-]?(?:0|[1-9](?:_?\d)*)(?:\.\d(?:_?\d)*)?(?:[eE][+-]?\d(?:_?\d)*)?$/;
var TOML_ESCAPES = { b: "\b", t: "	", n: "\n", f: "\f", r: "\r", '"': '"', "\\": "\\" };
function parseToml(block, firstLine) {
  const data = {};
  const fieldLines = {};
  const itemLines = {};
  let pos = 0;
  const lineAt = (at) => {
    let line = firstLine;
    for (let i = 0; i < at && i < block.length; i += 1) if (block[i] === "\n") line += 1;
    return line;
  };
  const fail = (message, at = pos) => {
    throw new FrontmatterError(message, lineAt(at));
  };
  const lineText = (at) => {
    const start = block.lastIndexOf("\n", at - 1) + 1;
    const end = block.indexOf("\n", at);
    return block.slice(start, end === -1 ? block.length : end).trim();
  };
  const skipSpaces = () => {
    while (pos < block.length && (block[pos] === " " || block[pos] === "	")) pos += 1;
  };
  const skipComment = () => {
    if (block[pos] === "#") while (pos < block.length && block[pos] !== "\n") pos += 1;
  };
  const skipBlank = () => {
    for (; ; ) {
      skipSpaces();
      skipComment();
      if (block[pos] !== "\n") return;
      pos += 1;
    }
  };
  const basicString = (multiline) => {
    const close = multiline ? '"""' : '"';
    pos += close.length;
    if (multiline && block[pos] === "\n") pos += 1;
    let out = "";
    for (; ; ) {
      if (pos >= block.length || !multiline && block[pos] === "\n") fail("a string is not closed");
      if (block.startsWith(close, pos)) {
        pos += close.length;
        return out;
      }
      const char = block[pos];
      if (char !== "\\") {
        out += char;
        pos += 1;
        continue;
      }
      const next = block[pos + 1] ?? "";
      if (multiline && /[ \t\n]/.test(next) && /^\\[ \t]*\n/.test(block.slice(pos))) {
        pos += 1;
        while (pos < block.length && /[ \t\n]/.test(block[pos])) pos += 1;
        continue;
      }
      if (next === "u" || next === "U") {
        const size = next === "u" ? 4 : 8;
        const hex = block.slice(pos + 2, pos + 2 + size);
        if (!new RegExp(`^[0-9A-Fa-f]{${size}}$`).test(hex)) fail(`bad escape \\${next}${hex}`);
        out += String.fromCodePoint(Number.parseInt(hex, 16));
        pos += 2 + size;
        continue;
      }
      const escaped = TOML_ESCAPES[next];
      if (escaped === void 0) fail(`bad escape \\${next}`);
      out += escaped;
      pos += 2;
    }
  };
  const literalString = (multiline) => {
    const close = multiline ? "'''" : "'";
    pos += close.length;
    if (multiline && block[pos] === "\n") pos += 1;
    const end = block.indexOf(close, pos);
    if (end === -1 || !multiline && block.slice(pos, end).includes("\n")) fail("a string is not closed");
    const out = block.slice(pos, end);
    pos = end + close.length;
    return out;
  };
  const bareValue = () => {
    const start = pos;
    while (pos < block.length && !/[\s,\]#]/.test(block[pos])) pos += 1;
    let token = block.slice(start, pos);
    if (/^\d{4}-\d{2}-\d{2}$/.test(token) && /^ \d{2}:/.test(block.slice(pos))) {
      pos += 1;
      while (pos < block.length && !/[\s,\]#]/.test(block[pos])) pos += 1;
      token = block.slice(start, pos);
    }
    if (token === "true") return true;
    if (token === "false") return false;
    if (TOML_DATE.test(token) || TOML_TIME.test(token)) return token;
    if (TOML_RADIX.test(token)) {
      const radix = token[1] === "x" ? 16 : token[1] === "o" ? 8 : 2;
      return Number.parseInt(token.slice(2).replace(/_/g, ""), radix);
    }
    if (TOML_INTEGER.test(token) || TOML_FLOAT.test(token)) return Number(token.replace(/_/g, ""));
    if (/^[+-]?(?:inf|nan)$/.test(token)) return token.endsWith("nan") ? Number.NaN : token.startsWith("-") ? -Infinity : Infinity;
    return fail(token ? `not a TOML value: ${token}` : `a value is missing: ${lineText(start)}`, start);
  };
  const parseValue = (positions) => {
    if (block.startsWith('"""', pos)) return basicString(true);
    if (block.startsWith("'''", pos)) return literalString(true);
    if (block[pos] === '"') return basicString(false);
    if (block[pos] === "'") return literalString(false);
    if (block[pos] === "{") return fail("inline tables ({ ... }) in TOML front matter are not supported");
    if (block[pos] !== "[") return bareValue();
    pos += 1;
    const items = [];
    for (; ; ) {
      skipBlank();
      if (pos >= block.length) fail("an array is not closed");
      if (block[pos] === "]") {
        pos += 1;
        return items;
      }
      positions?.push(lineAt(pos));
      items.push(parseValue());
      skipBlank();
      if (block[pos] === ",") pos += 1;
      else if (block[pos] !== "]") fail("expected , or ] in an array");
    }
  };
  for (; ; ) {
    skipBlank();
    if (pos >= block.length) break;
    const start = pos;
    if (block[pos] === "[") {
      fail(`TOML tables are not supported in front matter yet: ${lineText(start)}. Move the fields to the top level.`);
    }
    let key;
    if (block[pos] === '"') key = basicString(false);
    else if (block[pos] === "'") key = literalString(false);
    else {
      const bare = block.slice(pos).match(TOML_BARE_KEY);
      if (!bare) fail(`not a "key = value" line: ${lineText(start)}`);
      key = bare[0];
      pos += key.length;
    }
    skipSpaces();
    if (block[pos] === ".") fail(`dotted keys are not supported in front matter yet: ${lineText(start)}`);
    if (block[pos] !== "=") fail(`not a "key = value" line: ${lineText(start)}`);
    pos += 1;
    skipSpaces();
    if (key in data) fail(`duplicate field ${key}`, start);
    fieldLines[key] = lineAt(start);
    const positions = [];
    const parsed = parseValue(positions);
    data[key] = parsed;
    if (Array.isArray(parsed)) itemLines[key] = positions;
    skipSpaces();
    skipComment();
    if (pos < block.length && block[pos] !== "\n") fail(`unexpected text after the value of ${key}: ${lineText(pos)}`);
  }
  return { data, lines: fieldLines, itemLines };
}

// src/markdown.ts
var INLINE = /(`+)([^\n]+?)\1|!?\[([^\]\n]*)\]\(([^\s()<>]*(?:\([^\s()<>]*\)[^\s()<>]*)*)(?:\s+"[^"]*")?\)|<(https?:\/\/[^\s<>]+)>|\b(https?:\/\/[^\s<>"\]]+)|(?<!\w)\*\*\*(\S.*?\S|\S)\*\*\*|\*\*(\S.*?\S|\S)\*\*|__(\S.*?\S|\S)__|\*(\S[^*]*?)(?<!\s)\*|(?<!\w)_(\S[^_]*?)(?<!\s)_(?!\w)/g;
function plainInline(text2) {
  let output = "";
  let end = 0;
  for (const match of text2.matchAll(INLINE)) {
    const [token, code, codeText, label, link, autolink, bareUrl, both, bold, underscore, italic, slanted] = match;
    output += text2.slice(end, match.index);
    end = match.index + token.length;
    if (code) output += codeText;
    else if (link !== void 0) output += label && !token.startsWith("!") ? plainInline(label) : "";
    else if (autolink || bareUrl) output += autolink ?? bareUrl;
    else output += plainInline(both ?? bold ?? underscore ?? italic ?? slanted);
  }
  return output + text2.slice(end);
}
var blankOut = (text2) => text2.replace(/[^\n]/g, " ");
var HEADING = /^ {0,3}(#{1,6})\s+(.+?)(?:\s+#+)?\s*$/;
var FENCE = /^ {0,3}(`{3,}|~{3,})[ \t]*([^\s`~]*)?.*$/;
var LIST = /^ {0,3}([-+*]|\d{1,9}[.)])\s+(.*)$/;
var QUOTE = /^ {0,3}> ?/;
var RULE = /^ {0,3}(?:(?:-\s*){3,}|(?:\*\s*){3,}|(?:_\s*){3,})$/;
var UNDERLINE = /^ {0,3}(=+|-+)\s*$/;
var DEEP_FENCE = /^(?: {4,}| {0,3}\t\s*|\s*(?:[-+*]|\d{1,9}[.)])\s+)(`{3,}|~{3,})[^`]*$/;
var matchesAny = (line, patterns) => patterns.some((pattern) => pattern.test(line));
function underlinedHeadingAt(lines, index) {
  const text2 = [];
  for (let end = index; end < lines.length; end += 1) {
    const line = lines[end];
    const mark = text2.length ? line.match(UNDERLINE) : null;
    if (mark) return { level: mark[1].startsWith("=") ? 1 : 2, text: text2.join(" "), end };
    if (!line.trim() || matchesAny(line, [HEADING, FENCE, LIST, QUOTE, RULE]) || isTable(line, lines[end + 1])) return null;
    text2.push(line.trim());
  }
  return null;
}
function underlinedHeadings(lines) {
  const found = /* @__PURE__ */ new Map();
  let open = false;
  let inList = false;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const fence = line.match(FENCE)?.[1];
    if (/^\S/.test(line) && (!open || matchesAny(line, [HEADING, FENCE, RULE]))) inList = false;
    if (!line.trim()) open = false;
    else if (fence) {
      const close = new RegExp(`^ {0,3}${fence[0]}{${fence.length},}\\s*$`);
      i += 1;
      while (i < lines.length && !close.test(lines[i])) i += 1;
      open = false;
    } else if (matchesAny(line, [HEADING, RULE])) open = false;
    else if (matchesAny(line, [LIST, QUOTE, /^\s*(?:[-+*]|\d{1,9}[.)])\s*$/])) {
      inList = !QUOTE.test(line);
      let content = line;
      for (let inner = ""; inner !== content; ) {
        inner = content;
        content = content.replace(/^\s*(?:> ?|(?:[-+*]|\d{1,9}[.)])(?:\s+|$))/, "");
      }
      open = content.trim() !== "" && !matchesAny(content, [HEADING, FENCE, RULE]);
    } else if (!open) {
      const indented = !/^ {0,3}\S/.test(line);
      const heading = indented ? null : underlinedHeadingAt(lines, i);
      if (heading) {
        found.set(i, heading);
        i = heading.end;
      } else open = !indented || inList;
    }
  }
  return found;
}
function withoutDeepCode(lines) {
  const out = [...lines];
  let fence = null;
  let close = null;
  for (const [index, line] of lines.entries()) {
    if (fence) {
      if (fence.test(line)) fence = null;
      continue;
    }
    if (close && /^\S/.test(line)) close = null;
    if (close) {
      if (close.test(line)) close = null;
      out[index] = blankOut(line);
      continue;
    }
    const top = line.match(FENCE);
    const deep = line.match(DEEP_FENCE);
    const mark = top?.[1] ?? deep?.[1];
    if (!mark) continue;
    const end = `${mark[0]}{${mark.length},}\\s*$`;
    if (top) fence = new RegExp(`^ {0,3}${end}`);
    else {
      close = new RegExp(`^\\s*${end}`);
      out[index] = blankOut(line);
    }
  }
  return out;
}
var cells = (line) => line.trim().replace(/^\||(?<!\\)\|$/g, "").split(/(?<!\\)\|/).map((part) => part.trim().replace(/\\\|/g, "|"));
function isTable(line, next) {
  if (!line.includes("|") || !next?.includes("|")) return false;
  const headers = cells(line);
  const separator = cells(next);
  return separator.length === headers.length && separator.every((cell) => /^:?-{3,}:?$/.test(cell));
}
function parseBlocks(lines, offset = 0) {
  const blocks = [];
  const underlinedAt = underlinedHeadings(lines);
  let i = 0;
  const at = (index) => lines[index];
  while (i < lines.length) {
    const start = i;
    const line = at(i++);
    if (!line.trim()) continue;
    const lineNo = offset + start;
    const marker = line.match(FENCE);
    const title = line.match(HEADING);
    const item = line.match(LIST);
    const underlined = underlinedAt.get(start);
    if (marker) {
      const fence = marker[1];
      const close = new RegExp(`^ {0,3}${fence[0] === "`" ? "`" : "~"}{${fence.length},}\\s*$`);
      const code = [];
      while (i < lines.length && !close.test(at(i))) code.push(at(i++));
      if (i < lines.length) i++;
      blocks.push({ kind: "code", text: code.join("\n"), line: lineNo });
    } else if (title) {
      blocks.push({ kind: "heading", level: title[1].length, text: title[2], line: lineNo });
    } else if (underlined) {
      blocks.push({ kind: "heading", level: underlined.level, text: underlined.text, line: lineNo });
      i = underlined.end + 1;
    } else if (RULE.test(line)) {
      blocks.push({ kind: "rule", line: lineNo });
    } else if (QUOTE.test(line)) {
      const quoted = [line.replace(QUOTE, "")];
      while (i < lines.length && QUOTE.test(at(i))) quoted.push(at(i++).replace(QUOTE, ""));
      blocks.push({ kind: "quote", blocks: parseBlocks(quoted, lineNo), line: lineNo });
    } else if (item) {
      const ordered = /^\d/.test(item[1]);
      const items = [item[2]];
      while (i < lines.length && !RULE.test(at(i))) {
        const next = at(i).match(LIST);
        if (!next || /^\d/.test(next[1]) !== ordered) break;
        items.push(next[2]);
        i++;
      }
      blocks.push({ kind: "list", items, line: lineNo });
    } else if (isTable(line, lines[i])) {
      const headers = cells(line);
      const rows = [];
      i++;
      while (i < lines.length && at(i).includes("|") && at(i).trim()) rows.push(cells(at(i++)));
      blocks.push({ kind: "table", headers, rows, line: lineNo });
    } else {
      const paragraph = [line.trim()];
      while (i < lines.length && at(i).trim() && !underlinedAt.has(i) && !HEADING.test(at(i)) && !FENCE.test(at(i)) && !RULE.test(at(i)) && !LIST.test(at(i)) && !QUOTE.test(at(i)) && !isTable(at(i), lines[i + 1])) {
        paragraph.push(at(i++).trim());
      }
      blocks.push({ kind: "paragraph", text: paragraph.join(" "), line: lineNo });
    }
  }
  return blocks;
}
function blockText(block) {
  switch (block.kind) {
    case "heading":
    case "paragraph":
      return plainInline(block.text);
    case "code":
      return block.text;
    case "list":
      return block.items.map(plainInline).join(" ");
    case "quote":
      return block.blocks.map(blockText).join(" ");
    case "table":
      return [...block.headers, ...block.rows.flat()].map(plainInline).join(" ");
    case "rule":
      return "";
  }
}
function linksIn(line, lineNo) {
  const links = [];
  const pattern = /\[([^\]\n]*)\]\(\s*<?([^\s)>]+)>?(?:\s+"[^"]*")?\s*\)|<((?:https?|ftp):\/\/[^\s<>]+)>|\b((?:https?|ftp):\/\/[^\s<>"\])]+)/g;
  for (const match of line.matchAll(pattern)) {
    const url = (match[2] ?? match[3] ?? match[4] ?? "").replace(/[.,;:!?]+$/, "");
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) continue;
    const before = line.slice(0, match.index).replace(/^\s*(?:[-+*]|\d+[.)])\s+/, "").replace(/[\s:,–—-]+$/, "").trim();
    const name = plainInline(match[1] || before).trim();
    links.push(name ? { url, name, line: lineNo } : { url, line: lineNo });
  }
  return links;
}
function analyzeMarkdown(body, sectionHeadings = ["sources", "references"]) {
  const lines = withoutDeepCode(body.split("\n"));
  const isSourcesHeading = (text3) => sectionHeadings.includes(plainInline(text3).trim().replace(/:$/, "").toLowerCase());
  const masked = [];
  const inSourcesLine = [];
  const sourceLinks = [];
  let fence = null;
  let sourcesLevel = 0;
  const underlinedAt = underlinedHeadings(lines);
  let headingEnd = -1;
  for (const [index, line] of lines.entries()) {
    if (fence) {
      if (fence.test(line)) fence = null;
      masked.push(blankOut(line));
      inSourcesLine.push(sourcesLevel > 0);
      continue;
    }
    const marker = line.match(FENCE);
    if (marker) {
      const mark = marker[1];
      fence = new RegExp(`^ {0,3}${mark[0] === "`" ? "`" : "~"}{${mark.length},}\\s*$`);
      masked.push(blankOut(line));
      inSourcesLine.push(sourcesLevel > 0);
      continue;
    }
    const title = line.match(HEADING);
    const heading = title ? { level: title[1].length, text: title[2], end: index } : underlinedAt.get(index);
    if (heading) {
      const { level, text: text3 } = heading;
      headingEnd = heading.end;
      if (sourcesLevel > 0 && level <= sourcesLevel) sourcesLevel = 0;
      if (sourcesLevel === 0 && isSourcesHeading(text3)) sourcesLevel = level;
    }
    const inSources = sourcesLevel > 0;
    inSourcesLine.push(inSources);
    if (inSources) {
      if (index > headingEnd) sourceLinks.push(...linksIn(line, index));
      masked.push(blankOut(line));
    } else masked.push(line);
  }
  const blank = (match) => blankOut(match);
  const copy = masked.join("\n").replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/<!--[\s\S]*?-->/g, blank).replace(/\{\/\*[\s\S]*?\*\/\}/g, blank).replace(/\]\([^)\n]*\)/g, blank).replace(/https?:\/\/[^\s<>"`]+/gi, blank);
  const prose = copy.replace(/(`+)[^`\n]+?\1/g, blank).replace(/"[^"\n]*"/g, blank);
  const visible = lines.map((line, index) => inSourcesLine[index] ? "" : line);
  const blocks = parseBlocks(visible);
  const headings = [];
  const parts = [];
  let hasTable = false;
  const walk = (list) => {
    for (const block of list) {
      if (block.kind === "heading") headings.push({ level: block.level, text: plainInline(block.text), line: block.line });
      if (block.kind === "table") hasTable = true;
      if (block.kind === "quote") walk(block.blocks);
    }
  };
  walk(blocks);
  for (const block of blocks) if (block.kind !== "code") parts.push(blockText(block));
  const text2 = parts.join(" ").replace(/<!--[\s\S]*?-->/g, " ").replace(/\{\/\*[\s\S]*?\*\/\}/g, " ");
  return { text: text2, prose, copy, headings, hasTable, sourceLinks };
}

// src/document.ts
function sourceFromItem(item, line) {
  if (typeof item === "string") {
    const link = item.match(/^\[([^\]]*)\]\(\s*(\S+?)\s*\)$/);
    if (link) return { name: link[1].trim() || void 0, url: link[2], line, from: "frontmatter" };
    const url = item.match(/[a-z][a-z0-9+.-]*:\/\/\S+/i);
    if (!url) return { url: "", name: item.trim(), line, from: "frontmatter" };
    const name = item.slice(0, url.index).replace(/[\s:,–—-]+$/, "").trim();
    return { url: url[0], name: name || void 0, line, from: "frontmatter" };
  }
  if (typeof item === "object" && item !== null) {
    const map = item;
    const entries = Object.entries(map);
    const [[onlyKey, onlyValue] = []] = entries.length === 1 ? [entries[0]] : [];
    if (onlyKey !== void 0 && typeof onlyValue === "string" && /^[a-z][a-z0-9+.-]*:\/\//i.test(onlyValue.trim())) {
      return { url: onlyValue.trim(), name: onlyKey, line, from: "frontmatter" };
    }
    const url = [map.url, map.href, map.link].find((value) => typeof value === "string");
    const name = [map.name, map.title, map.label, map.publisher].find((value) => typeof value === "string");
    return { url: url?.trim() ?? "", name: name?.trim(), line, from: "frontmatter" };
  }
  return { url: "", name: String(item), line, from: "frontmatter" };
}
function parseDoc(path, raw, config) {
  const normalPath = path.replace(/\\/g, "/");
  let frontmatterError;
  let fm;
  try {
    fm = parseFrontmatter(raw);
  } catch (error) {
    if (!(error instanceof FrontmatterError)) throw error;
    frontmatterError = { message: error.message, line: error.line };
    const text2 = raw.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
    const fence = text2.startsWith("+++") ? "+++" : "---";
    const end = text2.indexOf(`
${fence}`, 3);
    const consumed = end === -1 ? "" : text2.slice(0, text2.indexOf("\n", end + 1) + 1 || text2.length);
    fm = { data: {}, body: text2.slice(consumed.length), bodyLine: consumed.split("\n").length, lines: {}, itemLines: {} };
  }
  let body = fm.body;
  if (/\.mdx$/i.test(normalPath)) {
    body = body.replace(/^(?:import|export)\s.*$/gm, (line) => " ".repeat(line.length));
  }
  const analysis = analyzeMarkdown(body, config.sources.sectionHeadings);
  const sources = [];
  const seen = /* @__PURE__ */ new Set();
  const add = (source) => {
    const key = source.url || `\0${source.name ?? ""}\0${source.line}`;
    if (seen.has(key)) return;
    seen.add(key);
    sources.push(source);
  };
  const field = fm.data[config.fields.sources];
  const fieldLine = fm.lines[config.fields.sources] ?? 1;
  if (Array.isArray(field)) {
    const lines = fm.itemLines[config.fields.sources] ?? [];
    for (const [index, item] of field.entries()) add(sourceFromItem(item, lines[index] ?? fieldLine));
  } else if (typeof field === "string" && field.trim()) add(sourceFromItem(field, fieldLine));
  for (const link of analysis.sourceLinks) add({ url: link.url, name: link.name, line: fm.bodyLine + link.line, from: "body" });
  const lineStarts = [0];
  for (let i = 0; i < body.length; i += 1) if (body[i] === "\n") lineStarts.push(i + 1);
  const lineAt = (offset) => {
    let low = 0;
    let high = lineStarts.length - 1;
    while (low < high) {
      const mid = low + high + 1 >> 1;
      if (lineStarts[mid] <= offset) low = mid;
      else high = mid - 1;
    }
    return fm.bodyLine + low;
  };
  const slugField = fm.data[config.fields.slug];
  const formatField = fm.data[config.fields.format];
  const doc = {
    path: normalPath,
    slug: typeof slugField === "string" && slugField.trim() ? slugField.trim() : basename(normalPath, extname(normalPath)),
    format: typeof formatField === "string" && formatField.trim() ? formatField.trim() : config.defaultFormat,
    data: fm.data,
    raw,
    body,
    bodyLine: fm.bodyLine,
    text: analysis.text,
    prose: analysis.prose,
    copy: analysis.copy,
    words: countWords(analysis.text),
    headings: analysis.headings.map((heading) => ({ ...heading, line: fm.bodyLine + heading.line })),
    hasTable: analysis.hasTable,
    sources,
    fieldLine: (name) => fm.lines[name] ?? 1,
    lineAt
  };
  if (frontmatterError) doc.frontmatterError = frontmatterError;
  return doc;
}

// src/rules/codes.ts
function normalizeCode(input) {
  const code = input.trim().replace(/\s+/g, "").replace(/[._-]+$/, "").toUpperCase();
  return /^[A-Z0-9][A-Z0-9_.-]{1,49}$/.test(code) ? code : null;
}
var TOKEN = String.raw`["'\x60*_]{0,3}([A-Za-z0-9][A-Za-z0-9._-]{1,49})`;
var NAMED = new RegExp(String.raw`\b(?:coupon|promo|promotional|voucher|discount)(?:\s+codes?)?\s*[:#]?\s*${TOKEN}`, "gi");
var BARE = new RegExp(String.raw`(?:\b([A-Za-z]+)\s+)?\bcodes?\s*[:#]?\s*${TOKEN}`, "gi");
var NOT_A_COUPON = /^(?:error|status|exit|zip|postal|post|area|country|dialing|dialling|source|http|response|qr|bar|pin|dress|morse|colou?r|hex|sku|product|tracking|booking|confirmation|verification|security|authentication|auth|access|activation|unlock|licen[sc]e|iso|iata|swift|sort|tax|hs|naics|sic|icd|cpt|building|penal|genetic|machine|byte|object|key)$/i;
function couponMentions(text2, allowed = []) {
  const known = new Set(allowed.map((code) => code.toUpperCase()));
  const found = /* @__PURE__ */ new Map();
  const consider = (raw, index) => {
    const trimmed = raw.replace(/[._-]+$/, "");
    const code = normalizeCode(trimmed);
    if (!code) return;
    const shaped = /[A-Za-z]/.test(trimmed) && (/\d/.test(trimmed) || trimmed.length >= 4 && trimmed === trimmed.toUpperCase());
    if ((shaped || known.has(code)) && !found.has(code)) found.set(code, index);
  };
  for (const match of text2.matchAll(NAMED)) consider(match[1] ?? "", match.index);
  for (const match of text2.matchAll(BARE)) {
    if (NOT_A_COUPON.test(match[1] ?? "")) continue;
    consider(match[2] ?? "", match.index);
  }
  return [...found].map(([code, index]) => ({ code, index })).sort((a, b) => a.index - b.index);
}
var unlistedCode = {
  id: "codes/unlisted",
  description: "Coupon or promo codes named in the text that are not on your list of real codes (codes.allowed).",
  check(doc, ctx) {
    const allowed = new Set(ctx.config.codes.allowed.map((code) => code.toUpperCase()));
    for (const mention of couponMentions(doc.copy, ctx.config.codes.allowed)) {
      if (allowed.has(mention.code)) continue;
      ctx.report({
        message: `coupon code "${mention.code}" is not on the allowed list: add it to codes.allowed if it is real, or remove it`,
        line: doc.lineAt(mention.index)
      });
    }
  }
};

// src/rules/depth.ts
var AMOUNT = /[$£€¥₹]\s?\d[\d,]*(?:\.\d+)?|\d+(?:\.\d+)?\s?%/g;
var COMBINE = /[×=+]|\b(?:plus|minus|of|totals?|comes? to|leaves|equals|times)\b/i;
function hasWorkedFigure(text2) {
  return withoutHtmlTags(text2).split(/(?<=[.!?])\s+/).some((sentence) => (sentence.match(AMOUNT)?.length ?? 0) >= 2 && COMBINE.test(sentence));
}
function hasOwnWork(doc) {
  return doc.hasTable || hasWorkedFigure(doc.text);
}
var minWords = {
  id: "depth/min-words",
  description: "Minimum words in the body, set per format. Code blocks, URLs, HTML tags and the Sources section do not count.",
  check(doc, ctx) {
    const min = ctx.formatOf(doc).minWords;
    if (doc.words < min)
      ctx.report({ message: `body has ${doc.words} words; the ${doc.format} format needs at least ${min}`, line: doc.bodyLine });
  }
};
var ownWork = {
  id: "depth/own-work",
  description: "Short formats must add something of their own: a table that renders, or a worked figure.",
  check(doc, ctx) {
    if (!ctx.formatOf(doc).requireOwnWork || hasOwnWork(doc)) return;
    ctx.report({
      message: `a ${doc.format} page needs a table or a worked figure of its own (two amounts combined in one sentence)`,
      line: doc.bodyLine
    });
  }
};

// src/rules/duplicates.ts
function similarPairs(texts, shingleSize = 5, threshold = 0) {
  const sets = texts.map((text2) => shingles(text2, shingleSize));
  const index = /* @__PURE__ */ new Map();
  for (const [doc, set] of sets.entries()) {
    for (const shingle of set) {
      const list = index.get(shingle);
      if (list) list.push(doc);
      else index.set(shingle, [doc]);
    }
  }
  const shared = /* @__PURE__ */ new Map();
  const n = texts.length;
  for (const list of index.values()) {
    if (list.length < 2) continue;
    for (let i = 0; i < list.length; i += 1) {
      for (let j = i + 1; j < list.length; j += 1) {
        const key = list[i] * n + list[j];
        shared.set(key, (shared.get(key) ?? 0) + 1);
      }
    }
  }
  const pairs = [];
  for (const [key, count] of shared) {
    const a = Math.floor(key / n);
    const b = key % n;
    const union = sets[a].size + sets[b].size - count;
    const score = union === 0 ? 0 : count / union;
    if (score >= threshold) pairs.push({ a, b, score });
  }
  return pairs.sort((x, y) => y.score - x.score || x.a - y.a || x.b - y.b);
}
var nearDuplicate = {
  id: "duplicates/near-duplicate",
  description: "Two pages whose text overlaps too much (Jaccard similarity of 5-word shingles at or above 0.45).",
  checkAll(docs, ctx) {
    const { threshold, shingleSize, minWords: minWords2 } = ctx.config.duplicates;
    const candidates = docs.filter((doc) => doc.words >= minWords2);
    const closest = /* @__PURE__ */ new Map();
    for (const pair of similarPairs(
      candidates.map((doc) => doc.text),
      shingleSize,
      threshold
    )) {
      const a = candidates[pair.a];
      const b = candidates[pair.b];
      if (!closest.has(a)) closest.set(a, { other: b, score: pair.score });
      if (!closest.has(b)) closest.set(b, { other: a, score: pair.score });
    }
    for (const [doc, { other, score }] of closest) {
      ctx.report({
        doc,
        line: doc.bodyLine,
        message: `${Math.round(score * 100)}% the same as ${other.path} (limit ${Math.round(threshold * 100)}%): merge the two pages or make this one different`
      });
    }
  }
};

// src/rules/freshness.ts
var CURRENCY_AMOUNT = /[$£€¥₹]\s?\d|\b\d[\d,.]*\s?(?:USD|EUR|GBP|CAD|AUD|dollars?|euros?|pounds?)\b/i;
var PERCENT = /\d\s?%/;
var PRICE_WORD = /\b(?:price|prices|priced|pricing|cost|costs|fee|fees|rate|rates|commission|renewal|subscription)\b/i;
function hasPriceFacts(text2) {
  return CURRENCY_AMOUNT.test(text2) || PERCENT.test(text2) && PRICE_WORD.test(text2);
}
var DATE_VALUE = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;
function dateValue(value) {
  if (typeof value !== "string" || !DATE_VALUE.test(value.trim())) return null;
  const day = value.trim().slice(0, 10);
  const parsed = /* @__PURE__ */ new Date(`${day}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === day ? day : null;
}
function checkedDate(doc, fields) {
  for (const field of [fields.checked, fields.updated, fields.date]) {
    const day = dateValue(doc.data[field]);
    if (day) return { field, day };
  }
  return null;
}
var stalePrices = {
  id: "freshness/stale-prices",
  description: "A page that states prices or fees must have been checked recently: warns after 60 days, fails after 90.",
  check(doc, ctx) {
    if (!hasPriceFacts(doc.text)) return;
    const { fields, freshness } = ctx.config;
    const checked = checkedDate(doc, fields);
    if (!checked) {
      ctx.report({
        message: `states prices but has no "${fields.checked}", "${fields.updated}" or "${fields.date}" date to show how old they are`
      });
      return;
    }
    const age = ageInDays(checked.day, ctx.now);
    const line = doc.fieldLine(checked.field);
    const detail = `prices last checked ${checked.day} (${age} days ago): re-read the sources and set "${fields.checked}:" to the day you did`;
    if (age > freshness.errorAfterDays) ctx.report({ message: `${detail} (limit ${freshness.errorAfterDays} days)`, line });
    else if (age > freshness.warnAfterDays)
      ctx.report({ message: `${detail} (fails after ${freshness.errorAfterDays} days)`, line, severity: "warn" });
  }
};

// src/rules/frontmatter.ts
var validFrontmatter = {
  id: "frontmatter/valid",
  description: "The front matter must be readable: YAML between --- lines or TOML between +++ lines.",
  check(doc, ctx) {
    if (doc.frontmatterError)
      ctx.report({ message: `cannot read front matter: ${doc.frontmatterError.message}`, line: doc.frontmatterError.line });
  }
};
var requiredFields = {
  id: "frontmatter/required",
  description: "Required front matter fields (title, description and date by default) must be present and not empty.",
  check(doc, ctx) {
    if (doc.frontmatterError) return;
    for (const field of ctx.config.requiredFields) {
      const value = doc.data[field];
      const empty = value === void 0 || value === null || typeof value === "string" && !value.trim() || Array.isArray(value) && value.length === 0;
      if (empty) ctx.report({ message: `front matter needs "${field}"`, line: doc.fieldLine(field) });
    }
  }
};
var knownFormat = {
  id: "frontmatter/format",
  description: "The format field must name a format defined in the config.",
  check(doc, ctx) {
    if (ctx.config.formats[doc.format]) return;
    ctx.report({
      message: `unknown format "${doc.format}": use one of ${Object.keys(ctx.config.formats).join(", ")}, or define it under "formats"`,
      line: doc.fieldLine(ctx.config.fields.format)
    });
  }
};
var validDates = {
  id: "frontmatter/dates",
  description: "Dates must be real YYYY-MM-DD days, not in the future, and updated cannot be before date.",
  check(doc, ctx) {
    const { date, updated, checked } = ctx.config.fields;
    const today = ctx.now.toISOString().slice(0, 10);
    const days = {};
    for (const field of [date, updated, checked]) {
      const value = doc.data[field];
      if (value === void 0 || value === null) continue;
      const day = dateValue(value);
      if (!day) {
        ctx.report({
          message: `"${field}" must be a real date written YYYY-MM-DD (got ${JSON.stringify(value)})`,
          line: doc.fieldLine(field)
        });
        continue;
      }
      days[field] = day;
      if (day > today) ctx.report({ message: `"${field}" is in the future (${day})`, line: doc.fieldLine(field) });
    }
    const published = days[date];
    const changed = days[updated];
    if (published && changed && changed < published) {
      ctx.report({ message: `"${updated}" (${changed}) is before "${date}" (${published})`, line: doc.fieldLine(updated) });
    }
  }
};
var descriptionLength = {
  id: "frontmatter/description-length",
  description: "The description should be one or two sentences: 50 to 160 characters by default.",
  severity: "warn",
  check(doc, ctx) {
    const field = ctx.config.fields.description;
    const value = doc.data[field];
    if (typeof value !== "string" || !value.trim()) return;
    const length = [...value.trim().replace(/\s+/g, " ")].length;
    const { minLength, maxLength } = ctx.config.description;
    if (length < minLength) {
      ctx.report({
        message: `"${field}" is ${length} characters: too short to say what the page covers (at least ${minLength})`,
        line: doc.fieldLine(field)
      });
    } else if (length > maxLength) {
      ctx.report({
        message: `"${field}" is ${length} characters: too long for a search snippet (at most ${maxLength})`,
        line: doc.fieldLine(field)
      });
    }
  }
};

// src/rules/sources.ts
var FORUM_HOST = /(^|[.-])forums?\./i;
function isDeniedSource(url, sources) {
  const host = hostOf(url);
  if (!host) return false;
  if (matchesAnyDomain(host, sources.allow)) return false;
  return matchesAnyDomain(host, sources.deny) || sources.denyForumHosts && FORUM_HOST.test(host);
}
function isUsableSource(url, sources) {
  return isHttpsUrl(url) && !isDeniedSource(url, sources);
}
function isPrimarySource(url, sources) {
  const host = hostOf(url);
  return isUsableSource(url, sources) && host !== null && matchesAnyDomain(host, sources.primaryDomains);
}
function usableSources(doc, config) {
  return [...new Set(doc.sources.map((source) => source.url).filter((url) => isUsableSource(url, config.sources)))];
}
var short = (url) => url.length > 80 ? `${url.slice(0, 77)}...` : url;
var minSources = {
  id: "sources/min-count",
  description: "Each page needs a minimum number of usable sources (https, not a forum or social site). Set per format.",
  check(doc, ctx) {
    const min = ctx.formatOf(doc).minSources;
    const has = usableSources(doc, ctx.config).length;
    if (has < min) {
      ctx.report({
        message: `needs ${min} usable source${min === 1 ? "" : "s"} (has ${has}): list them in "${ctx.config.fields.sources}:" or under a Sources heading`,
        line: doc.fieldLine(ctx.config.fields.sources)
      });
    }
  }
};
var httpsOnly = {
  id: "sources/https-only",
  description: "A listed source that is not an https URL: plain http, another scheme, or no link at all.",
  check(doc, ctx) {
    for (const source of doc.sources) {
      if (isHttpsUrl(source.url)) continue;
      ctx.report({
        message: source.url ? `source is not an https URL: ${short(source.url)}` : `source has no URL: ${short(source.name ?? "(empty)")}`,
        line: source.line
      });
    }
  }
};
var noForums = {
  id: "sources/no-forums",
  description: "Forums, Q&A sites, social networks and slide decks listed as sources. Anyone can post there.",
  check(doc, ctx) {
    for (const source of doc.sources) {
      if (!isHttpsUrl(source.url) || !isDeniedSource(source.url, ctx.config.sources)) continue;
      ctx.report({
        message: `${hostOf(source.url)} is a forum or social site, not a source: cite where the fact comes from`,
        line: source.line
      });
    }
  }
};
var primaryRequired = {
  id: "sources/primary-required",
  description: "Formats that report someone's fee, rule or announcement must cite that party or a government body.",
  check(doc, ctx) {
    if (!ctx.formatOf(doc).requirePrimarySource) return;
    if (doc.sources.some((source) => isPrimarySource(source.url, ctx.config.sources))) return;
    ctx.report({
      message: `a ${doc.format} page needs a primary source: the organisation's own site or a government body (sources.primaryDomains)`,
      line: doc.fieldLine(ctx.config.fields.sources)
    });
  }
};

// src/rules/structure.ts
var MARK = String.raw`(?:\*\*|__|\*|_)?`;
var NAME = String.raw`\p{Lu}[\p{L}'’.-]*(?:[ \t]+\p{Lu}[\p{L}'’.-]*){0,3}`;
var DATE = String.raw`(?:\d{1,2}[ \t]+\p{L}+,?[ \t]+\d{4}|\p{L}+[ \t]+\d{1,2},?[ \t]+\d{4}|\d{4}-\d{2}-\d{2})`;
var BYLINE = new RegExp(
  String.raw`^[ \t>*_]*(?:[Bb]y[ \t]+${MARK}${NAME}(?:[ \t]*\([^)\n]*\))?${MARK}[ \t]*(?:[·•|—–]|-[ \t]|$)` + String.raw`|(?:[Pp]ublished|[Ll]ast[ \t]+[Uu]pdated|[Uu]pdated|[Pp]osted)(?:[ \t]+on)?[ \t]*:?[ \t]*${MARK}[ \t]*${DATE})`,
  "u"
);
var isBylineLine = (line) => line.trim().length <= 200 && BYLINE.test(line.trim());
var bylineInBody = {
  id: "structure/byline-in-body",
  description: 'A byline or "Published" date typed into the body, where it goes stale. Put it in front matter.',
  severity: "warn",
  check(doc, ctx) {
    const lines = doc.copy.split("\n");
    const blank = (index) => index < 0 || index >= lines.length || !lines[index].trim();
    for (const [index, line] of lines.entries()) {
      if (isBylineLine(line) && blank(index - 1) && blank(index + 1)) {
        ctx.report({ message: "byline or date line in the body: move the author and dates to front matter", line: doc.bodyLine + index });
      }
    }
  }
};
function isTemplateSlug(slug, patterns) {
  return patterns.some((pattern) => new RegExp(pattern).test(slug));
}
var templateSlug = {
  id: "structure/template-slug",
  description: `Slugs made by bolting a stock modifier onto another page's keyword ("...-guide-289", "...-2027-updated-guide").`,
  check(doc, ctx) {
    if (isTemplateSlug(doc.slug, ctx.config.slugs.templatePatterns)) {
      ctx.report({
        message: `slug "${doc.slug}" is a template variant of another page: scaled copies of one topic are low-value content`,
        line: doc.fieldLine(ctx.config.fields.slug)
      });
    }
  }
};

// src/rules/voice.ts
var FIRST_HAND = /\b(?:in my experience|in our experience|we tested|we tried|i tested|i tried|our team found|our testing|our tests)\b/gi;
var FIRST_PERSON_VIEW = /\b(?:in my view|my view|in my opinion|my opinion|in our view|our view|in our opinion)\b/gi;
var REVIEW_CLAIM = /\b(?:medically|clinically|financially|legally|professionally|expert)[- ]reviewed\b|\b(?:fact[- ]checked|reviewed|vetted|verified) by (?:a|an|our)(?: (?:team of|panel of|in-house|licensed|certified|qualified|board-certified))* (?:experts?|doctors?|physicians?|veterinarians?|vets?|nurses?|dietitians?|pharmacists?|lawyers?|attorneys?|accountants?|cpas?|advis[eo]rs?|financial|tax|legal|medical|editors?|professionals?|specialists?)\b/gi;
function each(pattern, doc, visit) {
  const seen = /* @__PURE__ */ new Set();
  for (const match of doc.prose.matchAll(pattern)) {
    const phrase = match[0].toLowerCase().replace(/\s+/g, " ");
    const line = doc.lineAt(match.index);
    if (seen.has(`${line}:${phrase}`)) continue;
    seen.add(`${line}:${phrase}`);
    visit(phrase, line);
  }
}
var firstHandClaim = {
  id: "voice/first-hand-claim",
  description: 'First-hand claims a reader cannot check ("we tested", "in my experience"). Keep them only when the page shows the test.',
  check(doc, ctx) {
    each(FIRST_HAND, doc, (phrase, line) => {
      ctx.report({
        message: `first-hand claim "${phrase}": show the test or the experience on the page, or remove the claim`,
        line
      });
    });
  }
};
var firstPersonOpinion = {
  id: "voice/first-person-opinion",
  description: `A point presented as the writer's opinion ("in my view") instead of with its reason.`,
  severity: "warn",
  check(doc, ctx) {
    each(FIRST_PERSON_VIEW, doc, (phrase, line) => {
      ctx.report({ message: `first-person opinion "${phrase}": state the point and the reason for it`, line });
    });
  }
};
var reviewClaim = {
  id: "voice/review-claim",
  description: 'Claims that an expert reviewed the page ("medically reviewed", "reviewed by our experts") with nobody named.',
  check(doc, ctx) {
    each(REVIEW_CLAIM, doc, (phrase, line) => {
      ctx.report({
        message: `review claim "${phrase}": name the reviewer and their qualification in the page's metadata, or remove the claim`,
        line
      });
    });
  }
};

// src/rules/index.ts
var builtinRules = [
  minSources,
  httpsOnly,
  noForums,
  primaryRequired,
  minWords,
  ownWork,
  stockPhrases,
  firstHandClaim,
  firstPersonOpinion,
  reviewClaim,
  stalePrices,
  nearDuplicate,
  unlistedCode,
  templateSlug,
  bylineInBody,
  validFrontmatter,
  requiredFields,
  knownFormat,
  validDates,
  descriptionLength
];

// src/engine.ts
function allRules(config) {
  const rules = [...builtinRules];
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
var DIRECTIVE = /(?:<!--|\{\/\*)\s*honest-lint-(disable-next-line|disable)\b([^>*]*?)(?:-->|\*\/\})/g;
function readDisables(raw) {
  const disables = { file: /* @__PURE__ */ new Set(), lines: /* @__PURE__ */ new Map() };
  for (const match of raw.matchAll(DIRECTIVE)) {
    const ids = (match[2] ?? "").split(/[\s,]+/).map((id) => id.trim()).filter(Boolean);
    const set = ids.length > 0 ? ids : ["*"];
    if (match[1] === "disable") for (const id of set) disables.file.add(id);
    else {
      const end = match.index + match[0].length;
      const line = raw.slice(0, end).split("\n").length + 1;
      const existing = disables.lines.get(line) ?? /* @__PURE__ */ new Set();
      for (const id of set) existing.add(id);
      disables.lines.set(line, existing);
    }
  }
  return disables;
}
function isDisabled(disables, ruleId, line) {
  if (disables.file.has("*") || disables.file.has(ruleId)) return true;
  const onLine = disables.lines.get(line);
  return onLine !== void 0 && (onLine.has("*") || onLine.has(ruleId));
}
function lintDocs(docs, config, now = /* @__PURE__ */ new Date()) {
  const rules = allRules(config);
  const findings = [];
  const disables = new Map(docs.map((doc) => [doc, readDisables(doc.raw)]));
  const formatOf = (doc) => config.formats[doc.format] ?? config.formats[config.defaultFormat];
  for (const rule of rules) {
    const setting = config.rules[rule.id] ?? rule.severity ?? "error";
    if (setting === "off") continue;
    const contextFor = (current) => ({
      config,
      now,
      settings: config.settings,
      formatOf,
      report(report) {
        const doc = report.doc ?? current;
        if (!doc) throw new Error(`Rule ${rule.id}: report() inside checkAll needs a doc`);
        const line = Math.max(1, Math.floor(report.line ?? 1));
        if (isDisabled(disables.get(doc) ?? { file: /* @__PURE__ */ new Set(), lines: /* @__PURE__ */ new Map() }, rule.id, line)) return;
        const severity = setting === "warn" || report.severity === "warn" ? "warn" : "error";
        findings.push({ ruleId: rule.id, severity, message: report.message, file: doc.path, line });
      }
    });
    const crashed = (doc, error) => {
      findings.push({
        ruleId: rule.id,
        severity: "error",
        message: `rule crashed: ${error instanceof Error ? error.message : String(error)}`,
        file: doc?.path ?? docs[0]?.path ?? "",
        line: 1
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
        crashed(void 0, error);
      }
    }
  }
  const order = new Map(rules.map((rule, index) => [rule.id, index]));
  findings.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || (order.get(a.ruleId) ?? 0) - (order.get(b.ruleId) ?? 0));
  const errors = findings.filter((finding) => finding.severity === "error").length;
  return { findings, files: docs.length, errors, warnings: findings.length - errors };
}
function lint(inputs, options = {}) {
  const config = options.config && isResolvedConfig(options.config) ? options.config : resolveConfig(options.config);
  const docs = inputs.map((input) => parseDoc(input.path, input.content, config));
  return lintDocs(docs, config, options.now);
}

// src/files.ts
import { existsSync as existsSync2, readdirSync, statSync } from "node:fs";
import { join as join2, relative, resolve as resolve2, sep } from "node:path";
var posix = (path) => path.split(sep).join("/");
function findFiles(paths, config, cwd = process.cwd()) {
  const include = config.include.map(globToRegExp);
  const builtin = config.exclude.filter((glob) => DEFAULT_EXCLUDE.includes(glob)).map(globToRegExp);
  const exclude = config.exclude.filter((glob) => !DEFAULT_EXCLUDE.includes(glob)).map(globToRegExp);
  const matches = (list, path) => list.some((pattern) => pattern.test(path) || pattern.test(`/${path}`.slice(1)));
  const found = /* @__PURE__ */ new Set();
  for (const given of paths.length > 0 ? paths : ["."]) {
    const absolute = resolve2(cwd, given);
    if (!existsSync2(absolute)) throw new Error(`No such file or folder: ${given}`);
    if (statSync(absolute).isFile()) {
      found.add(posix(relative(cwd, absolute)) || given);
      continue;
    }
    for (const entry of readdirSync(absolute, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile()) continue;
      const full = join2(entry.parentPath, entry.name);
      const fromCwd = posix(relative(cwd, full));
      const fromGiven = posix(relative(absolute, full));
      const included = matches(include, fromCwd) || matches(include, fromGiven);
      const excluded = matches(exclude, fromCwd) || matches(exclude, fromGiven) || matches(exclude, `x/${fromGiven}`) || matches(builtin, `x/${fromGiven}`);
      if (included && !excluded) found.add(fromCwd);
    }
  }
  return [...found].sort();
}

// src/run.ts
async function runFiles(options = {}) {
  const cwd = options.cwd ?? process.cwd();
  const loaded = options.config ? { config: options.config, file: null } : await loadConfig({ cwd, file: options.configFile });
  const config = options.rules ? { ...loaded.config, rules: { ...loaded.config.rules, ...options.rules } } : loaded.config;
  const files = findFiles(options.paths ?? ["."], config, cwd);
  const inputs = files.map((path) => ({ path, content: readFileSync2(resolve3(cwd, path), "utf8") }));
  const result = lint(inputs, { config: markResolved(config), now: options.now });
  return { ...result, configFile: loaded.file };
}
function markResolved(config) {
  return Object.assign(defaultConfig(), config);
}

// src/action.ts
function getInput(env, name) {
  return (env[`INPUT_${name.replace(/ /g, "_").toUpperCase()}`] ?? "").trim();
}
var escapeData2 = (text2) => text2.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
async function runAction(io) {
  const { env, out } = io;
  const setOutput = (name, value) => {
    if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `${name}=${value}${EOL}`);
  };
  try {
    const paths = getInput(env, "paths").split(/\r?\n/).map((path) => path.trim()).filter(Boolean);
    const maxWarningsInput = getInput(env, "max-warnings");
    const maxWarnings = maxWarningsInput === "" ? Number.POSITIVE_INFINITY : Number(maxWarningsInput);
    if (maxWarningsInput !== "" && (!Number.isInteger(maxWarnings) || maxWarnings < 0))
      throw new ConfigError(`max-warnings must be a whole number (got "${maxWarningsInput}")`);
    const nowInput = getInput(env, "now");
    const now = nowInput ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(nowInput) ? `${nowInput}T12:00:00Z` : nowInput) : void 0;
    if (now && Number.isNaN(now.getTime())) throw new ConfigError(`now must be a date such as 2026-01-31 (got "${nowInput}")`);
    const result = await runFiles({
      paths: paths.length > 0 ? paths : ["."],
      cwd: io.cwd,
      configFile: getInput(env, "config") || void 0,
      now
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
    out(`::error::${escapeData2(error instanceof Error ? error.message : String(error))}`);
    return 2;
  }
}

// src/action-main.ts
runAction({ env: process.env, out: (text2) => console.log(text2) }).then((code) => {
  process.exitCode = code;
});
