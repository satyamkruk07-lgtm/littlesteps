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
  SubscriptionStatusBadge,
} from "@/components/parent/StatusBadge";
import { AdminParentApprovalCard } from "@/features/admin/components/AdminParentApprovalCard";
import { getAdminUserDetail } from "@/features/admin/queries";
import { requireRole } from "@/lib/auth/require-role";
import {
  formatCurrency,
  formatDate,
  formatShortDate,
  PAYMENT_STATUS_LABELS,
} from "@/lib/parent/format";

export const metadata: Metadata = {
  title: "User Profile · Admin Console · Little Steps",
  description: "Detailed read-only parent profile, minimal child entries, bookings, and subscriptions.",
};

async function AdminUserDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await io();
  const [ctx, { id }] = await Promise.all([
    requireRole(["admin"], { nextPath: "/admin/users" }),
    params,
  ]);

  const res = await getAdminUserDetail(id, ctx.userId);
  if (res.error) return <ErrorState message={res.error} retryHref="/admin/users" retryLabel="Back to Users" />;
  if (!res.data) return notFound();

  const { profile, isAlsoAdmin, children, bookings, subscriptions, approvalLogs } = res.data;

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/admin/users"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground-muted hover:text-foreground"
        >
          <ArrowLeftIcon className="h-3.5 w-3.5" />
          Back to Parents &amp; Users
        </Link>
      </div>

      <ParentPageHeader
        eyebrow={`Account · ${profile.role}`}
        title={profile.full_name?.trim() || "Unnamed User"}
        accentWord={isAlsoAdmin ? "(You)" : undefined}
        description="Only minimal child fields (first name and developmental age group) are stored in PostgreSQL and displayed here."
      />

      {profile.role === "parent" ? (
        <AdminParentApprovalCard
          parentId={profile.id}
          currentStatus={profile.parent_approval_status ?? "approved"}
          rejectionReason={profile.parent_rejection_reason ?? null}
          logs={approvalLogs}
        />
      ) : null}

      <div className="grid gap-5 lg:grid-cols-12">
        <section className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6 lg:col-span-5">
          <h2 className="text-base font-bold text-foreground">Profile Record</h2>
          <dl className="mt-4 space-y-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-foreground-muted">Profile ID</dt>
              <dd className="font-mono text-xs text-foreground">{profile.id}</dd>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-foreground-muted">Stored Role</dt>
              <dd className="rounded-full bg-surface px-2.5 py-0.5 font-mono text-xs font-semibold text-foreground">
                {profile.role}
                {isAlsoAdmin ? " + active admin" : ""}
              </dd>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-foreground-muted">City</dt>
              <dd className="text-foreground">{profile.city || "Not provided"}</dd>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-foreground-muted">Phone</dt>
              <dd className="font-mono text-xs text-foreground">{profile.phone || "Not provided"}</dd>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-foreground-muted">Created</dt>
              <dd className="font-mono text-xs text-foreground-muted">{formatDate(profile.created_at)}</dd>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-foreground-muted">Updated</dt>
              <dd className="font-mono text-xs text-foreground-muted">{formatDate(profile.updated_at)}</dd>
            </div>
          </dl>
        </section>

        <section className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6 lg:col-span-7">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-foreground">Minimal Child Profiles</h2>
            <span className="rounded-full bg-surface px-2.5 py-0.5 font-mono text-[11px] font-semibold text-foreground">
              {children.length}
            </span>
          </div>
          {children.length === 0 ? (
            <p className="mt-4 rounded-2xl bg-surface/60 px-4 py-6 text-center text-xs text-foreground-muted">
              No child records registered on this account.
            </p>
          ) : (
            <ul className="mt-4 grid gap-3 sm:grid-cols-2">
              {children.map((ch) => (
                <li
                  key={ch.id}
                  className="flex flex-col gap-2 rounded-2xl border border-foreground/8 bg-background p-4"
                >
                  <p className="text-sm font-bold text-foreground">{ch.first_name}</p>
                  <AgeGroupBadge ageGroup={ch.age_group} />
                  <p className="font-mono text-[10px] text-foreground-muted">
                    Added {formatDate(ch.created_at)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6">
        <h2 className="text-base font-bold text-foreground">
          Bookings ({bookings.length})
        </h2>
        {bookings.length === 0 ? (
          <p className="mt-4 rounded-2xl bg-surface/60 px-4 py-6 text-center text-xs text-foreground-muted">
            No bookings associated with this user.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-foreground/8">
            {bookings.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <BookingStatusBadge status={b.status} />
                    <span className="font-mono text-[10px] uppercase text-foreground-muted">
                      {b.booking_type}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-semibold text-foreground">
                    {b.child?.first_name ?? "Child"} · {b.center?.name ?? "Centre"}
                  </p>
                  <p className="text-xs text-foreground-muted">
                    {formatShortDate(b.starts_at)} · {formatCurrency(b.total_price_cents, b.currency)}
                  </p>
                </div>
                <Link
                  href={`/admin/bookings/${b.id}`}
                  className="rounded-full border border-foreground/15 px-3.5 py-1.5 text-xs font-semibold text-foreground hover:bg-surface"
                >
                  Open Booking
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6">
        <h2 className="text-base font-bold text-foreground">
          Subscriptions ({subscriptions.length})
        </h2>
        {subscriptions.length === 0 ? (
          <p className="mt-4 rounded-2xl bg-surface/60 px-4 py-6 text-center text-xs text-foreground-muted">
            No monthly subscriptions on this account.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-foreground/8">
            {subscriptions.map((sub) => (
              <li key={sub.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <SubscriptionStatusBadge status={sub.status} />
                    <span className="rounded-full bg-surface px-2 py-0.5 font-mono text-[10px] text-foreground-muted">
                      {PAYMENT_STATUS_LABELS[sub.payment_status]}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-semibold text-foreground">
                    {sub.child?.first_name ?? "Child"} · {sub.center?.name ?? "Centre"}
                  </p>
                  <p className="text-xs text-foreground-muted">
                    {formatDate(sub.current_period_start)} – {formatDate(sub.current_period_end)} ·{" "}
                    {formatCurrency(sub.monthly_price_cents, sub.currency)}/mo
                  </p>
                </div>
                <Link
                  href="/admin/subscriptions"
                  className="rounded-full border border-foreground/15 px-3.5 py-1.5 text-xs font-semibold text-foreground hover:bg-surface"
                >
                  Manage
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export default function AdminUserDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<LoadingState cards={2} />}>
      <AdminUserDetailContent params={params} />
    </Suspense>
  );
}
