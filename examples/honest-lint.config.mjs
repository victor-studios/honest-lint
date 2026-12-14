// Example configuration. Run it from the repository root:
//   npx honest-lint --config examples/honest-lint.config.mjs examples/content
import health from "./plugins/health-sources.mjs";

/** @type {import("@victor-studios/honest-lint").Config} */
export default {
  defaultFormat: "guide",

  formats: {
    // The built-in formats (guide, comparison, news, explainer) stay as they are.
    // "note" is this site's own short format.
    note: { minWords: 250, minSources: 2 },
  },

  sources: {
    // Who counts as a primary source for news and explainers on this site.
    primaryDomains: ["*.gov", "gov.uk", "europa.eu", "example.com"],
  },

  // The only coupon code this site may print.
  codes: { allowed: ["EXAMPLE10"] },

  rules: {
    "voice/first-person-opinion": "error",
  },

  plugins: [health],

  // Read by the health plugin.
  settings: {
    health: { minSources: 2, domains: ["who.int", "nih.gov", "cdc.gov", "nhs.uk"] },
  },
};
