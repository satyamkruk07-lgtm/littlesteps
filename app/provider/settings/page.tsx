import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LoadingState } from "@/components/parent/LoadingState";
import { LogOutIcon, ShieldCheckIcon } from "@/components/parent/ParentIcons";
import { ParentPageHeader } from "@/components/parent/ParentPageHeader";
import { VerificationBadge } from "@/components/provider/VerificationBadge";
import { logoutAction } from "@/features/auth/actions";
import { getOwnPrivacyControlsState } from "@/features/privacy/actions";
import { PrivacyRightsPanel } from "@/features/privacy/components/PrivacyRightsPanel";
import { ProviderPasswordResetButton } from "@/features/provider/components/ProviderPasswordResetButton";
import { requireRole } from "@/lib/auth/require-role";

export const metadata: Metadata = {
  title: "Settings · Provider Console · Little Steps",
  description: "Manage account security, password reset, and sign-out controls.",
};

async function ProviderSettingsContent() {
  const ctx = await requireRole(["provider"], { nextPath: "/provider/settings" });
  const privacyState = await getOwnPrivacyControlsState();

  return (
    <div>
      <ParentPageHeader
        eyebrow="Account Controls"
        title="Console"
        accentWord="Settings"
        description="Review your provider account, trigger a Supabase Auth password reset link, or manage your session."
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-8">
          <section className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6">
            <h2 className="text-base font-bold text-foreground">Organization Profile</h2>
            <p className="mt-1 text-sm text-foreground-muted">
              Update legal organization details, license number, or primary contact information.
            </p>
            <Link
              href="/provider/profile"
              className="mt-4 inline-flex items-center rounded-full bg-foreground px-5 py-2.5 text-sm font-semibold text-background hover:bg-foreground/90"
            >
              Open Profile Editor
            </Link>
          </section>

          <section className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6 space-y-4">
            <div>
              <h2 className="text-base font-bold text-foreground">Password &amp; Security</h2>
              <p className="mt-1 text-sm text-foreground-muted">
                Send a verified recovery email through Supabase Auth to change your password.
              </p>
            </div>
            <ProviderPasswordResetButton />
          </section>

          <section className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6">
            <h2 className="text-base font-bold text-foreground">Notification Preferences</h2>
            <p className="mt-1.5 text-sm text-foreground-muted">
              Alerts appear in your in-app{" "}
              <Link
                href="/provider/notifications"
                className="font-semibold text-foreground underline underline-offset-4"
              >
                Notifications inbox
              </Link>
              . Per-channel email/SMS preference tables are scheduled for a later phase.
            </p>
          </section>

          <section className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6">
            <h2 className="text-base font-bold text-foreground">Session</h2>
            <p className="mt-1 mb-4 text-sm text-foreground-muted">
              Sign out from this device securely.
            </p>
            <form action={logoutAction}>
              <button
                type="submit"
                className="inline-flex items-center gap-2 rounded-full border border-[#E8B2A7] bg-background px-5 py-2.5 text-sm font-semibold text-[#9E3121] hover:bg-[#FFF0EC]"
              >
                <LogOutIcon className="h-4 w-4" />
                Sign Out
              </button>
            </form>
          </section>

          <PrivacyRightsPanel
            role="provider"
            schemaReady={privacyState.schemaReady}
            consents={privacyState.consents}
            requests={privacyState.requests}
          />
        </div>

        <aside className="lg:col-span-4">
          <div className="rounded-[1.75rem] border border-foreground/8 bg-surface/85 p-6 space-y-4">
            <div className="flex items-center gap-2 text-mint-accent">
              <ShieldCheckIcon className="h-5 w-5" />
              <h2 className="text-sm font-bold text-foreground">Access Summary</h2>
            </div>
            <dl className="space-y-3 border-t border-foreground/8 pt-4 text-xs">
              <div>
                <dt className="text-foreground-muted">Email</dt>
                <dd className="mt-0.5 font-medium text-foreground break-all">
                  {ctx.email ?? "Verified"}
                </dd>
              </div>
              <div>
                <dt className="text-foreground-muted">Assigned role</dt>
                <dd className="mt-0.5 inline-flex rounded-full bg-peach-soft px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#8A3B24]">
                  provider (locked)
                </dd>
              </div>
              <div>
                <dt className="text-foreground-muted">Verification</dt>
                <dd className="mt-1">
                  {ctx.providerProfile ? (
                    <VerificationBadge status={ctx.providerProfile.verification_status} />
                  ) : (
                    <span className="text-foreground-muted">Not submitted</span>
                  )}
                </dd>
              </div>
            </dl>
          </div>
        </aside>
      </div>
    </div>
  );
}

export default function ProviderSettingsPage() {
  return (
    <Suspense fallback={<LoadingState cards={2} />}>
      <ProviderSettingsContent />
    </Suspense>
  );
}
