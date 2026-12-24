import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { io } from "next/cache";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import { ParentPageHeader } from "@/components/parent/ParentPageHeader";
import { DisputesManager } from "@/features/disputes/components/DisputesManager";
import { getAdminDisputesPageData } from "@/features/disputes/queries";
import { requireRole } from "@/lib/auth/require-role";
import {
  DISPUTE_CATEGORY_LABELS,
  DISPUTE_STATUS_LABELS,
  VALID_DISPUTE_CATEGORIES,
  VALID_DISPUTE_STATUSES,
} from "@/lib/disputes/validation";

export const metadata: Metadata = {
  title: "Dispute Moderation · Admin Console · Little Steps",
  description: "Review, escalate, and resolve booking disputes with full audit history.",
};

async function AdminDisputesContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await io();
  const [, params] = await Promise.all([
    requireRole(["admin"], { nextPath: "/admin/disputes" }),
    searchParams,
  ]);

  const status = typeof params.status === "string" ? params.status : "";
  const category = typeof params.category === "string" ? params.category : "";
  const priority = typeof params.priority === "string" ? params.priority : "";

  const res = await getAdminDisputesPageData({
    status: status || undefined,
    category: category || undefined,
    priority: priority || undefined,
  });

  return (
    <div className="space-y-6">
      <ParentPageHeader
        eyebrow="Control Centre"
        title="Booking"
        accentWord="Disputes"
        description="Moderation queue for booking, service, payment, and elevated safety complaints with private admin notes and immutable audit history."
      />

      <form
        method="get"
        action="/admin/disputes"
        className="flex flex-wrap items-center gap-3 rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-4"
      >
        <select
          name="status"
          defaultValue={status}
          aria-label="Filter disputes by status"
          className="rounded-full border border-foreground/15 bg-background px-3.5 py-2 text-xs font-semibold"
        >
          <option value="">All statuses</option>
          {VALID_DISPUTE_STATUSES.map((st) => (
            <option key={st} value={st}>
              {DISPUTE_STATUS_LABELS[st]}
            </option>
          ))}
        </select>

        <select
          name="category"
          defaultValue={category}
          aria-label="Filter disputes by category"
          className="rounded-full border border-foreground/15 bg-background px-3.5 py-2 text-xs font-semibold"
        >
          <option value="">All categories</option>
          {VALID_DISPUTE_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {DISPUTE_CATEGORY_LABELS[cat]}
            </option>
          ))}
        </select>

        <select
          name="priority"
          defaultValue={priority}
          aria-label="Filter disputes by priority"
          className="rounded-full border border-foreground/15 bg-background px-3.5 py-2 text-xs font-semibold"
        >
          <option value="">All priorities</option>
          <option value="urgent">Urgent</option>
          <option value="high">High</option>
          <option value="normal">Normal</option>
        </select>

        <button
          type="submit"
          className="rounded-full bg-foreground px-4 py-2 text-xs font-semibold text-background"
        >
          Filter
        </button>
        {status || category || priority ? (
          <Link
            href="/admin/disputes"
            className="text-xs font-medium text-foreground-muted hover:text-foreground"
          >
            Reset
          </Link>
        ) : null}
      </form>

      {res.error ? <ErrorState message={res.error} /> : null}

      <DisputesManager
        role="admin"
        schemaReady={res.data.schemaReady}
        disputes={res.data.disputes}
        basePath="/admin/disputes"
      />
    </div>
  );
}

export default function AdminDisputesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<LoadingState cards={2} />}>
      <AdminDisputesContent searchParams={searchParams} />
    </Suspense>
  );
}
