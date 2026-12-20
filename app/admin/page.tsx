import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { io } from "next/cache";
import { BarChartIcon, ClipboardCheckIcon } from "@/components/admin/AdminIcons";
import { DashboardStatCard } from "@/components/parent/DashboardStatCard";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import {
  ArrowRightIcon,
  CalendarIcon,
  RepeatIcon,
  ShieldCheckIcon,
  StarIcon,
  UsersIcon,
} from "@/components/parent/ParentIcons";
import { ParentPageHeader } from "@/components/parent/ParentPageHeader";
import { BookingStatusBadge } from "@/components/parent/StatusBadge";
import { BuildingIcon, FileTextIcon } from "@/components/provider/ProviderIcons";
import { VerificationBadge } from "@/components/provider/VerificationBadge";
import { getAdminOverviewData } from "@/features/admin/queries";
import { requireRole } from "@/lib/auth/require-role";
import { formatCurrency, formatDate, formatShortDate } from "@/lib/parent/format";

export const metadata: Metadata = {
  title: "Admin Overview · Little Steps",
  description: "Platform-wide statistics, pending verification queues, and live marketplace activity.",
};

const QUICK_ACTIONS = [
  {
    href: "/admin/verification",
    title: "Verification Queue",
    desc: "Review pending provider applications",
    icon: ClipboardCheckIcon,
    tone: "bg-peach-soft text-[#9E452C]",
  },
  {
    href: "/admin/documents",
    title: "Document Vault",
    desc: "Inspect private uploads via signed URLs",
    icon: FileTextIcon,
    tone: "bg-sky-soft text-[#255583]",
  },
  {
    href: "/admin/daycare-centres",
    title: "Daycare Centres",
    desc: "Moderate published and draft listings",
    icon: BuildingIcon,
    tone: "bg-mint-soft text-[#25634A]",
  },
  {
    href: "/admin/reviews",
    title: "Review Moderation",
    desc: "Publish, hide, or remove parent reviews",
    icon: StarIcon,
    tone: "bg-lavender-soft text-[#543F93]",
  },
  {
    href: "/admin/users",
    title: "Parents & Users",
    desc: "View family accounts and booking volume",
    icon: UsersIcon,
    tone: "bg-sun-soft text-[#6F5512]",
  },
  {
    href: "/admin/reports",
    title: "Reports & Analytics",
    desc: "Explore 6-month trends and breakdowns",
    icon: BarChartIcon,
    tone: "bg-surface-muted text-foreground",
  },
] as const;

