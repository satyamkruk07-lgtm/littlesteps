"use client";

import { useState, useTransition } from "react";
import {
  requestPasswordResetFromSettingsAction,
  type SimpleActionState,
} from "@/features/parent/actions";

export function PasswordResetRequestButton() {
  const [feedback, setFeedback] = useState<SimpleActionState>({ status: "idle" });
  const [isPending, startTransition] = useTransition();

  const handleClick = () => {
    startTransition(async () => {
      const res = await requestPasswordResetFromSettingsAction();
      setFeedback(res);
    });
  };

  return (
    <div className="space-y-3">
      {feedback.status === "success" && feedback.message ? (
        <div
          role="status"
          className="rounded-2xl border border-[#9CD5BE] bg-mint-soft/75 px-4 py-3 text-xs font-medium text-[#1E543E]"
        >
          {feedback.message}
        </div>
      ) : null}

      {feedback.status === "error" && feedback.message ? (
        <div
          role="alert"
          className="rounded-2xl border border-[#E3A69A] bg-[#FFF1EE] px-4 py-3 text-xs font-medium text-[#8A2C1D]"
        >
          {feedback.message}
        </div>
      ) : null}

      <button
        type="button"
        disabled={isPending}
        onClick={handleClick}
        className="inline-flex items-center justify-center rounded-full border border-foreground/15 bg-background px-5 py-2.5 text-sm font-semibold text-foreground transition hover:bg-surface disabled:opacity-60"
      >
        {isPending ? "Sending Link…" : "Send Password Reset Email"}
      </button>
    </div>
  );
}
