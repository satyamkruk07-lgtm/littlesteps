import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { BookingCard } from "@/components/parent/BookingCard";
import { ChildProfileCard } from "@/components/parent/ChildProfileCard";
import { DashboardStatCard } from "@/components/parent/DashboardStatCard";
import { DaycareCard } from "@/components/parent/DaycareCard";
import { EmptyState } from "@/components/parent/EmptyState";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import {
  ArrowRightIcon,
  CalendarIcon,
  ChildIcon,
  ClockIcon,
  CompassIcon,
  PlusIcon,
  RepeatIcon,
  UsersIcon,
} from "@/components/parent/ParentIcons";
import { requireRole } from "@/lib/auth/require-role";
import { getInitials } from "@/lib/parent/format";
import { getParentOverviewData } from "@/lib/parent/queries";

export const metadata: Metadata = {
  title: "Parent Dashboard · Little Steps",
  description:
    "Manage your children, bookings, subscriptions, and verified daycare discovery in one calm workspace.",
};

async function OverviewContent() {
  const ctx = await requireRole(["parent"], { nextPath: "/parent" });
  const result = await getParentOverviewData(ctx.userId);
  const { stats, childrenPreview, upcomingBookings, recommendedCenters } =
    result.data;

  const fullName = ctx.profile?.full_name?.trim() || "";
  const firstName = fullName.split(/\s+/)[0] || "Parent";
  const todayFormatted = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(new Date());

  return (
    <div className="space-y-8">
      {/* Welcome Banner */}
      <section className="relative overflow-hidden rounded-[2rem] border border-foreground/8 bg-[#FFFDF9] p-6 shadow-[0_18px_46px_-30px_rgba(29,35,50,0.22)] sm:p-8">
        <div className="grid gap-6 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-7">
            <div className="flex items-center gap-3">
              {ctx.profile?.avatar_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={ctx.profile.avatar_url}
                  alt=""
                  className="h-11 w-11 rounded-2xl object-cover border border-foreground/10"
                />
              ) : (
                <div
                  className="flex h-11 w-11 items-center justify-center rounded-2xl bg-peach-soft text-sm font-bold text-[#8A3B24]"
                  aria-hidden="true"
                >
                  {getInitials(fullName || ctx.email || "PA")}
                </div>
              )}
              <div>
                <p className="font-mono text-[11px] font-semibold tracking-wider text-foreground-muted uppercase">
                  {todayFormatted}
                </p>
                <p className="text-xs font-medium text-mint-accent">
                  Verified Family Workspace
                </p>
              </div>
            </div>

            <h1 className="mt-4 text-3xl font-bold tracking-tight text-foreground sm:text-[2.25rem] sm:leading-[1.12]">
              Welcome back,{" "}
              <span className="font-serif italic font-medium text-peach-accent">
                {firstName}!
              </span>
            </h1>
            <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-foreground-muted sm:text-[15px]">
              Everything you need to manage your childcare journey, all in one calm place.
            </p>

            <div className="mt-6 flex flex-wrap gap-2.5">
              <Link
                href="/parent/daycare"
                className="inline-flex items-center gap-2 rounded-full bg-foreground px-5 py-2.5 text-sm font-semibold text-background transition hover:bg-foreground/90"
              >
                <CompassIcon className="h-4 w-4" />
                Find Daycare
              </Link>
              <Link
                href="/parent/children?add=1"
                className="inline-flex items-center gap-2 rounded-full border border-foreground/15 bg-background px-5 py-2.5 text-sm font-semibold text-foreground transition hover:bg-surface"
              >
                <PlusIcon className="h-4 w-4" />
                Add Child
              </Link>
              <Link
                href="/parent/caregivers"
                className="inline-flex items-center gap-2 rounded-full border border-foreground/15 bg-surface px-4 py-2.5 text-sm font-semibold text-foreground transition hover:bg-peach-soft/60"
              >
                <UsersIcon className="h-4 w-4" />
                Explore Caregivers
              </Link>
            </div>
          </div>

          <div className="relative hidden h-48 overflow-hidden rounded-[1.5rem] border border-foreground/8 bg-surface lg:col-span-5 lg:block">
            <Image
              src="/images/experience/campus-fallback.webp"
              alt="Little Steps contemporary timber-and-glass daycare campus"
              fill
              sizes="(min-width: 1024px) 420px, 100vw"
              className="object-cover"
              priority
            />
            <div
              className="absolute inset-0 bg-gradient-to-t from-[#1D2332]/50 via-transparent to-transparent"
              aria-hidden="true"
            />
            <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2 text-xs text-white">
              <span className="font-medium">Admin-verified centers only</span>
              <Link
                href="/parent/bookings"
                className="inline-flex items-center gap-1 rounded-full bg-[#FFFDF9]/92 px-3 py-1 font-semibold text-foreground backdrop-blur-xs transition hover:bg-white"
              >
                Bookings
                <ArrowRightIcon className="h-3 w-3" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {result.error ? <ErrorState message={result.error} /> : null}

      {/* Real Database Overview Metrics */}
      <section aria-label="Dashboard summary">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <DashboardStatCard
            label="Total Children"
            value={stats.childrenCount}
            hint={stats.childrenCount === 1 ? "Registered profile" : "Registered profiles"}
            tone="peach"
            href="/parent/children"
            icon={<ChildIcon className="h-4.5 w-4.5" />}
          />
          <DashboardStatCard
            label="Upcoming Bookings"
            value={stats.upcomingBookingsCount}
            hint="Requested or accepted"
            tone="sky"
            href="/parent/bookings/upcoming"
            icon={<CalendarIcon className="h-4.5 w-4.5" />}
          />
          <DashboardStatCard
            label="Active Subscriptions"
            value={stats.activeSubscriptionsCount}
            hint="Approved monthly care"
            tone="mint"
            href="/parent/subscriptions"
            icon={<RepeatIcon className="h-4.5 w-4.5" />}
          />
          <DashboardStatCard
            label="Pending Requests"
            value={stats.pendingRequestsCount}
            hint="Awaiting center review"
            tone="lavender"
            href="/parent/bookings?tab=requested"
            icon={<ClockIcon className="h-4.5 w-4.5" />}
          />
        </div>
      </section>

      {/* Children & Upcoming Bookings */}
      <div className="grid gap-6 xl:grid-cols-12">
        <section className="space-y-4 xl:col-span-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold tracking-tight text-foreground">
                My Children
              </h2>
              <p className="text-xs text-foreground-muted">
                Privacy-first profiles linked to your family.
              </p>
            </div>
            <Link
              href="/parent/children"
              className="inline-flex items-center gap-1 text-xs font-semibold text-foreground hover:text-peach-accent transition-colors"
            >
              Manage
              <ArrowRightIcon className="h-3.5 w-3.5" />
            </Link>
          </div>

          {childrenPreview.length === 0 ? (
            <EmptyState
              icon={<ChildIcon className="h-5 w-5" />}
              title="No children added yet"
              description="Add your child's profile to make daycare discovery and booking easier."
              actionLabel="Add Child"
              actionHref="/parent/children?add=1"
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
              {childrenPreview.map((child) => (
                <ChildProfileCard
                  key={child.id}
                  child={child}
                  actions={
                    <Link
                      href="/parent/children"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-foreground hover:text-peach-accent"
                    >
                      View & Edit Profile
                      <ArrowRightIcon className="h-3.5 w-3.5" />
                    </Link>
                  }
                />
              ))}
            </div>
          )}
        </section>

        <section className="space-y-4 xl:col-span-7">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold tracking-tight text-foreground">
                Upcoming Bookings
              </h2>
              <p className="text-xs text-foreground-muted">
                Your next scheduled and pending care sessions.
              </p>
            </div>
            <Link
              href="/parent/bookings"
              className="inline-flex items-center gap-1 text-xs font-semibold text-foreground hover:text-peach-accent transition-colors"
            >
              View All
              <ArrowRightIcon className="h-3.5 w-3.5" />
            </Link>
          </div>

          {upcomingBookings.length === 0 ? (
            <EmptyState
              icon={<CalendarIcon className="h-5 w-5" />}
              title="No upcoming bookings"
              description="Browse verified daycare centers and request an hourly, daily, or monthly slot that fits your schedule."
              actionLabel="Discover Daycare"
              actionHref="/parent/daycare"
            />
          ) : (
            <div className="space-y-3">
              {upcomingBookings.map((booking) => (
                <BookingCard key={booking.id} booking={booking} />
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Recommended Daycare Centers (Published & Admin-Verified Only) */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold tracking-tight text-foreground">
              Verified Daycare Centers
            </h2>
            <p className="text-xs text-foreground-muted">
              Only published, admin-verified centers appear here.
            </p>
          </div>
          <Link
            href="/parent/daycare"
            className="inline-flex items-center gap-1 text-xs font-semibold text-foreground hover:text-peach-accent transition-colors"
          >
            Explore All
            <ArrowRightIcon className="h-3.5 w-3.5" />
          </Link>
        </div>

        {recommendedCenters.length === 0 ? (
          <EmptyState
            icon={<CompassIcon className="h-5 w-5" />}
            title="No verified daycare centers published yet"
            description="Once providers complete admin verification and publish their centers, they will automatically appear here for discovery."
            actionLabel="Check Caregivers"
            actionHref="/parent/caregivers"
          />
        ) : (
          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {recommendedCenters.map((center) => (
              <DaycareCard key={center.id} center={center} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export default function ParentPage() {
  return (
    <Suspense fallback={<LoadingState cards={4} />}>
      <OverviewContent />
    </Suspense>
  );
}
