import type { Metadata } from "next";
import { Suspense } from "react";
import { EmptyState } from "@/components/parent/EmptyState";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import { RepeatIcon } from "@/components/parent/ParentIcons";
import { ParentPageHeader } from "@/components/parent/ParentPageHeader";
import { ProviderSubscriptionsList } from "@/features/provider/components/ProviderSubscriptionsList";
import { getProviderSubscriptions } from "@/features/provider/queries";
import { requireRole } from "@/lib/auth/require-role";

export const metadata: Metadata = {
  title: "Subscriptions · Provider Console · Little Steps",
  description: "Approve, pause, expire, or cancel monthly childcare subscriptions.",
};

async function ProviderSubscriptionsContent() {
  const ctx = await requireRole(["provider"], { nextPath: "/provider/subscriptions" });
  const provider = ctx.providerProfile;
  const res = provider
    ? await getProviderSubscriptions(provider.id)
    : { data: [], error: null };

  const pending = res.data.filter((s) => s.status === "pending").length;
  const active = res.data.filter((s) => s.status === "active").length;

  return (
    <div>
      <ParentPageHeader
        eyebrow="Monthly Care Plans"
        title="Manage"
        accentWord="Subscriptions"
        description="Approve pending monthly requests via capacity-checked RPC transitions. Server-calculated 1-month period dates remain immutable."
      />

      {!provider ? (
        <EmptyState
          icon={<RepeatIcon className="h-6 w-6" />}
          title="Organization profile required"
          description="Complete your provider profile first."
          actionLabel="Go to Profile"
          actionHref="/provider/profile"
        />
      ) : res.error ? (
        <ErrorState message={res.error} />
      ) : res.data.length === 0 ? (
        <EmptyState
          icon={<RepeatIcon className="h-6 w-6" />}
          title="No monthly subscriptions yet"
          description="When parents request a monthly plan at one of your published centres, requests will appear here for approval."
          actionLabel="Manage Pricing Plans"
          actionHref="/provider/pricing"
        />
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2 text-xs font-medium">
            <span className="rounded-full border border-[#EAD389] bg-sun-soft px-3 py-1 text-[#6F5512]">
              {pending} Pending Approval
            </span>
            <span className="rounded-full border border-[#9CD5BE] bg-mint-soft/75 px-3 py-1 text-[#1E543E]">
              {active} Active
            </span>
          </div>
          <ProviderSubscriptionsList subscriptions={res.data} />
        </div>
      )}
    </div>
  );
}

export default function ProviderSubscriptionsPage() {
  return (
    <Suspense fallback={<LoadingState cards={2} />}>
      <ProviderSubscriptionsContent />
    </Suspense>
  );
}
