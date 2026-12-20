# honest-lint

[![CI](https://github.com/victor-studios/honest-lint/actions/workflows/ci.yml/badge.svg)](https://github.com/victor-studios/honest-lint/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@victor-studios/honest-lint)](https://www.npmjs.com/package/@victor-studios/honest-lint)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/victor-studios/honest-lint/badge)](https://scorecard.dev/viewer/?uri=github.com/victor-studios/honest-lint)

A linter for markdown articles that checks **evidence and substance, not just wording**.

Style linters tell you a sentence is passive. honest-lint tells you the article has one real source, quotes a price nobody has checked since January, claims "we tested" with no test on the page, names a coupon code that does not exist, and is 82% the same as the article next to it.

It runs before you publish: as a CLI, a GitHub Action, or a library. No dependencies, no network calls, no AI.

```text
$ npx honest-lint content/

content/best-budgeting-apps-guide-289.md
   1  error  slug "best-budgeting-apps-guide-289" is a template variant of another page: scaled copies of one topic are low-value content  structure/template-slug
   2  error  stock phrase "ultimate guide" in the title: say the specific thing instead  phrases/stock
   3  warn   "description" is 32 characters: too short to say what the page covers (at least 50)  frontmatter/description-length
   4  error  prices last checked 2026-01-10 (339 days ago): re-read the sources and set "checked:" to the day you did (limit 90 days)  freshness/stale-prices
   6  error  needs 3 usable sources (has 0): list them in "sources:" or under a Sources heading  sources/min-count
   6  error  a news page needs a primary source: the organisation's own site or a government body (sources.primaryDomains)  sources/primary-required
   7  error  reddit.com is a forum or social site, not a source: cite where the fact comes from  sources/no-forums
   8  error  source is not an https URL: http://example.org/old-report  sources/https-only
  11  error  body has 63 words; the news format needs at least 600  depth/min-words
  12  warn   byline or date line in the body: move the author and dates to front matter  structure/byline-in-body
  14  error  stock phrase "game-changer": say the specific thing instead  phrases/stock
  14  error  first-hand claim "we tested": show the test or the experience on the page, or remove the claim  voice/first-hand-claim
  14  error  review claim "reviewed by our experts": name the reviewer and their qualification in the page's metadata, or remove the claim  voice/review-claim
  16  error  coupon code "NOTREAL50" is not on the allowed list: add it to codes.allowed if it is real, or remove it  codes/unlisted

✖ 19 problems (17 errors, 2 warnings) in 1 of 2 files
```

(Shortened. That file is [`examples/content/best-budgeting-apps-guide-289.md`](examples/content/best-budgeting-apps-guide-289.md); run it yourself with the command under [Try it on the examples](#try-it-on-the-examples).)

## What it checks

| | Rule | What fails |
| --- | --- | --- |
| **Sources** | [`sources/min-count`](docs/rules.md#sourcesmin-count) | Fewer than N usable sources (https, not a forum) |
| | [`sources/https-only`](docs/rules.md#sourceshttps-only) | A "source" that is plain http, or has no link at all |
| | [`sources/no-forums`](docs/rules.md#sourcesno-forums) | Reddit, Quora, social networks, forums and slide decks cited as sources |
| | [`sources/primary-required`](docs/rules.md#sourcesprimary-required) | A news or fee post that never cites the organisation it is about |
| **Depth** | [`depth/min-words`](docs/rules.md#depthmin-words) | A body shorter than its format's minimum |
| | [`depth/own-work`](docs/rules.md#depthown-work) | A short post with no table and no worked figure of its own |
| **Wording** | [`phrases/stock`](docs/rules.md#phrasesstock) | 47 stock phrases: "delve into", "in today's fast-paced world", "game-changer" |
| | [`voice/first-hand-claim`](docs/rules.md#voicefirst-hand-claim) | "We tested", "in my experience", with nothing on the page to show it |
| | [`voice/first-person-opinion`](docs/rules.md#voicefirst-person-opinion) | "In my view" in place of a reason (warning) |
| | [`voice/review-claim`](docs/rules.md#voicereview-claim) | "Medically reviewed", "reviewed by our experts", with nobody named |
| **Freshness** | [`freshness/stale-prices`](docs/rules.md#freshnessstale-prices) | Prices or fees not re-checked in 90 days (warning at 60) |
| **Duplicates** | [`duplicates/near-duplicate`](docs/rules.md#duplicatesnear-duplicate) | Two pages sharing 45% or more of their 5-word shingles |
| **Coupon codes** | [`codes/unlisted`](docs/rules.md#codesunlisted) | A promo code in the text that is not on your list of real ones |
| **Structure** | [`structure/template-slug`](docs/rules.md#structuretemplate-slug) | Mass-produced slugs: `...-guide-289`, `...-2027-updated-guide` |
| | [`structure/byline-in-body`](docs/rules.md#structurebyline-in-body) | A byline or "Published" date typed into the body (warning) |
| **Front matter** | [`frontmatter/valid`](docs/rules.md#frontmattervalid) | Front matter that cannot be read |
| | [`frontmatter/required`](docs/rules.md#frontmatterrequired) | No title, description or date |
| | [`frontmatter/format`](docs/rules.md#frontmatterformat) | A `format:` that is not defined |
| | [`frontmatter/dates`](docs/rules.md#frontmatterdates) | Impossible, future or out-of-order dates |
| | [`frontmatter/description-length`](docs/rules.md#frontmatterdescription-length) | A description too short or too long for a search snippet (warning) |

**[docs/rules.md](docs/rules.md) explains every rule, with a failing example, the output, the reasoning and the options.**

## Install

```sh
npm install --save-dev @victor-studios/honest-lint
```

Needs Node 20.12 or newer. The command is `honest-lint`:

```sh
npx honest-lint content/            # a folder
npx honest-lint content/blog/a.md   # one file
npx honest-lint                     # every markdown file under the current folder
```

Without installing first: `npx @victor-studios/honest-lint content/`.

## Quick start

**1. Give each article front matter with its sources.**

```md
---
title: "What the listing fee is and when it is charged"
description: "The listing fee, when it is charged, and a worked example on a $40 sale."
date: 2026-06-01
format: explainer
sources:
  - Example Market, fees and payments policy: https://example.com/legal/fees
  - Example Office, consumer guidance: https://example.gov/guidance/online-selling
  - https://example.org/research/marketplace-fees-2026
---

The listing fee is charged when the listing is published, not when the item sells...

| Fee | Rate | On a $40 sale |
| --- | --- | --- |
| Listing | flat | $0.20 |
| Transaction | 6.5% | $2.60 |
```

Sources can also be links under a `## Sources` or `## References` heading. Both places count.

**2. Run it.**

```sh
npx honest-lint content/
```

**3. Tune it.** `npx honest-lint --init` writes a starter `honest-lint.config.mjs`:

```js
/** @type {import("@victor-studios/honest-lint").Config} */
export default {
  defaultFormat: "guide",

  // What each kind of page must reach.
  formats: {
    guide: { minWords: 900, minSources: 3 },
    news: { minWords: 600, minSources: 3, requirePrimarySource: true, requireOwnWork: true },
    note: { minWords: 250, minSources: 2 }, // your own format
  },

  sources: {
    // The organisations you write about, and government bodies.
    primaryDomains: ["*.gov", "gov.uk", "example.com"],
    // A forum you do accept as a source.
    allow: ["forums.example.gov"],
  },

  // The coupon codes your articles may name.
  codes: { allowed: ["EXAMPLE10"] },

  // error, warn or off, per rule.
  rules: {
    "voice/first-person-opinion": "off",
  },
};
```

Every option is in [docs/configuration.md](docs/configuration.md).

**4. Add it to CI.**

```yaml
# .github/workflows/honest-lint.yml
name: Content checks
on:
  pull_request:
    paths: ["content/**", "honest-lint.config.*"]

jobs:
  honest-lint:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: victor-studios/honest-lint@v0
        with:
          paths: content
```

Each finding becomes an annotation on the file and line in the pull request, and the job summary gets a table.

| Action input | Default | |
| --- | --- | --- |
| `paths` | `.` | Files and folders, one per line |
| `config` | auto | Path to a config file |
| `max-warnings` | no limit | Fail when there are more warnings than this |
| `now` | today | Fix the clock for the freshness rule (`YYYY-MM-DD`) |

Outputs: `errors`, `warnings`, `files`. In any other CI, `npx honest-lint content/ --format github` or `--format json` does the same job.

## Try it on the examples

```sh
git clone https://github.com/victor-studios/honest-lint.git
cd honest-lint && npm ci && npm run build
node lib/cli.js --config examples/honest-lint.config.mjs examples/content
```

One example passes, one fails nearly every rule, and the config loads a [plugin](examples/plugins/health-sources.mjs).

On a large folder, `--format summary` prints one line per rule instead of one per finding, so you can see which thresholds to look at first:

```text
$ node lib/cli.js --config examples/honest-lint.config.mjs --format summary examples/content
phrases/stock                   error  4 findings in 1 file
sources/https-only              error  2 findings in 1 file
codes/unlisted                  error  1 finding in 1 file
...

✖ 19 problems (17 errors, 2 warnings) in 1 of 2 files
```

## Exceptions, in the open

Sometimes the rule is wrong for one sentence. Say so where a reviewer will see it:

```md
<!-- honest-lint-disable-next-line voice/first-hand-claim -->
We tested each kettle by boiling one litre from 15 °C; the table below has every run.
```

`<!-- honest-lint-disable rule-id -->` anywhere in a file switches a rule off for that file. Details in [docs/rules.md](docs/rules.md#disabling-a-rule-in-a-file).

## Your own rules

House rules ("health pages cite a health body", "every comparison has a pricing table") go in a plugin: a plain object, no build step.

```js
// lint/house-rules.mjs
export default {
  name: "house",
  rules: [
    {
      id: "house/needs-author",
      description: "Every page names its author in front matter.",
      check(doc, ctx) {
        if (!doc.data.author) ctx.report({ message: 'front matter needs "author"', line: doc.fieldLine("title") });
      },
    },
  ],
};
```

```js
// honest-lint.config.mjs
import house from "./lint/house-rules.mjs";
export default { plugins: [house] };
```

A rule gets the parsed document (front matter, body, reader-visible text, word count, headings, sources with line numbers) and the config. Rules can also compare files. See [docs/plugins.md](docs/plugins.md).

## Library

```ts
import { lint, lintText, loadConfig, runFiles } from "@victor-studios/honest-lint";

// Files on disk, with the project's config file: what the CLI does.
const result = await runFiles({ paths: ["content"] });
console.log(result.errors, result.warnings, result.findings);

// Text you already have, for example in a CMS save hook.
const { findings } = lintText(markdown, { path: "content/new-post.md", config: { formats: { guide: { minWords: 600 } } } });

// Several documents at once, so near-duplicates are compared.
const { config } = await loadConfig();
lint([{ path: "a.md", content: a }, { path: "b.md", content: b }], { config });
```

The building blocks are exported too: `shingles`, `jaccard`, `similarPairs`, `parseFrontmatter`, `analyzeMarkdown`, `countWords`, `findStockPhrases`, `couponMentions`, `matchesDomain`, `STOCK_PHRASES`. Everything is typed.

## How it compares

honest-lint is not a style linter and does not replace one. Run it next to the one you like.

| | honest-lint | [Vale](https://github.com/vale-cli/vale) | [textlint](https://github.com/textlint/textlint) | [write-good](https://github.com/btford/write-good), [alex](https://github.com/get-alex/alex), [proselint](https://github.com/amperser/proselint) |
| --- | --- | --- | --- | --- |
| Main job | Evidence and substance of an article | Enforce a style guide | Pluggable natural-language linting | Catch weak, insensitive or clumsy wording |
| Counts and vets sources | Yes | No | No | No |
| Minimum depth per format | Yes | No | No | No |
| Near-duplicate pages | Yes | No | No | No |
| Stale price facts | Yes | No | No | No |
| Stock-phrase list | 47 built in, extendable | Write your own rules, or install a published style | Via rule packages | Built-in checks of their own |
| Custom rules | JavaScript plugins | YAML rules, no code | JavaScript rules, large ecosystem | Limited |
| Formats beyond markdown | Markdown and MDX only | Markdown, AsciiDoc, reStructuredText, HTML and more | Markdown, text and more via plugins | Mostly plain text and markdown |
| Editor integrations | None yet | Yes | Yes | Some |

What the others do better:

- **Vale** is the stronger tool for style. It understands more markup formats, has ready-made styles for well-known style guides, editor plugins, and rules a non-programmer can write in YAML. If your problem is "enforce our style guide", use Vale.
- **textlint** has a large rule ecosystem, auto-fix for many rules, and good support for languages other than English. honest-lint's wording rules are English-only and fix nothing for you.
- **write-good, alex and proselint** catch sentence-level problems (weasel words, passive voice, insensitive terms) that honest-lint ignores entirely.

What honest-lint adds is the layer above the sentence: is there evidence, is there enough of it, is it current, is this page distinct from its neighbours.

"AI detector" services are a different thing again. honest-lint does not guess who or what wrote a text. It fails specific, checkable problems, whoever typed them.

Competitor notes were written in December 2026. Each project's description and licence were checked against its repository; the remarks on what each does well are our own reading, so corrections are welcome.

## Limits

- **It does not open your sources.** A link to a page that does not say what you claim passes. The linter checks that evidence is listed and plausible; a human checks that it is true.
- **Thresholds are judgement.** 900 words and three sources are one publisher's bar, not a search-engine rule. Change them.
- **Wording rules are English-only** and pattern-based. They miss paraphrases and can flag an innocent sentence; that is what the disable comment is for.
- **Front matter is a practical subset** of YAML (`---`) and of TOML (`+++`). TOML tables (`[params]`), inline tables and dotted keys are reported as unsupported; see [`frontmatter/valid`](docs/rules.md#frontmattervalid).
- **`freshness/stale-prices` fails a build that used to pass**, on purpose. Read [its notes](docs/rules.md#freshnessstale-prices) before putting it in a pull-request check.
- **Near-duplicate detection only sees the files in one run.** Lint the whole content folder.

## Related

[indexnow-action](https://github.com/victor-studios/indexnow-action) (submit the sitemap to IndexNow after each deploy); [next-indexing-kit](https://github.com/victor-studios/next-indexing-kit) (one indexing switch for Next.js sites).

## Contributing

Bug reports, false positives and new rules are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md). A false positive with the exact sentence that triggered it is the most useful report there is.

## Licence

[MIT](LICENSE) © Victor Studios

---

Built by [Victor Studios](https://github.com/victor-studios). Documentation: [victor-studios.github.io/open-source](https://victor-studios.github.io/open-source/packages/honest-lint). honest-lint is extracted from the content gate that every article on our own sites has to pass before it is published.
