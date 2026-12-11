"use client";

import { useMemo, useRef } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import {
  getFullHeadlineText,
  type ChapterTone,
  type HeadlineSegment,
} from "@/components/experience/story-chapters";

if (typeof window !== "undefined") {
  gsap.registerPlugin(useGSAP);
}

export interface MaskedHeadlineProps {
  segments: readonly HeadlineSegment[];
  headingLevel?: "h1" | "h2";
  isActive: boolean;
  prefersReducedMotion: boolean;
  tone?: ChapterTone;
  staticVisible?: boolean;
  className?: string;
}

interface WordToken {
  key: string;
  word: string;
  emphasis: boolean;
  isLastInLine: boolean;
}

export function MaskedHeadline({
  segments,
  headingLevel = "h2",
  isActive,
  prefersReducedMotion,
  tone = "day",
  staticVisible = false,
  className = "",
}: MaskedHeadlineProps) {
  const containerRef = useRef<HTMLHeadingElement>(null);
  const hasMountedRef = useRef(false);

  const fullText = useMemo(() => getFullHeadlineText(segments), [segments]);

  const tokens = useMemo<WordToken[]>(() => {
    const flat: Array<{ word: string; emphasis: boolean }> = [];
    for (const seg of segments) {
      const words = seg.text.trim().split(/\s+/);
      for (const word of words) {
        if (word) {
          flat.push({ word, emphasis: Boolean(seg.emphasis) });
        }
      }
    }
    return flat.map((item, idx) => ({
      key: `${idx}-${item.word}`,
      word: item.word,
      emphasis: item.emphasis,
      isLastInLine: idx === flat.length - 1,
    }));
  }, [segments]);

  useGSAP(
    () => {
      const root = containerRef.current;
      if (!root) return;

      const words = root.querySelectorAll<HTMLElement>("[data-mask-word]");
      if (words.length === 0) return;

      if (prefersReducedMotion || staticVisible) {
        gsap.set(words, { yPercent: 0, opacity: 1, clearProps: "transform" });
        hasMountedRef.current = true;
        return;
      }

      if (!hasMountedRef.current) {
        hasMountedRef.current = true;
        if (isActive) {
          // Preserve immediate SSR readability for Chapter 01 while providing subtle settling lift
          gsap.fromTo(
            words,
            { yPercent: 28, opacity: 0.72 },
            {
              yPercent: 0,
              opacity: 1,
              duration: 0.72,
              stagger: 0.035,
              ease: "power3.out",
              overwrite: "auto",
            },
          );
        } else {
          gsap.set(words, { yPercent: 108, opacity: 0 });
        }
        return;
      }

      if (isActive) {
        gsap.fromTo(
          words,
          { yPercent: 108, opacity: 0 },
          {
            yPercent: 0,
            opacity: 1,
            duration: 0.78,
            stagger: 0.042,
            ease: "power3.out",
            delay: 0.06,
            overwrite: "auto",
          },
        );
      } else {
        gsap.to(words, {
          yPercent: -28,
          opacity: 0,
          duration: 0.34,
          stagger: 0.015,
          ease: "power2.in",
          overwrite: "auto",
        });
      }
    },
    {
      scope: containerRef,
      dependencies: [isActive, prefersReducedMotion, staticVisible],
    },
  );

  const HeadingTag = headingLevel;
  const baseInk = tone === "dusk" ? "text-[#FFFDF9]" : "text-foreground";
  const emphasisInk =
    tone === "dusk"
      ? "font-serif font-medium italic text-[#F8C697]"
      : "font-serif font-medium italic text-[#C95B34]";

  return (
    <HeadingTag
      ref={containerRef}
      aria-label={fullText}
      className={`text-[clamp(1.65rem,4vw,3.5rem)] font-bold leading-[1.08] tracking-[-0.025em] ${baseInk} ${className}`}
    >
      <span className="sr-only">{fullText}</span>
      <span aria-hidden="true" className="block">
        {tokens.map((token) => (
          <span key={token.key}>
            <span className="inline-block overflow-hidden align-top pb-[0.14em] -mb-[0.14em]">
              <span
                data-mask-word
                className={`inline-block will-change-transform ${
                  token.emphasis ? emphasisInk : ""
                }`}
              >
                {token.word}
              </span>
            </span>
            {!token.isLastInLine ? " " : null}
          </span>
        ))}
      </span>
    </HeadingTag>
  );
}
