export function LoadingState({ cards = 3 }: { cards?: number }) {
  return (
    <div className="space-y-6 animate-pulse" aria-busy="true" aria-label="Loading content">
      <div className="flex flex-col gap-2">
        <div className="h-4 w-28 rounded-full bg-foreground/8" />
        <div className="h-8 w-64 rounded-xl bg-foreground/10" />
        <div className="h-4 w-96 max-w-full rounded-lg bg-foreground/6" />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: Math.max(cards, 2) }).map((_, i) => (
          <div
            key={i}
            className="h-28 rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9]/80 p-5"
          >
            <div className="h-3 w-24 rounded-full bg-foreground/8" />
            <div className="mt-5 h-7 w-14 rounded-lg bg-foreground/10" />
          </div>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="h-60 rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9]/80" />
        <div className="h-60 rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9]/80" />
      </div>
    </div>
  );
}
