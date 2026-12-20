import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { io } from "next/cache";
import { EmptyState } from "@/components/parent/EmptyState";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import { RepeatIcon } from "@/components/parent/ParentIcons";
import { ParentPageHeader } from "@/components/parent/ParentPageHeader";
import { AdminSubscriptionsList } from "@/features/admin/components/AdminSubscriptionsList";
import { getAdminSubscriptionsList } from "@/features/admin/queries";
import { requireRole } from "@/lib/auth/require-role";
import type { SubscriptionStatus } from "@/types/parent";

export const metadata: Metadata = {
  title: "Subscriptions · Admin Console · Little Steps",
  description: "Approve, pause, resume, expire, or record offline Phase 1 settlement for monthly subscriptions.",
};

const TABS: Array<{ key: "" | SubscriptionStatus; label: string; href: string }> = [
  { key: "", label: "All", href: "/admin/subscriptions" },
  { key: "pending", label: "Pending", href: "/admin/subscriptions?status=pending" },
  { key: "active", label: "Active", href: "/admin/subscriptions?status=active" },
  { key: "paused", label: "Paused", href: "/admin/subscriptions?status=paused" },
  { key: "cancelled", label: "Cancelled", href: "/admin/subscriptions?status=cancelled" },
  { key: "expired", label: "Expired", href: "/admin/subscriptions?status=expired" },
];

async function AdminSubscriptionsContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await io();
  const [, params] = await Promise.all([
    requireRole(["admin"], { nextPath: "/admin/subscriptions" }),
    searchParams,
  ]);

  const rawStatus = typeof params.status === "string" ? params.status : "";
  const activeStatus = TABS.some((t) => t.key === rawStatus)
    ? (rawStatus as "" | SubscriptionStatus)
    : "";

  const res = await getAdminSubscriptionsList(activeStatus);

  return (
    <div className="space-y-6">
      <ParentPageHeader
        eyebrow="Operations"
        title="Monthly"
        accentWord="Subscriptions"
        description="Pending plans remain unpaid_phase1 until settled offline with the centre. Transitions execute via transition_subscription_status with unified room-capacity checks."
      />

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter subscriptions by status">
        {TABS.map((tab) => {
          const isActive = activeStatus === tab.key;
          return (
            <Link
              key={tab.key || "all"}
              href={tab.href}
              role="tab"
              aria-selected={isActive}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                isActive
                  ? "border-foreground bg-foreground text-background"
                  : "border-foreground/12 bg-[#FFFDF9] text-foreground-muted hover:bg-surface hover:text-foreground"
              }`}
            >
              {tab.label}
            </Link>
          );
        })}
      </div>

      {res.error ? (
        <ErrorState message={res.error} />
      ) : res.data.length === 0 ? (
        <EmptyState
          icon={<RepeatIcon className="h-6 w-6" />}
          title="No subscriptions match this status"
          description="Monthly subscription requests submitted by parents will appear here."
        />
      ) : (
        <AdminSubscriptionsList subscriptions={res.data} />
      )}
    </div>
  );
}

export default function AdminSubscriptionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<LoadingState cards={2} />}>
      <AdminSubscriptionsContent searchParams={searchParams} />
    </Suspense>
  );
}
