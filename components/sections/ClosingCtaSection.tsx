"use client";

import { useSmoothScroll } from "@/components/providers/SmoothScrollProvider";

export function ClosingCtaSection() {
  const { scrollToTarget } = useSmoothScroll();

  return (
    <section className="bg-background py-16 sm:py-20">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
        <div className="bg-pastel-mesh relative overflow-hidden rounded-[2rem] border border-foreground/10 px-6 py-12 text-center shadow-[0_24px_65px_-34px_rgba(29,35,50,0.22)] sm:px-12 sm:py-16">
          <span className="inline-flex items-center gap-2 rounded-full border border-foreground/10 bg-background/90 px-3.5 py-1 font-mono text-xs font-medium text-foreground-muted">
            Early Platform Preview
          </span>

          <h2 className="mx-auto mt-5 max-w-2xl text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            Thoughtful childcare coordination,{" "}
            <span className="font-serif font-medium italic text-[#C95B34]">day and night.</span>
          </h2>

          <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-foreground-muted">
            We are crafting a calmer way for working parents and verified daycare centres to
            coordinate hourly, full-day, overnight, and monthly care.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3.5">
            <button
              type="button"
              onClick={() => scrollToTarget("#top", 0)}
              className="inline-flex items-center gap-2 rounded-full bg-foreground px-6 py-3 text-sm font-semibold text-background shadow-sm transition hover:bg-foreground/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
            >
              Return to 3D Campus
            </button>
            <button
              type="button"
              onClick={() => scrollToTarget("#daycare-preview", -88)}
              className="inline-flex items-center gap-2 rounded-full border border-foreground/15 bg-background/90 px-6 py-3 text-sm font-semibold text-foreground transition hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
            >
              Explore Filter Preview
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
