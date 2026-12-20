import type { ReactNode } from "react";
import { ParentHeader } from "@/components/parent/ParentHeader";
import { ParentMobileNavigation } from "@/components/parent/ParentMobileNavigation";
import { ParentSidebar } from "@/components/parent/ParentSidebar";

export interface ParentDashboardLayoutProps {
  displayName: string;
  email: string | null;
  avatarUrl: string | null;
  unreadNotifications: number;
  children: ReactNode;
}

export function ParentDashboardLayout({
  displayName,
  email,
  avatarUrl,
  unreadNotifications,
  children,
}: ParentDashboardLayoutProps) {
  return (
    <div className="bg-pastel-mesh flex min-h-screen overflow-x-clip">
      <ParentSidebar
        displayName={displayName}
        email={email}
        avatarUrl={avatarUrl}
        unreadNotifications={unreadNotifications}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <ParentHeader
          displayName={displayName}
          email={email}
          avatarUrl={avatarUrl}
          unreadNotifications={unreadNotifications}
        />

        <main
          id="main-content"
          className="mx-auto w-full max-w-[1360px] flex-1 px-4 pt-6 pb-24 sm:px-6 sm:pt-8 lg:px-10 lg:pb-12"
        >
          {children}
        </main>
      </div>

      <ParentMobileNavigation unreadNotifications={unreadNotifications} />
    </div>
  );
}
