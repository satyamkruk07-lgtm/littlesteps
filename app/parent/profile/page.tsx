import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingState } from "@/components/parent/LoadingState";
import { ShieldCheckIcon } from "@/components/parent/ParentIcons";
import { ParentPageHeader } from "@/components/parent/ParentPageHeader";
import { ParentProfileForm } from "@/features/parent/components/ParentProfileForm";
import { requireRole } from "@/lib/auth/require-role";
import { formatDate } from "@/lib/parent/format";

export const metadata: Metadata = {
  title: "My Profile · Parent Studio · Little Steps",
  description: "View and update your parent profile contact details securely.",
};

async function ProfileContent() {
  const ctx = await requireRole(["parent"], { nextPath: "/parent/profile" });

  return (
    <div>
      <ParentPageHeader
        eyebrow="Family Account"
        title="Parent"
        accentWord="Profile"
        description="Keep your contact details up to date. Your phone number stays private and is shared with a daycare center only after a booking is accepted."
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <section className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6 shadow-[0_14px_34px_-26px_rgba(29,35,50,0.2)] sm:p-8 lg:col-span-8">
          <h2 className="text-lg font-bold text-foreground">Editable Contact Information</h2>
          <p className="mt-1 mb-6 text-xs text-foreground-muted">
            Updates are validated server-side and scoped strictly to your own account.
          </p>

          <ParentProfileForm
            initialFullName={ctx.profile?.full_name ?? ""}
            initialPhone={ctx.profile?.phone ?? null}
            initialCity={ctx.profile?.city ?? null}
            initialAvatarUrl={ctx.profile?.avatar_url ?? null}
          />
        </section>

        <aside className="space-y-4 lg:col-span-4">
          <div className="rounded-[1.75rem] border border-foreground/8 bg-surface/85 p-6">
            <div className="flex items-center gap-2 text-mint-accent">
              <ShieldCheckIcon className="h-5 w-5" />
              <h2 className="text-sm font-bold text-foreground">Protected Identity Fields</h2>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-foreground-muted">
              Account role, user ID, and security permissions are enforced at the database layer
              and cannot be modified from client profile forms.
            </p>

            <dl className="mt-4 space-y-3 border-t border-foreground/8 pt-4 text-xs">
              <div>
                <dt className="text-foreground-muted">Email address</dt>
                <dd className="mt-0.5 font-medium text-foreground break-all">
                  {ctx.email ?? "Verified"}
                </dd>
              </div>
              <div>
                <dt className="text-foreground-muted">Account role</dt>
                <dd className="mt-0.5 inline-flex rounded-full bg-mint-soft px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#1E543E]">
                  Parent / Family (locked)
                </dd>
              </div>
              <div>
                <dt className="text-foreground-muted">Account ID</dt>
                <dd className="mt-0.5 font-mono text-[10px] text-foreground break-all">
                  {ctx.userId}
                </dd>
              </div>
              {ctx.profile?.created_at ? (
                <div>
                  <dt className="text-foreground-muted">Member since</dt>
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

export default function ParentProfilePage() {
  return (
    <Suspense fallback={<LoadingState cards={2} />}>
      <ProfileContent />
    </Suspense>
  );
}
