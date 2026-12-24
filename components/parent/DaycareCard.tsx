import Image from "next/image";
import Link from "next/link";
import {
  BILLING_UNIT_LABELS,
  formatAgeMonthsRange,
  formatCurrency,
} from "@/lib/parent/format";
import {
  ArrowRightIcon,
  ClockIcon,
  MapPinIcon,
  ShieldCheckIcon,
  StarIcon,
} from "@/components/parent/ParentIcons";
import type { DaycareCardModel } from "@/types/parent";

export interface DaycareCardProps {
  center: DaycareCardModel;
}

export function DaycareCard({ center }: DaycareCardProps) {
  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] shadow-[0_14px_34px_-26px_rgba(29,35,50,0.24)] transition duration-200 hover:-translate-y-0.5 hover:border-foreground/15 hover:shadow-[0_22px_46px_-26px_rgba(29,35,50,0.3)]">
      <div className="relative h-44 w-full overflow-hidden bg-surface">
        <Image
          src="/images/experience/campus-fallback.webp"
          alt={`${center.name} daycare campus illustration`}
          fill
          sizes="(max-width: 768px) 100vw, (max-width: 1280px) 50vw, 33vw"
          className="object-cover transition duration-500 group-hover:scale-[1.03]"
        />
        <div
          className="absolute inset-0 bg-gradient-to-t from-[#1D2332]/55 via-[#1D2332]/10 to-transparent"
          aria-hidden="true"
        />
        <div className="absolute top-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-[#FFFDF9]/92 px-2.5 py-1 font-mono text-[10px] font-semibold text-[#1E543E] backdrop-blur-xs">
            <ShieldCheckIcon className="h-3.5 w-3.5" />
            Verified Center
          </span>
          {center.is_24_7 ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#1D2332]/82 px-2.5 py-1 font-mono text-[10px] font-semibold text-[#FFFDF9] backdrop-blur-xs">
              <ClockIcon className="h-3 w-3" />
              24×7 Care
            </span>
          ) : null}
        </div>
        <div className="absolute bottom-3 left-3 right-3 flex items-end justify-between gap-2 text-white">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-1 truncate text-xs font-medium text-white/95">
              <MapPinIcon className="h-3.5 w-3.5 shrink-0" />
              {center.city}, {center.state}
            </p>
          </div>
          {center.avg_rating !== null ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#FFFDF9]/95 px-2.5 py-0.5 text-xs font-bold text-foreground">
              <StarIcon filled className="h-3.5 w-3.5 text-[#D89B1E]" />
              {center.avg_rating.toFixed(1)}
              <span className="font-normal text-foreground-muted">
                ({center.review_count})
              </span>
            </span>
          ) : (
            <span className="rounded-full bg-[#FFFDF9]/90 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-foreground-muted">
              No reviews yet
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-1 flex-col p-5">
        <h3 className="text-lg font-bold tracking-tight text-foreground">
          {center.name}
        </h3>
        <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-foreground-muted">
          {center.description?.trim() ||
            "Admin-verified childcare facility on Little Steps."}
        </p>

        <div className="mt-4 flex flex-wrap gap-1.5">
          {typeof center.approximate_km === "number" ? (
            <span className="rounded-full border border-[#AFCDE9] bg-sky-soft/75 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#224A70]">
              ~{center.approximate_km.toFixed(1)} km away
            </span>
          ) : null}
          {center.offers_day_care !== false ? (
            <span className="rounded-full border border-foreground/10 bg-surface px-2.5 py-0.5 text-[11px] font-medium text-foreground-muted">
              Day Care
            </span>
          ) : null}
          {center.offers_night_care ? (
            <span className="rounded-full border border-[#C6BBE8] bg-lavender-soft/65 px-2.5 py-0.5 text-[11px] font-medium text-[#463675]">
              Night Care
            </span>
          ) : null}
          {center.offers_emergency_care ? (
            <span className="rounded-full border border-[#E8B2A7] bg-peach-soft/75 px-2.5 py-0.5 text-[11px] font-semibold text-[#8A2C1D]">
              Emergency Care
            </span>
          ) : null}
          {(center.categories ?? []).slice(0, 2).map((cat) => (
            <span
              key={cat.slug}
              className="rounded-full border border-[#D4C7EC] bg-lavender-soft/45 px-2.5 py-0.5 text-[11px] font-medium text-[#463675]"
            >
              {cat.name}
            </span>
          ))}
          {(center.verified_certifications_count ?? 0) > 0 ? (
            <span className="rounded-full border border-[#9CD5BE] bg-mint-soft/75 px-2.5 py-0.5 text-[11px] font-semibold text-[#1E543E]">
              {center.verified_certifications_count} Safety Cert{center.verified_certifications_count === 1 ? "" : "s"}
            </span>
          ) : null}
          <span className="rounded-full border border-foreground/10 bg-surface px-2.5 py-0.5 text-[11px] font-medium text-foreground-muted">
            Ages {formatAgeMonthsRange(center.min_age_months, center.max_age_months)}
          </span>
          <span className="rounded-full border border-foreground/10 bg-surface px-2.5 py-0.5 text-[11px] font-medium text-foreground-muted">
            Verified Facility
          </span>
          <span
            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
              center.upcoming_open_slots > 0
                ? "border-[#9CD5BE] bg-mint-soft/75 text-[#1E543E]"
                : "border-foreground/10 bg-surface-muted text-foreground-muted"
            }`}
          >
            {center.upcoming_open_slots > 0
              ? `${center.upcoming_open_slots} open slot${center.upcoming_open_slots === 1 ? "" : "s"}`
              : "Check schedule"}
          </span>
        </div>

        <div className="mt-auto pt-5">
          <div className="flex items-center justify-between gap-3 border-t border-foreground/8 pt-4">
          <div>
            {center.min_price_cents !== null && center.min_price_unit ? (
              <>
                <p className="text-[11px] font-medium text-foreground-muted">Starting from</p>
                <p className="text-base font-bold text-foreground">
                  {formatCurrency(center.min_price_cents, center.min_price_currency)}{" "}
                  <span className="text-xs font-normal text-foreground-muted">
                    {BILLING_UNIT_LABELS[center.min_price_unit]}
                  </span>
                </p>
              </>
            ) : (
              <p className="text-xs font-medium text-foreground-muted">
                Pricing on details page
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            {center.upcoming_open_slots > 0 ? (
              <Link
                href={`/parent/daycare/${center.id}#booking-panel`}
                className="inline-flex items-center gap-1 rounded-full bg-mint-accent px-3.5 py-2 text-xs font-semibold text-white transition hover:opacity-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
              >
                Book Now
              </Link>
            ) : null}
            <Link
              href={`/parent/daycare/${center.id}`}
              className="inline-flex items-center gap-1.5 rounded-full bg-foreground px-4 py-2 text-xs font-semibold text-background transition hover:bg-foreground/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
            >
              View Details
              <ArrowRightIcon className="h-3.5 w-3.5" />
            </Link>
          </div>
          </div>
        </div>
      </div>
    </article>
  );
}
