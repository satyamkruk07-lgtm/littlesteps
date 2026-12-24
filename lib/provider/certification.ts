export type CertificationCategory =
  | "business_registration"
  | "childcare_license"
  | "safety_certification"
  | "fire_safety"
  | "caregiver_qualification"
  | "training_certificate"
  | "other";

export type CertificationStatus =
  | "pending"
  | "under_review"
  | "verified"
  | "rejected"
  | "expired"
  | "resubmission_required";

export const CERTIFICATION_CATEGORY_LABELS: Record<CertificationCategory, string> = {
  business_registration: "Business Registration",
  childcare_license: "Childcare License",
  safety_certification: "Safety Certification",
  fire_safety: "Fire Safety Inspection",
  caregiver_qualification: "Caregiver Qualification",
  training_certificate: "First Aid / Training Certificate",
  other: "Other Approved Document",
};

export const CERTIFICATION_STATUS_LABELS: Record<CertificationStatus, string> = {
  pending: "Pending",
  under_review: "Under Review",
  verified: "Verified",
  rejected: "Rejected",
  expired: "Expired",
  resubmission_required: "Resubmission Required",
};

export const VALID_CERTIFICATION_CATEGORIES = Object.keys(
  CERTIFICATION_CATEGORY_LABELS,
) as CertificationCategory[];

export const VALID_CERTIFICATION_STATUSES = Object.keys(
  CERTIFICATION_STATUS_LABELS,
) as CertificationStatus[];

export function isValidCertificationCategory(v: string): v is CertificationCategory {
  return VALID_CERTIFICATION_CATEGORIES.includes(v as CertificationCategory);
}

export function isValidCertificationStatus(v: string): v is CertificationStatus {
  return VALID_CERTIFICATION_STATUSES.includes(v as CertificationStatus);
}

export function isCertificationExpired(
  expiresAt: string | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!expiresAt) return false;
  const parsed = new Date(expiresAt);
  if (Number.isNaN(parsed.getTime())) return false;
  const todayUtc = now.toISOString().slice(0, 10);
  return expiresAt.slice(0, 10) <= todayUtc;
}

export function isCertificationExpiringSoon(
  expiresAt: string | null | undefined,
  windowDays: number = 30,
  now: Date = new Date(),
): boolean {
  if (!expiresAt) return false;
  if (isCertificationExpired(expiresAt, now)) return false;
  const expMs = new Date(`${expiresAt.slice(0, 10)}T23:59:59Z`).getTime();
  if (Number.isNaN(expMs)) return false;
  const diffDays = (expMs - now.getTime()) / (24 * 60 * 60 * 1000);
  return diffDays >= 0 && diffDays <= windowDays;
}

/**
 * Only non-expired, admin-verified, non-identity documents qualify for public badges.
 */
export function isPubliclyVerifiableCertification(cert: {
  certification_status?: string | null;
  document_type?: string | null;
  expires_at?: string | null;
}, now: Date = new Date()): boolean {
  if (cert.certification_status !== "verified") return false;
  if (cert.document_type === "government_id" || cert.document_type === "background_check") {
    return false;
  }
  return !isCertificationExpired(cert.expires_at, now);
}
