"use client";

import { useState, useTransition } from "react";
import {
  adminUpdateCaregiverFlagsAction,
  type AdminActionState,
} from "@/features/admin/actions";

export function CaregiverBgCheckToggle({
  caregiverId,
  isBackgroundChecked,
  isActive,
}: {
  caregiverId: string;
  isBackgroundChecked: boolean;
  isActive: boolean;
}) {
  const [feedback, setFeedback] = useState<AdminActionState>({ status: "idle" });
  const [isPending, startTransition] = useTransition();

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={isPending}
          onClick={() =>
            startTransition(async () => {
              setFeedback(
                await adminUpdateCaregiverFlagsAction(caregiverId, {
                  isBackgroundChecked: !isBackgroundChecked,
                }),
              );
            })
          }
          className={`rounded-full px-3 py-1.5 text-[11px] font-semibold transition disabled:opacity-60 ${
            isBackgroundChecked
              ? "border border-[#E8B2A7] bg-background text-[#9E3121]"
              : "bg-mint-accent text-white"
          }`}
        >
          {isBackgroundChecked ? "Revoke BG Verified" : "Mark BG Checked"}
        </button>

        <button
          type="button"
          disabled={isPending}
          onClick={() =>
            startTransition(async () => {
              setFeedback(
                await adminUpdateCaregiverFlagsAction(caregiverId, {
                  isActive: !isActive,
                }),
              );
            })
          }
          className="rounded-full border border-foreground/15 bg-background px-3 py-1.5 text-[11px] font-semibold text-foreground hover:bg-surface disabled:opacity-60"
        >
          {isActive ? "Deactivate" : "Reactivate"}
        </button>
      </div>
      {feedback.status === "error" && feedback.message ? (
        <p role="alert" className="text-[11px] text-[#8A2C1D]">
          {feedback.message}
        </p>
      ) : null}
    </div>
  );
}
