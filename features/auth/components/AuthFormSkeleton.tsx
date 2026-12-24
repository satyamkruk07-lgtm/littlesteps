export function AuthFormSkeleton({
  variant = "default",
}: {
  variant?: "login" | "signup" | "default";
}) {
  if (variant === "signup") {
    return (
      <div
        aria-busy="true"
        aria-label="Loading registration form"
        className="min-h-[540px] space-y-4 animate-pulse"
      >
        <div className="grid grid-cols-2 gap-2.5">
          <div className="h-12 rounded-2xl bg-surface-muted" />
          <div className="h-12 rounded-2xl bg-surface-muted" />
        </div>
        <div className="h-11 rounded-xl bg-surface-muted" />
        <div className="h-11 rounded-xl bg-surface-muted" />
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="h-11 rounded-xl bg-surface-muted" />
          <div className="h-11 rounded-xl bg-surface-muted" />
        </div>
        <div className="h-16 rounded-2xl bg-surface-muted" />
        <div className="h-16 rounded-2xl bg-surface-muted" />
        <div className="h-12 rounded-full bg-surface-muted" />
      </div>
    );
  }

  if (variant === "login") {
    return (
      <div
        aria-busy="true"
        aria-label="Loading sign-in form"
        className="min-h-[290px] space-y-4 animate-pulse"
      >
        <div className="h-11 rounded-xl bg-surface-muted" />
        <div className="h-11 rounded-xl bg-surface-muted" />
        <div className="h-5 w-40 rounded bg-surface-muted" />
        <div className="h-12 rounded-full bg-surface-muted" />
      </div>
    );
  }

  return (
    <div aria-busy="true" aria-label="Loading authentication form" className="min-h-[220px] space-y-4 animate-pulse">
      <div className="h-11 rounded-xl bg-surface-muted" />
      <div className="h-11 rounded-xl bg-surface-muted" />
      <div className="h-5 w-40 rounded bg-surface-muted" />
      <div className="h-11 rounded-full bg-surface-muted" />
    </div>
  );
}
