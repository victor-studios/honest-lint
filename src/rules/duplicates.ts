import { shingles } from "../text.js";
import type { Doc, Rule } from "../types.js";

export interface SimilarPair {
  a: number;
  b: number;
  score: number;
}

/**
 * Jaccard similarity for every pair of texts that share at least one shingle.
 * An inverted index means unrelated pairs are never compared, so a few thousand pages stay fast.
 */
export function similarPairs(texts: readonly string[], shingleSize = 5, threshold = 0): SimilarPair[] {
  const sets = texts.map((text) => shingles(text, shingleSize));
  const index = new Map<string, number[]>();
  for (const [doc, set] of sets.entries()) {
    for (const shingle of set) {
      const list = index.get(shingle);
      if (list) list.push(doc);
      else index.set(shingle, [doc]);
    }
  }
  const shared = new Map<number, number>();
  const n = texts.length;
  for (const list of index.values()) {
    if (list.length < 2) continue;
    for (let i = 0; i < list.length; i += 1) {
      for (let j = i + 1; j < list.length; j += 1) {
        const key = (list[i] as number) * n + (list[j] as number);
        shared.set(key, (shared.get(key) ?? 0) + 1);
      }
    }
  }
  const pairs: SimilarPair[] = [];
  for (const [key, count] of shared) {
    const a = Math.floor(key / n);
    const b = key % n;
    const union = (sets[a] as Set<string>).size + (sets[b] as Set<string>).size - count;
    const score = union === 0 ? 0 : count / union;
    if (score >= threshold) pairs.push({ a, b, score });
  }
  return pairs.sort((x, y) => y.score - x.score || x.a - y.a || x.b - y.b);
}

export const nearDuplicate: Rule = {
  id: "duplicates/near-duplicate",
  description: "Two pages whose text overlaps too much (Jaccard similarity of 5-word shingles at or above 0.45).",
  checkAll(docs, ctx) {
    const { threshold, shingleSize, minWords } = ctx.config.duplicates;
    const candidates = docs.filter((doc) => doc.words >= minWords);
    const closest = new Map<Doc, { other: Doc; score: number }>();
    for (const pair of similarPairs(
      candidates.map((doc) => doc.text),
      shingleSize,
      threshold,
    )) {
      const a = candidates[pair.a] as Doc;
      const b = candidates[pair.b] as Doc;
      // Pairs arrive most similar first, so the first one seen for a file is its closest sibling.
      if (!closest.has(a)) closest.set(a, { other: b, score: pair.score });
      if (!closest.has(b)) closest.set(b, { other: a, score: pair.score });
    }
    for (const [doc, { other, score }] of closest) {
      ctx.report({
        doc,
        line: doc.bodyLine,
        message: `${Math.round(score * 100)}% the same as ${other.path} (limit ${Math.round(threshold * 100)}%): merge the two pages or make this one different`,
      });
    }
  },
};
