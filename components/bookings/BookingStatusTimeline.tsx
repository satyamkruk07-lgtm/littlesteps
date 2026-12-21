import { formatDate } from "@/lib/parent/format";
import type { BookingStatus } from "@/types/parent";

export interface BookingStatusTimelineProps {
  status: BookingStatus;
  createdAt: string;
  statusChangedAt: string;
}

const HAPPY_STEPS: Array<{ key: "requested" | "accepted" | "completed"; label: string; desc: string }> = [
  {
    key: "requested",
    label: "Pending Review",
    desc: "Request submitted & 1 capacity spot held",
  },
  {
    key: "accepted",
    label: "Accepted",
    desc: "Centre confirmed care & contact access enabled",
  },
  {
    key: "completed",
    label: "Completed",
    desc: "Session finished & review unlocked",
  },
];

export function BookingStatusTimeline({
  status,
  createdAt,
  statusChangedAt,
}: BookingStatusTimelineProps) {
  const isRejected = status === "rejected";
  const isCancelled = status === "cancelled";
  const isTerminalBranch = isRejected || isCancelled;

  const activeIdx =
    status === "requested"
      ? 0
      : status === "accepted"
        ? 1
        : status === "completed"
          ? 2
          : -1;

  return (
    <div className="rounded-2xl border border-foreground/8 bg-surface/55 p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-mono text-[10px] font-semibold tracking-wider text-foreground-muted uppercase">
          Booking Lifecycle
        </p>
        <p className="font-mono text-[10px] text-foreground-muted">
          Submitted {formatDate(createdAt)} · Updated {formatDate(statusChangedAt)}
        </p>
      </div>

      <ol className="grid gap-3 sm:grid-cols-3" aria-label="Booking status progression">
        {HAPPY_STEPS.map((step, idx) => {
          const isCompletedStep =
            status === "completed" || (!isTerminalBranch && idx < activeIdx);
          const isCurrent = !isTerminalBranch && idx === activeIdx;
          const isSkipped = isTerminalBranch && idx > 0;

          return (
            <li
              key={step.key}
              className={`rounded-xl border p-3 transition ${
                isCurrent
                  ? "border-foreground bg-[#FFFDF9] shadow-2xs"
                  : isCompletedStep
                    ? "border-[#9CD5BE] bg-mint-soft/45"
                    : "border-foreground/8 bg-background/60 opacity-70"
              }`}
            >
              <div className="flex items-center gap-2">
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-bold ${
                    isCurrent
                      ? "bg-foreground text-background"
                      : isCompletedStep
                        ? "bg-mint-accent text-white"
                        : "bg-surface-muted text-foreground-muted"
                  }`}
                >
                  {isCompletedStep && !isCurrent ? "✓" : idx + 1}
                </span>
                <p className="text-xs font-bold text-foreground">{step.label}</p>
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-foreground-muted">
                {isSkipped ? "Not reached" : step.desc}
              </p>
            </li>
          );
        })}
      </ol>

      {isTerminalBranch ? (
        <div
          className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
            isRejected
              ? "border-[#E8B2A7] bg-[#FFF0EC] text-[#8A2C1D]"
              : "border-foreground/15 bg-surface-muted text-foreground"
          }`}
        >
          <p className="font-semibold">
            {isRejected
              ? "Terminal status: Rejected — capacity slot was released back to live availability."
              : "Terminal status: Cancelled — capacity slot was released back to live availability."}
          </p>
          <span className="font-mono text-[10px] opacity-80">
            {formatDate(statusChangedAt)}
          </span>
        </div>
      ) : null}
    </div>
  );
}
