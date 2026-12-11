import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { BrandLogoMark } from "@/components/layout/BrandLogoMark";

export interface AuthShellProps {
  eyebrow: string;
  titlePrefix: string;
  titleAccent: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
}

export function AuthShell({
  eyebrow,
  titlePrefix,
  titleAccent,
  subtitle,
  children,
  footer,
}: AuthShellProps) {
  return (
    <div className="bg-pastel-mesh min-h-screen flex flex-col justify-between px-4 py-6 sm:px-6 lg:px-10">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between">
        <Link
          href="/"
          className="inline-flex items-center gap-2.5 rounded-full border border-foreground/10 bg-[#FFFDF9]/85 py-1.5 pl-1.5 pr-4 shadow-2xs backdrop-blur-md transition hover:bg-[#FFFDF9] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
        >
          <BrandLogoMark />
          <span className="flex flex-col leading-tight">
            <span className="text-sm font-bold tracking-tight text-foreground">
              Little Steps
            </span>
            <span className="font-mono text-[9px] font-medium tracking-wider text-foreground-muted uppercase">
              24×7 Childcare
            </span>
          </span>
        </Link>

        <Link
          href="/"
          className="inline-flex items-center gap-1.5 rounded-full border border-foreground/12 bg-[#FFFDF9]/80 px-4 py-2 text-xs font-semibold text-foreground shadow-2xs transition hover:bg-[#FFFDF9] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground sm:text-sm"
        >
          <span aria-hidden="true">←</span>
          Back to Campus
        </Link>
      </header>

      <main
        id="main-content"
        className="mx-auto my-8 grid w-full max-w-6xl gap-8 lg:my-10 lg:grid-cols-12 lg:items-center"
      >
        {/* Lightweight architectural context panel (no WebGL overhead on auth forms) */}
        <aside className="hidden lg:col-span-5 lg:flex lg:flex-col lg:gap-5">
          <div className="overflow-hidden rounded-[2rem] border border-foreground/10 bg-[#FFFDF9]/80 p-3 shadow-[0_24px_65px_-34px_rgba(29,35,50,0.22)]">
            <div className="relative aspect-[4/3] overflow-hidden rounded-[1.5rem] bg-surface">
              <Image
                src="/images/experience/campus-fallback.webp"
                alt="Little Steps contemporary timber-and-glass childcare campus"
                fill
                sizes="(max-width: 1024px) 0px, 420px"
                className="object-cover"
                priority
              />
            </div>
            <div className="px-3 pt-4 pb-2">
              <p className="font-mono text-[11px] font-semibold tracking-wider text-foreground-muted uppercase">
                Verified Role Isolation
              </p>
              <p className="mt-1.5 text-sm leading-relaxed text-foreground-muted">
                Parent profiles, provider verification workflows, and restricted
                administrative controls are enforced independently on the server and
                inside PostgreSQL row-level security.
              </p>
            </div>
          </div>
        </aside>

        {/* Auth Form Card */}
        <section className="mx-auto w-full max-w-lg rounded-[2rem] border border-foreground/10 bg-[#FFFDF9]/92 p-6 shadow-[0_24px_65px_-34px_rgba(29,35,50,0.22)] backdrop-blur-md sm:p-8 lg:col-span-7 lg:max-w-xl">
          <span className="inline-flex items-center gap-2 rounded-full border border-foreground/10 bg-surface px-3.5 py-1 font-mono text-[11px] font-semibold tracking-wide text-foreground-muted uppercase">
            <span className="h-1.5 w-1.5 rounded-full bg-peach-accent" aria-hidden="true" />
            {eyebrow}
          </span>

          <h1 className="mt-3.5 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            {titlePrefix}{" "}
            <span className="font-serif font-medium italic text-[#C95B34]">
              {titleAccent}
            </span>
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-foreground-muted">
            {subtitle}
          </p>

          <div className="mt-6">{children}</div>

          {footer ? (
            <div className="mt-6 border-t border-foreground/10 pt-5 text-sm text-foreground-muted">
              {footer}
            </div>
          ) : null}
        </section>
      </main>

      <footer className="mx-auto w-full max-w-6xl text-center text-xs text-foreground-muted">
        Little Steps · Cookie-based SSR session verification with strict role access control.
      </footer>
    </div>
  );
}
