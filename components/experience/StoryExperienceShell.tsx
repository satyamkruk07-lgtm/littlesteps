"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import { useAdaptiveQuality } from "@/hooks/useAdaptiveQuality";
import { useSmoothScroll } from "@/components/providers/SmoothScrollProvider";
import { CampusStageLoader } from "@/components/experience/CampusStageLoader";
import { ChapterNavigationRail } from "@/components/experience/ChapterNavigationRail";
import { ChapterOverlay } from "@/components/experience/ChapterOverlay";
import { STORY_CHAPTERS } from "@/components/experience/story-chapters";

if (typeof window !== "undefined") {
  gsap.registerPlugin(ScrollTrigger, useGSAP);
}

export function StoryExperienceShell() {
  const shellRef = useRef<HTMLElement>(null);
  const cameraSpanRef = useRef<HTMLDivElement>(null);
  const chapterSixBandRef = useRef<HTMLDivElement>(null);
  const handoffBandRef = useRef<HTMLDivElement>(null);
  const handoffCurtainRef = useRef<HTMLDivElement>(null);

  const storyProgressRef = useRef(0);
  const railProgressBarRef = useRef<HTMLDivElement | null>(null);
  const mobileProgressBarRef = useRef<HTMLDivElement | null>(null);

  const [activeChapterIndex, setActiveChapterIndex] = useState(0);
  const [isShellInView, setIsShellInView] = useState(true);
  const [isHandoffOpaque, setIsHandoffOpaque] = useState(false);
  const [isHandoffCoveringRail, setIsHandoffCoveringRail] = useState(false);
  const [scenePaused, setScenePaused] = useState(false);
  const [userOverride3D, setUserOverride3D] = useState<boolean | null>(null);

  const quality = useAdaptiveQuality();
  const { prefersReducedMotion } = quality;
  const { scrollToTarget } = useSmoothScroll();

  const isInteractive3DActive =
    !prefersReducedMotion &&
    quality.isHydrated &&
    quality.hasWebGL &&
    (userOverride3D ?? quality.shouldEnable3D);

  const canManuallyLoad3D =
    !prefersReducedMotion &&
    quality.isHydrated &&
    quality.hasWebGL &&
    !isInteractive3DActive;

  // Phase 3C: IntersectionObserver-based renderer sleep and resume lifecycle
  useEffect(() => {
    const el = shellRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      return;
    }

    const observer = new IntersectionObserver(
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

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useGSAP(
    () => {
      const shellEl = shellRef.current;
      if (!shellEl) return;

      if (window.scrollY < 48) {
        storyProgressRef.current = 0;
        setActiveChapterIndex(0);
        setIsHandoffOpaque(false);
        setIsHandoffCoveringRail(false);
      }

      if (prefersReducedMotion) {
        STORY_CHAPTERS.forEach((chapter) => {
          const band = document.getElementById(chapter.id);
          if (!band) return;
          ScrollTrigger.create({
            trigger: band,
            start: "top 58%",
            end: "bottom 42%",
            onEnter: () => setActiveChapterIndex(chapter.index),
            onEnterBack: () => setActiveChapterIndex(chapter.index),
          });
        });
        return;
      }

      // Single synchronized scroll timeline driving 6-waypoint Catmull-Rom camera & rail
      if (cameraSpanRef.current && chapterSixBandRef.current) {
        ScrollTrigger.create({
          trigger: cameraSpanRef.current,
          endTrigger: chapterSixBandRef.current,
          start: "top 72px",
          end: "top 72px",
          scrub: true,
          onUpdate: (self) => {
            const p = Math.min(1, Math.max(0, self.progress));
            storyProgressRef.current = p;

            if (railProgressBarRef.current) {
              railProgressBarRef.current.style.transform = `scaleY(${p})`;
            }
            if (mobileProgressBarRef.current) {
              mobileProgressBarRef.current.style.transform = `scaleX(${p})`;
            }

            const nextChapter = Math.min(
              STORY_CHAPTERS.length - 1,
              Math.max(0, Math.floor((p + 0.1) * (STORY_CHAPTERS.length - 1))),
            );
            setActiveChapterIndex((prev) =>
              prev === nextChapter ? prev : nextChapter,
            );
          },
        });
      }

      // Chapter 06 full-viewport opaque handoff curtain into #how-it-works + sleep transition
      if (handoffBandRef.current && handoffCurtainRef.current) {
        ScrollTrigger.create({
          trigger: handoffBandRef.current,
          start: "top 68%",
          end: "bottom 28%",
          scrub: true,
          onUpdate: (self) => {
            const alpha = Math.min(1, Math.max(0, self.progress * 1.15));
            if (handoffCurtainRef.current) {
              handoffCurtainRef.current.style.opacity = alpha.toFixed(3);
            }
            const nextHideRail = alpha > 0.65;
            const nextOpaque = alpha >= 0.99;
            setIsHandoffCoveringRail((prev) =>
              prev === nextHideRail ? prev : nextHideRail,
            );
            setIsHandoffOpaque((prev) =>
              prev === nextOpaque ? prev : nextOpaque,
            );
          },
          onLeave: () => {
            if (handoffCurtainRef.current) {
              handoffCurtainRef.current.style.opacity = "1";
            }
            setIsHandoffCoveringRail(true);
            setIsHandoffOpaque(true);
          },
          onLeaveBack: () => {
            if (handoffCurtainRef.current) {
              handoffCurtainRef.current.style.opacity = "0";
            }
            setIsHandoffCoveringRail(false);
            setIsHandoffOpaque(false);
          },
        });
      }
    },
    { scope: shellRef, dependencies: [prefersReducedMotion], revertOnUpdate: true },
  );

  const handleSelectChapter = useCallback(
    (index: number) => {
      const targetChapter = STORY_CHAPTERS[index];
      if (!targetChapter) return;

      setActiveChapterIndex(index);

      if (index === 0) {
        scrollToTarget(0);
        return;
      }

      const el = document.getElementById(targetChapter.id);
      if (el) {
        scrollToTarget(el, -72);
      }
    },
    [scrollToTarget],
  );

  const handleNavigateCta = useCallback(
    (target: string) => {
      scrollToTarget(target, -88);
    },
    [scrollToTarget],
  );

  const activeChapter =
    STORY_CHAPTERS[activeChapterIndex] ?? STORY_CHAPTERS[0];
  const activeTone = activeChapter.tone;
  const isStageActive = isShellInView && !isHandoffOpaque;
  const railVisible = isShellInView && !isHandoffCoveringRail;

  return (
    <section
      id="top"
      ref={shellRef}
      aria-label="Little Steps architectural story experience"
      className="relative"
    >
      {/* Persistent Full-Viewport WebGL Stage (Single Canvas + Adaptive LOD) */}
      <div
        className={`fixed inset-0 z-0 transition-opacity duration-500 ${
          isStageActive
            ? "visible opacity-100"
            : "pointer-events-none invisible opacity-0"
        }`}
      >
        <CampusStageLoader
          scrollProgressRef={storyProgressRef}
          isActive={isStageActive}
          paused={scenePaused}
          userOverride3D={userOverride3D}
          onActivate3D={() => setUserOverride3D(true)}
          showStatusPill={false}
        />
      </div>

      {prefersReducedMotion ? (
        <div className="relative z-10 mx-auto max-w-[1440px] px-4 py-10 sm:px-6 lg:px-10">
          <div className="mb-4 flex items-center justify-end md:pr-14 xl:pr-20">
            <span className="rounded-full border border-foreground/12 bg-background/90 px-3.5 py-1 font-mono text-[11px] text-foreground-muted shadow-2xs backdrop-blur-md">
              Reduced motion active · Static architectural overview
            </span>
          </div>

          <div className="space-y-8 pb-12">
            {STORY_CHAPTERS.map((chapter) => (
              <div key={chapter.id} id={chapter.id} className="scroll-mt-24">
                {chapter.anchorAliasId && (
                  <span
                    id={chapter.anchorAliasId}
                    className="block scroll-mt-24"
                    aria-hidden="true"
                  />
                )}
                <ChapterOverlay
                  chapter={chapter}
                  isActive
                  prefersReducedMotion
                  stackedMode
                  onNavigateCta={handleNavigateCta}
                />
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="relative z-10">
          <div className="sticky top-[72px] z-10 h-[calc(100svh-72px)] w-full overflow-hidden pointer-events-none">
            {/* Subtle top-right utility control & adaptive quality tier readout */}
            <div className="mx-auto flex max-w-[1440px] items-center justify-end px-4 pt-3 sm:px-6 lg:px-10 lg:pt-4">
              {isInteractive3DActive ? (
                <button
                  type="button"
                  onClick={() => setScenePaused((prev) => !prev)}
                  aria-pressed={scenePaused}
                  className={`pointer-events-auto inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[10px] font-medium shadow-2xs backdrop-blur-md transition focus-visible:outline-2 focus-visible:outline-offset-2 sm:text-[11px] ${
                    activeTone === "dusk"
                      ? "border-white/20 bg-[#141D2F]/68 text-[#FFFDF9] focus-visible:outline-white"
                      : "border-foreground/12 bg-background/80 text-foreground-muted hover:text-foreground focus-visible:outline-foreground"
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
                <div className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-foreground/12 bg-background/88 px-3 py-1 shadow-2xs backdrop-blur-md">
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

            {STORY_CHAPTERS.map((chapter) => (
              <ChapterOverlay
                key={chapter.id}
                chapter={chapter}
                isActive={activeChapterIndex === chapter.index}
                prefersReducedMotion={prefersReducedMotion}
                onNavigateCta={handleNavigateCta}
              />
            ))}

            {/* Chapter 06 Full-Viewport Opaque Visual Transition into #how-it-works */}
            <div
              ref={handoffCurtainRef}
              aria-hidden="true"
              className="pointer-events-none absolute -top-20 inset-x-0 bottom-0 z-30 bg-background will-change-[opacity]"
              style={{ opacity: 0 }}
            >
              <div className="bg-pastel-mesh h-full w-full opacity-55" />
            </div>
          </div>

          <div ref={cameraSpanRef} className="-mt-[calc(100svh-72px)]">
            {STORY_CHAPTERS.slice(0, 5).map((chapter) => (
              <div
                key={chapter.id}
                id={chapter.id}
                className="pointer-events-none relative h-[82svh] md:h-[100svh]"
              >
                {chapter.anchorAliasId && (
                  <span
                    id={chapter.anchorAliasId}
                    className="pointer-events-none absolute top-4 left-0 block scroll-mt-20"
                    aria-hidden="true"
                  />
                )}
              </div>
            ))}

            <div
              ref={chapterSixBandRef}
              id={STORY_CHAPTERS[5].id}
              className="pointer-events-none h-[60svh] md:h-[75svh]"
            />
          </div>

          <div
            ref={handoffBandRef}
            aria-hidden="true"
            className="pointer-events-none h-[28svh] md:h-[34svh]"
          />
        </div>
      )}

      <ChapterNavigationRail
        chapters={STORY_CHAPTERS}
        activeIndex={activeChapterIndex}
        isVisible={railVisible}
        tone={activeTone}
        progressBarRef={railProgressBarRef}
        mobileProgressBarRef={mobileProgressBarRef}
        onSelectChapter={handleSelectChapter}
      />
    </section>
  );
}
