"use client";

import Link from "next/link";
import { useId, useRef, useState, useTransition } from "react";
import { ConfirmDialog } from "@/components/parent/ConfirmDialog";
import { EmptyState } from "@/components/parent/EmptyState";
import { TrashIcon } from "@/components/parent/ParentIcons";
import {
  EyeIcon,
  FileTextIcon,
  LockIcon,
  UploadIcon,
} from "@/components/provider/ProviderIcons";
import { VerificationBadge } from "@/components/provider/VerificationBadge";
import {
  deleteProviderDocumentAction,
  finalizeProviderDocumentRecordAction,
  getProviderDocumentSignedUrlAction,
  prepareProviderDocumentUploadAction,
} from "@/features/provider/actions";
import { formatDate } from "@/lib/parent/format";
import {
  CERTIFICATION_CATEGORY_LABELS,
  CERTIFICATION_STATUS_LABELS,
  isCertificationExpired,
  isCertificationExpiringSoon,
  type CertificationCategory,
} from "@/lib/provider/certification";
import { DOCUMENT_TYPE_LABELS, formatFileSize } from "@/lib/provider/format";
import {
  ALLOWED_DOCUMENT_MIMES,
  VALID_DOCUMENT_TYPES,
  validateDocumentFile,
} from "@/lib/provider/validation";
import { createClient } from "@/lib/supabase/client";
import type { DocumentType, ProviderDocumentRecord } from "@/types/provider";

export interface DocumentUploadManagerProps {
  hasProviderProfile: boolean;
  documents: ProviderDocumentRecord[];
  centers: Array<{ id: string; name: string }>;
  caregivers: Array<{ id: string; display_name: string; center_id: string }>;
}

