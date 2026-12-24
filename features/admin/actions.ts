"use server";

import { revalidatePath } from "next/cache";
import { getRequestOrigin } from "@/lib/auth/origin";
import { assertActionRole } from "@/lib/auth/require-role";
import { isValidUuid } from "@/lib/parent/validation";
import { validatePricingPlanInput } from "@/lib/provider/validation";
import { isValidParentApprovalStatus } from "@/lib/auth/parent-approval";
import { formatAdminKpiCsv } from "@/lib/admin/analytics-core";
import { getAdminKpiAnalyticsData } from "@/features/admin/queries";
import { isValidCertificationStatus } from "@/lib/provider/certification";
import { recordSignedUrlAudit } from "@/lib/security/audit-log";
import { checkRateLimit } from "@/lib/security/rate-limit";
import type { VerificationStatus } from "@/types/auth";
import type {
  BookingStatus,
  NotificationType,
  Phase1PaymentStatus,
  SubscriptionStatus,
} from "@/types/parent";
import type { ParentContactResult } from "@/types/provider";

export interface AdminActionState {
  status: "idle" | "success" | "error";
  message?: string;
}

const VALID_VERIFICATION_STATUSES: readonly VerificationStatus[] = [
  "pending",
  "under_review",
  "approved",
  "rejected",
  "suspended",
];

const VALID_NOTIFICATION_TYPES: readonly NotificationType[] = [
  "booking_requested",
  "booking_accepted",
  "booking_rejected",
  "booking_cancelled",
  "booking_completed",
  "subscription_created",
  "subscription_updated",
  "provider_verified",
  "provider_rejected",
  "document_reviewed",
  "review_received",
  "system",
];

function mapAdminDbError(message: string | undefined, fallback: string): string {
  const msg = (message ?? "").toLowerCase();
  if (msg.includes("must be verified")) {
    return "The owning provider must have verification_status = 'approved' before this centre can be published.";
  }
  if (msg.includes("cannot change center_id, billing_unit, or age_group")) {
    return "This pricing plan is locked because bookings or subscriptions already reference it.";
  }
  if (msg.includes("physical capacity")) {
    return "Activating this subscription would exceed the centre's unified physical capacity.";
  }
  if (
    msg.includes("terminal") ||
    msg.includes("cannot transition") ||
    msg.includes("invalid booking transition")
  ) {
    return "This booking has already changed status and cannot perform that transition. Refresh to view the latest state.";
  }
  if (msg.includes("unauthorized")) {
    return "You are not authorized to perform this action on this record.";
  }
  return fallback;
}

/* -------------------------------------------------------------------------- */
/* Provider Verification                                                      */
/* -------------------------------------------------------------------------- */

