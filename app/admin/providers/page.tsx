import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { io } from "next/cache";
import { EmptyState } from "@/components/parent/EmptyState";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import { ArrowRightIcon, SearchIcon, ShieldCheckIcon } from "@/components/parent/ParentIcons";
import { ParentPageHeader } from "@/components/parent/ParentPageHeader";
import { VerificationBadge } from "@/components/provider/VerificationBadge";
import { getAdminProvidersList } from "@/features/admin/queries";
import { requireRole } from "@/lib/auth/require-role";
import { formatDate } from "@/lib/parent/format";
import type { VerificationStatus } from "@/types/auth";

export const metadata: Metadata = {
  title: "Providers · Admin Console · Little Steps",
  description: "Full directory of childcare provider organizations and verification states.",
};

const STATUS_TABS: Array<{ key: "" | VerificationStatus; label: string }> = [
  { key: "", label: "All" },
  { key: "pending", label: "Pending" },
  { key: "under_review", label: "Under Review" },
  { key: "approved", label: "Verified" },
  { key: "rejected", label: "Rejected" },
  { key: "suspended", label: "Suspended" },
];

async function AdminProvidersContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await io();
  const [, params] = await Promise.all([
    requireRole(["admin"], { nextPath: "/admin/providers" }),
    searchParams,
  ]);

  const q = typeof params.q === "string" ? params.q.trim() : "";
  const rawStatus = typeof params.status === "string" ? params.status : "";
  const statusFilter = STATUS_TABS.some((t) => t.key === rawStatus)
    ? (rawStatus as "" | VerificationStatus)
    : "";

  const res = await getAdminProvidersList({ q, status: statusFilter });

  return (
    <div className="space-y-6">
      <ParentPageHeader
        eyebrow="Marketplace"
        title="Childcare"
        accentWord="Providers"
        description="Inspect provider organizations, licenses, centre counts, and verification documentation."
      />

      <div className="space-y-4">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter providers by status">
          {STATUS_TABS.map((tab) => {
            const isActive = statusFilter === tab.key;
            const query = new URLSearchParams();
            if (tab.key) query.set("status", tab.key);
            if (q) query.set("q", q);
            const href = query.toString() ? `/admin/providers?${query.toString()}` : "/admin/providers";
            return (
              <Link
                key={tab.key || "all"}
                href={href}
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

        <form
          method="get"
          action="/admin/providers"
          className="flex flex-col gap-3 rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-4 shadow-[0_10px_28px_-24px_rgba(29,35,50,0.2)] sm:flex-row sm:items-center"
        >
          {statusFilter ? <input type="hidden" name="status" value={statusFilter} /> : null}
          <div className="relative flex-1">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-foreground-muted" />
            <input
              type="search"
              name="q"
              defaultValue={q}
              aria-label="Search providers"
              placeholder="Search organization, owner, license number, or city…"
              className="w-full rounded-full border border-foreground/15 bg-background py-2 pr-4 pl-10 text-sm text-foreground placeholder:text-foreground-muted/70"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="rounded-full bg-foreground px-5 py-2 text-xs font-semibold text-background hover:bg-foreground/90"
            >
              Search
            </button>
            {q || statusFilter ? (
              <Link
                href="/admin/providers"
                className="rounded-full border border-foreground/15 px-3.5 py-2 text-xs font-medium text-foreground-muted hover:text-foreground"
              >
                Reset
              </Link>
            ) : null}
          </div>
        </form>
      </div>

      {res.error ? (
        <ErrorState message={res.error} />
      ) : res.data.length === 0 ? (
        <EmptyState
          icon={<ShieldCheckIcon className="h-6 w-6" />}
          title="No providers match these filters"
          description="Provider organizations registered via /signup will appear here."
          actionLabel={q || statusFilter ? "Clear Filters" : undefined}
          actionHref={q || statusFilter ? "/admin/providers" : undefined}
        />
      ) : (
        <div className="overflow-hidden rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] shadow-[0_12px_30px_-24px_rgba(29,35,50,0.2)]">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-sm">
              <thead className="border-b border-foreground/8 bg-surface/65 font-mono text-[10px] font-semibold tracking-wider text-foreground-muted uppercase">
                <tr>
                  <th className="px-5 py-3.5">Organization</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-4 py-3.5">License</th>
                  <th className="px-4 py-3.5 text-right">Centres</th>
                  <th className="px-4 py-3.5 text-right">Docs</th>
                  <th className="px-4 py-3.5">Joined</th>
                  <th className="px-5 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-foreground/6">
                {res.data.map((pr) => (
                  <tr key={pr.id} className="transition hover:bg-surface/40">
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-foreground">{pr.organization_name}</p>
                      <p className="text-xs text-foreground-muted">
                        {pr.owner_name}
                        {pr.owner_city ? ` · ${pr.owner_city}` : ""}
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <VerificationBadge status={pr.verification_status} />
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs text-foreground-muted">
                      {pr.license_number || "—"}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-xs text-foreground tabular-nums">
                      {pr.published_centers_count}/{pr.centers_count} live
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-xs text-foreground tabular-nums">
                      {pr.documents_count}
                      {pr.pending_documents_count > 0 ? (
                        <span className="ml-1.5 rounded-full bg-peach-soft px-1.5 py-0.5 text-[10px] font-bold text-[#8A3B24]">
                          {pr.pending_documents_count} pending
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-[11px] text-foreground-muted">
                      {formatDate(pr.created_at)}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <Link
                        href={`/admin/providers/${pr.id}`}
                        className="inline-flex items-center gap-1 rounded-full border border-foreground/15 bg-background px-3 py-1 text-xs font-semibold text-foreground hover:bg-surface"
                      >
                        Open
                        <ArrowRightIcon className="h-3 w-3" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminProvidersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<LoadingState cards={2} />}>
      <AdminProvidersContent searchParams={searchParams} />
    </Suspense>
  );
}
