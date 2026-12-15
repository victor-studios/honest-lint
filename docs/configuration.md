# Configuration

honest-lint works with no config file. Add one when you want different thresholds, your own source lists, your own formats, or plugin rules.

It looks in the folder you run it from for, in order:

1. `honest-lint.config.mjs`
2. `honest-lint.config.js` (must be an ES module)
3. `honest-lint.config.json`

or the file you name with `--config <file>`. `honest-lint --init` writes a starter file.

```js
// honest-lint.config.mjs
/** @type {import("@victor-studios/honest-lint").Config} */
export default {
  defaultFormat: "guide",
  formats: {
    guide: { minWords: 900, minSources: 3 },
  },
};
```

A misspelt option is an error, not a silent no-op: `Unknown option formats.guide.minWord. Known: minWords, minSources, requirePrimarySource, requireOwnWork`.

## Every option

### `include`, `exclude`

Which files are linted inside the folders you pass. Globs: `**` any folders, `*` anything but a slash, `?` one character.

```js
include: ["**/*.md", "**/*.mdx", "**/*.markdown"], // default
exclude: ["**/drafts/**"],                          // added to the built-in list
```

Always skipped: `node_modules`, dot folders, and `README.md`, `CHANGELOG.md`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, `LICENSE.md`, `AGENTS.md`, `CLAUDE.md`. A file you name directly on the command line is linted whatever the globs say.

### `formats` and `defaultFormat`

A format is a kind of page with its own bar. A page picks one with `format:` in front matter; pages without it get `defaultFormat` (default `guide`).

| Option | Meaning |
| --- | --- |
| `minWords` | Minimum body words ([`depth/min-words`](rules.md#depthmin-words)) |
| `minSources` | Minimum usable sources ([`sources/min-count`](rules.md#sourcesmin-count)) |
| `requirePrimarySource` | Needs a source on `sources.primaryDomains` ([`sources/primary-required`](rules.md#sourcesprimary-required)) |
| `requireOwnWork` | Needs a table or a worked figure ([`depth/own-work`](rules.md#depthown-work)) |

Built in:

| Format | minWords | minSources | requirePrimarySource | requireOwnWork |
| --- | --- | --- | --- | --- |
| `guide` | 900 | 3 | no | no |
| `comparison` | 900 | 3 | no | no |
| `news` | 600 | 3 | yes | yes |
| `explainer` | 600 | 3 | yes | yes |

Your `formats` are merged over these. A format lists only what it changes; a new format starts from the `guide` values.

```js
formats: {
  news: { minWords: 400 },                    // keeps the other three news settings
  changelog: { minWords: 0, minSources: 0 },  // a new format
}
```

### `fields`

Front matter field names, if yours differ.

```js
fields: {
  format: "format",
  slug: "slug",
  sources: "sources",
  date: "date",       // published
  updated: "updated", // last content change
  checked: "checked", // facts last compared with their sources
  description: "description", // read by frontmatter/description-length
}
```

### `requiredFields`

```js
requiredFields: ["title", "description", "date"], // default
```

### `sources`

```js
sources: {
  // Hosts that never count as a source. Setting this replaces the built-in list.
  deny: ["reddit.com", "quora.com", "facebook.com", "instagram.com", "threads.net",
         "tiktok.com", "pinterest.com", "x.com", "twitter.com", "slideshare.net"],
  // Hosts that count even if `deny` or the forum check would refuse them.
  allow: [],
  // Refuse hosts that look like a forum: forum.example.com, forums.example.com.
  denyForumHosts: true,
  // Hosts that count as a primary source.
  primaryDomains: ["*.gov", "gov.uk", "europa.eu"],
  // Headings whose links are sources and whose text is not body copy.
  sectionHeadings: ["sources", "references", "sources and references"],
}
```

Domain patterns, everywhere a host list is accepted:

| Pattern | Matches | Does not match |
| --- | --- | --- |
| `example.com` | `example.com`, `www.example.com`, `help.example.com` | `notexample.com`, `example.com.evil.test` |
| `*.gov` | `agency.gov`, `www.agency.gov` | `agency.gov.evil.test` |
| `shop.*` | `shop.com`, `shop.co.uk`, `shop.de`, `shop.com.au` | `myshop.com`, `shop.evil.test` |

### `phrases`

```js
phrases: {
  ban: ["win-win"],          // extra stock phrases
  allow: ["in conclusion"],  // built-in phrases to permit
}
```

### `duplicates`

```js
duplicates: {
  threshold: 0.45, // Jaccard similarity at or above which two files are near-duplicates
  shingleSize: 5,  // words per shingle
  minWords: 50,    // shorter files are not compared
}
```

### `freshness`

```js
freshness: {
  warnAfterDays: 60,
  errorAfterDays: 90,
}
```

### `description`

Bounds for `frontmatter/description-length`, in characters. A judgement, not a search-engine limit; see [the rule](rules.md#frontmatterdescription-length).

```js
description: {
  minLength: 50,  // shorter is reported
  maxLength: 160, // longer is reported
}
```

### `codes`

```js
codes: {
  allowed: ["EXAMPLE10"],
  allowedFile: "content/live-codes.txt", // one per line; # starts a comment; path is relative to the config file
}
```

### `slugs`

```js
slugs: {
  // Regular expressions, as strings. Setting this replaces the default list.
  templatePatterns: ["-guide-(?!(?:19|20)\\d{2}$)\\d+$", "-for-beginners-\\d+$"],
}
```

### `rules`

`"error"`, `"warn"` or `"off"` per rule id. An id that does not exist is an error.

```js
rules: {
  "voice/first-person-opinion": "off",
  "freshness/stale-prices": "warn",
}
```

### `plugins` and `settings`

See [Writing a plugin](plugins.md).

```js
import house from "./lint/house-rules.mjs";

export default {
  plugins: [house],               // or ["./lint/house-rules.mjs"], or ["some-npm-package"]
  settings: { house: { team: "docs" } },
};
```

In a JSON config, plugins are named by path (relative to the config file) or by package name.

## Command line

```text
honest-lint [options] [file-or-folder ...]

  -c, --config <file>     Config file
  -f, --format <name>     pretty (default), summary, json, or github
      --rule <id=level>   Set one rule to error, warn or off. Repeatable.
      --max-warnings <n>  Exit 1 when there are more than n warnings
      --quiet             Show errors only
      --now <date>        Treat this date as today (YYYY-MM-DD)
      --no-color          Plain output
      --list-rules        Print every rule with its level
      --init              Write a starter config
```

`--format summary` prints one line per rule with its level, the number of findings and the number of files, most findings first, then the usual last line. A rule that reported both errors and warnings is shown as `error`, with its warnings counted at the end of the line. `--quiet` leaves the warnings out here too.

Exit codes are the same for every format: `0` no errors, `1` errors found (or more warnings than `--max-warnings`), `2` bad usage or config.
