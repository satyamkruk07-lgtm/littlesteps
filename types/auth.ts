import type { JwtPayload } from "@supabase/supabase-js";

/**
 * Verified JWT claims returned by `supabase.auth.getClaims()`.
 *
 * Note: `role` on standard Supabase JWT payloads reflects the PostgreSQL role
 * (for example, `"authenticated"` or `"anon"`). Never trust `user_metadata` or
 * client-supplied role values for authorization; resolve application roles from
 * authoritative server-side records.
 */
export type VerifiedAuthClaims = JwtPayload;

/**
 * Little Steps platform roles enforced on the server via database policies
 * and server-side verification.
 */
export type AppRole = "parent" | "provider" | "admin";
