import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { io } from "next/cache";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import { ArrowLeftIcon, MapPinIcon } from "@/components/parent/ParentIcons";
import { ParentPageHeader } from "@/components/parent/ParentPageHeader";
import { VerificationBadge } from "@/components/provider/VerificationBadge";
import { CentrePublishToggle } from "@/features/admin/components/CentrePublishToggle";
import { CenterDescriptionModerationCard } from "@/features/admin/components/CenterDescriptionModerationCard";
import { getAdminCenterDetail } from "@/features/admin/queries";
import { requireRole } from "@/lib/auth/require-role";
import { formatAgeMonthsRange, formatDate } from "@/lib/parent/format";

export const metadata: Metadata = {
  title: "Centre Moderation · Admin Console · Little Steps",
  description: "Inspect daycare centre metadata, capacity, owning provider status, and publication gate.",
};

async function AdminCenterDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await io();
  const [, { id }] = await Promise.all([
    requireRole(["admin"], { nextPath: "/admin/daycare-centres" }),
    params,
  ]);

  const res = await getAdminCenterDetail(id);
  if (res.error) {
    return (
      <ErrorState
        message={res.error}
        retryHref="/admin/daycare-centres"
        retryLabel="Back to Centres"
      />
    );
  }
  if (!res.data) return notFound();

  const center = res.data;
  const providerApproved = center.provider?.verification_status === "approved";

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/admin/daycare-centres"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground-muted hover:text-foreground"
        >
          <ArrowLeftIcon className="h-3.5 w-3.5" />
          Back to Daycare Centres
        </Link>
      </div>

      <ParentPageHeader
        eyebrow={center.is_published ? "Live Listing" : "Draft Listing"}
        title={center.name}
        description={center.description || "No description provided."}
        actions={
          center.provider ? (
            <VerificationBadge status={center.provider.verification_status} />
          ) : undefined
        }
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-7">
          <div className="relative h-60 overflow-hidden rounded-[1.75rem] border border-foreground/8 bg-surface">
            <Image
              src="/images/experience/campus-fallback.webp"
              alt={`${center.name} architectural campus illustration`}
              fill
              sizes="(max-width: 1024px) 100vw, 680px"
              className="object-cover"
            />
          </div>
          <p className="rounded-2xl border border-foreground/8 bg-surface/75 px-4 py-2.5 text-xs text-foreground-muted">
            Preview image uses the shared Little Steps architectural render. Individual centre
            photo upload columns are not part of the current <code className="font-mono text-[11px]">daycare_centers</code> schema.
          </p>

          <section className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6 space-y-4">
            <h2 className="text-base font-bold text-foreground">Facility Details</h2>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-foreground-muted">Address</dt>
                <dd className="mt-0.5 flex items-start gap-1.5 font-medium text-foreground">
                  <MapPinIcon className="mt-0.5 h-4 w-4 shrink-0 text-peach-accent" />
                  <span>
                    {center.address_line1}
                    {center.address_line2 ? `, ${center.address_line2}` : ""}
                    <br />
                    {center.city}, {center.state} {center.postal_code} ({center.country})
                  </span>
                </dd>
              </div>
              <div>
                <dt className="text-xs text-foreground-muted">Capacity &amp; Schedule</dt>
                <dd className="mt-0.5 font-medium text-foreground">
                  {center.total_capacity} total slots · {center.is_24_7 ? "24×7 Operation" : "Scheduled Hours"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-foreground-muted">Age Range</dt>
                <dd className="mt-0.5 font-medium text-foreground">
                  {formatAgeMonthsRange(center.min_age_months, center.max_age_months)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-foreground-muted">Counts</dt>
                <dd className="mt-0.5 font-mono text-xs text-foreground">
                  {center.caregivers_count} caregivers · {center.plans_count} pricing plans
                </dd>
              </div>
              <div>
                <dt className="text-xs text-foreground-muted">Public Contact Phone</dt>
                <dd className="mt-0.5 font-mono text-xs text-foreground">
                  {center.contact_phone || "—"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-foreground-muted">Public Contact Email</dt>
                <dd className="mt-0.5 font-mono text-xs text-foreground">
                  {center.contact_email || "—"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-foreground-muted">Created</dt>
                <dd className="mt-0.5 font-mono text-xs text-foreground-muted">
                  {formatDate(center.created_at)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-foreground-muted">Slug</dt>
                <dd className="mt-0.5 font-mono text-xs text-foreground-muted">{center.slug}</dd>
              </div>
            </dl>
          </section>
        </div>

        <aside className="space-y-5 lg:col-span-5">
          <section className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6 space-y-4">
            <h2 className="text-base font-bold text-foreground">Publication Moderation</h2>
            <p className="text-xs leading-relaxed text-foreground-muted">
              Current state:{" "}
              <strong className="text-foreground">
                {center.is_published ? "Published to Parent Discovery" : "Draft / Hidden"}
              </strong>
              . Database triggers block publishing unless the owning provider is approved.
            </p>
            <CentrePublishToggle
              centerId={center.id}
              isPublished={center.is_published}
              providerApproved={providerApproved}
            />
          </section>

          <CenterDescriptionModerationCard
            centerId={center.id}
            submittedDescription={center.description}
            approvedDescription={center.approved_description}
            moderationStatus={center.description_moderation_status}
            rejectionReason={center.description_rejection_reason}
          />

          <section className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6 space-y-3">
            <h2 className="text-base font-bold text-foreground">Owning Provider</h2>
            {center.provider ? (
              <>
                <p className="text-sm font-semibold text-foreground">
                  {center.provider.organization_name}
                </p>
                <VerificationBadge status={center.provider.verification_status} />
                <div>
                  <Link
                    href={`/admin/providers/${center.provider.id}`}
                    className="mt-2 inline-flex rounded-full border border-foreground/15 px-4 py-2 text-xs font-semibold text-foreground hover:bg-surface"
                  >
                    Inspect Provider &amp; Vault
                  </Link>
                </div>
              </>
            ) : (
              <p className="text-xs text-foreground-muted">Provider reference unavailable.</p>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}

export default function AdminCenterDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<LoadingState cards={2} />}>
      <AdminCenterDetailContent params={params} />
    </Suspense>
  );
}
