# Writing a plugin

A plugin adds rules that only make sense for your site: "health pages cite a health body", "every comparison has a pricing table", "product pages name the manufacturer's site". The built-in rules stay general; your house rules live in your repo.

A plugin is an object with a name and a list of rules. It needs no build step and no imports.

```js
// lint/house-rules.mjs
export default {
  name: "house",
  rules: [
    {
      id: "house/needs-author",
      description: "Every page names its author in front matter.",
      severity: "error", // or "warn"; "error" when left out
      check(doc, ctx) {
        if (!doc.data.author) {
          ctx.report({ message: 'front matter needs "author"', line: doc.fieldLine("title") });
        }
      },
    },
  ],
};
```

Load it:

```js
// honest-lint.config.mjs
import house from "./lint/house-rules.mjs";

export default { plugins: [house] };
```

It then behaves like a built-in rule: it shows in `--list-rules`, takes `rules: { "house/needs-author": "warn" }`, and obeys `<!-- honest-lint-disable house/needs-author -->`.

## A rule

| Field | |
| --- | --- |
| `id` | Unique. Use `<plugin-name>/<rule-name>`. Reusing a built-in id is an error. |
| `description` | One sentence. Shown by `--list-rules`. |
| `severity` | Default level: `"error"` (the default) or `"warn"`. |
| `check(doc, ctx)` | Called once per file. |
| `checkAll(docs, ctx)` | Called once with every file, for rules that compare files. |

A rule has `check`, `checkAll`, or both. A rule that throws is reported as a finding (`rule crashed: ...`) and the run continues.

## What a rule gets

`doc`, one parsed file:

| Property | |
| --- | --- |
| `path` | File path, forward slashes |
| `slug` | Front matter `slug`, or the file name without extension |
| `format` | Front matter `format`, or the default |
| `data` | Front matter as an object |
| `raw` | The whole file |
| `body` | Markdown after the front matter |
| `text` | The body as a reader sees it: no markup, code blocks or Sources section |
| `prose` | `body` with code, URLs, quoted text, comments and the Sources section blanked out; same offsets as `body` |
| `copy` | Like `prose`, but quoted text and inline code are kept |
| `words` | Word count of `text` |
| `headings` | `{ level, text, line }[]` |
| `hasTable` | True when the body has a rendered markdown table |
| `sources` | `{ url, name?, line, from }[]` from front matter and the Sources section |
| `fieldLine(name)` | Line of a front matter field (1 when absent) |
| `lineAt(offset)` | File line for an offset into `body`, `prose` or `copy` |

`ctx`:

| Property | |
| --- | --- |
| `report({ message, line?, doc?, severity? })` | Record a finding. `doc` is required in `checkAll`. `severity: "warn"` lowers one finding to a warning. |
| `config` | The full resolved config (thresholds, source lists, formats) |
| `formatOf(doc)` | The format rules that apply to a file |
| `settings` | The `settings` object from the config file, for your options |
| `now` | The run's clock (`--now`), a `Date` |

Search `doc.prose` when you look for wording, so quotes and code are skipped, and turn the match offset into a line:

```js
check(doc, ctx) {
  for (const match of doc.prose.matchAll(/\bguaranteed returns?\b/gi)) {
    ctx.report({ message: `"${match[0]}": no return is guaranteed`, line: doc.lineAt(match.index) });
  }
}
```

## A complete example: stricter sources for health pages

Pages filed under a health category must cite at least two sources from a list of health bodies. The list and the minimum come from `settings`, so the rule itself holds no site data. This file is in the repo as [`examples/plugins/health-sources.mjs`](../examples/plugins/health-sources.mjs) and is covered by the test suite.

```js
const HEALTH_TOPIC = /(^|-)(health|symptoms?|emergency|first-aid|safety)(-|$)/;

const host = (url) => {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
};
const slug = (text) => String(text ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-");

export default {
  name: "health",
  rules: [
    {
      id: "health/authoritative-sources",
      description: "A page filed under a health topic needs sources from recognised health bodies.",
      check(doc, ctx) {
        if (!HEALTH_TOPIC.test(slug(doc.data.category))) return;
        const { domains = ["who.int", "nih.gov", "cdc.gov", "nhs.uk"], minSources = 3 } = ctx.settings.health ?? {};
        const strong = doc.sources.filter((source) => {
          const name = host(source.url);
          return source.url.startsWith("https://") && domains.some((domain) => name === domain || name.endsWith(`.${domain}`));
        }).length;
        if (strong < minSources) {
          ctx.report({
            message: `a health page needs ${minSources} sources from ${domains.join(", ")} (has ${strong})`,
            line: doc.fieldLine("sources"),
          });
        }
      },
    },
  ],
};
```

```js
// honest-lint.config.mjs
import health from "./lint/health-sources.mjs";

export default {
  plugins: [health],
  settings: { health: { minSources: 2, domains: ["who.int", "nih.gov", "cdc.gov", "nhs.uk"] } },
};
```

## A rule that compares files

```js
{
  id: "house/unique-titles",
  description: "No two pages share a title.",
  checkAll(docs, ctx) {
    const seen = new Map();
    for (const doc of docs) {
      const title = String(doc.data.title ?? "").trim().toLowerCase();
      if (!title) continue;
      const first = seen.get(title);
      if (first) ctx.report({ doc, message: `same title as ${first.path}`, line: doc.fieldLine("title") });
      else seen.set(title, doc);
    }
  },
}
```

## Types

With TypeScript, or JSDoc in a `.mjs` file:

```js
/** @type {import("@victor-studios/honest-lint").Plugin} */
export default { name: "house", rules: [] };
```

`definePlugin`, `defineRule` and `defineConfig` are identity helpers that give you the same checking.

## Publishing a plugin

Name the package `honest-lint-plugin-<name>` and export the plugin object as the default export. Users then write `plugins: ["honest-lint-plugin-<name>"]` in JSON, or import it in a JS config.
