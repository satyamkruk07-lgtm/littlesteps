import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { io } from "next/cache";
import { DemoNoticeBanner } from "@/components/payments/DemoNoticeBanner";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import { ArrowLeftIcon } from "@/components/parent/ParentIcons";
import { ParentPageHeader } from "@/components/parent/ParentPageHeader";
import { DemoPaymentStatusBadge } from "@/components/parent/StatusBadge";
import { getAdminPaymentDetail } from "@/features/admin/queries";
import { requireRole } from "@/lib/auth/require-role";
import { formatCurrency, formatDate } from "@/lib/parent/format";

export const metadata: Metadata = {
  title: "Demo Transaction Details · Admin Console · Little Steps",
  description: "Inspect simulated demo payment transaction metadata and linked booking/subscription.",
};

async function AdminPaymentDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await io();
  const [, { id }] = await Promise.all([
    requireRole(["admin"], { nextPath: "/admin/payments" }),
    params,
  ]);

  const res = await getAdminPaymentDetail(id);
  if (res.error) {
    return (
      <ErrorState
        message={res.error}
        retryHref="/admin/payments"
        retryLabel="Back to Demo Payments"
      />
    );
  }
  if (!res.data) notFound();

  const p = res.data;
  const isBooking = Boolean(p.booking_id);

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/admin/payments"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground-muted hover:text-foreground"
        >
          <ArrowLeftIcon className="h-3.5 w-3.5" />
          Back to Demo Payments
        </Link>
      </div>

      <ParentPageHeader
        eyebrow={`Demo Transaction · ${isBooking ? "Booking" : "Subscription"}`}
        title={p.transaction_reference}
        description={`Payment ID: ${p.id}`}
        actions={<DemoPaymentStatusBadge status={p.payment_status} />}
      />

      <DemoNoticeBanner variant="admin" />

      <section className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6 sm:p-7 space-y-5">
        <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <dt className="text-xs text-foreground-muted">Simulated Amount (DEMO)</dt>
            <dd className="mt-0.5 text-xl font-bold text-foreground tabular-nums">
              {formatCurrency(p.amount_cents, p.currency)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-foreground-muted">Provider &amp; Mode</dt>
            <dd className="mt-0.5 font-mono text-xs font-semibold text-[#6F5512]">
              {p.payment_provider.toUpperCase()} / {p.payment_mode.toUpperCase()} ·{" "}
              {p.payment_method}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-foreground-muted">Timestamp</dt>
            <dd className="mt-0.5 font-mono text-xs text-foreground">
              {formatDate(p.paid_at ?? p.created_at)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-foreground-muted">Parent Account</dt>
            <dd className="mt-0.5">
              {p.user ? (
                <Link
                  href={`/admin/users/${p.user.id}`}
                  className="font-semibold text-foreground underline underline-offset-2"
                >
                  {p.user.full_name || "Unnamed Parent"}
                </Link>
              ) : (
                "—"
              )}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-foreground-muted">Daycare Centre</dt>
            <dd className="mt-0.5">
              {p.center ? (
                <Link
                  href={`/admin/daycare-centres/${p.center.id}`}
                  className="font-semibold text-foreground underline underline-offset-2"
                >
                  {p.center.name} ({p.center.city})
                </Link>
              ) : (
                "—"
              )}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-foreground-muted">
              {isBooking ? "Linked Booking" : "Linked Subscription"}
            </dt>
            <dd className="mt-0.5">
              {isBooking && p.booking_id ? (
                <Link
                  href={`/admin/bookings/${p.booking_id}`}
                  className="font-mono text-xs font-semibold text-foreground underline underline-offset-2"
                >
                  #{p.booking_id.slice(0, 8)} ({p.booking?.status ?? "booking"})
                </Link>
              ) : p.subscription_id ? (
                <Link
                  href="/admin/subscriptions"
                  className="font-mono text-xs font-semibold text-foreground underline underline-offset-2"
                >
                  #{p.subscription_id.slice(0, 8)} ({p.subscription?.status ?? "subscription"})
                </Link>
              ) : (
                "—"
              )}
            </dd>
          </div>
        </dl>

        {p.failure_reason ? (
          <div className="rounded-2xl border border-[#E8B2A7] bg-[#FFF0EC] p-4 text-xs text-[#8A2C1D]">
            <strong>Failure / Cancellation Note:</strong> {p.failure_reason}
          </div>
        ) : null}
      </section>
    </div>
  );
}

export default function AdminPaymentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<LoadingState cards={2} />}>
      <AdminPaymentDetailContent params={params} />
    </Suspense>
  );
}
