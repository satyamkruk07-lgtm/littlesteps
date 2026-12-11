"use client";

import { useSmoothScroll } from "@/components/providers/SmoothScrollProvider";

export function ClosingCtaSection() {
  const { scrollToTarget } = useSmoothScroll();

  return (
    <section
      id="discover-campus"
      aria-labelledby="discover-campus-heading"
      className="pointer-events-none relative flex min-h-[96svh] flex-col justify-end pt-[42svh] pb-16 sm:pt-[48svh] sm:pb-24"
    >
      <div className="mx-auto w-full max-w-[1440px] px-4 sm:px-6 md:pr-20 lg:px-10 lg:pr-24">
        <div className="pointer-events-auto relative mx-auto max-w-3xl overflow-hidden rounded-[2rem] border border-foreground/12 bg-[#FFFDF9]/84 px-6 py-10 text-center shadow-[0_24px_65px_-34px_rgba(29,35,50,0.24)] backdrop-blur-xl sm:px-12 sm:py-12">
          <span className="inline-flex items-center gap-2 rounded-full border border-foreground/10 bg-background/90 px-3.5 py-1 font-mono text-xs font-medium text-foreground-muted">
            07 · Discover Little Steps
          </span>

          <h2
            id="discover-campus-heading"
            className="mx-auto mt-4 max-w-2xl text-3xl font-bold tracking-tight text-foreground sm:text-4xl"
          >
            Thoughtful childcare coordination,{" "}
            <span className="font-serif font-medium italic text-[#C95B34]">
              day and night.
            </span>
          </h2>

          <p className="mx-auto mt-3.5 max-w-xl text-sm leading-relaxed text-foreground-muted sm:text-base">
            Return across the complete campus overview, explore sample mode and age filters, or step
            back into any room inside the pavilion.
          </p>

          <div className="mt-7 flex flex-wrap items-center justify-center gap-3.5">
            <button
              type="button"
              onClick={() => scrollToTarget("#explore-interior", -84)}
              className="inline-flex items-center gap-2 rounded-full bg-foreground px-6 py-3 text-sm font-semibold text-background shadow-sm transition hover:bg-foreground/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
            >
              Tour Interior Again
            </button>
            <button
              type="button"
              onClick={() => scrollToTarget("#daycare-preview", -88)}
              className="inline-flex items-center gap-2 rounded-full border border-foreground/15 bg-background/85 px-6 py-3 text-sm font-semibold text-foreground transition hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
            >
              Explore Filter Preview
            </button>
            <button
              type="button"
              onClick={() => scrollToTarget(0, 0)}
              className="inline-flex items-center gap-2 rounded-full border border-foreground/12 bg-surface/85 px-5 py-3 text-sm font-medium text-foreground-muted transition hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
            >
              Back to Top ↑
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
