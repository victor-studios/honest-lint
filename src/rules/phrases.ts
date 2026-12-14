import { escapeRegExp } from "../text.js";
import type { Rule } from "../types.js";

/**
 * Stock phrases that say nothing. They are the filler a language model reaches for, and
 * the filler tired writers reached for long before that. Matched without regard to case,
 * and not inside quotation marks, code or the Sources section.
 */
export const STOCK_PHRASES: readonly string[] = [
  "in today's fast-paced world",
  "in today's digital age",
  "in the ever-evolving landscape",
  "ever-changing landscape",
  "navigating the complexities",
  "navigate the world of",
  "delve into",
  "let's dive in",
  "dive deep into",
  "unlock the power of",
  "harness the power",
  "elevate your",
  "game-changer",
  "game changer",
  "a testament to",
  "realm of",
  "embark on a journey",
  "look no further",
  "whether you're a beginner or a seasoned pro",
  "it's important to note that",
  "it's worth noting",
  "it is worth noting",
  "it is essential to",
  "plays a crucial role",
  "plays a pivotal role",
  "a myriad of",
  "a plethora of",
  "in conclusion",
  "to sum up",
  "when it comes to",
  "comprehensive guide",
  "ultimate guide",
  "everything you need to know",
  "we've got you covered",
  "stay tuned",
  "without further ado",
  "buckle up",
  "hidden gem",
  "the answer may surprise you",
  "cutting-edge",
  "state-of-the-art",
  "best-in-class",
  "you won't believe",
  "feel free to",
  "i hope this helps",
  "in this article, we will",
  "this guide will walk you through",
];

/** A pattern that finds the phrase as whole words, across a line break in a wrapped paragraph. */
export function phrasePattern(phrase: string): RegExp {
  const words = phrase.trim().toLowerCase().split(/\s+/).map(escapeRegExp).join("\\s+");
  return new RegExp(`(?<![a-z0-9])${words}(?![a-z0-9])`, "gi");
}

export interface PhraseHit {
  phrase: string;
  /** Offset of this occurrence in the text. */
  index: number;
}

/** Every occurrence of a stock phrase, in text order. Pass text with quotes and code already removed. */
export function findStockPhrases(prose: string, phrases: readonly string[] = STOCK_PHRASES): PhraseHit[] {
  const hits: PhraseHit[] = [];
  for (const phrase of phrases) {
    for (const match of prose.matchAll(phrasePattern(phrase))) hits.push({ phrase, index: match.index });
  }
  return hits.sort((a, b) => a.index - b.index);
}

export const stockPhrases: Rule = {
  id: "phrases/stock",
  description: 'Stock phrases that add no information ("delve into", "in today\'s fast-paced world", "game-changer").',
  check(doc, ctx) {
    const allowed = new Set(ctx.config.phrases.allow.map((phrase) => phrase.toLowerCase()));
    const phrases = [
      ...STOCK_PHRASES.filter((phrase) => !allowed.has(phrase)),
      ...ctx.config.phrases.ban.map((phrase) => phrase.toLowerCase()),
    ];
    const list = [...new Set(phrases)];
    // The title and description are copy too, and where "ultimate guide" most often turns up.
    for (const field of ["title", "description"]) {
      const value = doc.data[field];
      if (typeof value !== "string") continue;
      const found = new Set(findStockPhrases(value.replace(/[’‘]/g, "'"), list).map((hit) => hit.phrase));
      for (const phrase of found)
        ctx.report({ message: `stock phrase "${phrase}" in the ${field}: say the specific thing instead`, line: doc.fieldLine(field) });
    }
    const seen = new Set<string>();
    for (const hit of findStockPhrases(doc.prose, list)) {
      const line = doc.lineAt(hit.index);
      // One finding per phrase per line, however often the line repeats it.
      if (seen.has(`${line}:${hit.phrase}`)) continue;
      seen.add(`${line}:${hit.phrase}`);
      ctx.report({ message: `stock phrase "${hit.phrase}": say the specific thing instead`, line });
    }
  },
};
