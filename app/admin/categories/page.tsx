import type { Metadata } from "next";
import { Suspense } from "react";
import { io } from "next/cache";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import { ParentPageHeader } from "@/components/parent/ParentPageHeader";
import { AdminTaxonomyManager } from "@/features/taxonomy/components/AdminTaxonomyManager";
import { getAdminTaxonomyData } from "@/features/taxonomy/queries";
import { requireRole } from "@/lib/auth/require-role";

export const metadata: Metadata = {
  title: "Categories & Age Groups · Admin Console · Little Steps",
  description: "Dynamically manage active childcare service categories and age-group bounds.",
};

async function AdminCategoriesContent() {
  await io();
  await requireRole(["admin"], { nextPath: "/admin/categories" });
  const res = await getAdminTaxonomyData();

  return (
    <div className="space-y-6">
      <ParentPageHeader
        eyebrow="Platform Configuration"
        title="Service Categories &"
        accentWord="Age Groups"
        description="Configure active childcare categories and non-overlapping month age groups used across provider profiles and parent discovery."
      />
      {res.error ? <ErrorState message={res.error} /> : null}
      <AdminTaxonomyManager
        schemaReady={res.data.schemaReady}
        categories={res.data.categories}
        ageGroups={res.data.ageGroups}
      />
    </div>
  );
}

export default function AdminCategoriesPage() {
  return (
    <Suspense fallback={<LoadingState cards={2} />}>
      <AdminCategoriesContent />
    </Suspense>
  );
}
