import Link from "next/link";

export interface ErrorStateProps {
  title?: string;
  message: string;
  retryHref?: string;
  retryLabel?: string;
}

export function ErrorState({
  title = "We couldn't load this right now",
  message,
  retryHref,
  retryLabel = "Return to Overview",
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className="rounded-[1.75rem] border border-[#E3A69A] bg-[#FFF4F1] px-6 py-5 text-[#8A2C1D]"
    >
      <p className="text-sm font-semibold">{title}</p>
      <p className="mt-1 text-sm leading-relaxed text-[#8A2C1D]/90">{message}</p>
      {retryHref ? (
        <Link
          href={retryHref}
          className="mt-4 inline-flex items-center rounded-full border border-[#D88F81] bg-background px-4 py-2 text-xs font-semibold text-[#8A2C1D] transition hover:bg-[#FFF9F7]"
        >
          {retryLabel}
        </Link>
      ) : null}
    </div>
  );
}
