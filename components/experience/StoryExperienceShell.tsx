"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import { useAdaptiveQuality } from "@/hooks/useAdaptiveQuality";
import {
  setExperienceUiState,
  useExperienceUiState,
} from "@/lib/experience/experience-store";
import { useSmoothScroll } from "@/components/providers/SmoothScrollProvider";
import { CampusStageLoader } from "@/components/experience/CampusStageLoader";
import { ChapterNavigationRail } from "@/components/experience/ChapterNavigationRail";
import { MaskedHeadline } from "@/components/experience/MaskedHeadline";
import { STORY_CHAPTERS } from "@/components/experience/story-chapters";

if (typeof window !== "undefined") {
  gsap.registerPlugin(ScrollTrigger, useGSAP);
}

export interface StoryExperienceShellProps {
  children?: ReactNode;
}

export function StoryExperienceShell({ children }: StoryExperienceShellProps) {
  const shellRef = useRef<HTMLDivElement>(null);
  const flowRef = useRef<HTMLDivElement>(null);

  const uiState = useExperienceUiState();

  const storyProgressRef = useRef(0);
  const isExploringInteriorRef = useRef(false);
  const activeInteriorZoneRef = useRef(uiState.activeInteriorZone);
  const railProgressBarRef = useRef<HTMLDivElement | null>(null);
  const mobileProgressBarRef = useRef<HTMLDivElement | null>(null);
  const sectionOffsetsRef = useRef<number[]>([0, 900, 1800, 2700, 3600, 4500, 5400]);

  const [activeChapterIndex, setActiveChapterIndex] = useState(0);
  const [isShellInView, setIsShellInView] = useState(true);
  const [isFooterCoveringStage, setIsFooterCoveringStage] = useState(false);
  const [shouldLoadInterior, setShouldLoadInterior] = useState(false);
  const [scenePaused, setScenePaused] = useState(false);
  const [userOverride3D, setUserOverride3D] = useState<boolean | null>(null);

  useEffect(() => {
    activeInteriorZoneRef.current = uiState.activeInteriorZone;
  }, [uiState.activeInteriorZone]);

  const quality = useAdaptiveQuality();
  const { prefersReducedMotion } = quality;
  const { scrollToTarget } = useSmoothScroll();

  const isInteractive3DActive =
    !prefersReducedMotion &&
    quality.isHydrated &&
    quality.hasWebGL &&
    (userOverride3D ?? quality.shouldEnable3D);

  const isStageActive =
    isInteractive3DActive &&
    (prefersReducedMotion || (isShellInView && !isFooterCoveringStage));

  const activeChapter = STORY_CHAPTERS[activeChapterIndex] ?? STORY_CHAPTERS[0];

  const canManuallyLoad3D =
    !prefersReducedMotion &&
    quality.isHydrated &&
    quality.hasWebGL &&
    !isInteractive3DActive;

  // Phase 3C: Keep persistent Canvas active across ALL 7 sections; sleep once Footer becomes prominent
  useEffect(() => {
    const el = shellRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      return;
    }

    const shellObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        setIsShellInView(entry.isIntersecting);
      },
      {
        rootMargin: "-100px 0px 140px 0px",
        threshold: 0,
      },
    );

    shellObserver.observe(el);

    const footerEl = document.querySelector("footer");
    let footerObserver: IntersectionObserver | null = null;
    if (footerEl) {
      footerObserver = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (!entry) return;
          setIsFooterCoveringStage(entry.intersectionRatio >= 0.4);
        },
        {
          threshold: [0, 0.25, 0.4, 0.7],
        },
      );
      footerObserver.observe(footerEl);
    }

    return () => {
      shellObserver.disconnect();
      footerObserver?.disconnect();
    };
  }, []);

  const measureSectionOffsets = useCallback(() => {
    if (typeof window === "undefined") return;
    const next: number[] = [];
    let prev = 0;

    for (let i = 0; i < STORY_CHAPTERS.length; i++) {
      if (i === 0) {
        next.push(0);
        prev = 0;
        continue;
      }
      const el = document.getElementById(STORY_CHAPTERS[i].targetSectionId);
      if (el) {
        const topY = Math.max(
          prev + 120,
          Math.round(el.getBoundingClientRect().top + window.scrollY - 84),
        );
        next.push(topY);
        prev = topY;
      } else {
        next.push(prev + 900);
        prev += 900;
      }
    }

    sectionOffsetsRef.current = next;
  }, []);

  // Re-measure anchor offsets smoothly if dynamic section filters change content height
  useEffect(() => {
    const flowEl = flowRef.current;
    if (!flowEl || typeof ResizeObserver === "undefined") return;

    let lastHeight = flowEl.offsetHeight;
    const ro = new ResizeObserver(() => {
      const nextHeight = flowEl.offsetHeight;
      if (Math.abs(nextHeight - lastHeight) > 20) {
        lastHeight = nextHeight;
        measureSectionOffsets();
        ScrollTrigger.refresh();
      }
    });

    ro.observe(flowEl);
    return () => ro.disconnect();
  }, [measureSectionOffsets]);

  useGSAP(
    () => {
      const shellEl = shellRef.current;
      if (!shellEl) return;

      measureSectionOffsets();

      const applyScrollPosition = (scrollY: number) => {
        const offsets = sectionOffsetsRef.current;
        const maxOffset = Math.max(offsets[offsets.length - 1] ?? 1, 1);
        const clampedY = Math.max(0, Math.min(scrollY, maxOffset));

        let segIdx = 0;
        for (let i = 0; i < offsets.length - 1; i++) {
          if (clampedY >= offsets[i]) {
            segIdx = i;
          }
        }

        const y0 = offsets[segIdx] ?? 0;
        const y1 = offsets[segIdx + 1] ?? y0 + 1;
        const localT = Math.min(1, Math.max(0, (clampedY - y0) / Math.max(1, y1 - y0)));
        const p0 = STORY_CHAPTERS[segIdx]?.waypointProgress ?? 0;
        const p1 = STORY_CHAPTERS[segIdx + 1]?.waypointProgress ?? 1;
        const p = Math.min(1, Math.max(0, p0 + (p1 - p0) * localT));

        storyProgressRef.current = p;

        if (p > 0.03) {
          setShouldLoadInterior((prev) => (prev ? prev : true));
        }

        if (railProgressBarRef.current) {
          railProgressBarRef.current.style.transform = `scaleY(${p})`;
        }
        if (mobileProgressBarRef.current) {
          mobileProgressBarRef.current.style.transform = `scaleX(${p})`;
        }

        // Determine nearest active section based on comfortable reading threshold
        const focusY = scrollY + window.innerHeight * 0.34;
        let nextActive = 0;
        for (let i = 0; i < offsets.length; i++) {
          if (focusY >= offsets[i]) {
            nextActive = i;
          }
        }

        isExploringInteriorRef.current = nextActive === 2;

        const nextSpec = STORY_CHAPTERS[nextActive] ?? STORY_CHAPTERS[0];
        setActiveChapterIndex((prev) => (prev === nextActive ? prev : nextActive));
        setExperienceUiState({
          tone: nextSpec.tone,
          activeChapterIndex: nextActive,
          activeSectionId: nextSpec.targetSectionId,
        });
      };

      applyScrollPosition(window.scrollY);

      if (prefersReducedMotion) {
        return;
      }

      ScrollTrigger.create({
        trigger: shellEl,
        start: "top top",
        end: () => `+=${Math.max(sectionOffsetsRef.current[STORY_CHAPTERS.length - 1] ?? 1000, 1)}`,
        scrub: true,
        onRefresh: () => {
          measureSectionOffsets();
          applyScrollPosition(window.scrollY);
        },
        onUpdate: () => {
          applyScrollPosition(window.scrollY);
        },
      });
    },
    {
      scope: shellRef,
      dependencies: [prefersReducedMotion, measureSectionOffsets],
      revertOnUpdate: true,
    },
  );

  const handleSelectChapter = useCallback(
    (index: number) => {
      const targetChapter = STORY_CHAPTERS[index];
      if (!targetChapter) return;

      if (index >= 1) {
        setShouldLoadInterior(true);
      }

      setActiveChapterIndex(index);
      setExperienceUiState({
        tone: targetChapter.tone,
        activeChapterIndex: index,
        activeSectionId: targetChapter.targetSectionId,
      });

      if (index === 0) {
        scrollToTarget(0, 0);
        return;
      }

      scrollToTarget(`#${targetChapter.targetSectionId}`, -84);
    },
    [scrollToTarget],
  );

  const heroChapter = STORY_CHAPTERS[0];

  return (
    <div
      ref={shellRef}
      id="top"
      aria-label="Little Steps architectural 3D campus experience"
      className="relative"
    >
      {/* Persistent Single Full-Viewport WebGL Stage (Adaptive LOD + Lazy Interior) */}
      <div
        className={`fixed inset-0 z-0 transition-opacity duration-500 ${
          isStageActive || !isInteractive3DActive
            ? "visible opacity-100"
            : "pointer-events-none invisible opacity-0"
        }`}
      >
        <CampusStageLoader
          scrollProgressRef={storyProgressRef}
          activeInteriorZoneRef={activeInteriorZoneRef}
          isExploringInteriorRef={isExploringInteriorRef}
          shouldLoadInterior={shouldLoadInterior}
          isActive={isStageActive}
          paused={scenePaused}
          userOverride3D={userOverride3D}
          onActivate3D={() => setUserOverride3D(true)}
          showStatusPill={false}
        />
      </div>

      {/* Scrollable Architectural Content Layers Above Persistent Canvas */}
      <div ref={flowRef} className="relative z-10">
        {/* SECTION 01 · WELCOME / CAMPUS HERO */}
        <section
          id={heroChapter.id}
          aria-labelledby="hero-welcome-heading"
          className="relative flex min-h-[100svh] flex-col justify-between px-4 pt-20 pb-28 sm:px-6 md:pb-24 lg:px-10"
        >
          {/* Top-right subtle motion utility bar */}
          <div className="mx-auto flex w-full max-w-[1440px] items-center justify-end">
            {prefersReducedMotion ? (
              <span className="rounded-full border border-foreground/12 bg-background/72 px-3.5 py-1 font-mono text-[11px] text-foreground-muted shadow-2xs backdrop-blur-md">
                Reduced motion active · Static architectural overview
              </span>
            ) : isInteractive3DActive ? (
              <button
                type="button"
                onClick={() => setScenePaused((prev) => !prev)}
                aria-pressed={scenePaused}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[10px] font-medium shadow-2xs backdrop-blur-md transition focus-visible:outline-2 focus-visible:outline-offset-2 sm:text-[11px] ${
                  activeChapter.tone === "dusk"
                    ? "border-white/20 bg-[#141D2F]/68 text-[#FFFDF9] focus-visible:outline-white"
                    : "border-foreground/12 bg-[#FFFDF9]/56 text-foreground-muted hover:text-foreground focus-visible:outline-foreground"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    scenePaused ? "bg-amber-500" : "bg-mint-accent"
                  }`}
                  aria-hidden="true"
                />
                {scenePaused ? "Motion Paused" : "Live Campus Motion"}
              </button>
            ) : (
              <div className="inline-flex items-center gap-2 rounded-full border border-foreground/12 bg-background/80 px-3 py-1 shadow-2xs backdrop-blur-md">
                <span className="font-mono text-[10px] text-foreground-muted sm:text-[11px]">
                  Architectural Preview
                </span>
                {canManuallyLoad3D && (
                  <button
                    type="button"
                    onClick={() => setUserOverride3D(true)}
                    className="rounded-full bg-foreground px-2.5 py-0.5 text-[10px] font-semibold text-background transition hover:bg-foreground/90 sm:text-[11px]"
                  >
                    Load 3D Campus
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Editorial Welcome Card positioned cleanly so campus + playground stay visible */}
          <div className="mx-auto mt-[34svh] w-full max-w-[1440px] md:my-auto md:pt-8">
            <div className="max-w-xl rounded-[2rem] border border-foreground/10 bg-gradient-to-br from-[#FFFDF9]/84 via-[#FAF4EC]/72 to-[#FFFDF9]/46 p-6 shadow-[0_24px_65px_-34px_rgba(29,35,50,0.22)] backdrop-blur-xl sm:p-8">
              <span className="inline-flex items-center gap-2 rounded-full border border-foreground/12 bg-background/80 px-3.5 py-1 font-mono text-[11px] font-semibold tracking-wide text-foreground-muted uppercase">
                <span className="h-1.5 w-1.5 rounded-full bg-peach-accent" aria-hidden="true" />
                {heroChapter.eyebrow}
              </span>

              <div className="mt-4">
                <MaskedHeadline
                  segments={heroChapter.headlineSegments}
                  headingLevel="h1"
                  isActive
                  prefersReducedMotion={prefersReducedMotion}
                  tone="day"
                  staticVisible={prefersReducedMotion}
                />
              </div>

              <p
                id="hero-welcome-heading"
                className="mt-3.5 max-w-[44ch] text-[clamp(0.95rem,1.25vw,1.1rem)] leading-relaxed text-foreground-muted"
              >
                {heroChapter.description}
              </p>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => handleSelectChapter(1)}
                  className="inline-flex items-center gap-2 rounded-full bg-foreground px-6 py-3 text-sm font-semibold text-background shadow-sm transition hover:bg-foreground/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
                >
                  {heroChapter.cta?.label ?? "Explore the Campus"}
                  <span aria-hidden="true">→</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectChapter(2)}
                  className="inline-flex items-center gap-2 rounded-full border border-foreground/15 bg-background/75 px-5 py-3 text-sm font-semibold text-foreground transition hover:bg-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
                >
                  Step Inside
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 02..07 HOMEPAGE CONTENT OVER PERSISTENT 3D STAGE */}
        {children}
      </div>

      {/* Persistent 7-Section Architectural Rail */}
      <ChapterNavigationRail
        chapters={STORY_CHAPTERS}
        activeIndex={activeChapterIndex}
        isVisible={isShellInView && !isFooterCoveringStage}
        tone={activeChapter.tone}
        progressBarRef={railProgressBarRef}
        mobileProgressBarRef={mobileProgressBarRef}
        onSelectChapter={handleSelectChapter}
      />
    </div>
  );
}
