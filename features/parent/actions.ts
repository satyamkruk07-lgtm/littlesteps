"use server";

import { revalidatePath } from "next/cache";
import { getRequestOrigin } from "@/lib/auth/origin";
import { assertActionRole } from "@/lib/auth/require-role";
import {
  isValidUuid,
  validateChildInput,
  validateCreateBookingInput,
  validateCreateSubscriptionInput,
  validateParentProfileExtended,
  validateReviewInput,
} from "@/lib/parent/validation";
import { evaluateParentApprovalGate } from "@/lib/auth/parent-approval";
import { checkRateLimit } from "@/lib/security/rate-limit";
import type { FieldErrors } from "@/lib/auth/validation";
import type { DemoPaymentRpcResult, DemoPaymentStatus } from "@/types/parent";

export interface ParentProfileActionState {
  status: "idle" | "saved" | "error";
  message?: string;
  fieldErrors?: FieldErrors<"fullName" | "phone" | "city" | "avatarUrl">;
}

export interface SimpleActionState {
  status: "idle" | "success" | "error";
  message?: string;
  createdId?: string;
  fieldErrors?: Record<string, string | undefined>;
}

function mapDbError(message: string | undefined, fallback: string): string {
  const msg = (message ?? "").toLowerCase();
  if (msg.includes("administrator accounts cannot")) {
    return "Administrator accounts cannot perform parent-only actions.";
  }
  if (
    msg.includes("full capacity") ||
    msg.includes("slot capacity") ||
    msg.includes("at full capacity")
  ) {
    return "Sorry, this time slot was just booked by another family. Please select another available time.";
  }
  if (msg.includes("physical capacity") || msg.includes("fully booked")) {
    return "This daycare centre has reached its physical capacity for that window. Please choose another available time.";
  }
  if (msg.includes("missing or inactive")) {
    return "This time slot is no longer active or available. Please refresh and choose another slot.";
  }
  if (
    msg.includes("already started") ||
    msg.includes("must be in the future")
  ) {
    return "This time slot has already started. Please choose an upcoming time slot.";
  }
  if (msg.includes("slot type")) {
    return "The selected availability slot type does not match this pricing plan.";
  }
  if (msg.includes("falls outside the active")) {
    return "The selected care window falls outside your active monthly subscription period.";
  }
  if (msg.includes("age group")) {
    return "The selected child's age group does not match this pricing plan.";
  }
  if (msg.includes("already has an active") || msg.includes("overlapping")) {
    return "This child already has a pending or accepted booking during this time window. Please choose a different time.";
  }
  if (msg.includes("duplicate key") || msg.includes("unique constraint")) {
    return "A record for this item already exists.";
  }
  if (msg.includes("completed booking")) {
    return "Reviews can only be submitted for your own completed bookings.";
  }
  if (msg.includes("35 days") || msg.includes("start date")) {
    return "Subscription start date must be within the next 90 days.";
  }
  if (msg.includes("hours")) {
    return "This booking would exceed your monthly subscription's included hours.";
  }
  if (msg.includes("unpublished") || msg.includes("unverified")) {
    return "This daycare center is currently unavailable for new requests.";
  }
  if (
    msg.includes("terminal status") ||
    msg.includes("cannot transition") ||
    msg.includes("invalid booking transition")
  ) {
    return "This booking has already changed status. Refresh to view the latest state.";
  }
  if (msg.includes("parent account approval")) {
    return "Your parent account must be approved by an administrator before performing this action.";
  }
  if (msg.includes("unauthorized")) {
    return "You are not authorized to perform this action on this record.";
  }
  return fallback;
}

export async function updateParentProfileAction(
  _prevState: ParentProfileActionState,
  formData: FormData,
): Promise<ParentProfileActionState> {
  const auth = await assertActionRole(["parent"]);
  if (!auth.ok) {
    return { status: "error", message: auth.error };
  }

  const parsed = validateParentProfileExtended({
    fullName: formData.get("fullName"),
    phone: formData.get("phone"),
    city: formData.get("city"),
    avatarUrl: formData.get("avatarUrl"),
  });

  if (!parsed.ok) {
    return {
      status: "error",
      message: parsed.message,
      fieldErrors: parsed.fieldErrors,
    };
  }

  // Only update explicit editable columns; never pass `role`, `id`, or `created_at`.
  const updatePayload: {
    full_name: string;
    phone: string | null;
    city: string | null;
    avatar_url?: string | null;
  } = {
    full_name: parsed.data.fullName,
    phone: parsed.data.phone,
    city: parsed.data.city,
  };

  if (formData.has("avatarUrl")) {
    updatePayload.avatar_url = parsed.data.avatarUrl;
  }

  const { error } = await auth.supabase
    .from("profiles")
    .update(updatePayload)
    .eq("id", auth.context.userId);

  if (error) {
    return {
      status: "error",
      message:
        "Unable to save profile changes. Please verify your entries and try again.",
    };
  }

  revalidatePath("/parent", "layout");
  return {
    status: "saved",
    message: "Your parent profile has been updated securely.",
  };
}

