import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountShell } from "@/components/auth/AccountShell";
import { ProtectedRouteSkeleton } from "@/components/auth/ProtectedRouteSkeleton";
import { ParentProfileForm } from "@/features/parent/components/ParentProfileForm";
import { requireRole } from "@/lib/auth/require-role";

export const metadata: Metadata = {
  title: "Parent Account · Little Steps",
  description: "Manage your Little Steps parent profile and account details.",
};

async function ParentLandingContent() {
  const ctx = await requireRole(["parent"], { nextPath: "/parent" });
  const displayName =
    ctx.profile?.full_name?.trim() || ctx.email || "Little Steps Parent";

  return (
    <AccountShell
      role="parent"
      displayName={displayName}
      email={ctx.email}
      eyebrow="Parent Workspace"
      title={`Welcome, ${displayName}`}
      description="Your parent account is verified and isolated under PostgreSQL row-level security. Keep your contact profile up to date below while full booking and child workflows launch in Phase 6."
    >
      <div className="grid gap-6 lg:grid-cols-12">
        <section className="rounded-[2rem] border border-foreground/10 bg-[#FFFDF9]/92 p-6 shadow-xs lg:col-span-7">
          <h2 className="text-lg font-bold text-foreground">Parent Profile Details</h2>
          <p className="mt-1 text-sm text-foreground-muted">
            Updates save directly to <code className="rounded bg-surface px-1.5 py-0.5 font-mono text-xs">public.profiles</code> for your own user ID only.
          </p>
          <div className="mt-5">
            <ParentProfileForm
              initialFullName={ctx.profile?.full_name ?? ""}
              initialPhone={ctx.profile?.phone ?? null}
              initialCity={ctx.profile?.city ?? null}
            />
          </div>
        </section>

        <aside className="rounded-[2rem] border border-foreground/10 bg-surface p-6 lg:col-span-5">
          <p className="font-mono text-xs font-semibold tracking-wider text-foreground-muted uppercase">
            Roadmap · Phase 6
          </p>
          <h2 className="mt-2 text-lg font-bold text-foreground">
            Parent Dashboard &amp; Bookings Next
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-foreground-muted">
            Child profile management, daycare center filtering, live slot availability, and hourly,
            daily, overnight, and monthly booking workflows will be delivered in Phase 6.
          </p>
          <dl className="mt-5 space-y-2 rounded-2xl border border-foreground/10 bg-background/80 p-4 text-xs">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-foreground-muted">Verified Role</dt>
              <dd className="font-mono font-semibold text-foreground">parent</dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-foreground-muted">Account Scope</dt>
              <dd className="font-mono text-foreground">Own profile &amp; child records only</dd>
            </div>
          </dl>
        </aside>
      </div>
    </AccountShell>
  );
}

export default function ParentPage() {
  return (
    <Suspense fallback={<ProtectedRouteSkeleton />}>
      <ParentLandingContent />
    </Suspense>
  );
}
