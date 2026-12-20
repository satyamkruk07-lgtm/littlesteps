import Link from "next/link";
import type { ReactNode } from "react";

export interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  actionHref?: string;
  secondaryAction?: ReactNode;
}

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  actionHref,
  secondaryAction,
}: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center rounded-[1.75rem] border border-dashed border-foreground/15 bg-[#FFFDF9]/80 px-6 py-12 text-center">
      {icon ? (
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-surface text-peach-accent shadow-2xs">
          {icon}
        </div>
      ) : null}
      <h3 className="text-base font-semibold tracking-tight text-foreground">
        {title}
      </h3>
      <p className="mt-1.5 max-w-md text-sm leading-relaxed text-foreground-muted">
        {description}
      </p>
      {actionLabel && actionHref ? (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <Link
            href={actionHref}
            className="inline-flex items-center justify-center rounded-full bg-foreground px-5 py-2.5 text-sm font-semibold text-background transition hover:bg-foreground/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
          >
            {actionLabel}
          </Link>
          {secondaryAction}
        </div>
      ) : secondaryAction ? (
        <div className="mt-5">{secondaryAction}</div>
      ) : null}
    </div>
  );
}
