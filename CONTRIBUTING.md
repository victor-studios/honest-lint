# Contributing

Thanks for helping. Bug reports, false positives and new rules are all welcome.

## Setup

```sh
git clone https://github.com/victor-studios/honest-lint.git
cd honest-lint
npm ci
npm test
```

Node 20.12 or newer.

| Command | What it does |
| --- | --- |
| `npm test` | Runs the test suite (vitest) |
| `npm run lint` | Biome: lint and formatting |
| `npm run format` | Fixes what Biome can fix |
| `npm run typecheck` | `tsc --noEmit`, strict |
| `npm run build` | Builds `lib/` (the npm package) and `dist/action.mjs` (the Action bundle) |

CI runs all five on Node 20 and 24, and fails if `dist/action.mjs` is out of date. **If you change anything under `src/`, run `npm run build` and commit `dist/action.mjs`.**

## Reporting a false positive

The most useful report has the exact sentence or front matter that triggered the rule, the rule id, and what you expected. Paste it into a bug report. Replace anything private with a placeholder, but keep the shape of the sentence.

## Adding or changing a rule

1. Rules live in `src/rules/`, one file per group. A rule is an object with `id`, `description` and `check` or `checkAll`. Add it to `builtinRules` in `src/rules/index.ts`.
2. Add tests in `tests/rules.test.ts`: text that should fail, text that should pass, and the near misses you thought about. Assert the line number.
3. Add a section to `docs/rules.md` and a row to the table in `README.md`. A test fails if either is missing.
4. Add a line to `CHANGELOG.md`.

Before proposing a built-in rule, ask whether it applies to most sites that publish articles. A rule that encodes one site's policy belongs in a plugin; `docs/plugins.md` shows how.

A good built-in rule:

- checks something a reader would care about, not a style preference;
- can be explained in one sentence, with a failing example;
- has a low false-positive rate, and a clear way out (config or a disable comment) when it is wrong;
- needs no network access and no dependencies.

## Ground rules

- No runtime dependencies. Dev dependencies are fine when they earn their place.
- No network calls, in the linter or in tests.
- Examples and tests use placeholders: `example.com`, `Alex Example`, `EXAMPLE10`. Never real coupon codes, prices, people or customer data.
- TypeScript strict. No `any` unless a comment says why.
- Keep messages specific: say what is wrong, where, and what to do about it.

## Commits and pull requests

Small pull requests with one purpose are easiest to review. Describe what changed and why, and mention anything you were unsure about.

By contributing you agree that your contribution is licensed under the [MIT licence](LICENSE). Please follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Response times

This project is maintained by a small team. We aim to reply to every issue and pull request within 7 days, often sooner; a full review of a larger change can take longer. Small, focused pull requests with a test are the quickest to review and merge. For a security problem, follow [SECURITY.md](SECURITY.md) instead of opening an issue.
