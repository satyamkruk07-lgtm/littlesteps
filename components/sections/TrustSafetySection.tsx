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
    SAFETY_SAFEGUARDS.find((item) => item.id === selectedId) ?? SAFETY_SAFEGUARDS[0];
  const activeTone = TONE_STYLES[activeSafeguard.accentTone];

  useGSAP(
    () => {
      if (prefersReducedMotion) {
        return;
      }

      gsap.from(".trust-reveal", {
        y: 22,
        opacity: 0,
        duration: 0.65,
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
    { scope: sectionRef, dependencies: [prefersReducedMotion], revertOnUpdate: true },
  );

  return (
    <section
      id="trust-safety"
      ref={sectionRef}
      className="border-b border-foreground/8 bg-surface/55 py-20 sm:py-24 lg:py-28"
    >
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
        <div className="trust-reveal flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-foreground/10 bg-background px-3.5 py-1 font-mono text-xs font-medium text-foreground-muted">
              Trust &amp; Safety Architecture
            </span>
            <h2 className="mt-4 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
              Child safety and family privacy enforced in the architecture
            </h2>
            <p className="mt-3 text-base leading-relaxed text-foreground-muted">
              Instead of treating safety as fine print, Little Steps bakes document gating,
              minimal child profiles, contact masking, and room ceilings directly into platform
              rules.
            </p>
          </div>
        </div>

        {/* 4-Stage Safeguard Pipeline Ribbon */}
        <ol className="trust-reveal mt-10 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {PIPELINE_STAGES.map((stage, idx) => (
            <li
              key={stage}
              className="flex items-center justify-between rounded-2xl border border-foreground/10 bg-background/90 px-4 py-3 font-mono text-xs font-medium text-foreground shadow-2xs"
            >
              <span>{stage}</span>
              {idx < PIPELINE_STAGES.length - 1 ? (
                <span aria-hidden="true" className="hidden text-foreground-muted lg:inline">
                  →
                </span>
              ) : (
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full bg-mint-accent"
                />
              )}
            </li>
          ))}
        </ol>

        <div className="trust-reveal mt-8 grid gap-8 lg:grid-cols-12 lg:items-start">
          {/* Selectable Safeguard List */}
          <div
            role="tablist"
            aria-label="Trust and safety architecture safeguards"
            className="flex flex-col gap-3 lg:col-span-5"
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
                  className={`flex flex-col items-start rounded-2xl border p-4 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground sm:p-5 ${
                    selected
                      ? `${tone.surface} ring-2 ${tone.ring} shadow-sm`
                      : "border-foreground/10 bg-background/85 hover:bg-background"
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="text-base font-bold text-foreground">{item.tabTitle}</span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold ${tone.badge}`}
                    >
                      {item.shortTag}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-foreground-muted">
                    {item.headline}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Active Safeguard Details */}
          <div
            role="tabpanel"
            aria-label={activeSafeguard.tabTitle}
            className={`rounded-3xl border p-6 shadow-[0_18px_50px_-30px_rgba(29,35,50,0.22)] sm:p-8 lg:col-span-7 ${activeTone.surface}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span
                className={`inline-flex items-center gap-2 rounded-full px-3 py-1 font-mono text-xs font-semibold ${activeTone.badge}`}
              >
                <span className={`h-2 w-2 rounded-full ${activeTone.dot}`} aria-hidden="true" />
                {activeSafeguard.shortTag}
              </span>
              <span className="font-mono text-xs text-foreground-muted">
                Platform Safeguard Standard
              </span>
            </div>

            <h3 className="mt-5 text-2xl font-bold tracking-tight text-foreground">
              {activeSafeguard.headline}
            </h3>
            <p className="mt-3 text-base leading-relaxed text-foreground-muted">
              {activeSafeguard.description}
            </p>

            <div className="mt-7 rounded-2xl border border-foreground/10 bg-background/92 p-5">
              <p className="font-mono text-xs font-semibold text-foreground uppercase">
                How this protects families &amp; centres
              </p>
              <ul className="mt-3.5 space-y-3">
                {activeSafeguard.guarantees.map((guarantee) => (
                  <li key={guarantee} className="flex items-start gap-3 text-sm text-foreground">
                    <span
                      aria-hidden="true"
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${activeTone.badge}`}
                    >
                      <svg
                        width="12"
                        height="12"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.6"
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
