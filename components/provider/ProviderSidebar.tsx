"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BrandLogoMark } from "@/components/layout/BrandLogoMark";
import {
  BellIcon,
  CalendarIcon,
  ClockIcon,
  HomeIcon,
  LogOutIcon,
  RepeatIcon,
  SettingsIcon,
  ShieldCheckIcon,
  StarIcon,
  UserIcon,
  UsersIcon,
} from "@/components/parent/ParentIcons";
import {
  BuildingIcon,
  DollarIcon,
} from "@/components/provider/ProviderIcons";
import { VerificationBadge } from "@/components/provider/VerificationBadge";
import { logoutAction } from "@/features/auth/actions";
import { getInitials } from "@/lib/parent/format";
import type { VerificationStatus } from "@/types/auth";

export interface ProviderNavItem {
  href: string;
  label: string;
  icon:
    | "overview"
    | "centres"
    | "caregivers"
    | "pricing"
    | "availability"
    | "bookings"
    | "subscriptions"
    | "disputes"
    | "verification"
    | "reviews"
    | "notifications"
    | "profile"
    | "settings";
  matchPrefix?: boolean;
}

export const PROVIDER_NAV_GROUPS: Array<{
  title: string;
  items: ProviderNavItem[];
}> = [
  {
    title: "Operations",
    items: [
      { href: "/provider", label: "Overview", icon: "overview", matchPrefix: false },
      { href: "/provider/daycare-centres", label: "Daycare Centres", icon: "centres", matchPrefix: true },
      { href: "/provider/caregivers", label: "Caregivers", icon: "caregivers", matchPrefix: true },
      { href: "/provider/pricing", label: "Pricing Plans", icon: "pricing", matchPrefix: true },
      { href: "/provider/availability", label: "Availability", icon: "availability", matchPrefix: true },
    ],
  },
  {
    title: "Bookings & Growth",
    items: [
      { href: "/provider/bookings", label: "Bookings", icon: "bookings", matchPrefix: true },
      { href: "/provider/subscriptions", label: "Subscriptions", icon: "subscriptions", matchPrefix: true },
      { href: "/provider/disputes", label: "Disputes", icon: "disputes", matchPrefix: true },
      { href: "/provider/reviews", label: "Reviews", icon: "reviews", matchPrefix: true },
      { href: "/provider/notifications", label: "Notifications", icon: "notifications", matchPrefix: true },
    ],
  },
  {
    title: "Compliance & Account",
    items: [
      { href: "/provider/verification", label: "Verification Docs", icon: "verification", matchPrefix: true },
      { href: "/provider/profile", label: "Profile", icon: "profile", matchPrefix: true },
      { href: "/provider/settings", label: "Settings", icon: "settings", matchPrefix: true },
    ],
  },
];

export function renderProviderNavIcon(
  name: ProviderNavItem["icon"],
  className = "h-[18px] w-[18px]",
) {
  switch (name) {
    case "overview":
      return <HomeIcon className={className} />;
    case "centres":
      return <BuildingIcon className={className} />;
    case "caregivers":
      return <UsersIcon className={className} />;
    case "pricing":
      return <DollarIcon className={className} />;
    case "availability":
      return <ClockIcon className={className} />;
    case "bookings":
      return <CalendarIcon className={className} />;
    case "subscriptions":
      return <RepeatIcon className={className} />;
    case "disputes":
      return <ShieldCheckIcon className={className} />;
    case "verification":
      return <ShieldCheckIcon className={className} />;
    case "reviews":
      return <StarIcon className={className} />;
    case "notifications":
      return <BellIcon className={className} />;
    case "profile":
      return <UserIcon className={className} />;
    case "settings":
      return <SettingsIcon className={className} />;
  }
}

export function isProviderNavActive(pathname: string, item: ProviderNavItem): boolean {
  if (!item.matchPrefix) return pathname === "/provider";
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

export interface ProviderSidebarProps {
  organizationName: string;
  email: string | null;
  verificationStatus: VerificationStatus | null;
  unreadNotifications: number;
}

export function ProviderSidebar({
  organizationName,
  email,
  verificationStatus,
  unreadNotifications,
}: ProviderSidebarProps) {
  const pathname = usePathname();

  return (
    <aside
      aria-label="Provider dashboard navigation"
      data-lenis-prevent
      className="hidden lg:flex lg:w-[272px] lg:shrink-0 lg:flex-col lg:border-r lg:border-foreground/8 lg:bg-[#FFFDF9]/94 lg:backdrop-blur-md lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto"
    >
      <div className="px-5 pt-6 pb-4">
        <Link
          href="/"
          className="inline-flex items-center gap-2.5 rounded-full border border-foreground/10 bg-background py-1.5 pl-1.5 pr-4 transition hover:bg-surface"
        >
          <BrandLogoMark />
          <span className="flex flex-col leading-tight">
            <span className="text-sm font-bold tracking-tight text-foreground">
              Little Steps
            </span>
            <span className="font-mono text-[9px] font-semibold tracking-wider text-peach-accent uppercase">
              Provider Console
            </span>
          </span>
        </Link>

        <div className="mt-4">
          {verificationStatus ? (
            <VerificationBadge status={verificationStatus} />
          ) : (
            <span className="inline-flex items-center rounded-full border border-[#E9C98E] bg-sun-soft px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#6D4E10]">
              Setup Needed
            </span>
          )}
        </div>
      </div>

      <nav className="flex-1 space-y-5 px-3.5 pb-6">
        {PROVIDER_NAV_GROUPS.map((group) => (
          <div key={group.title}>
            <p className="mb-1.5 px-3 font-mono text-[10px] font-semibold tracking-widest text-foreground-muted/80 uppercase">
              {group.title}
            </p>
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const active = isProviderNavActive(pathname, item);
                const showBadge =
                  item.icon === "notifications" && unreadNotifications > 0;

                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={`group flex items-center justify-between gap-2.5 rounded-2xl px-3.5 py-2.5 text-sm font-medium transition ${
                        active
                          ? "bg-foreground text-background shadow-[0_8px_20px_-10px_rgba(29,35,50,0.45)]"
                          : "text-foreground-muted hover:bg-surface hover:text-foreground"
                      }`}
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <span
                          className={
                            active
                              ? "text-peach-soft"
                              : "text-foreground-muted/85 group-hover:text-peach-accent transition-colors"
                          }
                        >
                          {renderProviderNavIcon(item.icon)}
                        </span>
                        <span className="truncate">{item.label}</span>
                      </span>

                      {showBadge ? (
                        <span
                          className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
                            active
                              ? "bg-peach-accent text-white"
                              : "bg-peach-soft text-[#8A3B24]"
                          }`}
                        >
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
      </nav>

      <div className="mt-auto border-t border-foreground/8 p-4">
        <div className="flex items-center gap-3 rounded-2xl bg-surface/85 p-3">
          <div
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-peach-soft text-xs font-bold text-[#8A3B24]"
            aria-hidden="true"
          >
            {getInitials(organizationName, "PR")}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-bold text-foreground">
              {organizationName}
            </p>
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
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-foreground/12 bg-background px-3 py-2 text-xs font-semibold text-foreground transition hover:bg-surface"
          >
            <LogOutIcon className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </form>
      </div>
    </aside>
  );
}
