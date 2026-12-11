import type { AuthenticatedRoleContext } from "@/types/auth";

export interface AdminAccountOverviewProps {
  context: AuthenticatedRoleContext;
}

export function AdminAccountOverview({ context }: AdminAccountOverviewProps) {
  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <section className="rounded-[2rem] border border-foreground/10 bg-[#FFFDF9]/92 p-6 shadow-xs lg:col-span-7">
        <p className="font-mono text-xs font-semibold tracking-wider text-foreground-muted uppercase">
          Trusted Authorization State
        </p>
        <h2 className="mt-2 text-xl font-bold text-foreground">
          Database-Verified Administrator Identity
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-foreground-muted">
          Administrative privileges for this session were verified directly against{" "}
          <code className="rounded bg-surface px-1.5 py-0.5 font-mono text-xs text-foreground">
            public.admin_users
          </code>{" "}
          on the server. Metadata fields and client claims are ignored.
        </p>

        <dl className="mt-6 space-y-3 rounded-2xl border border-foreground/10 bg-surface/80 p-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <dt className="text-foreground-muted">Account ID</dt>
            <dd className="font-mono text-xs font-semibold text-foreground">
              {context.userId}
            </dd>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <dt className="text-foreground-muted">Authenticated Email</dt>
            <dd className="font-medium text-foreground">
              {context.email ?? "Verified"}
            </dd>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <dt className="text-foreground-muted">Allowlist Status</dt>
            <dd className="rounded-full bg-mint-soft px-3 py-0.5 font-mono text-xs font-semibold text-[#1E543E]">
              admin_users.is_active = true
            </dd>
          </div>
        </dl>
      </section>

      <aside className="rounded-[2rem] border border-foreground/10 bg-surface p-6 lg:col-span-5">
        <p className="font-mono text-xs font-semibold tracking-wider text-foreground-muted uppercase">
          Roadmap · Phase 8
        </p>
        <h2 className="mt-2 text-lg font-bold text-foreground">
          Admin Verification Dashboard Next
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-foreground-muted">
          Phase 5 provides strict authentication, route locking, and session isolation. The
          administrative review queue, document moderation workspace, and center verification controls
          will be added in Phase 8 without placeholder metrics.
        </p>
      </aside>
    </div>
  );
}
