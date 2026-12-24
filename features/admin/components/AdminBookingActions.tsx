"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ConfirmDialog } from "@/components/parent/ConfirmDialog";
import { PhoneIcon } from "@/components/provider/ProviderIcons";
import {
  adminGetBookingContactAction,
  adminTransitionBookingAction,
  type AdminActionState,
} from "@/features/admin/actions";
import type { BookingStatus } from "@/types/parent";
import type { ParentContactResult } from "@/types/provider";

type Target = "accepted" | "rejected" | "cancelled" | "completed" | null;

export function AdminBookingActions({
  bookingId,
  status,
  postCompletionContactAuthorized,
}: {
  bookingId: string;
  status: BookingStatus;
  postCompletionContactAuthorized: boolean;
}) {
  const router = useRouter();
  const [notes, setNotes] = useState("");
  const [target, setTarget] = useState<Target>(null);
  const [feedback, setFeedback] = useState<AdminActionState>({ status: "idle" });
  const [contact, setContact] = useState<ParentContactResult | null>(null);
  const [contactErr, setContactErr] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const canContact =
    status === "accepted" || (status === "completed" && postCompletionContactAuthorized);

  const handleConfirm = () => {
    if (!target) return;
    startTransition(async () => {
      const res = await adminTransitionBookingAction(bookingId, target, notes);
      setFeedback(res);
      if (res.status === "success") {
        setNotes("");
      }
      setTarget(null);
      router.refresh();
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

      {status === "requested" || status === "accepted" ? (
        <div className="space-y-3 rounded-2xl border border-foreground/10 bg-surface/65 p-4">
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            maxLength={300}
            aria-label="Optional internal moderation note"
            placeholder="Optional internal moderation note (admin-only)…"
            className="w-full rounded-xl border border-foreground/15 bg-background px-3 py-2 text-xs"
          />
          <p className="text-[10px] leading-relaxed text-foreground-muted">
            Internal admin moderation notes are stored privately in{" "}
            <code className="font-mono">booking_moderation_notes</code> (never
            visible to parents/providers and never overwriting{" "}
            <code className="font-mono">provider_notes</code>) once the
            refinement migration is applied.
          </p>
          <div className="flex flex-col gap-2">
            {status === "requested" ? (
              <>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => setTarget("accepted")}
                  className="rounded-full bg-mint-accent px-4 py-2 text-xs font-semibold text-white"
                >
                  Accept Booking
                </button>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => setTarget("rejected")}
                  className="rounded-full border border-[#E8B2A7] bg-background px-4 py-2 text-xs font-semibold text-[#9E3121]"
                >
                  Reject Booking
                </button>
              </>
            ) : null}
            {status === "accepted" ? (
              <>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => setTarget("completed")}
                  className="rounded-full bg-foreground px-4 py-2 text-xs font-semibold text-background"
                >
                  Mark Completed
                </button>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => setTarget("cancelled")}
                  className="rounded-full border border-[#E8B2A7] bg-background px-4 py-2 text-xs font-semibold text-[#9E3121]"
                >
                  Cancel Booking
                </button>
              </>
            ) : null}
          </div>
        </div>
      ) : (
        <p className="rounded-2xl bg-surface/70 p-4 text-xs text-foreground-muted">
          This booking is in terminal status (<strong className="text-foreground">{status}</strong>) and cannot transition further.
        </p>
      )}

      <div className="rounded-2xl border border-foreground/10 bg-surface/55 p-4 space-y-2">
        <p className="flex items-center gap-1.5 text-xs font-bold text-foreground">
          <PhoneIcon className="h-3.5 w-3.5 text-sky-accent" />
          Scoped Contact RPC
        </p>
        {canContact ? (
          contact ? (
            <div className="rounded-xl bg-background p-3 text-xs space-y-1">
              <p className="font-semibold text-foreground">{contact.parent_full_name}</p>
              <p className="font-mono text-foreground-muted">
                {contact.parent_phone || "No phone on file"}
              </p>
            </div>
          ) : (
            <button
              type="button"
              disabled={isPending}
              onClick={() =>
                startTransition(async () => {
                  const res = await adminGetBookingContactAction(bookingId);
                  if (!res.ok || !res.contact) {
                    setContactErr(res.error ?? "Unavailable");
                    router.refresh();
                  } else {
                    setContact(res.contact);
                  }
                })
              }
              className="w-full rounded-full border border-foreground/15 bg-background px-4 py-2 text-xs font-semibold text-foreground hover:bg-surface"
            >
              Load Authorized Contact
            </button>
          )
        ) : (
          <p className="text-[11px] text-foreground-muted">
            Restricted by <code className="font-mono text-[10px]">get_booking_parent_contact</code> until accepted or parent-authorized after completion.
          </p>
        )}
        {contactErr ? <p className="text-[11px] text-[#8A2C1D]">{contactErr}</p> : null}
      </div>

      {target ? (
        <ConfirmDialog
          open
          title={`Transition booking to ${target}?`}
          description="Uses the transactional transition_booking_status RPC and enforces capacity safeguards."
          confirmLabel={`Mark ${target}`}
          cancelLabel="Cancel"
          tone={target === "rejected" || target === "cancelled" ? "danger" : "default"}
          pending={isPending}
          onConfirm={handleConfirm}
          onCancel={() => {
            if (!isPending) setTarget(null);
          }}
        />
      ) : null}
    </div>
  );
}
