import type { Metadata } from "next";
import { Suspense } from "react";
import { EmptyState } from "@/components/parent/EmptyState";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import { RepeatIcon } from "@/components/parent/ParentIcons";
import { ParentPageHeader } from "@/components/parent/ParentPageHeader";
import {
  SubscriptionRequestForm,
  SubscriptionsList,
} from "@/features/parent/components/SubscriptionPanels";
import { requireRole } from "@/lib/auth/require-role";
import { getParentSubscriptionsPageData } from "@/lib/parent/queries";

export const metadata: Metadata = {
  title: "Subscriptions · Parent Studio · Little Steps",
  description: "Manage monthly childcare subscription requests and active plans.",
};

async function SubscriptionsContent() {
  const ctx = await requireRole(["parent"], { nextPath: "/parent/subscriptions" });
  const res = await getParentSubscriptionsPageData(ctx.userId);
  const { subscriptions, children, monthlyPlans } = res.data;

  const counts = {
    active: subscriptions.filter((s) => s.status === "active").length,
    pending: subscriptions.filter((s) => s.status === "pending").length,
    inactive: subscriptions.filter(
      (s) => s.status === "paused" || s.status === "cancelled" || s.status === "expired",
    ).length,
  };

  return (
    <div>
      <ParentPageHeader
        eyebrow="Monthly Care Plans"
        title="My"
        accentWord="Subscriptions"
        description="Track pending, active, paused, and expired monthly plans. Provider/admin approval activates a subscription; use Demo Checkout for simulated evaluation payments."
      />

      {res.error ? (
        <ErrorState message={res.error} />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-8">
            <div className="flex flex-wrap gap-2 text-xs font-medium">
              <span className="rounded-full border border-[#9CD5BE] bg-mint-soft/70 px-3 py-1 text-[#1E543E]">
                {counts.active} Active
              </span>
              <span className="rounded-full border border-[#EAD389] bg-sun-soft/80 px-3 py-1 text-[#6F5512]">
                {counts.pending} Pending Approval
              </span>
              <span className="rounded-full border border-foreground/10 bg-surface px-3 py-1 text-foreground-muted">
                {counts.inactive} Paused / Past
              </span>
            </div>

            {subscriptions.length === 0 ? (
              <EmptyState
                icon={<RepeatIcon className="h-6 w-6" />}
                title="No monthly subscriptions yet"
                description="Use the form on the right (or choose a monthly plan from a daycare center page) to request recurring monthly care."
                actionLabel="Discover Daycare"
                actionHref="/parent/daycare"
              />
            ) : (
              <SubscriptionsList subscriptions={subscriptions} />
            )}
          </div>

          <aside className="lg:col-span-4">
            <div className="lg:sticky lg:top-24 space-y-4">
              <SubscriptionRequestForm
                childrenList={children}
                monthlyPlans={monthlyPlans}
              />
              <div className="rounded-[1.5rem] border border-foreground/8 bg-surface/75 p-4 text-xs leading-relaxed text-foreground-muted">
                <strong className="text-foreground">Phase 1 Approval Policy:</strong> Parents
                cannot mark subscriptions as paid or active. Every new request remains{" "}
                <code className="rounded bg-background px-1 py-0.5 font-mono text-[10px]">
                  pending
                </code>{" "}
                until verified by the daycare provider or platform administrator.
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

export default function ParentSubscriptionsPage() {
  return (
    <Suspense fallback={<LoadingState cards={2} />}>
      <SubscriptionsContent />
    </Suspense>
  );
}
