"use client";

import Link from "next/link";
import { HOMEPAGE_NAV_ITEMS } from "@/lib/data/homepage";
import { BrandLogoMark } from "@/components/layout/BrandLogoMark";
import { useSmoothScroll } from "@/components/providers/smooth-scroll-context";

export function Footer() {
  const { scrollToTarget } = useSmoothScroll();

  return (
    <footer className="border-t border-foreground/10 bg-[#FAF2E8] text-foreground">
      <div className="mx-auto max-w-[1440px] px-4 py-14 sm:px-6 lg:px-10 lg:py-16">
        <div className="grid gap-10 md:grid-cols-12">
          <div className="md:col-span-5">
            <div className="flex items-center gap-3">
              <BrandLogoMark />
              <div>
                <p className="text-lg font-bold tracking-tight">Little Steps</p>
                <p className="font-mono text-[11px] tracking-wider text-foreground-muted uppercase">
                  Trusted 24×7 Childcare Platform
                </p>
              </div>
            </div>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-foreground-muted">
              Modern hourly, daily, overnight, and monthly childcare scheduling designed around real
              family hours, privacy-first child records, and verified daycare centres.
            </p>
            <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-foreground/10 bg-background/80 px-3.5 py-1.5 font-mono text-[11px] text-foreground-muted">
              <span className="h-2 w-2 rounded-full bg-peach-accent" aria-hidden="true" />
              Public Website Preview · Illustrative Showcase Data
            </div>
          </div>

          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 md:col-span-7">
            <div>
              <h2 className="text-xs font-semibold tracking-wider text-foreground uppercase">
                Explore
              </h2>
              <ul className="mt-3.5 space-y-2.5 text-sm text-foreground-muted">
                {HOMEPAGE_NAV_ITEMS.map((item) => (
                  <li key={item.id}>
                    <a
                      href={item.href}
                      onClick={(event) => {
                        event.preventDefault();
                        scrollToTarget(item.href, -88);
                      }}
                      className="inline-block py-1 transition hover:text-foreground focus-visible:underline"
                    >
                      {item.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h2 className="text-xs font-semibold tracking-wider text-foreground uppercase">
                Account Access
              </h2>
              <ul className="mt-3.5 space-y-2.5 text-sm text-foreground-muted">
                <li>
                  <Link href="/login" className="inline-block py-1 transition hover:text-foreground focus-visible:underline">
                    Sign In
                  </Link>
                </li>
                <li>
                  <Link href="/signup" className="inline-block py-1 transition hover:text-foreground focus-visible:underline">
                    Parent Registration
                  </Link>
                </li>
                <li>
                  <Link
                    href="/signup?role=provider"
                    className="inline-block py-1 transition hover:text-foreground focus-visible:underline"
                  >
                    Provider Application
                  </Link>
                </li>
                <li>
                  <Link
                    href="/forgot-password"
                    className="inline-block py-1 transition hover:text-foreground focus-visible:underline"
                  >
                    Reset Password
                  </Link>
                </li>
              </ul>
            </div>

            <div className="col-span-2 sm:col-span-1">
              <h2 className="text-xs font-semibold tracking-wider text-foreground uppercase">
                Privacy &amp; Trust
              </h2>
              <ul className="mt-3.5 space-y-2.5 text-sm text-foreground-muted">
                <li>
                  <Link href="/privacy" className="inline-block py-1 transition hover:text-foreground focus-visible:underline">
                    Privacy Notice
                  </Link>
                </li>
                <li>
                  <Link href="/terms" className="inline-block py-1 transition hover:text-foreground focus-visible:underline">
                    Terms of Use
                  </Link>
                </li>
                <li>
                  <Link href="/cookies" className="inline-block py-1 transition hover:text-foreground focus-visible:underline">
                    Cookie Notice
                  </Link>
                </li>
                <li>Minimal Child Profiles</li>
              </ul>
            </div>
          </div>
        </div>

        <div className="mt-12 flex flex-col items-start justify-between gap-4 border-t border-foreground/10 pt-6 text-xs text-foreground-muted sm:flex-row sm:items-center">
          <p>© 2026 Little Steps. All preview concepts shown before public launch.</p>
          <p>Built with accessibility, reduced-motion care, and child privacy first.</p>
        </div>
      </div>
    </footer>
  );
}
