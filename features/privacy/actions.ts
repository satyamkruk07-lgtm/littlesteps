"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { assertActionRole } from "@/lib/auth/require-role";
import { recordSecurityEvent } from "@/lib/security/audit-log";
import {
  buildSanitizedAccountExport,
  type ExportableBooking,
  type ExportableChild,
  type ExportablePayment,
} from "@/lib/security/privacy-export-core";
import {
  CONSENT_LABELS,
  CURRENT_PRIVACY_POLICY_VERSION,
  CURRENT_TERMS_VERSION,
  isValidConsentType,
  type ConsentRecord,
  type PrivacyRequestRecord,
} from "@/lib/security/privacy-rights";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { EPHEMERAL_SESSION_COOKIE } from "@/lib/supabase/proxy";

export interface PrivacyActionFeedback {
  ok: boolean;
  message: string;
}

export interface PrivacyExportResult {
  ok: boolean;
  message: string;
  filename?: string;
  jsonPayload?: string;
}

function isMissingPrivacySchema(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const msg = (error.message ?? "").toLowerCase();
  return (
    error.code === "42P01" ||
    error.code === "42883" ||
    error.code === "PGRST205" ||
    error.code === "PGRST202" ||
    msg.includes("does not exist") ||
    msg.includes("could not find")
  );
}

export async function getOwnPrivacyControlsState(): Promise<{
  schemaReady: boolean;
  consents: ConsentRecord[];
  requests: PrivacyRequestRecord[];
}> {
  const auth = await assertActionRole(["parent", "provider"]);
  if (!auth.ok) {
    return { schemaReady: false, consents: [], requests: [] };
  }

  const [consentsRes, requestsRes] = await Promise.all([
    auth.supabase
      .from("user_consents")
      .select(
        "id, user_id, consent_type, policy_version, status, purpose, source, granted_at, withdrawn_at, created_at, updated_at",
      )
      .eq("user_id", auth.context.userId)
      .order("updated_at", { ascending: false }),
    auth.supabase
      .from("privacy_requests")
      .select(
        "id, user_id, request_type, status, notes, requested_at, processed_at",
      )
      .eq("user_id", auth.context.userId)
      .order("requested_at", { ascending: false })
      .limit(10),
  ]);

  if (
    isMissingPrivacySchema(consentsRes.error) ||
    isMissingPrivacySchema(requestsRes.error)
  ) {
    return { schemaReady: false, consents: [], requests: [] };
  }

  return {
    schemaReady: true,
    consents: (consentsRes.data ?? []) as ConsentRecord[],
    requests: (requestsRes.data ?? []) as PrivacyRequestRecord[],
  };
}

export async function grantOwnConsentAction(
  consentType: string,
): Promise<PrivacyActionFeedback> {
  const auth = await assertActionRole(["parent", "provider"]);
  if (!auth.ok) return { ok: false, message: auth.error };

  if (!isValidConsentType(consentType)) {
    return { ok: false, message: "Invalid consent type requested." };
  }

  const rl = await checkRateLimit({
    action: "consent_update",
    subjectKey: auth.context.userId,
    supabase: auth.supabase,
  });
  if (!rl.allowed) {
    return { ok: false, message: rl.message ?? "Too many consent updates right now." };
  }

  const policyVersion =
    consentType === "terms_of_service"
      ? CURRENT_TERMS_VERSION
      : CURRENT_PRIVACY_POLICY_VERSION;

  const { error } = await auth.supabase.rpc("record_user_consent", {
    p_consent_type: consentType,
    p_policy_version: policyVersion,
    p_purpose: CONSENT_LABELS[consentType].purpose,
    p_source: `${auth.context.role}_settings`,
  });

  if (error) {
    if (isMissingPrivacySchema(error)) {
      return {
        ok: false,
        message:
          "Consent audit tables require the pending Phase 11 database migration (`20261224030000`) to be applied by an administrator.",
      };
    }
    return { ok: false, message: "Unable to record consent right now." };
  }

  await recordSecurityEvent(
    {
      category: "consent_recorded",
      outcome: "allow",
      actorId: auth.context.userId,
      actorRole: auth.context.role,
      metadata: { consentType, policyVersion },
    },
    { supabase: auth.supabase, persistDb: true },
  );

  revalidatePath(`/${auth.context.role}/settings`);
  revalidatePath("/parent/children");
  return {
    ok: true,
    message: `${CONSENT_LABELS[consentType].title} recorded (${policyVersion}).`,
  };
}

