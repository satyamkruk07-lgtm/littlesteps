import { Suspense, type ReactNode } from "react";
import { ProtectedRouteSkeleton } from "@/components/auth/ProtectedRouteSkeleton";
import { requireRole } from "@/lib/auth/require-role";

async function ParentRoleGate({ children }: { children: ReactNode }) {
  await requireRole(["parent"], { nextPath: "/parent" });
  return <>{children}</>;
}

export default function ParentLayout({ children }: LayoutProps<"/parent">) {
  return (
    <Suspense fallback={<ProtectedRouteSkeleton />}>
      <ParentRoleGate>{children}</ParentRoleGate>
    </Suspense>
  );
}
