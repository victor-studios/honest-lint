import { describe, expect, it } from "vitest";
import { lint } from "../src/engine.js";
import { couponMentions, normalizeCode, unlistedCodes } from "../src/rules/codes.js";
import { hasWorkedFigure } from "../src/rules/depth.js";
import { similarPairs } from "../src/rules/duplicates.js";
import { dateValue, hasPriceFacts } from "../src/rules/freshness.js";
import { STOCK_PHRASES, findStockPhrases } from "../src/rules/phrases.js";
import { isBylineLine, isTemplateSlug, stripBylineLines } from "../src/rules/structure.js";
import { DEFAULT_TEMPLATE_SLUGS } from "../src/config.js";
import { NOW, THREE_SOURCES, findings, messages, post, words } from "./helpers.js";

const table = "| Fee | Amount |\n|---|---|\n| Listing | $0.20 |";

describe("a post that meets every default rule", () => {
  it("has no findings", () => {
    expect(findings(post())).toEqual([]);
  });
});

describe("depth/min-words", () => {
  const rule = "depth/min-words";

  it("needs 900 words in a guide, not counting the Sources section", () => {
    const body = `${words(899)}\n\n## Sources\n\n${words(100)}`;
    expect(messages(post({ body }), { rule })).toEqual(["body has 899 words; the guide format needs at least 900"]);
    expect(messages(post({ body: words(900) }), { rule })).toEqual([]);
  });

  it("lets short formats be 600 words and keeps comparisons at 900", () => {
    expect(messages(post({ format: "news", body: words(600) }), { rule })).toEqual([]);
    expect(messages(post({ format: "explainer", body: words(599) }), { rule })).toEqual([
      "body has 599 words; the explainer format needs at least 600",
    ]);
    expect(messages(post({ format: "comparison", body: words(800) }), { rule })).toEqual([
      "body has 800 words; the comparison format needs at least 900",
    ]);
  });

  it("does not count code blocks, URLs or HTML tag names", () => {
    const body = `${words(890)}\n\n\`\`\`\n${words(40)}\n\`\`\`\n\n<div class="note">https://example.com/a/b</div>`;
    expect(messages(post({ body }), { rule })).toEqual(["body has 890 words; the guide format needs at least 900"]);
  });

  it("reports at the first line of the body", () => {
    expect(findings(post({ body: "Too short." }), { rule })[0]?.line).toBe(10);
  });

  it("follows the configured formats", () => {
    const config = { formats: { note: { minWords: 50, minSources: 0 } } };
    expect(messages(post({ format: "note", body: words(50), sources: [] }), { config })).toEqual([]);
    expect(messages(post({ format: "note", body: words(49), sources: [] }), { config, rule })).toEqual([
      "body has 49 words; the note format needs at least 50",
    ]);
  });
});

describe("depth/own-work", () => {
  const rule = "depth/own-work";
  const need = "a news page needs a table or a worked figure of its own (two amounts combined in one sentence)";

  it("asks a short format for a table or a worked figure", () => {
    expect(messages(post({ format: "news", body: words(600) }), { rule })).toEqual([need]);
    expect(messages(post({ format: "news", body: `${words(600)}\n\n${table}` }), { rule })).toEqual([]);
    expect(messages(post({ format: "news", body: `${words(600)} 6.5% × $40 = $2.60.` }), { rule })).toEqual([]);
    expect(messages(post({ body: words(900) }), { rule })).toEqual([]);
  });

  it("does not count a raw HTML table, or amounts that are only inside HTML cells", () => {
    const html = `${words(600)}\n\n<table>\n<tr><td>6.5%</td><td>$2.60</td></tr>\n</table>`;
    expect(messages(post({ format: "news", body: html }), { rule })).toEqual([need]);
  });

  it("recognises a worked figure", () => {
    expect(hasWorkedFigure("The 6.5% transaction fee of $2.60 comes off first.")).toBe(true);
    expect(hasWorkedFigure("You pay 2.75% conversion plus the 3% international fee.")).toBe(true);
    expect(hasWorkedFigure("The fee is 6.5%. The price is $40.")).toBe(false);
    expect(hasWorkedFigure("It costs $40 and people like it, 5% say.")).toBe(false);
    expect(hasWorkedFigure("<td>6.5%</td><td>$2.60</td>")).toBe(false);
  });
});

