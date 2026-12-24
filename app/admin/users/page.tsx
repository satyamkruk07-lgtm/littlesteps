import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { io } from "next/cache";
import { EmptyState } from "@/components/parent/EmptyState";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import { ArrowRightIcon, SearchIcon, UsersIcon } from "@/components/parent/ParentIcons";
import { ParentPageHeader } from "@/components/parent/ParentPageHeader";
import { getAdminUsersList } from "@/features/admin/queries";
import { requireRole } from "@/lib/auth/require-role";
import { formatDate, getInitials } from "@/lib/parent/format";

export const metadata: Metadata = {
  title: "Parents & Users · Admin Console · Little Steps",
  description: "Read-only directory of registered parent accounts and activity counts.",
};

async function AdminUsersContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await io();
  const [, params] = await Promise.all([
    requireRole(["admin"], { nextPath: "/admin/users" }),
    searchParams,
  ]);

  const q = typeof params.q === "string" ? params.q.trim() : "";
  const sort = params.sort === "name" ? "name" : "newest";
  const statusFilter =
    typeof params.status === "string" &&
    ["pending", "approved", "rejected", "suspended"].includes(params.status)
      ? params.status
      : "";
  const res = await getAdminUsersList(q, sort, statusFilter);

  return (
    <div className="space-y-6">
      <ParentPageHeader
        eyebrow="Marketplace"
        title="Parents &"
        accentWord="Users"
        description="Manage parent account review states, view minimal child records, and inspect booking and subscription history."
      />

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter parents by approval status">
        {[
          { key: "", label: "All Parents", href: "/admin/users" },
          { key: "pending", label: "Pending", href: "/admin/users?status=pending" },
          { key: "approved", label: "Approved", href: "/admin/users?status=approved" },
          { key: "rejected", label: "Rejected", href: "/admin/users?status=rejected" },
          { key: "suspended", label: "Suspended", href: "/admin/users?status=suspended" },
        ].map((tab) => {
          const active = statusFilter === tab.key;
          return (
            <Link
              key={tab.key || "all"}
              href={tab.href}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                active
                  ? "border-foreground bg-foreground text-background"
                  : "border-foreground/12 bg-[#FFFDF9] text-foreground-muted hover:text-foreground"
              }`}
            >
              {tab.label}
            </Link>
          );
        })}
      </div>

      <form
        method="get"
        action="/admin/users"
        className="flex flex-col gap-3 rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-4 shadow-[0_10px_28px_-24px_rgba(29,35,50,0.2)] sm:flex-row sm:items-center"
      >
        <div className="relative flex-1">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-foreground-muted" />
          <input
            type="search"
            name="q"
            defaultValue={q}
            placeholder="Search by parent name, city, or UUID…"
            className="w-full rounded-full border border-foreground/15 bg-background py-2 pr-4 pl-10 text-sm text-foreground placeholder:text-foreground-muted/70"
          />
        </div>
        <select
          name="sort"
          defaultValue={sort}
          aria-label="Sort parents"
          className="rounded-full border border-foreground/15 bg-background px-4 py-2 text-xs font-semibold text-foreground"
        >
          <option value="newest">Newest First</option>
          <option value="name">Name (A–Z)</option>
        </select>
        <div className="flex items-center gap-2">
          <button
            type="submit"
            className="rounded-full bg-foreground px-5 py-2 text-xs font-semibold text-background hover:bg-foreground/90"
          >
            Apply
          </button>
          {q || sort !== "newest" ? (
            <Link
              href="/admin/users"
              className="rounded-full border border-foreground/15 px-3.5 py-2 text-xs font-medium text-foreground-muted hover:text-foreground"
            >
              Reset
            </Link>
          ) : null}
        </div>
      </form>

      {res.error ? (
        <ErrorState message={res.error} />
      ) : res.data.length === 0 ? (
        <EmptyState
          icon={<UsersIcon className="h-6 w-6" />}
          title="No parent accounts found"
          description={
            q
              ? "Try clearing your search filter to see all registered parent profiles."
              : "Parent accounts created through /signup will appear here automatically."
          }
          actionLabel={q ? "Clear Search" : undefined}
          actionHref={q ? "/admin/users" : undefined}
        />
      ) : (
        <div className="overflow-hidden rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] shadow-[0_12px_30px_-24px_rgba(29,35,50,0.2)]">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="border-b border-foreground/8 bg-surface/65 font-mono text-[10px] font-semibold tracking-wider text-foreground-muted uppercase">
                <tr>
                  <th className="px-5 py-3.5">Parent</th>
                  <th className="px-4 py-3.5">Approval</th>
                  <th className="px-4 py-3.5">City</th>
                  <th className="px-4 py-3.5 text-right">Children</th>
                  <th className="px-4 py-3.5 text-right">Bookings</th>
                  <th className="px-4 py-3.5 text-right">Subs</th>
                  <th className="px-4 py-3.5">Joined</th>
                  <th className="px-5 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-foreground/6">
                {res.data.map((u) => (
                  <tr key={u.id} className="transition hover:bg-surface/40">
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <span
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-peach-soft text-[11px] font-bold text-[#8A3B24]"
                          aria-hidden="true"
                        >
                          {getInitials(u.full_name, "PA")}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-foreground">
                            {u.full_name?.trim() || "Unnamed Parent"}
                          </p>
                          <p className="truncate font-mono text-[10px] text-foreground-muted">
                            {u.id.slice(0, 8)}…
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                          (u.parent_approval_status ?? "approved") === "approved"
                            ? "border-[#9CD5BE] bg-mint-soft text-[#1E543E]"
                            : (u.parent_approval_status ?? "approved") === "pending"
                              ? "border-[#E9C98E] bg-sun-soft text-[#6D4E10]"
                              : "border-[#E3A69A] bg-[#FFF1EE] text-[#8A2C1D]"
                        }`}
                      >
                        {u.parent_approval_status ?? "approved"}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-foreground-muted">
                      {u.city || "—"}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-xs font-semibold text-foreground tabular-nums">
                      {u.children_count}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-xs font-semibold text-foreground tabular-nums">
                      {u.bookings_count}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-xs font-semibold text-foreground tabular-nums">
                      {u.subscriptions_count}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-[11px] text-foreground-muted">
                      {formatDate(u.created_at)}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <Link
                        href={`/admin/users/${u.id}`}
                        className="inline-flex items-center gap-1 rounded-full border border-foreground/15 bg-background px-3 py-1 text-xs font-semibold text-foreground hover:bg-surface"
                      >
                        Inspect
                        <ArrowRightIcon className="h-3 w-3" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="border-t border-foreground/8 bg-surface/40 px-5 py-2.5 text-[11px] text-foreground-muted">
            Showing {res.data.length} parent profile{res.data.length === 1 ? "" : "s"}. Click Inspect to approve, reject, suspend, or reinstate an account.
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<LoadingState cards={2} />}>
      <AdminUsersContent searchParams={searchParams} />
    </Suspense>
  );
}
