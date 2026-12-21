import { normalizeText, type FieldErrors, type ValidationResult } from "@/lib/auth/validation";
import { isValidAgeGroup, isValidUuid } from "@/lib/parent/validation";
import type { AgeGroup, BillingUnit, SlotType } from "@/types/parent";
import type { DocumentType } from "@/types/provider";

export const VALID_DOCUMENT_TYPES: readonly DocumentType[] = [
  "childcare_license",
  "government_id",
  "background_check",
  "first_aid_certification",
  "safety_inspection",
  "insurance_certificate",
  "other",
];

export const ALLOWED_DOCUMENT_MIMES: readonly string[] = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
];

export const ALLOWED_DOCUMENT_EXTENSIONS: Record<string, string[]> = {
  "application/pdf": [".pdf"],
  "image/jpeg": [".jpg", ".jpeg"],
  "image/png": [".png"],
  "image/webp": [".webp"],
};

export const MAX_DOCUMENT_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB (matches storage.buckets)

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const PHONE_PATTERN = /^\+?[0-9\s\-()]{7,20}$/;
const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const CURRENCY_PATTERN = /^[A-Z]{3}$/;

export function isValidDocumentType(v: string): v is DocumentType {
  return VALID_DOCUMENT_TYPES.includes(v as DocumentType);
}

export function validateDocumentFile(file: File | null): string | null {
  if (!file || file.size <= 0) {
    return "Please choose a valid file to upload.";
  }
  if (file.size > MAX_DOCUMENT_SIZE_BYTES) {
    return "File size must be 10 MB or smaller.";
  }
  if (!ALLOWED_DOCUMENT_MIMES.includes(file.type)) {
    return "Only PDF, JPEG, PNG, and WebP files are allowed.";
  }
  const lowerName = file.name.toLowerCase();
  const validExts = ALLOWED_DOCUMENT_EXTENSIONS[file.type] ?? [];
  if (!validExts.some((ext) => lowerName.endsWith(ext))) {
    return `File extension does not match MIME type (${validExts.join(", ")}).`;
  }
  return null;
}

export interface DaycareCenterInput {
  name: string;
  slug: string;
  description: string | null;
  addressLine1: string;
  addressLine2: string | null;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  contactPhone: string | null;
  contactEmail: string | null;
  is247: boolean;
  minAgeMonths: number;
  maxAgeMonths: number;
  totalCapacity: number;
  isPublished: boolean;
}

export function validateDaycareCenterInput(raw: {
  name: unknown;
  slug: unknown;
  description?: unknown;
  addressLine1: unknown;
  addressLine2?: unknown;
  city: unknown;
  state: unknown;
  postalCode: unknown;
  country?: unknown;
  contactPhone?: unknown;
  contactEmail?: unknown;
  is247?: unknown;
  minAgeMonths: unknown;
  maxAgeMonths: unknown;
  totalCapacity: unknown;
  isPublished?: unknown;
}): ValidationResult<DaycareCenterInput, string> {
  const name = normalizeText(raw.name);
  const slug = normalizeText(raw.slug).toLowerCase();
  const description = normalizeText(raw.description) || null;
  const addressLine1 = normalizeText(raw.addressLine1);
  const addressLine2 = normalizeText(raw.addressLine2) || null;
  const city = normalizeText(raw.city);
  const state = normalizeText(raw.state);
  const postalCode = normalizeText(raw.postalCode);
  const country = normalizeText(raw.country) || "US";
  const contactPhone = normalizeText(raw.contactPhone) || null;
  const contactEmail = normalizeText(raw.contactEmail) || null;
  const is247 = raw.is247 === true || raw.is247 === "on" || raw.is247 === "true";
  const isPublished =
    raw.isPublished === true || raw.isPublished === "on" || raw.isPublished === "true";

  const minAgeMonths = Number(raw.minAgeMonths);
  const maxAgeMonths = Number(raw.maxAgeMonths);
  const totalCapacity = Number(raw.totalCapacity);

  const fieldErrors: FieldErrors<string> = {};

  if (name.length < 2 || name.length > 150) {
    fieldErrors.name = "Center name must be between 2 and 150 characters.";
  }
  if (slug.length < 3 || slug.length > 120 || !SLUG_PATTERN.test(slug)) {
    fieldErrors.slug = "Slug must be 3–120 lowercase letters, numbers, or hyphens.";
  }
  if (description && description.length > 2000) {
    fieldErrors.description = "Description must be 2000 characters or fewer.";
  }
  if (addressLine1.length < 3 || addressLine1.length > 200) {
    fieldErrors.addressLine1 = "Street address must be between 3 and 200 characters.";
  }
  if (addressLine2 && addressLine2.length > 200) {
    fieldErrors.addressLine2 = "Address line 2 must be 200 characters or fewer.";
  }
  if (city.length < 2 || city.length > 100) {
    fieldErrors.city = "City must be between 2 and 100 characters.";
  }
  if (state.length < 2 || state.length > 100) {
    fieldErrors.state = "State / region must be between 2 and 100 characters.";
  }
  if (postalCode.length < 3 || postalCode.length > 20) {
    fieldErrors.postalCode = "Postal code must be between 3 and 20 characters.";
  }
  if (country.length < 2 || country.length > 60) {
    fieldErrors.country = "Country must be between 2 and 60 characters.";
  }
  if (contactPhone && !PHONE_PATTERN.test(contactPhone)) {
    fieldErrors.contactPhone = "Enter a valid phone number (7–20 characters).";
  }
  if (contactEmail && !EMAIL_PATTERN.test(contactEmail)) {
    fieldErrors.contactEmail = "Enter a valid contact email address.";
  }
  if (!Number.isInteger(minAgeMonths) || minAgeMonths < 0 || minAgeMonths > 216) {
    fieldErrors.minAgeMonths = "Minimum age must be between 0 and 216 months.";
  }
  if (
    !Number.isInteger(maxAgeMonths) ||
    maxAgeMonths < minAgeMonths ||
    maxAgeMonths > 216
  ) {
    fieldErrors.maxAgeMonths =
      "Maximum age must be between minimum age and 216 months.";
  }
  if (!Number.isInteger(totalCapacity) || totalCapacity < 1 || totalCapacity > 500) {
    fieldErrors.totalCapacity = "Capacity must be a whole number from 1 to 500.";
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      fieldErrors,
      message: "Please review the highlighted daycare center fields.",
    };
  }

  return {
    ok: true,
    data: {
      name,
      slug,
      description,
      addressLine1,
      addressLine2,
      city,
      state,
      postalCode,
      country,
      contactPhone,
      contactEmail,
      is247,
      minAgeMonths,
      maxAgeMonths,
      totalCapacity,
      isPublished,
    },
  };
}

