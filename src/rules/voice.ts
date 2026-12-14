import type { Doc, Rule } from "../types.js";

/** Claims of personal experience or testing. A reader cannot check them, and a language model invents them freely. */
export const FIRST_HAND =
  /\b(?:in my experience|in our experience|we tested|we tried|i tested|i tried|our team found|our testing|our tests)\b/gi;

/** The writer's view presented as the reason. State the point and why it holds instead. */
export const FIRST_PERSON_VIEW = /\b(?:in my view|my view|in my opinion|my opinion|in our view|our view|in our opinion)\b/gi;

/** A claim that someone qualified reviewed the page. */
export const REVIEW_CLAIM =
  /\b(?:medically|clinically|financially|legally|professionally|expert)[- ]reviewed\b|\b(?:fact[- ]checked|reviewed|vetted|verified) by (?:a|an|our)(?: (?:team of|panel of|in-house|licensed|certified|qualified|board-certified))* (?:experts?|doctors?|physicians?|veterinarians?|vets?|nurses?|dietitians?|pharmacists?|lawyers?|attorneys?|accountants?|cpas?|advis[eo]rs?|financial|tax|legal|medical|editors?|professionals?|specialists?)\b/gi;

/** Calls `visit` for each match, once per phrase per line. */
function each(pattern: RegExp, doc: Doc, visit: (match: string, line: number) => void): void {
  const seen = new Set<string>();
  for (const match of doc.prose.matchAll(pattern)) {
    const phrase = match[0].toLowerCase().replace(/\s+/g, " ");
    const line = doc.lineAt(match.index);
    if (seen.has(`${line}:${phrase}`)) continue;
    seen.add(`${line}:${phrase}`);
    visit(phrase, line);
  }
}

export const firstHandClaim: Rule = {
  id: "voice/first-hand-claim",
  description: 'First-hand claims a reader cannot check ("we tested", "in my experience"). Keep them only when the page shows the test.',
  check(doc, ctx) {
    each(FIRST_HAND, doc, (phrase, line) => {
      ctx.report({
        message: `first-hand claim "${phrase}": show the test or the experience on the page, or remove the claim`,
        line,
      });
    });
  },
};

export const firstPersonOpinion: Rule = {
  id: "voice/first-person-opinion",
  description: 'A point presented as the writer\'s opinion ("in my view") instead of with its reason.',
  severity: "warn",
  check(doc, ctx) {
    each(FIRST_PERSON_VIEW, doc, (phrase, line) => {
      ctx.report({ message: `first-person opinion "${phrase}": state the point and the reason for it`, line });
    });
  },
};

export const reviewClaim: Rule = {
  id: "voice/review-claim",
  description: 'Claims that an expert reviewed the page ("medically reviewed", "reviewed by our experts") with nobody named.',
  check(doc, ctx) {
    each(REVIEW_CLAIM, doc, (phrase, line) => {
      ctx.report({
        message: `review claim "${phrase}": name the reviewer and their qualification in the page's metadata, or remove the claim`,
        line,
      });
    });
  },
};
