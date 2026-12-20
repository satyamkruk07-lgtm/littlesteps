"use client";

import { useState, useTransition } from "react";
import {
  requestProviderPasswordResetAction,
  type ProviderActionState,
} from "@/features/provider/actions";

export function ProviderPasswordResetButton() {
  const [feedback, setFeedback] = useState<ProviderActionState>({ status: "idle" });
  const [isPending, startTransition] = useTransition();

  return (
    <div className="space-y-3">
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

      <button
        type="button"
        disabled={isPending}
        onClick={() =>
          startTransition(async () => {
            setFeedback(await requestProviderPasswordResetAction());
          })
        }
        className="rounded-full border border-foreground/15 bg-background px-5 py-2.5 text-sm font-semibold text-foreground hover:bg-surface disabled:opacity-60"
      >
        {isPending ? "Sending Link…" : "Send Password Reset Email"}
      </button>
    </div>
  );
}