export interface CaregiverInput {
  centerId: string;
  displayName: string;
  title: string;
  bio: string | null;
  yearsExperience: number;
  certifications: string[];
  languages: string[];
  isActive: boolean;
}

export function validateCaregiverInput(
  raw: {
    centerId?: unknown;
    displayName: unknown;
    title: unknown;
    bio?: unknown;
    yearsExperience: unknown;
    certifications?: unknown;
    languages?: unknown;
    isActive?: unknown;
  },
  requireCenterId: boolean,
): ValidationResult<CaregiverInput, string> {
  const centerId = normalizeText(raw.centerId);
  const displayName = normalizeText(raw.displayName);
  const title = normalizeText(raw.title) || "Childcare Specialist";
  const bio = normalizeText(raw.bio) || null;
  const yearsExperience = Number(raw.yearsExperience || 0);
  const isActive =
    raw.isActive === true || raw.isActive === "on" || raw.isActive === "true";

  const parseList = (v: unknown) =>
    normalizeText(v)
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 12);

  const certifications = parseList(raw.certifications);
  const rawLanguages = parseList(raw.languages);
  const languages = rawLanguages.length > 0 ? rawLanguages : ["English"];

  const fieldErrors: FieldErrors<string> = {};

  if (requireCenterId && !isValidUuid(centerId)) {
    fieldErrors.centerId = "Please select a daycare center.";
  }
  if (displayName.length < 2 || displayName.length > 100) {
    fieldErrors.displayName = "Display name must be between 2 and 100 characters.";
  }
  if (title.length < 2 || title.length > 100) {
    fieldErrors.title = "Title must be between 2 and 100 characters.";
  }
  if (bio && bio.length > 800) {
    fieldErrors.bio = "Bio must be 800 characters or fewer.";
  }
  if (!Number.isInteger(yearsExperience) || yearsExperience < 0 || yearsExperience > 60) {
    fieldErrors.yearsExperience = "Years of experience must be between 0 and 60.";
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      fieldErrors,
      message: "Please review the highlighted caregiver fields.",
    };
  }

  return {
    ok: true,
    data: {
      centerId,
      displayName,
      title,
      bio,
      yearsExperience,
      certifications,
      languages,
      isActive,
    },
  };
}

export interface PricingPlanInput {
  centerId: string;
  name: string;
  billingUnit: BillingUnit;
  priceCents: number;
  currency: string;
  ageGroup: AgeGroup | null;
  includedHoursPerMonth: number | null;
  isActive: boolean;
}

