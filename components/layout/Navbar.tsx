"use client";

import { useEffect, useState } from "react";
import { HOMEPAGE_NAV_ITEMS } from "@/lib/data/homepage";
import { useSmoothScroll } from "@/components/providers/SmoothScrollProvider";

export function BrandLogoMark() {
  return (
    <svg
      width="34"
      height="34"
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="36" height="36" rx="12" fill="#FFF3EB" />
      <rect x="7" y="20" width="9" height="9" rx="3" fill="#B8E0D2" />
      <rect x="14" y="13" width="9" height="16" rx="3" fill="#F4A588" />
      <circle cx="24" cy="11" r="4.5" fill="#FBE18D" />
    </svg>
  );
}

export function Navbar() {
  const { scrollToTarget } = useSmoothScroll();
  const [scrolled, setScrolled] = useState(false);
  const [activeId, setActiveId] = useState<string>("");
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 18);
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
          setActiveId(visible[0].target.id);
        }
      },
      { rootMargin: "-25% 0px -55% 0px", threshold: [0.1, 0.4] },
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

  const handleNavigate = (href: string, id?: string) => {
    setMobileOpen(false);
    if (id) {
      setActiveId(id);
    }
    scrollToTarget(href, -88);
  };

  return (
    <header
      className={`sticky top-0 z-50 w-full transition-all duration-300 ${
        scrolled
          ? "border-b border-foreground/10 bg-[#FFFDF9]/92 shadow-[0_12px_34px_-24px_rgba(29,35,50,0.28)] backdrop-blur-xl"
          : "bg-[#FFFDF9]/78 backdrop-blur-md"
      }`}
    >
      <div className="mx-auto flex h-18 max-w-[1440px] items-center justify-between px-4 sm:px-6 lg:px-10">
        <a
          href="#top"
          onClick={(event) => {
            event.preventDefault();
            handleNavigate("#top", "");
          }}
          className="group inline-flex items-center gap-2.5 rounded-xl py-1 pr-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
        >
          <BrandLogoMark />
          <div className="flex flex-col leading-tight">
            <span className="text-base font-bold tracking-tight text-foreground">
              Little Steps
            </span>
            <span className="font-mono text-[10px] font-medium tracking-wider text-foreground-muted uppercase">
              24×7 Childcare
            </span>
          </div>
        </a>

        {/* Desktop navigation */}
        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-1 rounded-full border border-foreground/8 bg-background/70 px-1.5 py-1 shadow-2xs backdrop-blur-xs lg:flex"
        >
          {HOMEPAGE_NAV_ITEMS.map((item) => {
            const isActive = activeId === item.id;
            return (
              <a
                key={item.id}
                href={item.href}
                onClick={(event) => {
                  event.preventDefault();
                  handleNavigate(item.href, item.id);
                }}
                aria-current={isActive ? "location" : undefined}
                className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground ${
                  isActive
                    ? "bg-surface text-foreground shadow-2xs"
                    : "text-foreground-muted hover:bg-surface/65 hover:text-foreground"
                }`}
              >
                {item.label}
              </a>
            );
          })}
        </nav>

        <div className="hidden items-center lg:flex">
          <a
            href="#daycare-preview"
            onClick={(event) => {
              event.preventDefault();
              handleNavigate("#daycare-preview", "daycare-preview");
            }}
            className="inline-flex items-center gap-2 rounded-full bg-foreground px-5 py-2.5 text-sm font-semibold text-background shadow-sm transition hover:bg-foreground/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
          >
            Explore Discovery
          </a>
        </div>

        {/* Mobile menu trigger */}
        <button
          type="button"
          className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-foreground/15 bg-background text-foreground transition hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground lg:hidden"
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

      {/* Mobile navigation drawer */}
      {mobileOpen ? (
        <div
          id="mobile-navigation-drawer"
          className="border-t border-foreground/10 bg-[#FFFDF9]/98 px-4 pt-3 pb-6 shadow-lg backdrop-blur-xl lg:hidden"
        >
          <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
            {HOMEPAGE_NAV_ITEMS.map((item) => {
              const isActive = activeId === item.id;
              return (
                <a
                  key={item.id}
                  href={item.href}
                  onClick={(event) => {
                    event.preventDefault();
                    handleNavigate(item.href, item.id);
                  }}
                  aria-current={isActive ? "location" : undefined}
                  className={`rounded-xl px-3.5 py-2.5 text-base font-medium transition ${
                    isActive
                      ? "bg-surface text-foreground"
                      : "text-foreground-muted hover:bg-surface hover:text-foreground"
                  }`}
                >
                  {item.label}
                </a>
              );
            })}
          </nav>

          <div className="mt-4 flex flex-col gap-2.5 border-t border-foreground/10 pt-4">
            <a
              href="#daycare-preview"
              onClick={(event) => {
                event.preventDefault();
                handleNavigate("#daycare-preview", "daycare-preview");
              }}
              className="flex w-full items-center justify-center rounded-full bg-foreground px-4 py-2.5 text-sm font-semibold text-background"
            >
              Explore Discovery
            </a>
            <span className="text-center font-mono text-[11px] text-foreground-muted">
              24×7 Childcare Platform · Public Preview
            </span>
          </div>
        </div>
      ) : null}
    </header>
  );
}
