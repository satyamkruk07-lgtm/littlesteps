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
          width="22"
          height="22"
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
          width="22"
          height="22"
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
          width="22"
          height="22"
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
          width="22"
          height="22"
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
        duration: 0.65,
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
    { scope: sectionRef, dependencies: [prefersReducedMotion], revertOnUpdate: true },
  );

  return (
    <section
      id="why-little-steps"
      ref={sectionRef}
      className="border-b border-foreground/8 bg-background py-20 sm:py-24 lg:py-28"
    >
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
        <div className="grid gap-12 lg:grid-cols-12 lg:items-start lg:gap-16">
          {/* Left Editorial Sticky Anchor */}
          <div className="lg:sticky lg:top-28 lg:col-span-4">
            <span className="inline-flex items-center gap-2 rounded-full border border-foreground/10 bg-surface px-3.5 py-1 font-mono text-xs font-medium text-foreground-muted">
              Why Choose Little Steps
            </span>
            <h2 className="mt-4 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
              Warmth on the surface, engineering discipline underneath.
            </h2>
            <p className="mt-4 text-base leading-relaxed text-foreground-muted">
              Families deserve clarity before booking a single hour, while educators deserve
              tools that keep physical classroom ratios accurate at every hour of the day.
            </p>

            <div className="mt-8 rounded-3xl border border-foreground/10 bg-surface/80 p-5">
              <p className="font-mono text-[11px] font-semibold text-foreground-muted uppercase">
                Foundational Design Principle
              </p>
              <p className="mt-2 font-serif text-lg italic leading-snug text-foreground">
                “Calm interfaces should make complex 24×7 scheduling feel effortless.”
              </p>
            </div>
          </div>

          {/* Right Editorial Horizontal Ribbon List (distinct visual rhythm vs grids) */}
          <div className="divide-y divide-foreground/10 border-t border-b border-foreground/10 lg:col-span-8">
            {WHY_PILLARS.map((pillar, idx) => {
              const tone = TONE_STYLES[pillar.accentTone];
              return (
                <article
                  key={pillar.id}
                  className="why-ribbon-row grid gap-5 py-8 sm:grid-cols-12 sm:items-start sm:py-10"
                >
                  <div className="flex items-center gap-3.5 sm:col-span-4">
                    <div
                      className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${tone.badge}`}
                    >
                      <PillarIcon id={pillar.id} />
                    </div>
                    <div>
                      <span className="block font-mono text-[11px] font-semibold text-foreground-muted">
                        0{idx + 1}
                      </span>
                      <span
                        className={`mt-0.5 inline-block rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold ${tone.badge}`}
                      >
                        {pillar.eyebrow}
                      </span>
                    </div>
                  </div>

                  <div className="sm:col-span-8">
                    <h3 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                      {pillar.title}
                    </h3>
                    <p className="mt-2.5 text-sm leading-relaxed text-foreground-muted sm:text-base">
                      {pillar.description}
                    </p>
                    <ul className="mt-4 flex flex-wrap gap-2">
                      {pillar.detailPoints.map((point) => (
                        <li
                          key={point}
                          className="inline-flex items-center gap-2 rounded-full border border-foreground/10 bg-surface px-3 py-1 text-xs font-medium text-foreground"
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} aria-hidden="true" />
                          {point}
                        </li>
                      ))}
                    </ul>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
