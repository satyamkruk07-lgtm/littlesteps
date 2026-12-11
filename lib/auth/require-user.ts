import { redirect } from "next/navigation";
import { sanitizeInternalRedirect } from "@/lib/auth/redirects";
import { getAuthContext } from "@/lib/auth/roles";
import type { AuthContext } from "@/types/auth";

export interface RequireUserOptions {
  nextPath?: string;
}

/**
 * Ensures the caller holds a verified session via `supabase.auth.getClaims()` and
 * a resolved `AuthContext`. Unauthenticated callers are redirected to `/login`.
 */
export async function requireUser(
  options: RequireUserOptions = {},
): Promise<AuthContext> {
  const ctx = await getAuthContext();

  if (!ctx) {
    const safeNext = sanitizeInternalRedirect(options.nextPath);
    if (safeNext) {
      redirect(`/login?next=${encodeURIComponent(safeNext)}`);
    }
    redirect("/login");
  }

  return ctx;
}
