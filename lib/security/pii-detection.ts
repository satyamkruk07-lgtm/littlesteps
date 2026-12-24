/**
 * Supplementary server-side PII & sensitive family detail detector for public
 * free-text fields (`daycare_centers.description`, `caregivers.bio`,
 * `reviews.comment`).
 *
 * Security notes:
 * - Regex/heuristic detection is strictly a supplementary defense-in-depth layer
 *   and must NEVER be treated as a guarantee of complete PII removal; Admin
 *   pre-publication moderation remains authoritative.
 * - Never log or echo back matched text, raw values, or user content in errors.
 */

export type DetectedPiiCategory =
  | "email"
  | "phone"
  | "street_address"
  | "social_handle"
  | "child_identifying_info";

export interface PiiScanResult {
  hasPotentialPii: boolean;
  categories: DetectedPiiCategory[];
}

export const GENERIC_PUBLIC_TEXT_PII_ERROR =
  "For privacy and child safety, do not include email addresses, phone numbers, street addresses, social handles, or child-identifying personal details in public text.";

const EMAIL_REGEX = /\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/i;

// Matches formatted phone numbers (7+ digits with separators or leading +),
// while avoiding common harmless spans like "24x7", "12-36 months", or "2026".
const PHONE_REGEX =
  /(?:(?:\+|00)\d{1,3}[\s.-]?)?(?:\(\d{3}\)|\b\d{3})[\s.-]?\d{3}[\s.-]?\d{4}\b|\+\d{1,3}[\s.-]?\d{6,14}\b|\b\d{5}[\s.-]\d{5}\b/;

const STREET_ADDRESS_REGEX =
  /\b\d{1,5}\s+(?:[a-z0-9.'-]+\s+){1,4}(?:street|st\.?|avenue|ave\.?|road|rd\.?|boulevard|blvd\.?|lane|ln\.?|drive|dr\.?|court|ct\.?|parkway|pkwy\.?|circle|cir\.?)\b/i;

const ADDRESS_PHRASE_REGEX =
  /\b(?:home\s+address|street\s+address|lives\s+at|apartment\s*#?\s*\d+|apt\.?\s*#?\s*\d+|zip\s+code\s*[:#]?\s*\d{5}|pin\s+code\s*[:#]?\s*\d{6})\b/i;

const SOCIAL_HANDLE_REGEX =
  /(?:^|\s)@[a-z0-9_]{3,30}\b|\b(?:whatsapp|telegram|signal|snapchat|instagram|dm\s+me|text\s+me|call\s+me\s+at)\b/i;

const CHILD_FULL_NAME_PHRASE_REGEX =
  /\b(?:[Mm]y|[Oo]ur)\s+(?:[Ss]on|[Dd]aughter|[Cc]hild|[Kk]id|[Tt]oddler|[Ii]nfant|[Bb]aby)\s+[A-Z][a-z]{1,30}\s+[A-Z][a-z]{1,30}\b/;

const SENSITIVE_ID_OR_FAMILY_REGEX =
  /\b(?:date\s+of\s+birth|dob\s*[:=]?\s*\d+|born\s+on\s+\d+|ssn|\d{3}-\d{2}-\d{4}|aadhaar|passport\s*(?:number|no\.?|#)|medical\s+(?:record|diagnosis)|diagnosed\s+with|takes\s+medication)\b/i;

/**
 * Inspects a candidate public free-text string for common PII patterns.
 * Does not mutate, log, or return matched substrings.
 */
export function scanPublicTextForPii(rawText: string | null | undefined): PiiScanResult {
  if (!rawText) {
    return { hasPotentialPii: false, categories: [] };
  }

  const text = rawText.trim();
  if (!text) {
    return { hasPotentialPii: false, categories: [] };
  }

  const categories: DetectedPiiCategory[] = [];

  if (EMAIL_REGEX.test(text)) {
    categories.push("email");
  }
  if (PHONE_REGEX.test(text)) {
    categories.push("phone");
  }
  if (STREET_ADDRESS_REGEX.test(text) || ADDRESS_PHRASE_REGEX.test(text)) {
    categories.push("street_address");
  }
  if (SOCIAL_HANDLE_REGEX.test(text)) {
    categories.push("social_handle");
  }
  if (
    CHILD_FULL_NAME_PHRASE_REGEX.test(text) ||
    SENSITIVE_ID_OR_FAMILY_REGEX.test(text)
  ) {
    categories.push("child_identifying_info");
  }

  return {
    hasPotentialPii: categories.length > 0,
    categories,
  };
}
