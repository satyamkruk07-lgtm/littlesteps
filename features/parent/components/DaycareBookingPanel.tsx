"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useActionState,
  useId,
  useMemo,
  useState,
} from "react";
import {
  createBookingAction,
  createSubscriptionAction,
  type SimpleActionState,
} from "@/features/parent/actions";
import {
  AGE_GROUP_META,
  BILLING_UNIT_LABELS,
  formatCurrency,
  formatDate,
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
  centerName: string;
  pricingPlans: PricingPlanRecord[];
  availabilitySlots: AvailabilitySlotRecord[];
  childrenList: ChildRecord[];
  activeSubscriptions: SubscriptionListItem[];
  defaultDateKey?: string;
}

const INITIAL_STATE: SimpleActionState = { status: "idle" };

function computeDropinEstimate(
  plan: PricingPlanRecord,
  slot: AvailabilitySlotRecord,
): { units: number; unitLabel: string; totalCents: number } {
  const startMs = new Date(slot.starts_at).getTime();
  const endMs = new Date(slot.ends_at).getTime();
  const diffMs = Math.max(0, endMs - startMs);
  if (plan.billing_unit === "daily") {
    const units = Math.max(1, Math.ceil(diffMs / 86400000));
    return {
      units,
      unitLabel: units === 1 ? "day" : "days",
      totalCents: units * plan.price_cents,
    };
  }
  const units = Math.max(1, Math.ceil(diffMs / 3600000));
  return {
    units,
    unitLabel: units === 1 ? "hour" : "hours",
    totalCents: units * plan.price_cents,
  };
}

function localDateKey(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso.slice(0, 10);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
}

function localDatetimeToIso(localValue: string): string {
  if (!localValue) return "";
  const dt = new Date(localValue);
  return Number.isNaN(dt.getTime()) ? localValue : dt.toISOString();
}

