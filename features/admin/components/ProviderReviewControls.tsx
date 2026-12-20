"use client";

import { useState, useTransition } from "react";
import { ConfirmDialog } from "@/components/parent/ConfirmDialog";
import {
  adminReviewProviderAction,
  type AdminActionState,
} from "@/features/admin/actions";
import type { VerificationStatus } from "@/types/auth";

export function ProviderReviewControls({
  providerId,
  currentStatus,
  initialReason,
}: {
  providerId: string;
  currentStatus: VerificationStatus;
  initialReason: string | null;
}) {
  const [notes, setNotes] = useState(initialReason ?? "");
  const [pendingStatus, setPendingStatus] = useState<VerificationStatus | null>(null);
  const [feedback, setFeedback] = useState<AdminActionState>({ status: "idle" });
  const [isWorking, startTransition] = useTransition();

  const meta: Record<VerificationStatus, { title: string; desc: string; label: string; tone: "default" | "danger" }> = {
    approved: {
      title: "Approve provider verification?",
      desc: "This marks the provider as verified and allows them to publish daycare centres publicly.",
      label: "Approve Provider",
      tone: "default",
    },
    under_review: {
      title: "Mark under review?",
      desc: "Signals that administrative verification is actively in progress.",
      label: "Set Under Review",
      tone: "default",
    },
    rejected: {
      title: "Reject / request corrections?",
      desc: "Unpublishes any live centres owned by this provider and shares your reviewer notes so they can correct and resubmit.",
      label: "Reject Application",
      tone: "danger",
    },
    suspended: {
      title: "Suspend provider?",
      desc: "Immediately unpublishes all centres owned by this provider pending review.",
      label: "Suspend Provider",
      tone: "danger",
    },
    pending: {
      title: "Reset to pending?",
      desc: "Moves the provider back to pending verification and unpublishes live centres.",
      label: "Reset to Pending",
      tone: "default",
    },
  };

  const confirmAction = () => {
    if (!pendingStatus) return;
    startTransition(async () => {
      const res = await adminReviewProviderAction(
        providerId,
        pendingStatus,
        notes,
      );
      setFeedback(res);
      if (res.status === "success") setPendingStatus(null);
    });
  };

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

      <div>
        <label className="block text-xs font-semibold text-foreground">
          Reviewer feedback / reason{" "}
          <span className="font-normal text-foreground-muted">(shown on reject/suspend)</span>
        </label>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={3}
          maxLength={500}
          placeholder="Explain any required license updates or missing documentation…"
          className="mt-1.5 w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 text-sm text-foreground"
        />
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <button
          type="button"
          disabled={isWorking || currentStatus === "approved"}
          onClick={() => setPendingStatus("approved")}
          className="rounded-full bg-mint-accent px-4 py-2.5 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-45"
        >
          Approve Verification
        </button>
        <button
          type="button"
          disabled={isWorking || currentStatus === "under_review"}
          onClick={() => setPendingStatus("under_review")}
          className="rounded-full border border-[#AFCDE9] bg-sky-soft/80 px-4 py-2.5 text-xs font-semibold text-[#26547F] hover:bg-sky-soft disabled:opacity-45"
        >
          Mark Under Review
        </button>
        <button
          type="button"
          disabled={isWorking || currentStatus === "rejected"}
          onClick={() => setPendingStatus("rejected")}
          className="rounded-full border border-[#E8B2A7] bg-background px-4 py-2.5 text-xs font-semibold text-[#9E3121] hover:bg-[#FFF0EC] disabled:opacity-45"
        >
          Reject / Request Fix
        </button>
        <button
          type="button"
          disabled={isWorking || currentStatus === "suspended"}
          onClick={() => setPendingStatus("suspended")}
          className="rounded-full bg-[#B83B28] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#9E3121] disabled:opacity-45"
        >
          Suspend Provider
        </button>
      </div>

      {pendingStatus ? (
        <ConfirmDialog
          open
          title={meta[pendingStatus].title}
          description={meta[pendingStatus].desc}
          confirmLabel={meta[pendingStatus].label}
          cancelLabel="Cancel"
          tone={meta[pendingStatus].tone}
          pending={isWorking}
          onConfirm={confirmAction}
          onCancel={() => {
            if (!isWorking) setPendingStatus(null);
          }}
        />
      ) : null}
    </div>
  );
}
