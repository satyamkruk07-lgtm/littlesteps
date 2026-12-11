import { Suspense, type ReactNode } from "react";
import { ProtectedRouteSkeleton } from "@/components/auth/ProtectedRouteSkeleton";
import { requireRole } from "@/lib/auth/require-role";

async function AdminRoleGate({ children }: { children: ReactNode }) {
  await requireRole(["admin"], { nextPath: "/admin" });
  return <>{children}</>;
}

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <Suspense fallback={<ProtectedRouteSkeleton />}>
      <AdminRoleGate>{children}</AdminRoleGate>
    </Suspense>
  );
}
