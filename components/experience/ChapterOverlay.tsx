"use client";

import { useRef } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { MaskedHeadline } from "@/components/experience/MaskedHeadline";
import type { StoryChapterSpec } from "@/components/experience/story-chapters";

if (typeof window !== "undefined") {
  gsap.registerPlugin(useGSAP);
}

export interface ChapterOverlayProps {
  chapter: StoryChapterSpec;
  isActive: boolean;
  prefersReducedMotion: boolean;
  onNavigateCta?: (target: string) => void;
  stackedMode?: boolean;
}

export function ChapterOverlay({
  chapter,
  isActive,
  prefersReducedMotion,
  onNavigateCta,
  stackedMode = false,
}: ChapterOverlayProps) {
  const overlayRef = useRef<HTMLDivElement>(null);
  const hasMountedRef = useRef(false);

  useGSAP(
    () => {
      const root = overlayRef.current;
      if (!root) return;

      const eyebrowEl = root.querySelector<HTMLElement>("[data-ch-eyebrow]");
      const descEl = root.querySelector<HTMLElement>("[data-ch-desc]");
      const ctaEl = root.querySelector<HTMLElement>("[data-ch-cta]");

      if (prefersReducedMotion || stackedMode) {
        gsap.set(root, { opacity: stackedMode || isActive ? 1 : 0, y: 0 });
        if (eyebrowEl) gsap.set(eyebrowEl, { opacity: 1, y: 0 });
        if (descEl) gsap.set(descEl, { opacity: 1, y: 0 });
        if (ctaEl) gsap.set(ctaEl, { opacity: 1, y: 0 });
        hasMountedRef.current = true;
        return;
      }

      if (!hasMountedRef.current) {
        hasMountedRef.current = true;
        if (isActive) {
          gsap.set(root, { opacity: 1, y: 0 });
          if (eyebrowEl) gsap.set(eyebrowEl, { opacity: 1, y: 0 });
          if (descEl) gsap.set(descEl, { opacity: 1, y: 0 });
          if (ctaEl) gsap.set(ctaEl, { opacity: 1, y: 0 });
        } else {
          gsap.set(root, { opacity: 0, y: 14 });
        }
        return;
      }

      if (isActive) {
        const tl = gsap.timeline({ defaults: { overwrite: "auto" } });
        tl.to(root, { opacity: 1, y: 0, duration: 0.42, ease: "power2.out" }, 0);
        if (eyebrowEl) {
          tl.fromTo(
            eyebrowEl,
            { y: 10, opacity: 0 },
            { y: 0, opacity: 1, duration: 0.48, ease: "power2.out" },
            0.03,
          );
        }
        if (descEl) {
          tl.fromTo(
            descEl,
            { y: 16, opacity: 0 },
            { y: 0, opacity: 1, duration: 0.6, ease: "power2.out" },
            0.24,
          );
        }
        if (ctaEl) {
          tl.fromTo(
            ctaEl,
            { y: 12, opacity: 0 },
            { y: 0, opacity: 1, duration: 0.48, ease: "power2.out" },
            0.38,
          );
        }
      } else {
        gsap.to(root, {
          opacity: 0,
          y: -12,
          duration: 0.32,
          ease: "power2.in",
          overwrite: "auto",
        });
      }
    },
    {
      scope: overlayRef,
      dependencies: [isActive, prefersReducedMotion, stackedMode],
    },
  );

  const isDusk = chapter.tone === "dusk";

  const alignWrapperClass =
    chapter.alignment === "right"
      ? "md:ml-auto md:items-end md:text-right md:mr-20 xl:mr-24"
      : chapter.alignment === "center"
        ? "mx-auto items-center text-center"
        : "mr-auto items-start text-left";

  const surfaceScrimClass = isDusk
    ? "bg-gradient-to-br from-[#131B2D]/78 via-[#182238]/60 to-[#182238]/28 backdrop-blur-[7px]"
    : "bg-gradient-to-br from-[#FFFDF9]/88 via-[#FAF4EC]/74 to-[#FFFDF9]/42 backdrop-blur-[7px]";

  const eyebrowClass = isDusk
    ? "border-[#FFFDF9]/20 bg-[#1B253A]/72 text-[#FCE1C6]"
    : "border-foreground/12 bg-background/85 text-foreground-muted";

  const descColorClass = isDusk ? "text-[#EFECE6]" : "text-foreground-muted";

  const ctaClass = isDusk
    ? "bg-[#FFFDF9] text-[#1D2332] hover:bg-[#FAF2E8] focus-visible:outline-[#FFFDF9]"
    : "bg-foreground text-background hover:bg-foreground/90 focus-visible:outline-foreground";

  const activeVisible = stackedMode || isActive;

  return (
    <div
      ref={overlayRef}
      aria-hidden={activeVisible ? undefined : true}
      className={`${
        stackedMode
          ? "relative w-full py-5"
          : "pointer-events-none absolute inset-x-0 bottom-24 top-14 flex items-end px-4 sm:px-6 md:inset-y-0 md:items-center lg:px-10"
      } ${
        !stackedMode
          ? activeVisible
            ? "z-20 opacity-100"
            : "z-10 opacity-0"
          : ""
      }`}
    >
      <div className="mx-auto w-full max-w-[1440px]">
        <div
          className={`flex flex-col rounded-[2rem] p-5 transition-colors duration-300 sm:p-7 ${
            chapter.alignment === "center" ? "max-w-2xl" : "max-w-xl"
          } ${alignWrapperClass} ${surfaceScrimClass} ${
            activeVisible ? "pointer-events-auto" : "pointer-events-none"
          }`}
        >
          <span
            data-ch-eyebrow
            className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1 font-mono text-[11px] font-semibold tracking-wide uppercase ${eyebrowClass}`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                isDusk ? "bg-[#F8C697]" : "bg-peach-accent"
              }`}
              aria-hidden="true"
            />
            {chapter.eyebrow}
          </span>

          <div className="mt-4 w-full">
            <MaskedHeadline
              segments={chapter.headlineSegments}
              headingLevel={chapter.index === 0 ? "h1" : "h2"}
              isActive={activeVisible}
              prefersReducedMotion={prefersReducedMotion}
              tone={chapter.tone}
              staticVisible={stackedMode}
            />
          </div>

          <p
            data-ch-desc
            className={`mt-3.5 max-w-[46ch] text-[clamp(0.95rem,1.25vw,1.1rem)] leading-relaxed ${descColorClass} ${
              chapter.alignment === "center" ? "mx-auto" : ""
            }`}
          >
            {chapter.description}
          </p>

          {chapter.cta && onNavigateCta && (
            <div data-ch-cta className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                tabIndex={activeVisible ? 0 : -1}
                onClick={() => onNavigateCta(chapter.cta!.target)}
                className={`inline-flex items-center gap-2.5 rounded-full px-6 py-3 text-sm font-semibold shadow-md transition focus-visible:outline-2 focus-visible:outline-offset-2 ${ctaClass}`}
              >
                {chapter.cta.label}
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M5 12h14" />
                  <path d="m12 5 7 7-7 7" />
                </svg>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