export async function withdrawOwnConsentAction(
  consentType: string,
): Promise<PrivacyActionFeedback> {
  const auth = await assertActionRole(["parent", "provider"]);
  if (!auth.ok) return { ok: false, message: auth.error };

  if (!isValidConsentType(consentType)) {
    return { ok: false, message: "Invalid consent type requested." };
  }

  const rl = await checkRateLimit({
    action: "consent_update",
    subjectKey: auth.context.userId,
    supabase: auth.supabase,
  });
  if (!rl.allowed) {
    return { ok: false, message: rl.message ?? "Too many consent updates right now." };
  }

  const { error } = await auth.supabase.rpc("withdraw_user_consent", {
    p_consent_type: consentType,
  });

  if (error) {
    if (isMissingPrivacySchema(error)) {
      return {
        ok: false,
        message:
          "Consent audit tables require the pending Phase 11 database migration (`20261224030000`) to be applied.",
      };
    }
    return { ok: false, message: "Unable to withdraw consent right now." };
  }

  await recordSecurityEvent(
    {
      category: "consent_withdrawn",
      outcome: "info",
      actorId: auth.context.userId,
      actorRole: auth.context.role,
      metadata: { consentType },
    },
    { supabase: auth.supabase, persistDb: true },
  );

  revalidatePath(`/${auth.context.role}/settings`);
  revalidatePath("/parent/children");
  return {
    ok: true,
    message: `${CONSENT_LABELS[consentType].title} marked as withdrawn.`,
  };
}

export async function exportOwnAccountDataAction(): Promise<PrivacyExportResult> {
  const auth = await assertActionRole(["parent", "provider"]);
  if (!auth.ok) return { ok: false, message: auth.error };

  const rl = await checkRateLimit({
    action: "data_export",
    subjectKey: auth.context.userId,
    supabase: auth.supabase,
  });
  if (!rl.allowed) {
    await recordSecurityEvent(
      {
        category: "rate_limit_blocked",
        outcome: "deny",
        actorId: auth.context.userId,
        actorRole: auth.context.role,
        metadata: { action: "data_export" },
      },
      { supabase: auth.supabase, persistDb: true },
    );
    return {
      ok: false,
      message: rl.message ?? "Daily data export limit reached. Please wait before requesting another copy.",
    };
  }

  const uid = auth.context.userId;

  const [
    profileRes,
    childrenRes,
    bookingsRes,
    subscriptionsRes,
    paymentsRes,
    reviewsRes,
    notificationsRes,
    consentsRes,
    privacyRequestsRes,
  ] = await Promise.all([
    auth.supabase
      .from("profiles")
      .select("id, role, full_name, phone, city, avatar_url, created_at")
      .eq("id", uid)
      .maybeSingle(),
    auth.context.role === "parent"
      ? auth.supabase
          .from("children")
          .select("id, parent_id, first_name, age_group, created_at")
          .eq("parent_id", uid)
      : Promise.resolve({ data: [] as ExportableChild[] }),
    auth.context.role === "parent"
      ? auth.supabase
          .from("bookings")
          .select(
            "id, parent_id, child_id, center_id, booking_type, status, starts_at, ends_at, total_price_cents, currency, created_at",
          )
          .eq("parent_id", uid)
      : Promise.resolve({ data: [] as ExportableBooking[] }),
    auth.context.role === "parent"
      ? auth.supabase
          .from("subscriptions")
          .select(
            "id, parent_id, child_id, center_id, status, payment_status, monthly_price_cents, currency, current_period_start, current_period_end, created_at",
          )
          .eq("parent_id", uid)
      : Promise.resolve({ data: [] }),
    auth.context.role === "parent"
      ? auth.supabase
          .from("payments")
          .select(
            "id, user_id, booking_id, subscription_id, amount_cents, currency, payment_status, payment_mode, transaction_reference, paid_at, created_at",
          )
          .eq("user_id", uid)
      : Promise.resolve({ data: [] as ExportablePayment[] }),
    auth.context.role === "parent"
      ? auth.supabase
          .from("reviews")
          .select("id, parent_id, center_id, rating, comment, is_published, created_at")
          .eq("parent_id", uid)
      : Promise.resolve({ data: [] }),
    auth.supabase
      .from("notifications")
      .select("id, user_id, type, title, body, is_read, created_at")
      .eq("user_id", uid),
    auth.supabase
      .from("user_consents")
      .select(
        "id, user_id, consent_type, policy_version, status, purpose, source, granted_at, withdrawn_at",
      )
      .eq("user_id", uid),
    auth.supabase
      .from("privacy_requests")
      .select("id, user_id, request_type, status, requested_at, processed_at")
      .eq("user_id", uid),
  ]);

  // Log export request status safely without logging exported payload contents.
  try {
    await auth.supabase.rpc("record_privacy_export_request");
  } catch {
    // Ignore when 20261224030000 is pending.
  }

  await recordSecurityEvent(
    {
      category: "privacy_export_requested",
      outcome: "allow",
      actorId: uid,
      actorRole: auth.context.role,
    },
    { supabase: auth.supabase, persistDb: true },
  );

  const sanitizedExport = buildSanitizedAccountExport({
    callerUserId: uid,
    role: auth.context.role,
    email: auth.context.email,
    profile: (profileRes.data as Record<string, unknown> | null) ?? null,
    children: (childrenRes.data ?? []) as ExportableChild[],
    bookings: (bookingsRes.data ?? []) as ExportableBooking[],
    subscriptions: (subscriptionsRes.data ?? []) as Array<Record<string, unknown>>,
    payments: (paymentsRes.data ?? []) as ExportablePayment[],
    reviews: (reviewsRes.data ?? []) as Array<Record<string, unknown>>,
    notifications: (notificationsRes.data ?? []) as Array<Record<string, unknown>>,
    consents: isMissingPrivacySchema(consentsRes.error)
      ? []
      : ((consentsRes.data ?? []) as Array<Record<string, unknown>>),
    privacyRequests: isMissingPrivacySchema(privacyRequestsRes.error)
      ? []
      : ((privacyRequestsRes.data ?? []) as Array<Record<string, unknown>>),
  });

  const dateTag = new Date().toISOString().slice(0, 10);
  return {
    ok: true,
    message: "Your personal account export was generated cleanly in memory and never logged.",
    filename: `little-steps-account-export-${dateTag}.json`,
    jsonPayload: JSON.stringify(sanitizedExport, null, 2),
  };
}

