export const CURRENT_PRIVACY_POLICY_VERSION = "2026-12-24-draft-v1";
export const CURRENT_TERMS_VERSION = "2026-12-24-draft-v1";

export type ConsentType =
  | "terms_of_service"
  | "privacy_policy"
  | "parental_guardian_authority"
  | "essential_cookies";

export type ConsentStatus = "granted" | "withdrawn";

export interface ConsentRecord {
  id: string;
  user_id: string;
  consent_type: ConsentType;
  policy_version: string;
  status: ConsentStatus;
  purpose: string;
  source: string;
  granted_at: string;
  withdrawn_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PrivacyRequestRecord {
  id: string;
  user_id: string;
  request_type: "export" | "deletion";
  status: "pending_review" | "completed" | "rejected";
  notes: string | null;
  requested_at: string;
  processed_at: string | null;
}

export const CONSENT_LABELS: Record<
  ConsentType,
  { title: string; purpose: string }
> = {
  terms_of_service: {
    title: "Platform Terms of Use (Draft)",
    purpose: "Account registration and marketplace scheduling participation.",
  },
  privacy_policy: {
    title: "Privacy Notice & Data Handling (Draft)",
    purpose: "Collection and processing of account, booking, and demo payment data.",
  },
  parental_guardian_authority: {
    title: "Parent / Lawful Guardian Authority Affirmation",
    purpose:
      "Affirmation by an adult parent or lawful guardian authorizing creation of minimal child profiles (first name and age group only).",
  },
  essential_cookies: {
    title: "Essential Authentication & Session Cookies",
    purpose: "Strictly necessary Supabase Auth and session preference cookies.",
  },
};

export function isValidConsentType(value: string): value is ConsentType {
  return (
    value === "terms_of_service" ||
    value === "privacy_policy" ||
    value === "parental_guardian_authority" ||
    value === "essential_cookies"
  );
}
