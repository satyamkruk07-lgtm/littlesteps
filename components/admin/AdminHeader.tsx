"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { BrandLogoMark } from "@/components/layout/BrandLogoMark";
import { LogOutIcon, SettingsIcon } from "@/components/parent/ParentIcons";
import { logoutAction } from "@/features/auth/actions";
import { getInitials } from "@/lib/parent/format";

function getAdminCrumb(pathname: string): { section: string; sub?: string } {
  if (pathname === "/admin") return { section: "Platform Overview" };
  if (pathname.startsWith("/admin/users/")) return { section: "Parents & Users", sub: "Profile" };
  if (pathname.startsWith("/admin/users")) return { section: "Parents & Users" };
  if (pathname.startsWith("/admin/providers/")) return { section: "Providers", sub: "Application" };
  if (pathname.startsWith("/admin/providers")) return { section: "Providers" };
  if (pathname.startsWith("/admin/verification")) return { section: "Verification Queue" };
  if (pathname.startsWith("/admin/documents")) return { section: "Document Vault" };
  if (pathname.startsWith("/admin/daycare-centres/")) return { section: "Daycare Centres", sub: "Moderation" };
  if (pathname.startsWith("/admin/daycare-centres")) return { section: "Daycare Centres" };
  if (pathname.startsWith("/admin/caregivers")) return { section: "Caregivers" };
  if (pathname.startsWith("/admin/bookings/")) return { section: "Bookings", sub: "Details" };
  if (pathname.startsWith("/admin/bookings")) return { section: "Bookings" };
  if (pathname.startsWith("/admin/subscriptions")) return { section: "Subscriptions" };
  if (pathname.startsWith("/admin/pricing")) return { section: "Pricing Plans" };
  if (pathname.startsWith("/admin/reviews")) return { section: "Review Moderation" };
  if (pathname.startsWith("/admin/notifications")) return { section: "Notifications" };
  if (pathname.startsWith("/admin/reports")) return { section: "Reports & Analytics" };
  if (pathname.startsWith("/admin/settings")) return { section: "Admin Settings" };
  return { section: "Admin Console" };
}

export function AdminHeader({
  displayName,
  email,
  pendingTotal,
}: {
  displayName: string;
  email: string | null;
  pendingTotal: number;
}) {
  const pathname = usePathname();
  const crumb = getAdminCrumb(pathname);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  return (
    <header className="sticky top-0 z-30 border-b border-foreground/10 bg-[#FFFDF9]/90 backdrop-blur-md">
      <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6 lg:px-10">
        <div className="flex min-w-0 items-center gap-3">
          <Link href="/admin" className="shrink-0 lg:hidden" aria-label="Admin Overview">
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
            href="/admin/verification"
            className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-foreground/12 bg-surface px-3.5 py-1.5 text-xs font-semibold text-foreground hover:bg-peach-soft/60"
          >
            Review Queue
            {pendingTotal > 0 ? (
              <span className="rounded-full bg-peach-accent px-1.5 py-0.2 font-mono text-[10px] font-bold text-white">
                {pendingTotal}
              </span>
            ) : null}
          </Link>

          <div ref={menuRef} className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((p) => !p)}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              aria-label="Administrator menu"
              className="inline-flex items-center gap-2 rounded-full border border-foreground/15 bg-background p-1 pr-2.5 transition hover:bg-surface"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-foreground text-[11px] font-bold text-background">
                {getInitials(displayName, "AD")}
              </span>
              <span className="hidden max-w-[120px] truncate text-xs font-semibold text-foreground sm:block">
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
                  <span className="mt-1.5 inline-flex rounded-full bg-foreground px-2 py-0.5 font-mono text-[9px] font-semibold text-background">
                    Administrator
                  </span>
                </div>
                <div className="py-1">
                  <Link
                    role="menuitem"
                    href="/admin/settings"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-foreground hover:bg-surface"
                  >
                    <SettingsIcon className="h-4 w-4 text-foreground-muted" />
                    Settings
                  </Link>
                  <Link
                    role="menuitem"
                    href="/"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-foreground-muted hover:bg-surface hover:text-foreground"
                  >
                    Public Homepage
                  </Link>
                </div>
                <div className="border-t border-foreground/8 pt-1">
                  <form action={logoutAction}>
                    <button
                      role="menuitem"
                      type="submit"
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-[#9E3121] hover:bg-[#FFF0EC]"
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
