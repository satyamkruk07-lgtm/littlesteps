"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { ConfirmDialog } from "@/components/parent/ConfirmDialog";
import { PhoneIcon } from "@/components/provider/ProviderIcons";
import {
  providerGetParentContactAction,
  providerTransitionBookingAction,
  type ProviderActionState,
} from "@/features/provider/actions";
import type { BookingStatus } from "@/types/parent";
import type { ParentContactResult } from "@/types/provider";

export interface ProviderBookingActionsProps {
  bookingId: string;
  status: BookingStatus;
  postCompletionContactAuthorized: boolean;
}

type PendingTransition = "accepted" | "rejected" | "cancelled" | "completed" | null;

export function ProviderBookingActions({
  bookingId,
  status,
  postCompletionContactAuthorized,
}: ProviderBookingActionsProps) {
  const router = useRouter();
  const notesFieldId = useId();
  const [notes, setNotes] = useState("");
  const [pendingAction, setPendingAction] = useState<PendingTransition>(null);
  const [feedback, setFeedback] = useState<ProviderActionState>({ status: "idle" });
  const [contact, setContact] = useState<ParentContactResult | null>(null);
  const [contactError, setContactError] = useState<string | null>(null);
  const [isWorking, startTransition] = useTransition();

  const canAcceptOrReject = status === "requested";
  const canCompleteOrCancel = status === "accepted";
  const canFetchContact =
    status === "accepted" ||
    (status === "completed" && postCompletionContactAuthorized);

  const confirmCopy: Record<Exclude<PendingTransition, null>, { title: string; desc: string; label: string; tone: "default" | "danger" }> = {
    accepted: {
      title: "Accept this booking request?",
      desc: "Confirming reserves the child's place and grants authorized parent contact access for coordination.",
      label: "Accept Booking",
      tone: "default",
    },
    rejected: {
      title: "Reject this booking request?",
      desc: "The reserved capacity slot will be released immediately and the parent will be notified.",
      label: "Reject Request",
      tone: "danger",
    },
    completed: {
      title: "Mark booking as completed?",
      desc: "Completing ends the care session, hides parent phone contact unless they opt in, and enables verified parent reviews.",
      label: "Mark Completed",
      tone: "default",
    },
    cancelled: {
      title: "Cancel accepted booking?",
      desc: "This releases the reserved slot and notifies the parent immediately. Cancelled bookings cannot be reopened.",
      label: "Cancel Booking",
      tone: "danger",
    },
  };

  const handleConfirm = () => {
    if (!pendingAction) return;
    startTransition(async () => {
      const res = await providerTransitionBookingAction(
        bookingId,
        pendingAction,
        notes,
      );
      setFeedback(res);
      if (res.status === "success") {
        setPendingAction(null);
      } else {
        setPendingAction(null);
      }
      router.refresh();
    });
  };

  const handleLoadContact = () => {
    setContactError(null);
    startTransition(async () => {
      const res = await providerGetParentContactAction(bookingId);
      if (!res.ok || !res.contact) {
        setContactError(res.error ?? "Contact details unavailable.");
        router.refresh();
        return;
      }
      setContact(res.contact);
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

      {canAcceptOrReject || canCompleteOrCancel ? (
        <div className="space-y-3 rounded-2xl border border-foreground/10 bg-surface/65 p-4">
          <label htmlFor={notesFieldId} className="block text-xs font-semibold text-foreground">
            Response note for parent <span className="font-normal text-foreground-muted">(optional)</span>
          </label>
          <textarea
            id={notesFieldId}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            maxLength={300}
            placeholder="Add arrival instructions or reason…"
            className="w-full resize-none rounded-xl border border-foreground/15 bg-background px-3 py-2 text-xs text-foreground"
          />

          <div className="flex flex-col gap-2">
            {canAcceptOrReject ? (
              <>
                <button
                  type="button"
                  disabled={isWorking}
                  onClick={() => setPendingAction("accepted")}
                  className="w-full rounded-full bg-mint-accent px-4 py-2.5 text-xs font-semibold text-white transition hover:opacity-95 disabled:opacity-60"
                >
                  Accept Request
                </button>
                <button
                  type="button"
                  disabled={isWorking}
                  onClick={() => setPendingAction("rejected")}
                  className="w-full rounded-full border border-[#E8B2A7] bg-background px-4 py-2 text-xs font-semibold text-[#9E3121] hover:bg-[#FFF0EC] disabled:opacity-60"
                >
                  Reject Request
                </button>
              </>
            ) : null}

            {canCompleteOrCancel ? (
              <>
                <button
                  type="button"
                  disabled={isWorking}
                  onClick={() => setPendingAction("completed")}
                  className="w-full rounded-full bg-foreground px-4 py-2.5 text-xs font-semibold text-background hover:bg-foreground/90 disabled:opacity-60"
                >
                  Mark Completed
                </button>
                <button
                  type="button"
                  disabled={isWorking}
                  onClick={() => setPendingAction("cancelled")}
                  className="w-full rounded-full border border-[#E8B2A7] bg-background px-4 py-2 text-xs font-semibold text-[#9E3121] hover:bg-[#FFF0EC] disabled:opacity-60"
                >
                  Cancel Booking
                </button>
              </>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Scoped Parent Contact RPC */}
      <div className="rounded-2xl border border-foreground/10 bg-surface/55 p-4 space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-bold text-foreground">
          <PhoneIcon className="h-4 w-4 text-sky-accent" />
          Parent Contact Access
        </div>

        {canFetchContact ? (
          contact ? (
            <dl className="space-y-1.5 rounded-xl bg-background p-3 text-xs">
              <div className="flex justify-between gap-2">
                <dt className="text-foreground-muted">Name</dt>
                <dd className="font-semibold text-foreground">{contact.parent_full_name || "Parent"}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-foreground-muted">Phone</dt>
                <dd className="font-mono font-semibold text-foreground">
                  {contact.parent_phone || "Not provided"}
                </dd>
              </div>
            </dl>
          ) : (
            <>
              <p className="text-[11px] leading-relaxed text-foreground-muted">
                Authorized for this booking status. Uses the scoped{" "}
                <code className="rounded bg-background px-1 py-0.5 font-mono text-[10px]">
                  get_booking_parent_contact
                </code>{" "}
                RPC.
              </p>
              <button
                type="button"
                disabled={isWorking}
                onClick={handleLoadContact}
                className="w-full rounded-full border border-foreground/15 bg-background px-4 py-2 text-xs font-semibold text-foreground hover:bg-surface disabled:opacity-60"
              >
                {isWorking ? "Loading…" : "Reveal Authorized Contact"}
              </button>
            </>
          )
        ) : (
          <p className="text-[11px] leading-relaxed text-foreground-muted">
            Parent phone numbers remain private while a booking is only{" "}
            <strong className="text-foreground">Pending Review</strong>, rejected, cancelled, or
            completed without parent follow-up consent.
          </p>
        )}

        {contactError ? (
          <p role="alert" className="text-[11px] font-medium text-[#8A2C1D]">
            {contactError}
          </p>
        ) : null}
      </div>

      {pendingAction ? (
        <ConfirmDialog
          open
          title={confirmCopy[pendingAction].title}
          description={confirmCopy[pendingAction].desc}
          confirmLabel={confirmCopy[pendingAction].label}
          cancelLabel="Go Back"
          tone={confirmCopy[pendingAction].tone}
          pending={isWorking}
          onConfirm={handleConfirm}
          onCancel={() => {
            if (!isWorking) setPendingAction(null);
          }}
        />
      ) : null}
    </div>
  );
}
