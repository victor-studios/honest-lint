# Changelog

All notable changes to this project are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Fixed

- Front matter: valid YAML was reported as an error when a list or a text ran over more than one line, as Prettier writes them, or when a key was quoted, a block text marker had a comment, or maps and lists were nested more deeply. Inline maps (`{a: 1}`) are read too.
- Front matter: an inline list with a quoted `#`, such as `["C #1", "b"]`, was read as text.
- Code in a fence inside a list item was checked as if it were prose, and its words were counted.
- Headings underlined with `===` or `---` were not seen, so an underlined Sources section did not count.

## [0.1.0] - 2026-12-18

First release.

### Added

- CLI `honest-lint` with `pretty`, `json` and `github` output, `--rule`, `--max-warnings`, `--quiet`, `--now`, `--list-rules` and `--init`. Exit codes 0, 1 and 2.
- 19 built-in rules in eight groups: sources, depth, wording (stock phrases and voice), freshness, near-duplicates, coupon codes, structure and front matter.
- Config file (`honest-lint.config.mjs`, `.js` or `.json`): per-format thresholds, custom formats, source allow, deny and primary lists, extra phrases, duplicate and freshness thresholds, allowed coupon codes, per-rule levels.
- Plugin interface for site-specific rules, per file (`check`) or across files (`checkAll`).
- Disable comments for one line or a whole file, in markdown and MDX.
- Library API: `lint`, `lintText`, `runFiles`, `loadConfig` and the text helpers.
- GitHub Action wrapper with annotations, a job summary and `errors`, `warnings`, `files` outputs.

### Also in 0.1.0 (made before it was published)

#### Added

- TOML front matter between `+++` lines (Hugo, Zola): strings, numbers, booleans, dates and arrays, with line numbers. Tables, inline tables and dotted keys are reported by `frontmatter/valid` as unsupported.
- `frontmatter/description-length` (warn): a description shorter than 50 or longer than 160 characters. Both bounds are set with `description: { minLength, maxLength }`, and the field name with `fields.description`.
- `--format summary`: one line per rule with its level, the number of findings and the number of files, most findings first.

#### Fixed

- A quoted front matter value followed by a comment (`title: "Hello" # draft`) now loses its quotes and the comment.
- A one-word source written as `- Reuters: https://example.com/a` is read as a name and a link, not reported as a source with no URL.
- Naming a folder outside the working folder (`../site/content`) or a dot folder (`.content`) now lints it. The built-in skips for dot folders, `node_modules` and `README.md` apply inside the folder you name, not to the path leading to it.
- The Action's `max-warnings` input rejects values that are not whole numbers.
