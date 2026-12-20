import type { ReactNode } from "react";

export interface ParentPageHeaderProps {
  eyebrow?: string;
  title: string;
  accentWord?: string;
  description?: string;
  actions?: ReactNode;
}

export function ParentPageHeader({
  eyebrow,
  title,
  accentWord,
  description,
  actions,
}: ParentPageHeaderProps) {
  return (
    <div className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow ? (
          <p className="inline-flex items-center gap-2 font-mono text-[11px] font-semibold tracking-wider text-foreground-muted uppercase">
            <span className="h-1.5 w-1.5 rounded-full bg-peach-accent" aria-hidden="true" />
            {eyebrow}
          </p>
        ) : null}
        <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-foreground sm:text-[2rem] sm:leading-[1.15]">
          {title}
          {accentWord ? (
            <>
              {" "}
              <span className="font-serif italic font-medium text-peach-accent">
                {accentWord}
              </span>
            </>
          ) : null}
        </h1>
        {description ? (
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-foreground-muted">
            {description}
          </p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">{actions}</div>
      ) : null}
    </div>
  );
}