describe("sources", () => {
  it("needs three usable https sources", () => {
    const rule = "sources/min-count";
    const need = (has: number) => [`needs 3 usable sources (has ${has}): list them in "sources:" or under a Sources heading`];
    expect(messages(post({ sources: [] }), { rule })).toEqual(need(0));
    expect(messages(post({ sources: ["http://example.org", "https://"] }), { rule })).toEqual(need(0));
    expect(messages(post({ sources: ["https://example.org"] }), { rule })).toEqual(need(1));
    expect(messages(post({ sources: ["https://example.org", "https://example.net"] }), { rule })).toEqual(need(2));
    // A forum thread, a Reddit thread and a slide deck are not sources.
    expect(
      messages(
        post({
          sources: ["https://example.org", "https://www.reddit.com/r/x", "https://forum.example.com/t/1", "https://www.slideshare.net/x"],
        }),
        { rule },
      ),
    ).toEqual(need(1));
    expect(messages(post({ sources: THREE_SOURCES }), { rule })).toEqual([]);
  });

  it('reads a one-word "Name: url" source as a name and a link, not as an empty source', () => {
    const sources = ["Reuters: https://www.reuters.com/a", "Example.gov: https://example.gov/b", "https://example.org/c"];
    expect(messages(post({ sources }), { rule: "sources/min-count" })).toEqual([]);
    expect(messages(post({ sources }), { rule: "sources/https-only" })).toEqual([]);
  });

  it("counts a URL once, however often it is listed", () => {
    const body = `${words(900)}\n\n## Sources\n\n- https://example.org/a\n- https://example.org/a\n`;
    expect(
      messages(post({ sources: ["https://example.org/a", "https://example.net/b"], body }), { rule: "sources/min-count" }),
    ).toHaveLength(1);
  });

  it("reads sources from the body's Sources section and from named entries", () => {
    const body = `${words(900)}\n\n## Sources\n\n- [Example Office](https://example.org/a)\n- Example Bureau: https://example.net/b\n`;
    expect(findings(post({ sources: ["Example Agency: https://example.com/c"], body }))).toEqual([]);
    const maps =
      "sources:\n  - name: Example Office\n    url: https://example.org/a\n  - title: Example Bureau\n    href: https://example.net/b\n  - url: https://example.com/c";
    expect(findings(post({ sources: [], front: maps }))).toEqual([]);
  });

  it("reports the line where the sources field is", () => {
    expect(findings(post({ sources: ["https://example.org"] }), { rule: "sources/min-count" })[0]?.line).toBe(5);
  });

  it("flags each source that is not an https URL, on its own line", () => {
    const found = findings(post({ sources: ["http://example.org/a", "Annual report 2025", "ftp://example.net/b", ...THREE_SOURCES] }), {
      rule: "sources/https-only",
    });
    expect(found.map((finding) => [finding.line, finding.message])).toEqual([
      [6, "source is not an https URL: http://example.org/a"],
      [7, "source has no URL: Annual report 2025"],
      [8, "source is not an https URL: ftp://example.net/b"],
    ]);
  });

  it("flags forums and social sites, unless allowed", () => {
    const sources = [
      "https://www.reddit.com/r/x",
      "https://forums.example.com/t/1",
      "https://community-forum.example.org/t/1",
      "https://www.quora.com/q",
      "https://x.com/someone/status/1",
      "https://www.facebook.com/groups/1",
      ...THREE_SOURCES,
    ];
    const rule = "sources/no-forums";
    expect(messages(post({ sources }), { rule }).map((message) => message.split(" ")[0])).toEqual([
      "reddit.com",
      "forums.example.com",
      "community-forum.example.org",
      "quora.com",
      "x.com",
      "facebook.com",
    ]);
    expect(
      messages(post({ sources }), {
        rule,
        config: { sources: { allow: ["forums.example.com"], deny: ["quora.com"], denyForumHosts: false } },
      }),
    ).toEqual(["quora.com is a forum or social site, not a source: cite where the fact comes from"]);
    // A look-alike host is not the denied host.
    expect(
      messages(post({ sources: ["https://notreddit.com/a", "https://reddit.com.example.org/b", "https://example.com/c"] }), { rule }),
    ).toEqual([]);
  });

  it("needs a primary source on formats that ask for one", () => {
    const rule = "sources/primary-required";
    const config = { sources: { primaryDomains: ["marketplace.example", "*.gov", "gov.uk"] } };
    const body = `${words(600)}\n\n${table}`;
    const need = (format: string) => [
      `a ${format} page needs a primary source: the organisation's own site or a government body (sources.primaryDomains)`,
    ];
    for (const format of ["news", "explainer"]) {
      expect(messages(post({ format, body }), { rule, config })).toEqual(need(format));
      expect(messages(post({ format, body, sources: [...THREE_SOURCES, "https://www.agency.gov/x"] }), { rule, config })).toEqual([]);
      expect(
        messages(post({ format, body, sources: [...THREE_SOURCES, "https://help.marketplace.example/fees"] }), { rule, config }),
      ).toEqual([]);
    }
    // Guides and comparisons keep the plain minimum.
    expect(messages(post({ format: "comparison" }), { rule, config })).toEqual([]);
    // A primary source that is not usable does not count.
    expect(
      messages(post({ format: "news", body, sources: [...THREE_SOURCES, "http://www.marketplace.example/legal/fees"] }), { rule, config }),
    ).toEqual(need("news"));
    expect(
      messages(post({ format: "news", body, sources: [...THREE_SOURCES, "https://marketplace.example.evil.test/fees"] }), { rule, config }),
    ).toEqual(need("news"));
  });
});

