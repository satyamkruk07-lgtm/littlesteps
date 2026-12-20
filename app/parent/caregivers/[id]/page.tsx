import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ClockIcon,
  MapPinIcon,
  ShieldCheckIcon,
} from "@/components/parent/ParentIcons";
import { requireRole } from "@/lib/auth/require-role";
import { getInitials } from "@/lib/parent/format";
import { getCaregiverDetail } from "@/lib/parent/queries";

export const metadata: Metadata = {
  title: "Caregiver Profile · Parent Studio · Little Steps",
  description: "View caregiver qualifications, languages, and associated verified daycare center.",
};

async function CaregiverDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireRole(["parent"], { nextPath: "/parent/caregivers" });
  const { id } = await params;
  const res = await getCaregiverDetail(id);

  if (res.error) {
    return (
      <ErrorState
        message={res.error}
        retryHref="/parent/caregivers"
        retryLabel="Back to Caregivers"
      />
    );
  }

  if (!res.data) {
    notFound();
  }

  const { caregiver, centerPlansCount } = res.data;

  return (
    <div className="space-y-6">
      <Link
        href="/parent/caregivers"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground-muted transition hover:text-foreground"
      >
        <ArrowLeftIcon className="h-3.5 w-3.5" />
        Back to Caregivers
      </Link>

      <div className="grid gap-6 lg:grid-cols-12">
        <section className="rounded-[2rem] border border-foreground/8 bg-[#FFFDF9] p-6 shadow-[0_14px_34px_-26px_rgba(29,35,50,0.22)] sm:p-8 lg:col-span-8">
          <div className="flex flex-wrap items-start gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-lavender-soft text-xl font-bold text-[#4E3B87]">
              {getInitials(caregiver.display_name, "CG")}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                  {caregiver.display_name}
                </h1>
                {caregiver.is_background_checked ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#9CD5BE] bg-mint-soft px-3 py-0.5 font-mono text-[11px] font-semibold text-[#1E543E]">
                    <ShieldCheckIcon className="h-3.5 w-3.5" />
                    Background Checked
                  </span>
                ) : null}
              </div>
              <p className="mt-1 text-base font-medium text-foreground-muted">
                {caregiver.title}
              </p>
              <p className="mt-1 text-xs text-foreground-muted">
                {caregiver.years_experience} year{caregiver.years_experience === 1 ? "" : "s"} of
                childcare experience
              </p>
            </div>
          </div>

          <div className="mt-6 border-t border-foreground/8 pt-6">
            <h2 className="text-sm font-bold text-foreground">About</h2>
            <p className="mt-2 text-sm leading-relaxed text-foreground-muted">
              {caregiver.bio?.trim() ||
                "This caregiver works at a verified Little Steps center. Book through the daycare center to coordinate care."}
            </p>
          </div>

          <div className="mt-6 grid gap-5 sm:grid-cols-2">
            <div className="rounded-2xl bg-surface/75 p-4">
              <h2 className="text-xs font-bold tracking-wide text-foreground-muted uppercase">
                Languages Spoken
              </h2>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {caregiver.languages.length > 0 ? (
                  caregiver.languages.map((lang) => (
                    <span
                      key={lang}
                      className="rounded-full bg-sky-soft px-3 py-1 text-xs font-semibold text-[#214B73]"
                    >
                      {lang}
                    </span>
                  ))
                ) : (
                  <span className="text-xs text-foreground-muted">Not specified</span>
                )}
              </div>
            </div>

            <div className="rounded-2xl bg-surface/75 p-4">
              <h2 className="text-xs font-bold tracking-wide text-foreground-muted uppercase">
                Listed Certifications
              </h2>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {caregiver.certifications.length > 0 ? (
                  caregiver.certifications.map((cert) => (
                    <span
                      key={cert}
                      className="rounded-full border border-foreground/10 bg-background px-3 py-1 text-xs font-medium text-foreground"
                    >
                      {cert}
                    </span>
                  ))
                ) : (
                  <span className="text-xs text-foreground-muted">None listed yet</span>
                )}
              </div>
            </div>
          </div>
        </section>

        <aside className="space-y-4 lg:col-span-4">
          {caregiver.center ? (
            <div className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6">
              <p className="font-mono text-[10px] font-semibold tracking-wider text-foreground-muted uppercase">
                Associated Verified Center
              </p>
              <h2 className="mt-2 text-lg font-bold text-foreground">
                {caregiver.center.name}
              </h2>
              <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-foreground-muted">
                <MapPinIcon className="h-3.5 w-3.5" />
                {caregiver.center.city}, {caregiver.center.state}
              </p>
              {caregiver.center.is_24_7 ? (
                <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-surface px-2.5 py-1 text-[11px] font-semibold text-foreground">
                  <ClockIcon className="h-3.5 w-3.5 text-peach-accent" />
                  24×7 Care Windows
                </p>
              ) : null}
              <p className="mt-3 text-xs text-foreground-muted">
                {centerPlansCount} active pricing plan{centerPlansCount === 1 ? "" : "s"} available
                for booking requests.
              </p>
              <Link
                href={`/parent/daycare/${caregiver.center.id}`}
                className="mt-5 inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-foreground px-5 py-2.5 text-sm font-semibold text-background transition hover:bg-foreground/90"
              >
                View Center & Availability
                <ArrowRightIcon className="h-4 w-4" />
              </Link>
            </div>
          ) : null}

          <div className="rounded-[1.5rem] border border-foreground/8 bg-surface/75 p-4 text-xs leading-relaxed text-foreground-muted">
            Personal identity documents, internal verification notes, and private phone numbers
            are never displayed publicly on caregiver profiles.
          </div>
        </aside>
      </div>
    </div>
  );
}

export default function ParentCaregiverDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<LoadingState cards={2} />}>
      <CaregiverDetailContent params={params} />
    </Suspense>
  );
}
