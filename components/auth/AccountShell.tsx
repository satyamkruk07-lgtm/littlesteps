import Link from "next/link";
import type { ReactNode } from "react";
import { BrandLogoMark } from "@/components/layout/BrandLogoMark";
import { logoutAction } from "@/features/auth/actions";
import type { AppRole } from "@/types/auth";

export interface AccountShellProps {
  role: AppRole;
  displayName: string;
  email: string | null;
  eyebrow: string;
  title: string;
  description: string;
  children: ReactNode;
}

const ROLE_BADGE_MAP: Record<
  AppRole,
  { label: string; badgeClass: string }
> = {
  parent: {
    label: "Verified Parent Session",
    badgeClass: "bg-mint-soft text-[#1E543E] border-[#9CD5BE]",
  },
  provider: {
    label: "Provider Account Session",
    badgeClass: "bg-peach-soft text-[#8A3B24] border-[#F1BEAC]",
  },
  admin: {
    label: "Administrator Session",
    badgeClass: "bg-[#1D2332] text-[#FFFDF9] border-[#1D2332]",
  },
};

export function AccountShell({
  role,
  displayName,
  email,
  eyebrow,
  title,
  description,
  children,
}: AccountShellProps) {
  const roleBadge = ROLE_BADGE_MAP[role];

  return (
    <div className="bg-pastel-mesh min-h-screen flex flex-col">
      <header className="border-b border-foreground/10 bg-[#FFFDF9]/85 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6 lg:px-10">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-2.5 rounded-full border border-foreground/10 bg-background py-1.5 pl-1.5 pr-4 transition hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
            >
              <BrandLogoMark />
              <span className="flex flex-col leading-tight">
                <span className="text-sm font-bold tracking-tight text-foreground">
                  Little Steps
                </span>
                <span className="font-mono text-[9px] font-medium tracking-wider text-foreground-muted uppercase">
                  Protected Area
                </span>
              </span>
            </Link>

            <span
              className={`hidden items-center rounded-full border px-3 py-1 font-mono text-[11px] font-semibold sm:inline-flex ${roleBadge.badgeClass}`}
            >
              {roleBadge.label}
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="hidden text-right sm:block">
              <p className="text-xs font-semibold text-foreground">{displayName}</p>
              {email ? (
                <p className="font-mono text-[11px] text-foreground-muted">{email}</p>
              ) : null}
            </div>

            <Link
              href="/"
              className="inline-flex items-center rounded-full border border-foreground/15 bg-background px-4 py-2 text-xs font-semibold text-foreground transition hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
            >
              Public Campus
            </Link>

            <form action={logoutAction}>
              <button
                type="submit"
                className="inline-flex items-center rounded-full bg-foreground px-4 py-2 text-xs font-semibold text-background shadow-2xs transition hover:bg-foreground/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
              >
                Sign Out
              </button>
            </form>
          </div>
        </div>
      </header>

      <main
        id="main-content"
        className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 lg:px-10 lg:py-10"
      >
        <div className="mb-8 rounded-[2rem] border border-foreground/10 bg-[#FFFDF9]/90 p-6 shadow-[0_20px_55px_-34px_rgba(29,35,50,0.2)] sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 rounded-full border border-foreground/10 bg-surface px-3.5 py-1 font-mono text-[11px] font-semibold tracking-wide text-foreground-muted uppercase">
              <span className="h-1.5 w-1.5 rounded-full bg-peach-accent" aria-hidden="true" />
              {eyebrow}
            </span>
            <span
              className={`inline-flex items-center rounded-full border px-3 py-1 font-mono text-[11px] font-semibold sm:hidden ${roleBadge.badgeClass}`}
            >
              {roleBadge.label}
            </span>
          </div>

          <h1 className="mt-3.5 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            {title}
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-foreground-muted sm:text-base">
            {description}
          </p>
        </div>

        {children}
      </main>
    </div>
  );
}