describe("phrases/stock", () => {
  const rule = "phrases/stock";

  it("ships 47 phrases, all lower case and unique", () => {
    expect(STOCK_PHRASES).toHaveLength(47);
    expect(new Set(STOCK_PHRASES).size).toBe(47);
    for (const phrase of STOCK_PHRASES) expect(phrase).toBe(phrase.toLowerCase());
  });

  it("fails a stock phrase, with the line it is on", () => {
    const found = findings(post({ body: `${words(900)}\n\nLet us delve into the topic.` }), { rule });
    expect(found).toEqual([
      {
        ruleId: rule,
        severity: "error",
        file: "content/sample-post.md",
        line: 13,
        message: 'stock phrase "delve into": say the specific thing instead',
      },
    ]);
  });

  it("ignores phrases inside quotation marks, code, URLs and the Sources section", () => {
    const body = [
      words(900),
      'Sellers call it a "game changer" in forums.',
      "Sellers call it a “game changer” in forums.",
      "The command is `delve into`.",
      "See https://example.org/ultimate-guide for more.",
      "[the fee page](https://example.org/comprehensive-guide)",
      "",
      "## Sources",
      "",
      "- The ultimate guide to fees: https://example.org/ultimate-guide",
    ].join("\n\n");
    expect(messages(post({ body }), { rule })).toEqual([]);
  });

  it("matches whole words, any case, curly apostrophes and across a wrapped line", () => {
    expect(findStockPhrases("In Today’s Fast-Paced World".replace("’", "'")).map((hit) => hit.phrase)).toEqual([
      "in today's fast-paced world",
    ]);
    expect(messages(post({ body: `${words(900)}\n\nIt’s worth noting the fee.` }), { rule })).toEqual([
      'stock phrase "it\'s worth noting": say the specific thing instead',
    ]);
    expect(messages(post({ body: `${words(900)}\n\nWe will delve\ninto it.` }), { rule })).toHaveLength(1);
    expect(findStockPhrases("the realm officer")).toEqual([]);
    expect(findStockPhrases("an overstate-of-the-artist")).toEqual([]);
    expect(findStockPhrases("Platform fees are listed on the platform's own pricing page.")).toEqual([]);
  });

  it("reports a phrase once per line it appears on", () => {
    const found = findings(
      post({ body: `${words(900)}\n\nA game-changer. Another game-changer. In conclusion, fine.\n\nOne more game-changer.` }),
      { rule },
    );
    expect(found.map((finding) => [finding.line, finding.message])).toEqual([
      [13, 'stock phrase "game-changer": say the specific thing instead'],
      [13, 'stock phrase "in conclusion": say the specific thing instead'],
      [15, 'stock phrase "game-changer": say the specific thing instead'],
    ]);
  });

  it("takes extra phrases and exceptions from the config", () => {
    const body = `${words(900)}\n\nIn conclusion, this is a win-win.`;
    expect(messages(post({ body }), { rule, config: { phrases: { ban: ["Win-Win"], allow: ["in conclusion"] } } })).toEqual([
      'stock phrase "win-win": say the specific thing instead',
    ]);
  });
});

