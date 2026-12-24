import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import {
  ArrowLeftIcon,
  CalendarIcon,
  ClockIcon,
  MapPinIcon,
  ShieldCheckIcon,
  StarIcon,
} from "@/components/parent/ParentIcons";
import { AgeGroupBadge } from "@/components/parent/StatusBadge";
import { DaycareBookingPanel } from "@/features/parent/components/DaycareBookingPanel";
import { requireRole } from "@/lib/auth/require-role";
import {
  BILLING_UNIT_LABELS,
  formatAgeMonthsRange,
  formatCurrency,
  formatDate,
  formatShortDate,
  formatTimeRange,
  getInitials,
} from "@/lib/parent/format";
import { getDaycareDetailData } from "@/lib/parent/queries";

export const metadata: Metadata = {
  title: "Daycare Center Details · Parent Studio · Little Steps",
  description:
    "View verified daycare center pricing plans, live availability slots, caregivers, and published reviews.",
};

async function DaycareDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [ctx, routeParams] = await Promise.all([
    requireRole(["parent"], { nextPath: "/parent/daycare" }),
    params,
  ]);
  const res = await getDaycareDetailData(routeParams.id, ctx.userId);

  if (res.error) {
    return (
      <ErrorState
        message={res.error}
        retryHref="/parent/daycare"
        retryLabel="Back to Directory"
      />
    );
  }

  if (!res.data) {
    notFound();
  }

  const {
    center,
    pricingPlans,
    availabilitySlots,
    caregivers,
    reviews,
    avgRating,
    reviewCount,
    children,
    activeSubscriptions,
  } = res.data;

  const isSlotOpen = (s: (typeof availabilitySlots)[number]) =>
    typeof s.has_availability === "boolean"
      ? s.has_availability
      : (s.booked_count ?? 0) < (s.capacity ?? 0);

  const openSlots = availabilitySlots.filter(isSlotOpen);
  const fullSlots = availabilitySlots.filter((s) => !isSlotOpen(s));
  const now = new Date();
  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  const defaultTomorrowDateKey = `${tomorrow.getUTCFullYear()}-${pad(tomorrow.getUTCMonth() + 1)}-${pad(tomorrow.getUTCDate())}`;

  return (
    <div className="space-y-8">
      <Link
        href="/parent/daycare"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground-muted transition hover:text-foreground"
      >
        <ArrowLeftIcon className="h-3.5 w-3.5" />
        Back to Daycare Directory
      </Link>

      {/* Hero Banner */}
      <section className="overflow-hidden rounded-[2rem] border border-foreground/8 bg-[#FFFDF9] shadow-[0_18px_46px_-30px_rgba(29,35,50,0.24)]">
        <div className="relative h-56 w-full sm:h-72">
          <Image
            src="/images/experience/campus-fallback.webp"
            alt={`${center.name} architectural campus preview`}
            fill
            priority
            sizes="(max-width: 1280px) 100vw, 1280px"
            className="object-cover"
          />
          <div
            className="absolute inset-0 bg-gradient-to-t from-[#1D2332]/72 via-[#1D2332]/25 to-transparent"
            aria-hidden="true"
          />
          <div className="absolute right-5 bottom-5 left-5 flex flex-wrap items-end justify-between gap-4 text-white sm:right-8 sm:bottom-7 sm:left-8">
            <div className="min-w-0">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-[#FFFDF9]/92 px-3 py-1 font-mono text-[11px] font-semibold text-[#1E543E]">
                  <ShieldCheckIcon className="h-3.5 w-3.5" />
                  Admin-Verified Center
                </span>
                {center.is_24_7 ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#1D2332]/82 px-3 py-1 font-mono text-[11px] font-semibold text-white">
                    <ClockIcon className="h-3.5 w-3.5" />
                    24×7 Extended Care
                  </span>
                ) : null}
              </div>
              <h1 className="text-2xl font-bold tracking-tight sm:text-4xl">
                {center.name}
              </h1>
              <p className="mt-1.5 inline-flex items-center gap-1.5 text-sm text-white/90">
                <MapPinIcon className="h-4 w-4 shrink-0" />
                {center.city}, {center.state} · Address shared upon booking
              </p>
            </div>

            {avgRating !== null ? (
              <div className="rounded-2xl bg-[#FFFDF9]/95 px-4 py-2.5 text-foreground backdrop-blur-xs">
                <div className="flex items-center gap-1.5 text-lg font-bold">
                  <StarIcon filled className="h-4.5 w-4.5 text-[#D89B1E]" />
                  {avgRating.toFixed(1)}
                </div>
                <p className="text-[11px] text-foreground-muted">
                  {reviewCount} published review{reviewCount === 1 ? "" : "s"}
                </p>
              </div>
            ) : (
              <div className="rounded-2xl bg-[#FFFDF9]/92 px-4 py-2 text-xs font-medium text-foreground-muted">
                No published reviews yet
              </div>
            )}
          </div>
        </div>
      </section>

      <div className="grid gap-8 lg:grid-cols-12">
        {/* Left Details Column */}
        <div className="space-y-8 lg:col-span-8">
          <section className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6 sm:p-7">
            <h2 className="text-lg font-bold text-foreground">About This Center</h2>
            <p className="mt-2.5 text-sm leading-relaxed text-foreground-muted">
              {center.description?.trim() ||
                "This provider has completed Little Steps admin verification. Contact information and detailed slot rules are shared during the booking lifecycle."}
            </p>

            <dl className="mt-5 grid gap-3 sm:grid-cols-3">
              <div className="rounded-2xl bg-surface/80 p-4">
                <dt className="font-mono text-[10px] font-semibold tracking-wider text-foreground-muted uppercase">
                  Age Range
                </dt>
                <dd className="mt-1 text-sm font-bold text-foreground">
                  {formatAgeMonthsRange(center.min_age_months, center.max_age_months)}
                </dd>
              </div>
              <div className="rounded-2xl bg-surface/80 p-4">
                <dt className="font-mono text-[10px] font-semibold tracking-wider text-foreground-muted uppercase">
                  Room Capacity
                </dt>
                <dd className="mt-1 text-sm font-bold text-foreground">
                  Admin-Verified Ratio
                </dd>
              </div>
              <div className="rounded-2xl bg-surface/80 p-4">
                <dt className="font-mono text-[10px] font-semibold tracking-wider text-foreground-muted uppercase">
                  Care Schedule
                </dt>
                <dd className="mt-1 text-sm font-bold text-foreground">
                  {center.is_24_7 ? "24×7 Windows" : "Published Slots"}
                </dd>
              </div>
            </dl>

            {(res.data.verifiedCertifications?.length ?? 0) > 0 ? (
              <div className="mt-5 rounded-2xl border border-[#9CD5BE]/70 bg-mint-soft/35 p-4">
                <p className="font-mono text-[10px] font-semibold tracking-wider text-[#1E543E] uppercase">
                  Verified Safety Certifications ({res.data.verifiedCertifications!.length})
                </p>
                <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                  {res.data.verifiedCertifications!.map((cert) => (
                    <div
                      key={cert.id}
                      className="rounded-xl border border-[#9CD5BE]/50 bg-[#FFFDF9] px-3.5 py-2.5 text-xs"
                    >
                      <p className="font-semibold capitalize text-foreground">
                        {cert.certification_category.replaceAll("_", " ")}
                      </p>
                      <p className="mt-0.5 text-[11px] text-foreground-muted">
                        {cert.issuing_authority
                          ? `Issued by ${cert.issuing_authority}`
                          : "Verified by Little Steps Admin"}
                        {cert.expires_at ? ` · Valid through ${formatDate(cert.expires_at)}` : ""}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </section>

          {/* Pricing Plans */}
          <section className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6 sm:p-7">
            <h2 className="text-lg font-bold text-foreground">Pricing Plans</h2>
            {pricingPlans.length === 0 ? (
              <p className="mt-2 text-sm text-foreground-muted">
                No active pricing plans are currently listed for this center.
              </p>
            ) : (
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {pricingPlans.map((plan) => (
                  <div
                    key={plan.id}
                    className="flex flex-col justify-between rounded-2xl border border-foreground/10 bg-surface/55 p-4"
                  >
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-bold text-foreground">{plan.name}</h3>
                        <span className="rounded-full bg-background px-2 py-0.5 font-mono text-[10px] font-semibold text-foreground-muted uppercase">
                          {plan.billing_unit}
                        </span>
                      </div>
                      {plan.age_group ? (
                        <div className="mt-2">
                          <AgeGroupBadge ageGroup={plan.age_group} />
                        </div>
                      ) : (
                        <p className="mt-2 text-[11px] text-foreground-muted">
                          All eligible age groups
                        </p>
                      )}
                      {plan.included_hours_per_month ? (
                        <p className="mt-1.5 text-xs text-foreground-muted">
                          Includes {plan.included_hours_per_month} hours / month
                        </p>
                      ) : null}
                    </div>
                    <p className="mt-4 text-xl font-bold text-foreground">
                      {formatCurrency(plan.price_cents, plan.currency)}{" "}
                      <span className="text-xs font-normal text-foreground-muted">
                        {BILLING_UNIT_LABELS[plan.billing_unit]}
                      </span>
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Availability Slots */}
          <section className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6 sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-foreground">Upcoming Schedule</h2>
                <p className="mt-0.5 text-xs text-foreground-muted">
                  Real-time capacity from published slots. Select your preferred slot in the booking panel.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="rounded-full border border-[#9CD5BE] bg-mint-soft/75 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#1E543E]">
                  {openSlots.length} open
                </span>
                {fullSlots.length > 0 ? (
                  <span className="rounded-full border border-[#E8B2A7] bg-[#FFF0EC] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#8A2C1D]">
                    {fullSlots.length} full
                  </span>
                ) : null}
              </div>
            </div>
            {availabilitySlots.length === 0 ? (
              <p className="mt-3 text-sm text-foreground-muted">
                No upcoming slots are published right now. Please check back as the
                provider updates its schedule.
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {availabilitySlots.slice(0, 16).map((slot) => {
                    const isFull = !isSlotOpen(slot);
                    return (
                      <div
                        key={slot.id}
                        className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs ${
                          isFull
                            ? "border-foreground/8 bg-surface/65 opacity-75"
                            : "border-foreground/10 bg-background"
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="flex items-center gap-1.5 font-semibold text-foreground">
                            <CalendarIcon className="h-3.5 w-3.5 text-peach-accent" />
                            {formatShortDate(slot.starts_at)}
                          </p>
                          <p className="mt-0.5 text-foreground-muted">
                            {formatTimeRange(slot.starts_at, slot.ends_at)} ·{" "}
                            <span className="capitalize">{slot.slot_type}</span>
                          </p>
                        </div>
                        <span
                          className={`shrink-0 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold ${
                            isFull
                              ? "border-[#E8B2A7] bg-[#FFF0EC] text-[#8A2C1D]"
                              : "border-[#9CD5BE] bg-mint-soft/80 text-[#1E543E]"
                          }`}
                        >
                          {isFull ? "Fully Booked" : "Available"}
                        </span>
                      </div>
                    );
                  })}
                </div>
                {availabilitySlots.length > 16 ? (
                  <p className="text-xs text-foreground-muted">
                    Showing first 16 of {availabilitySlots.length} upcoming windows. All eligible slots are selectable in the booking panel.
                  </p>
                ) : null}
                {openSlots.length > 0 ? (
                  <a
                    href="#booking-panel"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground underline underline-offset-4 hover:opacity-80 lg:hidden"
                  >
                    Select a slot to request care →
                  </a>
                ) : null}
              </div>
            )}
          </section>

          {/* Caregivers at Center */}
          <section className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6 sm:p-7">
            <h2 className="text-lg font-bold text-foreground">Care Team</h2>
            {caregivers.length === 0 ? (
              <p className="mt-2 text-sm text-foreground-muted">
                Caregiver profiles have not been published for this center yet.
              </p>
            ) : (
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {caregivers.map((cg) => (
                  <Link
                    key={cg.id}
                    href={`/parent/caregivers/${cg.id}`}
                    className="flex items-start gap-3 rounded-2xl border border-foreground/10 bg-surface/55 p-4 transition hover:border-foreground/20 hover:bg-surface"
                  >
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-lavender-soft text-xs font-bold text-[#4E3B87]">
                      {getInitials(cg.display_name, "CG")}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-foreground">
                        {cg.display_name}
                      </p>
                      <p className="text-xs text-foreground-muted">{cg.title}</p>
                      <p className="mt-1 text-[11px] text-foreground-muted">
                        {cg.years_experience} yrs exp
                        {cg.is_background_checked ? " · Background checked" : ""}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>

          {/* Published Reviews */}
          <section className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6 sm:p-7">
            <h2 className="text-lg font-bold text-foreground">Published Reviews</h2>
            {reviews.length === 0 ? (
              <p className="mt-2 text-sm text-foreground-muted">
                No completed-booking reviews have been published for this center yet.
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                {reviews.map((rev) => (
                  <article
                    key={rev.id}
                    className="rounded-2xl border border-foreground/8 bg-surface/45 p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div
                        className="flex items-center gap-0.5 text-[#D89B1E]"
                        aria-label={`${rev.rating} out of 5 stars`}
                      >
                        {Array.from({ length: 5 }).map((_, i) => (
                          <StarIcon key={i} filled={i < rev.rating} className="h-3.5 w-3.5" />
                        ))}
                      </div>
                      <span className="font-mono text-[11px] text-foreground-muted">
                        {formatDate(rev.created_at)}
                      </span>
                    </div>
                    {rev.comment ? (
                      <p className="mt-2 text-sm leading-relaxed text-foreground">
                        {rev.comment}
                      </p>
                    ) : null}
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right Sticky Booking Panel */}
        <div className="lg:col-span-4">
          <div className="lg:sticky lg:top-24 space-y-4">
            <DaycareBookingPanel
              centerId={center.id}
              centerName={center.name}
              pricingPlans={pricingPlans}
              availabilitySlots={availabilitySlots}
              childrenList={children}
              activeSubscriptions={activeSubscriptions}
              defaultDateKey={defaultTomorrowDateKey}
            />

            <div className="rounded-[1.5rem] border border-foreground/8 bg-surface/75 p-4 text-xs text-foreground-muted">
              <p className="font-semibold text-foreground">Privacy Protection</p>
              <p className="mt-1 leading-relaxed">
                Private verification documents remain admin-only. Your phone number is shared
                only once a booking is accepted.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function ParentDaycareDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<LoadingState cards={3} />}>
      <DaycareDetailContent params={params} />
    </Suspense>
  );
}