export function DocumentUploadManager({
  hasProviderProfile,
  documents,
  centers,
  caregivers,
}: DocumentUploadManagerProps) {
  const typeId = useId();
  const certCatId = useId();
  const authorityId = useId();
  const docNumId = useId();
  const issuedId = useId();
  const centerIdField = useId();
  const cgIdField = useId();
  const expiresId = useId();
  const fileInputId = useId();
  const fileRef = useRef<HTMLInputElement>(null);

  const [documentType, setDocumentType] = useState<DocumentType>("childcare_license");
  const [certificationCategory, setCertificationCategory] =
    useState<CertificationCategory>("childcare_license");
  const [issuingAuthority, setIssuingAuthority] = useState("");
  const [documentNumber, setDocumentNumber] = useState("");
  const [issuedAt, setIssuedAt] = useState("");
  const [centerId, setCenterId] = useState("");
  const [caregiverId, setCaregiverId] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [replaceDoc, setReplaceDoc] = useState<ProviderDocumentRecord | null>(null);

  const [uploadStage, setUploadStage] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [feedback, setFeedback] = useState<{ tone: "success" | "error"; text: string } | null>(
    null,
  );
  const [deletingDoc, setDeletingDoc] = useState<ProviderDocumentRecord | null>(null);
  const [isWorking, startTransition] = useTransition();

  const filteredCaregivers = centerId
    ? caregivers.filter((cg) => cg.center_id === centerId)
    : caregivers;

  const handleUploadSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFeedback(null);

    const fileError = validateDocumentFile(selectedFile);
    if (fileError || !selectedFile) {
      setFeedback({ tone: "error", text: fileError ?? "Please select a file." });
      return;
    }

    startTransition(async () => {
      try {
        setUploadStage("Validating permissions & path…");
        setUploadProgress(20);

        const prep = await prepareProviderDocumentUploadAction({
          documentType,
          originalFilename: selectedFile.name,
          mimeType: selectedFile.type,
          fileSizeBytes: selectedFile.size,
          replaceDocumentId: replaceDoc?.id ?? null,
        });

        if (!prep.ok || !prep.storagePath) {
          setFeedback({
            tone: "error",
            text: prep.error ?? "Upload authorization failed.",
          });
          setUploadStage(null);
          setUploadProgress(0);
          return;
        }

        setUploadStage("Uploading securely to private vault…");
        setUploadProgress(55);

        const supabase = createClient();
        const { error: uploadError } = await supabase.storage
          .from("provider-documents")
          .upload(prep.storagePath, selectedFile, {
            contentType: selectedFile.type,
            upsert: Boolean(prep.isReplace),
          });

        if (uploadError) {
          setFeedback({
            tone: "error",
            text: "Storage upload failed. Locked documents cannot be overwritten; ensure file type and size meet requirements.",
          });
          setUploadStage(null);
          setUploadProgress(0);
          return;
        }

        setUploadStage("Recording metadata…");
        setUploadProgress(85);

        const finalized = await finalizeProviderDocumentRecordAction({
          storagePath: prep.storagePath,
          documentType,
          originalFilename: selectedFile.name,
          mimeType: selectedFile.type,
          fileSizeBytes: selectedFile.size,
          centerId: centerId || null,
          caregiverId: caregiverId || null,
          certificationCategory,
          issuingAuthority: issuingAuthority.trim() || null,
          documentNumber: documentNumber.trim() || null,
          issuedAt: issuedAt || null,
          expiresAt: expiresAt || null,
          replaceDocumentId: replaceDoc?.id ?? null,
        });

        setUploadProgress(100);
        setUploadStage(null);

        if (finalized.status === "error") {
          setFeedback({
            tone: "error",
            text: finalized.message ?? "Could not save document metadata.",
          });
          return;
        }

        setFeedback({
          tone: "success",
          text: finalized.message ?? "Document submitted successfully.",
        });
        setSelectedFile(null);
        setReplaceDoc(null);
        setIssuingAuthority("");
        setDocumentNumber("");
        setIssuedAt("");
        setExpiresAt("");
        if (fileRef.current) fileRef.current.value = "";
      } catch {
        setUploadStage(null);
        setUploadProgress(0);
        setFeedback({
          tone: "error",
          text: "An unexpected error occurred while uploading the document.",
        });
      }
    });
  };

  const handleViewSigned = (doc: ProviderDocumentRecord) => {
    setFeedback(null);
    startTransition(async () => {
      const res = await getProviderDocumentSignedUrlAction(doc.id);
      if (!res.ok || !res.url) {
        setFeedback({
          tone: "error",
          text: res.error ?? "Unable to create signed preview link.",
        });
        return;
      }
      window.open(res.url, "_blank", "noopener,noreferrer");
    });
  };

  const handleConfirmDelete = () => {
    if (!deletingDoc) return;
    startTransition(async () => {
      const res = await deleteProviderDocumentAction(deletingDoc.id);
      setFeedback({
        tone: res.status === "success" ? "success" : "error",
        text: res.message ?? "Operation finished.",
      });
      if (res.status === "success") {
        setDeletingDoc(null);
      }
    });
  };

  if (!hasProviderProfile) {
    return (
      <EmptyState
        icon={<FileTextIcon className="h-6 w-6" />}
        title="Complete your organization profile first"
        description="A provider organization record is required before documents can be uploaded to the private verification vault."
        actionLabel="Go to Provider Profile"
        actionHref="/provider/profile"
      />
    );
  }

  return (
    <div className="space-y-8">
      <form
        onSubmit={handleUploadSubmit}
        className="rounded-[1.75rem] border border-foreground/10 bg-[#FFFDF9] p-6 shadow-[0_14px_34px_-26px_rgba(29,35,50,0.22)] space-y-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-foreground">
              {replaceDoc
                ? `Replace Document: ${replaceDoc.original_filename}`
                : "Upload Verification Document"}
            </h2>
            <p className="mt-1 text-xs text-foreground-muted">
              Files are stored privately in <code className="rounded bg-surface px-1 py-0.5 font-mono text-[10px]">provider-documents</code>{" "}
              (PDF, JPEG, PNG, or WebP · max 10 MB). No public URLs are generated.
            </p>
          </div>
          {replaceDoc ? (
            <button
              type="button"
              onClick={() => setReplaceDoc(null)}
              className="rounded-full border border-foreground/15 px-3.5 py-1.5 text-xs font-semibold text-foreground hover:bg-surface"
            >
              Cancel Replace
            </button>
          ) : null}
        </div>

        {feedback ? (
          <div
            role={feedback.tone === "error" ? "alert" : "status"}
            className={`rounded-2xl border px-4 py-3 text-xs font-medium ${
              feedback.tone === "error"
                ? "border-[#E3A69A] bg-[#FFF1EE] text-[#8A2C1D]"
                : "border-[#9CD5BE] bg-mint-soft/75 text-[#1E543E]"
            }`}
          >
            {feedback.text}
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor={typeId} className="block text-xs font-semibold text-foreground">
              Document category
            </label>
            <select
              id={typeId}
              value={documentType}
              onChange={(e) => setDocumentType(e.target.value as DocumentType)}
              className="mt-1.5 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2.5 text-sm text-foreground"
            >
              {VALID_DOCUMENT_TYPES.map((dt) => (
                <option key={dt} value={dt}>
                  {DOCUMENT_TYPE_LABELS[dt]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor={centerIdField} className="block text-xs font-semibold text-foreground">
              Linked centre <span className="font-normal text-foreground-muted">(optional)</span>
            </label>
            <select
              id={centerIdField}
              value={centerId}
              onChange={(e) => {
                setCenterId(e.target.value);
                setCaregiverId("");
              }}
              className="mt-1.5 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2.5 text-sm text-foreground"
            >
              <option value="">Organization-wide</option>
              {centers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor={cgIdField} className="block text-xs font-semibold text-foreground">
              Linked caregiver <span className="font-normal text-foreground-muted">(optional)</span>
            </label>
            <select
              id={cgIdField}
              value={caregiverId}
              onChange={(e) => setCaregiverId(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2.5 text-sm text-foreground"
            >
              <option value="">None</option>
              {filteredCaregivers.map((cg) => (
                <option key={cg.id} value={cg.id}>
                  {cg.display_name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor={expiresId} className="block text-xs font-semibold text-foreground">
              Expiry date <span className="font-normal text-foreground-muted">(optional)</span>
            </label>
            <input
              id={expiresId}
              type="date"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2.5 text-sm text-foreground"
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor={certCatId} className="block text-xs font-semibold text-foreground">
              Safety certification category
            </label>
            <select
              id={certCatId}
              value={certificationCategory}
              onChange={(e) => setCertificationCategory(e.target.value as CertificationCategory)}
              className="mt-1.5 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2.5 text-sm text-foreground"
            >
              {(Object.keys(CERTIFICATION_CATEGORY_LABELS) as CertificationCategory[]).map((cat) => (
                <option key={cat} value={cat}>
                  {CERTIFICATION_CATEGORY_LABELS[cat]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor={authorityId} className="block text-xs font-semibold text-foreground">
              Issuing authority <span className="font-normal text-foreground-muted">(optional)</span>
            </label>
            <input
              id={authorityId}
              type="text"
              maxLength={150}
              value={issuingAuthority}
              onChange={(e) => setIssuingAuthority(e.target.value)}
              placeholder="e.g. Municipal Fire Dept / Red Cross"
              className="mt-1.5 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2.5 text-sm text-foreground"
            />
          </div>

          <div>
            <label htmlFor={docNumId} className="block text-xs font-semibold text-foreground">
              Certificate / license no. <span className="font-normal text-foreground-muted">(optional)</span>
            </label>
            <input
              id={docNumId}
              type="text"
              maxLength={80}
              value={documentNumber}
              onChange={(e) => setDocumentNumber(e.target.value)}
              placeholder="Private — never shown publicly"
              className="mt-1.5 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2.5 text-sm text-foreground"
            />
          </div>

          <div>
            <label htmlFor={issuedId} className="block text-xs font-semibold text-foreground">
              Issued date <span className="font-normal text-foreground-muted">(optional)</span>
            </label>
            <input
              id={issuedId}
              type="date"
              value={issuedAt}
              onChange={(e) => setIssuedAt(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2.5 text-sm text-foreground"
            />
          </div>
        </div>

        <div className="rounded-2xl border border-dashed border-foreground/20 bg-surface/55 p-5">
          <label
            htmlFor={fileInputId}
            className="flex cursor-pointer flex-col items-center gap-2 text-center"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-peach-soft text-[#8A3B24]">
              <UploadIcon className="h-5 w-5" />
            </span>
            <span className="text-sm font-semibold text-foreground">
              {selectedFile
                ? `${selectedFile.name} (${formatFileSize(selectedFile.size)})`
                : "Choose PDF, JPEG, PNG, or WebP file"}
            </span>
            <span className="text-xs text-foreground-muted">
              Maximum size 10 MB · Stored under your private user prefix
            </span>
            <input
              ref={fileRef}
              id={fileInputId}
              type="file"
              accept={ALLOWED_DOCUMENT_MIMES.join(",")}
              onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
              className="sr-only"
            />
          </label>
        </div>

        {uploadStage ? (
          <div className="space-y-1.5" role="status">
            <div className="flex items-center justify-between text-xs font-medium text-foreground">
              <span>{uploadStage}</span>
              <span className="font-mono">{uploadProgress}%</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-surface-muted">
              <div
                className="h-full rounded-full bg-mint-accent transition-all duration-300"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={isWorking || !selectedFile}
            className="inline-flex items-center gap-2 rounded-full bg-foreground px-6 py-2.5 text-sm font-semibold text-background transition hover:bg-foreground/90 disabled:opacity-55"
          >
            <UploadIcon className="h-4 w-4" />
            {isWorking
              ? "Uploading…"
              : replaceDoc
                ? "Upload Replacement & Resubmit"
                : "Upload Document"}
          </button>
          <p className="text-xs text-foreground-muted">
            Replacing a rejected document resets status to <strong className="text-foreground">Pending Review</strong>.
          </p>
        </div>
      </form>

      <section className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-foreground">Submitted Documents</h2>
          <span className="font-mono text-xs text-foreground-muted">
            {documents.length} file{documents.length === 1 ? "" : "s"}
          </span>
        </div>

        {documents.length === 0 ? (
          <EmptyState
            icon={<FileTextIcon className="h-6 w-6" />}
            title="No verification documents uploaded yet"
            description="Upload your childcare license, ID, insurance, or safety inspection certificates so an administrator can review your organization."
            secondaryAction={
              <Link
                href="/provider/daycare-centres"
                className="text-xs font-semibold text-foreground underline underline-offset-4"
              >
                Manage Daycare Centres
              </Link>
            }
          />
        ) : (
          <div className="space-y-3">
            {documents.map((doc) => {
              const isLocked =
                doc.verification_status === "under_review" ||
                doc.verification_status === "approved" ||
                doc.verification_status === "suspended";
              const expired = isCertificationExpired(doc.expires_at);
              const expiringSoon = !expired && isCertificationExpiringSoon(doc.expires_at);

              return (
                <article
                  key={doc.id}
                  className="flex flex-col gap-4 rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-5 shadow-[0_10px_28px_-24px_rgba(29,35,50,0.2)] sm:flex-row sm:items-start sm:justify-between"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <VerificationBadge status={doc.verification_status} />
                      <span className="rounded-full bg-surface px-2.5 py-0.5 text-[11px] font-medium text-foreground-muted">
                        {DOCUMENT_TYPE_LABELS[doc.document_type]}
                      </span>
                      {doc.certification_status ? (
                        <span className="rounded-full border border-[#AFCDE9] bg-sky-soft/65 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#224A70]">
                          Cert: {CERTIFICATION_STATUS_LABELS[doc.certification_status] ?? doc.certification_status}
                        </span>
                      ) : null}
                      {expired ? (
                        <span className="rounded-full border border-[#E8B2A7] bg-[#FFF0EC] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#8A2C1D]">
                          Expired
                        </span>
                      ) : expiringSoon ? (
                        <span className="rounded-full border border-[#E7CD7E] bg-[#FFF7DF] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#7A5708]">
                          Expiring within 30d
                        </span>
                      ) : null}
                      {isLocked ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-foreground/12 bg-surface-muted px-2 py-0.5 font-mono text-[10px] font-semibold text-foreground-muted">
                          <LockIcon className="h-3 w-3" />
                          Locked
                        </span>
                      ) : null}
                    </div>

                    <h3 className="truncate text-sm font-bold text-foreground">
                      {doc.original_filename}
                    </h3>
                    <p className="text-xs text-foreground-muted">
                      {formatFileSize(doc.file_size_bytes)} · {doc.mime_type} · Uploaded{" "}
                      {formatDate(doc.created_at)}
                      {doc.issued_at ? ` · Issued ${formatDate(doc.issued_at)}` : ""}
                      {doc.expires_at ? ` · Expires ${formatDate(doc.expires_at)}` : ""}
                    </p>
                    {doc.issuing_authority || doc.document_number || doc.malware_scan_status ? (
                      <p className="font-mono text-[11px] text-foreground-muted">
                        {doc.issuing_authority ? `Authority: ${doc.issuing_authority}` : ""}
                        {doc.document_number ? ` · Ref: ${doc.document_number}` : ""}
                        {doc.malware_scan_status ? ` · Scan: ${doc.malware_scan_status}` : ""}
                      </p>
                    ) : null}

                    {doc.reviewer_notes ? (
                      <p className="mt-2 rounded-xl border border-[#E3A69A] bg-[#FFF1EE] px-3 py-2 text-xs text-[#8A2C1D]">
                        <strong>Reviewer feedback:</strong> {doc.reviewer_notes}
                      </p>
                    ) : null}

                    {isLocked ? (
                      <p className="text-[11px] text-foreground-muted">
                        This file is locked while under review, approved, or suspended. To
                        submit an updated certificate, upload a new document entry above.
                      </p>
                    ) : null}
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isWorking}
                      onClick={() => handleViewSigned(doc)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-foreground/15 bg-background px-3.5 py-1.5 text-xs font-semibold text-foreground hover:bg-surface disabled:opacity-60"
                    >
                      <EyeIcon className="h-3.5 w-3.5" />
                      View (2 min)
                    </button>

                    {!isLocked ? (
                      <>
                        <button
                          type="button"
                          disabled={isWorking}
                          onClick={() => {
                            setReplaceDoc(doc);
                            setDocumentType(doc.document_type);
                            if (doc.certification_category) {
                              setCertificationCategory(doc.certification_category);
                            }
                            setIssuingAuthority(doc.issuing_authority ?? "");
                            setDocumentNumber(doc.document_number ?? "");
                            setIssuedAt(doc.issued_at ?? "");
                            setCenterId(doc.center_id ?? "");
                            setCaregiverId(doc.caregiver_id ?? "");
                            setExpiresAt(doc.expires_at ?? "");
                            window.scrollTo({ top: 0, behavior: "smooth" });
                          }}
                          className="rounded-full border border-foreground/15 bg-surface px-3.5 py-1.5 text-xs font-semibold text-foreground hover:bg-peach-soft/60 disabled:opacity-60"
                        >
                          {doc.verification_status === "rejected" ||
                          doc.certification_status === "resubmission_required" ||
                          doc.certification_status === "expired"
                            ? "Resubmit"
                            : "Replace"}
                        </button>
                        <button
                          type="button"
                          disabled={isWorking}
                          onClick={() => setDeletingDoc(doc)}
                          aria-label={`Delete ${doc.original_filename}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#E8B2A7] bg-background text-[#9E3121] hover:bg-[#FFF0EC] disabled:opacity-60"
                        >
                          <TrashIcon className="h-3.5 w-3.5" />
                        </button>
                      </>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(deletingDoc)}
        title="Delete this document?"
        description="This permanently removes the database record and its private file from storage. Only pending or rejected documents can be removed."
        confirmLabel="Delete Document"
        cancelLabel="Keep"
        pending={isWorking}
        onConfirm={handleConfirmDelete}
        onCancel={() => {
          if (!isWorking) setDeletingDoc(null);
        }}
      />
    </div>
  );
}
