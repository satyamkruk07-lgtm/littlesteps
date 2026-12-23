import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { io } from "next/cache";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import { ArrowLeftIcon } from "@/components/parent/ParentIcons";
import { ParentPageHeader } from "@/components/parent/ParentPageHeader";
import {
  AgeGroupBadge,
  BookingStatusBadge,
  DemoPaymentStatusBadge,
} from "@/components/parent/StatusBadge";
import { BookingStatusTimeline } from "@/components/bookings/BookingStatusTimeline";
import { AdminBookingActions } from "@/features/admin/components/AdminBookingActions";
import {
  getAdminBookingDetail,
  getAdminBookingModerationNotes,
  getAdminPaymentsForBooking,
} from "@/features/admin/queries";
import { requireRole } from "@/lib/auth/require-role";
import {
  BILLING_UNIT_LABELS,
  formatCurrency,
  formatDate,
  formatShortDate,
  formatTimeRange,
  PAYMENT_STATUS_LABELS,
} from "@/lib/parent/format";

export const metadata: Metadata = {
  title: "Booking Details · Admin Console · Little Steps",
  description: "Inspect booking lifecycle, pricing, notes, scoped parent contact RPC, and status moderation.",
};

async function AdminBookingDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await io();
  const [, { id }] = await Promise.all([
    requireRole(["admin"], { nextPath: "/admin/bookings" }),
    params,
  ]);

  const [res, moderationNotes, demoPayments] = await Promise.all([
    getAdminBookingDetail(id),
    getAdminBookingModerationNotes(id),
    getAdminPaymentsForBooking(id),
  ]);
  if (res.error) {
    return (
      <ErrorState
        message={res.error}
        retryHref="/admin/bookings"
        retryLabel="Back to Bookings"
      />
    );
  }
  if (!res.data) return notFound();

  const b = res.data;

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/admin/bookings"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground-muted hover:text-foreground"
        >
          <ArrowLeftIcon className="h-3.5 w-3.5" />
          Back to Bookings
        </Link>
      </div>

      <ParentPageHeader
        eyebrow={`Booking · ${b.booking_type}`}
        title={b.child?.first_name ?? "Child"}
        accentWord={b.center?.name ? `at ${b.center.name}` : undefined}
        description={`Booking ID: ${b.id}`}
        actions={<BookingStatusBadge status={b.status} />}
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <section className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6 lg:col-span-7 space-y-5">
          <BookingStatusTimeline
            status={b.status}
            createdAt={b.created_at}
            statusChangedAt={b.status_changed_at}
          />
          <h2 className="text-base font-bold text-foreground">Booking Summary</h2>
          <dl className="grid gap-3.5 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-foreground-muted">Schedule</dt>
              <dd className="mt-0.5 font-semibold text-foreground">
                {formatShortDate(b.starts_at)} · {formatTimeRange(b.starts_at, b.ends_at)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-foreground-muted">Price &amp; Plan</dt>
              <dd className="mt-0.5 font-semibold text-foreground tabular-nums">
                {formatCurrency(b.total_price_cents, b.currency)}
                {b.pricing_plan
                  ? ` · ${b.pricing_plan.name} (${BILLING_UNIT_LABELS[b.pricing_plan.billing_unit]})`
                  : ""}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-foreground-muted">Payment Status (Phase 1)</dt>
              <dd className="mt-0.5 font-mono text-xs text-foreground">
                {PAYMENT_STATUS_LABELS[b.payment_status]}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-foreground-muted">Child Age Group</dt>
              <dd className="mt-1">
                {b.child ? <AgeGroupBadge ageGroup={b.child.age_group} /> : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-foreground-muted">Parent</dt>
              <dd className="mt-0.5">
                {b.parent ? (
                  <Link
                    href={`/admin/users/${b.parent.id}`}
                    className="font-semibold text-foreground underline underline-offset-2"
                  >
                    {b.parent.full_name || "Unnamed Parent"}
                  </Link>
                ) : (
                  "—"
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-foreground-muted">Centre</dt>
              <dd className="mt-0.5">
                {b.center ? (
                  <Link
                    href={`/admin/daycare-centres/${b.center.id}`}
                    className="font-semibold text-foreground underline underline-offset-2"
                  >
                    {b.center.name} ({b.center.city})
                  </Link>
                ) : (
                  "—"
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-foreground-muted">Created</dt>
              <dd className="mt-0.5 font-mono text-xs text-foreground-muted">
                {formatDate(b.created_at)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-foreground-muted">Last Status Change</dt>
              <dd className="mt-0.5 font-mono text-xs text-foreground-muted">
                {formatDate(b.status_changed_at)}
              </dd>
            </div>
          </dl>

          {b.parent_notes ? (
            <div className="rounded-2xl bg-surface/75 p-4 text-xs">
              <p className="font-semibold text-foreground">Parent Notes</p>
              <p className="mt-1 text-foreground-muted">{b.parent_notes}</p>
            </div>
          ) : null}

          {b.provider_notes ? (
            <div className="rounded-2xl bg-surface/75 p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-foreground">Provider Notes</p>
                <span className="rounded-full bg-background px-2 py-0.5 font-mono text-[10px] text-foreground-muted">
                  Visible to family &amp; provider
                </span>
              </div>
              <p className="mt-1 text-foreground-muted">{b.provider_notes}</p>
            </div>
          ) : null}

          <div className="rounded-2xl border border-foreground/10 bg-surface/55 p-4 text-xs space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold text-foreground">
                Internal Admin Moderation Notes
              </p>
              <span className="rounded-full border border-foreground/12 bg-background px-2 py-0.5 font-mono text-[10px] font-semibold text-foreground-muted">
                Admin-only · Private
              </span>
            </div>
            {moderationNotes.length === 0 ? (
              <p className="text-foreground-muted">
                No internal moderation notes recorded for this booking.
              </p>
            ) : (
              <ul className="space-y-2">
                {moderationNotes.map((item) => (
                  <li
                    key={item.id}
                    className="rounded-xl border border-foreground/8 bg-background p-3 space-y-1"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {item.action_status ? (
                        <BookingStatusBadge status={item.action_status} />
                      ) : (
                        <span className="font-mono text-[10px] text-foreground-muted">
                          Moderation note
                        </span>
                      )}
                      <span className="font-mono text-[10px] text-foreground-muted">
                        {formatDate(item.created_at)}
                      </span>
                    </div>
                    <p className="text-foreground leading-relaxed">{item.note}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <p className="border-t border-foreground/8 pt-3 font-mono text-[10px] text-foreground-muted break-all">
            Ref: #{b.id.slice(0, 8)}
            {b.slot_id ? ` · Slot: ${b.slot_id}` : ""}
            {b.subscription_id ? ` · Subscription: ${b.subscription_id}` : ""}
          </p>
        </section>

        <aside className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6 lg:col-span-5 space-y-5">
          <div className="space-y-2.5 border-b border-foreground/8 pb-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-foreground">Demo Payments</h2>
              <span className="rounded-full bg-sun-soft/90 px-2 py-0.5 font-mono text-[10px] font-bold text-[#6F5512]">
                DEMO
              </span>
            </div>
            {demoPayments.length === 0 ? (
              <p className="text-xs text-foreground-muted">
                No demo transactions recorded for this booking.
              </p>
            ) : (
              <ul className="space-y-2">
                {demoPayments.map((dp) => (
                  <li
                    key={dp.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-foreground/8 bg-surface/60 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <DemoPaymentStatusBadge status={dp.payment_status} />
                      <p className="mt-1 truncate font-mono text-[10px] text-foreground-muted">
                        {dp.transaction_reference} · {formatCurrency(dp.amount_cents, dp.currency)}
                      </p>
                    </div>
                    <Link
                      href={`/admin/payments/${dp.id}`}
                      className="shrink-0 rounded-full border border-foreground/15 bg-background px-3 py-1 text-[11px] font-semibold text-foreground hover:bg-surface"
                    >
                      Inspect
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <h2 className="text-base font-bold text-foreground">Moderation Actions</h2>
          <AdminBookingActions
            bookingId={b.id}
            status={b.status}
            postCompletionContactAuthorized={b.post_completion_contact_authorized}
          />
        </aside>
      </div>
    </div>
  );
}

export default function AdminBookingDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<LoadingState cards={2} />}>
      <AdminBookingDetailContent params={params} />
    </Suspense>
  );
}
