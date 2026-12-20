import type { Metadata } from "next";
import { Suspense } from "react";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import { ParentPageHeader } from "@/components/parent/ParentPageHeader";
import { VerificationBadge } from "@/components/provider/VerificationBadge";
import { DocumentUploadManager } from "@/features/provider/components/DocumentUploadManager";
import { getProviderDocumentsPageData } from "@/features/provider/queries";
import { requireRole } from "@/lib/auth/require-role";

export const metadata: Metadata = {
  title: "Verification Documents · Provider Console · Little Steps",
  description:
    "Upload and track private childcare verification documents for administrator review.",
};

async function VerificationContent() {
  const ctx = await requireRole(["provider"], { nextPath: "/provider/verification" });
  const provider = ctx.providerProfile;
  const res = provider
    ? await getProviderDocumentsPageData(provider.id)
    : { data: { documents: [], centers: [], caregivers: [] }, error: null };

  return (
    <div>
      <ParentPageHeader
        eyebrow="Private Vault · provider-documents"
        title="Document"
        accentWord="Verification"
        description="Upload licensing, ID, insurance, and safety records to our private Storage bucket. Approved and under-review documents are locked by database security triggers."
        actions={
          provider ? <VerificationBadge status={provider.verification_status} /> : undefined
        }
      />

      {res.error ? (
        <ErrorState message={res.error} />
      ) : (
        <DocumentUploadManager
          hasProviderProfile={Boolean(provider)}
          documents={res.data.documents}
          centers={res.data.centers}
          caregivers={res.data.caregivers}
        />
      )}
    </div>
  );
}

export default function ProviderVerificationPage() {
  return (
    <Suspense fallback={<LoadingState cards={2} />}>
      <VerificationContent />
    </Suspense>
  );
}
