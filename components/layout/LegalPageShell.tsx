import Link from "next/link";
import type { ReactNode } from "react";
import { BrandLogoMark } from "@/components/layout/BrandLogoMark";

export interface LegalPageShellProps {
  badge: string;
  title: string;
  accentWord: string;
  effectiveVersion: string;
  summary: string;
  children: ReactNode;
}

export function LegalPageShell({
  badge,
  title,
  accentWord,
  effectiveVersion,
  summary,
  children,
}: LegalPageShellProps) {
  return (
    <div className="min-h-screen bg-[#FAF2E8] text-foreground">
      <header className="border-b border-foreground/10 bg-[#FAF2E8]/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1120px] items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <BrandLogoMark />
            <div>
              <span className="block text-base font-bold tracking-tight">
                Little Steps
              </span>
              <span className="block font-mono text-[10px] tracking-wider text-foreground-muted uppercase">
                Trusted 24×7 Childcare
              </span>
            </div>
          </Link>
          <nav aria-label="Legal navigation" className="flex flex-wrap items-center gap-4 text-xs font-medium text-foreground-muted">
            <Link href="/privacy" className="inline-block py-1.5 hover:text-foreground">
              Privacy
            </Link>
            <Link href="/terms" className="inline-block py-1.5 hover:text-foreground">
              Terms
            </Link>
            <Link href="/cookies" className="inline-block py-1.5 hover:text-foreground">
              Cookies
            </Link>
            <Link
              href="/login"
              className="rounded-full bg-foreground px-3.5 py-2 font-semibold text-background hover:bg-foreground/90"
            >
              Sign In
            </Link>
          </nav>
        </div>
      </header>

      <main id="main-content" className="mx-auto max-w-[1120px] px-4 py-12 sm:px-6 lg:py-16">
        <div className="rounded-[2rem] border border-foreground/10 bg-[#FFFDF9] p-6 shadow-[0_18px_45px_-30px_rgba(29,35,50,0.22)] sm:p-10">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#E9C98E] bg-sun-soft px-3.5 py-1 font-mono text-[11px] font-semibold text-[#6D4E10]">
            {badge}
          </div>

          <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">
            {title}{" "}
            <span className="font-serif font-normal italic text-peach-accent">
              {accentWord}
            </span>
          </h1>
          <p className="mt-3 max-w-3xl text-sm leading-relaxed text-foreground-muted sm:text-base">
            {summary}
          </p>

          <div
            role="note"
            className="mt-6 rounded-2xl border border-[#AFCDE9] bg-sky-soft/55 px-4 py-3 text-xs leading-relaxed text-[#224A70]"
          >
            <strong>Technical Draft Notice (Version {effectiveVersion}):</strong>{" "}
            This document accurately describes Little Steps&apos; technical data flows
            and security controls as of this milestone. It is a pre-launch engineering
            draft requiring owner legal-entity completion and qualified legal counsel
            sign-off prior to unrestricted public launch.
          </div>

          <div className="mt-8 space-y-8 text-sm leading-relaxed text-foreground-muted [&_h2]:text-lg [&_h2]:font-bold [&_h2]:text-foreground [&_h3]:font-semibold [&_h3]:text-foreground [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1.5">
            {children}
          </div>
        </div>
      </main>
    </div>
  );
}
