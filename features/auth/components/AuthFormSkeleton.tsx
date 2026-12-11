export function AuthFormSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading authentication form" className="space-y-4 animate-pulse">
      <div className="h-11 rounded-xl bg-surface-muted" />
      <div className="h-11 rounded-xl bg-surface-muted" />
      <div className="h-5 w-40 rounded bg-surface-muted" />
      <div className="h-11 rounded-full bg-surface-muted" />
    </div>
  );
}
