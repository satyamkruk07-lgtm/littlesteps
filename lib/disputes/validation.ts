import { normalizeText, type FieldErrors, type ValidationResult } from "@/lib/auth/validation";
import { isValidUuid } from "@/lib/parent/validation";

export type DisputeCategory =
  | "booking_issue"
  | "service_quality"
  | "attendance_issue"
  | "refund_payment"
  | "caregiver_concern"
  | "safety_concern"
  | "other";

export type DisputePriority = "normal" | "high" | "urgent";

export type DisputeStatus =
  | "opened"
  | "under_review"
  | "waiting_for_response"
  | "resolved"
  | "rejected"
  | "closed";

export const DISPUTE_CATEGORY_LABELS: Record<DisputeCategory, string> = {
  booking_issue: "Booking Issue",
  service_quality: "Service Quality",
  attendance_issue: "Attendance Issue",
  refund_payment: "Demo Payment / Fee Concern",
  caregiver_concern: "Caregiver Concern",
  safety_concern: "Safety Concern (High Priority)",
  other: "Other",
};

export const DISPUTE_STATUS_LABELS: Record<DisputeStatus, string> = {
  opened: "Opened",
  under_review: "Under Review",
  waiting_for_response: "Waiting for Response",
  resolved: "Resolved",
  rejected: "Rejected",
  closed: "Closed",
};

export const DISPUTE_SAFETY_EMERGENCY_GUIDANCE =
  "Important Safety Notice: If a child faces immediate physical danger or a medical emergency, contact local emergency services (e.g. 112 / 911) immediately. Little Steps escalates safety complaints to platform administrators with elevated priority, but does not dispatch real-time emergency responders.";

export const VALID_DISPUTE_CATEGORIES = Object.keys(
  DISPUTE_CATEGORY_LABELS,
) as DisputeCategory[];

export const VALID_DISPUTE_STATUSES = Object.keys(
  DISPUTE_STATUS_LABELS,
) as DisputeStatus[];

export interface DisputeRecord {
  id: string;
  booking_id: string;
  parent_id: string;
  center_id: string;
  category: DisputeCategory;
  priority: DisputePriority;
  status: DisputeStatus;
  subject: string;
  description: string;
  resolution_summary: string | null;
  resolved_by: string | null;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
  center_name?: string | null;
}

export interface DisputeMessageRecord {
  id: string;
  dispute_id: string;
  sender_id: string;
  sender_role: "parent" | "provider" | "admin";
  is_internal_admin_note: boolean;
  message: string;
  created_at: string;
}

export interface DisputeAuditLogRecord {
  id: string;
  dispute_id: string;
  actor_id: string | null;
  actor_role: "parent" | "provider" | "admin";
  previous_status: string | null;
  new_status: string;
  action_summary: string;
  created_at: string;
}

export function isValidDisputeCategory(v: string): v is DisputeCategory {
  return VALID_DISPUTE_CATEGORIES.includes(v as DisputeCategory);
}

export function isValidDisputeStatus(v: string): v is DisputeStatus {
  return VALID_DISPUTE_STATUSES.includes(v as DisputeStatus);
}

export function validateCreateDisputeInput(raw: {
  bookingId: unknown;
  category: unknown;
  subject: unknown;
  description: unknown;
}): ValidationResult<
  {
    bookingId: string;
    category: DisputeCategory;
    subject: string;
    description: string;
  },
  "bookingId" | "category" | "subject" | "description"
> {
  const bookingId = normalizeText(raw.bookingId);
  const category = normalizeText(raw.category);
  const subject = normalizeText(raw.subject);
  const description = normalizeText(raw.description);

  const fieldErrors: FieldErrors<"bookingId" | "category" | "subject" | "description"> =
    {};

  if (!isValidUuid(bookingId)) fieldErrors.bookingId = "Please select an eligible booking.";
  if (!isValidDisputeCategory(category)) fieldErrors.category = "Select a valid dispute category.";
  if (subject.length < 3 || subject.length > 140) {
    fieldErrors.subject = "Subject must be between 3 and 140 characters.";
  }
  if (description.length < 10 || description.length > 2000) {
    fieldErrors.description = "Description must be between 10 and 2000 characters.";
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      fieldErrors,
      message: "Please review the highlighted dispute fields.",
    };
  }

  return {
    ok: true,
    data: {
      bookingId,
      category: category as DisputeCategory,
      subject,
      description,
    },
  };
}

export function validateDisputeMessageInput(rawMessage: unknown): string | null {
  const msg = normalizeText(rawMessage);
  if (msg.length < 1 || msg.length > 1500) {
    return "Response message must be between 1 and 1500 characters.";
  }
  return null;
}

export function canTransitionDisputeStatus(
  current: DisputeStatus,
  next: DisputeStatus,
): boolean {
  if (current === "closed" && next !== "closed") return false;
  return isValidDisputeStatus(next);
}
