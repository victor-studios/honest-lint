// A site-specific rule, written as a plugin.
// Pages filed under a health topic must cite a minimum number of sources from a list
// of health bodies. Everything else about the page is left to the built-in rules.

const DEFAULT_DOMAINS = ["who.int", "nih.gov", "cdc.gov", "nhs.uk"];
const HEALTH_TOPIC = /(^|-)(health|symptoms?|emergency|first-aid|safety)(-|$)/;

function host(url) {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

const slug = (text) =>
  String(text ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-");

/** @type {import("@victor-studios/honest-lint").Plugin} */
export default {
  name: "health",
  rules: [
    {
      id: "health/authoritative-sources",
      description: "A page filed under a health topic needs sources from recognised health bodies.",
      check(doc, ctx) {
        if (!HEALTH_TOPIC.test(slug(doc.data.category))) return;
        const settings = ctx.settings.health ?? {};
        const domains = settings.domains ?? DEFAULT_DOMAINS;
        const min = settings.minSources ?? 3;
        const strong = doc.sources.filter((source) => {
          const name = host(source.url);
          return source.url.startsWith("https://") && domains.some((domain) => name === domain || name.endsWith(`.${domain}`));
        }).length;
        if (strong < min) {
          ctx.report({
            message: `a health page needs ${min} sources from ${domains.join(", ")} (has ${strong})`,
            line: doc.fieldLine("sources"),
          });
        }
      },
    },
  ],
};
