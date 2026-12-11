import type { VerifiedAuthClaims } from "@/types/auth";
import { createClient } from "./server";

/**
 * Verifies the current request's cookie-backed session on the server using
 * `supabase.auth.getClaims()`.
 *
 * Security invariants:
 * - Always verify server-side with `getClaims()`, never `getSession()`.
 * - Never trust client-supplied roles or `user_metadata` for authorization;
 *   derive application roles from authoritative server-side records.
 */
export async function getVerifiedClaims(): Promise<VerifiedAuthClaims | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();

  if (error || !data?.claims?.sub) {
    return null;
  }

  return data.claims;
}
