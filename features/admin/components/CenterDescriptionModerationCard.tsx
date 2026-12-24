"use client";

import { useState, useTransition } from "react";
import {
  adminModerateCenterDescriptionAction,
  type AdminActionState,
} from "@/features/admin/actions";
import type { ContentModerationStatus } from "@/types/parent";

export function CenterDescriptionModerationCard({
  centerId,
  submittedDescription,
  approvedDescription,
  moderationStatus,
  rejectionReason,
}: {
  centerId: string;
  submittedDescription: string | null;
  approvedDescription?: string | null;
  moderationStatus?: ContentModerationStatus;
  rejectionReason?: string | null;
}) {
  const [notes, setNotes] = useState("");
  const [feedback, setFeedback] = useState<AdminActionState>({ status: "idle" });
  const [isPending, startTransition] = useTransition();

  const statusLabel = moderationStatus ?? "pending";

  const handleDecision = (decision: "approved" | "rejected") => {
    startTransition(async () => {
      const res = await adminModerateCenterDescriptionAction(
        centerId,
        decision,
        notes,
      );
      setFeedback(res);
      if (res.status === "success") {
        setNotes("");
      }
    });
  };

  return (
    <section className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold text-foreground">
          Public Description Moderation
        </h2>
        <span
          className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${
            statusLabel === "approved"
              ? "border-[#9CD5BE] bg-mint-soft text-[#1E543E]"
              : statusLabel === "rejected"
                ? "border-[#E8B2A7] bg-[#FFF0EC] text-[#8A2C1D]"
                : "border-[#EAD389] bg-sun-soft text-[#6F5512]"
          }`}
        >
          {statusLabel}
        </span>
      </div>

      {feedback.message ? (
        <p
          role={feedback.status === "error" ? "alert" : "status"}
          className={`rounded-xl px-3.5 py-2.5 text-xs font-medium ${
            feedback.status === "error"
              ? "bg-[#FFF1EE] text-[#8A2C1D]"
              : "bg-mint-soft/75 text-[#1E543E]"
          }`}
        >
          {feedback.message}
        </p>
      ) : null}

      <div className="space-y-3 text-xs">
        <div className="rounded-xl border border-foreground/8 bg-surface/60 p-3.5">
          <p className="font-mono text-[10px] font-semibold text-foreground-muted uppercase">
            Provider-Submitted Description
          </p>
          <p className="mt-1 whitespace-pre-wrap text-foreground">
            {submittedDescription || "No description submitted."}
          </p>
        </div>

        <div className="rounded-xl border border-foreground/8 bg-background p-3.5">
          <p className="font-mono text-[10px] font-semibold text-foreground-muted uppercase">
            Currently Approved Public Copy
          </p>
          <p className="mt-1 whitespace-pre-wrap text-foreground">
            {approvedDescription ?? "No approved public description yet."}
          </p>
        </div>

        {rejectionReason ? (
          <p className="rounded-xl bg-[#FFF1EE] px-3 py-2 text-[11px] text-[#8A2C1D]">
            <strong>Rejection reason:</strong> {rejectionReason}
          </p>
        ) : null}
      </div>

      <div className="space-y-2.5 border-t border-foreground/8 pt-3">
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
          maxLength={500}
          aria-label="Description moderation note or rejection reason"
          placeholder="Optional moderation note / reason (e.g., if personal contact details were included)…"
          className="w-full rounded-xl border border-foreground/15 bg-background px-3 py-2 text-xs text-foreground"
        />
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={isPending}
            onClick={() => handleDecision("approved")}
            className="rounded-full bg-mint-accent px-4 py-1.5 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-60"
          >
            Approve Public Copy
          </button>
          <button
            type="button"
            disabled={isPending}
            onClick={() => handleDecision("rejected")}
            className="rounded-full border border-[#E8B2A7] bg-background px-4 py-1.5 text-xs font-semibold text-[#9E3121] hover:bg-[#FFF0EC] disabled:opacity-60"
          >
            Reject Update
          </button>
        </div>
      </div>
    </section>
  );
}
