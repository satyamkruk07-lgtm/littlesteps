"use server";

import { revalidatePath } from "next/cache";
import { assertActionRole } from "@/lib/auth/require-role";
import { isValidUuid } from "@/lib/parent/validation";
import {
  isValidDisputeStatus,
  validateCreateDisputeInput,
  validateDisputeMessageInput,
} from "@/lib/disputes/validation";
import { checkRateLimit } from "@/lib/security/rate-limit";

export interface DisputeActionState {
  status: "idle" | "success" | "error";
  message?: string;
  createdId?: string;
  fieldErrors?: Record<string, string | undefined>;
}

export async function createBookingDisputeAction(
  _prevState: DisputeActionState,
  formData: FormData,
): Promise<DisputeActionState> {
  const auth = await assertActionRole(["parent"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  const parsed = validateCreateDisputeInput({
    bookingId: formData.get("bookingId"),
    category: formData.get("category"),
    subject: formData.get("subject"),
    description: formData.get("description"),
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
  if (!rl.allowed) return { status: "error", message: rl.message };

  const { data, error } = await auth.supabase.rpc("create_booking_dispute", {
    p_booking_id: parsed.data.bookingId,
    p_category: parsed.data.category,
    p_subject: parsed.data.subject,
    p_description: parsed.data.description,
  });

  if (error || !data) {
    return {
      status: "error",
      message:
        error?.message ||
        "Unable to submit booking dispute (ensure proposed migration 20261224040000 is applied).",
    };
  }

  revalidatePath("/parent/disputes");
  revalidatePath("/provider/disputes");
  revalidatePath("/admin/disputes");
  return {
    status: "success",
    createdId: String(data),
    message:
      parsed.data.category === "safety_concern"
        ? "Safety complaint logged with elevated urgent priority and escalated to administrators."
        : "Booking dispute opened and routed to the centre & administration.",
  };
}

export async function postDisputeReplyAction(
  _prevState: DisputeActionState,
  formData: FormData,
): Promise<DisputeActionState> {
  const auth = await assertActionRole(["parent", "provider", "admin"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  const disputeId = String(formData.get("disputeId") ?? "").trim();
  const messageRaw = String(formData.get("message") ?? "").trim();
  const wantsInternal = formData.get("isInternalAdminNote") === "on";

  if (!isValidUuid(disputeId)) {
    return { status: "error", message: "Invalid dispute reference." };
  }

  const msgErr = validateDisputeMessageInput(messageRaw);
  if (msgErr) {
    return { status: "error", message: msgErr };
  }

  const isInternalAdminNote = auth.context.role === "admin" && wantsInternal;

  const { error } = await auth.supabase.rpc("post_dispute_message", {
    p_dispute_id: disputeId,
    p_message: messageRaw,
    p_is_internal_admin_note: isInternalAdminNote,
  });

  if (error) {
    return {
      status: "error",
      message: error.message || "Unable to post message to this dispute.",
    };
  }

  revalidatePath(`/parent/disputes/${disputeId}`);
  revalidatePath(`/provider/disputes/${disputeId}`);
  revalidatePath(`/admin/disputes/${disputeId}`);
  revalidatePath("/admin/disputes");
  return {
    status: "success",
    message: isInternalAdminNote
      ? "Private internal admin note recorded."
      : "Response posted to dispute thread.",
  };
}

export async function adminTransitionDisputeAction(
  _prevState: DisputeActionState,
  formData: FormData,
): Promise<DisputeActionState> {
  const auth = await assertActionRole(["admin"]);
  if (!auth.ok) return { status: "error", message: auth.error };

  const disputeId = String(formData.get("disputeId") ?? "").trim();
  const newStatus = String(formData.get("newStatus") ?? "").trim().toLowerCase();
  const priority = String(formData.get("priority") ?? "").trim().toLowerCase() || null;
  const resolutionSummary =
    String(formData.get("resolutionSummary") ?? "").trim() || null;

  if (!isValidUuid(disputeId)) {
    return { status: "error", message: "Invalid dispute identifier." };
  }
  if (!isValidDisputeStatus(newStatus)) {
    return { status: "error", message: "Invalid dispute target status." };
  }

  const rl = await checkRateLimit({
    action: "admin_mutation",
    subjectKey: auth.context.userId,
    supabase: auth.supabase,
  });
  if (!rl.allowed) return { status: "error", message: rl.message };

  const { error } = await auth.supabase.rpc("admin_transition_dispute", {
    p_dispute_id: disputeId,
    p_new_status: newStatus,
    p_priority: priority,
    p_resolution_summary: resolutionSummary,
  });

  if (error) {
    return {
      status: "error",
      message: error.message || "Unable to update dispute state.",
    };
  }

  revalidatePath("/parent/disputes");
  revalidatePath(`/parent/disputes/${disputeId}`);
  revalidatePath("/provider/disputes");
  revalidatePath(`/provider/disputes/${disputeId}`);
  revalidatePath("/admin/disputes");
  revalidatePath(`/admin/disputes/${disputeId}`);
  return {
    status: "success",
    message: `Dispute updated to "${newStatus.replaceAll("_", " ")}".`,
  };
}
