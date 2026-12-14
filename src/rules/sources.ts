import { hostOf, isHttpsUrl, matchesAnyDomain } from "../text.js";
import type { Doc, ResolvedConfig, Rule, SourcesConfig } from "../types.js";

const FORUM_HOST = /(^|[.-])forums?\./i;

/** True when the host is a forum, Q&A site, social network or slide deck, and not on the allow list. */
export function isDeniedSource(url: string, sources: SourcesConfig): boolean {
  const host = hostOf(url);
  if (!host) return false;
  if (matchesAnyDomain(host, sources.allow)) return false;
  return matchesAnyDomain(host, sources.deny) || (sources.denyForumHosts && FORUM_HOST.test(host));
}

/** A source that counts: an https URL on a host that is not denied. */
export function isUsableSource(url: string, sources: SourcesConfig): boolean {
  return isHttpsUrl(url) && !isDeniedSource(url, sources);
}

/** A usable source on one of the primary domains. */
export function isPrimarySource(url: string, sources: SourcesConfig): boolean {
  const host = hostOf(url);
  return isUsableSource(url, sources) && host !== null && matchesAnyDomain(host, sources.primaryDomains);
}

export function usableSources(doc: Doc, config: ResolvedConfig): string[] {
  return [...new Set(doc.sources.map((source) => source.url).filter((url) => isUsableSource(url, config.sources)))];
}

const short = (url: string): string => (url.length > 80 ? `${url.slice(0, 77)}...` : url);

export const minSources: Rule = {
  id: "sources/min-count",
  description: "Each page needs a minimum number of usable sources (https, not a forum or social site). Set per format.",
  check(doc, ctx) {
    const min = ctx.formatOf(doc).minSources;
    const has = usableSources(doc, ctx.config).length;
    if (has < min) {
      ctx.report({
        message: `needs ${min} usable source${min === 1 ? "" : "s"} (has ${has}): list them in "${ctx.config.fields.sources}:" or under a Sources heading`,
        line: doc.fieldLine(ctx.config.fields.sources),
      });
    }
  },
};

export const httpsOnly: Rule = {
  id: "sources/https-only",
  description: "A listed source that is not an https URL: plain http, another scheme, or no link at all.",
  check(doc, ctx) {
    for (const source of doc.sources) {
      if (isHttpsUrl(source.url)) continue;
      ctx.report({
        message: source.url ? `source is not an https URL: ${short(source.url)}` : `source has no URL: ${short(source.name ?? "(empty)")}`,
        line: source.line,
      });
    }
  },
};

export const noForums: Rule = {
  id: "sources/no-forums",
  description: "Forums, Q&A sites, social networks and slide decks listed as sources. Anyone can post there.",
  check(doc, ctx) {
    for (const source of doc.sources) {
      if (!isHttpsUrl(source.url) || !isDeniedSource(source.url, ctx.config.sources)) continue;
      ctx.report({
        message: `${hostOf(source.url)} is a forum or social site, not a source: cite where the fact comes from`,
        line: source.line,
      });
    }
  },
};

export const primaryRequired: Rule = {
  id: "sources/primary-required",
  description: "Formats that report someone's fee, rule or announcement must cite that party or a government body.",
  check(doc, ctx) {
    if (!ctx.formatOf(doc).requirePrimarySource) return;
    if (doc.sources.some((source) => isPrimarySource(source.url, ctx.config.sources))) return;
    ctx.report({
      message: `a ${doc.format} page needs a primary source: the organisation's own site or a government body (sources.primaryDomains)`,
      line: doc.fieldLine(ctx.config.fields.sources),
    });
  },
};