describe("voice", () => {
  it("fails first-hand claims", () => {
    const rule = "voice/first-hand-claim";
    expect(messages(post({ body: `${words(900)}\n\nIn my experience the fee is the lever.` }), { rule })).toEqual([
      'first-hand claim "in my experience": show the test or the experience on the page, or remove the claim',
    ]);
    expect(messages(post({ body: `${words(900)}\n\nWe tested five invoicing apps.` }), { rule })).toHaveLength(1);
    expect(messages(post({ body: `${words(900)}\n\nThis guide was written with AI assistance.` }), { rule })).toEqual([]);
    expect(messages(post({ body: `${words(900)}\n\nThe lab said "we tested 40 units" in its report.` }), { rule })).toEqual([]);
  });

  it("warns on a first-person view in any case, and not on look-alikes", () => {
    const rule = "voice/first-person-opinion";
    for (const text of [
      "My view: the fee is too high.",
      "In my view the fee is too high.",
      "in MY VIEW, it is high.",
      "My opinion: wait.",
      "In my opinion it is high.",
      "Our view is that it is high.",
      "In our view, wait.",
    ]) {
      const found = findings(post({ body: `${words(900)}\n\n${text}` }), { rule });
      expect(found, text).toHaveLength(1);
      expect(found[0]?.severity).toBe("warn");
    }
    for (const text of [
      "The overview is short.",
      "Your view of the fee may differ.",
      "The opinion of the court was published.",
      "A view of my shop.",
    ]) {
      expect(messages(post({ body: `${words(900)}\n\n${text}` }), { rule }), text).toEqual([]);
    }
  });

  it("fails an unnamed expert review claim", () => {
    const rule = "voice/review-claim";
    for (const text of [
      "This article is medically reviewed.",
      "An expert-reviewed guide to fees.",
      "Financially reviewed for accuracy.",
      "Reviewed by a financial adviser.",
      "Reviewed by our experts before publication.",
      "Fact-checked by our team of editors.",
      "Reviewed by a licensed veterinarian.",
    ]) {
      expect(messages(post({ body: `${words(900)}\n\n${text}` }), { rule }), text).toHaveLength(1);
    }
    for (const text of [
      "A peer-reviewed study found the opposite.",
      "The fee was reviewed by the regulator in 2025.",
      "Reviewed by a court last year.",
      "We reviewed the fee schedule.",
    ]) {
      expect(messages(post({ body: `${words(900)}\n\n${text}` }), { rule }), text).toEqual([]);
    }
  });
});

