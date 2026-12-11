import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountShell } from "@/components/auth/AccountShell";
import { ProtectedRouteSkeleton } from "@/components/auth/ProtectedRouteSkeleton";
import { AdminAccountOverview } from "@/features/admin/components/AdminAccountOverview";
import { requireRole } from "@/lib/auth/require-role";

export const metadata: Metadata = {
  title: "Admin Access · Little Steps",
  description: "Protected administrative authorization landing page for Little Steps.",
};

async function AdminLandingContent() {
  const ctx = await requireRole(["admin"], { nextPath: "/admin" });
  const displayName = ctx.profile?.full_name?.trim() || ctx.email || "Administrator";

  return (
    <AccountShell
      role="admin"
      displayName={displayName}
      email={ctx.email}
      eyebrow="Administrative Control"
      title={`Welcome, ${displayName}`}
      description="Your session passed server-side JWT verification and matched an active record in public.admin_users. Public signups and non-admin sessions cannot reach this route."
    >
      <AdminAccountOverview context={ctx} />
    </AccountShell>
  );
}

export default function AdminPage() {
  return (
    <Suspense fallback={<ProtectedRouteSkeleton />}>
      <AdminLandingContent />
    </Suspense>
  );
}
