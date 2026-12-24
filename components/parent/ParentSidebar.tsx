"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BrandLogoMark } from "@/components/layout/BrandLogoMark";
import {
  BellIcon,
  CalendarIcon,
  ChildIcon,
  CompassIcon,
  HomeIcon,
  LogOutIcon,
  RepeatIcon,
  SettingsIcon,
  ShieldCheckIcon,
  StarIcon,
  UserIcon,
  UsersIcon,
} from "@/components/parent/ParentIcons";
import { DollarIcon } from "@/components/provider/ProviderIcons";
import { logoutAction } from "@/features/auth/actions";
import { getInitials } from "@/lib/parent/format";

export interface ParentNavItem {
  href: string;
  label: string;
  icon: "home" | "daycare" | "caregivers" | "children" | "bookings" | "subscriptions" | "payments" | "disputes" | "notifications" | "reviews" | "profile" | "settings";
  matchPrefix?: boolean;
}

export const PARENT_NAV_GROUPS: Array<{ title: string; items: ParentNavItem[] }> = [
  {
    title: "Care Hub",
    items: [
      { href: "/parent", label: "Overview", icon: "home", matchPrefix: false },
      { href: "/parent/daycare", label: "Discover Daycare", icon: "daycare", matchPrefix: true },
      { href: "/parent/caregivers", label: "Caregivers", icon: "caregivers", matchPrefix: true },
      { href: "/parent/children", label: "My Children", icon: "children", matchPrefix: true },
    ],
  },
  {
    title: "Schedule & Activity",
    items: [
      { href: "/parent/bookings", label: "Bookings", icon: "bookings", matchPrefix: true },
      { href: "/parent/subscriptions", label: "Subscriptions", icon: "subscriptions", matchPrefix: true },
      { href: "/parent/payments", label: "Demo Payments", icon: "payments", matchPrefix: true },
      { href: "/parent/disputes", label: "Disputes", icon: "disputes", matchPrefix: true },
      { href: "/parent/notifications", label: "Notifications", icon: "notifications", matchPrefix: true },
      { href: "/parent/reviews", label: "Reviews", icon: "reviews", matchPrefix: true },
    ],
  },
  {
    title: "Account",
    items: [
      { href: "/parent/profile", label: "Profile", icon: "profile", matchPrefix: true },
      { href: "/parent/settings", label: "Settings", icon: "settings", matchPrefix: true },
    ],
  },
];

export function renderParentNavIcon(name: ParentNavItem["icon"], className = "h-[18px] w-[18px]") {
  switch (name) {
    case "home":
      return <HomeIcon className={className} />;
    case "daycare":
      return <CompassIcon className={className} />;
    case "caregivers":
      return <UsersIcon className={className} />;
    case "children":
      return <ChildIcon className={className} />;
    case "bookings":
      return <CalendarIcon className={className} />;
    case "subscriptions":
      return <RepeatIcon className={className} />;
    case "payments":
      return <DollarIcon className={className} />;
    case "disputes":
      return <ShieldCheckIcon className={className} />;
    case "notifications":
      return <BellIcon className={className} />;
    case "reviews":
      return <StarIcon className={className} />;
    case "profile":
      return <UserIcon className={className} />;
    case "settings":
      return <SettingsIcon className={className} />;
  }
}

export function isNavItemActive(pathname: string, item: ParentNavItem): boolean {
  if (!item.matchPrefix) {
    return pathname === "/parent" || pathname === "/parent/dashboard";
  }
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

export interface ParentSidebarProps {
  displayName: string;
  email: string | null;
  avatarUrl: string | null;
  unreadNotifications: number;
}

export function ParentSidebar({
  displayName,
  email,
  avatarUrl,
  unreadNotifications,
}: ParentSidebarProps) {
  const pathname = usePathname();

  return (
    <aside
      aria-label="Parent dashboard navigation"
      data-lenis-prevent
      className="hidden lg:flex lg:w-[264px] lg:shrink-0 lg:flex-col lg:border-r lg:border-foreground/8 lg:bg-[#FFFDF9]/92 lg:backdrop-blur-md lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto"
    >
      <div className="px-5 pt-6 pb-5">
        <Link
          href="/"
          className="inline-flex items-center gap-2.5 rounded-full border border-foreground/10 bg-background py-1.5 pl-1.5 pr-4 transition hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
        >
          <BrandLogoMark />
          <span className="flex flex-col leading-tight">
            <span className="text-sm font-bold tracking-tight text-foreground">
              Little Steps
            </span>
            <span className="font-mono text-[9px] font-semibold tracking-wider text-foreground-muted uppercase">
              Parent Studio
            </span>
          </span>
        </Link>
      </div>

      <nav className="flex-1 space-y-6 px-3.5 pb-6">
        {PARENT_NAV_GROUPS.map((group) => (
          <div key={group.title}>
            <p className="mb-2 px-3 font-mono text-[10px] font-semibold tracking-widest text-foreground-muted/80 uppercase">
              {group.title}
            </p>
            <ul className="space-y-1">
              {group.items.map((item) => {
                const active = isNavItemActive(pathname, item);
                const showBadge =
                  item.icon === "notifications" && unreadNotifications > 0;

                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={`group flex items-center justify-between gap-2.5 rounded-2xl px-3.5 py-2.5 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground ${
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
                          {renderParentNavIcon(item.icon)}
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
          {avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={avatarUrl}
              alt=""
              className="h-9 w-9 shrink-0 rounded-xl object-cover border border-foreground/10"
            />
          ) : (
            <div
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-mint-soft text-xs font-bold text-[#1E543E]"
              aria-hidden="true"
            >
              {getInitials(displayName, "PA")}
            </div>
          )}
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
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-foreground/12 bg-background px-3 py-2 text-xs font-semibold text-foreground transition hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
          >
            <LogOutIcon className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </form>
      </div>
    </aside>
  );
}
