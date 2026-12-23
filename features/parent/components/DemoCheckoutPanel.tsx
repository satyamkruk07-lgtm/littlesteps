"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { DemoNoticeBanner } from "@/components/payments/DemoNoticeBanner";
import {
  BookingStatusBadge,
  DemoPaymentStatusBadge,
  SubscriptionStatusBadge,
} from "@/components/parent/StatusBadge";
import {
  CheckIcon,
  ShieldCheckIcon,
} from "@/components/parent/ParentIcons";
import { processDemoPaymentAction } from "@/features/parent/actions";
import {
  AGE_GROUP_META,
  DEMO_PAYMENT_NOTICE,
  formatCurrency,
  formatDate,
  formatShortDate,
  formatTimeRange,
} from "@/lib/parent/format";
import type {
  AgeGroup,
  BookingStatus,
  BookingType,
  DemoPaymentRpcResult,
  DemoPaymentSummary,
  SubscriptionStatus,
} from "@/types/parent";

export interface DemoCheckoutTarget {
  kind: "booking" | "subscription";
  id: string;
  centerId: string;
  centerName: string;
  centerLocation: string;
  childName: string;
  childAgeGroup: AgeGroup | null;
  planName: string;
  amountCents: number;
  currency: string;
  schedulePrimary: string;
  scheduleSecondary: string;
  bookingType?: BookingType;
  bookingStatus?: BookingStatus;
  subscriptionStatus?: SubscriptionStatus;
  includedHoursPerMonth?: number | null;
  existingPayment: DemoPaymentSummary | null;
}

