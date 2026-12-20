"use client";

import { useState, useTransition } from "react";
import { ConfirmDialog } from "@/components/parent/ConfirmDialog";
import { SubscriptionStatusBadge } from "@/components/parent/StatusBadge";
import {
  adminTransitionSubscriptionAction,
  type AdminActionState,
} from "@/features/admin/actions";
import {
  formatCurrency,
  formatDate,
  PAYMENT_STATUS_LABELS,
} from "@/lib/parent/format";
import type { AdminSubscriptionRow } from "@/types/admin";
import type { Phase1PaymentStatus, SubscriptionStatus } from "@/types/parent";

type Target = {
  id: string;
  status: Extract<SubscriptionStatus, "active" | "paused" | "cancelled" | "expired">;
  paymentStatus?: Phase1PaymentStatus | null;
  title: string;
  desc: string;
  label: string;
  tone: "default" | "danger";
};

export function AdminSubscriptionsList({
  subscriptions,
}: {
  subscriptions: AdminSubscriptionRow[];
}) {
  const [target, setTarget] = useState<Target | null>(null);
  const [feedback, setFeedback] = useState<AdminActionState>({ status: "idle" });
  const [isPending, startTransition] = useTransition();

  const confirm = () => {
    if (!target) return;
    startTransition(async () => {
      const res = await adminTransitionSubscriptionAction(
        target.id,
        target.status,
        undefined,
        target.paymentStatus ?? null,
      );
      setFeedback(res);
      if (res.status === "success") setTarget(null);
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
          className="rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-5 shadow-[0_10px_28px_-24px_rgba(29,35,50,0.2)] space-y-3"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <SubscriptionStatusBadge status={sub.status} />
                <span className="rounded-full bg-surface px-2.5 py-0.5 font-mono text-[10px] text-foreground-muted">
                  {PAYMENT_STATUS_LABELS[sub.payment_status]}
                </span>
              </div>
              <h2 className="mt-2 text-base font-bold text-foreground">
                {sub.center?.name ?? "Centre"} · {sub.child?.first_name ?? "Child"}
              </h2>
              <p className="text-xs text-foreground-muted">
                Parent: <strong className="text-foreground">{sub.parent?.full_name || "Parent"}</strong>{" "}
                · Plan: {sub.pricing_plan?.name ?? "Monthly Plan"}
              </p>
            </div>
            <p className="text-lg font-bold text-foreground tabular-nums">
              {formatCurrency(sub.monthly_price_cents, sub.currency)}/mo
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-foreground/8 pt-3 text-xs">
            <span className="text-foreground-muted">
              Period: {formatDate(sub.current_period_start)} – {formatDate(sub.current_period_end)}
            </span>

            <div className="flex flex-wrap gap-1.5">
              {sub.status === "pending" ? (
                <>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() =>
                      setTarget({
                        id: sub.id,
                        status: "active",
                        title: "Activate subscription?",
                        desc: "Checks unified physical capacity and sets approved_by / approved_at.",
                        label: "Activate",
                        tone: "default",
                      })
                    }
                    className="rounded-full bg-mint-accent px-3.5 py-1.5 font-semibold text-white"
                  >
                    Approve &amp; Activate
                  </button>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() =>
                      setTarget({
                        id: sub.id,
                        status: "cancelled",
                        title: "Cancel pending subscription?",
                        desc: "Declines this pending monthly request.",
                        label: "Cancel",
                        tone: "danger",
                      })
                    }
                    className="rounded-full border border-[#E8B2A7] px-3.5 py-1.5 font-semibold text-[#9E3121]"
                  >
                    Cancel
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
                          id: sub.id,
                          status: "active",
                          paymentStatus: "offline_settled",
                          title: "Mark offline settled?",
                          desc: "Records offline payment settlement for this active subscription.",
                          label: "Confirm Settled",
                          tone: "default",
                        })
                      }
                      className="rounded-full border border-[#9CD5BE] bg-mint-soft/75 px-3.5 py-1.5 font-semibold text-[#1E543E]"
                    >
                      Mark Offline Settled
                    </button>
                  ) : null}
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() =>
                      setTarget({
                        id: sub.id,
                        status: "paused",
                        title: "Pause subscription?",
                        desc: "Pauses the monthly plan and releases capacity.",
                        label: "Pause",
                        tone: "default",
                      })
                    }
                    className="rounded-full border border-foreground/15 px-3.5 py-1.5 font-semibold text-foreground"
                  >
                    Pause
                  </button>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() =>
                      setTarget({
                        id: sub.id,
                        status: "expired",
                        title: "Expire subscription?",
                        desc: "Marks this monthly plan expired.",
                        label: "Expire",
                        tone: "danger",
                      })
                    }
                    className="rounded-full border border-foreground/15 px-3.5 py-1.5 font-semibold text-foreground-muted"
                  >
                    Expire
                  </button>
                </>
              ) : null}

              {sub.status === "paused" ? (
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() =>
                    setTarget({
                      id: sub.id,
                      status: "active",
                      title: "Resume subscription?",
                      desc: "Re-validates physical capacity and reactivates the plan.",
                      label: "Resume",
                      tone: "default",
                    })
                  }
                  className="rounded-full bg-mint-accent px-3.5 py-1.5 font-semibold text-white"
                >
                  Resume
                </button>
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
          onConfirm={confirm}
          onCancel={() => {
            if (!isPending) setTarget(null);
          }}
        />
      ) : null}
    </div>
  );
}
