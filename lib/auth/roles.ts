import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { validateProviderApplicationInput } from "@/lib/auth/validation";
import { sendAdminNotificationEmail } from "@/lib/email/admin-notifications";
import type {
  AuthContext,
  ProviderProfileRecord,
  ResolvedRole,
  SchemaResolutionStatus,
  UserProfileRecord,
  VerifiedAuthClaims,
} from "@/types/auth";

function isMissingSchemaError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === "PGRST205" ||
    error.code === "42P01" ||
    Boolean(error.message?.includes("schema cache"))
  );
}

/**
 * Resolves the authoritative database-backed role for an already-verified
 * Supabase user session.
 *
 * Security invariants:
 * - Admin privileges come ONLY from `public.admin_users` (`is_active = true`).
 * - Account role comes ONLY from `public.profiles` and `public.provider_profiles`.
 * - `user_metadata` is NEVER consulted to determine role or permissions.
 */
export async function resolveUserAuthContext(
  supabase: SupabaseClient,
  claims: VerifiedAuthClaims,
): Promise<AuthContext | null> {
  const userId = claims.sub;
  if (!userId) {
    return null;
  }

  const email = typeof claims.email === "string" ? claims.email : null;
  const emailConfirmed = Boolean(
    (claims as Record<string, unknown>).email_confirmed_at ??
      (claims.user_metadata as Record<string, unknown> | undefined)?.email_verified ??
      true,
  );

  const [adminResult, profileResult, providerResult, parentApprovalRes] = await Promise.all([
    supabase
      .from("admin_users")
      .select("is_active")
      .eq("user_id", userId)
      .eq("is_active", true)
      .maybeSingle(),
    supabase
      .from("profiles")
      .select("id, role, full_name, phone, city, avatar_url, created_at, updated_at")
      .eq("id", userId)
      .maybeSingle<UserProfileRecord>(),
    supabase
      .from("provider_profiles")
      .select(
        "id, user_id, organization_name, bio, license_number, verification_status, verified_at, rejection_reason, created_at, updated_at",
      )
      .eq("user_id", userId)
      .maybeSingle<ProviderProfileRecord>(),
    supabase
      .from("profiles")
      .select("parent_approval_status, parent_approved_at, parent_rejection_reason")
      .eq("id", userId)
      .maybeSingle(),
  ]);

  let schemaStatus: SchemaResolutionStatus = "ready";
  if (
    isMissingSchemaError(adminResult.error) ||
    isMissingSchemaError(profileResult.error) ||
    isMissingSchemaError(providerResult.error)
  ) {
    schemaStatus = "missing_schema";
  } else if (adminResult.error || profileResult.error || providerResult.error) {
    schemaStatus = "error";
  }

  const isAdmin = !adminResult.error && adminResult.data?.is_active === true;
  const rawProfile = !profileResult.error ? profileResult.data : null;
  const approvalMeta =
    !parentApprovalRes.error && parentApprovalRes.data ? parentApprovalRes.data : null;
  const profile = rawProfile
    ? {
        ...rawProfile,
        ...(approvalMeta
          ? {
              parent_approval_status: approvalMeta.parent_approval_status,
              parent_approved_at: approvalMeta.parent_approved_at,
              parent_rejection_reason: approvalMeta.parent_rejection_reason,
            }
          : {}),
      }
    : null;
  const providerProfile = !providerResult.error ? providerResult.data : null;

  let role: ResolvedRole = "unassigned";
  if (schemaStatus === "ready") {
    if (isAdmin) {
      role = "admin";
    } else if (providerProfile !== null || profile?.role === "provider") {
      role = "provider";
    } else if (profile?.role === "parent") {
      role = "parent";
    }
  }

  return {
    userId,
    email,
    emailConfirmed,
    role,
    isAdmin,
    profile,
    providerProfile,
    schemaStatus,
  };
}

/**
 * Per-request memoized authentication + database role resolver.
 * Safe for repeated invocation across Server Components during a single render pass.
 */
export const getAuthContext = cache(async (): Promise<AuthContext | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();

  if (error || !data?.claims?.sub) {
    return null;
  }

  return await resolveUserAuthContext(supabase, data.claims);
});

/**
 * Completes deferred `public.provider_profiles` creation after email verification
 * ONLY if Postgres `profiles.role` is already `'provider'` and no provider application
 * row exists yet. Always inserts as `'pending'` under RLS + DB triggers.
 */
export async function ensureProviderOnboardingFromMetadata(
  supabase: SupabaseClient,
  context: AuthContext,
): Promise<ProviderProfileRecord | null> {
  if (
    context.schemaStatus !== "ready" ||
    context.profile?.role !== "provider" ||
    context.providerProfile !== null
  ) {
    return context.providerProfile;
  }

  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) {
    return null;
  }

  const meta = userData.user.user_metadata as Record<string, unknown> | undefined;
  const parsed = validateProviderApplicationInput({
    organizationName: meta?.organization_name,
    licenseNumber: meta?.license_number,
    bio: meta?.provider_bio ?? "",
  });

  if (!parsed.ok) {
    return null;
  }

  const { data: inserted, error: insertError } = await supabase
    .from("provider_profiles")
    .insert({
      user_id: context.userId,
      organization_name: parsed.data.organizationName,
      license_number: parsed.data.licenseNumber,
      bio: parsed.data.bio,
    })
    .select(
      "id, user_id, organization_name, bio, license_number, verification_status, verified_at, rejection_reason, created_at, updated_at",
    )
    .single<ProviderProfileRecord>();

  if (insertError) {
    return null;
  }

  await sendAdminNotificationEmail({
    type: "provider_application_submitted",
    providerId: inserted.id,
    providerName: context.profile?.full_name?.trim() || context.email || "Provider",
    organizationName: inserted.organization_name,
    licenseNumber: inserted.license_number,
    status: inserted.verification_status,
    submittedAt: inserted.created_at,
    eventKey: inserted.id,
  });

  return inserted;
}
