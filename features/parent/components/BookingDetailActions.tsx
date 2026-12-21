"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ConfirmDialog } from "@/components/parent/ConfirmDialog";
import {
  cancelBookingAction,
  toggleCompletedBookingContactAction,
  type SimpleActionState,
} from "@/features/parent/actions";
import type { BookingStatus } from "@/types/parent";

export interface BookingDetailActionsProps {
  bookingId: string;
  status: BookingStatus;
  postCompletionContactAuthorized: boolean;
  existingReviewId: string | null;
}

export function BookingDetailActions({
  bookingId,
  status,
  postCompletionContactAuthorized,
  existingReviewId,
}: BookingDetailActionsProps) {
  const router = useRouter();
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [cancelNotes, setCancelNotes] = useState("");
  const [feedback, setFeedback] = useState<SimpleActionState>({ status: "idle" });
  const [contactAllowed, setContactAllowed] = useState(postCompletionContactAuthorized);
  const [isPending, startTransition] = useTransition();

  const canCancel = status === "requested" || status === "accepted";
  const isCompleted = status === "completed";

  const handleCancel = () => {
    startTransition(async () => {
      const res = await cancelBookingAction(bookingId, cancelNotes);
      setFeedback(res);
      if (res.status === "success") {
        setConfirmCancelOpen(false);
      }
      router.refresh();
    });
  };

  const handleContactToggle = (nextValue: boolean) => {
    startTransition(async () => {
      const res = await toggleCompletedBookingContactAction(bookingId, nextValue);
      setFeedback(res);
      if (res.status === "success") {
        setContactAllowed(nextValue);
      }
      router.refresh();
    });
  };

  return (
    <div className="space-y-4">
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

      {canCancel ? (
        <div className="rounded-2xl border border-foreground/10 bg-surface/65 p-4 space-y-3">
          <p className="text-xs font-semibold text-foreground">Cancel this booking</p>
          <textarea
            value={cancelNotes}
            onChange={(e) => setCancelNotes(e.target.value)}
            rows={2}
            maxLength={300}
            placeholder="Optional note for the daycare center…"
            aria-label="Cancellation note"
            className="w-full resize-none rounded-xl border border-foreground/15 bg-background px-3 py-2 text-xs text-foreground"
          />
          <button
            type="button"
            disabled={isPending}
            onClick={() => setConfirmCancelOpen(true)}
            className="inline-flex items-center justify-center rounded-full border border-[#E8B2A7] bg-background px-4 py-2 text-xs font-semibold text-[#9E3121] transition hover:bg-[#FFF0EC] disabled:opacity-60"
          >
            Cancel Booking Request
          </button>
        </div>
      ) : null}

      {isCompleted ? (
        <div className="rounded-2xl border border-foreground/10 bg-surface/65 p-4 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-bold text-foreground">
                Post-completion follow-up contact
              </p>
              <p className="mt-1 text-xs leading-relaxed text-foreground-muted">
                By default, your phone number is hidden again after completion. Toggle on only
                if you want this center to follow up.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={contactAllowed}
              disabled={isPending}
              onClick={() => handleContactToggle(!contactAllowed)}
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition disabled:opacity-60 ${
                contactAllowed ? "bg-mint-accent" : "bg-foreground/20"
              }`}
            >
              <span
                className={`inline-block h-4.5 w-4.5 rounded-full bg-white shadow-xs transition ${
                  contactAllowed ? "translate-x-5.5" : "translate-x-1"
                }`}
              />
            </button>
          </div>

          <div className="border-t border-foreground/8 pt-3">
            <Link
              href={existingReviewId ? "/parent/reviews" : `/parent/reviews?booking=${bookingId}`}
              className="inline-flex items-center justify-center rounded-full bg-foreground px-4 py-2 text-xs font-semibold text-background transition hover:bg-foreground/90"
            >
              {existingReviewId ? "Manage Your Review" : "Write a Review"}
            </Link>
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={confirmCancelOpen}
        title="Cancel this booking?"
        description="This releases the reserved slot immediately and notifies the daycare center. Cancelled bookings cannot be reopened."
        confirmLabel="Yes, Cancel Booking"
        cancelLabel="Keep Booking"
        pending={isPending}
        onConfirm={handleCancel}
        onCancel={() => {
          if (!isPending) setConfirmCancelOpen(false);
        }}
      />
    </div>
  );
}
