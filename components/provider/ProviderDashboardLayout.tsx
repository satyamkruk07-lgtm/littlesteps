import type { ReactNode } from "react";
import { ProviderHeader } from "@/components/provider/ProviderHeader";
import { ProviderMobileNavigation } from "@/components/provider/ProviderMobileNavigation";
import { ProviderSidebar } from "@/components/provider/ProviderSidebar";
import type { VerificationStatus } from "@/types/auth";

export interface ProviderDashboardLayoutProps {
  organizationName: string;
  email: string | null;
  verificationStatus: VerificationStatus | null;
  unreadNotifications: number;
  children: ReactNode;
}

export function ProviderDashboardLayout({
  organizationName,
  email,
  verificationStatus,
  unreadNotifications,
  children,
}: ProviderDashboardLayoutProps) {
  return (
    <div className="bg-pastel-mesh flex min-h-screen overflow-x-clip">
      <ProviderSidebar
        organizationName={organizationName}
        email={email}
        verificationStatus={verificationStatus}
        unreadNotifications={unreadNotifications}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <ProviderHeader
          organizationName={organizationName}
          email={email}
          unreadNotifications={unreadNotifications}
        />

        <main
          id="main-content"
          className="mx-auto w-full max-w-[1380px] flex-1 px-4 pt-6 pb-24 sm:px-6 sm:pt-8 lg:px-10 lg:pb-12"
        >
          {children}
        </main>
      </div>

      <ProviderMobileNavigation unreadNotifications={unreadNotifications} />
    </div>
  );
}
