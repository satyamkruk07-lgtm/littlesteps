import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LoadingState } from "@/components/parent/LoadingState";
import { LogOutIcon, ShieldCheckIcon } from "@/components/parent/ParentIcons";
import { ParentPageHeader } from "@/components/parent/ParentPageHeader";
import { logoutAction } from "@/features/auth/actions";
import { PasswordResetRequestButton } from "@/features/parent/components/SettingsActions";
import { getOwnPrivacyControlsState } from "@/features/privacy/actions";
import { PrivacyRightsPanel } from "@/features/privacy/components/PrivacyRightsPanel";
import { requireRole } from "@/lib/auth/require-role";
import { formatDate } from "@/lib/parent/format";

export const metadata: Metadata = {
  title: "Settings · Parent Studio · Little Steps",
  description: "Manage account security, password reset, and sign-out controls.",
};

async function SettingsContent() {
  const ctx = await requireRole(["parent"], { nextPath: "/parent/settings" });
  const privacyState = await getOwnPrivacyControlsState();

  return (
    <div>
      <ParentPageHeader
        eyebrow="Account Controls"
        title="Workspace"
        accentWord="Settings"
        description="Review your account details, send a secure Supabase password reset link, or manage your active session."
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-8">
          <section className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6">
            <h2 className="text-base font-bold text-foreground">Profile Settings</h2>
            <p className="mt-1 text-sm text-foreground-muted">
              Update your name, contact phone, city, or avatar URL from your profile page.
            </p>
            <Link
              href="/parent/profile"
              className="mt-4 inline-flex items-center rounded-full bg-foreground px-5 py-2.5 text-sm font-semibold text-background transition hover:bg-foreground/90"
            >
              Open Profile Editor
            </Link>
          </section>

          <section className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6 space-y-4">
            <div>
              <h2 className="text-base font-bold text-foreground">Password & Security</h2>
              <p className="mt-1 text-sm text-foreground-muted">
                Request a verified recovery link via Supabase Auth to set a new password safely.
              </p>
            </div>
            <PasswordResetRequestButton />
          </section>

          <section className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6">
            <h2 className="text-base font-bold text-foreground">Notification Preferences</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-foreground-muted">
              Booking and subscription updates are delivered to your in-app{" "}
              <Link
                href="/parent/notifications"
                className="font-semibold text-foreground underline underline-offset-4"
              >
                Notifications inbox
              </Link>
              . Per-channel email/SMS preference toggles are not yet backed by a database table
              and will be added in a later phase.
            </p>
          </section>

          <section className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6">
            <h2 className="text-base font-bold text-foreground">Session</h2>
            <p className="mt-1 mb-4 text-sm text-foreground-muted">
              Sign out from this browser session securely.
            </p>
            <form action={logoutAction}>
              <button
                type="submit"
                className="inline-flex items-center gap-2 rounded-full border border-[#E8B2A7] bg-background px-5 py-2.5 text-sm font-semibold text-[#9E3121] transition hover:bg-[#FFF0EC]"
              >
                <LogOutIcon className="h-4 w-4" />
                Sign Out
              </button>
            </form>
          </section>

          <PrivacyRightsPanel
            role="parent"
            schemaReady={privacyState.schemaReady}
            consents={privacyState.consents}
            requests={privacyState.requests}
          />
        </div>

        <aside className="space-y-4 lg:col-span-4">
          <div className="rounded-[1.75rem] border border-foreground/8 bg-surface/85 p-6">
            <div className="flex items-center gap-2 text-mint-accent">
              <ShieldCheckIcon className="h-5 w-5" />
              <h2 className="text-sm font-bold text-foreground">Account Summary</h2>
            </div>

            <dl className="mt-4 space-y-3 border-t border-foreground/8 pt-4 text-xs">
              <div>
                <dt className="text-foreground-muted">Signed-in email</dt>
                <dd className="mt-0.5 font-medium text-foreground break-all">
                  {ctx.email ?? "Verified"}
                </dd>
              </div>
              <div>
                <dt className="text-foreground-muted">Email verification</dt>
                <dd className="mt-0.5 font-semibold text-[#1E543E]">
                  {ctx.emailConfirmed ? "Verified" : "Unconfirmed"}
                </dd>
              </div>
              <div>
                <dt className="text-foreground-muted">Assigned role</dt>
                <dd className="mt-0.5 inline-flex rounded-full bg-mint-soft px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#1E543E]">
                  Parent (Server-Locked)
                </dd>
              </div>
              {ctx.profile?.created_at ? (
                <div>
                  <dt className="text-foreground-muted">Created</dt>
                  <dd className="mt-0.5 font-medium text-foreground">
                    {formatDate(ctx.profile.created_at)}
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

export default function ParentSettingsPage() {
  return (
    <Suspense fallback={<LoadingState cards={2} />}>
      <SettingsContent />
    </Suspense>
  );
}
