import { Suspense, type ReactNode } from "react";
import { ProtectedRouteSkeleton } from "@/components/auth/ProtectedRouteSkeleton";
import { ProviderDashboardLayout } from "@/components/provider/ProviderDashboardLayout";
import { getProviderUnreadCount } from "@/features/provider/queries";
import { requireRole } from "@/lib/auth/require-role";
import { ensureProviderOnboardingFromMetadata } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";

async function ProviderRoleGate({ children }: { children: ReactNode }) {
  const ctx = await requireRole(["provider"], { nextPath: "/provider" });

  let providerProfile = ctx.providerProfile;
  if (!providerProfile && ctx.profile?.role === "provider") {
    const supabase = await createClient();
    providerProfile = await ensureProviderOnboardingFromMetadata(supabase, ctx);
  }

  const unreadNotifications = await getProviderUnreadCount(ctx.userId);
  const organizationName =
    providerProfile?.organization_name ||
    ctx.profile?.full_name?.trim() ||
    ctx.email ||
    "Care Provider";

  return (
    <ProviderDashboardLayout
      organizationName={organizationName}
      email={ctx.email}
      verificationStatus={providerProfile?.verification_status ?? null}
      unreadNotifications={unreadNotifications}
    >
      {children}
    </ProviderDashboardLayout>
  );
}

export default function ProviderLayout({ children }: LayoutProps<"/provider">) {
  return (
    <Suspense fallback={<ProtectedRouteSkeleton />}>
      <ProviderRoleGate>{children}</ProviderRoleGate>
    </Suspense>
  );
}
