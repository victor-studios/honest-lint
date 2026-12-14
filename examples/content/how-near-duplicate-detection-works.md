---
title: "How near-duplicate detection works"
description: "A short note on word shingles and Jaccard similarity, the two ideas behind the near-duplicate rule."
date: 2026-12-01
format: note
sources:
  - Wikipedia, Jaccard index: https://en.wikipedia.org/wiki/Jaccard_index
  - Wikipedia, w-shingling: https://en.wikipedia.org/wiki/W-shingling
  - Google Search Central, spam policies: https://developers.google.com/search/docs/essentials/spam-policies
---

Two pages can share no full paragraph and still be the same page. A site that publishes one article per city, or one per product model, often changes a name and a number and leaves every other sentence alone. A reader who lands on the second page learns nothing new, and a search engine has to pick which copy to show.

The near-duplicate rule measures how much of two pages is the same text. It does this in two steps.

## Step one: cut each page into shingles

A shingle is a short run of consecutive words. With a shingle size of five, the sentence "one two three four five six" has two shingles: "one two three four five" and "two three four five six". Case and punctuation are dropped first, and so are URLs.

Runs of five words are long enough that two writers rarely produce the same one by chance, and short enough that changing a single word only breaks the five shingles that contain it.

## Step two: compare the sets

The Jaccard index of two sets is the number of items they share divided by the number of items in either. Take the sentence above and a second one that ends in "seven" instead of "six". Each has two shingles. They share one, and there are three different shingles in total, so the score is 1 ÷ 3, about 0.33.

A score of 0 means no shared shingles. A score of 1 means the same text. The rule fails a pair at 0.45 or above, and you can move that line in the config.

## What the score does not tell you

A low score does not prove two pages are both worth having. Two articles can make the same point in different words. The rule catches copied text, which is the common case on templated pages, and leaves judgement about overlapping topics to an editor.
