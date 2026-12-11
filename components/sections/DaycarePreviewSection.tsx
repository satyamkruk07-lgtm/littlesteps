"use client";

import { useMemo, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import type { CareBookingMode, ChildAgeBand, PastelTone } from "@/types";
import {
  AGE_BAND_LABELS,
  CARE_MODE_LABELS,
  DAYCARE_PLACEHOLDER_PREVIEWS,
} from "@/lib/data/homepage";
import { TONE_STYLES } from "@/lib/ui/tones";
import { useReducedMotion } from "@/hooks/use-reduced-motion";

if (typeof window !== "undefined") {
  gsap.registerPlugin(ScrollTrigger, useGSAP);
}

const MODE_OPTIONS: Array<CareBookingMode | "all"> = [
  "all",
  "hourly",
  "daily",
  "overnight",
  "monthly",
];

const AGE_OPTIONS: Array<ChildAgeBand | "all"> = [
  "all",
  "infant",
  "toddler",
  "preschool",
  "school_age",
];

function MiniCampusVignette({ tone }: { tone: PastelTone }) {
  const roofFill =
    tone === "peach"
      ? "#EB9B82"
      : tone === "lavender"
        ? "#9E8AD6"
        : tone === "mint"
          ? "#79BA9E"
          : "#7BB1DF";
  const accentFill =
    tone === "peach"
      ? "#FBEBB8"
      : tone === "lavender"
        ? "#E3D9FB"
        : tone === "mint"
          ? "#D5EFE4"
          : "#D8EAFA";

  return (
    <div className="relative h-24 w-full overflow-hidden rounded-2xl border border-foreground/8 bg-gradient-to-r from-[#FFF7EE] via-[#FDFBF7] to-[#EFF7F2] px-5 pt-3">
      <svg
        viewBox="0 0 360 80"
        className="h-full w-full"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        {/* Horizon Hill */}
        <path d="M0 78C70 58 140 62 210 74C275 84 320 62 360 72V80H0V78Z" fill={accentFill} />
        {/* Stylized Mini Roofline */}
        <rect x="34" y="34" width="66" height="42" rx="8" fill="#FFFDF9" stroke="#1D2332" strokeOpacity="0.08" />
        <path d="M26 36L67 10L108 36H26Z" fill={roofFill} />
        <rect x="60" y="48" width="14" height="28" rx="7" fill="#BBD9F3" />
        {/* Stylized Mini Tree */}
        <rect x="132" y="48" width="4" height="22" rx="2" fill="#C89874" />
        <circle cx="134" cy="40" r="13" fill="#9ACFB3" />
        {/* Soft Sun / Moon */}
        <circle cx="316" cy="24" r="12" fill={accentFill} />
        {/* Stepping Stone Dots */}
        <ellipse cx="164" cy="70" rx="10" ry="3.5" fill="#EDE0D0" />
        <ellipse cx="192" cy="73" rx="9" ry="3" fill="#EDE0D0" />
      </svg>
    </div>
  );
}

export function DaycarePreviewSection() {
  const sectionRef = useRef<HTMLElement>(null);
  const [selectedMode, setSelectedMode] = useState<CareBookingMode | "all">("all");
  const [selectedAge, setSelectedAge] = useState<ChildAgeBand | "all">("all");
  const prefersReducedMotion = useReducedMotion();

  const filteredCenters = useMemo(() => {
    return DAYCARE_PLACEHOLDER_PREVIEWS.filter((center) => {
      const modeMatches =
        selectedMode === "all" || center.supportedModes.includes(selectedMode);
      const ageMatches = selectedAge === "all" || center.ageBands.includes(selectedAge);
      return modeMatches && ageMatches;
    });
  }, [selectedMode, selectedAge]);

  useGSAP(
    () => {
      if (prefersReducedMotion) {
        return;
      }

      gsap.from(".preview-center-card", {
        y: 22,
        opacity: 0,
        duration: 0.55,
        stagger: 0.09,
        ease: "power2.out",
        clearProps: "transform,opacity",
        scrollTrigger: {
          trigger: sectionRef.current,
          start: "top 76%",
          once: true,
        },
      });
    },
    { scope: sectionRef, dependencies: [prefersReducedMotion], revertOnUpdate: true },
  );

  return (
    <section
      id="daycare-preview"
      ref={sectionRef}
      className="border-b border-foreground/8 bg-surface/45 py-20 sm:py-24 lg:py-28"
    >
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-foreground/10 bg-background px-3.5 py-1 font-mono text-xs font-medium text-foreground-muted">
              Daycare Discovery Preview
            </span>
            <h2 className="mt-4 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
              Filter upcoming centres by care hours and age group
            </h2>
            <p className="mt-3 text-base leading-relaxed text-foreground-muted">
              Try the interactive discovery filters below to preview how families narrow options
              across early hourly drop-ins, overnight schedules, and monthly enrollments.
            </p>
          </div>

          <div className="max-w-md rounded-2xl border border-foreground/10 bg-sun-soft/75 px-4 py-3 text-xs text-foreground">
            <p className="font-mono font-semibold uppercase">Illustrative Preview Data</p>
            <p className="mt-0.5 text-foreground-muted">
              Placeholder concepts only—live verified centres, schedules, and capacity appear once
              provider onboarding opens.
            </p>
          </div>
        </div>

        {/* Filter Controls */}
        <div className="mt-9 flex flex-col gap-4 rounded-3xl border border-foreground/10 bg-background p-5 shadow-2xs sm:p-6">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 font-mono text-xs font-semibold text-foreground-muted uppercase">
              Care Mode:
            </span>
            {MODE_OPTIONS.map((mode) => {
              const active = selectedMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedMode(mode)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground ${
                    active
                      ? "bg-foreground text-background shadow-xs"
                      : "border border-foreground/10 bg-surface/65 text-foreground-muted hover:text-foreground"
                  }`}
                >
                  {CARE_MODE_LABELS[mode]}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-foreground/8 pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-1 font-mono text-xs font-semibold text-foreground-muted uppercase">
                Age Band:
              </span>
              {AGE_OPTIONS.map((age) => {
                const active = selectedAge === age;
                return (
                  <button
                    key={age}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedAge(age)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground ${
                      active
                        ? "bg-mint-accent text-white shadow-xs"
                        : "border border-foreground/10 bg-surface/65 text-foreground-muted hover:text-foreground"
                    }`}
                  >
                    {AGE_BAND_LABELS[age]}
                  </button>
                );
              })}
            </div>

            <p aria-live="polite" className="font-mono text-xs text-foreground-muted">
              Showing {filteredCenters.length} of {DAYCARE_PLACEHOLDER_PREVIEWS.length} sample
              concepts
            </p>
          </div>
        </div>

        {/* Sample Cards */}
        {filteredCenters.length > 0 ? (
          <div className="mt-8 grid gap-6 md:grid-cols-2">
            {filteredCenters.map((center) => {
              const tone = TONE_STYLES[center.accentTone];
              return (
                <article
                  key={center.id}
                  className="preview-center-card flex flex-col justify-between rounded-3xl border border-foreground/10 bg-background p-5 shadow-[0_14px_40px_-28px_rgba(29,35,50,0.2)] transition hover:-translate-y-0.5 sm:p-6"
                >
                  <div>
                    <MiniCampusVignette tone={center.accentTone} />

                    <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-mono text-[11px] font-semibold ${tone.badge}`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} aria-hidden="true" />
                        {center.previewTag}
                      </span>
                      <span className="font-mono text-[11px] text-foreground-muted">
                        {center.neighborhoodLabel}
                      </span>
                    </div>

                    <h3 className="mt-4 text-xl font-bold tracking-tight text-foreground">
                      {center.name}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-foreground-muted">
                      {center.summary}
                    </p>

                    <div className="mt-5 flex flex-wrap gap-2">
                      {center.supportedModes.map((mode) => (
                        <span
                          key={mode}
                          className="rounded-full border border-foreground/10 bg-surface px-2.5 py-1 text-xs font-medium text-foreground"
                        >
                          {CARE_MODE_LABELS[mode]}
                        </span>
                      ))}
                      {center.ageBands.map((band) => (
                        <span
                          key={band}
                          className="rounded-full border border-foreground/10 bg-background px-2.5 py-1 font-mono text-[11px] text-foreground-muted"
                        >
                          {AGE_BAND_LABELS[band]}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="mt-6 flex flex-col gap-2 border-t border-foreground/8 pt-4 text-xs text-foreground-muted sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="font-medium text-foreground">{center.sampleAvailabilityLabel}</p>
                      <p className="font-mono text-[11px]">{center.samplePricingLabel}</p>
                    </div>
                    <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-foreground/10 bg-surface px-3 py-1.5 font-mono text-[11px] font-medium text-foreground">
                      {center.safetyPreviewBadge}
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="mt-8 rounded-3xl border border-dashed border-foreground/15 bg-background p-10 text-center">
            <p className="text-base font-semibold text-foreground">
              No sample preview concepts match both filters together.
            </p>
            <p className="mt-1 text-sm text-foreground-muted">
              Reset the mode or age-band filters to explore all placeholder layouts.
            </p>
            <button
              type="button"
              onClick={() => {
                setSelectedMode("all");
                setSelectedAge("all");
              }}
              className="mt-4 rounded-full bg-foreground px-5 py-2 text-xs font-semibold text-background transition hover:bg-foreground/90"
            >
              Reset preview filters
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
