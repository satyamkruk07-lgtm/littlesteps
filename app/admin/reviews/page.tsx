import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { io } from "next/cache";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import { ParentPageHeader } from "@/components/parent/ParentPageHeader";
import { AdminReviewsList } from "@/features/admin/components/AdminReviewsList";
import { getAdminReviewsList } from "@/features/admin/queries";
import { requireRole } from "@/lib/auth/require-role";

export const metadata: Metadata = {
  title: "Review Moderation · Admin Console · Little Steps",
  description: "Hide, republish, or remove verified parent reviews.",
};

const TABS: Array<{ key: "" | "published" | "moderated"; label: string; href: string }> = [
  { key: "", label: "All Reviews", href: "/admin/reviews" },
  { key: "published", label: "Published", href: "/admin/reviews?filter=published" },
  { key: "moderated", label: "Hidden / Moderated", href: "/admin/reviews?filter=moderated" },
];

async function AdminReviewsContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await io();
  const [, params] = await Promise.all([
    requireRole(["admin"], { nextPath: "/admin/reviews" }),
    searchParams,
  ]);

  const rawFilter = typeof params.filter === "string" ? params.filter : "";
  const activeFilter =
    rawFilter === "published" || rawFilter === "moderated" ? rawFilter : "";

  const res = await getAdminReviewsList(activeFilter);

  return (
    <div className="space-y-6">
      <ParentPageHeader
        eyebrow="Operations"
        title="Review"
        accentWord="Moderation"
        description="Control public visibility of parent reviews submitted after completed bookings. Provider reply threads are outside the current schema."
      />

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter reviews">
        {TABS.map((tab) => {
          const isActive = activeFilter === tab.key;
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
      ) : (
        <AdminReviewsList reviews={res.data} />
      )}
    </div>
  );
}

export default function AdminReviewsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<LoadingState cards={2} />}>
      <AdminReviewsContent searchParams={searchParams} />
    </Suspense>
  );
}
