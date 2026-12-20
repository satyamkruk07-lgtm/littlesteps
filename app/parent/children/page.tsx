import type { Metadata } from "next";
import { Suspense } from "react";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import { ParentPageHeader } from "@/components/parent/ParentPageHeader";
import { ChildrenManager } from "@/features/parent/components/ChildrenManager";
import { requireRole } from "@/lib/auth/require-role";
import { getParentChildren } from "@/lib/parent/queries";

export const metadata: Metadata = {
  title: "My Children · Parent Studio · Little Steps",
  description: "Add, view, edit, and manage privacy-first child profiles.",
};

async function ChildrenContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [ctx, params] = await Promise.all([
    requireRole(["parent"], { nextPath: "/parent/children" }),
    searchParams,
  ]);
  const res = await getParentChildren(ctx.userId);
  const openAdd = params.add === "1";

  return (
    <div>
      <ParentPageHeader
        eyebrow="Privacy-First Profiles"
        title="My"
        accentWord="Children"
        description="Manage minimal child profiles used for age-group matching and childcare requests. Records are strictly isolated to your family account."
      />

      {res.error ? (
        <ErrorState message={res.error} />
      ) : (
        <ChildrenManager childrenList={res.data} defaultOpenAdd={openAdd} />
      )}
    </div>
  );
}

export default function ParentChildrenPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<LoadingState cards={3} />}>
      <ChildrenContent searchParams={searchParams} />
    </Suspense>
  );
}
