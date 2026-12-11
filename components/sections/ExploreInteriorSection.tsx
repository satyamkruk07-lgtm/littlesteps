"use client";

import {
  setExperienceUiState,
  useExperienceUiState,
  type InteriorZoneId,
} from "@/lib/experience/experience-store";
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
      className="pointer-events-none relative flex min-h-[100svh] items-end pt-[36svh] pb-28 sm:pb-24 md:items-end md:pt-28 md:pb-16"
    >
      <div className="mx-auto grid w-full max-w-[1440px] gap-6 px-4 sm:px-6 md:pr-20 lg:grid-cols-12 lg:items-end lg:px-10 lg:pr-24">
        {/* Compact Left/Bottom-Left Translucent Control Card leaving 65%+ interior room clear */}
        <div className="pointer-events-auto rounded-[2rem] border border-foreground/12 bg-[#FFFDF9]/82 p-5 shadow-[0_24px_65px_-34px_rgba(29,35,50,0.24)] backdrop-blur-xl sm:p-6 lg:col-span-5 xl:col-span-4">
          <span className="inline-flex items-center gap-2 rounded-full border border-foreground/10 bg-surface/85 px-3 py-1 font-mono text-[10px] font-semibold tracking-wide text-foreground-muted uppercase">
            <span className="h-1.5 w-1.5 rounded-full bg-peach-accent" aria-hidden="true" />
            03 · Inside the Campus
          </span>

          <h2
            id="explore-interior-heading"
            className="mt-3 text-2xl font-bold tracking-tight text-foreground sm:text-3xl"
          >
            Warm classrooms, quiet nooks &amp;{" "}
            <span className="font-serif font-medium italic text-[#C95B34]">
              room to breathe.
            </span>
          </h2>

          <p className="mt-2.5 text-xs leading-relaxed text-foreground-muted sm:text-sm">
            Tour six calm sunlit interior zones. Select a room to glide the camera inside.
          </p>

          {/* 6-Room Interactive Camera Switcher with explicit foreground color on children */}
          <div
            role="tablist"
            aria-label="Explore architectural interior rooms"
            className="mt-4 grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-2"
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
                  className={`flex flex-col items-start rounded-xl border px-2.5 py-2 text-left transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground ${
                    selected
                      ? "border-[#1D2332] bg-[#1D2332] shadow-sm"
                      : "border-foreground/12 bg-[#FFFDF9]/82 hover:bg-[#FFFDF9]"
                  }`}
                >
                  <span
                    className={`font-mono text-[10px] font-semibold ${
                      selected ? "text-[#F8C697]" : "text-[#50586C]"
                    }`}
                  >
                    {zone.code}
                  </span>
                  <span
                    className={`mt-0.5 text-xs font-semibold leading-snug ${
                      selected ? "text-[#FFFDF9]" : "text-[#1D2332]"
                    }`}
                  >
                    {zone.label}
                  </span>
                </button>
              );
            })}
          </div>

          <div
            role="tabpanel"
            aria-label={currentZone.label}
            className="mt-3.5 rounded-xl border border-foreground/10 bg-surface/80 px-3.5 py-2.5"
          >
            <p className="font-mono text-[10px] font-semibold tracking-wider text-foreground-muted uppercase">
              Active Focus · {currentZone.label}
            </p>
            <p className="mt-0.5 text-xs leading-relaxed text-foreground">
              {currentZone.summary}
            </p>
          </div>
        </div>

        {/* Right Architectural Interior Open Viewing Window */}
        <div className="hidden lg:col-span-7 lg:flex lg:items-end lg:justify-end xl:col-span-8">
          <div className="rounded-full border border-foreground/10 bg-[#FFFDF9]/74 px-4 py-1.5 font-mono text-[11px] font-medium text-foreground-muted shadow-2xs backdrop-blur-md">
            Glazed Atrium · {currentZone.code} {currentZone.label}
          </div>
        </div>
      </div>
    </section>
  );
}
