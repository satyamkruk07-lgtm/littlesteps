import { CURRENT_PRIVACY_POLICY_VERSION } from "@/lib/security/privacy-rights";

export interface ExportableChild {
  id: string;
  parent_id: string;
  first_name: string;
  age_group: string;
  created_at?: string;
}

export interface ExportableBooking {
  id: string;
  parent_id: string;
  child_id?: string | null;
  center_id?: string | null;
  booking_type?: string;
  status?: string;
  starts_at?: string;
  ends_at?: string;
  total_price_cents?: number;
  currency?: string;
  created_at?: string;
}

export interface ExportablePayment {
  id: string;
  user_id?: string;
  booking_id?: string | null;
  subscription_id?: string | null;
  amount_cents: number;
  currency: string;
  payment_status: string;
  payment_mode: string;
  transaction_reference: string;
  paid_at: string | null;
  created_at: string;
  // Intentionally strip any accidental internal fields if passed into sanitizer:
  idempotency_key?: unknown;
  failure_reason?: unknown;
}

export interface AccountPrivacyExportPayload {
  schemaVersion: string;
  policyVersion: string;
  exportedAt: string;
  userId: string;
  role: string;
  notice: string;
  profile: Record<string, unknown> | null;
  consents: Array<Record<string, unknown>>;
  children: ExportableChild[];
  bookings: ExportableBooking[];
  subscriptions: Array<Record<string, unknown>>;
  payments: Array<Omit<ExportablePayment, "idempotency_key" | "failure_reason" | "user_id">>;
  reviews: Array<Record<string, unknown>>;
  notifications: Array<Record<string, unknown>>;
  privacyRequests: Array<Record<string, unknown>>;
}

/**
 * Enforces strict caller-ownership filtering and sensitive-field stripping on account exports
 * as a defense-in-depth layer alongside PostgreSQL RLS and `SECURITY DEFINER` RPCs.
 */
export function buildSanitizedAccountExport(input: {
  callerUserId: string;
  role: string;
  email: string | null;
  profile: Record<string, unknown> | null;
  consents?: Array<Record<string, unknown>>;
  children?: ExportableChild[];
  bookings?: ExportableBooking[];
  subscriptions?: Array<Record<string, unknown>>;
  payments?: ExportablePayment[];
  reviews?: Array<Record<string, unknown>>;
  notifications?: Array<Record<string, unknown>>;
  privacyRequests?: Array<Record<string, unknown>>;
}): AccountPrivacyExportPayload {
  const uid = input.callerUserId;

  const ownProfile =
    input.profile && (!input.profile.id || input.profile.id === uid)
      ? {
          id: uid,
          email: input.email,
          role: input.profile.role ?? input.role,
          full_name: input.profile.full_name ?? null,
          phone: input.profile.phone ?? null,
          city: input.profile.city ?? null,
          avatar_url: input.profile.avatar_url ?? null,
          created_at: input.profile.created_at ?? null,
        }
      : null;

  const ownChildren = (input.children ?? [])
    .filter((c) => c.parent_id === uid)
    .map((c) => ({
      id: c.id,
      parent_id: c.parent_id,
      first_name: c.first_name,
      age_group: c.age_group,
      created_at: c.created_at,
    }));

  const ownBookings = (input.bookings ?? [])
    .filter((b) => b.parent_id === uid)
    .map((b) => ({
      id: b.id,
      parent_id: b.parent_id,
      child_id: b.child_id ?? null,
      center_id: b.center_id ?? null,
      booking_type: b.booking_type,
      status: b.status,
      starts_at: b.starts_at,
      ends_at: b.ends_at,
      total_price_cents: b.total_price_cents,
      currency: b.currency,
      created_at: b.created_at,
    }));

  const ownPayments = (input.payments ?? [])
    .filter((p) => !p.user_id || p.user_id === uid)
    .map((p) => ({
      id: p.id,
      booking_id: p.booking_id ?? null,
      subscription_id: p.subscription_id ?? null,
      amount_cents: p.amount_cents,
      currency: p.currency,
      payment_status: p.payment_status,
      payment_mode: p.payment_mode,
      transaction_reference: p.transaction_reference,
      paid_at: p.paid_at,
      created_at: p.created_at,
    }));

  const ownSubscriptions = (input.subscriptions ?? []).filter(
    (s) => !s.parent_id || s.parent_id === uid,
  );
  const ownReviews = (input.reviews ?? []).filter(
    (r) => !r.parent_id || r.parent_id === uid,
  );
  const ownNotifications = (input.notifications ?? []).filter(
    (n) => !n.user_id || n.user_id === uid,
  );
  const ownConsents = (input.consents ?? []).filter(
    (c) => !c.user_id || c.user_id === uid,
  );
  const ownPrivacyRequests = (input.privacyRequests ?? []).filter(
    (req) => !req.user_id || req.user_id === uid,
  );

  return {
    schemaVersion: "1.0.0",
    policyVersion: CURRENT_PRIVACY_POLICY_VERSION,
    exportedAt: new Date().toISOString(),
    userId: uid,
    role: input.role,
    notice:
      "Little Steps Self-Service Account Data Export. Keep this file private; payments reflect DEMO mode only.",
    profile: ownProfile,
    consents: ownConsents,
    children: ownChildren,
    bookings: ownBookings,
    subscriptions: ownSubscriptions,
    payments: ownPayments,
    reviews: ownReviews,
    notifications: ownNotifications,
    privacyRequests: ownPrivacyRequests,
  };
}
