import type { Rule } from "../types.js";
import { dateValue } from "./freshness.js";

export const validFrontmatter: Rule = {
  id: "frontmatter/valid",
  description: "The front matter must be readable: YAML between --- lines or TOML between +++ lines.",
  check(doc, ctx) {
    if (doc.frontmatterError)
      ctx.report({ message: `cannot read front matter: ${doc.frontmatterError.message}`, line: doc.frontmatterError.line });
  },
};

export const requiredFields: Rule = {
  id: "frontmatter/required",
  description: "Required front matter fields (title, description and date by default) must be present and not empty.",
  check(doc, ctx) {
    if (doc.frontmatterError) return;
    for (const field of ctx.config.requiredFields) {
      const value = doc.data[field];
      const empty =
        value === undefined ||
        value === null ||
        (typeof value === "string" && !value.trim()) ||
        (Array.isArray(value) && value.length === 0);
      if (empty) ctx.report({ message: `front matter needs "${field}"`, line: doc.fieldLine(field) });
    }
  },
};

export const knownFormat: Rule = {
  id: "frontmatter/format",
  description: "The format field must name a format defined in the config.",
  check(doc, ctx) {
    if (ctx.config.formats[doc.format]) return;
    ctx.report({
      message: `unknown format "${doc.format}": use one of ${Object.keys(ctx.config.formats).join(", ")}, or define it under "formats"`,
      line: doc.fieldLine(ctx.config.fields.format),
    });
  },
};

export const validDates: Rule = {
  id: "frontmatter/dates",
  description: "Dates must be real YYYY-MM-DD days, not in the future, and updated cannot be before date.",
  check(doc, ctx) {
    const { date, updated, checked } = ctx.config.fields;
    const today = ctx.now.toISOString().slice(0, 10);
    const days: Record<string, string> = {};
    for (const field of [date, updated, checked]) {
      const value = doc.data[field];
      if (value === undefined || value === null) continue;
      const day = dateValue(value);
      if (!day) {
        ctx.report({
          message: `"${field}" must be a real date written YYYY-MM-DD (got ${JSON.stringify(value)})`,
          line: doc.fieldLine(field),
        });
        continue;
      }
      days[field] = day;
      if (day > today) ctx.report({ message: `"${field}" is in the future (${day})`, line: doc.fieldLine(field) });
    }
    const published = days[date];
    const changed = days[updated];
    if (published && changed && changed < published) {
      ctx.report({ message: `"${updated}" (${changed}) is before "${date}" (${published})`, line: doc.fieldLine(updated) });
    }
  },
};

export const descriptionLength: Rule = {
  id: "frontmatter/description-length",
  description: "The description should be one or two sentences: 50 to 160 characters by default.",
  severity: "warn",
  check(doc, ctx) {
    const field = ctx.config.fields.description;
    const value = doc.data[field];
    if (typeof value !== "string" || !value.trim()) return;
    const length = [...value.trim().replace(/\s+/g, " ")].length;
    const { minLength, maxLength } = ctx.config.description;
    if (length < minLength) {
      ctx.report({
        message: `"${field}" is ${length} characters: too short to say what the page covers (at least ${minLength})`,
        line: doc.fieldLine(field),
      });
    } else if (length > maxLength) {
      ctx.report({
        message: `"${field}" is ${length} characters: too long for a search snippet (at most ${maxLength})`,
        line: doc.fieldLine(field),
      });
    }
  },
};
