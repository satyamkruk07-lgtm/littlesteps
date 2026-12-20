"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { BrandLogoMark } from "@/components/layout/BrandLogoMark";
import {
  BellIcon,
  LogOutIcon,
  PlusIcon,
  SettingsIcon,
  UserIcon,
} from "@/components/parent/ParentIcons";
import { logoutAction } from "@/features/auth/actions";
import { getInitials } from "@/lib/parent/format";

function getBreadcrumbLabel(pathname: string): { section: string; sub?: string } {
  if (pathname === "/parent" || pathname === "/parent/dashboard") {
    return { section: "Overview" };
  }
  if (pathname.startsWith("/parent/daycare/")) {
    return { section: "Daycare Discovery", sub: "Center Details" };
  }
  if (pathname.startsWith("/parent/daycare")) {
    return { section: "Discover Daycare" };
  }
  if (pathname.startsWith("/parent/caregivers/")) {
    return { section: "Caregivers", sub: "Caregiver Profile" };
  }
  if (pathname.startsWith("/parent/caregivers")) {
    return { section: "Caregivers" };
  }
  if (pathname.startsWith("/parent/children")) {
    return { section: "My Children" };
  }
  if (pathname.startsWith("/parent/bookings/upcoming")) {
    return { section: "Bookings", sub: "Upcoming" };
  }
  if (pathname.startsWith("/parent/bookings/history")) {
    return { section: "Bookings", sub: "History" };
  }
  if (pathname.startsWith("/parent/bookings/")) {
    return { section: "Bookings", sub: "Booking Details" };
  }
  if (pathname.startsWith("/parent/bookings")) {
    return { section: "Bookings" };
  }
  if (pathname.startsWith("/parent/subscriptions")) {
    return { section: "Subscriptions" };
  }
  if (pathname.startsWith("/parent/notifications")) {
    return { section: "Notifications" };
  }
  if (pathname.startsWith("/parent/reviews")) {
    return { section: "Reviews & Ratings" };
  }
  if (pathname.startsWith("/parent/profile")) {
    return { section: "Profile" };
  }
  if (pathname.startsWith("/parent/settings")) {
    return { section: "Settings" };
  }
  return { section: "Parent Dashboard" };
}

export interface ParentHeaderProps {
  displayName: string;
  email: string | null;
  avatarUrl: string | null;
  unreadNotifications: number;
}

export function ParentHeader({
  displayName,
  email,
  avatarUrl,
  unreadNotifications,
}: ParentHeaderProps) {
  const pathname = usePathname();
  const crumb = getBreadcrumbLabel(pathname);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  return (
    <header className="sticky top-0 z-30 border-b border-foreground/8 bg-[#FFFDF9]/85 backdrop-blur-md">
      <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6 lg:px-10">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href="/parent"
            className="inline-flex shrink-0 items-center gap-2 lg:hidden"
            aria-label="Little Steps Parent Overview"
          >
            <BrandLogoMark />
          </Link>

          <nav aria-label="Breadcrumb" className="min-w-0 truncate text-sm">
            <span className="font-semibold text-foreground">{crumb.section}</span>
            {crumb.sub ? (
              <>
                <span className="mx-2 text-foreground-muted/50">/</span>
                <span className="text-foreground-muted">{crumb.sub}</span>
              </>
            ) : null}
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          <Link
            href="/parent/children?add=1"
            className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-foreground/12 bg-surface px-3.5 py-1.5 text-xs font-semibold text-foreground transition hover:bg-peach-soft/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
          >
            <PlusIcon className="h-3.5 w-3.5" />
            Add Child
          </Link>

          <Link
            href="/parent/notifications"
            aria-label={`Notifications${unreadNotifications > 0 ? `, ${unreadNotifications} unread` : ""}`}
            className="relative inline-flex h-9 w-9 items-center justify-center rounded-full border border-foreground/12 bg-background text-foreground transition hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
          >
            <BellIcon className="h-[18px] w-[18px]" />
            {unreadNotifications > 0 ? (
              <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-peach-accent px-1 font-mono text-[9px] font-bold text-white">
                {unreadNotifications > 9 ? "9+" : unreadNotifications}
              </span>
            ) : null}
          </Link>

          <div ref={menuRef} className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              aria-label="Account menu"
              className="inline-flex items-center gap-2 rounded-full border border-foreground/12 bg-background p-1 pr-2.5 text-left transition hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
            >
              {avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={avatarUrl}
                  alt=""
                  className="h-7 w-7 rounded-full object-cover"
                />
              ) : (
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-mint-soft text-[11px] font-bold text-[#1E543E]">
                  {getInitials(displayName, "PA")}
                </span>
              )}
              <span className="hidden max-w-[110px] truncate text-xs font-semibold text-foreground sm:block">
                {displayName}
              </span>
            </button>

            {menuOpen ? (
              <div
                role="menu"
                className="absolute right-0 mt-2 w-56 overflow-hidden rounded-2xl border border-foreground/12 bg-background p-1.5 shadow-[0_22px_48px_-20px_rgba(29,35,50,0.3)]"
              >
                <div className="border-b border-foreground/8 px-3 py-2.5">
                  <p className="truncate text-xs font-bold text-foreground">{displayName}</p>
                  {email ? (
                    <p className="truncate font-mono text-[10px] text-foreground-muted">
                      {email}
                    </p>
                  ) : null}
                  <span className="mt-1.5 inline-flex rounded-full bg-mint-soft px-2 py-0.5 font-mono text-[9px] font-semibold text-[#1E543E]">
                    Verified Parent
                  </span>
                </div>

                <div className="py-1">
                  <Link
                    role="menuitem"
                    href="/parent/profile"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-foreground transition hover:bg-surface"
                  >
                    <UserIcon className="h-4 w-4 text-foreground-muted" />
                    My Profile
                  </Link>
                  <Link
                    role="menuitem"
                    href="/parent/settings"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-foreground transition hover:bg-surface"
                  >
                    <SettingsIcon className="h-4 w-4 text-foreground-muted" />
                    Settings
                  </Link>
                  <Link
                    role="menuitem"
                    href="/"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-foreground-muted transition hover:bg-surface hover:text-foreground"
                  >
                    Public Homepage
                  </Link>
                </div>

                <div className="border-t border-foreground/8 pt-1">
                  <form action={logoutAction}>
                    <button
                      role="menuitem"
                      type="submit"
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-[#9E3121] transition hover:bg-[#FFF0EC]"
                    >
                      <LogOutIcon className="h-4 w-4" />
                      Sign Out
                    </button>
                  </form>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </header>
  );
}
