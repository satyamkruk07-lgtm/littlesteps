"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import {
  exportOwnAccountDataAction,
  grantOwnConsentAction,
  requestAccountErasureAction,
  withdrawOwnConsentAction,
} from "@/features/privacy/actions";
import {
  CONSENT_LABELS,
  type ConsentRecord,
  type ConsentType,
  type PrivacyRequestRecord,
} from "@/lib/security/privacy-rights";
import { formatDate } from "@/lib/parent/format";

export interface PrivacyRightsPanelProps {
  role: "parent" | "provider";
  schemaReady: boolean;
  consents: ConsentRecord[];
  requests: PrivacyRequestRecord[];
}

export function PrivacyRightsPanel({
  role,
  schemaReady,
  consents,
  requests,
}: PrivacyRightsPanelProps) {
  const [feedback, setFeedback] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);
  const [confirmPhrase, setConfirmPhrase] = useState("");
  const [erasureReason, setErasureReason] = useState("");
  const [showErasureForm, setShowErasureForm] = useState(false);
  const [isPending, startTransition] = useTransition();

  const visibleConsentTypes: ConsentType[] =
    role === "parent"
      ? [
          "terms_of_service",
          "privacy_policy",
          "parental_guardian_authority",
          "essential_cookies",
        ]
      : ["terms_of_service", "privacy_policy", "essential_cookies"];

  const consentMap = new Map(consents.map((c) => [c.consent_type, c]));

  const handleConsentToggle = (type: ConsentType, currentlyGranted: boolean) => {
    setFeedback(null);
    startTransition(async () => {
      const res = currentlyGranted
        ? await withdrawOwnConsentAction(type)
        : await grantOwnConsentAction(type);
      setFeedback({ tone: res.ok ? "success" : "error", text: res.message });
    });
  };

  const handleExport = () => {
    setFeedback(null);
    startTransition(async () => {
      const res = await exportOwnAccountDataAction();
      if (!res.ok || !res.jsonPayload || !res.filename) {
        setFeedback({ tone: "error", text: res.message });
        return;
      }

      // Ephemeral browser-memory download immediately revoked after click.
      const blob = new Blob([res.jsonPayload], { type: "application/json" });
      const blobUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = blobUrl;
      anchor.download = res.filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);

      setFeedback({ tone: "success", text: res.message });
    });
  };

  const handleErasureSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await requestAccountErasureAction({
        confirmationPhrase: confirmPhrase,
        reason: erasureReason,
      });
      if (!res.ok) {
        setFeedback({ tone: "error", text: res.message });
      }
    });
  };

  return (
    <div className="space-y-5">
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

      <section className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-foreground">
              Consent Records &amp; Notices
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-foreground-muted">
              Manage your recorded privacy affirmations and review draft{" "}
              <Link href="/privacy" className="underline text-foreground">
                Privacy
              </Link>
              ,{" "}
              <Link href="/terms" className="underline text-foreground">
                Terms
              </Link>
              , and{" "}
              <Link href="/cookies" className="underline text-foreground">
                Cookie
              </Link>{" "}
              notices.
            </p>
          </div>
          {!schemaReady ? (
            <span className="rounded-full border border-[#E9C98E] bg-sun-soft px-3 py-1 font-mono text-[10px] font-semibold text-[#6D4E10]">
              Migration 20261224030000 Pending
            </span>
          ) : null}
        </div>

        <div className="space-y-3">
          {visibleConsentTypes.map((type) => {
            const record = consentMap.get(type);
            const granted = record?.status === "granted";
            return (
              <div
                key={type}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-foreground/8 bg-surface/55 p-4"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-foreground">
                    {CONSENT_LABELS[type].title}
                  </p>
                  <p className="mt-0.5 text-xs text-foreground-muted">
                    {CONSENT_LABELS[type].purpose}
                  </p>
                  {record ? (
                    <p className="mt-1 font-mono text-[11px] text-foreground-muted">
                      Status: {record.status.toUpperCase()} · Version {record.policy_version} · Updated{" "}
                      {formatDate(record.updated_at)}
                    </p>
                  ) : (
                    <p className="mt-1 font-mono text-[11px] text-foreground-muted">
                      Not recorded in database consent ledger yet.
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => handleConsentToggle(type, granted)}
                  className={`rounded-full px-4 py-1.5 text-xs font-semibold transition disabled:opacity-60 ${
                    granted
                      ? "border border-[#E8B2A7] bg-background text-[#9E3121] hover:bg-[#FFF0EC]"
                      : "bg-foreground text-background hover:bg-foreground/90"
                  }`}
                >
                  {granted ? "Withdraw" : "Affirm & Record"}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      <section className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6 space-y-3">
        <h2 className="text-base font-bold text-foreground">Export Your Account Data</h2>
        <p className="text-xs leading-relaxed text-foreground-muted">
          Download a JSON archive of your own profile, consents,{" "}
          {role === "parent"
            ? "minimized child profiles, bookings, subscriptions, demo payments, and reviews"
            : "account notifications and privacy logs"}{" "}
          without exposing internal security tokens or other users&apos; records. Rate-limited
          to 3 exports per day.
        </p>
        <button
          type="button"
          disabled={isPending}
          onClick={handleExport}
          className="inline-flex items-center rounded-full border border-foreground/15 bg-background px-5 py-2.5 text-xs font-semibold text-foreground transition hover:bg-surface disabled:opacity-60"
        >
          {isPending ? "Preparing Secure Export…" : "Download JSON Data Export"}
        </button>
      </section>

      <section className="rounded-[1.75rem] border border-[#E8B2A7] bg-[#FFF8F6] p-6 space-y-3">
        <h2 className="text-base font-bold text-[#8A2C1D]">
          Account Erasure &amp; Anonymization
        </h2>
        <p className="text-xs leading-relaxed text-[#7B352A]">
          Requesting account erasure immediately signs out active sessions, anonymizes
          personal profile identifiers{role === "parent" ? " and child names" : ""}, and
          retains non-PII financial/booking audit records where required by booking history or
          active center obligations (requiring Administrator review if active bookings remain).
        </p>

        {!showErasureForm ? (
          <button
            type="button"
            onClick={() => setShowErasureForm(true)}
            className="inline-flex items-center rounded-full border border-[#E3A69A] bg-background px-4 py-2 text-xs font-semibold text-[#9E3121] hover:bg-[#FFF0EC]"
          >
            Request Account Erasure…
          </button>
        ) : (
          <form onSubmit={handleErasureSubmit} className="space-y-3 pt-1">
            <div>
              <label className="block text-xs font-semibold text-[#8A2C1D]">
                Type <code>DELETE MY ACCOUNT</code> to confirm
              </label>
              <input
                type="text"
                value={confirmPhrase}
                onChange={(e) => setConfirmPhrase(e.target.value)}
                required
                placeholder="DELETE MY ACCOUNT"
                className="mt-1 w-full rounded-xl border border-[#E3A69A] bg-background px-3.5 py-2 text-sm text-foreground"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#8A2C1D]">
                Reason (optional)
              </label>
              <input
                type="text"
                value={erasureReason}
                onChange={(e) => setErasureReason(e.target.value)}
                maxLength={300}
                placeholder="Optional note"
                className="mt-1 w-full rounded-xl border border-[#E3A69A] bg-background px-3.5 py-2 text-sm text-foreground"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={isPending}
                className="rounded-full bg-[#B83B28] px-5 py-2 text-xs font-semibold text-white transition hover:bg-[#9E3121] disabled:opacity-60"
              >
                {isPending ? "Processing…" : "Confirm Account Erasure"}
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={() => {
                  setShowErasureForm(false);
                  setConfirmPhrase("");
                }}
                className="rounded-full border border-foreground/15 bg-background px-4 py-2 text-xs font-semibold text-foreground"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {requests.length > 0 ? (
          <div className="border-t border-[#E3A69A]/50 pt-3">
            <p className="text-[11px] font-semibold text-[#8A2C1D]">
              Recent Privacy Requests
            </p>
            <ul className="mt-1.5 space-y-1 text-[11px] font-mono text-[#7B352A]">
              {requests.slice(0, 5).map((r) => (
                <li key={r.id}>
                  {r.request_type.toUpperCase()} · {r.status.toUpperCase()} ·{" "}
                  {formatDate(r.requested_at)}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>
    </div>
  );
}