export async function createChildAction(
  _prevState: SimpleActionState,
  formData: FormData,
): Promise<SimpleActionState> {
  const auth = await assertActionRole(["parent"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  if (!auth.context.emailConfirmed) {
    return {
      status: "error",
      message: "Verify your email address before creating child profiles.",
    };
  }

  // Verify active parent approval workflow (server gate + pre-migration safe DB RPC check)
  const gate = evaluateParentApprovalGate(auth.context.profile);
  if (!gate.allowed) {
    return { status: "error", message: gate.reason ?? "Parent account approval required." };
  }
  try {
    const { data: dbApproved, error: dbApprErr } = await auth.supabase.rpc(
      "is_approved_parent",
    );
    if (!dbApprErr && dbApproved === false) {
      return {
        status: "error",
        message: "Parent account approval by an administrator is required before adding child profiles.",
      };
    }
  } catch {
    // Safe pre-migration fallback until 20261224040000 is applied remotely.
  }

  // Verify parental guardian authority consent when consent ledger is active.
  try {
    const { data: consentOk, error: consentErr } = await auth.supabase.rpc(
      "has_active_parental_consent",
    );
    if (!consentErr && consentOk === false) {
      return {
        status: "error",
        message:
          "Active parental guardian consent is required before adding child profiles. Please confirm consent in Workspace Settings.",
      };
    }
  } catch {
    // Safe pre-migration fallback until 20261224030000 SQL is applied remotely.
  }

  const parsed = validateChildInput({
    firstName: formData.get("firstName"),
    ageGroup: formData.get("ageGroup"),
  });

  if (!parsed.ok) {
    return {
      status: "error",
      message: parsed.message,
      fieldErrors: parsed.fieldErrors,
    };
  }

  const { data, error } = await auth.supabase
    .from("children")
    .insert({
      parent_id: auth.context.userId,
      first_name: parsed.data.firstName,
      age_group: parsed.data.ageGroup,
    })
    .select("id")
    .single();

  if (error) {
    return {
      status: "error",
      message: mapDbError(
        error.message,
        "Unable to add child profile right now.",
      ),
    };
  }

  revalidatePath("/parent", "layout");
  revalidatePath("/parent/children");
  return {
    status: "success",
    message: `${parsed.data.firstName}'s profile has been added.`,
    createdId: data?.id,
  };
}

export async function updateChildAction(
  _prevState: SimpleActionState,
  formData: FormData,
): Promise<SimpleActionState> {
  const auth = await assertActionRole(["parent"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  const childId = String(formData.get("childId") ?? "").trim();
  if (!isValidUuid(childId)) {
    return { status: "error", message: "Invalid child profile reference." };
  }

  const parsed = validateChildInput({
    firstName: formData.get("firstName"),
    ageGroup: formData.get("ageGroup"),
  });

  if (!parsed.ok) {
    return {
      status: "error",
      message: parsed.message,
      fieldErrors: parsed.fieldErrors,
    };
  }

  const { error } = await auth.supabase
    .from("children")
    .update({
      first_name: parsed.data.firstName,
      age_group: parsed.data.ageGroup,
    })
    .eq("id", childId)
    .eq("parent_id", auth.context.userId);

  if (error) {
    return {
      status: "error",
      message: mapDbError(
        error.message,
        "Unable to update child profile right now.",
      ),
    };
  }

  revalidatePath("/parent", "layout");
  revalidatePath("/parent/children");
  return {
    status: "success",
    message: `${parsed.data.firstName}'s profile has been updated.`,
  };
}

export async function deleteChildAction(
  childId: string,
): Promise<SimpleActionState> {
  const auth = await assertActionRole(["parent"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  if (!isValidUuid(childId)) {
    return { status: "error", message: "Invalid child profile reference." };
  }

  const { count: openBookings } = await auth.supabase
    .from("bookings")
    .select("id", { count: "exact", head: true })
    .eq("parent_id", auth.context.userId)
    .eq("child_id", childId)
    .in("status", ["requested", "accepted"]);

  if ((openBookings ?? 0) > 0) {
    return {
      status: "error",
      message:
        "Cancel any pending or accepted bookings for this child before removing the profile.",
    };
  }

  // Prefer safe anonymization/deletion RPC (preserves historical financial/audit integrity).
  const { data: rpcOutcome, error: rpcError } = await auth.supabase.rpc(
    "safe_remove_or_anonymize_child",
    { p_child_id: childId },
  );

  if (!rpcError) {
    revalidatePath("/parent", "layout");
    revalidatePath("/parent/children");
    return {
      status: "success",
      message:
        rpcOutcome === "anonymized"
          ? "Child name anonymized while preserving completed booking & audit records."
          : "Child profile removed.",
    };
  }

  const rpcMsg = (rpcError.message ?? "").toLowerCase();
  const rpcMissing =
    rpcError.code === "42883" ||
    rpcError.code === "PGRST202" ||
    rpcMsg.includes("could not find the function") ||
    rpcMsg.includes("does not exist");

  if (!rpcMissing) {
    return {
      status: "error",
      message: mapDbError(
        rpcError.message,
        "Unable to remove this child profile. Active bookings or subscriptions may prevent removal.",
      ),
    };
  }

  const { error } = await auth.supabase
    .from("children")
    .delete()
    .eq("id", childId)
    .eq("parent_id", auth.context.userId);

  if (error) {
    return {
      status: "error",
      message: mapDbError(
        error.message,
        "Unable to remove this child profile. Existing booking or subscription records may prevent deletion.",
      ),
    };
  }

  revalidatePath("/parent", "layout");
  revalidatePath("/parent/children");
  return { status: "success", message: "Child profile removed." };
}

export async function createBookingAction(
  _prevState: SimpleActionState,
  formData: FormData,
): Promise<SimpleActionState> {
  const auth = await assertActionRole(["parent"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  const approvalGate = evaluateParentApprovalGate(auth.context.profile);
  if (!approvalGate.allowed) {
    return { status: "error", message: approvalGate.reason ?? "Parent account approval required." };
  }

  const parsed = validateCreateBookingInput({
    centerId: formData.get("centerId"),
    childId: formData.get("childId"),
    pricingPlanId: formData.get("pricingPlanId"),
    bookingType: formData.get("bookingType"),
    slotId: formData.get("slotId"),
    subscriptionId: formData.get("subscriptionId"),
    startsAt: formData.get("startsAt"),
    endsAt: formData.get("endsAt"),
    parentNotes: formData.get("parentNotes"),
  });

  if (!parsed.ok) {
    return {
      status: "error",
      message: parsed.message,
      fieldErrors: parsed.fieldErrors,
    };
  }

  const rl = await checkRateLimit({
    action: "booking_create",
    subjectKey: auth.context.userId,
    supabase: auth.supabase,
  });
  if (!rl.allowed) {
    return { status: "error", message: rl.message };
  }

  const { data, error } = await auth.supabase.rpc("create_booking", {
    p_child_id: parsed.data.childId,
    p_center_id: parsed.data.centerId,
    p_pricing_plan_id: parsed.data.pricingPlanId,
    p_booking_type: parsed.data.bookingType,
    p_slot_id: parsed.data.slotId,
    p_subscription_id: parsed.data.subscriptionId,
    p_starts_at: parsed.data.startsAt,
    p_ends_at: parsed.data.endsAt,
    p_parent_notes: parsed.data.parentNotes,
  });

  if (error) {
    return {
      status: "error",
      message: mapDbError(
        error.message,
        "Booking request could not be created. Verify the selected plan, child age group, and slot availability.",
      ),
    };
  }

  const created = data as { id?: string } | null;
  revalidatePath("/parent", "layout");
  revalidatePath("/parent/bookings");
  revalidatePath("/parent/bookings/upcoming");
  revalidatePath("/parent/daycare");
  revalidatePath(`/parent/daycare/${parsed.data.centerId}`);
  revalidatePath("/provider", "layout");
  revalidatePath("/provider/bookings");
  revalidatePath("/provider/availability");
  revalidatePath("/admin", "layout");
  revalidatePath("/admin/bookings");
  return {
    status: "success",
    createdId: created?.id,
    message:
      "Booking request submitted! The daycare center will review availability and respond shortly.",
  };
}

export async function cancelBookingAction(
  bookingId: string,
  notes?: string,
): Promise<SimpleActionState> {
  const auth = await assertActionRole(["parent"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  if (!isValidUuid(bookingId)) {
    return { status: "error", message: "Invalid booking reference." };
  }

  const trimmedNotes = notes?.trim() || null;
  if (trimmedNotes && trimmedNotes.length > 300) {
    return {
      status: "error",
      message: "Cancellation note must be 300 characters or fewer.",
    };
  }

  const rl = await checkRateLimit({
    action: "booking_cancel",
    subjectKey: auth.context.userId,
    supabase: auth.supabase,
  });
  if (!rl.allowed) {
    return { status: "error", message: rl.message };
  }

  const { error } = await auth.supabase.rpc("transition_booking_status", {
    p_booking_id: bookingId,
    p_new_status: "cancelled",
    p_notes: trimmedNotes,
  });

  if (error) {
    return {
      status: "error",
      message: mapDbError(
        error.message,
        "Unable to cancel this booking right now.",
      ),
    };
  }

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
  revalidatePath("/admin", "layout");
  revalidatePath("/admin/bookings");
  revalidatePath(`/admin/bookings/${bookingId}`);
  return { status: "success", message: "Booking cancelled." };
}

export async function toggleCompletedBookingContactAction(
  bookingId: string,
  authorized: boolean,
): Promise<SimpleActionState> {
  const auth = await assertActionRole(["parent"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  if (!isValidUuid(bookingId)) {
    return { status: "error", message: "Invalid booking reference." };
  }

  const { error } = await auth.supabase.rpc(
    "authorize_completed_booking_contact",
    {
      p_booking_id: bookingId,
      p_authorized: authorized,
    },
  );

  if (error) {
    return {
      status: "error",
      message: mapDbError(
        error.message,
        "Unable to update contact sharing preference for this booking.",
      ),
    };
  }

  revalidatePath(`/parent/bookings/${bookingId}`);
  revalidatePath(`/provider/bookings/${bookingId}`);
  revalidatePath(`/admin/bookings/${bookingId}`);
  return {
    status: "success",
    message: authorized
      ? "Follow-up contact sharing enabled for this completed booking."
      : "Follow-up contact sharing disabled for this completed booking.",
  };
}

export async function createSubscriptionAction(
  _prevState: SimpleActionState,
  formData: FormData,
): Promise<SimpleActionState> {
  const auth = await assertActionRole(["parent"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  const approvalGate = evaluateParentApprovalGate(auth.context.profile);
  if (!approvalGate.allowed) {
    return { status: "error", message: approvalGate.reason ?? "Parent account approval required." };
  }

  const parsed = validateCreateSubscriptionInput({
    centerId: formData.get("centerId"),
    childId: formData.get("childId"),
    pricingPlanId: formData.get("pricingPlanId"),
    periodStart: formData.get("periodStart"),
  });

  if (!parsed.ok) {
    return {
      status: "error",
      message: parsed.message,
      fieldErrors: parsed.fieldErrors,
    };
  }

  const rl = await checkRateLimit({
    action: "subscription_create",
    subjectKey: auth.context.userId,
    supabase: auth.supabase,
  });
  if (!rl.allowed) {
    return { status: "error", message: rl.message };
  }

  const { data, error } = await auth.supabase.rpc(
    "create_monthly_subscription",
    {
      p_child_id: parsed.data.childId,
      p_center_id: parsed.data.centerId,
      p_pricing_plan_id: parsed.data.pricingPlanId,
      p_period_start: parsed.data.periodStart,
      p_period_end: null,
    },
  );

  if (error) {
    return {
      status: "error",
      message: mapDbError(
        error.message,
        "Subscription request could not be submitted. Please check the selected plan and dates.",
      ),
    };
  }

  const created = data as { id?: string } | null;
  revalidatePath("/parent", "layout");
  revalidatePath("/parent/subscriptions");
  revalidatePath(`/parent/daycare/${parsed.data.centerId}`);
  revalidatePath("/provider", "layout");
  revalidatePath("/provider/subscriptions");
  revalidatePath("/admin", "layout");
  revalidatePath("/admin/subscriptions");
  return {
    status: "success",
    createdId: created?.id,
    message:
      "Monthly subscription requested as Pending Approval. You can complete a Demo Checkout simulation now (no real money charged).",
  };
}

export async function cancelSubscriptionAction(
  subscriptionId: string,
  reason?: string,
): Promise<SimpleActionState> {
  const auth = await assertActionRole(["parent"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  if (!isValidUuid(subscriptionId)) {
    return { status: "error", message: "Invalid subscription reference." };
  }

  const trimmedReason = reason?.trim() || null;
  if (trimmedReason && trimmedReason.length > 300) {
    return { status: "error", message: "Reason must be 300 characters or fewer." };
  }

  const { error } = await auth.supabase.rpc("transition_subscription_status", {
    p_subscription_id: subscriptionId,
    p_new_status: "cancelled",
    p_notes: trimmedReason,
    p_payment_status: null,
  });

  if (error) {
    return {
      status: "error",
      message: mapDbError(
        error.message,
        "Unable to cancel this subscription right now.",
      ),
    };
  }

  revalidatePath("/parent", "layout");
  revalidatePath("/parent/subscriptions");
  revalidatePath("/provider", "layout");
  revalidatePath("/provider/subscriptions");
  revalidatePath("/admin", "layout");
  revalidatePath("/admin/subscriptions");
  return { status: "success", message: "Subscription cancelled." };
}

export async function markNotificationReadAction(
  notificationId: string,
  isRead: boolean,
): Promise<SimpleActionState> {
  const auth = await assertActionRole(["parent"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  if (!isValidUuid(notificationId)) {
    return { status: "error", message: "Invalid notification reference." };
  }

  const { error } = await auth.supabase
    .from("notifications")
    .update({ is_read: isRead })
    .eq("id", notificationId)
    .eq("user_id", auth.context.userId);

  if (error) {
    return { status: "error", message: "Unable to update notification status." };
  }

  revalidatePath("/parent", "layout");
  revalidatePath("/parent/notifications");
  return { status: "success" };
}

export async function markAllNotificationsReadAction(): Promise<SimpleActionState> {
  const auth = await assertActionRole(["parent"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  const { error } = await auth.supabase
    .from("notifications")
    .update({ is_read: true })
    .eq("user_id", auth.context.userId)
    .eq("is_read", false);

  if (error) {
    return {
      status: "error",
      message: "Unable to mark all notifications as read.",
    };
  }

  revalidatePath("/parent", "layout");
  revalidatePath("/parent/notifications");
  return { status: "success", message: "All notifications marked as read." };
}

export async function deleteNotificationAction(
  notificationId: string,
): Promise<SimpleActionState> {
  const auth = await assertActionRole(["parent"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  if (!isValidUuid(notificationId)) {
    return { status: "error", message: "Invalid notification reference." };
  }

  const { error } = await auth.supabase
    .from("notifications")
    .delete()
    .eq("id", notificationId)
    .eq("user_id", auth.context.userId);

  if (error) {
    return { status: "error", message: "Unable to remove notification." };
  }

  revalidatePath("/parent", "layout");
  revalidatePath("/parent/notifications");
  return { status: "success", message: "Notification deleted." };
}

export async function createReviewAction(
  _prevState: SimpleActionState,
  formData: FormData,
): Promise<SimpleActionState> {
  const auth = await assertActionRole(["parent"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  const parsed = validateReviewInput({
    bookingId: formData.get("bookingId"),
    centerId: formData.get("centerId"),
    rating: formData.get("rating"),
    comment: formData.get("comment"),
    requireRefs: true,
  });

  if (!parsed.ok) {
    return {
      status: "error",
      message: parsed.message,
      fieldErrors: parsed.fieldErrors,
    };
  }

  const rl = await checkRateLimit({
    action: "review_create",
    subjectKey: auth.context.userId,
    supabase: auth.supabase,
  });
  if (!rl.allowed) {
    return { status: "error", message: rl.message };
  }

  const { error } = await auth.supabase.from("reviews").insert({
    booking_id: parsed.data.bookingId,
    parent_id: auth.context.userId,
    center_id: parsed.data.centerId,
    rating: parsed.data.rating,
    comment: parsed.data.comment,
    is_published: false,
  });

  if (error) {
    return {
      status: "error",
      message: mapDbError(
        error.message,
        "Unable to submit review. Make sure this booking is completed and not yet reviewed.",
      ),
    };
  }

  revalidatePath("/parent/reviews");
  revalidatePath(`/parent/bookings/${parsed.data.bookingId}`);
  if (parsed.data.centerId) {
    revalidatePath(`/parent/daycare/${parsed.data.centerId}`);
  }
  revalidatePath("/provider/reviews");
  revalidatePath("/admin", "layout");
  revalidatePath("/admin/reviews");
  return {
    status: "success",
    message:
      "Thank you! Your review has been submitted and is pending administrator moderation before public listing.",
  };
}

export async function updateReviewAction(
  _prevState: SimpleActionState,
  formData: FormData,
): Promise<SimpleActionState> {
  const auth = await assertActionRole(["parent"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  const reviewId = String(formData.get("reviewId") ?? "").trim();
  if (!isValidUuid(reviewId)) {
    return { status: "error", message: "Invalid review reference." };
  }

  const parsed = validateReviewInput({
    rating: formData.get("rating"),
    comment: formData.get("comment"),
    requireRefs: false,
  });

  if (!parsed.ok) {
    return {
      status: "error",
      message: parsed.message,
      fieldErrors: parsed.fieldErrors,
    };
  }

  const { error } = await auth.supabase
    .from("reviews")
    .update({
      rating: parsed.data.rating,
      comment: parsed.data.comment,
      is_published: false,
    })
    .eq("id", reviewId)
    .eq("parent_id", auth.context.userId);

  if (error) {
    return {
      status: "error",
      message: mapDbError(
        error.message,
        "Unable to update your review right now.",
      ),
    };
  }

  revalidatePath("/parent/reviews");
  revalidatePath("/admin", "layout");
  revalidatePath("/admin/reviews");
  return {
    status: "success",
    message: "Review updated and queued for administrator moderation before public listing.",
  };
}

export async function deleteReviewAction(
  reviewId: string,
): Promise<SimpleActionState> {
  const auth = await assertActionRole(["parent"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  if (!isValidUuid(reviewId)) {
    return { status: "error", message: "Invalid review reference." };
  }

  const { error } = await auth.supabase
    .from("reviews")
    .delete()
    .eq("id", reviewId)
    .eq("parent_id", auth.context.userId);

  if (error) {
    return {
      status: "error",
      message: mapDbError(
        error.message,
        "Unable to delete this review right now.",
      ),
    };
  }

  revalidatePath("/parent/reviews");
  return { status: "success", message: "Review removed." };
}

export async function requestPasswordResetFromSettingsAction(): Promise<SimpleActionState> {
  const auth = await assertActionRole(["parent"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  if (!auth.context.email) {
    return {
      status: "error",
      message: "No verified email address is linked to this session.",
    };
  }

  const origin = await getRequestOrigin();
  const { error } = await auth.supabase.auth.resetPasswordForEmail(
    auth.context.email,
    {
      redirectTo: `${origin}/auth/callback?next=/reset-password`,
    },
  );

  if (error) {
    return {
      status: "error",
      message: mapDbError(
        error.message,
        "Unable to send a password reset link right now. Please try again shortly.",
      ),
    };
  }

  return {
    status: "success",
    message: `A password reset link has been sent to ${auth.context.email}.`,
  };
}

export interface DemoCheckoutActionResult {
  status: "idle" | "success" | "error";
  message?: string;
  payment?: DemoPaymentRpcResult;
}

export async function processDemoPaymentAction(input: {
  bookingId?: string | null;
  subscriptionId?: string | null;
  outcome: "successful" | "failed" | "cancelled";
  idempotencyKey?: string | null;
}): Promise<DemoCheckoutActionResult> {
  const auth = await assertActionRole(["parent"]);
  if (!auth.ok) {
    return { status: "error", message: auth.error };
  }

  const bookingId = input.bookingId?.trim() || null;
  const subscriptionId = input.subscriptionId?.trim() || null;

  if ((bookingId && subscriptionId) || (!bookingId && !subscriptionId)) {
    return {
      status: "error",
      message: "Select either a valid booking or a valid monthly subscription.",
    };
  }

  if (bookingId && !isValidUuid(bookingId)) {
    return { status: "error", message: "Invalid booking reference." };
  }
  if (subscriptionId && !isValidUuid(subscriptionId)) {
    return { status: "error", message: "Invalid subscription reference." };
  }

  if (
    input.outcome !== "successful" &&
    input.outcome !== "failed" &&
    input.outcome !== "cancelled"
  ) {
    return { status: "error", message: "Invalid simulated payment outcome." };
  }

  const cleanIdem = input.idempotencyKey?.trim() || "";
  if (cleanIdem.length < 8 || cleanIdem.length > 100) {
    return {
      status: "error",
      message: "Missing or invalid checkout attempt key. Please refresh and try again.",
    };
  }

  const rl = await checkRateLimit({
    action: "demo_payment_attempt",
    subjectKey: auth.context.userId,
    supabase: auth.supabase,
  });
  if (!rl.allowed) {
    return { status: "error", message: rl.message };
  }

  // Never send amount or currency from client — process_demo_payment derives them server-side.
  const { data, error } = await auth.supabase.rpc("process_demo_payment", {
    p_booking_id: bookingId,
    p_subscription_id: subscriptionId,
    p_simulated_outcome: input.outcome,
    p_idempotency_key: cleanIdem,
  });

  if (error) {
    const msg = error.message.toLowerCase();
    if (
      msg.includes("could not find the function") ||
      msg.includes("does not exist") ||
      msg.includes("schema cache")
    ) {
      return {
        status: "error",
        message:
          "Demo payments database migration (20261221100000_demo_payments.sql) must be applied before persisting transactions.",
      };
    }
    if (msg.includes("different booking or subscription")) {
      return {
        status: "error",
        message:
          "This checkout attempt key belongs to another booking or subscription. Please refresh to start a new attempt.",
      };
    }
    if (msg.includes("already exists")) {
      return {
        status: "error",
        message: "A successful demo payment has already been recorded for this item.",
      };
    }
    if (msg.includes("covered by a monthly plan")) {
      return {
        status: "error",
        message: "This booking is already covered by your active monthly subscription.",
      };
    }
    if (msg.includes("only available for")) {
      return {
        status: "error",
        message: "Demo checkout is only available while the booking or subscription is active or pending review.",
      };
    }
    return {
      status: "error",
      message: mapDbError(
        error.message,
        "Unable to process demo payment right now. Please try again.",
      ),
    };
  }

  const rawRow = Array.isArray(data) ? data[0] : data;
  if (!rawRow || typeof rawRow !== "object") {
    return {
      status: "error",
      message: "Demo payment response could not be verified. Please check Payment History.",
    };
  }

  const row = rawRow as Record<string, unknown>;
  const payment: DemoPaymentRpcResult = {
    id: String(row.id),
    booking_id: row.booking_id ? String(row.booking_id) : null,
    subscription_id: row.subscription_id ? String(row.subscription_id) : null,
    amount_cents: Number(row.amount_cents),
    currency: String(row.currency),
    payment_status: row.payment_status as DemoPaymentStatus,
    payment_mode: "demo",
    transaction_reference: String(row.transaction_reference),
    paid_at: row.paid_at ? String(row.paid_at) : null,
    created_at: String(row.created_at),
  };

  revalidatePath("/parent", "layout");
  revalidatePath("/parent/payments");
  revalidatePath("/parent/bookings");
  if (bookingId) revalidatePath(`/parent/bookings/${bookingId}`);
  revalidatePath("/parent/subscriptions");
  revalidatePath("/provider", "layout");
  revalidatePath("/provider/bookings");
  if (bookingId) revalidatePath(`/provider/bookings/${bookingId}`);
  revalidatePath("/provider/subscriptions");
  revalidatePath("/admin", "layout");
  revalidatePath("/admin/payments");
  revalidatePath("/admin/bookings");
  if (bookingId) revalidatePath(`/admin/bookings/${bookingId}`);
  revalidatePath("/admin/subscriptions");

  return {
    status: "success",
    payment,
    message:
      payment.payment_status === "successful"
        ? "Demo payment completed! No real money was charged."
        : payment.payment_status === "failed"
          ? "Simulated demo payment failed (for evaluation testing). You can retry anytime."
          : "Demo checkout was cancelled (for evaluation testing).",
  };
}
