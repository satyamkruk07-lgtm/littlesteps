import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { io } from "next/cache";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import { ArrowLeftIcon } from "@/components/parent/ParentIcons";
import { ParentPageHeader } from "@/components/parent/ParentPageHeader";
import { VerificationBadge } from "@/components/provider/VerificationBadge";
import { CaregiverBgCheckToggle } from "@/features/admin/components/CaregiverBgCheckToggle";
import { CentrePublishToggle } from "@/features/admin/components/CentrePublishToggle";
import { DocumentModerationList } from "@/features/admin/components/DocumentModerationList";
import { ProviderReviewControls } from "@/features/admin/components/ProviderReviewControls";
import { getAdminProviderDetail } from "@/features/admin/queries";
import { requireRole } from "@/lib/auth/require-role";
import { formatDate } from "@/lib/parent/format";
import type { AdminDocumentRow } from "@/types/admin";

export const metadata: Metadata = {
  title: "Provider Application · Admin Console · Little Steps",
  description: "Verify provider organization details, private documents, daycare centres, and caregivers.",
};

async function AdminProviderDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await io();
  const [, { id }] = await Promise.all([
    requireRole(["admin"], { nextPath: "/admin/providers" }),
    params,
  ]);

  const res = await getAdminProviderDetail(id);
  if (res.error) {
    return (
      <ErrorState
        message={res.error}
        retryHref="/admin/providers"
        retryLabel="Back to Providers"
      />
    );
  }
  if (!res.data) return notFound();

  const { provider, ownerProfile, centers, documents, caregivers } = res.data;
  const centerById = new Map(centers.map((c) => [c.id, c]));
  const caregiverById = new Map(caregivers.map((c) => [c.id, c]));
  const providerApproved = provider.verification_status === "approved";

  const enrichedDocs: AdminDocumentRow[] = documents.map((doc) => ({
    ...doc,
    provider: {
      id: provider.id,
      organization_name: provider.organization_name,
      verification_status: provider.verification_status,
    },
    center: doc.center_id
      ? centerById.has(doc.center_id)
        ? { id: doc.center_id, name: centerById.get(doc.center_id)!.name }
        : null
      : null,
    caregiver: doc.caregiver_id
      ? caregiverById.has(doc.caregiver_id)
        ? { id: doc.caregiver_id, display_name: caregiverById.get(doc.caregiver_id)!.display_name }
        : null
      : null,
  }));

  return (
    <div className="space-y-8">
      <div>
        <Link
          href="/admin/providers"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground-muted hover:text-foreground"
        >
          <ArrowLeftIcon className="h-3.5 w-3.5" />
          Back to Providers
        </Link>
      </div>

      <ParentPageHeader
        eyebrow="Provider Verification"
        title={provider.organization_name}
        description={provider.bio || "No organization summary provided."}
        actions={<VerificationBadge status={provider.verification_status} />}
      />

      <div className="grid gap-5 lg:grid-cols-12">
        <section className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6 lg:col-span-6 space-y-4">
          <h2 className="text-base font-bold text-foreground">Organization &amp; Owner Details</h2>
          <dl className="space-y-2.5 text-sm">
            <div className="flex flex-wrap justify-between gap-2">
              <dt className="text-foreground-muted">License Number</dt>
              <dd className="font-mono text-xs font-semibold text-foreground">
                {provider.license_number || "Not submitted"}
              </dd>
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              <dt className="text-foreground-muted">Owner Name</dt>
              <dd className="text-foreground">{ownerProfile?.full_name || "Unknown"}</dd>
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              <dt className="text-foreground-muted">Owner Phone</dt>
              <dd className="font-mono text-xs text-foreground">{ownerProfile?.phone || "—"}</dd>
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              <dt className="text-foreground-muted">Owner City</dt>
              <dd className="text-foreground">{ownerProfile?.city || "—"}</dd>
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              <dt className="text-foreground-muted">Verified At</dt>
              <dd className="font-mono text-xs text-foreground-muted">
                {provider.verified_at ? formatDate(provider.verified_at) : "Not verified"}
              </dd>
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              <dt className="text-foreground-muted">Created</dt>
              <dd className="font-mono text-xs text-foreground-muted">
                {formatDate(provider.created_at)}
              </dd>
            </div>
          </dl>
          {provider.rejection_reason ? (
            <div className="rounded-2xl border border-[#E8B2A7] bg-[#FFF4F1] px-4 py-3 text-xs text-[#8A2C1D]">
              <strong>Current reviewer note:</strong> {provider.rejection_reason}
            </div>
          ) : null}
        </section>

        <section className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6 lg:col-span-6 space-y-4">
          <h2 className="text-base font-bold text-foreground">Admin Verification Decision</h2>
          <p className="text-xs text-foreground-muted">
            Rejecting, suspending, or changing license fields automatically triggers database
            safeguards to unpublish live centres owned by this provider.
          </p>
          <ProviderReviewControls
            providerId={provider.id}
            currentStatus={provider.verification_status}
            initialReason={provider.rejection_reason}
          />
        </section>
      </div>

      {/* Private Documents */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-foreground">
            Verification Documents ({enrichedDocs.length})
          </h2>
          <Link
            href="/admin/documents"
            className="text-xs font-semibold text-foreground underline underline-offset-2"
          >
            Open full vault
          </Link>
        </div>
        <DocumentModerationList documents={enrichedDocs} />
      </section>

      {/* Linked Daycare Centres */}
      <section className="space-y-4">
        <h2 className="text-lg font-bold text-foreground">
          Daycare Centres ({centers.length})
        </h2>
        {centers.length === 0 ? (
          <p className="rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] px-5 py-8 text-center text-xs text-foreground-muted">
            This provider has not created any daycare centres yet.
          </p>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {centers.map((c) => (
              <article
                key={c.id}
                className="flex flex-col justify-between gap-4 rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-5"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Link
                      href={`/admin/daycare-centres/${c.id}`}
                      className="text-base font-bold text-foreground hover:underline"
                    >
                      {c.name}
                    </Link>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold ${
                        c.is_published
                          ? "border-[#9CD5BE] bg-mint-soft text-[#1E543E]"
                          : "border-foreground/12 bg-surface-muted text-foreground-muted"
                      }`}
                    >
                      {c.is_published ? "Published" : "Draft"}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-foreground-muted">
                    {c.city}, {c.state} · Capacity {c.total_capacity} ·{" "}
                    {c.is_24_7 ? "24×7 Care" : "Scheduled Hours"}
                  </p>
                </div>
                <CentrePublishToggle
                  centerId={c.id}
                  isPublished={c.is_published}
                  providerApproved={providerApproved}
                />
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Linked Caregivers */}
      <section className="space-y-4">
        <h2 className="text-lg font-bold text-foreground">
          Caregivers ({caregivers.length})
        </h2>
        {caregivers.length === 0 ? (
          <p className="rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] px-5 py-8 text-center text-xs text-foreground-muted">
            No caregivers assigned to this provider&apos;s centres yet.
          </p>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {caregivers.map((cg) => (
              <article
                key={cg.id}
                className="flex flex-col justify-between gap-3 rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-5"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-foreground">{cg.display_name}</h3>
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                        cg.is_background_checked
                          ? "bg-mint-soft text-[#1E543E]"
                          : "bg-sun-soft text-[#6F5512]"
                      }`}
                    >
                      {cg.is_background_checked ? "BG Checked" : "Unchecked"}
                    </span>
                    {!cg.is_active ? (
                      <span className="rounded-full bg-surface-muted px-2 py-0.5 font-mono text-[10px] text-foreground-muted">
                        Inactive
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1 text-xs text-foreground-muted">
                    {cg.title} · {cg.center?.name ?? "Centre"} · {cg.years_experience} yrs exp
                  </p>
                </div>
                <CaregiverBgCheckToggle
                  caregiverId={cg.id}
                  isBackgroundChecked={cg.is_background_checked}
                  isActive={cg.is_active}
                />
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export default function AdminProviderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<LoadingState cards={3} />}>
      <AdminProviderDetailContent params={params} />
    </Suspense>
  );
}
