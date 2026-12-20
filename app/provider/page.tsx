import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { DashboardStatCard } from "@/components/parent/DashboardStatCard";
import { EmptyState } from "@/components/parent/EmptyState";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import { NotificationItem } from "@/components/parent/NotificationItem";
import {
  ArrowRightIcon,
  BellIcon,
  CalendarIcon,
  ClockIcon,
  PlusIcon,
  ShieldCheckIcon,
  UsersIcon,
} from "@/components/parent/ParentIcons";
import { BookingStatusBadge } from "@/components/parent/StatusBadge";
import { BuildingIcon, FileTextIcon } from "@/components/provider/ProviderIcons";
import { VerificationBadge } from "@/components/provider/VerificationBadge";
import { getProviderOverviewData } from "@/features/provider/queries";
import { requireRole } from "@/lib/auth/require-role";
import { ensureProviderOnboardingFromMetadata } from "@/lib/auth/roles";
import { formatShortDate, formatTimeRange } from "@/lib/parent/format";
import { VERIFICATION_STATUS_META } from "@/lib/provider/format";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Provider Console · Little Steps",
  description:
    "Manage daycare centres, verification documents, caregivers, availability, and bookings.",
};

async function ProviderOverviewContent() {
  const ctx = await requireRole(["provider"], { nextPath: "/provider" });
  let providerProfile = ctx.providerProfile;
  if (!providerProfile && ctx.profile?.role === "provider") {
    const supabase = await createClient();
    providerProfile = await ensureProviderOnboardingFromMetadata(supabase, ctx);
  }

  const res = await getProviderOverviewData(ctx.userId, providerProfile);
  const { stats, recentBookings, recentNotifications, documentsCount } = res.data;

  const orgName =
    providerProfile?.organization_name ||
    ctx.profile?.full_name?.trim() ||
    ctx.email ||
    "Care Provider";

  const statusMessage = !providerProfile
    ? {
        title: "Complete your provider profile",
        body: "Add your organization name and license details to begin the administrator verification workflow.",
        ctaLabel: "Complete Profile",
        ctaHref: "/provider/profile",
      }
    : providerProfile.verification_status === "approved"
      ? {
          title: "Verification approved",
          body: "Your organization is verified. You can publish daycare centres to Parent Discovery and manage incoming bookings.",
          ctaLabel: "Manage Centres",
          ctaHref: "/provider/daycare-centres",
        }
      : providerProfile.verification_status === "under_review"
        ? {
            title: "Verification under review",
            body: "An administrator is reviewing your submitted credentials. You can continue drafting centres, pricing, and availability.",
            ctaLabel: "View Documents",
            ctaHref: "/provider/verification",
          }
        : providerProfile.verification_status === "rejected" ||
            providerProfile.verification_status === "suspended"
          ? {
              title: "Additional information required",
              body:
                providerProfile.rejection_reason ||
                "Review administrator feedback, update your organization details, or resubmit verification documents.",
              ctaLabel: "Review Status",
              ctaHref: "/provider/verification",
            }
          : documentsCount === 0
            ? {
                title: "Upload the required documents",
                body: "Submit your childcare license, ID, and safety certificates privately to proceed with verification review.",
                ctaLabel: "Upload Documents",
                ctaHref: "/provider/verification",
              }
            : {
                title: "Verification pending administrator review",
                body: "Your profile and documents are recorded. Centres stay private drafts until verification is approved.",
                ctaLabel: "Check Verification",
                ctaHref: "/provider/verification",
              };

  return (
    <div className="space-y-8">
      {/* Header & Verification Status Card */}
      <section className="rounded-[2rem] border border-foreground/8 bg-[#FFFDF9] p-6 shadow-[0_18px_46px_-30px_rgba(29,35,50,0.22)] sm:p-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              {providerProfile ? (
                <VerificationBadge status={providerProfile.verification_status} />
              ) : (
                <span className="inline-flex items-center rounded-full border border-[#E9C98E] bg-sun-soft px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#6D4E10]">
                  Onboarding Incomplete
                </span>
              )}
              <span className="font-mono text-[11px] text-foreground-muted">
                {stats.publishedCenters} published · {stats.totalCenters} total
              </span>
            </div>

            <h1 className="mt-3 text-3xl font-bold tracking-tight text-foreground sm:text-[2.1rem]">
              Welcome,{" "}
              <span className="font-serif italic font-medium text-peach-accent">
                {orgName}
              </span>
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-foreground-muted">
              {providerProfile
                ? VERIFICATION_STATUS_META[providerProfile.verification_status].description
                : "Set up your organization profile, upload verification documents, and prepare your daycare operations."}
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5 shrink-0">
            <Link
              href="/provider/daycare-centres/new"
              className="inline-flex items-center gap-1.5 rounded-full bg-foreground px-5 py-2.5 text-sm font-semibold text-background transition hover:bg-foreground/90"
            >
              <PlusIcon className="h-4 w-4" />
              Add Centre
            </Link>
            <Link
              href="/provider/availability"
              className="inline-flex items-center gap-1.5 rounded-full border border-foreground/15 bg-background px-4 py-2.5 text-sm font-semibold text-foreground transition hover:bg-surface"
            >
              <ClockIcon className="h-4 w-4" />
              Availability
            </Link>
          </div>
        </div>

        {/* Onboarding / Verification Progress Callout */}
        <div className="mt-6 flex flex-col gap-4 rounded-2xl border border-foreground/10 bg-surface/80 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-peach-soft text-[#8A3B24]">
              <ShieldCheckIcon className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-foreground">{statusMessage.title}</h2>
              <p className="mt-0.5 text-xs leading-relaxed text-foreground-muted">
                {statusMessage.body}
              </p>
            </div>
          </div>
          <Link
            href={statusMessage.ctaHref}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-foreground/15 bg-background px-4 py-2 text-xs font-semibold text-foreground transition hover:bg-white"
          >
            {statusMessage.ctaLabel}
            <ArrowRightIcon className="h-3.5 w-3.5" />
          </Link>
        </div>
      </section>

      {res.error ? <ErrorState message={res.error} /> : null}

      {/* Real Operational Metrics */}
      <section aria-label="Provider metrics">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <DashboardStatCard
            label="Daycare Centres"
            value={stats.totalCenters}
            hint={`${stats.publishedCenters} published · ${stats.pendingApprovalCenters} awaiting approval`}
            tone="peach"
            href="/provider/daycare-centres"
            icon={<BuildingIcon className="h-4.5 w-4.5" />}
          />
          <DashboardStatCard
            label="Pending Requests"
            value={stats.pendingBookingRequests}
            hint={`${stats.upcomingBookings} upcoming active/requested`}
            tone="sky"
            href="/provider/bookings?tab=requested"
            icon={<CalendarIcon className="h-4.5 w-4.5" />}
          />
          <DashboardStatCard
            label="Active Caregivers"
            value={stats.activeCaregivers}
            hint="Staff across your centres"
            tone="mint"
            href="/provider/caregivers"
            icon={<UsersIcon className="h-4.5 w-4.5" />}
          />
          <DashboardStatCard
            label="Open Slot Spots"
            value={stats.totalSlotSpotsLeft}
            hint={`Across ${stats.openUpcomingSlots} upcoming slot${stats.openUpcomingSlots === 1 ? "" : "s"}`}
            tone="lavender"
            href="/provider/availability"
            icon={<ClockIcon className="h-4.5 w-4.5" />}
          />
        </div>
      </section>

      {/* Bookings & Notifications */}
      <div className="grid gap-6 xl:grid-cols-12">
        <section className="space-y-4 xl:col-span-7">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-foreground">Recent Booking Requests</h2>
              <p className="text-xs text-foreground-muted">
                Review incoming care requests across your centres.
              </p>
            </div>
            <Link
              href="/provider/bookings"
              className="inline-flex items-center gap-1 text-xs font-semibold text-foreground hover:text-peach-accent"
            >
              View All
              <ArrowRightIcon className="h-3.5 w-3.5" />
            </Link>
          </div>

          {recentBookings.length === 0 ? (
            <EmptyState
              icon={<CalendarIcon className="h-5 w-5" />}
              title="No bookings yet"
              description="Once verified centres are published with pricing plans and open availability slots, parent requests will appear here."
              actionLabel="Manage Availability"
              actionHref="/provider/availability"
            />
          ) : (
            <div className="space-y-3">
              {recentBookings.map((b) => (
                <article
                  key={b.id}
                  className="flex flex-col gap-3 rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <BookingStatusBadge status={b.status} />
                      <span className="rounded-full bg-surface px-2 py-0.5 font-mono text-[10px] font-semibold text-foreground-muted uppercase">
                        {b.booking_type}
                      </span>
                    </div>
                    <p className="mt-1.5 truncate text-sm font-bold text-foreground">
                      {b.child?.first_name ?? "Child"} · {b.center?.name ?? "Centre"}
                    </p>
                    <p className="text-xs text-foreground-muted">
                      {formatShortDate(b.starts_at)} · {formatTimeRange(b.starts_at, b.ends_at)}
                    </p>
                  </div>
                  <Link
                    href={`/provider/bookings/${b.id}`}
                    className="inline-flex shrink-0 items-center gap-1 rounded-full border border-foreground/15 px-3.5 py-1.5 text-xs font-semibold text-foreground hover:bg-surface"
                  >
                    Manage
                    <ArrowRightIcon className="h-3.5 w-3.5" />
                  </Link>
                </article>
              ))}
            </div>
          )}
        </section>

        <section className="space-y-4 xl:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-foreground">Recent Notifications</h2>
              <p className="text-xs text-foreground-muted">
                {stats.unreadNotifications} unread · {stats.pendingDocuments} pending doc{stats.pendingDocuments === 1 ? "" : "s"}
              </p>
            </div>
            <Link
              href="/provider/notifications"
              className="inline-flex items-center gap-1 text-xs font-semibold text-foreground hover:text-peach-accent"
            >
              Inbox
              <ArrowRightIcon className="h-3.5 w-3.5" />
            </Link>
          </div>

          {recentNotifications.length === 0 ? (
            <EmptyState
              icon={<BellIcon className="h-5 w-5" />}
              title="No notifications yet"
              description="Booking requests, document review decisions, and verification updates will arrive here."
              secondaryAction={
                <Link
                  href="/provider/verification"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground underline underline-offset-4"
                >
                  <FileTextIcon className="h-3.5 w-3.5" />
                  Verification Docs
                </Link>
              }
            />
          ) : (
            <div className="space-y-3">
              {recentNotifications.map((n) => (
                <NotificationItem key={n.id} notification={n} />
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export default function ProviderPage() {
  return (
    <Suspense fallback={<LoadingState cards={4} />}>
      <ProviderOverviewContent />
    </Suspense>
  );
}
