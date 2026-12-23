"use client";

import { useState, useTransition } from "react";
import { ConfirmDialog } from "@/components/parent/ConfirmDialog";
import {
  DemoPaymentStatusBadge,
  SubscriptionStatusBadge,
} from "@/components/parent/StatusBadge";
import {
  providerTransitionSubscriptionAction,
  type ProviderActionState,
} from "@/features/provider/actions";
import {
  formatCurrency,
  formatDate,
  PAYMENT_STATUS_LABELS,
} from "@/lib/parent/format";
import type { Phase1PaymentStatus, SubscriptionStatus } from "@/types/parent";
import type { ProviderSubscriptionRow } from "@/types/provider";

type SubActionTarget = {
  sub: ProviderSubscriptionRow;
  status: Extract<SubscriptionStatus, "active" | "paused" | "cancelled" | "expired">;
  paymentStatus?: Phase1PaymentStatus | null;
  title: string;
  desc: string;
  label: string;
  tone: "default" | "danger";
};

export function ProviderSubscriptionsList({
  subscriptions,
}: {
  subscriptions: ProviderSubscriptionRow[];
}) {
  const [target, setTarget] = useState<SubActionTarget | null>(null);
  const [notes, setNotes] = useState("");
  const [feedback, setFeedback] = useState<ProviderActionState>({ status: "idle" });
  const [isPending, startTransition] = useTransition();

  const handleConfirm = () => {
    if (!target) return;
    startTransition(async () => {
      const res = await providerTransitionSubscriptionAction(
        target.sub.id,
        target.status,
        notes,
        target.paymentStatus ?? null,
      );
      setFeedback(res);
      if (res.status === "success") {
        setTarget(null);
        setNotes("");
      }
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

      {subscriptions.map((sub) => (
        <article
          key={sub.id}
          className="rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-5 shadow-[0_10px_28px_-24px_rgba(29,35,50,0.2)] space-y-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <SubscriptionStatusBadge status={sub.status} />
                {sub.latest_payment ? (
                  <DemoPaymentStatusBadge status={sub.latest_payment.payment_status} />
                ) : null}
                <span className="rounded-full bg-surface px-2.5 py-0.5 font-mono text-[10px] font-medium text-foreground-muted">
                  {PAYMENT_STATUS_LABELS[sub.payment_status]}
                </span>
              </div>
              <h3 className="mt-2 text-base font-bold text-foreground">
                {sub.child?.first_name ?? "Child"} · {sub.center?.name ?? "Centre"}
              </h3>
              <p className="text-xs text-foreground-muted">
                {sub.pricing_plan?.name ?? "Monthly Plan"}
                {sub.pricing_plan?.included_hours_per_month
                  ? ` · ${sub.pricing_plan.included_hours_per_month} hrs/mo`
                  : ""}
              </p>
            </div>

            <div className="text-right">
              <p className="text-[11px] text-foreground-muted">Monthly rate</p>
              <p className="text-lg font-bold text-foreground">
                {formatCurrency(sub.monthly_price_cents, sub.currency)}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-foreground/8 pt-3.5 text-xs">
            <span className="text-foreground-muted">
              Server period:{" "}
              <strong className="text-foreground">
                {formatDate(sub.current_period_start)} – {formatDate(sub.current_period_end)}
              </strong>
            </span>

            <div className="flex flex-wrap items-center gap-2">
              {sub.status === "pending" ? (
                <>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() =>
                      setTarget({
                        sub,
                        status: "active",
                        title: "Approve & activate subscription?",
                        desc: "Activating checks unified physical capacity against active subscriptions and drop-in bookings.",
                        label: "Activate Subscription",
                        tone: "default",
                      })
                    }
                    className="rounded-full bg-mint-accent px-3.5 py-1.5 font-semibold text-white hover:opacity-95 disabled:opacity-60"
                  >
                    Approve &amp; Activate
                  </button>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() =>
                      setTarget({
                        sub,
                        status: "cancelled",
                        title: "Reject / cancel pending subscription?",
                        desc: "This declines the pending subscription request permanently.",
                        label: "Decline Request",
                        tone: "danger",
                      })
                    }
                    className="rounded-full border border-[#E8B2A7] px-3.5 py-1.5 font-semibold text-[#9E3121] hover:bg-[#FFF0EC] disabled:opacity-60"
                  >
                    Decline
                  </button>
                </>
              ) : null}

              {sub.status === "active" ? (
                <>
                  {sub.payment_status === "unpaid_phase1" ? (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() =>
                        setTarget({
                          sub,
                          status: "active",
                          paymentStatus: "offline_settled",
                          title: "Record offline settlement?",
                          desc: "Marks this active Phase 1 subscription as settled offline directly between family and centre.",
                          label: "Mark Offline Settled",
                          tone: "default",
                        })
                      }
                      className="rounded-full border border-[#9CD5BE] bg-mint-soft/75 px-3.5 py-1.5 font-semibold text-[#1E543E] hover:bg-mint-soft"
                    >
                      Mark Offline Settled
                    </button>
                  ) : null}
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() =>
                      setTarget({
                        sub,
                        status: "paused",
                        title: "Pause active subscription?",
                        desc: "Pausing releases active physical capacity reservations and cancels future monthly bookings.",
                        label: "Pause Subscription",
                        tone: "default",
                      })
                    }
                    className="rounded-full border border-foreground/15 px-3.5 py-1.5 font-semibold text-foreground hover:bg-surface"
                  >
                    Pause
                  </button>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() =>
                      setTarget({
                        sub,
                        status: "expired",
                        title: "Mark subscription expired?",
                        desc: "Marks the subscription ended. Expired subscriptions cannot be reopened by providers.",
                        label: "Mark Expired",
                        tone: "danger",
                      })
                    }
                    className="rounded-full border border-foreground/15 px-3.5 py-1.5 font-semibold text-foreground-muted hover:bg-surface"
                  >
                    Expire
                  </button>
                </>
              ) : null}

              {sub.status === "paused" ? (
                <>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() =>
                      setTarget({
                        sub,
                        status: "active",
                        title: "Resume subscription?",
                        desc: "Resuming re-checks unified physical capacity before reactivation.",
                        label: "Resume",
                        tone: "default",
                      })
                    }
                    className="rounded-full bg-mint-accent px-3.5 py-1.5 font-semibold text-white hover:opacity-95"
                  >
                    Resume
                  </button>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() =>
                      setTarget({
                        sub,
                        status: "cancelled",
                        title: "Cancel paused subscription?",
                        desc: "This closes the subscription permanently.",
                        label: "Cancel",
                        tone: "danger",
                      })
                    }
                    className="rounded-full border border-[#E8B2A7] px-3.5 py-1.5 font-semibold text-[#9E3121] hover:bg-[#FFF0EC]"
                  >
                    Cancel
                  </button>
                </>
              ) : null}
            </div>
          </div>
        </article>
      ))}

      {target ? (
        <ConfirmDialog
          open
          title={target.title}
          description={target.desc}
          confirmLabel={target.label}
          cancelLabel="Go Back"
          tone={target.tone}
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