export function DaycareBookingPanel({
  centerId,
  centerName,
  pricingPlans,
  availabilitySlots,
  childrenList,
  activeSubscriptions,
  defaultDateKey = "",
}: DaycareBookingPanelProps) {
  const router = useRouter();
  const childSelectId = useId();
  const planSelectId = useId();
  const notesId = useId();
  const subStartId = useId();
  const monthlyStartId = useId();
  const monthlyEndId = useId();
  const monthlyNotesId = useId();

  const [mode, setMode] = useState<"dropin" | "monthly">("dropin");
  const [monthlyFlow, setMonthlyFlow] = useState<"book_sub" | "new_sub">("new_sub");
  const [selectedChildId, setSelectedChildId] = useState(childrenList[0]?.id ?? "");
  const [selectedPlanId, setSelectedPlanId] = useState("");
  const [selectedSlotId, setSelectedSlotId] = useState("");
  const [parentNotes, setParentNotes] = useState("");
  const [reviewingDropin, setReviewingDropin] = useState(false);

  const [subStartLocal, setSubStartLocal] = useState(
    defaultDateKey ? `${defaultDateKey}T09:00` : "",
  );
  const [monthlySlotId, setMonthlySlotId] = useState("");
  const [monthlyStartLocal, setMonthlyStartLocal] = useState(
    defaultDateKey ? `${defaultDateKey}T09:00` : "",
  );
  const [monthlyEndLocal, setMonthlyEndLocal] = useState(
    defaultDateKey ? `${defaultDateKey}T12:00` : "",
  );
  const [monthlyNotes, setMonthlyNotes] = useState("");
  const [monthlyUseSlot, setMonthlyUseSlot] = useState(true);
  const [reviewingMonthlyBooking, setReviewingMonthlyBooking] = useState(false);

  const [bookingState, bookingAction, isBooking] = useActionState(
    async (prev: SimpleActionState, formData: FormData) => {
      const result = await createBookingAction(prev, formData);
      setReviewingDropin(false);
      if (result.status === "success") {
        setParentNotes("");
        setSelectedSlotId("");
      }
      router.refresh();
      return result;
    },
    INITIAL_STATE,
  );
  const [monthlyBookingState, monthlyBookingAction, isMonthlyBooking] = useActionState(
    async (prev: SimpleActionState, formData: FormData) => {
      const result = await createBookingAction(prev, formData);
      setReviewingMonthlyBooking(false);
      if (result.status === "success") {
        setMonthlyNotes("");
        setMonthlySlotId("");
      }
      router.refresh();
      return result;
    },
    INITIAL_STATE,
  );
  const [subState, subAction, isSubscribing] = useActionState(
    async (prev: SimpleActionState, formData: FormData) => {
      const result = await createSubscriptionAction(prev, formData);
      if (result.status === "success") {
        router.refresh();
      }
      return result;
    },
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

  // Include full slots in the picker so families clearly see "Fully Booked" instead of silent omissions.
  const matchingSlots = useMemo(() => {
    if (!activeDropinPlan) return [];
    return availabilitySlots.filter((s) => s.slot_type === activeDropinPlan.billing_unit);
  }, [availabilitySlots, activeDropinPlan]);

  const groupedMatchingSlots = useMemo(() => {
    const groups = new Map<string, { label: string; slots: AvailabilitySlotRecord[] }>();
    for (const slot of matchingSlots) {
      const key = localDateKey(slot.starts_at);
      const existing = groups.get(key);
      if (existing) {
        existing.slots.push(slot);
      } else {
        groups.set(key, { label: formatShortDate(slot.starts_at), slots: [slot] });
      }
    }
    return Array.from(groups.entries());
  }, [matchingSlots]);

  const openMatchingSlots = useMemo(
    () => matchingSlots.filter((s) => s.booked_count < s.capacity),
    [matchingSlots],
  );

  const activeSlot =
    openMatchingSlots.find((s) => s.id === selectedSlotId) ??
    openMatchingSlots[0] ??
    null;

  const dropinEstimate =
    activeDropinPlan && activeSlot
      ? computeDropinEstimate(activeDropinPlan, activeSlot)
      : null;

  const isMonthlyCustomRangeInvalid =
    !monthlyUseSlot &&
    Boolean(monthlyStartLocal && monthlyEndLocal) &&
    new Date(monthlyEndLocal).getTime() <= new Date(monthlyStartLocal).getTime();

  const childActiveSub = activeSubscriptions.find(
    (s) => s.child_id === selectedChildId,
  );

  // When a child with an active subscription is selected on Monthly tab, default to booking against it.
  const effectiveMonthlyFlow = childActiveSub ? monthlyFlow : "new_sub";

  const activeSubWindowSlots = useMemo(() => {
    if (!childActiveSub) return [];
    const subStart = new Date(childActiveSub.current_period_start).getTime();
    const subEnd = new Date(childActiveSub.current_period_end).getTime();
    return availabilitySlots.filter((s) => {
      const sStart = new Date(s.starts_at).getTime();
      const sEnd = new Date(s.ends_at).getTime();
      return sStart >= subStart && sEnd <= subEnd;
    });
  }, [availabilitySlots, childActiveSub]);

  const openSubSlots = useMemo(
    () => activeSubWindowSlots.filter((s) => s.booked_count < s.capacity),
    [activeSubWindowSlots],
  );

  const selectedMonthlySlot =
    openSubSlots.find((s) => s.id === monthlySlotId) ?? openSubSlots[0] ?? null;

  if (childrenList.length === 0) {
    return (
      <div
        id="booking-panel"
        className="scroll-mt-24 rounded-[1.75rem] border border-foreground/10 bg-[#FFFDF9] p-6 shadow-[0_14px_34px_-26px_rgba(29,35,50,0.22)]"
      >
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
    <div
      id="booking-panel"
      className="scroll-mt-24 rounded-[1.75rem] border border-foreground/10 bg-[#FFFDF9] p-6 shadow-[0_18px_42px_-28px_rgba(29,35,50,0.28)]"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-foreground">Request Childcare</h2>
          <p className="mt-1 text-xs leading-relaxed text-foreground-muted">
            Capacity-checked booking request. No online payment is charged in Phase 1 — requests start as{" "}
            <strong className="text-foreground">Pending Review</strong>.
          </p>
        </div>
      </div>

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
            setReviewingDropin(false);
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
            setReviewingDropin(false);
            setMonthlyFlow(childActiveSub ? "book_sub" : "new_sub");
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
          <input type="hidden" name="childId" value={selectedChildId} />
          <input type="hidden" name="pricingPlanId" value={activeDropinPlan?.id ?? ""} />
          <input type="hidden" name="slotId" value={activeSlot?.id ?? ""} />
          <input type="hidden" name="parentNotes" value={parentNotes} />

          {bookingState.status === "success" && bookingState.message ? (
            <div
              role="status"
              className="rounded-2xl border border-[#9CD5BE] bg-mint-soft/75 px-4 py-3 text-xs font-medium text-[#1E543E] space-y-2"
            >
              <p>{bookingState.message}</p>
              {bookingState.createdId ? (
                <div className="flex flex-wrap gap-3 pt-1">
                  <Link
                    href={`/parent/payments/checkout?bookingId=${bookingState.createdId}`}
                    className="inline-flex items-center rounded-full bg-foreground px-3.5 py-1.5 text-[11px] font-bold text-background hover:bg-foreground/90"
                  >
                    Pay Now — Demo →
                  </Link>
                  <Link
                    href={`/parent/bookings/${bookingState.createdId}`}
                    className="inline-flex items-center font-bold underline underline-offset-2"
                  >
                    Track booking request →
                  </Link>
                </div>
              ) : null}
            </div>
          ) : null}

          {bookingState.status === "error" && bookingState.message ? (
            <div
              role="alert"
              className="rounded-2xl border border-[#E3A69A] bg-[#FFF1EE] px-4 py-3 text-xs font-medium text-[#8A2C1D]"
            >
              <p>{bookingState.message}</p>
              <button
                type="button"
                onClick={() => router.refresh()}
                className="mt-2 inline-block font-bold underline underline-offset-2"
              >
                Refresh live availability
              </button>
            </div>
          ) : null}

          {reviewingDropin && activeDropinPlan && activeSlot && selectedChild ? (
            <div className="space-y-4 rounded-2xl border border-foreground/12 bg-surface/65 p-4">
              <div>
                <p className="font-mono text-[10px] font-semibold tracking-wider text-foreground-muted uppercase">
                  Final Review
                </p>
                <h3 className="mt-0.5 text-sm font-bold text-foreground">
                  Review your booking request
                </h3>
              </div>

              <dl className="space-y-2 text-xs">
                <div className="flex justify-between gap-3">
                  <dt className="text-foreground-muted">Centre</dt>
                  <dd className="text-right font-semibold text-foreground">{centerName}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-foreground-muted">Child</dt>
                  <dd className="text-right font-semibold text-foreground">
                    {selectedChild.first_name} ({AGE_GROUP_META[selectedChild.age_group].label})
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-foreground-muted">Plan</dt>
                  <dd className="text-right font-semibold text-foreground">
                    {activeDropinPlan.name} ({activeDropinPlan.billing_unit})
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-foreground-muted">Date &amp; Time</dt>
                  <dd className="text-right font-semibold text-foreground">
                    {formatShortDate(activeSlot.starts_at)}
                    <br />
                    <span className="font-normal text-foreground-muted">
                      {formatTimeRange(activeSlot.starts_at, activeSlot.ends_at)}
                    </span>
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-foreground-muted">Live availability</dt>
                  <dd className="font-mono font-semibold text-[#1E543E]">
                    {activeSlot.capacity - activeSlot.booked_count} of {activeSlot.capacity} left
                  </dd>
                </div>
                <div className="flex justify-between gap-3 border-t border-foreground/8 pt-2">
                  <dt className="text-foreground-muted">Unit rate</dt>
                  <dd className="font-semibold text-foreground tabular-nums">
                    {formatCurrency(activeDropinPlan.price_cents, activeDropinPlan.currency)}{" "}
                    <span className="text-[11px] font-normal text-foreground-muted">
                      {BILLING_UNIT_LABELS[activeDropinPlan.billing_unit]}
                    </span>
                  </dd>
                </div>
                {dropinEstimate ? (
                  <div className="flex justify-between gap-3">
                    <dt className="text-foreground-muted">
                      Estimated total ({dropinEstimate.units} {dropinEstimate.unitLabel})
                    </dt>
                    <dd className="text-sm font-bold text-foreground tabular-nums">
                      {formatCurrency(dropinEstimate.totalCents, activeDropinPlan.currency)}
                    </dd>
                  </div>
                ) : null}
                {parentNotes.trim() ? (
                  <div className="rounded-xl bg-background px-3 py-2">
                    <dt className="text-[10px] font-semibold text-foreground-muted uppercase">
                      Notes
                    </dt>
                    <dd className="mt-0.5 text-foreground">{parentNotes.trim()}</dd>
                  </div>
                ) : null}
              </dl>

              <p className="rounded-xl border border-[#EAD389] bg-sun-soft/65 px-3 py-2 text-[11px] leading-relaxed text-[#6F5512]">
                Submitting holds 1 spot as <strong>Pending Review</strong> until the centre accepts or rejects. Total price is verified server-side. No online charge occurs in Phase 1.
              </p>

              <div className="flex flex-col gap-2">
                <button
                  type="submit"
                  disabled={isBooking}
                  className="w-full rounded-full bg-foreground px-5 py-3 text-sm font-semibold text-background transition hover:bg-foreground/90 disabled:opacity-60"
                >
                  {isBooking ? "Submitting Request…" : "Confirm & Submit Request"}
                </button>
                <button
                  type="button"
                  disabled={isBooking}
                  onClick={() => setReviewingDropin(false)}
                  className="w-full rounded-full border border-foreground/15 bg-background px-4 py-2 text-xs font-semibold text-foreground hover:bg-surface disabled:opacity-60"
                >
                  Back to Edit
                </button>
              </div>
            </div>
          ) : (
            <>
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor={childSelectId} className="block text-xs font-semibold text-foreground">
                    1. Select Child
                  </label>
                  <Link
                    href="/parent/children?add=1"
                    className="text-[11px] font-semibold text-foreground-muted underline underline-offset-2 hover:text-foreground"
                  >
                    + Add child
                  </Link>
                </div>
                <select
                  id={childSelectId}
                  value={selectedChildId}
                  onChange={(e) => {
                    setSelectedChildId(e.target.value);
                    setSelectedPlanId("");
                    setSelectedSlotId("");
                  }}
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
                  2. Pricing Plan
                </label>
                {eligibleDropinPlans.length === 0 ? (
                  <p className="mt-1 rounded-xl border border-foreground/10 bg-surface px-3 py-2.5 text-xs text-foreground-muted">
                    No active hourly/daily plans match {selectedChild?.first_name ?? "this child"}&apos;s age group.
                  </p>
                ) : (
                  <select
                    id={planSelectId}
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
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground">
                    3. Select Time Slot
                  </span>
                  {activeDropinPlan ? (
                    <span className="font-mono text-[10px] text-foreground-muted">
                      {openMatchingSlots.length} open
                    </span>
                  ) : null}
                </div>

                {matchingSlots.length === 0 ? (
                  <p className="mt-1.5 rounded-xl border border-foreground/10 bg-surface px-3 py-2.5 text-xs text-foreground-muted">
                    No upcoming {activeDropinPlan?.billing_unit ?? ""} slots are currently published.
                  </p>
                ) : (
                  <div className="mt-2 max-h-64 space-y-3 overflow-y-auto pr-1">
                    {groupedMatchingSlots.map(([dateKey, group]) => (
                      <div key={dateKey} className="space-y-1.5">
                        <p className="font-mono text-[10px] font-semibold tracking-wider text-foreground-muted uppercase">
                          {group.label}
                        </p>
                        <div className="space-y-1.5">
                          {group.slots.map((slot) => {
                            const left = Math.max(0, slot.capacity - slot.booked_count);
                            const isFull = left === 0;
                            const isSelected = activeSlot?.id === slot.id;
                            return (
                              <button
                                key={slot.id}
                                type="button"
                                disabled={isFull}
                                onClick={() => setSelectedSlotId(slot.id)}
                                aria-pressed={isSelected}
                                className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs transition ${
                                  isFull
                                    ? "cursor-not-allowed border-foreground/8 bg-surface/60 text-foreground-muted opacity-70"
                                    : isSelected
                                      ? "border-foreground bg-foreground text-background shadow-2xs"
                                      : "border-foreground/12 bg-background text-foreground hover:border-foreground/30 hover:bg-surface/65"
                                }`}
                              >
                                <span className="font-semibold">
                                  {formatTimeRange(slot.starts_at, slot.ends_at)}
                                </span>
                                <span
                                  className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                                    isFull
                                      ? "bg-[#FFF0EC] text-[#8A2C1D]"
                                      : isSelected
                                        ? "bg-background/20 text-background"
                                        : left === 1
                                          ? "bg-sun-soft text-[#6F5512]"
                                          : "bg-mint-soft text-[#1E543E]"
                                  }`}
                                >
                                  {isFull ? "Full" : `${left}/${slot.capacity} left`}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label htmlFor={notesId} className="block text-xs font-semibold text-foreground">
                  4. Notes for center{" "}
                  <span className="font-normal text-foreground-muted">(optional)</span>
                </label>
                <textarea
                  id={notesId}
                  value={parentNotes}
                  onChange={(e) => setParentNotes(e.target.value)}
                  rows={2}
                  maxLength={300}
                  placeholder="Schedule notes or drop-off details (max 300 chars)…"
                  className="mt-1 w-full resize-none rounded-xl border border-foreground/15 bg-background px-3 py-2 text-sm text-foreground"
                />
              </div>

              {activeDropinPlan && activeSlot && dropinEstimate ? (
                <div className="rounded-xl bg-surface/80 px-3.5 py-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-foreground-muted">
                      Est. total ({dropinEstimate.units} {dropinEstimate.unitLabel})
                    </span>
                    <span className="font-bold text-foreground tabular-nums">
                      {formatCurrency(dropinEstimate.totalCents, activeDropinPlan.currency)}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-foreground-muted">
                    Rate: {formatCurrency(activeDropinPlan.price_cents, activeDropinPlan.currency)}{" "}
                    {BILLING_UNIT_LABELS[activeDropinPlan.billing_unit]}. Final total is verified
                    server-side on submission.
                  </p>
                </div>
              ) : null}

              <button
                type="button"
                disabled={!activeDropinPlan || !activeSlot}
                onClick={() => setReviewingDropin(true)}
                className="w-full rounded-full bg-foreground px-5 py-3 text-sm font-semibold text-background transition hover:bg-foreground/90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Review Booking Request
              </button>
            </>
          )}
        </form>
      ) : (
        <div className="mt-5 space-y-4">
          <div>
            <label htmlFor={childSelectId} className="block text-xs font-semibold text-foreground">
              Child
            </label>
            <select
              id={childSelectId}
              value={selectedChildId}
              onChange={(e) => {
                const nextId = e.target.value;
                setSelectedChildId(nextId);
                setSelectedPlanId("");
                setMonthlySlotId("");
                setReviewingMonthlyBooking(false);
                const hasSub = activeSubscriptions.some((s) => s.child_id === nextId);
                setMonthlyFlow(hasSub ? "book_sub" : "new_sub");
              }}
              className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2.5 text-sm text-foreground"
            >
              {childrenList.map((child) => (
                <option key={child.id} value={child.id}>
                  {child.first_name} ({AGE_GROUP_META[child.age_group].label})
                </option>
              ))}
            </select>
          </div>

          {childActiveSub ? (
            <div className="space-y-3 rounded-2xl border border-[#B3CEEC] bg-sky-soft/45 p-3.5 text-xs text-[#214B73]">
              <p className="font-semibold">
                Active subscription for {selectedChild?.first_name ?? "this child"}
              </p>
              <p className="text-[11px] leading-relaxed">
                {childActiveSub.pricing_plan?.name ?? "Monthly Plan"} · Valid{" "}
                {formatDate(childActiveSub.current_period_start)} –{" "}
                {formatDate(childActiveSub.current_period_end)}.
              </p>
              <div className="grid grid-cols-2 gap-1 rounded-full bg-background/80 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setMonthlyFlow("book_sub");
                    setReviewingMonthlyBooking(false);
                  }}
                  className={`rounded-full px-2.5 py-1.5 text-[11px] font-semibold transition ${
                    effectiveMonthlyFlow === "book_sub"
                      ? "bg-foreground text-background"
                      : "text-foreground-muted hover:text-foreground"
                  }`}
                >
                  Book Session
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMonthlyFlow("new_sub");
                    setReviewingMonthlyBooking(false);
                  }}
                  className={`rounded-full px-2.5 py-1.5 text-[11px] font-semibold transition ${
                    effectiveMonthlyFlow === "new_sub"
                      ? "bg-foreground text-background"
                      : "text-foreground-muted hover:text-foreground"
                  }`}
                >
                  New Plan
                </button>
              </div>
            </div>
          ) : null}

          {effectiveMonthlyFlow === "book_sub" && childActiveSub ? (
            <form action={monthlyBookingAction} className="space-y-4">
              <input type="hidden" name="centerId" value={centerId} />
              <input type="hidden" name="childId" value={selectedChildId} />
              <input type="hidden" name="bookingType" value="monthly" />
              <input type="hidden" name="subscriptionId" value={childActiveSub.id} />
              <input type="hidden" name="pricingPlanId" value={childActiveSub.pricing_plan_id} />
              <input
                type="hidden"
                name="slotId"
                value={monthlyUseSlot ? (selectedMonthlySlot?.id ?? "") : ""}
              />
              <input
                type="hidden"
                name="startsAt"
                value={monthlyUseSlot ? "" : localDatetimeToIso(monthlyStartLocal)}
              />
              <input
                type="hidden"
                name="endsAt"
                value={monthlyUseSlot ? "" : localDatetimeToIso(monthlyEndLocal)}
              />
              <input type="hidden" name="parentNotes" value={monthlyNotes} />

              {monthlyBookingState.status === "success" && monthlyBookingState.message ? (
                <div
                  role="status"
                  className="rounded-2xl border border-[#9CD5BE] bg-mint-soft/75 px-4 py-3 text-xs font-medium text-[#1E543E]"
                >
                  <p>{monthlyBookingState.message}</p>
                  {monthlyBookingState.createdId ? (
                    <Link
                      href={`/parent/bookings/${monthlyBookingState.createdId}`}
                      className="mt-2 inline-block font-bold underline underline-offset-2"
                    >
                      Track booking request →
                    </Link>
                  ) : null}
                </div>
              ) : null}

              {monthlyBookingState.status === "error" && monthlyBookingState.message ? (
                <div
                  role="alert"
                  className="rounded-2xl border border-[#E3A69A] bg-[#FFF1EE] px-4 py-3 text-xs font-medium text-[#8A2C1D]"
                >
                  {monthlyBookingState.message}
                </div>
              ) : null}

              {reviewingMonthlyBooking ? (
                <div className="space-y-3 rounded-2xl border border-foreground/12 bg-surface/65 p-4 text-xs">
                  <p className="font-mono text-[10px] font-semibold tracking-wider text-foreground-muted uppercase">
                    Final Review · Monthly Care
                  </p>
                  <p className="font-semibold text-foreground">
                    {selectedChild?.first_name} under {childActiveSub.pricing_plan?.name ?? "Monthly Plan"}
                  </p>
                  <p className="text-foreground-muted">
                    {monthlyUseSlot && selectedMonthlySlot
                      ? `${formatShortDate(selectedMonthlySlot.starts_at)} · ${formatTimeRange(selectedMonthlySlot.starts_at, selectedMonthlySlot.ends_at)}`
                      : `${monthlyStartLocal.replace("T", " ")} → ${monthlyEndLocal.replace("T", " ")}`}
                  </p>
                  <p className="rounded-xl bg-background px-3 py-2 text-[11px] text-foreground-muted">
                    Covered by your active subscription ($0 additional booking charge; subject to monthly hour limit).
                  </p>
                  <div className="flex flex-col gap-2">
                    <button
                      type="submit"
                      disabled={isMonthlyBooking}
                      className="w-full rounded-full bg-foreground px-5 py-2.5 text-xs font-semibold text-background disabled:opacity-60"
                    >
                      {isMonthlyBooking ? "Submitting…" : "Confirm & Submit Request"}
                    </button>
                    <button
                      type="button"
                      disabled={isMonthlyBooking}
                      onClick={() => setReviewingMonthlyBooking(false)}
                      className="w-full rounded-full border border-foreground/15 bg-background px-4 py-2 text-xs font-semibold text-foreground"
                    >
                      Back to Edit
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-1.5 rounded-full bg-surface p-1 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setMonthlyUseSlot(true)}
                      className={`rounded-full px-3 py-1.5 font-semibold transition ${
                        monthlyUseSlot
                          ? "bg-background text-foreground shadow-2xs"
                          : "text-foreground-muted"
                      }`}
                    >
                      Pick Published Slot
                    </button>
                    <button
                      type="button"
                      onClick={() => setMonthlyUseSlot(false)}
                      className={`rounded-full px-3 py-1.5 font-semibold transition ${
                        !monthlyUseSlot
                          ? "bg-background text-foreground shadow-2xs"
                          : "text-foreground-muted"
                      }`}
                    >
                      Custom Window
                    </button>
                  </div>

                  {monthlyUseSlot ? (
                    activeSubWindowSlots.length === 0 ? (
                      <p className="rounded-xl border border-foreground/10 bg-surface px-3 py-2.5 text-xs text-foreground-muted">
                        No published slots fall inside this subscription period. Switch to{" "}
                        <strong>Custom Window</strong> to request specific hours.
                      </p>
                    ) : (
                      <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
                        {activeSubWindowSlots.map((slot) => {
                          const left = Math.max(0, slot.capacity - slot.booked_count);
                          const isFull = left === 0;
                          const isSelected = selectedMonthlySlot?.id === slot.id;
                          return (
                            <button
                              key={slot.id}
                              type="button"
                              disabled={isFull}
                              onClick={() => setMonthlySlotId(slot.id)}
                              className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs transition ${
                                isFull
                                  ? "cursor-not-allowed border-foreground/8 bg-surface/60 opacity-65"
                                  : isSelected
                                    ? "border-foreground bg-foreground text-background"
                                    : "border-foreground/12 bg-background hover:bg-surface/65"
                              }`}
                            >
                              <span>
                                <strong>{formatShortDate(slot.starts_at)}</strong> ·{" "}
                                {formatTimeRange(slot.starts_at, slot.ends_at)}
                              </span>
                              <span className="font-mono text-[10px]">
                                {isFull ? "Full" : `${left} left`}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )
                  ) : (
                    <div className="space-y-3">
                      <div>
                        <label htmlFor={monthlyStartId} className="block text-xs font-semibold text-foreground">
                          Start Date &amp; Time
                        </label>
                        <input
                          id={monthlyStartId}
                          type="datetime-local"
                          value={monthlyStartLocal}
                          onChange={(e) => setMonthlyStartLocal(e.target.value)}
                          required
                          className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2 text-sm text-foreground"
                        />
                      </div>
                      <div>
                        <label htmlFor={monthlyEndId} className="block text-xs font-semibold text-foreground">
                          End Date &amp; Time
                        </label>
                        <input
                          id={monthlyEndId}
                          type="datetime-local"
                          value={monthlyEndLocal}
                          onChange={(e) => setMonthlyEndLocal(e.target.value)}
                          required
                          className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2 text-sm text-foreground"
                        />
                      </div>
                      {isMonthlyCustomRangeInvalid ? (
                        <p role="alert" className="text-[11px] font-medium text-[#8A2C1D]">
                          End time must be after start time.
                        </p>
                      ) : null}
                    </div>
                  )}

                  <div>
                    <label htmlFor={monthlyNotesId} className="block text-xs font-semibold text-foreground">
                      Notes <span className="font-normal text-foreground-muted">(optional)</span>
                    </label>
                    <textarea
                      id={monthlyNotesId}
                      value={monthlyNotes}
                      onChange={(e) => setMonthlyNotes(e.target.value)}
                      rows={2}
                      maxLength={300}
                      placeholder="Drop-off notes for this session…"
                      className="mt-1 w-full resize-none rounded-xl border border-foreground/15 bg-background px-3 py-2 text-sm text-foreground"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={
                      monthlyUseSlot
                        ? !selectedMonthlySlot
                        : !monthlyStartLocal || !monthlyEndLocal || isMonthlyCustomRangeInvalid
                    }
                    onClick={() => setReviewingMonthlyBooking(true)}
                    className="w-full rounded-full bg-foreground px-5 py-3 text-sm font-semibold text-background transition hover:bg-foreground/90 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Review Monthly Session
                  </button>
                </>
              )}
            </form>
          ) : (
            <form action={subAction} className="space-y-4">
              <input type="hidden" name="centerId" value={centerId} />
              <input type="hidden" name="childId" value={selectedChildId} />
              <input type="hidden" name="pricingPlanId" value={activeMonthlyPlan?.id ?? ""} />
              <input
                type="hidden"
                name="periodStart"
                value={localDatetimeToIso(subStartLocal)}
              />

              {subState.status === "success" && subState.message ? (
                <div
                  role="status"
                  className="rounded-2xl border border-[#9CD5BE] bg-mint-soft/75 px-4 py-3 text-xs font-medium text-[#1E543E] space-y-2"
                >
                  <p>{subState.message}</p>
                  <div className="flex flex-wrap gap-3 pt-1">
                    {subState.createdId ? (
                      <Link
                        href={`/parent/payments/checkout?subscriptionId=${subState.createdId}`}
                        className="inline-flex items-center rounded-full bg-foreground px-3.5 py-1.5 text-[11px] font-bold text-background hover:bg-foreground/90"
                      >
                        Pay Now — Demo →
                      </Link>
                    ) : null}
                    <Link
                      href="/parent/subscriptions"
                      className="inline-flex items-center font-bold underline underline-offset-2"
                    >
                      View subscriptions →
                    </Link>
                  </div>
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
                  type="datetime-local"
                  value={subStartLocal}
                  onChange={(e) => setSubStartLocal(e.target.value)}
                  required
                  className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2.5 text-sm text-foreground"
                />
                <p className="mt-1 text-[11px] text-foreground-muted">
                  End date is automatically calculated server-side as 1 calendar month.
                </p>
              </div>

              <button
                type="submit"
                disabled={isSubscribing || !activeMonthlyPlan || !subStartLocal}
                className="w-full rounded-full bg-foreground px-5 py-3 text-sm font-semibold text-background transition hover:bg-foreground/90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isSubscribing ? "Submitting…" : "Request Monthly Subscription"}
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
