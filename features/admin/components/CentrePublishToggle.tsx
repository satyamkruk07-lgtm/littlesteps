"use client";

import { useState, useTransition } from "react";
import {
  adminToggleCenterPublishedAction,
  type AdminActionState,
} from "@/features/admin/actions";

export function CentrePublishToggle({
  centerId,
  isPublished,
  providerApproved,
}: {
  centerId: string;
  isPublished: boolean;
  providerApproved: boolean;
}) {
  const [feedback, setFeedback] = useState<AdminActionState>({ status: "idle" });
  const [isPending, startTransition] = useTransition();

  const toggle = (nextValue: boolean) => {
    startTransition(async () => {
      setFeedback(await adminToggleCenterPublishedAction(centerId, nextValue));
    });
  };

  return (
    <div className="space-y-3">
      {feedback.message ? (
        <div
          role={feedback.status === "error" ? "alert" : "status"}
          className={`rounded-xl border px-3 py-2 text-xs font-medium ${
            feedback.status === "error"
              ? "border-[#E3A69A] bg-[#FFF1EE] text-[#8A2C1D]"
              : "border-[#9CD5BE] bg-mint-soft/75 text-[#1E543E]"
          }`}
        >
          {feedback.message}
        </div>
      ) : null}

      <button
        type="button"
        disabled={isPending || (!isPublished && !providerApproved)}
        onClick={() => toggle(!isPublished)}
        className={`rounded-full px-4 py-2 text-xs font-semibold transition disabled:opacity-50 ${
          isPublished
            ? "border border-[#E8B2A7] bg-background text-[#9E3121] hover:bg-[#FFF0EC]"
            : "bg-mint-accent text-white hover:opacity-95"
        }`}
      >
        {isPending
          ? "Updating…"
          : isPublished
            ? "Unpublish Centre"
            : "Publish Centre"}
      </button>

      {!isPublished && !providerApproved ? (
        <p className="text-[11px] text-[#6D4E10]">
          Owning provider must be approved first before this centre can be published.
        </p>
      ) : null}
    </div>
  );
}
