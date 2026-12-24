import { Suspense, type ReactNode } from "react";
import { ProtectedRouteSkeleton } from "@/components/auth/ProtectedRouteSkeleton";
import { ParentDashboardLayout } from "@/components/parent/ParentDashboardLayout";
import { requireRole } from "@/lib/auth/require-role";
import { getUnreadNotificationCount } from "@/lib/parent/queries";

async function ParentRoleGate({ children }: { children: ReactNode }) {
  const ctx = await requireRole(["parent"], { nextPath: "/parent" });
  const unreadNotifications = await getUnreadNotificationCount(ctx.userId);
  const displayName = ctx.profile?.full_name?.trim() || ctx.email || "Parent";
  const approvalStatus = ctx.profile?.parent_approval_status ?? "approved";

  return (
    <ParentDashboardLayout
      displayName={displayName}
      email={ctx.email}
      avatarUrl={ctx.profile?.avatar_url ?? null}
      unreadNotifications={unreadNotifications}
    >
      {approvalStatus !== "approved" ? (
        <div
          role="status"
          className={`mb-5 rounded-2xl border px-4 py-3 text-xs leading-relaxed ${
            approvalStatus === "pending"
              ? "border-[#E9C98E] bg-sun-soft/80 text-[#6D4E10]"
              : "border-[#E3A69A] bg-[#FFF1EE] text-[#8A2C1D]"
          }`}
        >
          <strong>
            Parent Account Status:{" "}
            {approvalStatus === "pending"
              ? "Pending Administrator Approval"
              : approvalStatus === "rejected"
                ? "Application Rejected"
                : "Account Suspended"}
            .
          </strong>{" "}
          {ctx.profile?.parent_rejection_reason?.trim()
            ? ctx.profile.parent_rejection_reason
            : "Adding child profiles, submitting booking requests, and starting subscriptions are locked until an administrator approves your account. Settings and directory discovery remain accessible."}
        </div>
      ) : null}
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
