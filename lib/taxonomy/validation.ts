import { normalizeText, type FieldErrors, type ValidationResult } from "@/lib/auth/validation";

export interface ServiceCategoryRecord {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  is_active?: boolean;
  display_order: number;
  center_count?: number;
}

export interface AgeGroupRecord {
  id: string;
  slug: string;
  name: string;
  min_age_months: number;
  max_age_months: number;
  is_active?: boolean;
  display_order: number;
}

export const DEFAULT_FALLBACK_CATEGORIES: ServiceCategoryRecord[] = [
  { id: "fallback-daycare", slug: "daycare", name: "Daycare", description: null, is_active: true, display_order: 1 },
  { id: "fallback-creche", slug: "creche", name: "Crèche", description: null, is_active: true, display_order: 2 },
  { id: "fallback-babysitting", slug: "babysitting", name: "Babysitting", description: null, is_active: true, display_order: 3 },
  { id: "fallback-night", slug: "night-care", name: "Night Care", description: null, is_active: true, display_order: 4 },
  { id: "fallback-emergency", slug: "emergency-care", name: "Emergency Care", description: null, is_active: true, display_order: 5 },
];

export const DEFAULT_FALLBACK_AGE_GROUPS: AgeGroupRecord[] = [
  { id: "fallback-infant", slug: "infant", name: "Infant", min_age_months: 0, max_age_months: 11, is_active: true, display_order: 1 },
  { id: "fallback-toddler", slug: "toddler", name: "Toddler", min_age_months: 12, max_age_months: 35, is_active: true, display_order: 2 },
  { id: "fallback-preschool", slug: "preschool", name: "Preschool", min_age_months: 36, max_age_months: 59, is_active: true, display_order: 3 },
  { id: "fallback-school", slug: "school_age", name: "School Age", min_age_months: 60, max_age_months: 144, is_active: true, display_order: 4 },
];

const CAT_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const AGE_SLUG_PATTERN = /^[a-z0-9_]+$/;

export function validateServiceCategoryInput(raw: {
  id?: unknown;
  slug?: unknown;
  name: unknown;
  description?: unknown;
  displayOrder?: unknown;
  isActive?: unknown;
}): ValidationResult<
  {
    id: string | null;
    slug: string;
    name: string;
    description: string | null;
    displayOrder: number;
    isActive: boolean;
  },
  string
> {
  const id = normalizeText(raw.id) || null;
  const name = normalizeText(raw.name);
  const rawSlug = normalizeText(raw.slug).toLowerCase();
  const slug =
    rawSlug ||
    name
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, "")
      .replace(/\s+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "");
  const description = normalizeText(raw.description) || null;
  const displayOrder = raw.displayOrder !== undefined && raw.displayOrder !== ""
    ? Number(raw.displayOrder)
    : 0;
  const isActive =
    raw.isActive === undefined
      ? true
      : raw.isActive === true || raw.isActive === "on" || raw.isActive === "true";

  const fieldErrors: FieldErrors<string> = {};
  if (!id && (slug.length < 2 || slug.length > 60 || !CAT_SLUG_PATTERN.test(slug))) {
    fieldErrors.slug = "Category slug must be 2–60 lowercase letters, numbers, or hyphens.";
  }
  if (name.length < 2 || name.length > 80) {
    fieldErrors.name = "Category name must be between 2 and 80 characters.";
  }
  if (description && description.length > 300) {
    fieldErrors.description = "Description must be 300 characters or fewer.";
  }
  if (!Number.isInteger(displayOrder) || displayOrder < 0 || displayOrder > 1000) {
    fieldErrors.displayOrder = "Display order must be a non-negative whole number.";
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      fieldErrors,
      message: "Please review the highlighted service category fields.",
    };
  }

  return {
    ok: true,
    data: { id, slug, name, description, displayOrder, isActive },
  };
}

export function validateAgeGroupInput(raw: {
  id?: unknown;
  slug?: unknown;
  name: unknown;
  minAgeMonths: unknown;
  maxAgeMonths: unknown;
  displayOrder?: unknown;
  isActive?: unknown;
}): ValidationResult<
  {
    id: string | null;
    slug: string;
    name: string;
    minAgeMonths: number;
    maxAgeMonths: number;
    displayOrder: number;
    isActive: boolean;
  },
  string
> {
  const id = normalizeText(raw.id) || null;
  const name = normalizeText(raw.name);
  const rawSlug = normalizeText(raw.slug).toLowerCase();
  const slug =
    rawSlug ||
    name
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, "_")
      .replace(/^_+|_+$/g, "");
  const minAgeMonths = Number(raw.minAgeMonths);
  const maxAgeMonths = Number(raw.maxAgeMonths);
  const displayOrder = raw.displayOrder !== undefined && raw.displayOrder !== ""
    ? Number(raw.displayOrder)
    : 0;
  const isActive =
    raw.isActive === undefined
      ? true
      : raw.isActive === true || raw.isActive === "on" || raw.isActive === "true";

  const fieldErrors: FieldErrors<string> = {};
  if (!id && (slug.length < 2 || slug.length > 60 || !AGE_SLUG_PATTERN.test(slug))) {
    fieldErrors.slug = "Age group slug must be 2–60 lowercase letters, numbers, or underscores.";
  }
  if (name.length < 2 || name.length > 80) {
    fieldErrors.name = "Age group name must be between 2 and 80 characters.";
  }
  if (!Number.isInteger(minAgeMonths) || minAgeMonths < 0 || minAgeMonths > 216) {
    fieldErrors.minAgeMonths = "Minimum age must be 0 to 216 months.";
  }
  if (
    !Number.isInteger(maxAgeMonths) ||
    maxAgeMonths < minAgeMonths ||
    maxAgeMonths > 216
  ) {
    fieldErrors.maxAgeMonths = "Maximum age must be between minimum age and 216 months.";
  }
  if (!Number.isInteger(displayOrder) || displayOrder < 0 || displayOrder > 1000) {
    fieldErrors.displayOrder = "Display order must be a non-negative whole number.";
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      fieldErrors,
      message: "Please review the highlighted age group fields.",
    };
  }

  return {
    ok: true,
    data: {
      id,
      slug,
      name,
      minAgeMonths,
      maxAgeMonths,
      displayOrder,
      isActive,
    },
  };
}

export function hasActiveAgeGroupOverlap(
  candidate: {
    id?: string | null;
    minAgeMonths: number;
    maxAgeMonths: number;
    isActive: boolean;
  },
  existingGroups: readonly AgeGroupRecord[],
): boolean {
  if (!candidate.isActive) return false;
  return existingGroups.some((existing) => {
    if (existing.is_active === false) return false;
    if (candidate.id && existing.id === candidate.id) return false;
    return (
      existing.min_age_months <= candidate.maxAgeMonths &&
      candidate.minAgeMonths <= existing.max_age_months
    );
  });
}
