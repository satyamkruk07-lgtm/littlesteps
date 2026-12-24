import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { io } from "next/cache";
import { EmptyState } from "@/components/parent/EmptyState";
import { ErrorState } from "@/components/parent/ErrorState";
import { LoadingState } from "@/components/parent/LoadingState";
import { UsersIcon } from "@/components/parent/ParentIcons";
import { ParentPageHeader } from "@/components/parent/ParentPageHeader";
import { CaregiverBgCheckToggle } from "@/features/admin/components/CaregiverBgCheckToggle";
import { getAdminCaregiversList } from "@/features/admin/queries";
import { requireRole } from "@/lib/auth/require-role";

export const metadata: Metadata = {
  title: "Caregivers · Admin Console · Little Steps",
  description: "Verify caregiver background-check clearance and active assignment flags.",
};

const TABS: Array<{ key: "" | "checked" | "unchecked"; label: string; href: string }> = [
  { key: "", label: "All Caregivers", href: "/admin/caregivers" },
  { key: "unchecked", label: "Pending BG Check", href: "/admin/caregivers?bg=unchecked" },
  { key: "checked", label: "BG Verified", href: "/admin/caregivers?bg=checked" },
];

async function AdminCaregiversContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await io();
  const [, params] = await Promise.all([
    requireRole(["admin"], { nextPath: "/admin/caregivers" }),
    searchParams,
  ]);

  const rawBg = typeof params.bg === "string" ? params.bg : "";
  const bgFilter = rawBg === "checked" || rawBg === "unchecked" ? rawBg : "";

  const res = await getAdminCaregiversList(bgFilter);

  return (
    <div className="space-y-6">
      <ParentPageHeader
        eyebrow="Marketplace"
        title="Caregiver"
        accentWord="Verification"
        description="Toggle background-check clearance and active roster flags across daycare centres."
      />

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter caregivers">
        {TABS.map((tab) => {
          const isActive = bgFilter === tab.key;
          return (
            <Link
              key={tab.key || "all"}
              href={tab.href}
              role="tab"
              aria-selected={isActive}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                isActive
                  ? "border-foreground bg-foreground text-background"
                  : "border-foreground/12 bg-[#FFFDF9] text-foreground-muted hover:bg-surface hover:text-foreground"
              }`}
            >
              {tab.label}
            </Link>
          );
        })}
      </div>

      {res.error ? (
        <ErrorState message={res.error} />
      ) : res.data.length === 0 ? (
        <EmptyState
          icon={<UsersIcon className="h-6 w-6" />}
          title="No caregivers found"
          description="Caregiver profiles added by daycare centres will appear here for clearance review."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {res.data.map((cg) => (
            <article
              key={cg.id}
              className="flex flex-col justify-between gap-4 rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-5 shadow-[0_10px_28px_-24px_rgba(29,35,50,0.2)]"
            >
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold ${
                      cg.is_background_checked
                        ? "border-[#9CD5BE] bg-mint-soft text-[#1E543E]"
                        : "border-[#EAD389] bg-sun-soft text-[#6F5512]"
                    }`}
                  >
                    {cg.is_background_checked ? "BG Verified" : "Unverified BG"}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold ${
                      cg.is_active
                        ? "bg-sky-soft text-[#214B73]"
                        : "bg-surface-muted text-foreground-muted"
                    }`}
                  >
                    {cg.is_active ? "Active" : "Inactive"}
                  </span>
                </div>

                <div>
                  <h2 className="text-base font-bold text-foreground">{cg.display_name}</h2>
                  <p className="text-xs text-foreground-muted">
                    {cg.title} · {cg.years_experience} yrs exp
                  </p>
                  {cg.center ? (
                    <p className="mt-0.5 text-xs text-foreground-muted">
                      Centre:{" "}
                      <Link
                        href={`/admin/daycare-centres/${cg.center.id}`}
                        className="font-semibold text-foreground underline underline-offset-2"
                      >
                        {cg.center.name}
                      </Link>{" "}
                      ({cg.center.city})
                      {cg.center.provider ? ` · ${cg.center.provider.organization_name}` : ""}
                    </p>
                  ) : null}
                </div>

                {cg.certifications.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {cg.certifications.map((cert) => (
                      <span
                        key={cert}
                        className="rounded-full bg-surface px-2.5 py-0.5 text-[11px] font-medium text-foreground"
                      >
                        {cert}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>

              <div className="border-t border-foreground/8 pt-3">
                <CaregiverBgCheckToggle
                  caregiverId={cg.id}
                  isBackgroundChecked={cg.is_background_checked}
                  isActive={cg.is_active}
                  bio={cg.bio}
                  approvedBio={cg.approved_bio}
                  bioModerationStatus={cg.bio_moderation_status}
                />
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

export default function AdminCaregiversPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<LoadingState cards={2} />}>
      <AdminCaregiversContent searchParams={searchParams} />
    </Suspense>
  );
}
