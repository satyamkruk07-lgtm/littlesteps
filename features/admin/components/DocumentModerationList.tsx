"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { EmptyState } from "@/components/parent/EmptyState";
import { EyeIcon, FileTextIcon } from "@/components/provider/ProviderIcons";
import { VerificationBadge } from "@/components/provider/VerificationBadge";
import {
  adminGetDocumentSignedUrlAction,
  adminReviewCertificationAction,
  adminReviewDocumentAction,
  type AdminActionState,
} from "@/features/admin/actions";
import { formatDate } from "@/lib/parent/format";
import {
  CERTIFICATION_CATEGORY_LABELS,
  CERTIFICATION_STATUS_LABELS,
  isCertificationExpired,
  isCertificationExpiringSoon,
  type CertificationStatus,
} from "@/lib/provider/certification";
import { DOCUMENT_TYPE_LABELS, formatFileSize } from "@/lib/provider/format";
import type { AdminDocumentRow } from "@/types/admin";
import type { VerificationStatus } from "@/types/auth";

export function DocumentModerationList({
  documents,
}: {
  documents: AdminDocumentRow[];
}) {
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<AdminActionState>({ status: "idle" });
  const [isWorking, startTransition] = useTransition();

  const openSigned = (docId: string) => {
    setFeedback({ status: "idle" });
    startTransition(async () => {
      const res = await adminGetDocumentSignedUrlAction(docId);
      if (!res.ok || !res.url) {
        setFeedback({
          status: "error",
          message: res.error ?? "Unable to open signed preview.",
        });
        return;
      }
      window.open(res.url, "_blank", "noopener,noreferrer");
    });
  };

  const applyDecision = (docId: string, status: VerificationStatus) => {
    startTransition(async () => {
      const res = await adminReviewDocumentAction(docId, status, notesById[docId] ?? "");
      setFeedback(res);
    });
  };

  const applyCertDecision = (
    docId: string,
    certStatus: CertificationStatus,
    expiresAt: string | null,
  ) => {
    startTransition(async () => {
      const res = await adminReviewCertificationAction(
        docId,
        certStatus,
        notesById[docId] ?? "",
        expiresAt,
      );
      setFeedback(res);
    });
  };

  if (documents.length === 0) {
    return (
      <EmptyState
        icon={<FileTextIcon className="h-6 w-6" />}
        title="No documents match this view"
        description="Uploaded provider verification files will appear here for secure review via short-lived signed URLs."
      />
    );
  }

  return (
    <div className="space-y-4">
      {feedback.message ? (
        <div
          role={feedback.status === "error" ? "alert" : "status"}
          className={`rounded-2xl border px-4 py-3 text-xs font-medium ${
            feedback.status === "error"
              ? "border-[#E3A69A] bg-[#FFF1EE] text-[#8A2C1D]"
              : "border-[#9CD5BE] bg-mint-soft/75 text-[#1E543E]"
          }`}
        >
          {feedback.message}
        </div>
      ) : null}

      {documents.map((doc) => {
        const expired = isCertificationExpired(doc.expires_at);
        const expiringSoon = !expired && isCertificationExpiringSoon(doc.expires_at);

        return (
        <article
          key={doc.id}
          className="rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-5 shadow-[0_10px_28px_-24px_rgba(29,35,50,0.2)] space-y-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <VerificationBadge status={doc.verification_status} />
                <span className="rounded-full bg-surface px-2.5 py-0.5 text-[11px] font-medium text-foreground-muted">
                  {DOCUMENT_TYPE_LABELS[doc.document_type]}
                </span>
                {doc.certification_status ? (
                  <span className="rounded-full border border-[#AFCDE9] bg-sky-soft/75 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#224A70]">
                    Cert: {CERTIFICATION_STATUS_LABELS[doc.certification_status] ?? doc.certification_status}
                  </span>
                ) : null}
                {expired ? (
                  <span className="rounded-full border border-[#E8B2A7] bg-[#FFF0EC] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#8A2C1D]">
                    Expired
                  </span>
                ) : expiringSoon ? (
                  <span className="rounded-full border border-[#E7CD7E] bg-[#FFF7DF] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#7A5708]">
                    Expiring Soon
                  </span>
                ) : null}
              </div>
              <h2 className="truncate text-base font-bold text-foreground">
                {doc.original_filename}
              </h2>
              <p className="text-xs text-foreground-muted">
                Provider:{" "}
                {doc.provider ? (
                  <Link
                    href={`/admin/providers/${doc.provider.id}`}
                    className="font-semibold text-foreground underline underline-offset-2"
                  >
                    {doc.provider.organization_name}
                  </Link>
                ) : (
                  "Unknown"
                )}
                {doc.center ? ` · Centre: ${doc.center.name}` : ""}
                {doc.caregiver ? ` · Caregiver: ${doc.caregiver.display_name}` : ""}
              </p>
              <p className="font-mono text-[11px] text-foreground-muted">
                {formatFileSize(doc.file_size_bytes)} · {doc.mime_type} · Submitted{" "}
                {formatDate(doc.created_at)}
                {doc.issued_at ? ` · Issued ${formatDate(doc.issued_at)}` : ""}
                {doc.expires_at ? ` · Expires ${formatDate(doc.expires_at)}` : ""}
              </p>
              {doc.certification_category || doc.issuing_authority || doc.document_number || doc.malware_scan_status ? (
                <p className="font-mono text-[11px] text-foreground-muted">
                  {doc.certification_category
                    ? `Category: ${CERTIFICATION_CATEGORY_LABELS[doc.certification_category] ?? doc.certification_category}`
                    : ""}
                  {doc.issuing_authority ? ` · Authority: ${doc.issuing_authority}` : ""}
                  {doc.document_number ? ` · Ref: ${doc.document_number}` : ""}
                  {doc.malware_scan_status ? ` · Scan: ${doc.malware_scan_status}` : ""}
                </p>
              ) : null}
            </div>

            <button
              type="button"
              disabled={isWorking}
              onClick={() => openSigned(doc.id)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-foreground/15 bg-background px-4 py-2 text-xs font-semibold text-foreground hover:bg-surface disabled:opacity-60"
            >
              <EyeIcon className="h-3.5 w-3.5" />
              Open Signed URL (2m)
            </button>
          </div>

          {doc.reviewer_notes ? (
            <p className="rounded-xl bg-surface/75 px-3.5 py-2 text-xs text-foreground-muted">
              <strong className="text-foreground">Previous note:</strong> {doc.reviewer_notes}
            </p>
          ) : null}

          <div className="flex flex-col gap-3 border-t border-foreground/8 pt-3.5 sm:flex-row sm:items-center">
            <input
              type="text"
              value={notesById[doc.id] ?? ""}
              onChange={(e) =>
                setNotesById((prev) => ({ ...prev, [doc.id]: e.target.value }))
              }
              maxLength={500}
              aria-label="Optional reviewer note or rejection reason"
              placeholder="Optional reviewer note / rejection reason…"
              className="flex-1 rounded-xl border border-foreground/15 bg-background px-3 py-2 text-xs text-foreground"
            />
            <div className="flex flex-wrap gap-1.5 shrink-0">
              <button
                type="button"
                disabled={isWorking || doc.verification_status === "approved"}
                onClick={() => applyDecision(doc.id, "approved")}
                className="rounded-full bg-mint-accent px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-45"
              >
                Approve
              </button>
              <button
                type="button"
                disabled={isWorking || doc.verification_status === "under_review"}
                onClick={() => applyDecision(doc.id, "under_review")}
                className="rounded-full border border-[#AFCDE9] bg-sky-soft/75 px-3.5 py-1.5 text-xs font-semibold text-[#26547F] disabled:opacity-45"
              >
                Under Review
              </button>
              <button
                type="button"
                disabled={isWorking || doc.verification_status === "rejected"}
                onClick={() => applyDecision(doc.id, "rejected")}
                className="rounded-full border border-[#E8B2A7] bg-background px-3.5 py-1.5 text-xs font-semibold text-[#9E3121] disabled:opacity-45"
              >
                Reject
              </button>
              <button
                type="button"
                disabled={isWorking || doc.certification_status === "verified"}
                onClick={() => applyCertDecision(doc.id, "verified", doc.expires_at)}
                className="rounded-full border border-[#9CD5BE] bg-mint-soft/75 px-3.5 py-1.5 text-xs font-semibold text-[#1E543E] disabled:opacity-45"
              >
                Verify Cert
              </button>
              <button
                type="button"
                disabled={isWorking}
                onClick={() => applyCertDecision(doc.id, "resubmission_required", doc.expires_at)}
                className="rounded-full border border-[#E7CD7E] bg-[#FFF7DF] px-3.5 py-1.5 text-xs font-semibold text-[#7A5708] disabled:opacity-45"
              >
                Resubmit Req
              </button>
              <button
                type="button"
                disabled={isWorking}
                onClick={() => applyCertDecision(doc.id, "expired", doc.expires_at)}
                className="rounded-full border border-foreground/15 bg-surface px-3.5 py-1.5 text-xs font-semibold text-foreground-muted disabled:opacity-45"
              >
                Mark Expired
              </button>
            </div>
          </div>
        </article>
        );
      })}
    </div>
  );
}