export function DemoCheckoutPanel({
  target,
  initialIdempotencyKey,
}: {
  target: DemoCheckoutTarget;
  initialIdempotencyKey: string;
}) {
  const router = useRouter();
  const [idempotencyKey, setIdempotencyKey] = useState(initialIdempotencyKey);
  const [completedPayment, setCompletedPayment] = useState<DemoPaymentRpcResult | null>(
    null,
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const inFlightRef = useRef(false);

  const alreadyPaid =
    target.existingPayment?.payment_status === "successful"
      ? target.existingPayment
      : null;

  const activeSuccess =
    completedPayment?.payment_status === "successful"
      ? completedPayment
      : alreadyPaid;

  const handleSimulate = (outcome: "successful" | "failed" | "cancelled") => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setErrorMsg(null);
    const keyForAttempt = idempotencyKey;
    startTransition(async () => {
      try {
        const res = await processDemoPaymentAction({
          bookingId: target.kind === "booking" ? target.id : null,
          subscriptionId: target.kind === "subscription" ? target.id : null,
          outcome,
          idempotencyKey: keyForAttempt,
        });

        if (res.status === "error" || !res.payment) {
          // Network or server failure: keep the same idempotencyKey so a retry is safe.
          setErrorMsg(res.message ?? "Unable to process demo payment.");
          return;
        }

        setCompletedPayment(res.payment);
        if (res.payment.payment_status !== "successful") {
          // Persisted failed/cancelled attempt: generate a fresh key for the next new attempt.
          setIdempotencyKey(crypto.randomUUID());
        }
        router.refresh();
      } catch {
        // Transient network exception: preserve idempotencyKey for retry.
        setErrorMsg("Network error while submitting demo payment. Please retry safely.");
      } finally {
        inFlightRef.current = false;
      }
    });
  };

  if (activeSuccess) {
    const txRef = activeSuccess.transaction_reference;
    const paidTimestamp =
      activeSuccess.paid_at ?? activeSuccess.created_at;

    return (
      <div className="space-y-6">
        <DemoNoticeBanner variant="checkout" />

        <section className="rounded-[2rem] border border-[#9CD5BE] bg-[#FFFDF9] p-6 shadow-[0_20px_50px_-30px_rgba(30,84,62,0.3)] sm:p-8 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-foreground/8 pb-5">
            <div className="flex items-start gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-mint-soft text-[#1E543E]">
                <CheckIcon className="h-6 w-6" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-mint-soft px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#1E543E] uppercase">
                    DEMO · Successful
                  </span>
                  <span className="rounded-full bg-surface px-2.5 py-0.5 font-mono text-[10px] font-semibold text-foreground-muted uppercase">
                    {target.kind}
                  </span>
                </div>
                <h2 className="mt-2 font-serif text-2xl italic font-semibold text-foreground sm:text-3xl">
                  Demo Payment Successful
                </h2>
                <p className="mt-1 text-xs text-foreground-muted">
                  No real money was charged. Your simulated transaction has been saved.
                </p>
              </div>
            </div>

            <div className="sm:text-right">
              <p className="font-mono text-[10px] font-semibold tracking-wider text-foreground-muted uppercase">
                Amount Paid (DEMO)
              </p>
              <p className="mt-0.5 text-3xl font-bold text-foreground tabular-nums">
                {formatCurrency(activeSuccess.amount_cents, activeSuccess.currency)}
              </p>
            </div>
          </div>

          <dl className="grid gap-3.5 text-xs sm:grid-cols-2">
            <div className="rounded-2xl bg-surface/70 p-4">
              <dt className="font-mono text-[10px] font-semibold text-foreground-muted uppercase">
                Demo Transaction ID
              </dt>
              <dd className="mt-1 font-mono text-sm font-bold text-foreground break-all">
                {txRef}
              </dd>
            </div>
            <div className="rounded-2xl bg-surface/70 p-4">
              <dt className="font-mono text-[10px] font-semibold text-foreground-muted uppercase">
                {target.kind === "booking" ? "Booking Reference" : "Subscription Reference"}
              </dt>
              <dd className="mt-1 font-mono text-sm font-bold text-foreground">
                #{target.id.slice(0, 8)}{" "}
                <span className="font-normal text-foreground-muted">({target.id})</span>
              </dd>
            </div>
            <div className="rounded-2xl bg-surface/55 p-4">
              <dt className="font-mono text-[10px] font-semibold text-foreground-muted uppercase">
                Payment Method &amp; Mode
              </dt>
              <dd className="mt-1 font-semibold text-foreground">
                Demo Payment · Mode: <span className="font-mono">DEMO</span>
              </dd>
            </div>
            <div className="rounded-2xl bg-surface/55 p-4">
              <dt className="font-mono text-[10px] font-semibold text-foreground-muted uppercase">
                Transaction Timestamp
              </dt>
              <dd className="mt-1 font-semibold text-foreground">
                {formatDate(paidTimestamp)} ·{" "}
                {new Date(paidTimestamp).toLocaleTimeString("en-US", {
                  hour: "numeric",
                  minute: "2-digit",
                })}
              </dd>
            </div>
          </dl>

          <div className="rounded-2xl border border-[#B3CEEC] bg-sky-soft/45 p-4 text-xs leading-relaxed text-[#214B73]">
            {target.kind === "booking" ? (
              <>
                <strong className="font-semibold">Booking status remains independent:</strong>{" "}
                your booking status is still{" "}
                <strong className="uppercase">{target.bookingStatus ?? "requested"}</strong>. The
                daycare provider retains full authority to review and accept or reject the request.
              </>
            ) : (
              <>
                <strong className="font-semibold">Purchased Monthly Plan:</strong>{" "}
                {target.planName} ({target.schedulePrimary}). Subscription status remains{" "}
                <strong className="uppercase">{target.subscriptionStatus ?? "pending"}</strong>{" "}
                until provider/admin activation. No automatic recurring billing or auto-renewal is
                enabled in Demo Mode.
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              href={`/parent/payments/receipt/${activeSuccess.id}`}
              className="inline-flex items-center justify-center rounded-full bg-foreground px-5 py-2.5 text-xs font-semibold text-background transition hover:bg-foreground/90"
            >
              View Demo Receipt
            </Link>
            <Link
              href={
                target.kind === "booking"
                  ? `/parent/bookings/${target.id}`
                  : "/parent/subscriptions"
              }
              className="inline-flex items-center justify-center rounded-full border border-foreground/15 bg-background px-5 py-2.5 text-xs font-semibold text-foreground transition hover:bg-surface"
            >
              {target.kind === "booking" ? "Track Booking Status" : "Back to Subscriptions"}
            </Link>
            <Link
              href="/parent/payments"
              className="inline-flex items-center justify-center rounded-full border border-foreground/12 px-4 py-2.5 text-xs font-semibold text-foreground-muted transition hover:bg-surface hover:text-foreground"
            >
              Payment History
            </Link>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <DemoNoticeBanner variant="checkout" />

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Authoritative Server Summary */}
        <section className="rounded-[2rem] border border-foreground/8 bg-[#FFFDF9] p-6 shadow-[0_14px_34px_-26px_rgba(29,35,50,0.2)] sm:p-7 lg:col-span-7 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-foreground/8 pb-4">
            <div>
              <p className="font-mono text-[10px] font-semibold tracking-wider text-foreground-muted uppercase">
                {target.kind === "booking" ? "Booking Checkout" : "Monthly Plan Checkout"}
              </p>
              <h2 className="mt-1 text-xl font-bold text-foreground">{target.centerName}</h2>
              <p className="text-xs text-foreground-muted">{target.centerLocation}</p>
            </div>
            {target.kind === "booking" && target.bookingStatus ? (
              <BookingStatusBadge status={target.bookingStatus} />
            ) : target.subscriptionStatus ? (
              <SubscriptionStatusBadge status={target.subscriptionStatus} />
            ) : null}
          </div>

          <dl className="grid gap-3.5 text-xs sm:grid-cols-2">
            <div className="rounded-2xl bg-surface/70 p-4">
              <dt className="font-mono text-[10px] font-semibold text-foreground-muted uppercase">
                Child
              </dt>
              <dd className="mt-1 text-sm font-bold text-foreground">
                {target.childName}
                {target.childAgeGroup ? (
                  <span className="ml-1.5 text-xs font-normal text-foreground-muted">
                    ({AGE_GROUP_META[target.childAgeGroup].label})
                  </span>
                ) : null}
              </dd>
            </div>
            <div className="rounded-2xl bg-surface/70 p-4">
              <dt className="font-mono text-[10px] font-semibold text-foreground-muted uppercase">
                Plan
              </dt>
              <dd className="mt-1 text-sm font-bold text-foreground">
                {target.planName}
                {target.includedHoursPerMonth ? (
                  <span className="block text-[11px] font-normal text-foreground-muted">
                    {target.includedHoursPerMonth} hrs/month included
                  </span>
                ) : null}
              </dd>
            </div>
            <div className="rounded-2xl bg-surface/55 p-4">
              <dt className="font-mono text-[10px] font-semibold text-foreground-muted uppercase">
                {target.kind === "booking" ? "Scheduled Window" : "Subscription Period"}
              </dt>
              <dd className="mt-1 font-semibold text-foreground">
                {target.schedulePrimary}
                <span className="block text-[11px] font-normal text-foreground-muted">
                  {target.scheduleSecondary}
                </span>
              </dd>
            </div>
            <div className="rounded-2xl bg-surface/55 p-4">
              <dt className="font-mono text-[10px] font-semibold text-foreground-muted uppercase">
                Reference ID
              </dt>
              <dd className="mt-1 font-mono text-xs font-semibold text-foreground break-all">
                #{target.id.slice(0, 8)}
              </dd>
            </div>
          </dl>

          <div className="rounded-2xl border border-foreground/8 bg-background p-4 text-xs text-foreground-muted space-y-1.5">
            <p className="flex items-center gap-1.5 font-semibold text-foreground">
              <ShieldCheckIcon className="h-4 w-4 text-mint-accent" />
              Server-Verified Demo Amount
            </p>
            <p className="leading-relaxed">
              The payable amount ({formatCurrency(target.amountCents, target.currency)}) is derived
              directly on the server from the database record. No real payment gateway or card
              capture is connected.
            </p>
          </div>
        </section>

        {/* Right: Demo Payment Action Card */}
        <aside className="rounded-[2rem] border border-foreground/10 bg-[#FFFDF9] p-6 shadow-[0_18px_42px_-28px_rgba(29,35,50,0.28)] lg:col-span-5 space-y-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <p className="font-mono text-[10px] font-semibold tracking-wider text-foreground-muted uppercase">
                Payment Method
              </p>
              <span className="rounded-full bg-sun-soft px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#6F5512]">
                DEMO
              </span>
            </div>
            <p className="mt-1 text-base font-bold text-foreground">Demo Payment</p>
            <p className="text-xs text-foreground-muted">{DEMO_PAYMENT_NOTICE}</p>
          </div>

          <div className="rounded-2xl bg-surface/80 p-4">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs font-medium text-foreground-muted">
                Payable Amount (Demo)
              </span>
              <span className="text-2xl font-bold text-foreground tabular-nums">
                {formatCurrency(target.amountCents, target.currency)}
              </span>
            </div>
          </div>

          {completedPayment && completedPayment.payment_status !== "successful" ? (
            <div
              role="alert"
              className="rounded-2xl border border-[#E3A69A] bg-[#FFF1EE] p-4 text-xs text-[#8A2C1D] space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <DemoPaymentStatusBadge status={completedPayment.payment_status} />
                <span className="font-mono text-[10px]">
                  {completedPayment.transaction_reference}
                </span>
              </div>
              <p className="font-medium">
                {completedPayment.payment_status === "cancelled"
                  ? "Simulated demo checkout was cancelled. Click Pay Now — Demo to try again."
                  : "Simulated demo payment failed (for evaluation testing). Click Pay Now — Demo to try again."}
              </p>
            </div>
          ) : null}

          {errorMsg ? (
            <div
              role="alert"
              className="rounded-2xl border border-[#E3A69A] bg-[#FFF1EE] px-4 py-3 text-xs font-medium text-[#8A2C1D]"
            >
              {errorMsg}
            </div>
          ) : null}

          <button
            type="button"
            disabled={isPending}
            onClick={() => handleSimulate("successful")}
            className="w-full rounded-full bg-foreground px-5 py-3.5 text-sm font-semibold text-background transition hover:bg-foreground/90 disabled:opacity-60"
          >
            {isPending ? "Simulating Demo Payment…" : "Pay Now — Demo"}
          </button>

          <div className="border-t border-foreground/8 pt-4 space-y-2">
            <p className="font-mono text-[10px] font-semibold tracking-wider text-foreground-muted uppercase">
              Optional Evaluation Paths
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isPending}
                onClick={() => handleSimulate("failed")}
                className="rounded-full border border-[#E8B2A7] bg-background px-3 py-2 text-[11px] font-semibold text-[#9E3121] transition hover:bg-[#FFF0EC] disabled:opacity-60"
              >
                Simulate Failed
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={() => handleSimulate("cancelled")}
                className="rounded-full border border-foreground/15 bg-background px-3 py-2 text-[11px] font-semibold text-foreground-muted transition hover:bg-surface hover:text-foreground disabled:opacity-60"
              >
                Simulate Cancelled
              </button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

export function buildBookingScheduleDisplay(startsAt: string, endsAt: string) {
  return {
    schedulePrimary: formatShortDate(startsAt),
    scheduleSecondary: formatTimeRange(startsAt, endsAt),
  };
}

export function buildSubscriptionScheduleDisplay(start: string, end: string) {
  return {
    schedulePrimary: `${formatDate(start)} – ${formatDate(end)}`,
    scheduleSecondary: "1 calendar month (no auto-renewal in Demo Mode)",
  };
}
