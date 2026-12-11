"use client";

import Image from "next/image";
import type { MouseEventHandler } from "react";

export interface HeroVisualFallbackProps {
  mode: "loading" | "fallback" | "reduced-motion" | "context-lost";
  onActivate3D?: MouseEventHandler<HTMLButtonElement>;
  canActivate3D?: boolean;
  showStatusPill?: boolean;
}

export function HeroVisualFallback({
  mode,
  onActivate3D,
  canActivate3D = false,
  showStatusPill = true,
}: HeroVisualFallbackProps) {
  const statusCopy =
    mode === "loading"
      ? "Loading Little Steps 3D campus stage…"
      : mode === "reduced-motion"
        ? "Reduced motion active · Static architectural overview"
        : mode === "context-lost"
          ? "Graphics context paused · Architectural fallback active"
          : "Architectural preview · Lightweight compatibility view";

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#ECE7DF]">
      {/* Real Blender architectural render of the Little Steps campus & courtyard playground */}
      <Image
        src="/images/experience/campus-fallback.webp"
        alt="Little Steps contemporary timber and glass daycare campus with outdoor playground"
        fill
        priority
        sizes="100vw"
        quality={86}
        className="object-cover object-[58%_52%] sm:object-center"
      />

      {/* Restrained warm atmospheric haze matching the WebGL morning lighting palette */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#FAF5EE]/35 via-transparent to-[#F4ECE1]/30"
      />

      {showStatusPill && (
        <div className="pointer-events-auto absolute bottom-6 right-6 z-20 flex flex-wrap items-center gap-3 rounded-2xl border border-foreground/10 bg-surface/92 px-4 py-2.5 shadow-sm backdrop-blur-md">
          <span className="h-2 w-2 rounded-full bg-mint-accent" aria-hidden="true" />
          <span className="font-mono text-xs text-foreground-muted">
            {statusCopy}
          </span>

          {mode === "fallback" && canActivate3D && onActivate3D && (
            <button
              type="button"
              onClick={onActivate3D}
              className="rounded-full bg-foreground px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-foreground/90"
            >
              Load 3D Campus
            </button>
          )}
        </div>
      )}
    </div>
  );
}
