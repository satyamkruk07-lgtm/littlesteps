"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BrandLogoMark } from "@/components/layout/BrandLogoMark";
import {
  BellIcon,
  CalendarIcon,
  HomeIcon,
  LogOutIcon,
  RepeatIcon,
  SettingsIcon,
  ShieldCheckIcon,
  StarIcon,
  UsersIcon,
} from "@/components/parent/ParentIcons";
import {
  BuildingIcon,
  DollarIcon,
  FileTextIcon,
} from "@/components/provider/ProviderIcons";
import {
  BarChartIcon,
  ClipboardCheckIcon,
} from "@/components/admin/AdminIcons";
import { logoutAction } from "@/features/auth/actions";
import { getInitials } from "@/lib/parent/format";

export interface AdminNavItem {
  href: string;
  label: string;
  icon:
    | "overview"
    | "users"
    | "providers"
    | "verification"
    | "documents"
    | "centres"
    | "caregivers"
    | "bookings"
    | "subscriptions"
    | "disputes"
    | "categories"
    | "payments"
    | "pricing"
    | "reviews"
    | "notifications"
    | "reports"
    | "settings";
  matchPrefix?: boolean;
  badgeKey?: "pendingProviders" | "pendingDocs" | "pendingReviews";
}

export const ADMIN_NAV_GROUPS: Array<{ title: string; items: AdminNavItem[] }> = [
  {
    title: "Control Centre",
    items: [
      { href: "/admin", label: "Overview", icon: "overview", matchPrefix: false },
      { href: "/admin/verification", label: "Verification Queue", icon: "verification", matchPrefix: true, badgeKey: "pendingProviders" },
      { href: "/admin/documents", label: "Document Vault", icon: "documents", matchPrefix: true, badgeKey: "pendingDocs" },
    ],
  },
  {
    title: "Marketplace",
    items: [
      { href: "/admin/users", label: "Parents & Users", icon: "users", matchPrefix: true },
      { href: "/admin/providers", label: "Providers", icon: "providers", matchPrefix: true },
      { href: "/admin/daycare-centres", label: "Daycare Centres", icon: "centres", matchPrefix: true },
      { href: "/admin/caregivers", label: "Caregivers", icon: "caregivers", matchPrefix: true },
    ],
  },
  {
    title: "Operations",
    items: [
      { href: "/admin/bookings", label: "Bookings", icon: "bookings", matchPrefix: true },
      { href: "/admin/subscriptions", label: "Subscriptions", icon: "subscriptions", matchPrefix: true },
      { href: "/admin/disputes", label: "Disputes", icon: "disputes", matchPrefix: true },
      { href: "/admin/categories", label: "Categories & Ages", icon: "categories", matchPrefix: true },
      { href: "/admin/payments", label: "Demo Payments", icon: "payments", matchPrefix: true },
      { href: "/admin/pricing", label: "Pricing Plans", icon: "pricing", matchPrefix: true },
      { href: "/admin/reviews", label: "Reviews", icon: "reviews", matchPrefix: true, badgeKey: "pendingReviews" },
      { href: "/admin/notifications", label: "Notifications", icon: "notifications", matchPrefix: true },
    ],
  },
  {
    title: "System",
    items: [
      { href: "/admin/reports", label: "Reports", icon: "reports", matchPrefix: true },
      { href: "/admin/settings", label: "Settings", icon: "settings", matchPrefix: true },
    ],
  },
];

export function renderAdminNavIcon(
  icon: AdminNavItem["icon"],
  className = "h-[17px] w-[17px]",
) {
  switch (icon) {
    case "overview":
      return <HomeIcon className={className} />;
    case "users":
      return <UsersIcon className={className} />;
    case "providers":
      return <ShieldCheckIcon className={className} />;
    case "verification":
      return <ClipboardCheckIcon className={className} />;
    case "documents":
      return <FileTextIcon className={className} />;
    case "centres":
      return <BuildingIcon className={className} />;
    case "caregivers":
      return <UsersIcon className={className} />;
    case "bookings":
      return <CalendarIcon className={className} />;
    case "subscriptions":
      return <RepeatIcon className={className} />;
    case "disputes":
      return <ClipboardCheckIcon className={className} />;
    case "categories":
      return <BuildingIcon className={className} />;
    case "payments":
      return <DollarIcon className={className} />;
    case "pricing":
      return <DollarIcon className={className} />;
    case "reviews":
      return <StarIcon className={className} />;
    case "notifications":
      return <BellIcon className={className} />;
    case "reports":
      return <BarChartIcon className={className} />;
    case "settings":
      return <SettingsIcon className={className} />;
  }
}

