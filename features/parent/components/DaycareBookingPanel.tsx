"use client";

import Link from "next/link";
import { useActionState, useId, useMemo, useState } from "react";
import {
  createBookingAction,
  createSubscriptionAction,
  type SimpleActionState,
} from "@/features/parent/actions";
import {
  AGE_GROUP_META,
  BILLING_UNIT_LABELS,
  formatCurrency,
  formatShortDate,
  formatTimeRange,
} from "@/lib/parent/format";
import type {
  AvailabilitySlotRecord,
  ChildRecord,
  PricingPlanRecord,
  SubscriptionListItem,
} from "@/types/parent";

export interface DaycareBookingPanelProps {
  centerId: string;
  pricingPlans: PricingPlanRecord[];
  availabilitySlots: AvailabilitySlotRecord[];
  childrenList: ChildRecord[];
  activeSubscriptions: SubscriptionListItem[];
}

const INITIAL_STATE: SimpleActionState = { status: "idle" };

function defaultStartDateInput(): string {
  const dt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T09:00`;
}

export function DaycareBookingPanel({
  centerId,
  pricingPlans,
  availabilitySlots,
  childrenList,
  activeSubscriptions,
}: DaycareBookingPanelProps) {
  const childSelectId = useId();
  const planSelectId = useId();
  const slotSelectId = useId();
  const notesId = useId();
  const subStartId = useId();

  const [mode, setMode] = useState<"dropin" | "monthly">("dropin");
  const [selectedChildId, setSelectedChildId] = useState(childrenList[0]?.id ?? "");
  const [selectedPlanId, setSelectedPlanId] = useState("");
  const [selectedSlotId, setSelectedSlotId] = useState("");

  const [bookingState, bookingAction, isBooking] = useActionState(
    createBookingAction,
    INITIAL_STATE,
  );
  const [subState, subAction, isSubscribing] = useActionState(
    createSubscriptionAction,
    INITIAL_STATE,
  );

  const selectedChild = childrenList.find((c) => c.id === selectedChildId) ?? null;

  const eligibleDropinPlans = useMemo(
    () =>
      pricingPlans.filter(
        (p) =>
          p.billing_unit !== "monthly" &&
          (!selectedChild || !p.age_group || p.age_group === selectedChild.age_group),
      ),
    [pricingPlans, selectedChild],
  );

  const eligibleMonthlyPlans = useMemo(
    () =>
      pricingPlans.filter(
        (p) =>
          p.billing_unit === "monthly" &&
          (!selectedChild || !p.age_group || p.age_group === selectedChild.age_group),
      ),
    [pricingPlans, selectedChild],
  );

  const activeDropinPlan =
    eligibleDropinPlans.find((p) => p.id === selectedPlanId) ??
    eligibleDropinPlans[0] ??
    null;

  const activeMonthlyPlan =
    eligibleMonthlyPlans.find((p) => p.id === selectedPlanId) ??
    eligibleMonthlyPlans[0] ??
    null;

  const matchingSlots = useMemo(() => {
    if (!activeDropinPlan) return [];
    return availabilitySlots.filter(
      (s) =>
        s.slot_type === activeDropinPlan.billing_unit &&
        s.booked_count < s.capacity,
    );
  }, [availabilitySlots, activeDropinPlan]);

  const activeSlot =
    matchingSlots.find((s) => s.id === selectedSlotId) ??
    matchingSlots[0] ??
    null;

  const childActiveSub = activeSubscriptions.find(
    (s) => s.child_id === selectedChildId,
  );

  if (childrenList.length === 0) {
    return (
      <div className="rounded-[1.75rem] border border-foreground/10 bg-[#FFFDF9] p-6 shadow-[0_14px_34px_-26px_rgba(29,35,50,0.22)]">
        <h2 className="text-lg font-bold text-foreground">Request Childcare</h2>
        <p className="mt-2 text-sm leading-relaxed text-foreground-muted">
          Add a child profile first so Little Steps can match age-group pricing and submit your
          request securely.
        </p>
        <Link
          href="/parent/children?add=1"
          className="mt-4 inline-flex w-full items-center justify-center rounded-full bg-foreground px-5 py-2.5 text-sm font-semibold text-background transition hover:bg-foreground/90"
        >
          Add Child Profile
        </Link>
      </div>
    );
  }

  return (
    <div className="rounded-[1.75rem] border border-foreground/10 bg-[#FFFDF9] p-6 shadow-[0_18px_42px_-28px_rgba(29,35,50,0.28)]">
      <h2 className="text-lg font-bold text-foreground">Request Childcare</h2>
      <p className="mt-1 text-xs leading-relaxed text-foreground-muted">
        Submits directly through the secure PostgreSQL capacity-checked RPC. No online payment
        is charged in Phase 1.
      </p>

      <div
        role="tablist"
        aria-label="Booking type"
        className="mt-4 grid grid-cols-2 gap-1.5 rounded-full bg-surface p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === "dropin"}
          onClick={() => {
            setMode("dropin");
            setSelectedPlanId("");
          }}
          className={`rounded-full px-3 py-2 text-xs font-semibold transition ${
            mode === "dropin"
              ? "bg-foreground text-background shadow-2xs"
              : "text-foreground-muted hover:text-foreground"
          }`}
        >
          Hourly / Daily
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "monthly"}
          onClick={() => {
            setMode("monthly");
            setSelectedPlanId("");
          }}
          className={`rounded-full px-3 py-2 text-xs font-semibold transition ${
            mode === "monthly"
              ? "bg-foreground text-background shadow-2xs"
              : "text-foreground-muted hover:text-foreground"
          }`}
        >
          Monthly Plan
        </button>
      </div>

      {mode === "dropin" ? (
        <form action={bookingAction} className="mt-5 space-y-4">
          <input type="hidden" name="centerId" value={centerId} />
          <input
            type="hidden"
            name="bookingType"
            value={activeDropinPlan?.billing_unit ?? "hourly"}
          />

          {bookingState.status === "success" && bookingState.message ? (
            <div
              role="status"
              className="rounded-2xl border border-[#9CD5BE] bg-mint-soft/75 px-4 py-3 text-xs font-medium text-[#1E543E]"
            >
              <p>{bookingState.message}</p>
              {bookingState.createdId ? (
                <Link
                  href={`/parent/bookings/${bookingState.createdId}`}
                  className="mt-2 inline-block font-bold underline underline-offset-2"
                >
                  View booking request →
                </Link>
              ) : null}
            </div>
          ) : null}

          {bookingState.status === "error" && bookingState.message ? (
            <div
              role="alert"
              className="rounded-2xl border border-[#E3A69A] bg-[#FFF1EE] px-4 py-3 text-xs font-medium text-[#8A2C1D]"
            >
              {bookingState.message}
            </div>
          ) : null}

          <div>
            <label htmlFor={childSelectId} className="block text-xs font-semibold text-foreground">
              Child
            </label>
            <select
              id={childSelectId}
              name="childId"
              value={selectedChildId}
              onChange={(e) => setSelectedChildId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2.5 text-sm text-foreground"
            >
              {childrenList.map((child) => (
                <option key={child.id} value={child.id}>
                  {child.first_name} ({AGE_GROUP_META[child.age_group].label})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor={planSelectId} className="block text-xs font-semibold text-foreground">
              Pricing Plan
            </label>
            {eligibleDropinPlans.length === 0 ? (
              <p className="mt-1 rounded-xl border border-foreground/10 bg-surface px-3 py-2.5 text-xs text-foreground-muted">
                No active hourly/daily plans match {selectedChild?.first_name ?? "this child"}&apos;s age group.
              </p>
            ) : (
              <select
                id={planSelectId}
                name="pricingPlanId"
                value={activeDropinPlan?.id ?? ""}
                onChange={(e) => {
                  setSelectedPlanId(e.target.value);
                  setSelectedSlotId("");
                }}
                className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2.5 text-sm text-foreground"
              >
                {eligibleDropinPlans.map((plan) => (
                  <option key={plan.id} value={plan.id}>
                    {plan.name} — {formatCurrency(plan.price_cents, plan.currency)}{" "}
                    {BILLING_UNIT_LABELS[plan.billing_unit]}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div>
            <label htmlFor={slotSelectId} className="block text-xs font-semibold text-foreground">
              Available Time Slot
            </label>
            {matchingSlots.length === 0 ? (
              <p className="mt-1 rounded-xl border border-foreground/10 bg-surface px-3 py-2.5 text-xs text-foreground-muted">
                No open upcoming {activeDropinPlan?.billing_unit ?? ""} slots are currently published.
              </p>
            ) : (
              <select
                id={slotSelectId}
                name="slotId"
                value={activeSlot?.id ?? ""}
                onChange={(e) => setSelectedSlotId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2.5 text-sm text-foreground"
              >
                {matchingSlots.map((slot) => {
                  const left = slot.capacity - slot.booked_count;
                  return (
                    <option key={slot.id} value={slot.id}>
                      {formatShortDate(slot.starts_at)} ·{" "}
                      {formatTimeRange(slot.starts_at, slot.ends_at)} ({left} left)
                    </option>
                  );
                })}
              </select>
            )}
          </div>

          <div>
            <label htmlFor={notesId} className="block text-xs font-semibold text-foreground">
              Notes for center <span className="font-normal text-foreground-muted">(optional)</span>
            </label>
            <textarea
              id={notesId}
              name="parentNotes"
              rows={2}
              maxLength={300}
              placeholder="Schedule notes or drop-off details (max 300 chars)…"
              className="mt-1 w-full resize-none rounded-xl border border-foreground/15 bg-background px-3 py-2 text-sm text-foreground"
            />
          </div>

          {activeDropinPlan && activeSlot ? (
            <div className="rounded-xl bg-surface/80 px-3.5 py-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-foreground-muted">Plan rate</span>
                <span className="font-bold text-foreground">
                  {formatCurrency(activeDropinPlan.price_cents, activeDropinPlan.currency)}{" "}
                  {BILLING_UNIT_LABELS[activeDropinPlan.billing_unit]}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-foreground-muted">
                Authoritative total price is calculated by PostgreSQL on submission.
              </p>
            </div>
          ) : null}

          <button
            type="submit"
            disabled={isBooking || !activeDropinPlan || !activeSlot}
            className="w-full rounded-full bg-foreground px-5 py-3 text-sm font-semibold text-background transition hover:bg-foreground/90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isBooking ? "Submitting Request…" : "Submit Booking Request"}
          </button>
        </form>
      ) : (
        <form action={subAction} className="mt-5 space-y-4">
          <input type="hidden" name="centerId" value={centerId} />

          {subState.status === "success" && subState.message ? (
            <div
              role="status"
              className="rounded-2xl border border-[#9CD5BE] bg-mint-soft/75 px-4 py-3 text-xs font-medium text-[#1E543E]"
            >
              <p>{subState.message}</p>
              <Link
                href="/parent/subscriptions"
                className="mt-2 inline-block font-bold underline underline-offset-2"
              >
                View subscriptions →
              </Link>
            </div>
          ) : null}

          {subState.status === "error" && subState.message ? (
            <div
              role="alert"
              className="rounded-2xl border border-[#E3A69A] bg-[#FFF1EE] px-4 py-3 text-xs font-medium text-[#8A2C1D]"
            >
              {subState.message}
            </div>
          ) : null}

          {childActiveSub ? (
            <div className="rounded-2xl border border-[#B3CEEC] bg-sky-soft/65 px-3.5 py-2.5 text-xs text-[#214B73]">
              {selectedChild?.first_name ?? "This child"} already has an active monthly subscription
              at this center ({childActiveSub.pricing_plan?.name ?? "Monthly Plan"}).
            </div>
          ) : null}

          <div>
            <label htmlFor={childSelectId} className="block text-xs font-semibold text-foreground">
              Child
            </label>
            <select
              id={childSelectId}
              name="childId"
              value={selectedChildId}
              onChange={(e) => setSelectedChildId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2.5 text-sm text-foreground"
            >
              {childrenList.map((child) => (
                <option key={child.id} value={child.id}>
                  {child.first_name} ({AGE_GROUP_META[child.age_group].label})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor={planSelectId} className="block text-xs font-semibold text-foreground">
              Monthly Plan
            </label>
            {eligibleMonthlyPlans.length === 0 ? (
              <p className="mt-1 rounded-xl border border-foreground/10 bg-surface px-3 py-2.5 text-xs text-foreground-muted">
                No active monthly plans match {selectedChild?.first_name ?? "this child"}&apos;s age group.
              </p>
            ) : (
              <select
                id={planSelectId}
                name="pricingPlanId"
                value={activeMonthlyPlan?.id ?? ""}
                onChange={(e) => setSelectedPlanId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2.5 text-sm text-foreground"
              >
                {eligibleMonthlyPlans.map((plan) => (
                  <option key={plan.id} value={plan.id}>
                    {plan.name} — {formatCurrency(plan.price_cents, plan.currency)}/mo
                    {plan.included_hours_per_month
                      ? ` (${plan.included_hours_per_month} hrs)`
                      : ""}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div>
            <label htmlFor={subStartId} className="block text-xs font-semibold text-foreground">
              Preferred Start Date
            </label>
            <input
              id={subStartId}
              name="periodStart"
              type="datetime-local"
              defaultValue={defaultStartDateInput()}
              required
              className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2.5 text-sm text-foreground"
            />
            <p className="mt-1 text-[11px] text-foreground-muted">
              End date is automatically calculated server-side as 1 calendar month.
            </p>
          </div>

          <button
            type="submit"
            disabled={isSubscribing || !activeMonthlyPlan}
            className="w-full rounded-full bg-foreground px-5 py-3 text-sm font-semibold text-background transition hover:bg-foreground/90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSubscribing ? "Submitting…" : "Request Monthly Subscription"}
          </button>
        </form>
      )}
    </div>
  );
}
