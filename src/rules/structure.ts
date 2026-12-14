import type { Rule } from "../types.js";

/**
 * A byline or date line typed into the body: "By Alex Example · Published 12 December 2026",
 * "**By Alex Example** — 12 December 2026", "*Published: 12 December 2026*", "Last updated 2026-12-12".
 * Templates print the byline and dates from front matter, so a second copy in the body goes stale.
 */
const MARK = String.raw`(?:\*\*|__|\*|_)?`;
const NAME = String.raw`\p{Lu}[\p{L}'’.-]*(?:[ \t]+\p{Lu}[\p{L}'’.-]*){0,3}`;
const DATE = String.raw`(?:\d{1,2}[ \t]+\p{L}+,?[ \t]+\d{4}|\p{L}+[ \t]+\d{1,2},?[ \t]+\d{4}|\d{4}-\d{2}-\d{2})`;
const BYLINE = new RegExp(
  String.raw`^[ \t>*_]*(?:[Bb]y[ \t]+${MARK}${NAME}(?:[ \t]*\([^)\n]*\))?${MARK}[ \t]*(?:[·•|—–]|-[ \t]|$)` +
    String.raw`|(?:[Pp]ublished|[Ll]ast[ \t]+[Uu]pdated|[Uu]pdated|[Pp]osted)(?:[ \t]+on)?[ \t]*:?[ \t]*${MARK}[ \t]*${DATE})`,
  "u",
);

/** True for a short line that is a byline or a published or updated date line. */
export const isBylineLine = (line: string): boolean => line.trim().length <= 200 && BYLINE.test(line.trim());

/** Removes byline and date lines that stand as their own paragraph. A sentence starting with "By" inside a paragraph stays. */
export function stripBylineLines(body: string): string {
  const lines = body.split(/\r?\n/);
  const blank = (index: number) => index < 0 || index >= lines.length || !(lines[index] as string).trim();
  return lines.filter((line, index) => !(isBylineLine(line) && blank(index - 1) && blank(index + 1))).join("\n");
}

export const bylineInBody: Rule = {
  id: "structure/byline-in-body",
  description: 'A byline or "Published" date typed into the body, where it goes stale. Put it in front matter.',
  severity: "warn",
  check(doc, ctx) {
    // `copy` has code blocks blanked, so a byline inside a code sample is not reported.
    const lines = doc.copy.split("\n");
    const blank = (index: number) => index < 0 || index >= lines.length || !(lines[index] as string).trim();
    for (const [index, line] of lines.entries()) {
      if (isBylineLine(line) && blank(index - 1) && blank(index + 1)) {
        ctx.report({ message: "byline or date line in the body: move the author and dates to front matter", line: doc.bodyLine + index });
      }
    }
  },
};

export function isTemplateSlug(slug: string, patterns: readonly string[]): boolean {
  return patterns.some((pattern) => new RegExp(pattern).test(slug));
}

export const templateSlug: Rule = {
  id: "structure/template-slug",
  description: 'Slugs made by bolting a stock modifier onto another page\'s keyword ("...-guide-289", "...-2027-updated-guide").',
  check(doc, ctx) {
    if (isTemplateSlug(doc.slug, ctx.config.slugs.templatePatterns)) {
      ctx.report({
        message: `slug "${doc.slug}" is a template variant of another page: scaled copies of one topic are low-value content`,
        line: doc.fieldLine(ctx.config.fields.slug),
      });
    }
  },
};
