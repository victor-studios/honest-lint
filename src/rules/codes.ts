import type { Rule } from "../types.js";

/** Upper-case, no spaces; null when the text cannot be a coupon code. */
export function normalizeCode(input: string): string | null {
  const code = input
    .trim()
    .replace(/\s+/g, "")
    .replace(/[._-]+$/, "")
    .toUpperCase();
  return /^[A-Z0-9][A-Z0-9_.-]{1,49}$/.test(code) ? code : null;
}

const TOKEN = String.raw`["'\x60*_]{0,3}([A-Za-z0-9][A-Za-z0-9._-]{1,49})`;
/** "coupon SAVE10", "promo code: SAVE10", "voucher `SAVE10`", "discount code SAVE10". */
const NAMED = new RegExp(String.raw`\b(?:coupon|promo|promotional|voucher|discount)(?:\s+codes?)?\s*[:#]?\s*${TOKEN}`, "gi");
/** A bare "code SAVE10", with the word before it captured so "error code 404" can be left alone. */
const BARE = new RegExp(String.raw`(?:\b([A-Za-z]+)\s+)?\bcodes?\s*[:#]?\s*${TOKEN}`, "gi");
/** Words that make "code" mean something other than a coupon. */
const NOT_A_COUPON =
  /^(?:error|status|exit|zip|postal|post|area|country|dialing|dialling|source|http|response|qr|bar|pin|dress|morse|colou?r|hex|sku|product|tracking|booking|confirmation|verification|security|authentication|auth|access|activation|unlock|licen[sc]e|iso|iata|swift|sort|tax|hs|naics|sic|icd|cpt|building|penal|genetic|machine|byte|object|key)$/i;

export interface CodeMention {
  code: string;
  index: number;
}

/**
 * Coupon-like tokens in prose. A token counts when it has a letter and either a digit or
 * four or more capitals ("SAVE10", "WELCOME"), or when it is on the allowed list.
 * Pass text with URLs removed, so a link cannot be read as a code.
 */
export function couponMentions(text: string, allowed: readonly string[] = []): CodeMention[] {
  const known = new Set(allowed.map((code) => code.toUpperCase()));
  const found = new Map<string, number>();
  const consider = (raw: string, index: number) => {
    const trimmed = raw.replace(/[._-]+$/, "");
    const code = normalizeCode(trimmed);
    if (!code) return;
    const shaped = /[A-Za-z]/.test(trimmed) && (/\d/.test(trimmed) || (trimmed.length >= 4 && trimmed === trimmed.toUpperCase()));
    if ((shaped || known.has(code)) && !found.has(code)) found.set(code, index);
  };
  for (const match of text.matchAll(NAMED)) consider(match[1] ?? "", match.index);
  for (const match of text.matchAll(BARE)) {
    // "error code E42" and "zip code 90210" are not coupons.
    if (NOT_A_COUPON.test(match[1] ?? "")) continue;
    consider(match[2] ?? "", match.index);
  }
  return [...found].map(([code, index]) => ({ code, index })).sort((a, b) => a.index - b.index);
}

/** Codes named in the text that are not on the allowed list. */
export function unlistedCodes(text: string, allowed: readonly string[]): string[] {
  const live = new Set(allowed.map((code) => code.toUpperCase()));
  return couponMentions(text, allowed)
    .map((mention) => mention.code)
    .filter((code) => !live.has(code));
}

export const unlistedCode: Rule = {
  id: "codes/unlisted",
  description: "Coupon or promo codes named in the text that are not on your list of real codes (codes.allowed).",
  check(doc, ctx) {
    const allowed = new Set(ctx.config.codes.allowed.map((code) => code.toUpperCase()));
    for (const mention of couponMentions(doc.copy, ctx.config.codes.allowed)) {
      if (allowed.has(mention.code)) continue;
      ctx.report({
        message: `coupon code "${mention.code}" is not on the allowed list: add it to codes.allowed if it is real, or remove it`,
        line: doc.lineAt(mention.index),
      });
    }
  },
};
