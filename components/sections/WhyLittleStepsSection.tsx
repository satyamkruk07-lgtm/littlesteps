"use client";

import { useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import { WHY_PILLARS } from "@/lib/data/homepage";
import { TONE_STYLES } from "@/lib/ui/tones";
import { useReducedMotion } from "@/hooks/use-reduced-motion";

if (typeof window !== "undefined") {
  gsap.registerPlugin(ScrollTrigger, useGSAP);
}

function PillarIcon({ id }: { id: string }) {
  switch (id) {
    case "round-the-clock":
      return (
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </svg>
      );
    case "unified-capacity":
      return (
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="3" y="4" width="7" height="7" rx="2" />
          <rect x="14" y="4" width="7" height="7" rx="2" />
          <rect x="3" y="13" width="7" height="7" rx="2" />
          <rect x="14" y="13" width="7" height="7" rx="2" />
        </svg>
      );
    case "minimal-child-data":
      return (
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 3 4 7v5c0 5 3.4 8.7 8 10 4.6-1.3 8-5 8-10V7l-8-4Z" />
          <path d="m9.5 12 1.8 1.8 3.5-3.8" />
        </svg>
      );
    default:
      return (
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M4 12h6" />
          <path d="M14 12h6" />
          <circle cx="12" cy="12" r="2" />
          <path d="M6 6h12" />
          <path d="M6 18h12" />
        </svg>
      );
  }
}

export function WhyLittleStepsSection() {
  const sectionRef = useRef<HTMLElement>(null);
  const prefersReducedMotion = useReducedMotion();

  useGSAP(
    () => {
      if (prefersReducedMotion) {
        return;
      }

      gsap.from(".why-ribbon-row", {
        y: 22,
        opacity: 0,
        duration: 0.6,
        stagger: 0.1,
        ease: "power2.out",
        clearProps: "transform,opacity",
        scrollTrigger: {
          trigger: sectionRef.current,
          start: "top 76%",
          once: true,
        },
      });
    },
    {
      scope: sectionRef,
      dependencies: [prefersReducedMotion],
      revertOnUpdate: true,
    },
  );

  return (
    <section
      id="why-little-steps"
      ref={sectionRef}
      className="pointer-events-none relative min-h-[100svh] py-16 pt-[38svh] sm:py-24 md:pt-28"
    >
      <span id="about" className="sr-only" aria-hidden="true" />

      <div className="mx-auto grid w-full max-w-[1440px] gap-8 px-4 sm:px-6 md:pr-20 lg:grid-cols-12 lg:items-start lg:px-10 lg:pr-24">
        {/* Left Dusk Editorial Column (Content Left while Evening Campus Shifts Right) */}
        <div className="pointer-events-auto rounded-[2rem] border border-white/14 bg-[#101829]/76 p-6 text-[#FFFDF9] shadow-[0_24px_75px_-34px_rgba(0,0,0,0.68)] backdrop-blur-xl sm:p-8 lg:col-span-7 xl:col-span-6">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/18 bg-white/10 px-3.5 py-1 font-mono text-xs font-medium text-[#FCE1C6]">
            05 · 24×7 Care &amp; Architecture
          </span>
          <h2 className="mt-4 text-3xl font-bold tracking-tight text-[#FFFDF9] sm:text-4xl">
            Care that fits the{" "}
            <span className="font-serif font-medium italic text-[#F8C697]">
              rhythm of your day.
            </span>
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-[#D7E0F0] sm:text-base">
            Families deserve clarity before booking a single hour, while educators deserve tools that
            keep physical classroom ratios accurate from early dawn shifts to evening pickups.
          </p>

          <div className="mt-6 rounded-2xl border border-white/12 bg-white/6 p-4">
            <p className="font-mono text-[10px] font-semibold text-[#FCE1C6] uppercase">
              Foundational Design Principle
            </p>
            <p className="mt-1.5 font-serif text-base italic leading-snug text-[#FFFDF9] sm:text-lg">
              “Calm interfaces should make complex 24×7 scheduling feel effortless.”
            </p>
          </div>

          <div className="mt-6 divide-y divide-white/12 border-t border-white/12">
            {WHY_PILLARS.map((pillar, idx) => {
              const tone = TONE_STYLES[pillar.accentTone];
              return (
                <article
                  key={pillar.id}
                  className="why-ribbon-row py-5 first:pt-5 last:pb-1"
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${tone.badge}`}
                    >
                      <PillarIcon id={pillar.id} />
                    </div>
                    <div>
                      <span className="font-mono text-[10px] font-semibold text-[#CBD5E8]">
                        0{idx + 1} · {pillar.eyebrow}
                      </span>
                      <h3 className="text-base font-bold tracking-tight text-[#FFFDF9] sm:text-lg">
                        {pillar.title}
                      </h3>
                    </div>
                  </div>

                  <p className="mt-2 text-xs leading-relaxed text-[#D7E0F0] sm:text-sm">
                    {pillar.description}
                  </p>
                  <ul className="mt-3 flex flex-wrap gap-2">
                    {pillar.detailPoints.map((point) => (
                      <li
                        key={point}
                        className="inline-flex items-center gap-1.5 rounded-full border border-white/14 bg-white/8 px-3 py-1 text-[11px] font-medium text-[#EEF3FA]"
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} aria-hidden="true" />
                        {point}
                      </li>
                    ))}
                  </ul>
                </article>
              );
            })}
          </div>
        </div>

        {/* Right Open Architectural Viewport: Shifted Glowing Evening Building */}
        <div className="hidden lg:sticky lg:top-28 lg:col-span-5 lg:flex lg:min-h-[420px] lg:items-end lg:justify-end xl:col-span-6">
          <span className="rounded-full border border-white/18 bg-[#101829]/65 px-4 py-1.5 font-mono text-[11px] font-medium text-[#FCE1C6] shadow-2xs backdrop-blur-md">
            05 · Evening Transition · Illuminated Campus Right
          </span>
        </div>
      </div>
    </section>
  );
}
