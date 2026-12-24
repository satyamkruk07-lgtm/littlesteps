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

/**
 * Public registration account types permitted through `/signup`.
 * `"admin"` is intentionally excluded from public registration.
 */
export type PublicSignupRole = "parent" | "provider";

/**
 * Resolved role including accounts authenticated in Supabase Auth that do not
 * yet have an authoritative application role row.
 */
export type ResolvedRole = AppRole | "unassigned";

export type VerificationStatus =
  | "pending"
  | "under_review"
  | "approved"
  | "rejected"
  | "suspended";

export type ParentApprovalStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "suspended";

export interface UserProfileRecord {
  id: string;
  role: PublicSignupRole;
  full_name: string;
  phone: string | null;
  city: string | null;
  avatar_url: string | null;
  parent_approval_status?: ParentApprovalStatus;
  parent_approved_at?: string | null;
  parent_rejection_reason?: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProviderProfileRecord {
  id: string;
  user_id: string;
  organization_name: string;
  bio: string | null;
  license_number: string | null;
  verification_status: VerificationStatus;
  verified_at: string | null;
  rejection_reason: string | null;
  created_at: string;
  updated_at: string;
}

export type SchemaResolutionStatus = "ready" | "missing_schema" | "error";

export interface AuthContext {
  userId: string;
  email: string | null;
  emailConfirmed: boolean;
  role: ResolvedRole;
  isAdmin: boolean;
  profile: UserProfileRecord | null;
  providerProfile: ProviderProfileRecord | null;
  schemaStatus: SchemaResolutionStatus;
}

export interface AuthenticatedRoleContext extends AuthContext {
  role: AppRole;
}
