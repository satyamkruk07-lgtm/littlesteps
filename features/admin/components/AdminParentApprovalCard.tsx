"use client";

import { useId, useState, useTransition } from "react";
import { adminReviewParentAccountAction } from "@/features/admin/actions";
import { formatDate } from "@/lib/parent/format";
import type { ParentApprovalStatus } from "@/types/auth";
import type { ParentApprovalLogRow } from "@/types/admin";

export interface AdminParentApprovalCardProps {
  parentId: string;
  currentStatus: ParentApprovalStatus;
  rejectionReason: string | null;
  logs: ParentApprovalLogRow[];
}

const BADGE_CLASS: Record<ParentApprovalStatus, string> = {
  pending: "border-[#E9C98E] bg-sun-soft text-[#6D4E10]",
  approved: "border-[#9CD5BE] bg-mint-soft text-[#1E543E]",
  rejected: "border-[#E3A69A] bg-[#FFF1EE] text-[#8A2C1D]",
  suspended: "border-[#E3A69A] bg-[#FFF1EE] text-[#8A2C1D]",
};

export function AdminParentApprovalCard({
  parentId,
  currentStatus,
  rejectionReason,
  logs,
}: AdminParentApprovalCardProps) {
  const publicReasonId = useId();
  const internalNotesId = useId();
  const [publicReason, setPublicReason] = useState(rejectionReason ?? "");
  const [internalNotes, setInternalNotes] = useState("");
  const [feedback, setFeedback] = useState<{
    status: "idle" | "success" | "error";
    message?: string;
  }>({ status: "idle" });
  const [isPending, startTransition] = useTransition();

  const submitDecision = (nextStatus: ParentApprovalStatus) => {
    setFeedback({ status: "idle" });
    startTransition(async () => {
      const res = await adminReviewParentAccountAction(
        parentId,
        nextStatus,
        publicReason,
        internalNotes,
      );
      setFeedback({
        status: res.status === "success" ? "success" : "error",
        message: res.message,
      });
      if (res.status === "success") {
        setInternalNotes("");
      }
    });
  };

  return (
    <section className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-foreground">
            Parent Account Approval Control
          </h2>
          <p className="mt-0.5 text-xs text-foreground-muted">
            Separate from email verification. Only approved parents can add children or submit bookings.
          </p>
        </div>
        <span
          className={`rounded-full border px-3 py-1 font-mono text-[11px] font-semibold uppercase ${BADGE_CLASS[currentStatus]}`}
        >
          {currentStatus}
        </span>
      </div>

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

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={publicReasonId} className="block text-xs font-semibold text-foreground">
            Generic Parent-Facing Reason{" "}
            <span className="font-normal text-foreground-muted">(shown if rejected/suspended)</span>
          </label>
          <textarea
            id={publicReasonId}
            rows={2}
            maxLength={500}
            value={publicReason}
            onChange={(e) => setPublicReason(e.target.value)}
            placeholder="Generic status update without internal staff notes…"
            className="mt-1.5 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2 text-xs text-foreground"
          />
        </div>

        <div>
          <label htmlFor={internalNotesId} className="block text-xs font-semibold text-foreground">
            Internal Moderation Notes{" "}
            <span className="font-normal text-foreground-muted">(Admin-only private ledger)</span>
          </label>
          <textarea
            id={internalNotesId}
            rows={2}
            maxLength={500}
            value={internalNotes}
            onChange={(e) => setInternalNotes(e.target.value)}
            placeholder="Internal review context (never visible to parent or provider)…"
            className="mt-1.5 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2 text-xs text-foreground"
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={isPending}
          onClick={() => submitDecision("approved")}
          className="rounded-full bg-[#1E543E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#174231] disabled:opacity-60"
        >
          {currentStatus === "suspended" || currentStatus === "rejected"
            ? "Reinstate / Approve"
            : "Approve Account"}
        </button>
        <button
          type="button"
          disabled={isPending}
          onClick={() => submitDecision("pending")}
          className="rounded-full border border-foreground/15 bg-background px-4 py-2 text-xs font-semibold text-foreground hover:bg-surface disabled:opacity-60"
        >
          Set Pending
        </button>
        <button
          type="button"
          disabled={isPending}
          onClick={() => submitDecision("rejected")}
          className="rounded-full border border-[#E3A69A] bg-background px-4 py-2 text-xs font-semibold text-[#9E3121] hover:bg-[#FFF0EC] disabled:opacity-60"
        >
          Reject Application
        </button>
        <button
          type="button"
          disabled={isPending}
          onClick={() => submitDecision("suspended")}
          className="rounded-full bg-[#B83B28] px-4 py-2 text-xs font-semibold text-white hover:bg-[#9E3121] disabled:opacity-60"
        >
          Suspend Account
        </button>
      </div>

      {logs.length > 0 ? (
        <div className="border-t border-foreground/8 pt-4">
          <p className="text-xs font-bold text-foreground">
            Approval Audit History ({logs.length})
          </p>
          <ul className="mt-2 space-y-2 text-xs">
            {logs.map((log) => (
              <li
                key={log.id}
                className="rounded-xl border border-foreground/8 bg-surface/55 px-3.5 py-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                  <span className="font-semibold text-foreground">
                    {log.previous_status} → {log.new_status}
                  </span>
                  <span className="text-foreground-muted">{formatDate(log.created_at)}</span>
                </div>
                {log.public_reason ? (
                  <p className="mt-1 text-foreground-muted">
                    Parent notice: {log.public_reason}
                  </p>
                ) : null}
                {log.internal_notes ? (
                  <p className="mt-0.5 text-[11px] text-[#8A3B24]">
                    Internal note: {log.internal_notes}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
