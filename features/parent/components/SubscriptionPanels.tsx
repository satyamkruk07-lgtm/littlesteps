"use client";

import Link from "next/link";
import { useActionState, useId, useMemo, useState, useTransition } from "react";
import { ConfirmDialog } from "@/components/parent/ConfirmDialog";
import {
  DemoPaymentStatusBadge,
  SubscriptionStatusBadge,
} from "@/components/parent/StatusBadge";
import {
  cancelSubscriptionAction,
  createSubscriptionAction,
  type SimpleActionState,
} from "@/features/parent/actions";
import {
  AGE_GROUP_META,
  formatCurrency,
  formatDate,
  PAYMENT_STATUS_LABELS,
} from "@/lib/parent/format";
import type {
  ChildRecord,
  PricingPlanRecord,
  SubscriptionListItem,
} from "@/types/parent";

export type MonthlyPlanWithCenter = PricingPlanRecord & {
  center: { id: string; name: string; city: string; state: string } | null;
};

const INITIAL_STATE: SimpleActionState = { status: "idle" };

function defaultStartDateInput(): string {
  const dt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T09:00`;
}

export function SubscriptionRequestForm({
  childrenList,
  monthlyPlans,
}: {
  childrenList: ChildRecord[];
  monthlyPlans: MonthlyPlanWithCenter[];
}) {
  const childId = useId();
  const planId = useId();
  const startId = useId();

  const [selectedChildId, setSelectedChildId] = useState(childrenList[0]?.id ?? "");
  const [selectedPlanId, setSelectedPlanId] = useState("");
  const [state, formAction, isPending] = useActionState(
    createSubscriptionAction,
    INITIAL_STATE,
  );

  const selectedChild = childrenList.find((c) => c.id === selectedChildId) ?? null;

  const eligiblePlans = useMemo(
    () =>
      monthlyPlans.filter(
        (p) =>
          p.center !== null &&
          (!selectedChild || !p.age_group || p.age_group === selectedChild.age_group),
      ),
    [monthlyPlans, selectedChild],
  );

  const activePlan =
    eligiblePlans.find((p) => p.id === selectedPlanId) ?? eligiblePlans[0] ?? null;

  if (childrenList.length === 0) {
    return (
      <div className="rounded-[1.75rem] border border-foreground/10 bg-[#FFFDF9] p-6">
        <h2 className="text-base font-bold text-foreground">Request a Monthly Plan</h2>
        <p className="mt-1.5 text-sm text-foreground-muted">
          Add a child profile before requesting a monthly childcare subscription.
        </p>
        <Link
          href="/parent/children?add=1"
          className="mt-4 inline-flex items-center rounded-full bg-foreground px-4 py-2 text-xs font-semibold text-background hover:bg-foreground/90"
        >
          Add Child Profile
        </Link>
      </div>
    );
  }

  if (monthlyPlans.length === 0) {
    return (
      <div className="rounded-[1.75rem] border border-foreground/10 bg-[#FFFDF9] p-6">
        <h2 className="text-base font-bold text-foreground">Request a Monthly Plan</h2>
        <p className="mt-1.5 text-sm text-foreground-muted">
          No verified centers have published monthly subscription plans yet.
        </p>
      </div>
    );
  }

  return (
    <form
      action={formAction}
      className="rounded-[1.75rem] border border-foreground/10 bg-[#FFFDF9] p-6 shadow-[0_14px_34px_-26px_rgba(29,35,50,0.2)] space-y-4"
    >
      <div>
        <h2 className="text-base font-bold text-foreground">Request Monthly Care</h2>
        <p className="mt-1 text-xs text-foreground-muted">
          Requests start as Pending Approval. After submitting, you can complete{" "}
          <strong className="text-foreground">Demo Checkout</strong> (no real money charged).
          Automatic recurring billing is disabled in Demo Mode.
        </p>
      </div>

      {state.status === "success" && state.message ? (
        <div
          role="status"
          className="rounded-2xl border border-[#9CD5BE] bg-mint-soft/75 px-4 py-3 text-xs font-medium text-[#1E543E] space-y-2"
        >
          <p>{state.message}</p>
          {state.createdId ? (
            <Link
              href={`/parent/payments/checkout?subscriptionId=${state.createdId}`}
              className="inline-flex items-center rounded-full bg-foreground px-3.5 py-1.5 text-[11px] font-bold text-background hover:bg-foreground/90"
            >
              Proceed to Demo Checkout →
            </Link>
          ) : null}
        </div>
      ) : null}

      {state.status === "error" && state.message ? (
        <div
          role="alert"
          className="rounded-2xl border border-[#E3A69A] bg-[#FFF1EE] px-4 py-3 text-xs font-medium text-[#8A2C1D]"
        >
          {state.message}
        </div>
      ) : null}

      <input type="hidden" name="centerId" value={activePlan?.center_id ?? ""} />

      <div>
        <label htmlFor={childId} className="block text-xs font-semibold text-foreground">
          Child
        </label>
        <select
          id={childId}
          name="childId"
          value={selectedChildId}
          onChange={(e) => setSelectedChildId(e.target.value)}
          className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2.5 text-sm text-foreground"
        >
          {childrenList.map((c) => (
            <option key={c.id} value={c.id}>
              {c.first_name} ({AGE_GROUP_META[c.age_group].label})
            </option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor={planId} className="block text-xs font-semibold text-foreground">
          Center & Monthly Plan
        </label>
        {eligiblePlans.length === 0 ? (
          <p className="mt-1 rounded-xl bg-surface px-3 py-2.5 text-xs text-foreground-muted">
            No monthly plans match {selectedChild?.first_name ?? "this child"}&apos;s age group.
          </p>
        ) : (
          <select
            id={planId}
            name="pricingPlanId"
            value={activePlan?.id ?? ""}
            onChange={(e) => setSelectedPlanId(e.target.value)}
            className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2.5 text-sm text-foreground"
          >
            {eligiblePlans.map((plan) => (
              <option key={plan.id} value={plan.id}>
                {plan.center?.name} — {plan.name} (
                {formatCurrency(plan.price_cents, plan.currency)}/mo)
              </option>
            ))}
          </select>
        )}
      </div>

      <div>
        <label htmlFor={startId} className="block text-xs font-semibold text-foreground">
          Preferred Start Date
        </label>
        <input
          id={startId}
          name="periodStart"
          type="datetime-local"
          defaultValue={defaultStartDateInput()}
          required
          className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2.5 text-sm text-foreground"
        />
      </div>

      <button
        type="submit"
        disabled={isPending || !activePlan}
        className="w-full rounded-full bg-foreground px-5 py-2.5 text-sm font-semibold text-background transition hover:bg-foreground/90 disabled:opacity-55"
      >
        {isPending ? "Submitting…" : "Submit Subscription Request"}
      </button>
    </form>
  );
}

export function SubscriptionsList({
  subscriptions,
}: {
  subscriptions: SubscriptionListItem[];
}) {
  const [cancelling, setCancelling] = useState<SubscriptionListItem | null>(null);
  const [feedback, setFeedback] = useState<SimpleActionState>({ status: "idle" });
  const [isPending, startTransition] = useTransition();

  const handleConfirmCancel = () => {
    if (!cancelling) return;
    startTransition(async () => {
      const res = await cancelSubscriptionAction(cancelling.id);
      setFeedback(res);
      if (res.status === "success") {
        setCancelling(null);
      }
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

      {subscriptions.map((sub) => {
        const canCancel =
          sub.status === "pending" ||
          sub.status === "active" ||
          sub.status === "paused";

        return (
          <article
            key={sub.id}
            className="rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-5 shadow-[0_10px_28px_-24px_rgba(29,35,50,0.2)]"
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
                  {sub.center?.name ?? "Daycare Center"}
                </h3>
                <p className="text-xs text-foreground-muted">
                  For{" "}
                  <strong className="font-semibold text-foreground">
                    {sub.child?.first_name ?? "Child"}
                  </strong>{" "}
                  · {sub.pricing_plan?.name ?? "Monthly Plan"}
                  {sub.pricing_plan?.included_hours_per_month
                    ? ` · ${sub.pricing_plan.included_hours_per_month} hrs included`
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

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-foreground/8 pt-3.5 text-xs">
              <span className="text-foreground-muted">
                Period: <strong className="text-foreground">{formatDate(sub.current_period_start)}</strong>{" "}
                – <strong className="text-foreground">{formatDate(sub.current_period_end)}</strong>
              </span>

              <div className="flex flex-wrap items-center gap-2">
                {sub.latest_payment?.payment_status === "successful" ? (
                  <Link
                    href={`/parent/payments/receipt/${sub.latest_payment.id}`}
                    className="rounded-full border border-[#9CD5BE] bg-mint-soft/75 px-3.5 py-1.5 font-semibold text-[#1E543E] transition hover:bg-mint-soft"
                  >
                    Demo Receipt
                  </Link>
                ) : sub.status === "pending" || sub.status === "active" ? (
                  <Link
                    href={`/parent/payments/checkout?subscriptionId=${sub.id}`}
                    className="rounded-full bg-foreground px-3.5 py-1.5 font-semibold text-background transition hover:bg-foreground/90"
                  >
                    Pay Now — Demo
                  </Link>
                ) : null}
                {sub.center ? (
                  <Link
                    href={`/parent/daycare/${sub.center.id}`}
                    className="rounded-full border border-foreground/15 px-3.5 py-1.5 font-semibold text-foreground transition hover:bg-surface"
                  >
                    View Center
                  </Link>
                ) : null}
                {canCancel ? (
                  <button
                    type="button"
                    onClick={() => setCancelling(sub)}
                    className="rounded-full border border-[#E8B2A7] px-3.5 py-1.5 font-semibold text-[#9E3121] transition hover:bg-[#FFF0EC]"
                  >
                    Cancel
                  </button>
                ) : null}
              </div>
            </div>

            {sub.approval_notes ? (
              <p className="mt-3 rounded-xl bg-surface/70 px-3 py-2 text-xs text-foreground-muted">
                <strong className="text-foreground">Center note:</strong> {sub.approval_notes}
              </p>
            ) : null}
          </article>
        );
      })}

      <ConfirmDialog
        open={Boolean(cancelling)}
        title="Cancel monthly subscription?"
        description="Cancelling stops this monthly reservation and cannot be undone. Any future monthly bookings linked to it may also be cancelled."
        confirmLabel="Cancel Subscription"
        cancelLabel="Keep Subscription"
        pending={isPending}
        onConfirm={handleConfirmCancel}
        onCancel={() => {
          if (!isPending) setCancelling(null);
        }}
      />
    </div>
  );
}
