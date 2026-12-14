import { describe, expect, it } from "vitest";
import {
  ageInDays,
  countWords,
  globToRegExp,
  hostOf,
  isHttpsUrl,
  isIsoDate,
  jaccard,
  matchesDomain,
  maxSimilarity,
  shingles,
  slugify,
  wordsOf,
} from "../src/text.js";
import { words } from "./helpers.js";

describe("shingles and Jaccard", () => {
  it("uses 5-word shingles and Jaccard similarity", () => {
    const a = shingles("one two three four five six");
    const b = shingles("one two three four five seven");
    expect(a.size).toBe(2);
    expect(jaccard(a, b)).toBeCloseTo(1 / 3, 5);
    expect(jaccard(shingles("alpha beta gamma delta epsilon"), shingles("unrelated words here now please"))).toBe(0);
    expect(jaccard(a, a)).toBe(1);
    expect(jaccard(new Set(), new Set())).toBe(0);
  });

  it("treats a text shorter than the shingle size as one shingle", () => {
    expect([...shingles("Only three words")]).toEqual(["only three words"]);
    expect(shingles("").size).toBe(0);
    expect(shingles("a b c d", 2).size).toBe(3);
  });

  it("ignores case, punctuation and URLs, and keeps non-English letters", () => {
    expect(wordsOf("Hello, WORLD! See https://example.com/x now.")).toEqual(["hello", "world", "see", "now"]);
    expect(wordsOf("Café über naïve")).toEqual(["café", "über", "naïve"]);
  });

  it("finds the most similar sibling", () => {
    const text = `${words(30, "same")} ending one two three four five`;
    const scored = maxSimilarity(text, [
      { slug: "unrelated", text: words(40, "different") },
      { slug: "twin", text },
      { slug: "cousin", text: `${words(30, "same")} ending six seven eight nine ten` },
    ]);
    expect(scored).toEqual({ max: 1, slug: "twin" });
    expect(maxSimilarity("alpha beta gamma delta epsilon", [])).toEqual({ max: 0, slug: null });
  });
});

describe("countWords", () => {
  it("counts rendered words, not URLs or HTML tag names", () => {
    expect(countWords(`${words(600)}\n\n<table>\n<tr><td>Fee</td><td>Amount</td></tr>\n</table>`)).toBe(602);
    expect(countWords("Read https://example.com/a/b/c first")).toBe(2);
    expect(countWords("don't well-known it’s 3.5 2026")).toBe(6);
    expect(countWords("")).toBe(0);
  });
});

describe("URLs and domains", () => {
  it("accepts only clean https URLs", () => {
    expect(isHttpsUrl("https://example.org/a?b=1")).toBe(true);
    for (const bad of [
      "http://example.org",
      "https://",
      "https://user:pass@example.org",
      "https://exa mple.org",
      "ftp://example.org",
      "example.org",
      "",
    ]) {
      expect(isHttpsUrl(bad), bad).toBe(false);
    }
  });

  it("reads the host without www", () => {
    expect(hostOf("https://WWW.Example.org/b")).toBe("example.org");
    expect(hostOf("not a url")).toBeNull();
  });

  it("matches hosts and subdomains, not look-alikes", () => {
    const list = ["example.com", "shop.*", "*.gov", "gov.uk", "sell.marketplace.example"];
    const matches = (url: string) => list.some((entry) => matchesDomain(hostOf(url) ?? "", entry));
    for (const url of [
      "https://www.example.com/legal/fees",
      "https://help.example.com/hc/en-us/articles/1",
      "https://www.shop.co.uk/help",
      "https://www.shop.com/help",
      "https://www.shop.de/help",
      "https://www.shop.com.au/help",
      "https://www.agency.gov/businesses",
      "https://www.gov.uk/guidance/x",
      "https://www.tax.service.gov.uk/x",
      "https://sell.marketplace.example/pricing",
    ]) {
      expect(matches(url), url).toBe(true);
    }
    for (const url of [
      "https://notexample.com/x",
      "https://example.com.evil.test/x",
      "https://shop.evil.test/x",
      "https://myshop.com/x",
      "https://gov.uk.evil.test/x",
      "https://agency.gov.evil.test/x",
      "https://other.test/example.com",
      "https://www.marketplace.example/dp/x",
      "https://sell.marketplace.example.evil.test/x",
    ]) {
      expect(matches(url), url).toBe(false);
    }
  });
});

describe("dates, slugs and globs", () => {
  it("accepts only real calendar days", () => {
    expect(isIsoDate("2026-02-28")).toBe(true);
    expect(isIsoDate("2026-02-30")).toBe(false);
    expect(isIsoDate("2026-2-3")).toBe(false);
    expect(isIsoDate(20260228)).toBe(false);
  });

  it("counts whole days", () => {
    const now = new Date("2026-06-15T12:00:00Z");
    expect(ageInDays("2026-06-15", now)).toBe(0);
    expect(ageInDays("2026-06-14", now)).toBe(1);
    expect(ageInDays("2026-03-17", now)).toBe(90);
    expect(ageInDays("not a date", now)).toBe(Number.POSITIVE_INFINITY);
  });

  it("slugifies", () => {
    expect(slugify("Crème Brûlée: A Guide!")).toBe("creme-brulee-a-guide");
  });

  it("matches simple globs", () => {
    expect(globToRegExp("**/*.md").test("content/blog/a.md")).toBe(true);
    expect(globToRegExp("**/*.md").test("a.md")).toBe(true);
    expect(globToRegExp("*.md").test("content/a.md")).toBe(false);
    expect(globToRegExp("content/**").test("content/blog/a.md")).toBe(true);
    expect(globToRegExp("**/drafts/**").test("content/drafts/a.md")).toBe(true);
    expect(globToRegExp("**/drafts/**").test("content/final/a.md")).toBe(false);
    expect(globToRegExp("post-?.md").test("post-1.md")).toBe(true);
    expect(globToRegExp("a.md").test("aXmd")).toBe(false);
  });
});