describe("structure/byline-in-body", () => {
  it("recognises byline and date lines in their usual forms", () => {
    for (const line of [
      "By Alex Example (Editor) · Published 12 December 2026 · Last updated 12 December 2026",
      "**By Alex Example (Editor)** · 12 December 2026",
      "*By Alex Example (Editor) — Published 12 December 2026*",
      "By Alex Example – 12 December 2026",
      "By Alex Example | Updated 2026-12-12",
      "By Alex Example (Editor)",
      "_By Alex Example_",
      "Published 12 December 2026",
      "*Published: 12 December 2026 · Last updated: 12 December 2026*",
      "**Published on December 12, 2026**",
      "Last updated 2026-12-12",
    ]) {
      expect(isBylineLine(line), line).toBe(true);
    }
    for (const line of [
      "By 2027, the fee will rise.",
      "By December, sellers should reprice.",
      "By the time the fee lands, the listing is live.",
      "By Example Market's own count, most shops are small.",
      "Published fees change often, so check the page.",
      "In a community announcement published on 23 November 2026, the marketplace said so.",
    ]) {
      expect(isBylineLine(line), line).toBe(false);
    }
  });

  it("strips a byline paragraph, but not a sentence inside a paragraph", () => {
    const body =
      "# Title\n\n**By Alex Example (Editor)** · Published 12 December 2026\n\nFirst paragraph.\nBy Alex Example — a line inside a paragraph.";
    expect(stripBylineLines(body)).toBe("# Title\n\n\nFirst paragraph.\nBy Alex Example — a line inside a paragraph.");
  });

  it("warns on a byline that stands as its own paragraph, and not inside a code block", () => {
    const body = `**By Alex Example** · Published 12 December 2026\n\n${words(900)}\n\n\`\`\`\n\nBy Alex Example\n\n\`\`\`\n`;
    expect(findings(post({ body }), { rule: "structure/byline-in-body" })).toEqual([
      {
        ruleId: "structure/byline-in-body",
        severity: "warn",
        file: "content/sample-post.md",
        line: 11,
        message: "byline or date line in the body: move the author and dates to front matter",
      },
    ]);
  });
});

describe("structure/template-slug", () => {
  it("catches template-variant slugs, but not a guide with a year in its slug", () => {
    for (const slug of [
      "freelance-invoice-guide-623",
      "freelance-invoice-guide-289",
      "freelance-invoice-guide-1",
      "freelance-invoice-guide-1899",
      "freelance-invoice-guide-2100",
      "freelance-invoice-guide-20270",
      "selling-online-2027-updated-guide",
      "marketplace-fees-complete-checklist",
    ]) {
      expect(isTemplateSlug(slug, DEFAULT_TEMPLATE_SLUGS), slug).toBe(true);
    }
    for (const slug of [
      "how-to-invoice-as-a-freelancer",
      "marketplace-fees-explained",
      "marketplace-fees-guide-2027",
      "tax-guide-1900",
      "tax-guide-2099",
      "tax-guide-2026",
    ]) {
      expect(isTemplateSlug(slug, DEFAULT_TEMPLATE_SLUGS), slug).toBe(false);
    }
  });

  it("uses the file name when there is no slug field, and the configured patterns", () => {
    const rule = "structure/template-slug";
    expect(messages(post(), { rule, path: "content/tax-guide-289.md" })).toHaveLength(1);
    expect(messages(post({ front: "slug: tax-guide-2026" }), { rule, path: "content/tax-guide-289.md" })).toEqual([]);
    expect(
      messages(post(), { rule, path: "content/shoes-for-beginners.md", config: { slugs: { templatePatterns: ["-for-beginners$"] } } }),
    ).toHaveLength(1);
  });
});

describe("freshness/stale-prices", () => {
  const rule = "freshness/stale-prices";
  const priced = `${words(900)}\n\nThe listing fee is $0.20.`;

  it("spots price facts", () => {
    expect(hasPriceFacts("The plan costs $12 a month.")).toBe(true);
    expect(hasPriceFacts("It is 12 euros.")).toBe(true);
    expect(hasPriceFacts("A 6.5% transaction fee applies.")).toBe(true);
    expect(hasPriceFacts("About 40% of readers skim.")).toBe(false);
    expect(hasPriceFacts("No numbers here.")).toBe(false);
  });

  it("passes fresh prices, warns after 60 days and fails after 90", () => {
    expect(messages(post({ date: "2026-06-01", body: priced }), { rule })).toEqual([]);
    expect(findings(post({ date: "2026-04-16", body: priced }), { rule })).toEqual([]); // exactly 60 days
    const warned = findings(post({ date: "2026-04-15", body: priced }), { rule });
    expect(warned).toHaveLength(1);
    expect(warned[0]).toMatchObject({ severity: "warn", line: 4 });
    expect(warned[0]?.message).toBe(
      'prices last checked 2026-04-15 (61 days ago): re-read the sources and set "checked:" to the day you did (fails after 90 days)',
    );
    expect(findings(post({ date: "2026-03-17", body: priced }), { rule })[0]?.severity).toBe("warn"); // exactly 90 days
    const failed = findings(post({ date: "2026-03-16", body: priced }), { rule });
    expect(failed[0]).toMatchObject({ severity: "error" });
    expect(failed[0]?.message).toMatch(/91 days ago.*\(limit 90 days\)/);
  });

  it("prefers checked over updated over date", () => {
    expect(messages(post({ date: "2025-01-01", front: "updated: 2025-06-01\nchecked: 2026-06-10", body: priced }), { rule })).toEqual([]);
    expect(messages(post({ date: "2025-01-01", front: "updated: 2026-06-10", body: priced }), { rule })).toEqual([]);
    expect(findings(post({ date: "2026-06-01", front: "checked: 2025-01-01", body: priced }), { rule })[0]).toMatchObject({
      severity: "error",
      line: 9,
    });
  });

  it("ignores pages with no prices and fails priced pages with no date", () => {
    expect(messages(post({ date: "2020-01-01" }), { rule })).toEqual([]);
    expect(messages(post({ date: null, body: priced }), { rule })).toEqual([
      'states prices but has no "checked", "updated" or "date" date to show how old they are',
    ]);
  });

  it("follows the configured limits and the run's clock", () => {
    const old = post({ date: "2026-01-01", body: priced });
    expect(messages(old, { rule, config: { freshness: { warnAfterDays: 365, errorAfterDays: 730 } } })).toEqual([]);
    expect(messages(old, { rule, now: new Date("2026-01-20T00:00:00Z") })).toEqual([]);
  });
});

