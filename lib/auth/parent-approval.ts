import type { ParentApprovalStatus, UserProfileRecord } from "@/types/auth";

export const VALID_PARENT_APPROVAL_STATUSES: readonly ParentApprovalStatus[] = [
  "pending",
  "approved",
  "rejected",
  "suspended",
];

export function isValidParentApprovalStatus(
  value: string,
): value is ParentApprovalStatus {
  return VALID_PARENT_APPROVAL_STATUSES.includes(value as ParentApprovalStatus);
}

export function evaluateParentApprovalGate(
  profile: Pick<UserProfileRecord, "role" | "parent_approval_status" | "parent_rejection_reason"> | null | undefined,
): { allowed: boolean; status: ParentApprovalStatus; reason: string | null } {
  // Pre-migration compatibility when column is absent on fetched profile record
  const status: ParentApprovalStatus =
    profile?.parent_approval_status ?? "approved";

  if (status === "approved") {
    return { allowed: true, status, reason: null };
  }

  if (status === "rejected") {
    return {
      allowed: false,
      status,
      reason:
        profile?.parent_rejection_reason?.trim() ||
        "Your parent account application was not approved by an administrator.",
    };
  }

  if (status === "suspended") {
    return {
      allowed: false,
      status,
      reason:
        profile?.parent_rejection_reason?.trim() ||
        "Your parent account is currently suspended by an administrator.",
    };
  }

  return {
    allowed: false,
    status: "pending",
    reason:
      "Your parent account is pending administrator review. You can update settings and browse daycare centers while review completes.",
  };
}
