import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingState } from "@/components/parent/LoadingState";
import { ShieldCheckIcon } from "@/components/parent/ParentIcons";
import { ParentPageHeader } from "@/components/parent/ParentPageHeader";
import { ProviderAccountProfileForm } from "@/features/provider/components/ProviderAccountProfileForm";
import { ProviderOnboardingPanel } from "@/features/provider/components/ProviderOnboardingPanel";
import { requireRole } from "@/lib/auth/require-role";
import { formatDate } from "@/lib/parent/format";

export const metadata: Metadata = {
  title: "Provider Profile · Little Steps",
  description: "Manage organization identity, license details, and contact information.",
};

async function ProviderProfileContent() {
  const ctx = await requireRole(["provider"], { nextPath: "/provider/profile" });

  return (
    <div>
      <ParentPageHeader
        eyebrow="Organization & Contact"
        title="Provider"
        accentWord="Profile"
        description="Manage your legal organization details and primary account contact. Editing legal name or license number after review resets verification status to pending."
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          <section className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6 sm:p-8">
            <h2 className="text-lg font-bold text-foreground">
              Organization &amp; Verification Record
            </h2>
            <p className="mt-1 mb-5 text-xs text-foreground-muted">
              Verification status, reviewer notes, and admin approval flags are strictly
              controlled by platform administrators.
            </p>
            <ProviderOnboardingPanel providerProfile={ctx.providerProfile} />
          </section>

          <section className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6 sm:p-8">
            <h2 className="text-lg font-bold text-foreground">Account Contact Details</h2>
            <p className="mt-1 mb-5 text-xs text-foreground-muted">
              Stored on your private <code className="rounded bg-surface px-1 py-0.5 font-mono text-[10px]">public.profiles</code> record.
            </p>
            <ProviderAccountProfileForm
              initialFullName={ctx.profile?.full_name ?? ""}
              initialPhone={ctx.profile?.phone ?? null}
              initialCity={ctx.profile?.city ?? null}
              initialAvatarUrl={ctx.profile?.avatar_url ?? null}
            />
          </section>
        </div>

        <aside className="space-y-4 lg:col-span-4">
          <div className="rounded-[1.75rem] border border-foreground/8 bg-surface/85 p-6">
            <div className="flex items-center gap-2 text-mint-accent">
              <ShieldCheckIcon className="h-5 w-5" />
              <h2 className="text-sm font-bold text-foreground">Protected Fields</h2>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-foreground-muted">
              Providers can never approve their own profile, alter admin privileges, or view
              another provider&apos;s private records.
            </p>
            <dl className="mt-4 space-y-3 border-t border-foreground/8 pt-4 text-xs">
              <div>
                <dt className="text-foreground-muted">Email</dt>
                <dd className="mt-0.5 font-medium text-foreground break-all">
                  {ctx.email ?? "Verified"}
                </dd>
              </div>
              <div>
                <dt className="text-foreground-muted">Role</dt>
                <dd className="mt-0.5 inline-flex rounded-full bg-peach-soft px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#8A3B24]">
                  provider (locked)
                </dd>
              </div>
              {ctx.providerProfile?.verified_at ? (
                <div>
                  <dt className="text-foreground-muted">Last approved</dt>
                  <dd className="mt-0.5 font-medium text-foreground">
                    {formatDate(ctx.providerProfile.verified_at)}
                  </dd>
                </div>
              ) : null}
            </dl>
          </div>
        </aside>
      </div>
    </div>
  );
}

export default function ProviderProfilePage() {
  return (
    <Suspense fallback={<LoadingState cards={2} />}>
      <ProviderProfileContent />
    </Suspense>
  );
}
