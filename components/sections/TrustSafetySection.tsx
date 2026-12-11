"use client";

import { useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import { SAFETY_SAFEGUARDS } from "@/lib/data/homepage";
import { TONE_STYLES } from "@/lib/ui/tones";
import { useReducedMotion } from "@/hooks/use-reduced-motion";

if (typeof window !== "undefined") {
  gsap.registerPlugin(ScrollTrigger, useGSAP);
}

const PIPELINE_STAGES = [
  "01 Private Credential Vault",
  "02 Mandatory Admin Verification",
  "03 Contact & Child Isolation",
  "04 Unified Room Capacity Locks",
];

export function TrustSafetySection() {
  const sectionRef = useRef<HTMLElement>(null);
  const [selectedId, setSelectedId] = useState(SAFETY_SAFEGUARDS[0].id);
  const prefersReducedMotion = useReducedMotion();

  const activeSafeguard =
    SAFETY_SAFEGUARDS.find((item) => item.id === selectedId) ??
    SAFETY_SAFEGUARDS[0];
  const activeTone = TONE_STYLES[activeSafeguard.accentTone];

  useGSAP(
    () => {
      if (prefersReducedMotion) {
        return;
      }

      gsap.from(".trust-reveal", {
        y: 22,
        opacity: 0,
        duration: 0.6,
        stagger: 0.1,
        ease: "power2.out",
        clearProps: "transform,opacity",
        scrollTrigger: {
          trigger: sectionRef.current,
          start: "top 78%",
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
      id="trust-safety"
      ref={sectionRef}
      className="pointer-events-none relative flex min-h-[100svh] items-center pt-[40svh] pb-16 sm:pb-24 md:pt-28"
    >
      <div className="mx-auto grid w-full max-w-[1440px] gap-8 px-4 sm:px-6 md:pr-20 lg:grid-cols-12 lg:items-center lg:px-10 lg:pr-24">
        {/* Left Open Architectural Viewport: Warm Organized Interior Close-Up */}
        <div className="hidden lg:col-span-5 lg:flex lg:min-h-[400px] lg:items-end">
          <span className="rounded-full border border-white/18 bg-[#101829]/65 px-4 py-1.5 font-mono text-[11px] font-medium text-[#FCE1C6] shadow-2xs backdrop-blur-md">
            06 · Interior Sanctuary Close-Up · Structured Care
          </span>
        </div>

        {/* Right Dusk-Themed Safeguards Architectural Panel */}
        <div className="pointer-events-auto rounded-[2rem] border border-white/14 bg-[#101829]/78 p-6 text-[#FFFDF9] shadow-[0_24px_75px_-34px_rgba(0,0,0,0.7)] backdrop-blur-xl sm:p-8 lg:col-span-7">
          <div className="trust-reveal">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/18 bg-white/10 px-3.5 py-1 font-mono text-xs font-medium text-[#FCE1C6]">
              06 · Trust &amp; Safety Architecture
            </span>
            <h2 className="mt-4 text-3xl font-bold tracking-tight text-[#FFFDF9] sm:text-4xl">
              Child safety and family privacy{" "}
              <span className="font-serif font-medium italic text-[#F8C697]">
                enforced by design.
              </span>
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#D7E0F0] sm:text-base">
              Little Steps builds credential verification, minimal child profiles, masked parent
              contact, and room slot ceilings directly into core database workflows.
            </p>
          </div>

          <ol className="trust-reveal mt-6 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {PIPELINE_STAGES.map((stage) => (
              <li
                key={stage}
                className="flex items-center justify-between rounded-xl border border-white/12 bg-white/6 px-3.5 py-2.5 font-mono text-[11px] font-medium text-[#EEF3FA]"
              >
                <span>{stage}</span>
                <span className="h-2 w-2 shrink-0 rounded-full bg-mint-accent" aria-hidden="true" />
              </li>
            ))}
          </ol>

          <div className="trust-reveal mt-6 grid gap-4 md:grid-cols-12 md:items-start">
            <div
              role="tablist"
              aria-label="Trust and safety architecture safeguards"
              className="flex flex-col gap-2 md:col-span-5"
            >
              {SAFETY_SAFEGUARDS.map((item) => {
                const selected = item.id === selectedId;
                const tone = TONE_STYLES[item.accentTone];
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setSelectedId(item.id)}
                    className={`flex flex-col items-start rounded-2xl border p-3.5 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
                      selected
                        ? "border-white/25 bg-white/16 text-[#FFFDF9] shadow-sm"
                        : "border-white/10 bg-white/5 text-[#D7E0F0] hover:bg-white/10"
                    }`}
                  >
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${tone.badge}`}
                    >
                      {item.shortTag}
                    </span>
                    <span className="mt-1.5 text-sm font-bold text-[#FFFDF9]">
                      {item.tabTitle}
                    </span>
                  </button>
                );
              })}
            </div>

            <div
              role="tabpanel"
              aria-label={activeSafeguard.tabTitle}
              className="rounded-2xl border border-white/14 bg-[#0B1220]/75 p-5 md:col-span-7"
            >
              <span
                className={`inline-flex items-center gap-2 rounded-full px-3 py-1 font-mono text-[11px] font-semibold ${activeTone.badge}`}
              >
                <span className={`h-2 w-2 rounded-full ${activeTone.dot}`} aria-hidden="true" />
                {activeSafeguard.shortTag}
              </span>

              <h3 className="mt-3.5 text-lg font-bold tracking-tight text-[#FFFDF9] sm:text-xl">
                {activeSafeguard.headline}
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-[#D7E0F0] sm:text-sm">
                {activeSafeguard.description}
              </p>

              <ul className="mt-4 space-y-2 border-t border-white/12 pt-4">
                {activeSafeguard.guarantees.map((guarantee) => (
                  <li
                    key={guarantee}
                    className="flex items-start gap-2.5 text-xs text-[#EEF3FA] sm:text-sm"
                  >
                    <span
                      aria-hidden="true"
                      className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${activeTone.badge}`}
                    >
                      <svg
                        width="10"
                        height="10"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="m5 12 5 5L20 7" />
                      </svg>
                    </span>
                    <span className="leading-relaxed">{guarantee}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
