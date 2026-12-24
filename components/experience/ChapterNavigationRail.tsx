"use client";

import { useRef, type KeyboardEvent, type RefObject } from "react";
import type {
  ChapterTone,
  StoryChapterSpec,
} from "@/components/experience/story-chapters";

export interface ChapterNavigationRailProps {
  chapters: readonly StoryChapterSpec[];
  activeIndex: number;
  isVisible: boolean;
  tone: ChapterTone;
  progressBarRef: RefObject<HTMLDivElement | null>;
  mobileProgressBarRef: RefObject<HTMLDivElement | null>;
  onSelectChapter: (index: number) => void;
}

export function ChapterNavigationRail({
  chapters,
  activeIndex,
  isVisible,
  tone,
  progressBarRef,
  mobileProgressBarRef,
  onSelectChapter,
}: ChapterNavigationRailProps) {
  const desktopButtonsRef = useRef<Array<HTMLButtonElement | null>>([]);
  const mobileButtonsRef = useRef<Array<HTMLButtonElement | null>>([]);

  const isDusk = tone === "dusk";

  const handleKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    idx: number,
    isMobileBar: boolean,
  ) => {
    let nextIdx: number | null = null;
    if (event.key === "ArrowDown" || event.key === "ArrowRight") {
      nextIdx = (idx + 1) % chapters.length;
    } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
      nextIdx = (idx - 1 + chapters.length) % chapters.length;
    } else if (event.key === "Home") {
      nextIdx = 0;
    } else if (event.key === "End") {
      nextIdx = chapters.length - 1;
    }

    if (nextIdx === null) return;

    event.preventDefault();
    const list = isMobileBar
      ? mobileButtonsRef.current
      : desktopButtonsRef.current;
    list[nextIdx]?.focus();
    onSelectChapter(nextIdx);
  };

  const activeChapter = chapters[activeIndex] ?? chapters[0];

  return (
    <div
      aria-hidden={isVisible ? undefined : true}
      className={`transition-opacity duration-300 ${
        isVisible
          ? "pointer-events-none opacity-100"
          : "pointer-events-none opacity-0"
      }`}
    >
      {/* Desktop & Tablet Vertical Right-Edge Architectural Rail */}
      <nav
        aria-label="Story chapters navigation"
        className={`fixed right-4 top-1/2 z-30 hidden -translate-y-1/2 flex-col items-end rounded-2xl border px-2 py-3 shadow-xs backdrop-blur-md transition-colors duration-300 md:flex xl:right-7 ${
          isDusk
            ? "border-[#FFFDF9]/18 bg-[#141D2F]/68 text-[#FFFDF9]"
            : "border-foreground/12 bg-background/78 text-foreground"
        } ${isVisible ? "pointer-events-auto" : "pointer-events-none"}`}
      >
        <div className="relative flex flex-col gap-2 pr-2.5">
          {/* Background vertical track hairline + active scaled progress */}
          <div
            aria-hidden="true"
            className={`absolute right-0.5 top-1.5 bottom-1.5 w-[2px] overflow-hidden rounded-full ${
              isDusk ? "bg-white/18" : "bg-foreground/12"
            }`}
          >
            <div
              ref={progressBarRef}
              className={`h-full w-full origin-top rounded-full transition-colors duration-300 ${
                isDusk ? "bg-[#F8C697]" : "bg-[#C95B34]"
              }`}
              style={{ transform: "scaleY(0)" }}
            />
          </div>

          {chapters.map((chapter, idx) => {
            const isActive = idx === activeIndex;
            return (
              <button
                key={chapter.id}
                ref={(el) => {
                  desktopButtonsRef.current[idx] = el;
                }}
                type="button"
                tabIndex={isVisible ? 0 : -1}
                aria-label={`Chapter ${chapter.stepCode}: ${chapter.navLabel}`}
                aria-current={isActive ? "step" : undefined}
                onClick={() => onSelectChapter(idx)}
                onKeyDown={(e) => handleKeyDown(e, idx, false)}
                className="group relative flex items-center justify-end gap-2 rounded-full py-1 pl-2 pr-1 text-right focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current"
              >
                {/* Hover/Focus chapter label floating cleanly left of rail */}
                <span
                  className={`pointer-events-none absolute right-full mr-2.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-medium opacity-0 shadow-xs backdrop-blur-md transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100 ${
                    isDusk
                      ? "border-white/20 bg-[#141D2F]/90 text-[#FFFDF9]"
                      : "border-foreground/12 bg-background/95 text-foreground"
                  }`}
                >
                  {chapter.navLabel}
                </span>

                <span
                  className={`font-mono text-[10px] transition-opacity duration-200 ${
                    isActive
                      ? "font-bold opacity-100"
                      : "opacity-55 group-hover:opacity-90"
                  }`}
                >
                  {chapter.stepCode}
                </span>

                <span
                  aria-hidden="true"
                  className={`block h-[2px] rounded-full transition-all duration-300 ${
                    isActive
                      ? isDusk
                        ? "w-6 bg-[#F8C697]"
                        : "w-6 bg-[#C95B34]"
                      : isDusk
                        ? "w-2.5 bg-white/40 group-hover:w-4 group-hover:bg-white/75"
                        : "w-2.5 bg-foreground/30 group-hover:w-4 group-hover:bg-foreground/65"
                  }`}
                />
              </button>
            );
          })}
        </div>
      </nav>

      {/* Mobile Compact Bottom Progress & Navigation Treatment */}
      <nav
        aria-label="Mobile story chapters navigation"
        className={`fixed inset-x-3 bottom-3 z-30 mx-auto flex max-w-sm flex-col gap-1.5 rounded-2xl border px-3 py-2 shadow-sm backdrop-blur-md transition-colors duration-300 md:hidden ${
          isDusk
            ? "border-[#FFFDF9]/18 bg-[#141D2F]/78 text-[#FFFDF9]"
            : "border-foreground/12 bg-background/88 text-foreground"
        } ${isVisible ? "pointer-events-auto" : "pointer-events-none"}`}
      >
        <div className="flex items-center justify-between gap-1">
          {chapters.map((chapter, idx) => {
            const isActive = idx === activeIndex;
            return (
              <button
                key={chapter.id}
                ref={(el) => {
                  mobileButtonsRef.current[idx] = el;
                }}
                type="button"
                tabIndex={isVisible ? 0 : -1}
                aria-label={`Chapter ${chapter.stepCode}: ${chapter.navLabel}`}
                aria-current={isActive ? "step" : undefined}
                onClick={() => onSelectChapter(idx)}
                onKeyDown={(e) => handleKeyDown(e, idx, true)}
                className={`min-h-[36px] min-w-[34px] rounded-full px-1.5 font-mono text-[10px] font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-current ${
                  isActive
                    ? isDusk
                      ? "bg-[#FFFDF9] text-[#1D2332]"
                      : "bg-foreground text-background"
                    : isDusk
                      ? "text-[#FFFDF9]/75 hover:text-[#FFFDF9]"
                      : "text-foreground-muted hover:text-foreground"
                }`}
              >
                {chapter.stepCode}
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-2 px-1">
          <span className="truncate font-mono text-[10px] font-medium opacity-80">
            {activeChapter.eyebrow}
          </span>
          <div
            aria-hidden="true"
            className={`h-[2px] w-20 shrink-0 overflow-hidden rounded-full ${
              isDusk ? "bg-white/20" : "bg-foreground/15"
            }`}
          >
            <div
              ref={mobileProgressBarRef}
              className={`h-full w-full origin-left rounded-full ${
                isDusk ? "bg-[#F8C697]" : "bg-[#C95B34]"
              }`}
              style={{ transform: "scaleX(0)" }}
            />
          </div>
        </div>
      </nav>
    </div>
  );
}
