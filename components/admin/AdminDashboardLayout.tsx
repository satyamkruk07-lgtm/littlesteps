import type { ReactNode } from "react";
import { AdminHeader } from "@/components/admin/AdminHeader";
import { AdminMobileNavigation } from "@/components/admin/AdminMobileNavigation";
import { AdminSidebar, type AdminQueueCounts } from "@/components/admin/AdminSidebar";

export function AdminDashboardLayout({
  displayName,
  email,
  counts,
  children,
}: {
  displayName: string;
  email: string | null;
  counts: AdminQueueCounts;
  children: ReactNode;
}) {
  const pendingTotal = counts.pendingProviders + counts.pendingDocs + counts.pendingReviews;

  return (
    <div className="bg-pastel-mesh flex min-h-screen overflow-x-clip">
      <AdminSidebar displayName={displayName} email={email} counts={counts} />

      <div className="flex min-w-0 flex-1 flex-col">
        <AdminHeader
          displayName={displayName}
          email={email}
          pendingTotal={pendingTotal}
        />

        <main
          id="main-content"
          className="mx-auto w-full max-w-[1400px] flex-1 px-4 pt-6 pb-24 sm:px-6 sm:pt-8 lg:px-10 lg:pb-12"
        >
          {children}
        </main>
      </div>

      <AdminMobileNavigation counts={counts} />
    </div>
  );
}
