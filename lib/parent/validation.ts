import { normalizeText, type FieldErrors, type ValidationResult } from "@/lib/auth/validation";
import { validateAvatarUrlStrict } from "@/lib/security/avatar-url";
import {
  GENERIC_PUBLIC_TEXT_PII_ERROR,
  scanPublicTextForPii,
} from "@/lib/security/pii-detection";
import type { AgeGroup, BookingType } from "@/types/parent";

export const VALID_AGE_GROUPS: readonly AgeGroup[] = [
  "infant",
  "toddler",
  "preschool",
  "school_age",
];

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}

export function isValidAgeGroup(value: string): value is AgeGroup {
  return VALID_AGE_GROUPS.includes(value as AgeGroup);
}

export interface ParentProfileExtendedInput {
  fullName: string;
  phone: string | null;
  city: string | null;
  avatarUrl: string | null;
}

const PHONE_PATTERN = /^\+?[0-9\s\-()]{7,20}$/;

export function validateAvatarUrl(raw: string): string | null {
  return validateAvatarUrlStrict(raw);
}

export function validateParentProfileExtended(raw: {
  fullName: unknown;
  phone: unknown;
  city: unknown;
  avatarUrl?: unknown;
}): ValidationResult<
  ParentProfileExtendedInput,
  "fullName" | "phone" | "city" | "avatarUrl"
> {
  const fullName = normalizeText(raw.fullName);
  const rawPhone = normalizeText(raw.phone);
  const rawCity = normalizeText(raw.city);
  const rawAvatar = normalizeText(raw.avatarUrl);

  const fieldErrors: FieldErrors<"fullName" | "phone" | "city" | "avatarUrl"> =
    {};

  if (fullName.length < 2 || fullName.length > 120) {
    fieldErrors.fullName = "Full name must be between 2 and 120 characters.";
  }

  if (rawPhone && !PHONE_PATTERN.test(rawPhone)) {
    fieldErrors.phone =
      "Phone number must be 7 to 20 characters using digits, spaces, +, -, or parentheses.";
  }

  if (rawCity && (rawCity.length < 1 || rawCity.length > 100)) {
    fieldErrors.city = "City must be between 1 and 100 characters.";
  }

  if (rawAvatar) {
    const avatarErr = validateAvatarUrl(rawAvatar);
    if (avatarErr) fieldErrors.avatarUrl = avatarErr;
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      fieldErrors,
      message: "Please review the highlighted profile fields.",
    };
  }

  return {
    ok: true,
    data: {
      fullName,
      phone: rawPhone || null,
      city: rawCity || null,
      avatarUrl: rawAvatar || null,
    },
  };
}

export interface ChildInput {
  firstName: string;
  ageGroup: AgeGroup;
}

export function validateChildInput(raw: {
  firstName: unknown;
  ageGroup: unknown;
}): ValidationResult<ChildInput, "firstName" | "ageGroup"> {
  const firstName = normalizeText(raw.firstName);
  const rawAgeGroup = normalizeText(raw.ageGroup);

  const fieldErrors: FieldErrors<"firstName" | "ageGroup"> = {};

  if (firstName.length < 1 || firstName.length > 60) {
    fieldErrors.firstName = "First name must be between 1 and 60 characters.";
  }

  if (!isValidAgeGroup(rawAgeGroup)) {
    fieldErrors.ageGroup = "Please choose a valid age group.";
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      fieldErrors,
      message: "Please complete the required child details.",
    };
  }

  return {
    ok: true,
    data: {
      firstName,
      ageGroup: rawAgeGroup as AgeGroup,
    },
  };
}

export interface CreateBookingInput {
  centerId: string;
  childId: string;
  pricingPlanId: string;
  bookingType: BookingType;
  slotId: string | null;
  subscriptionId: string | null;
  startsAt: string | null;
  endsAt: string | null;
  parentNotes: string | null;
}

export function validateCreateBookingInput(raw: {
  centerId: unknown;
  childId: unknown;
  pricingPlanId: unknown;
  bookingType: unknown;
  slotId?: unknown;
  subscriptionId?: unknown;
  startsAt?: unknown;
  endsAt?: unknown;
  parentNotes?: unknown;
}): ValidationResult<
  CreateBookingInput,
  | "centerId"
  | "childId"
  | "pricingPlanId"
  | "bookingType"
  | "slotId"
  | "subscriptionId"
  | "parentNotes"