async function AdminOverviewContent() {
  await io();
  const ctx = await requireRole(["admin"], { nextPath: "/admin" });
  const res = await getAdminOverviewData();
  const displayName = ctx.profile?.full_name?.trim() || ctx.email || "Administrator";
  const { stats, recentProviders, recentCenters, recentBookings, recentReviews } = res.data;
  const attentionTotal =
    stats.pendingProviderVerification + stats.pendingDocuments + stats.unpublishedReviews;

  return (
    <div className="space-y-8">
      <ParentPageHeader
        eyebrow="Control Centre"
        title={`Welcome, ${displayName}`}
        accentWord="Overview"
        description="Live PostgreSQL platform counts across families, verified providers, daycare centres, documents, bookings, subscriptions, and moderation queues."
        actions={
          <>
            <Link
              href="/admin/verification"
              className="inline-flex items-center gap-2 rounded-full bg-foreground px-4 py-2 text-xs font-semibold text-background hover:bg-foreground/90"
            >
              Review Queue
              {attentionTotal > 0 ? (
                <span className="rounded-full bg-peach-accent px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                  {attentionTotal}
                </span>
              ) : null}
            </Link>
            <Link
              href="/admin/reports"
              className="inline-flex items-center gap-1.5 rounded-full border border-foreground/15 bg-[#FFFDF9] px-4 py-2 text-xs font-semibold text-foreground hover:bg-surface"
            >
              Reports
              <ArrowRightIcon className="h-3.5 w-3.5" />
            </Link>
          </>
        }
      />

      {res.error ? <ErrorState message={res.error} /> : null}

      {/* 12 Real Database Metrics */}
      <section aria-label="Platform statistics" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        <DashboardStatCard
          label="Registered Parents"
          value={stats.totalParents}
          hint="profiles.role = parent"
          icon={<UsersIcon className="h-4.5 w-4.5" />}
          tone="peach"
          href="/admin/users"
        />
        <DashboardStatCard
          label="Total Providers"
          value={stats.totalProviders}
          hint={`${stats.approvedProviders} verified`}
          icon={<ShieldCheckIcon className="h-4.5 w-4.5" />}
          tone="sky"
          href="/admin/providers"
        />
        <DashboardStatCard
          label="Pending Verification"
          value={stats.pendingProviderVerification}
          hint="pending or under_review"
          icon={<ClipboardCheckIcon className="h-4.5 w-4.5" />}
          tone="peach"
          href="/admin/verification"
        />
        <DashboardStatCard
          label="Approved Providers"
          value={stats.approvedProviders}
          hint="Cleared to publish centres"
          icon={<ShieldCheckIcon className="h-4.5 w-4.5" />}
          tone="mint"
          href="/admin/providers?status=approved"
        />
        <DashboardStatCard
          label="Total Centres"
          value={stats.totalCenters}
          hint={`${stats.publishedCenters} live in discovery`}
          icon={<BuildingIcon className="h-4.5 w-4.5" />}
          tone="lavender"
          href="/admin/daycare-centres"
        />
        <DashboardStatCard
          label="Published Centres"
          value={stats.publishedCenters}
          hint="is_published = true"
          icon={<BuildingIcon className="h-4.5 w-4.5" />}
          tone="mint"
          href="/admin/daycare-centres?published=published"
        />
        <DashboardStatCard
          label="Draft / Unpublished"
          value={stats.pendingCenterApprovals}
          hint="Hidden until approved & published"
          icon={<BuildingIcon className="h-4.5 w-4.5" />}
          tone="peach"
          href="/admin/daycare-centres?published=draft"
        />
        <DashboardStatCard
          label="Total Bookings"
          value={stats.totalBookings}
          hint="All statuses recorded"
          icon={<CalendarIcon className="h-4.5 w-4.5" />}
          tone="sky"
          href="/admin/bookings"
        />
        <DashboardStatCard
          label="Upcoming Bookings"
          value={stats.upcomingBookings}
          hint="requested or accepted, ends ≥ now"
          icon={<CalendarIcon className="h-4.5 w-4.5" />}
          tone="mint"
          href="/admin/bookings?status=accepted"
        />
        <DashboardStatCard
          label="Active Subscriptions"
          value={stats.activeSubscriptions}
          hint="status = active"
          icon={<RepeatIcon className="h-4.5 w-4.5" />}
          tone="lavender"
          href="/admin/subscriptions?status=active"
        />
        <DashboardStatCard
          label="Pending Documents"
          value={stats.pendingDocuments}
          hint="Awaiting vault review"
          icon={<FileTextIcon className="h-4.5 w-4.5" />}
          tone="peach"
          href="/admin/documents?status=pending"
        />
        <DashboardStatCard
          label="Moderated Reviews"
          value={stats.unpublishedReviews}
          hint="is_published = false"
          icon={<StarIcon className="h-4.5 w-4.5" />}
          tone="sky"
          href="/admin/reviews?filter=moderated"
        />
      </section>

      {/* Quick Actions */}
      <section aria-label="Quick actions" className="space-y-3">
        <h2 className="text-base font-bold text-foreground">Quick Actions</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {QUICK_ACTIONS.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className="group flex items-start gap-3.5 rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-4 shadow-[0_8px_24px_-22px_rgba(29,35,50,0.22)] transition hover:-translate-y-0.5 hover:border-foreground/15"
              >
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${item.tone}`}>
                  <Icon className="h-4.5 w-4.5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-foreground">{item.title}</span>
                    <ArrowRightIcon className="h-3.5 w-3.5 text-foreground-muted transition group-hover:translate-x-0.5 group-hover:text-foreground" />
                  </span>
                  <span className="mt-0.5 block text-xs text-foreground-muted">{item.desc}</span>
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Recent Real Database Records */}
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6 shadow-[0_12px_30px_-24px_rgba(29,35,50,0.2)]">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-foreground">Recent Providers</h2>
            <Link href="/admin/providers" className="text-xs font-semibold text-foreground underline underline-offset-2">
              View all
            </Link>
          </div>
          {recentProviders.length === 0 ? (
            <p className="mt-5 rounded-2xl bg-surface/60 px-4 py-6 text-center text-xs text-foreground-muted">
              No provider profiles registered yet.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-foreground/8">
              {recentProviders.map((pr) => (
                <li key={pr.id} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-1 last:pb-0">
                  <div className="min-w-0">
                    <Link
                      href={`/admin/providers/${pr.id}`}
                      className="block truncate text-sm font-semibold text-foreground hover:underline"
                    >
                      {pr.organization_name}
                    </Link>
                    <p className="font-mono text-[11px] text-foreground-muted">
                      Joined {formatDate(pr.created_at)}
                    </p>
                  </div>
                  <VerificationBadge status={pr.verification_status} />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6 shadow-[0_12px_30px_-24px_rgba(29,35,50,0.2)]">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-foreground">Recent Daycare Centres</h2>
            <Link href="/admin/daycare-centres" className="text-xs font-semibold text-foreground underline underline-offset-2">
              View all
            </Link>
          </div>
          {recentCenters.length === 0 ? (
            <p className="mt-5 rounded-2xl bg-surface/60 px-4 py-6 text-center text-xs text-foreground-muted">
              No daycare centres submitted yet.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-foreground/8">
              {recentCenters.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-1 last:pb-0">
                  <div className="min-w-0">
                    <Link
                      href={`/admin/daycare-centres/${c.id}`}
                      className="block truncate text-sm font-semibold text-foreground hover:underline"
                    >
                      {c.name}
                    </Link>
                    <p className="text-xs text-foreground-muted">
                      {c.city} · {formatDate(c.created_at)}
                    </p>
                  </div>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold ${
                      c.is_published
                        ? "border-[#9CD5BE] bg-mint-soft text-[#1E543E]"
                        : "border-foreground/12 bg-surface-muted text-foreground-muted"
                    }`}
                  >
                    {c.is_published ? "Published" : "Draft"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6 shadow-[0_12px_30px_-24px_rgba(29,35,50,0.2)]">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-foreground">Recent Bookings</h2>
            <Link href="/admin/bookings" className="text-xs font-semibold text-foreground underline underline-offset-2">
              View all
            </Link>
          </div>
          {recentBookings.length === 0 ? (
            <p className="mt-5 rounded-2xl bg-surface/60 px-4 py-6 text-center text-xs text-foreground-muted">
              No bookings recorded yet.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-foreground/8">
              {recentBookings.map((b) => (
                <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-1 last:pb-0">
                  <div className="min-w-0">
                    <Link
                      href={`/admin/bookings/${b.id}`}
                      className="block truncate text-sm font-semibold text-foreground hover:underline"
                    >
                      {b.child?.first_name ?? "Child"} · {b.center?.name ?? "Centre"}
                    </Link>
                    <p className="text-xs text-foreground-muted">
                      {b.parent?.full_name || "Parent"} · {formatShortDate(b.starts_at)} ·{" "}
                      <span className="tabular-nums">{formatCurrency(b.total_price_cents, b.currency)}</span>
                    </p>
                  </div>
                  <BookingStatusBadge status={b.status} />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6 shadow-[0_12px_30px_-24px_rgba(29,35,50,0.2)]">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-foreground">Recent Reviews</h2>
            <Link href="/admin/reviews" className="text-xs font-semibold text-foreground underline underline-offset-2">
              Moderate
            </Link>
          </div>
          {recentReviews.length === 0 ? (
            <p className="mt-5 rounded-2xl bg-surface/60 px-4 py-6 text-center text-xs text-foreground-muted">
              No parent reviews submitted yet.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-foreground/8">
              {recentReviews.map((rev) => (
                <li key={rev.id} className="space-y-1 py-3 first:pt-1 last:pb-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-foreground">
                      {rev.center?.name ?? "Centre"}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                        rev.is_published
                          ? "border-[#9CD5BE] bg-mint-soft text-[#1E543E]"
                          : "border-[#EAD389] bg-sun-soft text-[#6F5512]"
                      }`}
                    >
                      {rev.is_published ? "Published" : "Hidden"}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-foreground-muted">
                    <span className="inline-flex items-center gap-0.5 text-[#D89B1E]" aria-label={`${rev.rating} out of 5 stars`}>
                      {Array.from({ length: 5 }).map((_, i) => (
                        <StarIcon key={i} filled={i < rev.rating} className="h-3 w-3" />
                      ))}
                    </span>
                    <span>· {rev.parent?.full_name || "Parent"}</span>
                    <span>· {formatDate(rev.created_at)}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

export default function AdminOverviewPage() {
  return (
    <Suspense fallback={<LoadingState cards={4} />}>
      <AdminOverviewContent />
    </Suspense>
  );
}
