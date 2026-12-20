export interface ChartDatum {
  label: string;
  count: number;
}

export interface MetricBarChartProps {
  title: string;
  subtitle?: string;
  data: ChartDatum[];
  tone?: "peach" | "mint" | "sky" | "lavender" | "ink";
}

const BAR_COLORS: Record<NonNullable<MetricBarChartProps["tone"]>, string> = {
  peach: "bg-peach-accent",
  mint: "bg-mint-accent",
  sky: "bg-sky-accent",
  lavender: "bg-lavender-accent",
  ink: "bg-foreground",
};

export function MetricBarChart({
  title,
  subtitle,
  data,
  tone = "ink",
}: MetricBarChartProps) {
  const max = Math.max(1, ...data.map((d) => d.count));
  const total = data.reduce((sum, d) => sum + d.count, 0);

  return (
    <section className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6 shadow-[0_12px_30px_-24px_rgba(29,35,50,0.2)]">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-foreground">{title}</h2>
          {subtitle ? (
            <p className="mt-0.5 text-xs text-foreground-muted">{subtitle}</p>
          ) : null}
        </div>
        <span className="rounded-full bg-surface px-2.5 py-0.5 font-mono text-[11px] font-semibold text-foreground tabular-nums">
          Total: {total}
        </span>
      </div>

      {total === 0 ? (
        <div className="mt-6 flex h-36 items-center justify-center rounded-2xl border border-dashed border-foreground/12 bg-surface/40 text-xs text-foreground-muted">
          No recorded data in this period yet.
        </div>
      ) : (
        <div
          className="mt-6 grid items-end gap-3 h-44"
          style={{ gridTemplateColumns: `repeat(${data.length}, minmax(0, 1fr))` }}
          role="img"
          aria-label={`${title}: ${data.map((d) => `${d.label} ${d.count}`).join(", ")}`}
        >
          {data.map((d) => {
            const pct = Math.max(d.count > 0 ? 8 : 2, Math.round((d.count / max) * 100));
            return (
              <div key={d.label} className="flex h-full flex-col items-center justify-end gap-1.5">
                <span className="font-mono text-[11px] font-bold text-foreground tabular-nums">
                  {d.count}
                </span>
                <div className="flex w-full flex-1 items-end justify-center">
                  <div
                    className={`w-full max-w-[44px] rounded-t-xl transition-all duration-300 ${
                      d.count > 0 ? BAR_COLORS[tone] : "bg-foreground/10"
                    }`}
                    style={{ height: `${pct}%` }}
                  />
                </div>
                <span className="truncate max-w-full font-mono text-[10px] text-foreground-muted">
                  {d.label}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

export function HorizontalDistributionList({
  title,
  subtitle,
  items,
}: {
  title: string;
  subtitle?: string;
  items: Array<{ label: string; count: number; colorClass: string }>;
}) {
  const total = items.reduce((sum, i) => sum + i.count, 0);

  return (
    <section className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6 shadow-[0_12px_30px_-24px_rgba(29,35,50,0.2)]">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-foreground">{title}</h2>
          {subtitle ? (
            <p className="mt-0.5 text-xs text-foreground-muted">{subtitle}</p>
          ) : null}
        </div>
        <span className="font-mono text-[11px] font-semibold text-foreground-muted tabular-nums">
          n = {total}
        </span>
      </div>

      <div className="mt-5 space-y-3">
        {items.map((item) => {
          const pct = total > 0 ? Math.round((item.count / total) * 100) : 0;
          return (
            <div key={item.label} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-foreground">{item.label}</span>
                <span className="font-mono text-[11px] text-foreground-muted tabular-nums">
                  {item.count} ({pct}%)
                </span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-surface-muted">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${item.colorClass}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
