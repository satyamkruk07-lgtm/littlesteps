import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { io } from "next/cache";
import { EmptyState } from "@/components/parent/EmptyState";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import { ArrowRightIcon, MapPinIcon, SearchIcon } from "@/components/parent/ParentIcons";
import { ParentPageHeader } from "@/components/parent/ParentPageHeader";
import { BuildingIcon } from "@/components/provider/ProviderIcons";
import { VerificationBadge } from "@/components/provider/VerificationBadge";
import { CentrePublishToggle } from "@/features/admin/components/CentrePublishToggle";
import { getAdminCentersList } from "@/features/admin/queries";
import { requireRole } from "@/lib/auth/require-role";
import { formatAgeMonthsRange } from "@/lib/parent/format";

export const metadata: Metadata = {
  title: "Daycare Centres · Admin Console · Little Steps",
  description: "Moderate published and draft daycare centres across all verified providers.",
};

const PUB_TABS: Array<{ key: "" | "published" | "draft"; label: string }> = [
  { key: "", label: "All Centres" },
  { key: "published", label: "Published" },
  { key: "draft", label: "Draft / Unpublished" },
];

async function AdminCentersContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await io();
  const [, params] = await Promise.all([
    requireRole(["admin"], { nextPath: "/admin/daycare-centres" }),
    searchParams,
  ]);

  const q = typeof params.q === "string" ? params.q.trim() : "";
  const rawPub = typeof params.published === "string" ? params.published : "";
  const publishedFilter =
    rawPub === "published" || rawPub === "draft" ? rawPub : "";

  const res = await getAdminCentersList({ q, published: publishedFilter });

  return (
    <div className="space-y-6">
      <ParentPageHeader
        eyebrow="Marketplace"
        title="Daycare"
        accentWord="Centres"
        description="Publishing is strictly gated at the database level: only centres belonging to approved providers can set is_published = true."
      />

      <div className="space-y-4">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter centres by publication state">
          {PUB_TABS.map((tab) => {
            const isActive = publishedFilter === tab.key;
            const query = new URLSearchParams();
            if (tab.key) query.set("published", tab.key);
            if (q) query.set("q", q);
            const href = query.toString()
              ? `/admin/daycare-centres?${query.toString()}`
              : "/admin/daycare-centres";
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
          action="/admin/daycare-centres"
          className="flex flex-col gap-3 rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-4 shadow-[0_10px_28px_-24px_rgba(29,35,50,0.2)] sm:flex-row sm:items-center"
        >
          {publishedFilter ? <input type="hidden" name="published" value={publishedFilter} /> : null}
          <div className="relative flex-1">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-foreground-muted" />
            <input
              type="search"
              name="q"
              defaultValue={q}
              aria-label="Search daycare centres"
              placeholder="Search centre name, city, or provider organization…"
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
            {q || publishedFilter ? (
              <Link
                href="/admin/daycare-centres"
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
          icon={<BuildingIcon className="h-6 w-6" />}
          title="No daycare centres found"
          description="Centres drafted by providers will appear here for moderation."
          actionLabel={q || publishedFilter ? "Clear Filters" : undefined}
          actionHref={q || publishedFilter ? "/admin/daycare-centres" : undefined}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {res.data.map((center) => {
            const providerApproved = center.provider?.verification_status === "approved";
            return (
              <article
                key={center.id}
                className="flex flex-col justify-between gap-4 rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-5 shadow-[0_10px_28px_-24px_rgba(29,35,50,0.2)]"
              >
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold ${
                        center.is_published
                          ? "border-[#9CD5BE] bg-mint-soft text-[#1E543E]"
                          : "border-foreground/12 bg-surface-muted text-foreground-muted"
                      }`}
                    >
                      {center.is_published ? "Published" : "Draft"}
                    </span>
                    {center.provider ? (
                      <VerificationBadge status={center.provider.verification_status} />
                    ) : null}
                  </div>

                  <div>
                    <h2 className="text-base font-bold text-foreground">{center.name}</h2>
                    <p className="mt-0.5 flex items-center gap-1.5 text-xs text-foreground-muted">
                      <MapPinIcon className="h-3.5 w-3.5 text-peach-accent" />
                      {center.city}, {center.state}
                      {center.provider ? ` · ${center.provider.organization_name}` : ""}
                    </p>
                  </div>

                  <p className="font-mono text-[11px] text-foreground-muted">
                    Capacity {center.total_capacity} · Ages{" "}
                    {formatAgeMonthsRange(center.min_age_months, center.max_age_months)} ·{" "}
                    {center.is_24_7 ? "24×7" : "Standard"} · {center.caregivers_count} caregivers ·{" "}
                    {center.plans_count} plans
                  </p>
                </div>

                <div className="flex flex-wrap items-start justify-between gap-3 border-t border-foreground/8 pt-3.5">
                  <CentrePublishToggle
                    centerId={center.id}
                    isPublished={center.is_published}
                    providerApproved={providerApproved}
                  />
                  <Link
                    href={`/admin/daycare-centres/${center.id}`}
                    className="inline-flex items-center gap-1 rounded-full border border-foreground/15 bg-background px-3.5 py-2 text-xs font-semibold text-foreground hover:bg-surface"
                  >
                    Details
                    <ArrowRightIcon className="h-3 w-3" />
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function AdminDaycareCentresPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<LoadingState cards={2} />}>
      <AdminCentersContent searchParams={searchParams} />
    </Suspense>
  );
}