export async function requestAccountErasureAction(input: {
  confirmationPhrase: string;
  reason?: string;
}): Promise<PrivacyActionFeedback> {
  const auth = await assertActionRole(["parent", "provider"]);
  if (!auth.ok) return { ok: false, message: auth.error };

  if (input.confirmationPhrase.trim().toUpperCase() !== "DELETE MY ACCOUNT") {
    return {
      ok: false,
      message: 'Please type "DELETE MY ACCOUNT" exactly to confirm account erasure.',
    };
  }

  const rl = await checkRateLimit({
    action: "account_deletion",
    subjectKey: auth.context.userId,
    supabase: auth.supabase,
  });
  if (!rl.allowed) {
    return {
      ok: false,
      message: rl.message ?? "Too many deletion requests. Please wait before retrying.",
    };
  }

  const trimmedReason = input.reason?.trim().slice(0, 300) || null;
  const { data, error } = await auth.supabase.rpc("request_account_erasure", {
    p_reason: trimmedReason,
  });

  if (error) {
    if (isMissingPrivacySchema(error)) {
      return {
        ok: false,
        message:
          "Safe account erasure requires the pending Phase 11 database migration (`20261224030000`) to be applied before remote execution.",
      };
    }
    return {
      ok: false,
      message: error.message || "Unable to process account erasure request right now.",
    };
  }

  await recordSecurityEvent(
    {
      category: "privacy_deletion_requested",
      outcome: "allow",
      actorId: auth.context.userId,
      actorRole: auth.context.role,
      metadata: { rpcStatus: typeof data === "string" ? data : "recorded" },
    },
    { supabase: auth.supabase, persistDb: true },
  );

  // Revoke session globally upon erasure/anonymization request.
  await auth.supabase.auth.signOut({ scope: "global" });
  const cookieStore = await cookies();
  cookieStore.delete(EPHEMERAL_SESSION_COOKIE);

  redirect("/login?status=erasure_requested");
}