describe("frontmatter rules", () => {
  it("reports unreadable front matter on its line and still checks the body", () => {
    const content = `---\ntitle: A\ntitle: B\n---\n\n${words(10)} delve into\n`;
    const found = findings(content);
    expect(found.find((finding) => finding.ruleId === "frontmatter/valid")).toMatchObject({
      line: 3,
      message: "cannot read front matter: duplicate field title",
    });
    expect(found.some((finding) => finding.ruleId === "phrases/stock")).toBe(true);
    expect(found.some((finding) => finding.ruleId === "frontmatter/required")).toBe(false);
  });

  it("reads TOML front matter: a clean TOML post passes, and its findings keep their lines", () => {
    const toml = [
      "+++",
      'title = "A sample post"',
      'description = "What the sample post covers, and the sources it is based on."',
      "date = 2026-06-01",
      "sources = [",
      ...THREE_SOURCES.map((url) => `  "${url}",`),
      "]",
      "+++",
      "",
      words(900),
      "",
    ].join("\n");
    expect(findings(toml)).toEqual([]);
    expect(findings(toml.replace("date = 2026-06-01", "date = 2026-07-01"), { rule: "frontmatter/dates" })).toMatchObject([
      { line: 4, message: '"date" is in the future (2026-07-01)' },
    ]);
  });

  it("reports a TOML table as unreadable front matter on its line and still checks the body", () => {
    const content = `+++\ntitle = "A"\n[params]\nx = 1\n+++\n\n${words(10)} delve into\n`;
    const found = findings(content);
    expect(found.find((finding) => finding.ruleId === "frontmatter/valid")).toMatchObject({
      line: 3,
      message: expect.stringContaining("cannot read front matter: TOML tables are not supported"),
    });
    const stock = found.find((finding) => finding.ruleId === "phrases/stock");
    expect(stock?.line).toBe(7);
  });

  it("needs title, description and date by default", () => {
    const rule = "frontmatter/required";
    expect(messages(post({ title: null, description: null, date: null }), { rule })).toEqual([
      'front matter needs "title"',
      'front matter needs "description"',
      'front matter needs "date"',
    ]);
    expect(messages(post({ description: "" }), { rule })).toEqual(['front matter needs "description"']);
    expect(messages(`${words(900)}\n`, { rule })).toHaveLength(3);
    expect(messages(post({ title: null }), { rule, config: { requiredFields: ["date", "author"] } })).toEqual([
      'front matter needs "author"',
    ]);
  });

  it("rejects a format that is not defined", () => {
    expect(messages(post({ format: "listicle" }), { rule: "frontmatter/format" })).toEqual([
      'unknown format "listicle": use one of guide, comparison, news, explainer, or define it under "formats"',
    ]);
    expect(messages(post({ format: "listicle" }), { rule: "frontmatter/format", config: { formats: { listicle: {} } } })).toEqual([]);
  });

  it("checks dates are real, not in the future, and in order", () => {
    const rule = "frontmatter/dates";
    expect(dateValue("2026-06-01")).toBe("2026-06-01");
    expect(dateValue("2026-06-01T10:30:00Z")).toBe("2026-06-01");
    expect(dateValue("2026-02-30")).toBeNull();
    expect(dateValue("June 1, 2026")).toBeNull();
    expect(dateValue(20260601)).toBeNull();
    expect(messages(post({ date: "2026-02-30" }), { rule })).toEqual(['"date" must be a real date written YYYY-MM-DD (got "2026-02-30")']);
    expect(messages(post({ date: "1 June 2026" }), { rule })).toHaveLength(1);
    expect(messages(post({ date: "2026-06-16" }), { rule })).toEqual(['"date" is in the future (2026-06-16)']);
    expect(messages(post({ date: "2026-06-15" }), { rule })).toEqual([]);
    expect(messages(post({ date: "2026-06-01", front: "updated: 2026-05-01" }), { rule })).toEqual([
      '"updated" (2026-05-01) is before "date" (2026-06-01)',
    ]);
    expect(messages(post({ date: "2026-06-01", front: "updated: 2026-06-10\nchecked: 2026-06-12" }), { rule })).toEqual([]);
  });
});

