import { ageInDays } from "../text.js";
import type { Doc, FieldNames, Rule } from "../types.js";

const CURRENCY_AMOUNT = /[$£€¥₹]\s?\d|\b\d[\d,.]*\s?(?:USD|EUR|GBP|CAD|AUD|dollars?|euros?|pounds?)\b/i;
const PERCENT = /\d\s?%/;
const PRICE_WORD = /\b(?:price|prices|priced|pricing|cost|costs|fee|fees|rate|rates|commission|renewal|subscription)\b/i;

/** True when the text states a price: a currency amount, or a percentage next to a word like "fee". */
export function hasPriceFacts(text: string): boolean {
  return CURRENCY_AMOUNT.test(text) || (PERCENT.test(text) && PRICE_WORD.test(text));
}

const DATE_VALUE = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;

/** A front matter date: `YYYY-MM-DD`, optionally with a time. Returns the day, or null. */
export function dateValue(value: unknown): string | null {
  if (typeof value !== "string" || !DATE_VALUE.test(value.trim())) return null;
  const day = value.trim().slice(0, 10);
  const parsed = new Date(`${day}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === day ? day : null;
}

/** The newest statement of when the facts were looked at: `checked`, else `updated`, else `date`. */
export function checkedDate(doc: Doc, fields: FieldNames): { field: string; day: string } | null {
  for (const field of [fields.checked, fields.updated, fields.date]) {
    const day = dateValue(doc.data[field]);
    if (day) return { field, day };
  }
  return null;
}

export const stalePrices: Rule = {
  id: "freshness/stale-prices",
  description: "A page that states prices or fees must have been checked recently: warns after 60 days, fails after 90.",
  check(doc, ctx) {
    if (!hasPriceFacts(doc.text)) return;
    const { fields, freshness } = ctx.config;
    const checked = checkedDate(doc, fields);
    if (!checked) {
      ctx.report({
        message: `states prices but has no "${fields.checked}", "${fields.updated}" or "${fields.date}" date to show how old they are`,
      });
      return;
    }
    const age = ageInDays(checked.day, ctx.now);
    const line = doc.fieldLine(checked.field);
    const detail = `prices last checked ${checked.day} (${age} days ago): re-read the sources and set "${fields.checked}:" to the day you did`;
    if (age > freshness.errorAfterDays) ctx.report({ message: `${detail} (limit ${freshness.errorAfterDays} days)`, line });
    else if (age > freshness.warnAfterDays)
      ctx.report({ message: `${detail} (fails after ${freshness.errorAfterDays} days)`, line, severity: "warn" });
  },
};
