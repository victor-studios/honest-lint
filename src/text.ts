/** True for an https URL with a host and no embedded credentials. */
export function isHttpsUrl(value: string): boolean {
  if (!/^https:\/\/[^\s\\]+$/i.test(value)) return false;
  try {
    const url = new URL(value);
    return Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}

/** Lower-case host without a leading `www.`, or null when the value is not a URL. */
export function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

/**
 * Domain patterns, as used in the allow, deny and primary lists:
 * `example.com` matches the host and its subdomains (help.example.com);
 * `*.gov` matches any host under .gov;
 * `example.*` matches the name on any country domain (example.com, example.co.uk, example.de).
 */
export function matchesDomain(hostname: string, pattern: string): boolean {
  const host = hostname.toLowerCase().replace(/^www\./, "");
  const entry = pattern
    .trim()
    .toLowerCase()
    .replace(/^www\./, "");
  if (!entry) return false;
  if (entry.startsWith("*.")) return host.endsWith(entry.slice(1));
  if (entry.endsWith(".*")) {
    const name = entry.slice(0, -2).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(?:^|\\.)${name}\\.(?:(?:co|com)\\.)?[a-z]{2,}$`).test(host);
  }
  return host === entry || host.endsWith(`.${entry}`);
}

export function matchesAnyDomain(hostname: string, patterns: readonly string[]): boolean {
  return patterns.some((pattern) => matchesDomain(hostname, pattern));
}

/** Raw HTML tags in markdown. Their names are not the writer's words. */
const HTML_TAG = /<\/?[A-Za-z][A-Za-z0-9-]*(?:\s[^<>]*)?\/?>/g;
export const withoutHtmlTags = (text: string): string => text.replace(HTML_TAG, " ");

/** Words a reader reads: URLs and HTML tag names are left out; "don't" and "well-known" are one word each. */
export function countWords(text: string): number {
  return (
    withoutHtmlTags(text)
      .replace(/https?:\/\/\S+/gi, "")
      .match(/[\p{L}\p{N}]+(?:['’‑-][\p{L}\p{N}]+)*/gu)?.length ?? 0
  );
}

/** Lower-case word list for comparing documents: no URLs, no punctuation. */
export function wordsOf(text: string): string[] {
  const cleaned = text
    .replace(/https?:\/\/\S+/g, " ")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
  return cleaned ? cleaned.split(/\s+/) : [];
}

/** Overlapping runs of `size` words. A shorter text is one shingle, so a tiny page can still be compared. */
export function shingles(text: string, size = 5): Set<string> {
  const words = wordsOf(text);
  const out = new Set<string>();
  if (words.length === 0) return out;
  if (words.length < size) {
    out.add(words.join(" "));
    return out;
  }
  for (let i = 0; i <= words.length - size; i += 1) out.add(words.slice(i, i + size).join(" "));
  return out;
}

/** Shared items divided by all items. 0 means nothing in common, 1 means identical sets. */
export function jaccard(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  if (a.size === 0 && b.size === 0) return 0;
  let shared = 0;
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  for (const item of small) if (large.has(item)) shared += 1;
  const union = a.size + b.size - shared;
  return union === 0 ? 0 : shared / union;
}

/** The sibling most like `text`, and how alike. */
export function maxSimilarity(
  text: string,
  siblings: readonly { slug: string; text: string }[],
  shingleSize = 5,
): { max: number; slug: string | null } {
  const mine = shingles(text, shingleSize);
  let max = 0;
  let slug: string | null = null;
  for (const sibling of siblings) {
    const score = jaccard(mine, shingles(sibling.text, shingleSize));
    if (score > max) {
      max = score;
      slug = sibling.slug;
    }
  }
  return { max, slug };
}

/** `YYYY-MM-DD` that is a real calendar day. */
export function isIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/** Whole days from an ISO date (or timestamp) to `now`. Infinity when the value is not a date. */
export function ageInDays(value: string, now: Date): number {
  const time = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00Z` : value).getTime();
  if (!Number.isFinite(time)) return Number.POSITIVE_INFINITY;
  return Math.floor((now.getTime() - time) / 86_400_000);
}

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{Mark}/gu, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Minimal glob: `**` any folders, `*` anything but a slash, `?` one character. Paths use forward slashes. */
export function globToRegExp(glob: string): RegExp {
  let out = "";
  for (let i = 0; i < glob.length; i += 1) {
    const char = glob[i] as string;
    if (char === "*") {
      if (glob[i + 1] === "*") {
        const slash = glob[i + 2] === "/";
        out += slash ? "(?:.*/)?" : ".*";
        i += slash ? 2 : 1;
      } else out += "[^/]*";
    } else if (char === "?") out += "[^/]";
    else out += escapeRegExp(char);
  }
  return new RegExp(`^${out}$`);
}
