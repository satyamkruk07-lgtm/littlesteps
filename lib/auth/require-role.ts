import { redirect } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { sanitizeInternalRedirect } from "@/lib/auth/redirects";
import { requireUser, type RequireUserOptions } from "@/lib/auth/require-user";
import { resolveUserAuthContext } from "@/lib/auth/roles";
import type { AppRole, AuthenticatedRoleContext } from "@/types/auth";

/**
 * Server-side authorization guard for Server Components and Layouts.
 * Enforces an exact match against the database-derived role (`admin_users` /
 * `profiles` / `provider_profiles`).
 */
export async function requireRole(
  allowedRoles: readonly AppRole[],
  options: RequireUserOptions = {},
): Promise<AuthenticatedRoleContext> {
  const ctx = await requireUser(options);

  if (ctx.schemaStatus === "missing_schema") {
    redirect("/unauthorized?reason=setup");
  }

  if (ctx.role === "unassigned" || !allowedRoles.includes(ctx.role)) {
    const params = new URLSearchParams();
    params.set("required", allowedRoles.join(","));
    if (ctx.role === "unassigned") {
      params.set("reason", "unassigned");
    }
    const safeFrom = sanitizeInternalRedirect(options.nextPath);
    if (safeFrom) {
      params.set("from", safeFrom);
    }
    redirect(`/unauthorized?${params.toString()}`);
  }

  return ctx as AuthenticatedRoleContext;
}

export type ActionAuthResult =
  | { ok: true; supabase: SupabaseClient; context: AuthenticatedRoleContext }
  | { ok: false; status: 401 | 403 | 503; error: string };

/**
 * Server Action / Route Handler authorization helper.
 * Performs direct session claim verification and database role lookup.
 */
export async function assertActionRole(
  allowedRoles: readonly AppRole[],
): Promise<ActionAuthResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();

  if (error || !data?.claims?.sub) {
    return {
      ok: false,
      status: 401,
      error: "Your session has expired. Please sign in again.",
    };
  }

  const context = await resolveUserAuthContext(supabase, data.claims);
  if (!context) {
    return {
      ok: false,
      status: 401,
      error: "Authentication verification failed. Please sign in again.",
    };
  }

  if (context.schemaStatus === "missing_schema") {
    return {
      ok: false,
      status: 503,
      error:
        "Application database tables are not initialized yet on this Supabase project.",
    };
  }

  if (context.role === "unassigned" || !allowedRoles.includes(context.role)) {
    return {
      ok: false,
      status: 403,
      error: "You do not have permission to perform this action.",
    };
  }

  return {
    ok: true,
    supabase,
    context: context as AuthenticatedRoleContext,
  };
}