> {
  const centerId = normalizeText(raw.centerId);
  const childId = normalizeText(raw.childId);
  const pricingPlanId = normalizeText(raw.pricingPlanId);
  const bookingType = normalizeText(raw.bookingType);
  const slotId = normalizeText(raw.slotId) || null;
  const subscriptionId = normalizeText(raw.subscriptionId) || null;
  const rawStartsAt = normalizeText(raw.startsAt) || null;
  const rawEndsAt = normalizeText(raw.endsAt) || null;
  const parentNotes = normalizeText(raw.parentNotes) || null;

  let startsAt: string | null = null;
  let endsAt: string | null = null;

  const fieldErrors: FieldErrors<
    | "centerId"
    | "childId"
    | "pricingPlanId"
    | "bookingType"
    | "slotId"
    | "subscriptionId"
    | "parentNotes"
  > = {};

  if (!isValidUuid(centerId)) fieldErrors.centerId = "Please select a daycare center.";
  if (!isValidUuid(childId)) fieldErrors.childId = "Please select a child profile.";
  if (!isValidUuid(pricingPlanId)) fieldErrors.pricingPlanId = "Please select a pricing plan.";

  if (bookingType !== "hourly" && bookingType !== "daily" && bookingType !== "monthly") {
    fieldErrors.bookingType = "Invalid booking type selected.";
  } else if (bookingType === "monthly") {
    if (!subscriptionId || !isValidUuid(subscriptionId)) {
      fieldErrors.subscriptionId = "Select an active monthly subscription to book monthly care.";
    }
    if (slotId) {
      if (!isValidUuid(slotId)) {
        fieldErrors.slotId = "Invalid time slot selection.";
      }
    } else if (!rawStartsAt || !rawEndsAt) {
      fieldErrors.slotId = "Select a time slot or start/end care window.";
    } else {
      const parsedStart = new Date(rawStartsAt);
      const parsedEnd = new Date(rawEndsAt);
      if (Number.isNaN(parsedStart.getTime()) || Number.isNaN(parsedEnd.getTime())) {
        fieldErrors.slotId = "Enter a valid start and end date/time.";
      } else if (parsedEnd <= parsedStart) {
        fieldErrors.slotId = "End time must be after start time.";
      } else {
        startsAt = parsedStart.toISOString();
        endsAt = parsedEnd.toISOString();
      }
    }
  } else {
    if (!slotId || !isValidUuid(slotId)) {
      fieldErrors.slotId = "Please select an available time slot.";
    }
  }

  if (parentNotes && parentNotes.length > 300) {
    fieldErrors.parentNotes = "Notes must be 300 characters or fewer.";
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      fieldErrors,
      message: "Please review your booking request details.",
    };
  }

  return {
    ok: true,
    data: {
      centerId,
      childId,
      pricingPlanId,
      bookingType: bookingType as BookingType,
      slotId,
      subscriptionId,
      startsAt,
      endsAt,
      parentNotes,
    },
  };
}

export interface CreateSubscriptionInput {
  centerId: string;
  childId: string;
  pricingPlanId: string;
  periodStart: string;
}

export function validateCreateSubscriptionInput(raw: {
  centerId: unknown;
  childId: unknown;
  pricingPlanId: unknown;
  periodStart: unknown;
}): ValidationResult<
  CreateSubscriptionInput,
  "centerId" | "childId" | "pricingPlanId" | "periodStart"
> {
  const centerId = normalizeText(raw.centerId);
  const childId = normalizeText(raw.childId);
  const pricingPlanId = normalizeText(raw.pricingPlanId);
  const rawStart = normalizeText(raw.periodStart);

  const fieldErrors: FieldErrors<
    "centerId" | "childId" | "pricingPlanId" | "periodStart"
  > = {};

  if (!isValidUuid(centerId)) fieldErrors.centerId = "Please select a daycare center.";
  if (!isValidUuid(childId)) fieldErrors.childId = "Please select a child profile.";
  if (!isValidUuid(pricingPlanId)) fieldErrors.pricingPlanId = "Please select a monthly plan.";

  const parsedDate = rawStart ? new Date(rawStart) : new Date(Date.now() + 60 * 60 * 1000);
  if (Number.isNaN(parsedDate.getTime())) {
    fieldErrors.periodStart = "Please select a valid start date.";
  } else {
    const minDate = Date.now() - 5 * 60 * 1000;
    const maxDate = Date.now() + 90 * 24 * 60 * 60 * 1000;
    if (parsedDate.getTime() < minDate || parsedDate.getTime() > maxDate) {
      fieldErrors.periodStart =
        "Start date must be within the next 90 days (and not in the past).";
    }
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      fieldErrors,
      message: "Please review your subscription request fields.",
    };
  }

  return {
    ok: true,
    data: {
      centerId,
      childId,
      pricingPlanId,
      periodStart: parsedDate.toISOString(),
    },
  };
}

export interface ReviewInput {
  bookingId?: string;
  centerId?: string;
  rating: number;
  comment: string | null;
}

export function validateReviewInput(raw: {
  bookingId?: unknown;
  centerId?: unknown;
  rating: unknown;
  comment: unknown;
  requireRefs: boolean;
}): ValidationResult<ReviewInput, "bookingId" | "centerId" | "rating" | "comment"> {
  const bookingId = normalizeText(raw.bookingId);
  const centerId = normalizeText(raw.centerId);
  const ratingNum = Number(raw.rating);
  const comment = normalizeText(raw.comment) || null;

  const fieldErrors: FieldErrors<"bookingId" | "centerId" | "rating" | "comment"> =
    {};

  if (raw.requireRefs) {
    if (!isValidUuid(bookingId)) fieldErrors.bookingId = "Please choose a completed booking.";
    if (!isValidUuid(centerId)) fieldErrors.centerId = "Missing daycare center reference.";
  }

  if (!Number.isInteger(ratingNum) || ratingNum < 1 || ratingNum > 5) {
    fieldErrors.rating = "Please select a rating between 1 and 5 stars.";
  }

  if (comment && comment.length > 1500) {
    fieldErrors.comment = "Review comment must be 1500 characters or fewer.";
  } else if (comment && scanPublicTextForPii(comment).hasPotentialPii) {
    fieldErrors.comment = GENERIC_PUBLIC_TEXT_PII_ERROR;
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      fieldErrors,
      message: "Please review your rating and comment.",
    };
  }

  return {
    ok: true,
    data: {
      bookingId: bookingId || undefined,
      centerId: centerId || undefined,
      rating: ratingNum,
      comment,
    },
  };
}
