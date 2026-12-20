import type { Metadata } from "next";
import { Suspense } from "react";
import { io } from "next/cache";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import { ParentPageHeader } from "@/components/parent/ParentPageHeader";
import { AdminPricingManager } from "@/features/admin/components/AdminPricingManager";
import { getAdminPricingData } from "@/features/admin/queries";
import { requireRole } from "@/lib/auth/require-role";

export const metadata: Metadata = {
  title: "Pricing Plans · Admin Console · Little Steps",
  description: "Administer centre pricing tiers with reference-lock protection.",
};

async function AdminPricingContent() {
  await io();
  await requireRole(["admin"], { nextPath: "/admin/pricing" });
  const res = await getAdminPricingData();

  return (
    <div className="space-y-6">
      <ParentPageHeader
        eyebrow="Operations"
        title="Pricing"
        accentWord="Plans"
        description="Manage hourly, daily, and monthly pricing tiers across centres. Referenced plans cannot be deleted or structurally moved between centres."
      />

      {res.error ? (
        <ErrorState message={res.error} />
      ) : (
        <AdminPricingManager plans={res.data.plans} centers={res.data.centers} />
      )}
    </div>
  );
}

export default function AdminPricingPage() {
  return (
    <Suspense fallback={<LoadingState cards={3} />}>
      <AdminPricingContent />
    </Suspense>
  );
}
