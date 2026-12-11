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
        y: 20,
        opacity: 0,
        duration: 0.55,
        stagger: 0.1,
        ease: "power2.out",
        clearProps: "transform,opacity",
        scrollTrigger: {
          trigger: sectionRef.current,
          start: "top 78%",
          once: true,
        },
      });

      if (progressBarRef.current) {
        gsap.fromTo(
          progressBarRef.current,
          { scaleY: 0 },
          {
            scaleY: 1,
            duration: 0.85,
            ease: "power2.out",
            transformOrigin: "top center",
            scrollTrigger: {
              trigger: sectionRef.current,
              start: "top 72%",
              once: true,
            },
          },
        );
      }
    },
    {
      scope: sectionRef,
      dependencies: [prefersReducedMotion, audience],
      revertOnUpdate: true,
    },
  );

  return (
    <section
      id="how-it-works"
      ref={sectionRef}
      className="pointer-events-none relative flex min-h-[100svh] items-center pt-[38svh] pb-28 sm:pb-24 md:pt-28 md:pb-24"
    >
      <div className="mx-auto grid w-full max-w-[1440px] gap-8 px-4 sm:px-6 md:pr-20 lg:grid-cols-12 lg:items-center lg:px-10 lg:pr-24">
        {/* Left Open Architectural Viewport: Shifted 3D Campus Lives Here */}
        <div className="hidden lg:col-span-5 lg:flex lg:min-h-[420px] lg:items-end xl:col-span-6">
          <span className="rounded-full border border-foreground/10 bg-[#FFFDF9]/72 px-4 py-1.5 font-mono text-[11px] font-medium text-foreground-muted shadow-2xs backdrop-blur-md">
            02 · Architectural Wing Left · Real-Time Coordination
          </span>
        </div>

        {/* Right Editorial Content Split Panel */}
        <div className="pointer-events-auto rounded-[2rem] border border-foreground/12 bg-[#FFFDF9]/82 p-6 shadow-[0_24px_65px_-34px_rgba(29,35,50,0.22)] backdrop-blur-xl sm:p-8 lg:col-span-7 xl:col-span-6">
          <div className="flex flex-col gap-5">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-foreground/10 bg-surface/90 px-3.5 py-1 font-mono text-xs font-medium text-foreground-muted">
                02 · How It Works
              </span>
              <h2 className="mt-3.5 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
                {flow.headline}
              </h2>
              <p className="mt-2.5 text-sm leading-relaxed text-foreground-muted sm:text-base">
                {flow.subtitle}
              </p>
            </div>

            <div
              role="tablist"
              aria-label="Choose platform journey"
              className="inline-flex w-fit rounded-full border border-foreground/10 bg-surface/90 p-1 shadow-2xs"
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

          {/* Vertical Connected Timeline inside Right Split */}
          <div className="relative mt-7 pl-4 sm:pl-5">
            <div
              className="pointer-events-none absolute top-4 bottom-4 left-4 w-0.5 overflow-hidden rounded-full bg-foreground/12 sm:left-5"
              aria-hidden="true"
            >
              <div
                ref={progressBarRef}
                className="h-full w-full bg-gradient-to-b from-[#E07A5F] via-[#3D8B6F] to-[#3B76AD]"
              />
            </div>

            <div className="space-y-4">
              {flow.steps.map((step) => {
                const tone = TONE_STYLES[step.accentTone];
                return (
                  <article
                    key={`${audience}-${step.stepNumber}`}
                    className="journey-step-node relative ml-5 flex flex-col justify-between rounded-2xl border border-foreground/10 bg-background/88 p-4 shadow-2xs backdrop-blur-xs transition hover:-translate-y-0.5 hover:shadow-sm sm:p-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-2 rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold ${tone.badge}`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} aria-hidden="true" />
                        Step {step.stepNumber}
                      </span>
                      <span className="font-mono text-[11px] font-medium text-foreground-muted">
                        {step.highlight}
                      </span>
                    </div>
                    <h3 className="mt-2.5 text-lg font-bold tracking-tight text-foreground">
                      {step.title}
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-foreground-muted sm:text-sm">
                      {step.description}
                    </p>
                  </article>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
