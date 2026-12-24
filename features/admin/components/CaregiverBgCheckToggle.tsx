"use client";

import { useState, useTransition } from "react";
import {
  adminModerateCaregiverAction,
  adminUpdateCaregiverFlagsAction,
  type AdminActionState,
} from "@/features/admin/actions";
import type { ContentModerationStatus } from "@/types/parent";

export function CaregiverBgCheckToggle({
  caregiverId,
  isBackgroundChecked,
  isActive,
  bio,
  approvedBio,
  bioModerationStatus,
}: {
  caregiverId: string;
  isBackgroundChecked: boolean;
  isActive: boolean;
  bio?: string | null;
  approvedBio?: string | null;
  bioModerationStatus?: ContentModerationStatus;
}) {
  const [notes, setNotes] = useState("");
  const [feedback, setFeedback] = useState<AdminActionState>({ status: "idle" });
  const [isPending, startTransition] = useTransition();

  return (
    <div className="space-y-3">
      {bio || approvedBio ? (
        <div className="space-y-2 rounded-xl border border-foreground/8 bg-surface/55 p-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] font-semibold text-foreground-muted uppercase">
              Bio Moderation
            </span>
            <span className="font-mono text-[10px] font-semibold text-foreground uppercase">
              {bioModerationStatus ?? "pending"}
            </span>
          </div>
          {bio ? (
            <p className="text-foreground">
              <strong className="text-[11px] text-foreground-muted">Submitted:</strong>{" "}
              {bio}
            </p>
          ) : null}
          {approvedBio ? (
            <p className="text-[#1E543E]">
              <strong className="text-[11px]">Approved Public:</strong> {approvedBio}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={isPending}
          onClick={() =>
            startTransition(async () => {
              const rpcRes = await adminModerateCaregiverAction(caregiverId, {
                backgroundChecked: !isBackgroundChecked,
                notes,
              });
              if (
                rpcRes.status === "error" &&
                rpcRes.message?.includes("20261224020000")
              ) {
                setFeedback(
                  await adminUpdateCaregiverFlagsAction(caregiverId, {
                    isBackgroundChecked: !isBackgroundChecked,
                  }),
                );
                return;
              }
              setFeedback(rpcRes);
            })
          }
          className={`rounded-full px-3 py-1.5 text-[11px] font-semibold transition disabled:opacity-60 ${
            isBackgroundChecked
              ? "border border-[#E8B2A7] bg-background text-[#9E3121]"
              : "bg-mint-accent text-white"
          }`}
        >
          {isBackgroundChecked ? "Revoke BG Verified" : "Approve BG Check"}
        </button>

        {bio ? (
          <>
            <button
              type="button"
              disabled={isPending}
              onClick={() =>
                startTransition(async () => {
                  setFeedback(
                    await adminModerateCaregiverAction(caregiverId, {
                      bioDecision: "approved",
                      notes,
                    }),
                  );
                })
              }
              className="rounded-full border border-[#9CD5BE] bg-mint-soft/75 px-3 py-1.5 text-[11px] font-semibold text-[#1E543E] hover:opacity-90 disabled:opacity-60"
            >
              Approve Bio
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={() =>
                startTransition(async () => {
                  setFeedback(
                    await adminModerateCaregiverAction(caregiverId, {
                      bioDecision: "rejected",
                      notes,
                    }),
                  );
                })
              }
              className="rounded-full border border-[#E8B2A7] bg-background px-3 py-1.5 text-[11px] font-semibold text-[#9E3121] hover:bg-[#FFF0EC] disabled:opacity-60"
            >
              Reject Bio
            </button>
          </>
        ) : null}

        <button
          type="button"
          disabled={isPending}
          onClick={() =>
            startTransition(async () => {
              const rpcRes = await adminModerateCaregiverAction(caregiverId, {
                isActive: !isActive,
                notes,
              });
              if (
                rpcRes.status === "error" &&
                rpcRes.message?.includes("20261224020000")
              ) {
                setFeedback(
                  await adminUpdateCaregiverFlagsAction(caregiverId, {
                    isActive: !isActive,
                  }),
                );
                return;
              }
              setFeedback(rpcRes);
            })
          }
          className="rounded-full border border-foreground/15 bg-background px-3 py-1.5 text-[11px] font-semibold text-foreground hover:bg-surface disabled:opacity-60"
        >
          {isActive ? "Deactivate" : "Reactivate"}
        </button>
      </div>

      <input
        type="text"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        maxLength={500}
        aria-label="Optional caregiver verification or bio moderation note"
        placeholder="Optional moderation note / reason…"
        className="w-full rounded-xl border border-foreground/15 bg-background px-3 py-1.5 text-xs text-foreground"
      />

      {feedback.message ? (
        <p
          role={feedback.status === "error" ? "alert" : "status"}
          className={`text-[11px] ${
            feedback.status === "error" ? "text-[#8A2C1D]" : "text-[#1E543E]"
          }`}
        >
          {feedback.message}
        </p>
      ) : null}
    </div>
  );
}
