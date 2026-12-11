"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BrandLogoMark } from "@/components/layout/BrandLogoMark";
import { HOMEPAGE_NAV_ITEMS } from "@/lib/data/homepage";
import { useExperienceUiState } from "@/lib/experience/experience-store";
import { useSmoothScroll } from "@/components/providers/SmoothScrollProvider";

export { BrandLogoMark };

export function Navbar() {
  const { scrollToTarget } = useSmoothScroll();
  const uiState = useExperienceUiState();
  const [scrolled, setScrolled] = useState(false);
  const [observedActiveId, setObservedActiveId] = useState<string>("");
  const [mobileOpen, setMobileOpen] = useState(false);

  const isDusk = uiState.tone === "dusk";

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 24);
    };

    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") {
      return;
    }

    const sections = HOMEPAGE_NAV_ITEMS.map((item) =>
      document.getElementById(item.id),
    ).filter((el): el is HTMLElement => el !== null);

    if (sections.length === 0) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);

        if (visible[0]) {
          setObservedActiveId(visible[0].target.id);
        }
      },
      { rootMargin: "-20% 0px -55% 0px", threshold: [0.08, 0.3] },
    );

    sections.forEach((sec) => observer.observe(sec));
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!mobileOpen) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

  const activeId = uiState.activeSectionId || observedActiveId;

  const handleNavigate = (href: string, id?: string) => {
    setMobileOpen(false);
    if (id) {
      setObservedActiveId(id);
    }
    scrollToTarget(href, href === "#top" ? 0 : -88);
  };

  const glassPillTone = isDusk
    ? scrolled
      ? "border-white/20 bg-[#101829]/48 text-[#FFFDF9] shadow-[0_14px_34px_-22px_rgba(0,0,0,0.65)]"
      : "border-white/16 bg-[#101829]/32 text-[#FFFDF9] shadow-[0_10px_28px_-20px_rgba(0,0,0,0.45)]"
    : scrolled
      ? "border-foreground/12 bg-[#FFFDF9]/52 text-foreground shadow-[0_14px_34px_-22px_rgba(29,35,50,0.28)]"
      : "border-foreground/10 bg-[#FFFDF9]/30 text-foreground shadow-[0_8px_24px_-18px_rgba(29,35,50,0.18)]";

  const logoMutedClass = isDusk
    ? "text-[#D9E2F2]"
    : "text-foreground-muted";

  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-50 w-full">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3 px-4 pt-3 sm:px-6 lg:px-10 lg:pt-4">
        <a
          href="#top"
          onClick={(event) => {
            event.preventDefault();
            handleNavigate("#top", "chapter-01-welcome");
          }}
          className={`pointer-events-auto group inline-flex items-center gap-2.5 rounded-full border py-1.5 pl-1.5 pr-4 backdrop-blur-md transition-all duration-300 focus-visible:outline-2 focus-visible:outline-offset-2 ${
            isDusk
              ? "focus-visible:outline-[#FFFDF9]"
              : "focus-visible:outline-foreground"
          } ${glassPillTone}`}
        >
          <BrandLogoMark />
          <div className="flex flex-col leading-tight">
            <span className="text-sm font-bold tracking-tight sm:text-[15px]">
              Little Steps
            </span>
            <span
              className={`font-mono text-[9px] font-medium tracking-wider uppercase transition-colors duration-300 ${logoMutedClass}`}
            >
              24×7 Childcare
            </span>
          </div>
        </a>

        {/* Floating Desktop Glassmorphic Navigation */}
        <nav
          aria-label="Primary navigation"
          className={`pointer-events-auto hidden items-center gap-1 rounded-full border px-1.5 py-1.5 backdrop-blur-md transition-all duration-300 lg:flex ${glassPillTone}`}
        >
          {HOMEPAGE_NAV_ITEMS.map((item) => {
            const isActive =
              activeId === item.id ||
              (item.id === "why-little-steps" && activeId === "about");

            return (
              <a
                key={item.id}
                href={item.href}
                onClick={(event) => {
                  event.preventDefault();
                  handleNavigate(item.href, item.id);
                }}
                aria-current={isActive ? "location" : undefined}
                className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 ${
                  isDusk
                    ? isActive
                      ? "bg-[#FFFDF9]/92 text-[#1D2332] shadow-2xs focus-visible:outline-[#FFFDF9]"
                      : "text-[#EEF3FA]/88 hover:bg-white/14 hover:text-[#FFFDF9] focus-visible:outline-[#FFFDF9]"
                    : isActive
                      ? "bg-[#1D2332]/90 text-[#FFFDF9] shadow-2xs focus-visible:outline-foreground"
                      : "text-foreground/82 hover:bg-[#FFFDF9]/75 hover:text-foreground focus-visible:outline-foreground"
                }`}
              >
                {item.label}
              </a>
            );
          })}
        </nav>

        <div className="hidden items-center gap-2 lg:flex">
          <Link
            href="/login"
            className={`pointer-events-auto inline-flex items-center rounded-full border px-4 py-2.5 text-sm font-medium backdrop-blur-md transition-all duration-300 focus-visible:outline-2 focus-visible:outline-offset-2 ${glassPillTone} ${
              isDusk
                ? "hover:bg-white/15 focus-visible:outline-[#FFFDF9]"
                : "hover:bg-[#FFFDF9]/80 focus-visible:outline-foreground"
            }`}
          >
            Sign In
          </Link>
          <a
            href="#daycare-preview"
            onClick={(event) => {
              event.preventDefault();
              handleNavigate("#daycare-preview", "daycare-preview");
            }}
            className={`pointer-events-auto inline-flex items-center gap-2 rounded-full border px-5 py-2.5 text-sm font-semibold shadow-sm backdrop-blur-md transition-all duration-300 focus-visible:outline-2 focus-visible:outline-offset-2 ${
              isDusk
                ? "border-white/25 bg-[#FFFDF9]/95 text-[#1D2332] hover:bg-white focus-visible:outline-[#FFFDF9]"
                : "border-foreground/15 bg-[#1D2332]/90 text-[#FFFDF9] hover:bg-[#1D2332] focus-visible:outline-foreground"
            }`}
          >
            Explore Discovery
          </a>
        </div>

        {/* Mobile menu trigger */}
        <button
          type="button"
          className={`pointer-events-auto inline-flex h-11 w-11 items-center justify-center rounded-full border backdrop-blur-md transition-all duration-300 focus-visible:outline-2 focus-visible:outline-offset-2 lg:hidden ${glassPillTone} ${
            isDusk
              ? "focus-visible:outline-[#FFFDF9]"
              : "focus-visible:outline-foreground"
          }`}
          aria-expanded={mobileOpen}
          aria-controls="mobile-navigation-drawer"
          aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
          onClick={() => setMobileOpen((prev) => !prev)}
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            {mobileOpen ? (
              <>
                <path d="M18 6 6 18" />
                <path d="m6 6 12 12" />
              </>
            ) : (
              <>
                <path d="M4 7h16" />
                <path d="M4 12h16" />
                <path d="M4 17h12" />
              </>
            )}
          </svg>
        </button>
      </div>

      {/* Floating Mobile Glassmorphic Drawer */}
      {mobileOpen ? (
        <div
          id="mobile-navigation-drawer"
          className={`pointer-events-auto mx-4 mt-2.5 rounded-3xl border px-4 pt-3 pb-5 shadow-xl backdrop-blur-xl transition-colors duration-300 sm:mx-6 lg:hidden ${
            isDusk
              ? "border-white/18 bg-[#121B2E]/88 text-[#FFFDF9]"
              : "border-foreground/12 bg-[#FFFDF9]/86 text-foreground"
          }`}
        >
          <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
            {HOMEPAGE_NAV_ITEMS.map((item) => {
              const isActive =
                activeId === item.id ||
                (item.id === "why-little-steps" && activeId === "about");

              return (
                <a
                  key={item.id}
                  href={item.href}
                  onClick={(event) => {
                    event.preventDefault();
                    handleNavigate(item.href, item.id);
                  }}
                  aria-current={isActive ? "location" : undefined}
                  className={`rounded-2xl px-3.5 py-2.5 text-base font-medium transition ${
                    isDusk
                      ? isActive
                        ? "bg-white/18 text-[#FFFDF9]"
                        : "text-[#DFE6F4] hover:bg-white/10 hover:text-[#FFFDF9]"
                      : isActive
                        ? "bg-surface text-foreground"
                        : "text-foreground-muted hover:bg-surface/80 hover:text-foreground"
                  }`}
                >
                  {item.label}
                </a>
              );
            })}
          </nav>

          <div
            className={`mt-3.5 flex flex-col gap-2.5 border-t pt-3.5 ${
              isDusk ? "border-white/12" : "border-foreground/10"
            }`}
          >
            <div className="grid grid-cols-2 gap-2">
              <Link
                href="/login"
                onClick={() => setMobileOpen(false)}
                className={`flex items-center justify-center rounded-full border px-4 py-2.5 text-sm font-semibold ${
                  isDusk
                    ? "border-white/20 bg-white/10 text-[#FFFDF9]"
                    : "border-foreground/15 bg-background text-foreground"
                }`}
              >
                Sign In
              </Link>
              <Link
                href="/signup"
                onClick={() => setMobileOpen(false)}
                className={`flex items-center justify-center rounded-full border px-4 py-2.5 text-sm font-semibold ${
                  isDusk
                    ? "border-white/20 bg-white/10 text-[#FFFDF9]"
                    : "border-foreground/15 bg-surface text-foreground"
                }`}
              >
                Register
              </Link>
            </div>
            <a
              href="#daycare-preview"
              onClick={(event) => {
                event.preventDefault();
                handleNavigate("#daycare-preview", "daycare-preview");
              }}
              className={`flex w-full items-center justify-center rounded-full px-4 py-2.5 text-sm font-semibold ${
                isDusk
                  ? "bg-[#FFFDF9] text-[#1D2332]"
                  : "bg-foreground text-background"
              }`}
            >
              Explore Discovery
            </a>
            <span
              className={`text-center font-mono text-[11px] ${
                isDusk ? "text-[#CBD5E8]" : "text-foreground-muted"
              }`}
            >
              24×7 Childcare Platform · Public Preview
            </span>
          </div>
        </div>
      ) : null}
    </header>
  );
}
