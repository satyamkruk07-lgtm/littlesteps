import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { io } from "next/cache";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import { ParentPageHeader } from "@/components/parent/ParentPageHeader";
import { DocumentModerationList } from "@/features/admin/components/DocumentModerationList";
import { getAdminDocumentsList } from "@/features/admin/queries";
import { requireRole } from "@/lib/auth/require-role";
import type { VerificationStatus } from "@/types/auth";

export const metadata: Metadata = {
  title: "Document Vault · Admin Console · Little Steps",
  description: "Review private provider verification uploads through short-lived signed URLs.",
};

const TABS: Array<{ key: "" | VerificationStatus; label: string; href: string }> = [
  { key: "", label: "All", href: "/admin/documents" },
  { key: "pending", label: "Pending", href: "/admin/documents?status=pending" },
  { key: "under_review", label: "Under Review", href: "/admin/documents?status=under_review" },
  { key: "approved", label: "Approved", href: "/admin/documents?status=approved" },
  { key: "rejected", label: "Rejected", href: "/admin/documents?status=rejected" },
  { key: "suspended", label: "Suspended", href: "/admin/documents?status=suspended" },
];

async function AdminDocumentsContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await io();
  const [, params] = await Promise.all([
    requireRole(["admin"], { nextPath: "/admin/documents" }),
    searchParams,
  ]);

  const rawStatus = typeof params.status === "string" ? params.status : "";
  const activeStatus = TABS.some((t) => t.key === rawStatus)
    ? (rawStatus as "" | VerificationStatus)
    : "";
  const rawCert = typeof params.cert === "string" ? params.cert : "";
  const activeCert =
    rawCert === "verified" ||
    rawCert === "resubmission_required" ||
    rawCert === "expired" ||
    rawCert === "pending"
      ? rawCert
      : "";

  const res = await getAdminDocumentsList(activeStatus, activeCert);

  return (
    <div className="space-y-6">
      <ParentPageHeader
        eyebrow="Control Centre"
        title="Private Document"
        accentWord="Vault"
        description="Files live in the private provider-documents bucket. Previews generate short-lived 120-second signed URLs server-side; raw bucket paths are never trusted from the client."
      />

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter documents by status">
        {TABS.map((tab) => {
          const isActive = !activeCert && activeStatus === tab.key;
          return (
            <Link
              key={tab.key || "all"}
              href={tab.href}
              role="tab"
              aria-selected={isActive}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                isActive
                  ? "border-foreground bg-foreground text-background"
                  : "border-foreground/12 bg-[#FFFDF9] text-foreground-muted hover:bg-surface hover:text-foreground"
              }`}
            >
              {tab.label}
            </Link>
          );
        })}
        {[
          { key: "verified", label: "Cert Verified", href: "/admin/documents?cert=verified" },
          {
            key: "resubmission_required",
            label: "Cert Resubmission",
            href: "/admin/documents?cert=resubmission_required",
          },
          { key: "expired", label: "Cert Expired", href: "/admin/documents?cert=expired" },
        ].map((tab) => {
          const isActive = activeCert === tab.key;
          return (
            <Link
              key={tab.key}
              href={tab.href}
              role="tab"
              aria-selected={isActive}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                isActive
                  ? "border-[#26547F] bg-[#26547F] text-white"
                  : "border-[#AFCDE9] bg-sky-soft/45 text-[#224A70] hover:bg-sky-soft"
              }`}
            >
              {tab.label}
            </Link>
          );
        })}
      </div>

      {res.error ? (
        <ErrorState message={res.error} />
      ) : (
        <DocumentModerationList documents={res.data} />
      )}
    </div>
  );
}

export default function AdminDocumentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<LoadingState cards={2} />}>
      <AdminDocumentsContent searchParams={searchParams} />
    </Suspense>
  );
}
