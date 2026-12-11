"use client";

import { useExperienceUiState, setExperienceUiState, type InteriorZoneId } from "@/lib/experience/experience-store";
import { INTERIOR_ZONES } from "@/components/experience/story-chapters";

export function ExploreInteriorSection() {
  const { activeInteriorZone } = useExperienceUiState();

  const currentZone =
    INTERIOR_ZONES.find((zone) => zone.id === activeInteriorZone) ??
    INTERIOR_ZONES[0];

  const handleSelectZone = (zoneId: InteriorZoneId) => {
    setExperienceUiState({ activeInteriorZone: zoneId });
  };

  return (
    <section
      id="explore-interior"
      aria-labelledby="explore-interior-heading"
      className="pointer-events-none relative flex min-h-[100svh] items-end pt-[42svh] pb-14 sm:pb-16 md:items-center md:pt-28 md:pb-20"
    >
      <div className="mx-auto grid w-full max-w-[1440px] gap-8 px-4 sm:px-6 lg:grid-cols-12 lg:items-end lg:px-10">
        {/* Left/Bottom-Left Translucent Control Card leaving 60%+ interior room unobstructed */}
        <div className="pointer-events-auto rounded-[2rem] border border-foreground/12 bg-[#FFFDF9]/82 p-6 shadow-[0_24px_65px_-34px_rgba(29,35,50,0.24)] backdrop-blur-xl sm:p-8 lg:col-span-6 xl:col-span-5">
          <span className="inline-flex items-center gap-2 rounded-full border border-foreground/10 bg-surface/85 px-3.5 py-1 font-mono text-[11px] font-semibold tracking-wide text-foreground-muted uppercase">
            <span className="h-1.5 w-1.5 rounded-full bg-peach-accent" aria-hidden="true" />
            03 · Inside the Campus
          </span>

          <h2
            id="explore-interior-heading"
            className="mt-4 text-3xl font-bold tracking-tight text-foreground sm:text-4xl"
          >
            Warm classrooms, quiet nooks &amp;{" "}
            <span className="font-serif font-medium italic text-[#C95B34]">
              room to breathe.
            </span>
          </h2>

          <p className="mt-3 text-sm leading-relaxed text-foreground-muted sm:text-base">
            Step through the glazed portal into sunlit timber rooms organized across six calming
            early-childhood zones. Choose a room below to steer the interior camera directly inside.
          </p>

          {/* 6-Room Interactive Camera Switcher */}
          <div
            role="tablist"
            aria-label="Explore architectural interior rooms"
            className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-3"
          >
            {INTERIOR_ZONES.map((zone) => {
              const selected = zone.id === currentZone.id;
              return (
                <button
                  key={zone.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => handleSelectZone(zone.id)}
                  className={`flex flex-col items-start rounded-2xl border px-3 py-2.5 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground ${
                    selected
                      ? "border-foreground/15 bg-foreground text-background shadow-sm"
                      : "border-foreground/10 bg-background/75 text-foreground hover:bg-background"
                  }`}
                >
                  <span
                    className={`font-mono text-[10px] font-semibold ${
                      selected ? "text-[#F8C697]" : "text-foreground-muted"
                    }`}
                  >
                    {zone.code}
                  </span>
                  <span className="mt-0.5 text-xs font-semibold leading-snug sm:text-[13px]">
                    {zone.label}
                  </span>
                </button>
              );
            })}
          </div>

          <div
            role="tabpanel"
            aria-label={currentZone.label}
            className="mt-4 rounded-2xl border border-foreground/10 bg-surface/75 px-4 py-3"
          >
            <p className="font-mono text-[10px] font-semibold tracking-wider text-foreground-muted uppercase">
              Active Focus · {currentZone.label}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-foreground sm:text-sm">
              {currentZone.summary}
            </p>
          </div>
        </div>

        {/* Right Architectural Interior Open Viewing Window */}
        <div className="hidden lg:col-span-6 lg:flex lg:items-end lg:justify-end xl:col-span-7">
          <div className="rounded-full border border-foreground/10 bg-[#FFFDF9]/72 px-4 py-2 font-mono text-[11px] font-medium text-foreground-muted shadow-2xs backdrop-blur-md">
            Glazed Atrium · {currentZone.code} {currentZone.label}
          </div>
        </div>
      </div>
    </section>
  );
}
