import { Suspense, type ReactNode } from "react";
import { ProtectedRouteSkeleton } from "@/components/auth/ProtectedRouteSkeleton";
import { requireRole } from "@/lib/auth/require-role";

async function ProviderRoleGate({ children }: { children: ReactNode }) {
  await requireRole(["provider"], { nextPath: "/provider" });
  return <>{children}</>;
}

export default function ProviderLayout({ children }: LayoutProps<"/provider">) {
  return (
    <Suspense fallback={<ProtectedRouteSkeleton />}>
      <ProviderRoleGate>{children}</ProviderRoleGate>
    </Suspense>
  );
}
