"use client";

import { useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import { JOURNEY_FLOWS } from "@/lib/data/homepage";
import { TONE_STYLES } from "@/lib/ui/tones";
import { useReducedMotion } from "@/hooks/use-reduced-motion";

if (typeof window !== "undefined") {
  gsap.registerPlugin(ScrollTrigger, useGSAP);
}

export function HowItWorksSection() {
  const sectionRef = useRef<HTMLElement>(null);
  const progressBarRef = useRef<HTMLDivElement>(null);
  const [audience, setAudience] = useState<"parents" | "providers">("parents");
  const prefersReducedMotion = useReducedMotion();

  const flow = JOURNEY_FLOWS[audience];

  useGSAP(
    () => {
      if (prefersReducedMotion) {
        return;
      }

      gsap.from(".journey-step-node", {
        y: 22,
        opacity: 0,
        duration: 0.6,
        stagger: 0.12,
        ease: "power2.out",
        clearProps: "transform,opacity",
        scrollTrigger: {
          trigger: sectionRef.current,
          start: "top 76%",
          once: true,
        },
      });

      if (progressBarRef.current) {
        gsap.fromTo(
          progressBarRef.current,
          { scaleX: 0 },
          {
            scaleX: 1,
            duration: 0.9,
            ease: "power2.out",
            transformOrigin: "left center",
            scrollTrigger: {
              trigger: sectionRef.current,
              start: "top 72%",
              once: true,
            },
          },
        );
      }
    },
    { scope: sectionRef, dependencies: [prefersReducedMotion, audience], revertOnUpdate: true },
  );

  return (
    <section
      id="how-it-works"
      ref={sectionRef}
      className="border-b border-foreground/8 bg-background py-20 sm:py-24 lg:py-28"
    >
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-foreground/10 bg-surface px-3.5 py-1 font-mono text-xs font-medium text-foreground-muted">
              How It Works
            </span>
            <h2 className="mt-4 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
              {flow.headline}
            </h2>
            <p className="mt-3 text-base leading-relaxed text-foreground-muted">
              {flow.subtitle}
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Choose platform journey"
            className="inline-flex w-fit rounded-full border border-foreground/10 bg-surface p-1.5 shadow-2xs"
          >
            {(["parents", "providers"] as const).map((key) => {
              const selected = audience === key;
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setAudience(key)}
                  className={`rounded-full px-4 py-2 text-xs font-semibold transition sm:text-sm ${
                    selected
                      ? "bg-foreground text-background shadow-xs"
                      : "text-foreground-muted hover:text-foreground"
                  }`}
                >
                  {JOURNEY_FLOWS[key].tabLabel}
                </button>
              );
            })}
          </div>
        </div>

        {/* Continuous Architectural Timeline Container */}
        <div className="relative mt-14 rounded-[2rem] border border-foreground/10 bg-surface/55 p-6 sm:p-10">
          {/* Desktop Connecting Pathway Line */}
          <div
            className="pointer-events-none absolute top-[4.55rem] right-16 left-16 hidden h-0.5 overflow-hidden rounded-full bg-foreground/10 md:block"
            aria-hidden="true"
          >
            <div
              ref={progressBarRef}
              className="h-full w-full bg-gradient-to-r from-[#E07A5F] via-[#3D8B6F] to-[#3B76AD]"
            />
          </div>

          <ol className="relative grid gap-10 md:grid-cols-3 md:gap-8">
            {flow.steps.map((step) => {
              const tone = TONE_STYLES[step.accentTone];
              return (
                <li
                  key={`${audience}-${step.stepNumber}`}
                  className="journey-step-node relative flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between gap-3">
                      <span
                        className={`relative z-10 inline-flex h-14 w-14 items-center justify-center rounded-full border-4 border-[#FFFDF9] font-serif text-xl font-semibold shadow-sm ${tone.badge}`}
                      >
                        {step.stepNumber}
                      </span>
                      <span
                        className={`rounded-full px-3 py-1 font-mono text-[11px] font-medium ${tone.badge}`}
                      >
                        {step.highlight}
                      </span>
                    </div>

                    <h3 className="mt-6 text-xl font-bold tracking-tight text-foreground">
                      {step.title}
                    </h3>
                    <p className="mt-2.5 text-sm leading-relaxed text-foreground-muted sm:text-base">
                      {step.description}
                    </p>
                  </div>

                  <div className="mt-6 flex items-center gap-2 border-t border-foreground/8 pt-4 font-mono text-xs text-foreground-muted">
                    <span className={`h-2 w-2 rounded-full ${tone.dot}`} aria-hidden="true" />
                    <span>Stage {step.stepNumber}</span>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </section>
  );
}