describe("codes/unlisted", () => {
  const rule = "codes/unlisted";

  it("normalises codes", () => {
    expect(normalizeCode(" save10 ")).toBe("SAVE10");
    expect(normalizeCode("SAVE10.")).toBe("SAVE10");
    expect(normalizeCode("A")).toBeNull();
    expect(normalizeCode("no spaces allowed!")).toBeNull();
  });

  it("rejects a code that is not listed and allows one that is", () => {
    const allowed = ["EXAMPLE20"];
    expect(unlistedCodes("Use code NOTREAL99 at checkout.", allowed)).toEqual(["NOTREAL99"]);
    expect(unlistedCodes("Use code EXAMPLE20 today.", allowed)).toEqual([]);
    expect(unlistedCodes("Use code example20 today.", allowed)).toEqual([]);
    expect(unlistedCodes("The code EXAMPLEDE25 is for the other store.", allowed)).toEqual(["EXAMPLEDE25"]);
    expect(couponMentions("Use code the best offer.")).toEqual([]);
  });

  it("finds codes written in the usual ways", () => {
    for (const text of [
      "Enter promo code EXAMPLE10 at checkout.",
      "Coupon: EXAMPLE10",
      "Use the voucher `EXAMPLE10` before Friday.",
      'Type the discount code "EXAMPLE10".',
      "Apply code **EXAMPLE10** in the basket.",
      "The code EXAMPLE10. It ends soon.",
    ]) {
      expect(
        couponMentions(text).map((mention) => mention.code),
        text,
      ).toEqual(["EXAMPLE10"]);
    }
    expect(couponMentions("Use code WELCOME for the first order.").map((mention) => mention.code)).toEqual(["WELCOME"]);
  });

  it("leaves other kinds of code alone", () => {
    for (const text of [
      "The server returned error code 404.",
      "It exits with status code E1234.",
      "Enter your ZIP code 90210.",
      "Scan the QR code A1B2 on the box.",
      "The country code US applies.",
      "Open the code editor and write code 2 ways.",
      "A coupon site with 50 offers.",
      "The discount applies in 2026.",
      "Read the source code HTML5 parser.",
    ]) {
      expect(couponMentions(text), text).toEqual([]);
    }
  });

  it("reports each unlisted code once, on its line, and never reads a URL as a code", () => {
    const body = `${words(900)}\n\nUse code NOTREAL99 at checkout.\n\nAgain: code NOTREAL99. See https://example.com/code/OTHER55 for the source.\n\nOr use coupon EXAMPLE20.`;
    const found = findings(post({ body }), { rule, config: { codes: { allowed: ["example20"] } } });
    expect(found.map((finding) => [finding.line, finding.message])).toEqual([
      [13, 'coupon code "NOTREAL99" is not on the allowed list: add it to codes.allowed if it is real, or remove it'],
    ]);
    expect(findings(post({ body }), { rule }).map((finding) => finding.line)).toEqual([13, 17]);
  });
});

