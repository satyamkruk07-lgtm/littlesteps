import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingState } from "@/components/parent/LoadingState";
import { LogOutIcon, ShieldCheckIcon } from "@/components/parent/ParentIcons";
import { ParentPageHeader } from "@/components/parent/ParentPageHeader";
import { AdminPasswordResetButton } from "@/features/admin/components/AdminSettingsActions";
import { logoutAction } from "@/features/auth/actions";
import { requireRole } from "@/lib/auth/require-role";

export const metadata: Metadata = {
  title: "Admin Settings · Little Steps",
  description: "Trusted administrator identity, password reset, session control, and security guarantees.",
};

async function AdminSettingsContent() {
  const ctx = await requireRole(["admin"], { nextPath: "/admin/settings" });
  const displayName = ctx.profile?.full_name?.trim() || ctx.email || "Administrator";

  return (
    <div className="space-y-6">
      <ParentPageHeader
        eyebrow="System"
        title="Admin"
        accentWord="Settings"
        description="Manage your password, sign out safely, and inspect how database-backed administrator authorization protects this console."
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <section className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6 lg:col-span-7 space-y-5">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-mint-soft text-[#1E543E]">
              <ShieldCheckIcon className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-lg font-bold text-foreground">
                Verified Administrator Session
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-foreground-muted">
                Access is checked server-side on every request against{" "}
                <code className="rounded bg-surface px-1 py-0.5 font-mono text-[11px] text-foreground">
                  public.admin_users
                </code>{" "}
                and reinforced by PostgreSQL RLS helper{" "}
                <code className="rounded bg-surface px-1 py-0.5 font-mono text-[11px] text-foreground">
                  public.is_admin()
                </code>
                .
              </p>
            </div>
          </div>

          <dl className="space-y-3 rounded-2xl border border-foreground/10 bg-surface/75 p-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-foreground-muted">Display Name</dt>
              <dd className="font-semibold text-foreground">{displayName}</dd>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-foreground-muted">Account ID</dt>
              <dd className="font-mono text-xs text-foreground">{ctx.userId}</dd>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-foreground-muted">Authenticated Email</dt>
              <dd className="font-medium text-foreground">{ctx.email ?? "Verified"}</dd>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-foreground-muted">Allowlist State</dt>
              <dd className="rounded-full bg-mint-soft px-3 py-0.5 font-mono text-[11px] font-semibold text-[#1E543E]">
                admin_users.is_active = true
              </dd>
            </div>
          </dl>

          <div className="space-y-3 border-t border-foreground/8 pt-5">
            <h3 className="text-sm font-bold text-foreground">Credentials &amp; Sign Out</h3>
            <p className="text-xs text-foreground-muted">
              Send a Supabase Auth recovery email to rotate your password, or end your current session.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <AdminPasswordResetButton />
              <form action={logoutAction}>
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 rounded-full bg-foreground px-5 py-2.5 text-sm font-semibold text-background hover:bg-foreground/90"
                >
                  <LogOutIcon className="h-4 w-4" />
                  Sign Out
                </button>
              </form>
            </div>
          </div>
        </section>

        <aside className="rounded-[1.75rem] border border-foreground/8 bg-surface/80 p-6 lg:col-span-5 space-y-4">
          <p className="font-mono text-[11px] font-semibold tracking-wider text-foreground-muted uppercase">
            Role Lock Guarantees
          </p>
          <h2 className="text-base font-bold text-foreground">
            Self-Promotion Blocked by Design
          </h2>
          <ul className="space-y-2.5 text-xs leading-relaxed text-foreground-muted">
            <li>
              • Public signup (<code className="font-mono text-[10px]">/signup</code>) can never create or update{" "}
              <code className="font-mono text-[10px]">public.admin_users</code> records.
            </li>
            <li>
              • Client metadata, localStorage, and query parameters are ignored during server role resolution.
            </li>
            <li>
              • New administrators must be provisioned explicitly by an existing operator directly inside PostgreSQL.
            </li>
            <li>
              • Active admins are isolated from Parent-only RPCs and tables by migration{" "}
              <code className="font-mono text-[10px]">20261212112000_admin_parent_role_isolation.sql</code>{" "}
              once applied to the target Supabase project.
            </li>
            <li>
              • Private credentials in <code className="font-mono text-[10px]">provider-documents</code> remain inaccessible to anon and non-admin callers.
            </li>
          </ul>
        </aside>
      </div>
    </div>
  );
}

export default function AdminSettingsPage() {
  return (
    <Suspense fallback={<LoadingState cards={2} />}>
      <AdminSettingsContent />
    </Suspense>
  );
}
