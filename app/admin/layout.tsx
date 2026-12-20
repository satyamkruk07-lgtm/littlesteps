import { Suspense, type ReactNode } from "react";
import { io } from "next/cache";
import { ProtectedRouteSkeleton } from "@/components/auth/ProtectedRouteSkeleton";
import { AdminDashboardLayout } from "@/components/admin/AdminDashboardLayout";
import { getAdminQueueCounts } from "@/features/admin/queries";
import { requireRole } from "@/lib/auth/require-role";

async function AdminRoleGate({ children }: { children: ReactNode }) {
  await io();
  const ctx = await requireRole(["admin"], { nextPath: "/admin" });
  const counts = await getAdminQueueCounts();
  const displayName = ctx.profile?.full_name?.trim() || ctx.email || "Administrator";

  return (
    <AdminDashboardLayout
      displayName={displayName}
      email={ctx.email}
      counts={counts}
    >
      {children}
    </AdminDashboardLayout>
  );
}

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <Suspense fallback={<ProtectedRouteSkeleton />}>
      <AdminRoleGate>{children}</AdminRoleGate>
    </Suspense>
  );
}
