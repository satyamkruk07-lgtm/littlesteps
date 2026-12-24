"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  CalendarIcon,
  ClockIcon,
  CloseIcon,
  HomeIcon,
  LogOutIcon,
  MenuIcon,
} from "@/components/parent/ParentIcons";
import { BuildingIcon } from "@/components/provider/ProviderIcons";
import {
  isProviderNavActive,
  PROVIDER_NAV_GROUPS,
  renderProviderNavIcon,
} from "@/components/provider/ProviderSidebar";
import { logoutAction } from "@/features/auth/actions";

const PRIMARY_TABS = [
  { href: "/provider", label: "Overview", matchPrefix: false, icon: HomeIcon },
  { href: "/provider/daycare-centres", label: "Centres", matchPrefix: true, icon: BuildingIcon },
  { href: "/provider/bookings", label: "Bookings", matchPrefix: true, icon: CalendarIcon },
  { href: "/provider/availability", label: "Schedule", matchPrefix: true, icon: ClockIcon },
] as const;

export function ProviderMobileNavigation({
  unreadNotifications,
}: {
  unreadNotifications: number;
}) {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const triggerBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!drawerOpen) return;
    closeBtnRef.current?.focus();
    const triggerEl = triggerBtnRef.current;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setDrawerOpen(false);
        return;
      }
      if (e.key === "Tab" && dialogRef.current) {
        const focusables = dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      triggerEl?.focus();
    };
  }, [drawerOpen]);

  return (
    <>
      <nav
        aria-label="Provider mobile navigation"
        className="fixed right-0 bottom-0 left-0 z-40 border-t border-foreground/10 bg-[#FFFDF9]/95 px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur-md lg:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5 gap-1">
          {PRIMARY_TABS.map((tab) => {
            const active = tab.matchPrefix
              ? pathname === tab.href || pathname.startsWith(`${tab.href}/`)
              : pathname === "/provider";
            const TabIcon = tab.icon;

            return (
              <Link
                key={tab.href}
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={`flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[11px] font-medium transition ${
                  active ? "text-foreground" : "text-foreground-muted"
                }`}
              >
                <span
                  className={`flex h-7 w-11 items-center justify-center rounded-full transition ${
                    active ? "bg-peach-soft text-[#8A3B24]" : ""
                  }`}
                >
                  <TabIcon className="h-[18px] w-[18px]" />
                </span>
                <span>{tab.label}</span>
              </Link>
            );
          })}

          <button
            ref={triggerBtnRef}
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-expanded={drawerOpen}
            aria-label="More provider links"
            className="relative flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[11px] font-medium text-foreground-muted"
          >
            <span className="relative flex h-7 w-11 items-center justify-center rounded-full">
              <MenuIcon className="h-[18px] w-[18px]" />
              {unreadNotifications > 0 ? (
                <span
                  className="absolute top-0.5 right-2 h-2 w-2 rounded-full bg-peach-accent"
                  aria-hidden="true"
                />
              ) : null}
            </span>
            <span>More</span>
          </button>
        </div>
      </nav>

      {drawerOpen ? (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-[#1D2332]/40 backdrop-blur-xs lg:hidden"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false);
          }}
        >
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-label="Provider navigation menu"
            data-lenis-prevent
            className="flex h-full w-full max-w-[300px] flex-col overflow-y-auto bg-background p-5 shadow-2xl"
          >
            <div className="mb-5 flex items-center justify-between">
              <p className="text-sm font-bold text-foreground">Provider Console</p>
              <button
                ref={closeBtnRef}
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close navigation menu"
                className="rounded-full p-2 text-foreground-muted hover:bg-surface"
              >
                <CloseIcon className="h-4.5 w-4.5" />
              </button>
            </div>

            <div className="flex-1 space-y-5">
              {PROVIDER_NAV_GROUPS.map((group) => (
                <div key={group.title}>
                  <p className="mb-1.5 px-3 font-mono text-[10px] font-semibold tracking-widest text-foreground-muted/80 uppercase">
                    {group.title}
                  </p>
                  <ul className="space-y-1">
                    {group.items.map((item) => {
                      const active = isProviderNavActive(pathname, item);
                      const showBadge =
                        item.icon === "notifications" && unreadNotifications > 0;
                      return (
                        <li key={item.href}>
                          <Link
                            href={item.href}
                            onClick={() => setDrawerOpen(false)}
                            aria-current={active ? "page" : undefined}
                            className={`flex items-center justify-between gap-2 rounded-2xl px-3.5 py-2.5 text-sm font-medium transition ${
                              active
                                ? "bg-foreground text-background"
                                : "text-foreground-muted hover:bg-surface hover:text-foreground"
                            }`}
                          >
                            <span className="flex items-center gap-3">
                              {renderProviderNavIcon(item.icon)}
                              <span>{item.label}</span>
                            </span>
                            {showBadge ? (
                              <span className="rounded-full bg-peach-accent px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                                {unreadNotifications > 99 ? "99+" : unreadNotifications}
                              </span>
                            ) : null}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>

            <div className="mt-6 border-t border-foreground/8 pt-4 space-y-2">
              <Link
                href="/"
                onClick={() => setDrawerOpen(false)}
                className="flex w-full items-center justify-center rounded-xl border border-foreground/12 px-3 py-2 text-xs font-semibold text-foreground-muted hover:bg-surface"
              >
                Public Homepage
              </Link>
              <form action={logoutAction}>
                <button
                  type="submit"
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-foreground px-3 py-2.5 text-xs font-semibold text-background"
                >
                  <LogOutIcon className="h-3.5 w-3.5" />
                  Sign Out
                </button>
              </form>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
