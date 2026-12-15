# Rules

honest-lint ships 19 rules. Each one has an id (`group/name`), a default level (`error` or `warn`) and, where it makes sense, options in the config file.

Change a rule's level in `honest-lint.config.mjs`:

```js
export default {
  rules: {
    "voice/first-person-opinion": "off",
    "phrases/stock": "warn",
  },
};
```

or for one run: `honest-lint content --rule phrases/stock=warn`.

Switch a rule off in one file with a comment (see [Disabling a rule in a file](#disabling-a-rule-in-a-file)).

| Rule | Default | Checks |
| --- | --- | --- |
| [`sources/min-count`](#sourcesmin-count) | error | Enough usable sources |
| [`sources/https-only`](#sourceshttps-only) | error | Every listed source is an https link |
| [`sources/no-forums`](#sourcesno-forums) | error | No forums or social sites as sources |
| [`sources/primary-required`](#sourcesprimary-required) | error | A primary source on formats that report someone's fee or rule |
| [`depth/min-words`](#depthmin-words) | error | Minimum body length per format |
| [`depth/own-work`](#depthown-work) | error | A table or worked figure on short formats |
| [`phrases/stock`](#phrasesstock) | error | 47 stock phrases |
| [`voice/first-hand-claim`](#voicefirst-hand-claim) | error | "We tested", "in my experience" |
| [`voice/first-person-opinion`](#voicefirst-person-opinion) | warn | "In my view", "my opinion" |
| [`voice/review-claim`](#voicereview-claim) | error | "Medically reviewed", "reviewed by our experts" |
| [`freshness/stale-prices`](#freshnessstale-prices) | error | Prices that have not been re-checked |
| [`duplicates/near-duplicate`](#duplicatesnear-duplicate) | error | Pages that share most of their text |
| [`codes/unlisted`](#codesunlisted) | error | Coupon codes that are not on your list |
| [`structure/template-slug`](#structuretemplate-slug) | error | Mass-produced slug variants |
| [`structure/byline-in-body`](#structurebyline-in-body) | warn | A byline or date typed into the body |
| [`frontmatter/valid`](#frontmattervalid) | error | Front matter that cannot be read |
| [`frontmatter/required`](#frontmatterrequired) | error | Missing title, description or date |
| [`frontmatter/format`](#frontmatterformat) | error | A format that is not defined |
| [`frontmatter/dates`](#frontmatterdates) | error | Impossible, future or out-of-order dates |
| [`frontmatter/description-length`](#frontmatterdescription-length) | warn | A description too short or too long for a search snippet |

## How a file is read

Three things are worth knowing before the rules themselves.

**Sources** come from two places, and both count: the `sources:` field in front matter, and every link under a `## Sources` or `## References` heading in the body.

```md
---
title: "What the listing fee is"
sources:
  - Example Office, fee schedule: https://example.gov/fees
  - https://example.org/report-2026
  - name: Example Bureau
    url: https://example.net/data
---

Body text.

## Sources

- [Example Agency notice](https://example.com/notice)
```

**The body a reader sees** is what gets counted and compared. Code blocks, URLs, raw HTML tags and the whole Sources section are left out.

**The writer's own prose** is what the wording rules read. On top of the above, text inside double quotation marks and inline code is left out, so quoting someone who said "game-changer" is fine.

---

## Sources

### `sources/min-count`

Each page needs a minimum number of usable sources. A source is usable when it is an `https://` URL and its host is not a forum or social site. The same URL listed twice counts once.

The minimum is set per format (`minSources`, default 3).

Fails:

```md
---
title: "What the listing fee is"
sources:
  - https://example.org/report
---
```

```text
  3  error  needs 3 usable sources (has 1): list them in "sources:" or under a Sources heading  sources/min-count
```

Passes: three or more https sources, in front matter, under a Sources heading, or split between the two.

Options: `formats.<name>.minSources`, `fields.sources`, `sources.sectionHeadings`.

### `sources/https-only`

A listed source that is not an https link: plain `http://`, another scheme, or a line with no URL at all. A source a reader cannot open is not evidence, and an `http://` link is often a sign the URL was copied from an old page or made up.

Fails:

```yaml
sources:
  - http://example.org/old-report
  - Example Bank annual report
```

```text
  4  error  source is not an https URL: http://example.org/old-report  sources/https-only
  5  error  source has no URL: Example Bank annual report  sources/https-only
```

### `sources/no-forums`

Forums, Q&A sites, social networks and slide decks listed as sources. Anyone can post there, so they show that somebody said a thing, not that it is true. Cite where the fact comes from.

Refused by default: `reddit.com`, `quora.com`, `facebook.com`, `instagram.com`, `threads.net`, `tiktok.com`, `pinterest.com`, `x.com`, `twitter.com`, `slideshare.net`, and any host that looks like a forum (`forum.example.com`, `forums.example.com`, `community-forum.example.org`).

Fails:

```yaml
sources:
  - https://www.reddit.com/r/example/comments/1
```

```text
  3  error  reddit.com is a forum or social site, not a source: cite where the fact comes from  sources/no-forums
```

Options:

```js
sources: {
  deny: ["reddit.com", "quora.com"], // replaces the built-in list
  allow: ["forums.example.gov"],     // counts even though it looks like a forum
  denyForumHosts: true,
}
```

Linking to a forum in the body of an article is fine. This rule only looks at what you list as a source.

### `sources/primary-required`

Some formats report someone else's fee, rule or announcement. Those need at least one primary source: the organisation's own site, or a government body. A news post about a marketplace's new fee that cites three blogs and not the marketplace is repeating hearsay.

Applies to formats with `requirePrimarySource: true` (`news` and `explainer` by default).

Fails (`format: news`, three sources, none on the primary list):

```text
  6  error  a news page needs a primary source: the organisation's own site or a government body (sources.primaryDomains)  sources/primary-required
```

The default primary list is only `*.gov`, `gov.uk` and `europa.eu`. Add the organisations you write about:

```js
sources: {
  primaryDomains: ["*.gov", "gov.uk", "example.com", "shop.*"],
}
```

Pattern forms: `example.com` matches the host and its subdomains (`help.example.com`); `*.gov` matches any host under `.gov`; `shop.*` matches `shop.com`, `shop.co.uk`, `shop.de`. Look-alikes such as `example.com.evil.test` do not match.

---

## Depth

### `depth/min-words`

A minimum number of words in the body, set per format. Defaults: `guide` and `comparison` 900, `news` and `explainer` 600.

Code blocks, URLs, raw HTML tag names and the Sources section do not count. `don't` and `well-known` are one word each.

```text
  11  error  body has 63 words; the news format needs at least 600  depth/min-words
```

These numbers are a publisher's judgement, not a search-engine rule. Word count does not make a page good; a floor only stops pages that cannot possibly cover their subject. Set your own:

```js
formats: {
  guide: { minWords: 1200 },
  note: { minWords: 250, minSources: 2 },
}
```

### `depth/own-work`

A short page still needs something of its own. Formats with `requireOwnWork: true` (`news` and `explainer` by default) must contain either:

- a markdown table that renders as a table (a raw HTML `<table>` shown as text does not count), or
- a worked figure: one sentence that combines two or more amounts.

Counts as a worked figure:

```md
The 6.5% transaction fee on a $40 sale comes to $2.60.
```

Does not:

```md
The fee is 6.5%. The price is $40.
```

```text
  11  error  a news page needs a table or a worked figure of its own (two amounts combined in one sentence)  depth/own-work
```

---

## Wording

### `phrases/stock`

Forty-seven stock phrases that add no information. They are the filler a language model reaches for, and the filler tired writers reached for long before that. This rule does not try to detect who or what wrote the text. It fails the phrase, whoever typed it.

Fails:

```md
In today's fast-paced world, budgeting apps are a game-changer.
```

```text
  14  error  stock phrase "in today's fast-paced world": say the specific thing instead  phrases/stock
  14  error  stock phrase "game-changer": say the specific thing instead  phrases/stock
```

Passes:

```md
One reviewer called the app a "game-changer". Its own pricing page lists three plans.
```

Matching is by whole words, in any case, with straight or curly apostrophes, and across a line break in a wrapped paragraph. Text in double quotation marks, inline code, code blocks, URLs and the Sources section is not checked. The `title` and `description` in front matter are.

The full list:

<!-- phrases:start -->
- in today's fast-paced world
- in today's digital age
- in the ever-evolving landscape
- ever-changing landscape
- navigating the complexities
- navigate the world of
- delve into
- let's dive in
- dive deep into
- unlock the power of
- harness the power
- elevate your
- game-changer
- game changer
- a testament to
- realm of
- embark on a journey
- look no further
- whether you're a beginner or a seasoned pro
- it's important to note that
- it's worth noting
- it is worth noting
- it is essential to
- plays a crucial role
- plays a pivotal role
- a myriad of
- a plethora of
- in conclusion
- to sum up
- when it comes to
- comprehensive guide
- ultimate guide
- everything you need to know
- we've got you covered
- stay tuned
- without further ado
- buckle up
- hidden gem
- the answer may surprise you
- cutting-edge
- state-of-the-art
- best-in-class
- you won't believe
- feel free to
- i hope this helps
- in this article, we will
- this guide will walk you through
<!-- phrases:end -->

Options:

```js
phrases: {
  ban: ["win-win", "at the end of the day"], // add your own
  allow: ["in conclusion"],                  // permit a built-in phrase
}
```

### `voice/first-hand-claim`

Claims of personal experience or testing: "in my experience", "in our experience", "we tested", "we tried", "I tested", "I tried", "our team found", "our testing", "our tests".

A reader cannot check these, and generated text invents them freely. A page that says "we tested twelve apps" and shows no test is making something up.

```text
  14  error  first-hand claim "we tested": show the test or the experience on the page, or remove the claim  voice/first-hand-claim
```

If the experience is real and the page shows it (photos, measurements, the method), keep the sentence and disable the rule for that line or file:

```md
<!-- honest-lint-disable-next-line voice/first-hand-claim -->
We tested each kettle by boiling one litre from 15 °C and timing it; the table below has every run.
```

A site whose whole method is hands-on testing should turn the rule off in the config.

### `voice/first-person-opinion`

A point presented as the writer's opinion: "in my view", "my view", "in my opinion", "my opinion", "in our view", "our view", "in our opinion". Level: `warn`.

"In my view the fee is too high" tells the reader nothing they can use. State the point and the reason: "The fee is higher than the three alternatives in the table."

```text
  14  warn   first-person opinion "in my opinion": state the point and the reason for it  voice/first-person-opinion
```

This is a house-style rule. Opinion columns and personal blogs should turn it off.

### `voice/review-claim`

Claims that somebody qualified reviewed the page, with nobody named: "medically reviewed", "expert-reviewed", "financially reviewed", "reviewed by our experts", "fact-checked by our team of editors", "reviewed by a licensed veterinarian".

If a named, qualified person did review the page, that belongs in the page's metadata (author or reviewer fields your template prints), where a reader can see who it was. A bare claim in the body is a trust signal with nothing behind it.

```text
  14  error  review claim "reviewed by our experts": name the reviewer and their qualification in the page's metadata, or remove the claim  voice/review-claim
```

Not flagged: "a peer-reviewed study", "the fee was reviewed by the regulator".

---

## Freshness

### `freshness/stale-prices`

A page that states prices or fees must have been checked recently. Prices change, and a page that still quotes last year's fee misleads everyone who trusts it.

A page "states prices" when its text has a currency amount (`$9.99`, `€12`, `12 euros`), or a percentage together with a word such as fee, price, cost, rate or commission.

The date used is the first of `checked`, `updated`, `date` that the front matter has. Use `checked` for the day you last compared the numbers with their sources:

```yaml
date: 2026-01-10
updated: 2026-03-02
checked: 2026-06-01
```

- older than 60 days: warning
- older than 90 days: error
- no date at all: error

```text
  4  error  prices last checked 2026-01-10 (339 days ago): re-read the sources and set "checked:" to the day you did (limit 90 days)  freshness/stale-prices
```

**This rule makes a passing build fail later, by design.** A page that is fine today will warn in two months. If that does not suit a pull-request check, run it as a scheduled job instead, or set the rule to `warn`. For repeatable runs (tests, bisecting), fix the clock with `--now 2026-06-15`.

Do not bump `checked` without re-reading the sources. The rule cannot catch that; your reviewers can.

Options: `freshness.warnAfterDays`, `freshness.errorAfterDays`, `fields.checked`, `fields.updated`, `fields.date`.

---

## Duplicates

### `duplicates/near-duplicate`

Two pages whose text overlaps too much. Templated pages (one per city, one per product model) often differ by a name and a number. Readers gain nothing from the second copy.

How it works: each body is cut into overlapping runs of five words (shingles). The similarity of two pages is the number of shingles they share divided by the number in either (the Jaccard index). At 0.45 or above, both files are reported, each naming the file it is most like.

```text
content/boots-for-hiking.md
  10  error  82% the same as content/boots-for-walking.md (limit 45%): merge the two pages or make this one different  duplicates/near-duplicate
```

Worked example: "one two three four five six" and "one two three four five seven" each have two shingles and share one. One shared out of three in total is 0.33, so they pass.

Only the files in the same run are compared, so lint the whole content folder, not just the files that changed. The Sources section, code blocks and front matter are not compared. Files under 50 words are skipped.

Options:

```js
duplicates: { threshold: 0.45, shingleSize: 5, minWords: 50 }
```

This catches copied text. Two pages that make the same point in different words will pass; that is a job for an editor.

---

## Coupon codes

### `codes/unlisted`

Coupon or promo codes named in the text that are not on your list of real codes. Generated copy makes up plausible codes ("SAVE20") that do nothing at checkout, which wastes the reader's time and your credibility.

A token is read as a code when it follows "coupon", "promo", "voucher", "discount" or "code", and has a letter plus either a digit or four or more capitals: `SAVE10`, `WELCOME`, `EXAMPLE-20`.

Fails:

```md
Use promo code NOTREAL50 at checkout for half off.
```

```text
  16  error  coupon code "NOTREAL50" is not on the allowed list: add it to codes.allowed if it is real, or remove it  codes/unlisted
```

Tell the linter which codes are real:

```js
codes: {
  allowed: ["EXAMPLE10"],
  allowedFile: "content/live-codes.txt", // one code per line, # comments allowed
}
```

`allowedFile` suits a list exported from your database before the lint step.

Not read as coupons: "error code 404", "status code E1234", "ZIP code 90210", "QR code", "country code US", and anything inside a URL. Each unlisted code is reported once per file, at its first mention.

If you never publish coupon codes, the rule stays silent. If you do and have no list, turn it off.

---

## Structure

### `structure/template-slug`

Slugs made by bolting a stock modifier onto another page's keyword. They are the fingerprint of pages generated in bulk from one template.

Default patterns:

| Pattern | Example |
| --- | --- |
| `-guide-<number>` (not a year) | `invoice-guide-289` |
| `-<year>-updated-guide` | `selling-online-2027-updated-guide` |
| `-complete-checklist` | `marketplace-fees-complete-checklist` |
| `-common-mistakes-to-avoid` | `tax-returns-common-mistakes-to-avoid` |
| `-costs-and-options-explained` | `solar-panels-costs-and-options-explained` |
| `-at-home-tips-that-work` | `stain-removal-at-home-tips-that-work` |

`tax-guide-2026` is fine: a year is a real distinction.

The slug is the `slug` field in front matter, or the file name without its extension.

```text
  1  error  slug "best-budgeting-apps-guide-289" is a template variant of another page: scaled copies of one topic are low-value content  structure/template-slug
```

Options: `slugs.templatePatterns` (regular expressions as strings; replaces the default list).

### `structure/byline-in-body`

A byline or date line typed into the body as its own paragraph: `By Alex Example · Published 10 January 2026`, `*Last updated: 2026-12-12*`. Level: `warn`.

Templates print the author and dates from front matter. A second copy in the body goes stale the first time the page is edited, and then the page shows two different dates.

```text
  12  warn   byline or date line in the body: move the author and dates to front matter  structure/byline-in-body
```

Not flagged: a sentence that happens to start with "By" ("By 2027, the fee will rise."), or a byline inside a code block.

---

## Front matter

### `frontmatter/valid`

The front matter could not be read. The message says what is wrong and on which line. The body is still checked.

```text
  3  error  cannot read front matter: duplicate field title  frontmatter/valid
```

honest-lint reads the YAML that front matter normally uses: `key: value`, quoted strings, inline lists (`[a, b]`), block lists, lists of maps, one level of nested map, and `|` / `>` block text. It does not support anchors, tags or flow maps (`{a: 1}`).

TOML front matter between `+++` lines, as Hugo and Zola write it, is read too: top-level `key = value` with basic and literal strings (multi-line ones included), integers, floats, booleans, dates and times, and arrays, which may span lines. Dates are kept as written, so `date = 2026-06-01` works with the date rules. Tables (`[params]`, `[[links]]`), inline tables (`{ name = "A" }`) and dotted keys (`params.x = 1`) are not supported yet and are reported here with their line:

```text
  5  error  cannot read front matter: TOML tables are not supported in front matter yet: [params]. Move the fields to the top level.  frontmatter/valid
```

```toml
+++
title = "What the listing fee is"
description = "The listing fee, when it is charged, and a worked example on a $40 sale."
date = 2026-06-01
sources = [
  "https://example.gov/fees",
  "https://example.org/report-2026",
]
+++
```

### `frontmatter/required`

Fields that must be present and not empty. Default: `title`, `description`, `date`.

```text
  1  error  front matter needs "description"  frontmatter/required
```

Options: `requiredFields: ["title", "description", "date", "author"]`.

### `frontmatter/format`

The `format` field names a format that is not defined. A typo here would otherwise silently apply the default format's thresholds.

```text
  5  error  unknown format "listicle": use one of guide, comparison, news, explainer, or define it under "formats"  frontmatter/format
```

### `frontmatter/dates`

`date`, `updated` and `checked` must be real days written `YYYY-MM-DD` (a time may follow), must not be in the future, and `updated` cannot be before `date`.

```text
  4  error  "date" must be a real date written YYYY-MM-DD (got "2026-02-30")  frontmatter/dates
  5  error  "updated" (2026-05-01) is before "date" (2026-06-01)  frontmatter/dates
```

A post dated in the future is flagged because publishing it today would show a date that has not happened. If you schedule posts by date, exclude the scheduled folder or turn this rule off for those files.

### `frontmatter/description-length`

A warning when the `description` is shorter than 50 or longer than 160 characters. Spaces are collapsed before counting, and a missing description is left to `frontmatter/required`.

```text
  3  warn   "description" is 32 characters: too short to say what the page covers (at least 50)  frontmatter/description-length
```

The description is what search results and link previews usually show under the title. A three-word description says nothing a reader can act on; four sentences are a second introduction, and the end gets cut off.

The bounds are a judgement, not a search-engine rule. Google publishes no character limit: its [snippet documentation](https://developers.google.com/search/docs/appearance/snippet) says there is no limit on a meta description's length and that the snippet is truncated as needed to fit the device width. We picked 50 because a shorter description is rarely more than a phrase, and 160 because it leaves room for one or two sentences and no more. Change them with `description: { minLength, maxLength }` (see [configuration](configuration.md#description)), set the field name with `fields.description`, or turn the rule off.

---

## Disabling a rule in a file

For the next line:

```md
<!-- honest-lint-disable-next-line voice/first-hand-claim -->
We tested each kettle and timed every boil.
```

For the whole file (put it anywhere in the file):

```md
<!-- honest-lint-disable depth/min-words, sources/min-count -->
```

With no rule ids, every rule is disabled. In MDX, use `{/* honest-lint-disable-next-line phrases/stock */}`.

A disable comment is a visible, reviewable exception. That is the point: the reviewer sees the claim and the decision to keep it in the same diff.
