import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountShell } from "@/components/auth/AccountShell";
import { ProtectedRouteSkeleton } from "@/components/auth/ProtectedRouteSkeleton";
import { ProviderOnboardingPanel } from "@/features/provider/components/ProviderOnboardingPanel";
import { requireRole } from "@/lib/auth/require-role";
import { ensureProviderOnboardingFromMetadata } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Provider Workspace · Little Steps",
  description: "Track provider verification status and manage organization onboarding details.",
};

async function ProviderLandingContent() {
  const ctx = await requireRole(["provider"], { nextPath: "/provider" });

  let providerProfile = ctx.providerProfile;
  if (!providerProfile && ctx.profile?.role === "provider") {
    const supabase = await createClient();
    providerProfile = await ensureProviderOnboardingFromMetadata(supabase, ctx);
  }

  const displayName =
    providerProfile?.organization_name ||
    ctx.profile?.full_name?.trim() ||
    ctx.email ||
    "Care Provider";

  return (
    <AccountShell
      role="provider"
      displayName={displayName}
      email={ctx.email}
      eyebrow="Provider Workspace"
      title={`Welcome, ${displayName}`}
      description="View your verification application status and keep your organization details current. Centers can only be published publicly after an administrator approves verification."
    >
      <div className="grid gap-6 lg:grid-cols-12">
        <section className="rounded-[2rem] border border-foreground/10 bg-[#FFFDF9]/92 p-6 shadow-xs lg:col-span-8">
          <h2 className="text-lg font-bold text-foreground">
            Organization Onboarding &amp; Verification Status
          </h2>
          <p className="mt-1 text-sm text-foreground-muted">
            Verification status is controlled exclusively by administrators on{" "}
            <code className="rounded bg-surface px-1.5 py-0.5 font-mono text-xs">
              public.provider_profiles
            </code>
            .
          </p>
          <div className="mt-5">
            <ProviderOnboardingPanel providerProfile={providerProfile} />
          </div>
        </section>

        <aside className="rounded-[2rem] border border-foreground/10 bg-surface p-6 lg:col-span-4">
          <p className="font-mono text-xs font-semibold tracking-wider text-foreground-muted uppercase">
            Roadmap · Phase 7
          </p>
          <h2 className="mt-2 text-lg font-bold text-foreground">
            Full Provider Console Next
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-foreground-muted">
            Document upload workflows, center creation, caregiver listings, availability slots, and
            booking approvals arrive in Phase 7 once verification workflows are connected.
          </p>
          <dl className="mt-5 space-y-2 rounded-2xl border border-foreground/10 bg-background/80 p-4 text-xs">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-foreground-muted">Verified Role</dt>
              <dd className="font-mono font-semibold text-foreground">provider</dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-foreground-muted">Publishing Gate</dt>
              <dd className="font-mono text-foreground">
                {providerProfile?.verification_status === "approved"
                  ? "eligible"
                  : "admin approval required"}
              </dd>
            </div>
          </dl>
        </aside>
      </div>
    </AccountShell>
  );
}

export default function ProviderPage() {
  return (
    <Suspense fallback={<ProtectedRouteSkeleton />}>
      <ProviderLandingContent />
    </Suspense>
  );
}
