import type { Rule } from "../types.js";
import { unlistedCode } from "./codes.js";
import { minWords, ownWork } from "./depth.js";
import { nearDuplicate } from "./duplicates.js";
import { stalePrices } from "./freshness.js";
import { descriptionLength, knownFormat, requiredFields, validDates, validFrontmatter } from "./frontmatter.js";
import { stockPhrases } from "./phrases.js";
import { httpsOnly, minSources, noForums, primaryRequired } from "./sources.js";
import { bylineInBody, templateSlug } from "./structure.js";
import { firstHandClaim, firstPersonOpinion, reviewClaim } from "./voice.js";

/** Every built-in rule, in the order they are documented. */
export const builtinRules: readonly Rule[] = [
  minSources,
  httpsOnly,
  noForums,
  primaryRequired,
  minWords,
  ownWork,
  stockPhrases,
  firstHandClaim,
  firstPersonOpinion,
  reviewClaim,
  stalePrices,
  nearDuplicate,
  unlistedCode,
  templateSlug,
  bylineInBody,
  validFrontmatter,
  requiredFields,
  knownFormat,
  validDates,
  descriptionLength,
];
