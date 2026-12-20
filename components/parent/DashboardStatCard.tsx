import Link from "next/link";
import type { ReactNode } from "react";

export type StatTone = "peach" | "mint" | "sky" | "lavender";

const TONE_MAP: Record<StatTone, string> = {
  peach: "bg-peach-soft text-[#9E452C]",
  mint: "bg-mint-soft text-[#25634A]",
  sky: "bg-sky-soft text-[#255583]",
  lavender: "bg-lavender-soft text-[#543F93]",
};

export interface DashboardStatCardProps {
  label: string;
  value: number | string;
  hint?: string;
  icon: ReactNode;
  tone?: StatTone;
  href?: string;
}

export function DashboardStatCard({
  label,
  value,
  hint,
  icon,
  tone = "peach",
  href,
}: DashboardStatCardProps) {
  const inner = (
    <div className="flex h-full flex-col justify-between rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-5 shadow-[0_10px_30px_-24px_rgba(29,35,50,0.22)] transition duration-200 hover:-translate-y-0.5 hover:border-foreground/15 hover:shadow-[0_18px_38px_-24px_rgba(29,35,50,0.28)]">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-semibold tracking-wide text-foreground-muted uppercase">
          {label}
        </p>
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${TONE_MAP[tone]}`}
        >
          {icon}
        </span>
      </div>
      <div className="mt-4">
        <p className="text-3xl font-bold tracking-tight text-foreground tabular-nums">
          {value}
        </p>
        {hint ? (
          <p className="mt-1 text-xs text-foreground-muted">{hint}</p>
        ) : null}
      </div>
    </div>
  );

  if (href) {
    return (
      <Link
        href={href}
        className="block rounded-[1.5rem] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
      >
        {inner}
      </Link>
    );
  }

  return inner;
}