export async function adminReviewParentAccountAction(
  parentId: string,
  newStatus: string,
  publicReason?: string,
  internalNotes?: string,
): Promise<AdminActionState> {
  const auth = await assertActionRole(["admin"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  if (!isValidUuid(parentId)) {
    return { status: "error", message: "Invalid parent account identifier." };
  }
  if (!isValidParentApprovalStatus(newStatus)) {
    return { status: "error", message: "Invalid parent approval status." };
  }

  const rl = await checkRateLimit({
    action: "admin_mutation",
    subjectKey: auth.context.userId,
    supabase: auth.supabase,
  });
  if (!rl.allowed) return { status: "error", message: rl.message };

  const { error } = await auth.supabase.rpc("admin_review_parent_account", {
    p_parent_id: parentId,
    p_new_status: newStatus,
    p_public_reason: publicReason?.trim() || null,
    p_internal_notes: internalNotes?.trim() || null,
  });

  if (error) {
    return {
      status: "error",
      message: mapAdminDbError(
        error.message,
        "Unable to update parent approval status (ensure proposed migration 20261224040000 is applied).",
      ),
    };
  }

  revalidatePath("/admin", "layout");
  revalidatePath("/admin/users");
  revalidatePath(`/admin/users/${parentId}`);
  return {
    status: "success",
    message: `Parent account marked "${newStatus}" and logged cleanly.`,
  };
}

export async function adminReviewProviderAction(
  providerId: string,
  newStatus: VerificationStatus,
  rejectionReason?: string,
): Promise<AdminActionState> {
  const auth = await assertActionRole(["admin"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  if (!isValidUuid(providerId)) {
    return { status: "error", message: "Invalid provider reference." };
  }
  if (!VALID_VERIFICATION_STATUSES.includes(newStatus)) {
    return { status: "error", message: "Invalid verification status." };
  }

  const trimmedReason = rejectionReason?.trim() || null;
  if (trimmedReason && trimmedReason.length > 500) {
    return {
      status: "error",
      message: "Reviewer reason must be 500 characters or fewer.",
    };
  }

  const { error } = await auth.supabase
    .from("provider_profiles")
    .update({
      verification_status: newStatus,
      rejection_reason:
        newStatus === "approved" ? null : trimmedReason,
      verified_by:
        newStatus === "approved" ? auth.context.userId : null,
      verified_at:
        newStatus === "approved" ? new Date().toISOString() : null,
    })
    .eq("id", providerId);

  if (error) {
    return {
      status: "error",
      message: mapAdminDbError(error.message, "Unable to update provider verification."),
    };
  }

  revalidatePath("/admin", "layout");
  revalidatePath("/admin/providers");
  revalidatePath(`/admin/providers/${providerId}`);
  revalidatePath("/admin/verification");
  return {
    status: "success",
    message: `Provider verification updated to "${newStatus}".`,
  };
}

/* -------------------------------------------------------------------------- */
/* Document Review & Short-Lived Signed URLs                                  */
/* -------------------------------------------------------------------------- */

export async function adminGetDocumentSignedUrlAction(
  documentId: string,
): Promise<{ ok: boolean; url?: string; error?: string }> {
  const auth = await assertActionRole(["admin"]);
  if (!auth.ok) return { ok: false, error: auth.error };

  if (!isValidUuid(documentId)) {
    return { ok: false, error: "Invalid document reference." };
  }

  const rl = await checkRateLimit({
    action: "admin_mutation",
    subjectKey: auth.context.userId,
    supabase: auth.supabase,
  });
  if (!rl.allowed) {
    return { ok: false, error: rl.message };
  }

  // Always resolve storage_path server-side from database; never trust client paths.
  const { data: doc } = await auth.supabase
    .from("provider_documents")
    .select("id, provider_id, storage_bucket, storage_path")
    .eq("id", documentId)
    .maybeSingle();

  if (!doc) {
    await recordSignedUrlAudit({
      supabase: auth.supabase,
      actorId: auth.context.userId,
      actorRole: "admin",
      documentId,
      bucket: "provider-documents",
      expirySeconds: 120,
      outcome: "deny",
      reason: "document_not_found",
    });
    return { ok: false, error: "Document not found." };
  }

  const { data, error } = await auth.supabase.storage
    .from(doc.storage_bucket)
    .createSignedUrl(doc.storage_path, 120);

  if (error || !data?.signedUrl) {
    await recordSignedUrlAudit({
      supabase: auth.supabase,
      actorId: auth.context.userId,
      actorRole: "admin",
      documentId: doc.id,
      bucket: doc.storage_bucket,
      targetProviderId: doc.provider_id,
      expirySeconds: 120,
      outcome: "error",
      reason: "signed_url_generation_failed",
    });
    return { ok: false, error: "Unable to create temporary signed URL." };
  }

  await recordSignedUrlAudit({
    supabase: auth.supabase,
    actorId: auth.context.userId,
    actorRole: "admin",
    documentId: doc.id,
    bucket: doc.storage_bucket,
    targetProviderId: doc.provider_id,
    expirySeconds: 120,
    outcome: "allow",
  });

  return { ok: true, url: data.signedUrl };
}

export async function adminReviewCertificationAction(
  documentId: string,
  newCertStatus: string,
  reviewerNotes?: string,
  expiresAt?: string | null,
): Promise<AdminActionState> {
  const auth = await assertActionRole(["admin"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  if (!isValidUuid(documentId)) {
    return { status: "error", message: "Invalid document reference." };
  }
  if (!isValidCertificationStatus(newCertStatus)) {
    return { status: "error", message: "Invalid certification status." };
  }

  const rl = await checkRateLimit({
    action: "admin_mutation",
    subjectKey: auth.context.userId,
    supabase: auth.supabase,
  });
  if (!rl.allowed) return { status: "error", message: rl.message };

  const trimmedNotes = reviewerNotes?.trim().slice(0, 500) || null;
  const { error } = await auth.supabase.rpc("admin_review_certification", {
    p_document_id: documentId,
    p_new_cert_status: newCertStatus,
    p_notes: trimmedNotes,
    p_expires_at: expiresAt?.trim() || null,
  });

  if (error) {
    return {
      status: "error",
      message: mapAdminDbError(
        error.message,
        "Unable to update certification status (ensure proposed migration 20261224040000 is applied).",
      ),
    };
  }

  revalidatePath("/admin", "layout");
  revalidatePath("/admin/documents");
  revalidatePath("/provider/verification");
  revalidatePath("/parent/daycare");
  return {
    status: "success",
    message: `Certification marked "${newCertStatus.replaceAll("_", " ")}".`,
  };
}

export async function adminReviewDocumentAction(
  documentId: string,
  newStatus: VerificationStatus,
  reviewerNotes?: string,
): Promise<AdminActionState> {
  const auth = await assertActionRole(["admin"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  if (!isValidUuid(documentId)) {
    return { status: "error", message: "Invalid document reference." };
  }
  if (!VALID_VERIFICATION_STATUSES.includes(newStatus)) {
    return { status: "error", message: "Invalid document status." };
  }

  const trimmedNotes = reviewerNotes?.trim() || null;
  if (trimmedNotes && trimmedNotes.length > 500) {
    return {
      status: "error",
      message: "Reviewer notes must be 500 characters or fewer.",
    };
  }

  const { error } = await auth.supabase
    .from("provider_documents")
    .update({
      verification_status: newStatus,
      reviewer_notes: trimmedNotes,
      reviewed_by: auth.context.userId,
      reviewed_at: new Date().toISOString(),
    })
    .eq("id", documentId);

  if (error) {
    return {
      status: "error",
      message: mapAdminDbError(error.message, "Unable to update document review status."),
    };
  }

  revalidatePath("/admin", "layout");
  revalidatePath("/admin/documents");
  revalidatePath("/admin/verification");
  return { status: "success", message: `Document marked "${newStatus}".` };
}

/* -------------------------------------------------------------------------- */
/* Daycare Centre Publication Moderation                                      */
/* -------------------------------------------------------------------------- */

export async function adminToggleCenterPublishedAction(
  centerId: string,
  isPublished: boolean,
): Promise<AdminActionState> {
  const auth = await assertActionRole(["admin"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  if (!isValidUuid(centerId)) {
    return { status: "error", message: "Invalid daycare centre reference." };
  }

  const { error } = await auth.supabase
    .from("daycare_centers")
    .update({ is_published: isPublished })
    .eq("id", centerId);

  if (error) {
    return {
      status: "error",
      message: mapAdminDbError(
        error.message,
        "Unable to update publication state.",
      ),
    };
  }

  revalidatePath("/admin", "layout");
  revalidatePath("/admin/daycare-centres");
  revalidatePath(`/admin/daycare-centres/${centerId}`);
  revalidatePath("/parent/daycare");
  revalidatePath(`/parent/daycare/${centerId}`);
  revalidatePath("/provider", "layout");
  revalidatePath("/provider/daycare-centres");
  return {
    status: "success",
    message: isPublished
      ? "Daycare centre published to Parent Discovery."
      : "Daycare centre unpublished and hidden from Parent Discovery.",
  };
}

/* -------------------------------------------------------------------------- */
/* Caregiver Verification (is_background_checked & is_active)                 */
/* -------------------------------------------------------------------------- */

export async function adminUpdateCaregiverFlagsAction(
  caregiverId: string,
  updates: { isBackgroundChecked?: boolean; isActive?: boolean },
): Promise<AdminActionState> {
  const auth = await assertActionRole(["admin"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  if (!isValidUuid(caregiverId)) {
    return { status: "error", message: "Invalid caregiver reference." };
  }

  const payload: { is_background_checked?: boolean; is_active?: boolean } = {};
  if (typeof updates.isBackgroundChecked === "boolean") {
    payload.is_background_checked = updates.isBackgroundChecked;
  }
  if (typeof updates.isActive === "boolean") {
    payload.is_active = updates.isActive;
  }

  const { error } = await auth.supabase
    .from("caregivers")
    .update(payload)
    .eq("id", caregiverId);

  if (error) {
    return { status: "error", message: "Unable to update caregiver status." };
  }

  revalidatePath("/admin/caregivers");
  revalidatePath("/parent/caregivers");
  revalidatePath("/parent/daycare");
  return { status: "success", message: "Caregiver verification flag updated." };
}

export async function adminModerateCenterDescriptionAction(
  centerId: string,
  decision: "approved" | "rejected",
  notes?: string,
): Promise<AdminActionState> {
  const auth = await assertActionRole(["admin"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  if (!isValidUuid(centerId)) {
    return { status: "error", message: "Invalid daycare centre reference." };
  }
  if (decision !== "approved" && decision !== "rejected") {
    return { status: "error", message: "Invalid moderation decision." };
  }

  const trimmedNotes = notes?.trim() || null;
  if (trimmedNotes && trimmedNotes.length > 500) {
    return { status: "error", message: "Moderation notes must be 500 characters or fewer." };
  }

  const rl = await checkRateLimit({
    action: "admin_mutation",
    subjectKey: auth.context.userId,
    supabase: auth.supabase,
  });
  if (!rl.allowed) {
    return { status: "error", message: rl.message };
  }

  const { error } = await auth.supabase.rpc("admin_moderate_center_description", {
    p_center_id: centerId,
    p_decision: decision,
    p_notes: trimmedNotes,
  });

  if (error) {
    const msg = error.message.toLowerCase();
    if (msg.includes("could not find the function") || msg.includes("does not exist") || msg.includes("schema cache")) {
      return {
        status: "error",
        message:
          "Apply the consolidated privacy & views migration (20261224020000) before moderating descriptions.",
      };
    }
    return {
      status: "error",
      message: mapAdminDbError(error.message, "Unable to moderate centre description."),
    };
  }

  revalidatePath("/admin", "layout");
  revalidatePath("/admin/daycare-centres");
  revalidatePath(`/admin/daycare-centres/${centerId}`);
  revalidatePath("/parent/daycare");
  revalidatePath(`/parent/daycare/${centerId}`);
  revalidatePath("/provider", "layout");
  revalidatePath(`/provider/daycare-centres/${centerId}`);
  return {
    status: "success",
    message:
      decision === "approved"
        ? "Daycare description approved for public catalog display."
        : "Submitted description update rejected; pending text remains private.",
  };
}

export async function adminModerateCaregiverAction(
  caregiverId: string,
  input: {
    backgroundChecked?: boolean | null;
    bioDecision?: "approved" | "rejected" | null;
    isActive?: boolean | null;
    notes?: string;
  },
): Promise<AdminActionState> {
  const auth = await assertActionRole(["admin"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  if (!isValidUuid(caregiverId)) {
    return { status: "error", message: "Invalid caregiver reference." };
  }

  const trimmedNotes = input.notes?.trim() || null;
  if (trimmedNotes && trimmedNotes.length > 500) {
    return { status: "error", message: "Moderation notes must be 500 characters or fewer." };
  }

  const rl = await checkRateLimit({
    action: "admin_mutation",
    subjectKey: auth.context.userId,
    supabase: auth.supabase,
  });
  if (!rl.allowed) {
    return { status: "error", message: rl.message };
  }

  const { error } = await auth.supabase.rpc("admin_moderate_caregiver", {
    p_caregiver_id: caregiverId,
    p_background_checked:
      typeof input.backgroundChecked === "boolean" ? input.backgroundChecked : null,
    p_bio_decision: input.bioDecision ?? null,
    p_is_active: typeof input.isActive === "boolean" ? input.isActive : null,
    p_notes: trimmedNotes,
  });

  if (error) {
    const msg = error.message.toLowerCase();
    if (msg.includes("could not find the function") || msg.includes("does not exist") || msg.includes("schema cache")) {
      return {
        status: "error",
        message:
          "Apply the consolidated privacy & views migration (20261224020000) to enable bio moderation and verified audit tracking.",
      };
    }
    return {
      status: "error",
      message: mapAdminDbError(error.message, "Unable to update caregiver moderation."),
    };
  }

  revalidatePath("/admin", "layout");
  revalidatePath("/admin/caregivers");
  revalidatePath("/parent/caregivers");
  revalidatePath("/parent/daycare");
  revalidatePath("/provider/caregivers");
  return { status: "success", message: "Caregiver verification & moderation updated." };
}

/* -------------------------------------------------------------------------- */
/* Bookings & Subscriptions Moderation RPCs                                   */
/* -------------------------------------------------------------------------- */

export async function adminTransitionBookingAction(
  bookingId: string,
  newStatus: Extract<BookingStatus, "accepted" | "rejected" | "cancelled" | "completed">,
  notes?: string,
): Promise<AdminActionState> {
  const auth = await assertActionRole(["admin"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  if (!isValidUuid(bookingId)) {
    return { status: "error", message: "Invalid booking reference." };
  }

  const trimmedNotes = notes?.trim() || null;
  if (trimmedNotes && trimmedNotes.length > 300) {
    return { status: "error", message: "Notes must be 300 characters or fewer." };
  }

  const rl = await checkRateLimit({
    action: "admin_mutation",
    subjectKey: auth.context.userId,
    supabase: auth.supabase,
  });
  if (!rl.allowed) {
    return { status: "error", message: rl.message };
  }

  const { error } = await auth.supabase.rpc("transition_booking_status", {
    p_booking_id: bookingId,
    p_new_status: newStatus,
    p_notes: trimmedNotes,
  });

  if (error) {
    return {
      status: "error",
      message: mapAdminDbError(error.message, "Unable to transition booking status."),
    };
  }

  revalidatePath("/admin", "layout");
  revalidatePath("/admin/bookings");
  revalidatePath(`/admin/bookings/${bookingId}`);
  revalidatePath("/parent", "layout");
  revalidatePath("/parent/bookings");
  revalidatePath("/parent/bookings/upcoming");
  revalidatePath("/parent/bookings/history");
  revalidatePath(`/parent/bookings/${bookingId}`);
  revalidatePath("/parent/daycare");
  revalidatePath("/parent/daycare/[id]", "page");
  revalidatePath("/provider", "layout");
  revalidatePath("/provider/bookings");
  revalidatePath(`/provider/bookings/${bookingId}`);
  revalidatePath("/provider/availability");
  return { status: "success", message: `Booking transitioned to "${newStatus}".` };
}

export async function adminGetBookingContactAction(
  bookingId: string,
): Promise<{ ok: boolean; contact?: ParentContactResult; error?: string }> {
  const auth = await assertActionRole(["admin"]);
  if (!auth.ok) return { ok: false, error: auth.error };

  if (!isValidUuid(bookingId)) return { ok: false, error: "Invalid booking ID." };

  const { data, error } = await auth.supabase.rpc("get_booking_parent_contact", {
    p_booking_id: bookingId,
  });

  if (error) {
    return {
      ok: false,
      error: mapAdminDbError(
        error.message,
        "Parent contact lookup restricted for this booking state.",
      ),
    };
  }

  const rows = (Array.isArray(data) ? data : data ? [data] : []) as ParentContactResult[];
  if (rows.length === 0) return { ok: false, error: "No contact record returned." };
  return { ok: true, contact: rows[0] };
}

export async function adminTransitionSubscriptionAction(
  subscriptionId: string,
  newStatus: Extract<SubscriptionStatus, "active" | "paused" | "cancelled" | "expired">,
  notes?: string,
  paymentStatus?: Phase1PaymentStatus | null,
): Promise<AdminActionState> {
  const auth = await assertActionRole(["admin"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  if (!isValidUuid(subscriptionId)) {
    return { status: "error", message: "Invalid subscription reference." };
  }

  const { error } = await auth.supabase.rpc("transition_subscription_status", {
    p_subscription_id: subscriptionId,
    p_new_status: newStatus,
    p_notes: notes?.trim() || null,
    p_payment_status: paymentStatus ?? null,
  });

  if (error) {
    return {
      status: "error",
      message: mapAdminDbError(error.message, "Unable to update subscription."),
    };
  }

  revalidatePath("/admin", "layout");
  revalidatePath("/admin/subscriptions");
  revalidatePath("/parent", "layout");
  revalidatePath("/parent/subscriptions");
  revalidatePath("/provider", "layout");
  revalidatePath("/provider/subscriptions");
  return { status: "success", message: `Subscription updated to "${newStatus}".` };
}

/* -------------------------------------------------------------------------- */
/* Pricing Plan Administration                                                */
/* -------------------------------------------------------------------------- */

export async function adminCreatePricingPlanAction(
  _prevState: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const auth = await assertActionRole(["admin"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  const parsed = validatePricingPlanInput({
    centerId: formData.get("centerId"),
    name: formData.get("name"),
    billingUnit: formData.get("billingUnit"),
    priceAmount: formData.get("priceAmount"),
    currency: formData.get("currency"),
    ageGroup: formData.get("ageGroup"),
    includedHoursPerMonth: formData.get("includedHoursPerMonth"),
    isActive: formData.get("isActive"),
  });

  if (!parsed.ok) return { status: "error", message: parsed.message };

  const { error } = await auth.supabase.from("pricing_plans").insert({
    center_id: parsed.data.centerId,
    name: parsed.data.name,
    billing_unit: parsed.data.billingUnit,
    price_cents: parsed.data.priceCents,
    currency: parsed.data.currency,
    age_group: parsed.data.ageGroup,
    included_hours_per_month: parsed.data.includedHoursPerMonth,
    is_active: parsed.data.isActive,
  });

  if (error) {
    return {
      status: "error",
      message: mapAdminDbError(error.message, "Unable to create pricing plan."),
    };
  }

  revalidatePath("/admin/pricing");
  return { status: "success", message: "Pricing plan created." };
}

export async function adminTogglePricingPlanAction(
  planId: string,
  isActive: boolean,
): Promise<AdminActionState> {
  const auth = await assertActionRole(["admin"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  if (!isValidUuid(planId)) return { status: "error", message: "Invalid plan reference." };

  const { error } = await auth.supabase
    .from("pricing_plans")
    .update({ is_active: isActive })
    .eq("id", planId);

  if (error) return { status: "error", message: "Unable to toggle pricing plan." };

  revalidatePath("/admin/pricing");
  return {
    status: "success",
    message: isActive ? "Pricing plan activated." : "Pricing plan deactivated.",
  };
}

export async function adminDeletePricingPlanAction(
  planId: string,
): Promise<AdminActionState> {
  const auth = await assertActionRole(["admin"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  if (!isValidUuid(planId)) return { status: "error", message: "Invalid plan reference." };

  const { error } = await auth.supabase
    .from("pricing_plans")
    .delete()
    .eq("id", planId);

  if (error) {
    return {
      status: "error",
      message: mapAdminDbError(
        error.message,
        "Cannot delete a referenced pricing plan. Deactivate it instead.",
      ),
    };
  }

  revalidatePath("/admin/pricing");
  return { status: "success", message: "Unreferenced pricing plan deleted." };
}

/* -------------------------------------------------------------------------- */
/* Review Moderation                                                          */
/* -------------------------------------------------------------------------- */

export async function adminToggleReviewPublishedAction(
  reviewId: string,
  isPublished: boolean,
): Promise<AdminActionState> {
  return await adminModerateReviewAction(
    reviewId,
    isPublished ? "approved" : "rejected",
  );
}

export async function adminModerateReviewAction(
  reviewId: string,
  decision: "approved" | "rejected" | "changes_requested",
  notes?: string,
): Promise<AdminActionState> {
  const auth = await assertActionRole(["admin"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  if (!isValidUuid(reviewId)) return { status: "error", message: "Invalid review ID." };

  const trimmedNotes = notes?.trim() || null;
  if (trimmedNotes && trimmedNotes.length > 500) {
    return { status: "error", message: "Moderation notes must be 500 characters or fewer." };
  }

  const rl = await checkRateLimit({
    action: "admin_mutation",
    subjectKey: auth.context.userId,
    supabase: auth.supabase,
  });
  if (!rl.allowed) {
    return { status: "error", message: rl.message };
  }

  const rpcRes = await auth.supabase.rpc("admin_moderate_review", {
    p_review_id: reviewId,
    p_decision: decision,
    p_notes: trimmedNotes,
  });

  if (rpcRes.error) {
    const msg = rpcRes.error.message.toLowerCase();
    const missingRpc =
      msg.includes("could not find the function") ||
      msg.includes("does not exist") ||
      msg.includes("schema cache");

    if (!missingRpc) {
      return {
        status: "error",
        message: mapAdminDbError(rpcRes.error.message, "Unable to moderate review."),
      };
    }

    // Fallback for current live schema prior to applying 20261224020000:
    if (decision === "changes_requested") {
      return {
        status: "error",
        message:
          "Apply the consolidated privacy & views migration (20261224020000) to record change requests with notes.",
      };
    }
    const { error } = await auth.supabase
      .from("reviews")
      .update({ is_published: decision === "approved" })
      .eq("id", reviewId);

    if (error) return { status: "error", message: "Unable to update review visibility." };
  }

  revalidatePath("/admin", "layout");
  revalidatePath("/admin/reviews");
  revalidatePath("/parent/reviews");
  revalidatePath("/parent/daycare");
  revalidatePath("/provider/reviews");
  return {
    status: "success",
    message:
      decision === "approved"
        ? "Review approved and published."
        : decision === "changes_requested"
          ? "Review returned to parent with change request."
          : "Review hidden / rejected.",
  };
}

export async function adminDeleteReviewAction(
  reviewId: string,
): Promise<AdminActionState> {
  const auth = await assertActionRole(["admin"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  if (!isValidUuid(reviewId)) return { status: "error", message: "Invalid review ID." };

  const { error } = await auth.supabase.from("reviews").delete().eq("id", reviewId);

  if (error) return { status: "error", message: "Unable to remove review." };

  revalidatePath("/admin", "layout");
  revalidatePath("/admin/reviews");
  return { status: "success", message: "Review deleted." };
}

/* -------------------------------------------------------------------------- */
/* Notifications Management (Targeted Inserts Only — No Fake Broadcast)       */
/* -------------------------------------------------------------------------- */

export async function adminSendNotificationAction(
  _prevState: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const auth = await assertActionRole(["admin"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  const userId = String(formData.get("userId") ?? "").trim();
  const type = String(formData.get("type") ?? "system").trim() as NotificationType;
  const title = String(formData.get("title") ?? "").trim();
  const body = String(formData.get("body") ?? "").trim();

  if (!isValidUuid(userId)) {
    return { status: "error", message: "Please select a valid recipient user." };
  }
  if (!VALID_NOTIFICATION_TYPES.includes(type)) {
    return { status: "error", message: "Invalid notification type." };
  }
  if (title.length < 1 || title.length > 140) {
    return { status: "error", message: "Title must be between 1 and 140 characters." };
  }
  if (body.length < 1 || body.length > 600) {
    return { status: "error", message: "Body must be between 1 and 600 characters." };
  }

  const { error } = await auth.supabase.from("notifications").insert({
    user_id: userId,
    type,
    title,
    body,
  });

  if (error) {
    return { status: "error", message: "Unable to send notification." };
  }

  revalidatePath("/admin/notifications");
  return { status: "success", message: "Targeted notification sent." };
}

export async function adminDeleteNotificationAction(
  notificationId: string,
): Promise<AdminActionState> {
  const auth = await assertActionRole(["admin"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  if (!isValidUuid(notificationId)) {
    return { status: "error", message: "Invalid notification ID." };
  }

  const { error } = await auth.supabase
    .from("notifications")
    .delete()
    .eq("id", notificationId);

  if (error) return { status: "error", message: "Unable to delete notification." };

  revalidatePath("/admin/notifications");
  return { status: "success", message: "Notification removed." };
}

/* -------------------------------------------------------------------------- */
/* Settings                                                                   */
/* -------------------------------------------------------------------------- */

export async function adminRequestPasswordResetAction(): Promise<AdminActionState> {
  const auth = await assertActionRole(["admin"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  if (!auth.context.email) {
    return { status: "error", message: "No email address associated with this session." };
  }

  const origin = await getRequestOrigin();
  const { error } = await auth.supabase.auth.resetPasswordForEmail(
    auth.context.email,
    { redirectTo: `${origin}/auth/callback?next=/reset-password` },
  );

  if (error) {
    return {
      status: "error",
      message: "Unable to send reset email right now. Please try again shortly.",
    };
  }

  return {
    status: "success",
    message: `A password reset link has been sent to ${auth.context.email}.`,
  };
}

export async function exportAdminKpiCsvAction(params?: {
  startDate?: string;
  endDate?: string;
  city?: string;
}): Promise<{
  status: "success" | "error";
  csv?: string;
  filename?: string;
  message?: string;
}> {
  const auth = await assertActionRole(["admin"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  const rl = await checkRateLimit({
    action: "admin_mutation",
    subjectKey: auth.context.userId,
    supabase: auth.supabase,
  });
  if (!rl.allowed) return { status: "error", message: rl.message };

  const { analytics } = await getAdminKpiAnalyticsData(params);
  const csv = formatAdminKpiCsv(analytics);
  const safeStart = analytics.window.startDate;
  const safeEnd = analytics.window.endDate;

  return {
    status: "success",
    csv,
    filename: `little-steps-admin-kpis-${safeStart}-to-${safeEnd}.csv`,
  };
}
