import type { VerificationStatus } from "@/types/auth";
import type { DocumentType } from "@/types/provider";

export const DOCUMENT_TYPE_LABELS: Record<DocumentType, string> = {
  childcare_license: "Childcare License",
  government_id: "Government Photo ID",
  background_check: "Background Check Clearance",
  first_aid_certification: "First Aid & CPR Certification",
  safety_inspection: "Facility Safety Inspection",
  insurance_certificate: "Liability Insurance Certificate",
  other: "Supporting Document",
};

export const VERIFICATION_STATUS_META: Record<
  VerificationStatus,
  { label: string; badgeClass: string; dotClass: string; description: string }
> = {
  pending: {
    label: "Pending Review",
    badgeClass: "border-[#E9C98E] bg-sun-soft text-[#6D4E10]",
    dotClass: "bg-[#C79624]",
    description:
      "Submitted and awaiting administrator verification. Daycare centers stay private until approved.",
  },
  under_review: {
    label: "Under Review",
    badgeClass: "border-[#AFCDE9] bg-sky-soft text-[#26547F]",
    dotClass: "bg-sky-accent",
    description:
      "An administrator is actively reviewing your verification details and documents.",
  },
  approved: {
    label: "Verified",
    badgeClass: "border-[#9CD5BE] bg-mint-soft text-[#1E543E]",
    dotClass: "bg-mint-accent",
    description:
      "Verification approved. You can publish daycare centers publicly to Parent Discovery.",
  },
  rejected: {
    label: "Action Required",
    badgeClass: "border-[#E3A69A] bg-[#FFF1EE] text-[#8A2C1D]",
    dotClass: "bg-[#C94B38]",
    description:
      "Updates were requested by an administrator. Review the notes below and resubmit.",
  },
  suspended: {
    label: "Suspended",
    badgeClass: "border-[#E3A69A] bg-[#FFF1EE] text-[#8A2C1D]",
    dotClass: "bg-[#C94B38]",
    description:
      "Publishing is paused pending administrative resolution.",
  },
};

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function slugifyCenterName(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 120);
}

export function sanitizeUploadFilename(filename: string): string {
  const base = filename.split(/[/\\]/).pop() ?? "document";
  const cleaned = base
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^\.+/, "");
  return cleaned.slice(0, 120) || "document";
}