describe("duplicates/near-duplicate", () => {
  const rule = "duplicates/near-duplicate";
  const sentence = (seed: string, count: number) => Array.from({ length: count }, (_, i) => `${seed}${i}`).join(" ");
  const file = (path: string, body: string) => ({ path, content: post({ body }) });
  const run = (files: { path: string; content: string }[], config = {}) =>
    lint(files, { config, now: NOW }).findings.filter((finding) => finding.ruleId === rule);

  it("scores pairs with an inverted index, the same as plain Jaccard", () => {
    const pairs = similarPairs(["one two three four five six", "one two three four five seven", "alpha beta gamma delta epsilon zeta"]);
    expect(pairs).toHaveLength(1);
    expect(pairs[0]).toMatchObject({ a: 0, b: 1 });
    expect(pairs[0]?.score).toBeCloseTo(1 / 3, 5);
    expect(similarPairs(["same words here now ok", "same words here now ok"], 5, 0.45)[0]?.score).toBe(1);
  });

  it("flags both files of a near-duplicate pair and names the sibling", () => {
    const shared = sentence("shared", 900);
    const found = run([
      file("content/a.md", `${shared} ${sentence("onlya", 30)}`),
      file("content/b.md", `${shared} ${sentence("onlyb", 30)}`),
      file("content/c.md", sentence("other", 930)),
    ]);
    expect(found.map((finding) => finding.file)).toEqual(["content/a.md", "content/b.md"]);
    expect(found[0]?.message).toMatch(/^9\d% the same as content\/b\.md \(limit 45%\): merge the two pages or make this one different$/);
    expect(found[1]?.message).toContain("content/a.md");
  });

  it("names the closest sibling when several are alike", () => {
    const base = sentence("base", 900);
    const found = run([
      file("content/a.md", base),
      file("content/b.md", `${base} ${sentence("b", 400)}`),
      file("content/c.md", `${base} ${sentence("c", 20)}`),
    ]);
    expect(found.find((finding) => finding.file === "content/a.md")?.message).toContain("content/c.md");
    expect(found.find((finding) => finding.file === "content/b.md")?.message).toContain("content/a.md");
  });

  it("passes pages below the threshold and respects a custom threshold", () => {
    const shared = sentence("shared", 300);
    const files = [
      file("content/a.md", `${shared} ${sentence("onlya", 600)}`),
      file("content/b.md", `${shared} ${sentence("onlyb", 600)}`),
    ];
    expect(run(files)).toEqual([]);
    expect(run(files, { duplicates: { threshold: 0.15 } })).toHaveLength(2);
  });

  it("treats a score of exactly the threshold as too similar", () => {
    // 9 shared shingles of 20 in the union = 0.45.
    const a = `${sentence("s", 13)} ${sentence("a", 6)}`;
    const b = `${sentence("s", 13)} ${sentence("b", 6)}`;
    expect(similarPairs([a, b])[0]?.score).toBeCloseTo(9 / 21, 5);
    const config = { duplicates: { threshold: 9 / 21, minWords: 0 }, formats: { guide: { minWords: 0 } } };
    expect(run([file("x/a.md", a), file("x/b.md", b)], config)).toHaveLength(2);
  });

  it("does not compare boilerplate in the Sources section or very short files", () => {
    const sources = `\n\n## Sources\n\n${sentence("cited", 900)}`;
    expect(run([file("content/a.md", `${sentence("a", 900)}${sources}`), file("content/b.md", `${sentence("b", 900)}${sources}`)])).toEqual(
      [],
    );
    expect(run([file("content/a.md", "Coming soon."), file("content/b.md", "Coming soon.")])).toEqual([]);
  });

  it("stays quick on a few hundred pages", () => {
    const files = Array.from({ length: 300 }, (_, i) => file(`content/p${i}.md`, sentence(`w${i}x`, 900)));
    const started = Date.now();
    expect(run(files)).toEqual([]);
    expect(Date.now() - started).toBeLessThan(10_000);
  });
});
