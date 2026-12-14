# Changelog

All notable changes to this project are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-12-15

First release.

### Added

- CLI `honest-lint` with `pretty`, `json` and `github` output, `--rule`, `--max-warnings`, `--quiet`, `--now`, `--list-rules` and `--init`. Exit codes 0, 1 and 2.
- 19 built-in rules in eight groups: sources, depth, wording (stock phrases and voice), freshness, near-duplicates, coupon codes, structure and front matter.
- Config file (`honest-lint.config.mjs`, `.js` or `.json`): per-format thresholds, custom formats, source allow, deny and primary lists, extra phrases, duplicate and freshness thresholds, allowed coupon codes, per-rule levels.
- Plugin interface for site-specific rules, per file (`check`) or across files (`checkAll`).
- Disable comments for one line or a whole file, in markdown and MDX.
- Library API: `lint`, `lintText`, `runFiles`, `loadConfig` and the text helpers.
- GitHub Action wrapper with annotations, a job summary and `errors`, `warnings`, `files` outputs.
