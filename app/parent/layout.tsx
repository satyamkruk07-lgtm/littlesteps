import { Suspense, type ReactNode } from "react";
import { ProtectedRouteSkeleton } from "@/components/auth/ProtectedRouteSkeleton";
import { ParentDashboardLayout } from "@/components/parent/ParentDashboardLayout";
import { requireRole } from "@/lib/auth/require-role";
import { getUnreadNotificationCount } from "@/lib/parent/queries";

async function ParentRoleGate({ children }: { children: ReactNode }) {
  const ctx = await requireRole(["parent"], { nextPath: "/parent" });
  const unreadNotifications = await getUnreadNotificationCount(ctx.userId);
  const displayName = ctx.profile?.full_name?.trim() || ctx.email || "Parent";

  return (
    <ParentDashboardLayout
      displayName={displayName}
      email={ctx.email}
      avatarUrl={ctx.profile?.avatar_url ?? null}
      unreadNotifications={unreadNotifications}
    >
      {children}
    </ParentDashboardLayout>
  );
}

export default function ParentLayout({ children }: LayoutProps<"/parent">) {
  return (
    <Suspense fallback={<ProtectedRouteSkeleton />}>
      <ParentRoleGate>{children}</ParentRoleGate>
    </Suspense>
  );
}
