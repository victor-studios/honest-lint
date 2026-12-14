import { withoutHtmlTags } from "../text.js";
import type { Doc, Rule } from "../types.js";

const AMOUNT = /[$£€¥₹]\s?\d[\d,]*(?:\.\d+)?|\d+(?:\.\d+)?\s?%/g;
const COMBINE = /[×=+]|\b(?:plus|minus|of|totals?|comes? to|leaves|equals|times)\b/i;

/**
 * A worked figure: one sentence of the rendered text that combines two or more amounts
 * ("6.5% transaction fee of $2.60", "$40 × 6.5% = $2.60").
 */
export function hasWorkedFigure(text: string): boolean {
  return withoutHtmlTags(text)
    .split(/(?<=[.!?])\s+/)
    .some((sentence) => (sentence.match(AMOUNT)?.length ?? 0) >= 2 && COMBINE.test(sentence));
}

/** Something of the page's own: a table that renders, or a worked figure. */
export function hasOwnWork(doc: Pick<Doc, "hasTable" | "text">): boolean {
  return doc.hasTable || hasWorkedFigure(doc.text);
}

export const minWords: Rule = {
  id: "depth/min-words",
  description: "Minimum words in the body, set per format. Code blocks, URLs, HTML tags and the Sources section do not count.",
  check(doc, ctx) {
    const min = ctx.formatOf(doc).minWords;
    if (doc.words < min)
      ctx.report({ message: `body has ${doc.words} words; the ${doc.format} format needs at least ${min}`, line: doc.bodyLine });
  },
};

export const ownWork: Rule = {
  id: "depth/own-work",
  description: "Short formats must add something of their own: a table that renders, or a worked figure.",
  check(doc, ctx) {
    if (!ctx.formatOf(doc).requireOwnWork || hasOwnWork(doc)) return;
    ctx.report({
      message: `a ${doc.format} page needs a table or a worked figure of its own (two amounts combined in one sentence)`,
      line: doc.bodyLine,
    });
  },
};
