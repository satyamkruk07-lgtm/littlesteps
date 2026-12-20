import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { io } from "next/cache";
import { ClipboardCheckIcon } from "@/components/admin/AdminIcons";
import { EmptyState } from "@/components/parent/EmptyState";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import { ArrowRightIcon } from "@/components/parent/ParentIcons";
import { ParentPageHeader } from "@/components/parent/ParentPageHeader";
import { VerificationBadge } from "@/components/provider/VerificationBadge";
import { getAdminProvidersList } from "@/features/admin/queries";
import { requireRole } from "@/lib/auth/require-role";
import { formatDate } from "@/lib/parent/format";
import type { VerificationStatus } from "@/types/auth";

export const metadata: Metadata = {
  title: "Verification Queue · Admin Console · Little Steps",
  description: "Review pending, under-review, rejected, and suspended provider verification requests.",
};

const TABS: Array<{ key: "queue" | VerificationStatus | "all"; label: string; href: string }> = [
  { key: "queue", label: "Needs Review", href: "/admin/verification" },
  { key: "pending", label: "Pending", href: "/admin/verification?status=pending" },
  { key: "under_review", label: "Under Review", href: "/admin/verification?status=under_review" },
  { key: "rejected", label: "Rejected", href: "/admin/verification?status=rejected" },
  { key: "suspended", label: "Suspended", href: "/admin/verification?status=suspended" },
  { key: "approved", label: "Verified", href: "/admin/verification?status=approved" },
  { key: "all", label: "All", href: "/admin/verification?status=all" },
];

async function AdminVerificationContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await io();
  const [, params] = await Promise.all([
    requireRole(["admin"], { nextPath: "/admin/verification" }),
    searchParams,
  ]);

  const rawStatus = typeof params.status === "string" ? params.status : "queue";
  const activeTab = TABS.some((t) => t.key === rawStatus)
    ? (rawStatus as "queue" | VerificationStatus | "all")
    : "queue";

  const res = await getAdminProvidersList();
  const filtered =
    activeTab === "all"
      ? res.data
      : activeTab === "queue"
        ? res.data.filter(
            (p) =>
              p.verification_status === "pending" ||
              p.verification_status === "under_review",
          )
        : res.data.filter((p) => p.verification_status === activeTab);

  return (
    <div className="space-y-6">
      <ParentPageHeader
        eyebrow="Control Centre"
        title="Verification"
        accentWord="Queue"
        description="Providers must receive verification_status = 'approved' from an active administrator before their daycare centres can publish publicly."
      />

      {res.error ? (
        <ErrorState message={res.error} />
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter verification queue">
            {TABS.map((tab) => {
              const isActive = activeTab === tab.key;
              const count =
                tab.key === "all"
                  ? res.data.length
                  : tab.key === "queue"
                    ? res.data.filter(
                        (p) =>
                          p.verification_status === "pending" ||
                          p.verification_status === "under_review",
                      ).length
                    : res.data.filter((p) => p.verification_status === tab.key).length;

              return (
                <Link
                  key={tab.key}
                  href={tab.href}
                  role="tab"
                  aria-selected={isActive}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                    isActive
                      ? "border-foreground bg-foreground text-background"
                      : "border-foreground/12 bg-[#FFFDF9] text-foreground-muted hover:bg-surface hover:text-foreground"
                  }`}
                >
                  {tab.label}
                  <span
                    className={`rounded-full px-1.5 font-mono text-[10px] ${
                      isActive
                        ? "bg-background/20 text-background"
                        : "bg-surface text-foreground-muted"
                    }`}
                  >
                    {count}
                  </span>
                </Link>
              );
            })}
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              icon={<ClipboardCheckIcon className="h-6 w-6" />}
              title="Queue is clear for this status"
              description="Submitted provider applications requiring review will appear here automatically."
              actionLabel="View All Providers"
              actionHref="/admin/providers"
            />
          ) : (
            <div className="space-y-3">
              {filtered.map((pr) => (
                <article
                  key={pr.id}
                  className="flex flex-col gap-4 rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-5 shadow-[0_10px_28px_-24px_rgba(29,35,50,0.2)] sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <VerificationBadge status={pr.verification_status} />
                      {pr.pending_documents_count > 0 ? (
                        <span className="rounded-full bg-peach-soft px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#8A3B24]">
                          {pr.pending_documents_count} pending doc{pr.pending_documents_count === 1 ? "" : "s"}
                        </span>
                      ) : null}
                    </div>
                    <h2 className="truncate text-base font-bold text-foreground">
                      {pr.organization_name}
                    </h2>
                    <p className="text-xs text-foreground-muted">
                      Owner: <strong className="text-foreground">{pr.owner_name}</strong>
                      {pr.owner_city ? ` · ${pr.owner_city}` : ""}
                      {pr.license_number ? ` · License: ${pr.license_number}` : " · No license entered"}
                    </p>
                    <p className="font-mono text-[11px] text-foreground-muted">
                      Centres: {pr.centers_count} ({pr.published_centers_count} live) · Docs:{" "}
                      {pr.documents_count} · Applied {formatDate(pr.created_at)}
                    </p>
                    {pr.rejection_reason ? (
                      <p className="rounded-xl bg-surface/75 px-3 py-1.5 text-xs text-foreground-muted">
                        <strong className="text-foreground">Note:</strong> {pr.rejection_reason}
                      </p>
                    ) : null}
                  </div>

                  <Link
                    href={`/admin/providers/${pr.id}`}
                    className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full bg-foreground px-4 py-2 text-xs font-semibold text-background hover:bg-foreground/90"
                  >
                    Review Application
                    <ArrowRightIcon className="h-3.5 w-3.5" />
                  </Link>
                </article>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function AdminVerificationPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<LoadingState cards={2} />}>
      <AdminVerificationContent searchParams={searchParams} />
    </Suspense>
  );
}