export function isAdminNavActive(pathname: string, item: AdminNavItem): boolean {
  if (!item.matchPrefix) return pathname === "/admin";
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

export interface AdminQueueCounts {
  pendingProviders: number;
  pendingDocs: number;
  pendingReviews: number;
}

export function AdminSidebar({
  displayName,
  email,
  counts,
}: {
  displayName: string;
  email: string | null;
  counts: AdminQueueCounts;
}) {
  const pathname = usePathname();

  return (
    <aside
      aria-label="Admin dashboard navigation"
      data-lenis-prevent
      className="hidden lg:flex lg:w-[274px] lg:shrink-0 lg:flex-col lg:border-r lg:border-foreground/10 lg:bg-[#FFFDF9]/95 lg:backdrop-blur-md lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto"
    >
      <div className="px-5 pt-6 pb-4">
        <Link
          href="/"
          className="inline-flex items-center gap-2.5 rounded-full border border-foreground/12 bg-background py-1.5 pl-1.5 pr-4 transition hover:bg-surface"
        >
          <BrandLogoMark />
          <span className="flex flex-col leading-tight">
            <span className="text-sm font-bold tracking-tight text-foreground">
              Little Steps
            </span>
            <span className="font-mono text-[9px] font-semibold tracking-wider text-foreground uppercase">
              Admin Console
            </span>
          </span>
        </Link>

        <div className="mt-3.5">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-foreground px-2.5 py-0.5 font-mono text-[10px] font-semibold text-background">
            <span className="h-1.5 w-1.5 rounded-full bg-mint-soft" aria-hidden="true" />
            admin_users Verified
          </span>
        </div>
      </div>

      <nav className="flex-1 space-y-5 px-3.5 pb-6">
        {ADMIN_NAV_GROUPS.map((group) => (
          <div key={group.title}>
            <p className="mb-1.5 px-3 font-mono text-[10px] font-semibold tracking-widest text-foreground-muted/80 uppercase">
              {group.title}
            </p>
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const active = isAdminNavActive(pathname, item);
                const badgeCount = item.badgeKey ? counts[item.badgeKey] : 0;

                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={`group flex items-center justify-between gap-2 rounded-2xl px-3.5 py-2 text-[13px] font-medium transition ${
                        active
                          ? "bg-foreground text-background shadow-[0_8px_20px_-10px_rgba(29,35,50,0.45)]"
                          : "text-foreground-muted hover:bg-surface hover:text-foreground"
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={
                            active
                              ? "text-mint-soft"
                              : "text-foreground-muted/80 group-hover:text-foreground transition-colors"
                          }
                        >
                          {renderAdminNavIcon(item.icon)}
                        </span>
                        <span className="truncate">{item.label}</span>
                      </span>

                      {badgeCount > 0 ? (
                        <span
                          className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
                            active
                              ? "bg-peach-accent text-white"
                              : "bg-peach-soft text-[#8A3B24]"
                          }`}
                        >
                          {badgeCount > 99 ? "99+" : badgeCount}
                        </span>
                      ) : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="mt-auto border-t border-foreground/8 p-4">
        <div className="flex items-center gap-3 rounded-2xl bg-surface/85 p-3">
          <div
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-foreground text-xs font-bold text-background"
            aria-hidden="true"
          >
            {getInitials(displayName, "AD")}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-bold text-foreground">{displayName}</p>
            {email ? (
              <p className="truncate font-mono text-[10px] text-foreground-muted">
                {email}
              </p>
            ) : null}
          </div>
        </div>

        <form action={logoutAction} className="mt-2.5">
          <button
            type="submit"
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-foreground/12 bg-background px-3 py-2 text-xs font-semibold text-foreground hover:bg-surface"
          >
            <LogOutIcon className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </form>
      </div>
    </aside>
  );
}
