import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { EmptyState } from "@/components/parent/EmptyState";
import { LoadingState } from "@/components/parent/LoadingState";
import { ArrowLeftIcon } from "@/components/parent/ParentIcons";
import { ParentPageHeader } from "@/components/parent/ParentPageHeader";
import { BuildingIcon } from "@/components/provider/ProviderIcons";
import { CenterForm } from "@/features/provider/components/CenterForm";
import { requireRole } from "@/lib/auth/require-role";

export const metadata: Metadata = {
  title: "Add Daycare Centre · Provider Console · Little Steps",
  description: "Create a new daycare centre under your provider organization.",
};

async function NewCentreContent() {
  const ctx = await requireRole(["provider"], {
    nextPath: "/provider/daycare-centres/new",
  });
  const provider = ctx.providerProfile;

  return (
    <div className="space-y-6">
      <Link
        href="/provider/daycare-centres"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground-muted hover:text-foreground"
      >
        <ArrowLeftIcon className="h-3.5 w-3.5" />
        Back to Daycare Centres
      </Link>

      <ParentPageHeader
        eyebrow="New Facility"
        title="Add Daycare"
        accentWord="Centre"
        description="Centres created while verification is pending remain private drafts until an administrator approves your organization."
      />

      {!provider ? (
        <EmptyState
          icon={<BuildingIcon className="h-6 w-6" />}
          title="Organization profile required"
          description="Submit your organization details on the Profile page before adding a centre."
          actionLabel="Complete Profile"
          actionHref="/provider/profile"
        />
      ) : (
        <CenterForm
          mode="create"
          providerVerificationStatus={provider.verification_status}
        />
      )}
    </div>
  );
}

export default function ProviderNewCentrePage() {
  return (
    <Suspense fallback={<LoadingState cards={2} />}>
      <NewCentreContent />
    </Suspense>
  );
}