export function validatePricingPlanInput(raw: {
  centerId: unknown;
  name: unknown;
  billingUnit: unknown;
  priceAmount: unknown;
  currency?: unknown;
  ageGroup?: unknown;
  includedHoursPerMonth?: unknown;
  isActive?: unknown;
}): ValidationResult<PricingPlanInput, string> {
  const centerId = normalizeText(raw.centerId);
  const name = normalizeText(raw.name);
  const billingUnit = normalizeText(raw.billingUnit);
  const priceAmount = Number(raw.priceAmount);
  const currency = (normalizeText(raw.currency) || "USD").toUpperCase();
  const rawAge = normalizeText(raw.ageGroup);
  const rawHours = normalizeText(raw.includedHoursPerMonth);
  const isActive =
    raw.isActive === true || raw.isActive === "on" || raw.isActive === "true";

  const fieldErrors: FieldErrors<string> = {};

  if (!isValidUuid(centerId)) fieldErrors.centerId = "Please select a daycare center.";
  if (name.length < 2 || name.length > 100) {
    fieldErrors.name = "Plan name must be between 2 and 100 characters.";
  }
  if (billingUnit !== "hourly" && billingUnit !== "daily" && billingUnit !== "monthly") {
    fieldErrors.billingUnit = "Select hourly, daily, or monthly billing.";
  }
  if (!Number.isFinite(priceAmount) || priceAmount <= 0 || priceAmount > 100000) {
    fieldErrors.priceAmount = "Enter a valid positive price.";
  }
  if (!CURRENCY_PATTERN.test(currency)) {
    fieldErrors.currency = "Currency must be a 3-letter ISO code (e.g., USD).";
  }

  let ageGroup: AgeGroup | null = null;
  if (rawAge) {
    if (!isValidAgeGroup(rawAge)) {
      fieldErrors.ageGroup = "Select a valid age group.";
    } else {
      ageGroup = rawAge;
    }
  }

  let includedHoursPerMonth: number | null = null;
  if (rawHours) {
    const hrs = Number(rawHours);
    if (billingUnit !== "monthly") {
      fieldErrors.includedHoursPerMonth =
        "Included monthly hours apply only to monthly plans.";
    } else if (!Number.isInteger(hrs) || hrs <= 0 || hrs > 744) {
      fieldErrors.includedHoursPerMonth =
        "Included hours must be a whole number from 1 to 744.";
    } else {
      includedHoursPerMonth = hrs;
    }
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      fieldErrors,
      message: "Please review the pricing plan fields.",
    };
  }

  return {
    ok: true,
    data: {
      centerId,
      name,
      billingUnit: billingUnit as BillingUnit,
      priceCents: Math.round(priceAmount * 100),
      currency,
      ageGroup,
      includedHoursPerMonth,
      isActive,
    },
  };
}

export interface AvailabilitySlotInput {
  centerId: string;
  slotType: SlotType;
  startsAt: string;
  endsAt: string;
  capacity: number;
  isActive: boolean;
}

export function validateAvailabilitySlotInput(raw: {
  centerId: unknown;
  slotType: unknown;
  startsAt: unknown;
  endsAt: unknown;
  capacity: unknown;
  isActive?: unknown;
}): ValidationResult<AvailabilitySlotInput, string> {
  const centerId = normalizeText(raw.centerId);
  const slotType = normalizeText(raw.slotType);
  const rawStart = normalizeText(raw.startsAt);
  const rawEnd = normalizeText(raw.endsAt);
  const capacity = Number(raw.capacity);
  const isActive =
    raw.isActive === true || raw.isActive === "on" || raw.isActive === "true";

  const fieldErrors: FieldErrors<string> = {};

  if (!isValidUuid(centerId)) fieldErrors.centerId = "Please select a daycare center.";
  if (slotType !== "hourly" && slotType !== "daily") {
    fieldErrors.slotType = "Slot type must be hourly or daily.";
  }

  const start = new Date(rawStart);
  const end = new Date(rawEnd);
  if (Number.isNaN(start.getTime())) {
    fieldErrors.startsAt = "Please select a valid start date and time.";
  }
  if (Number.isNaN(end.getTime())) {
    fieldErrors.endsAt = "Please select a valid end date and time.";
  }
  if (!Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime()) && end <= start) {
    fieldErrors.endsAt = "End time must be after start time.";
  }
  if (!Number.isNaN(start.getTime()) && start.getTime() <= Date.now()) {
    fieldErrors.startsAt = "Slot start time must be in the future.";
  }
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 500) {
    fieldErrors.capacity = "Capacity must be a whole number from 1 to 500.";
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      fieldErrors,
      message: "Please review the availability slot details.",
    };
  }

  return {
    ok: true,
    data: {
      centerId,
      slotType: slotType as SlotType,
      startsAt: start.toISOString(),
      endsAt: end.toISOString(),
      capacity,
      isActive,
    },
  };
}
