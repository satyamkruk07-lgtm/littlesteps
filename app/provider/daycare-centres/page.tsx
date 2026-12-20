import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { EmptyState } from "@/components/parent/EmptyState";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import {
  ArrowRightIcon,
  ClockIcon,
  MapPinIcon,
  PlusIcon,
} from "@/components/parent/ParentIcons";
import { ParentPageHeader } from "@/components/parent/ParentPageHeader";
import { BuildingIcon } from "@/components/provider/ProviderIcons";
import { VerificationBadge } from "@/components/provider/VerificationBadge";
import { getProviderCenters } from "@/features/provider/queries";
import { requireRole } from "@/lib/auth/require-role";
import { formatAgeMonthsRange } from "@/lib/parent/format";

export const metadata: Metadata = {
  title: "Daycare Centres · Provider Console · Little Steps",
  description: "Manage daycare centre drafts, locations, capacities, and publication states.",
};

async function CentresContent() {
  const ctx = await requireRole(["provider"], { nextPath: "/provider/daycare-centres" });
  const provider = ctx.providerProfile;
  const res = provider ? await getProviderCenters(provider.id) : { data: [], error: null };

  return (
    <div>
      <ParentPageHeader
        eyebrow="Facilities"
        title="Daycare"
        accentWord="Centres"
        description="Create and manage centres under your organization. Public listing is enabled strictly after administrator verification is approved."
        actions={
          <div className="flex items-center gap-2.5">
            {provider ? <VerificationBadge status={provider.verification_status} /> : null}
            <Link
              href="/provider/daycare-centres/new"
              className="inline-flex items-center gap-1.5 rounded-full bg-foreground px-5 py-2.5 text-sm font-semibold text-background hover:bg-foreground/90"
            >
              <PlusIcon className="h-4 w-4" />
              Add Centre
            </Link>
          </div>
        }
      />

      {!provider ? (
        <EmptyState
          icon={<BuildingIcon className="h-6 w-6" />}
          title="Complete your organization profile first"
          description="Submit your organization details before creating daycare centres."
          actionLabel="Go to Provider Profile"
          actionHref="/provider/profile"
        />
      ) : res.error ? (
        <ErrorState message={res.error} />
      ) : res.data.length === 0 ? (
        <EmptyState
          icon={<BuildingIcon className="h-6 w-6" />}
          title="No daycare centres yet"
          description="Add your first centre as a private draft. You can configure caregivers, pricing plans, and availability right away."
          actionLabel="Create First Centre"
          actionHref="/provider/daycare-centres/new"
        />
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {res.data.map((center) => (
            <article
              key={center.id}
              className="flex flex-col rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6 shadow-[0_12px_30px_-24px_rgba(29,35,50,0.2)]"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold ${
                    center.is_published
                      ? "border-[#9CD5BE] bg-mint-soft text-[#1E543E]"
                      : "border-[#E9C98E] bg-sun-soft text-[#6D4E10]"
                  }`}
                >
                  {center.is_published ? "Published Live" : "Private Draft"}
                </span>
                {center.is_24_7 ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-surface px-2 py-0.5 font-mono text-[10px] font-semibold text-foreground-muted">
                    <ClockIcon className="h-3 w-3" />
                    24×7
                  </span>
                ) : null}
              </div>

              <h2 className="mt-3 text-lg font-bold text-foreground">{center.name}</h2>
              <p className="mt-1 inline-flex items-center gap-1 text-xs text-foreground-muted">
                <MapPinIcon className="h-3.5 w-3.5" />
                {center.city}, {center.state} {center.postal_code}
              </p>

              <p className="mt-3 text-xs text-foreground-muted">
                Capacity <strong className="text-foreground">{center.total_capacity}</strong> ·
                Ages {formatAgeMonthsRange(center.min_age_months, center.max_age_months)}
              </p>

              <div className="mt-auto pt-5">
                <div className="flex items-center justify-between border-t border-foreground/8 pt-4">
                  <span className="font-mono text-[10px] text-foreground-muted truncate max-w-[140px]">
                    /{center.slug}
                  </span>
                  <Link
                    href={`/provider/daycare-centres/${center.id}`}
                    className="inline-flex items-center gap-1 rounded-full bg-foreground px-4 py-1.5 text-xs font-semibold text-background hover:bg-foreground/90"
                  >
                    Manage
                    <ArrowRightIcon className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

export default function ProviderCentresPage() {
  return (
    <Suspense fallback={<LoadingState cards={3} />}>
      <CentresContent />
    </Suspense>
  );
}
