import Link from "next/link";
import { getInitials } from "@/lib/parent/format";
import {
  ArrowRightIcon,
  MapPinIcon,
  ShieldCheckIcon,
} from "@/components/parent/ParentIcons";
import type { CaregiverCardModel } from "@/types/parent";

export interface CaregiverCardProps {
  caregiver: CaregiverCardModel;
}

export function CaregiverCard({ caregiver }: CaregiverCardProps) {
  return (
    <article className="flex h-full flex-col rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-5 shadow-[0_12px_30px_-24px_rgba(29,35,50,0.22)] transition duration-200 hover:-translate-y-0.5 hover:border-foreground/15">
      <div className="flex items-start gap-3.5">
        <div
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-lavender-soft text-base font-bold text-[#4E3B87]"
          aria-hidden="true"
        >
          {getInitials(caregiver.display_name, "CG")}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <h3 className="truncate text-base font-bold text-foreground">
              {caregiver.display_name}
            </h3>
            {caregiver.is_background_checked ? (
              <span
                title="Background checked"
                className="inline-flex items-center gap-1 rounded-full border border-[#9CD5BE] bg-mint-soft/80 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#1E543E]"
              >
                <ShieldCheckIcon className="h-3 w-3" />
                Checked
              </span>
            ) : null}
          </div>
          <p className="mt-0.5 text-sm font-medium text-foreground-muted">
            {caregiver.title}
          </p>
          <p className="mt-1 text-xs text-foreground-muted">
            {caregiver.years_experience} yr{caregiver.years_experience === 1 ? "" : "s"} experience
          </p>
        </div>
      </div>

      {caregiver.bio ? (
        <p className="mt-3.5 line-clamp-2 text-sm leading-relaxed text-foreground-muted">
          {caregiver.bio}
        </p>
      ) : null}

      <div className="mt-3.5 flex flex-wrap gap-1.5">
        {caregiver.languages.slice(0, 3).map((lang) => (
          <span
            key={lang}
            className="rounded-full bg-sky-soft/75 px-2.5 py-0.5 text-[11px] font-medium text-[#214B73]"
          >
            {lang}
          </span>
        ))}
        {caregiver.certifications.slice(0, 2).map((cert) => (
          <span
            key={cert}
            className="rounded-full border border-foreground/10 bg-surface px-2.5 py-0.5 text-[11px] font-medium text-foreground-muted"
          >
            {cert}
          </span>
        ))}
      </div>

      <div className="mt-auto pt-4">
        <div className="flex items-center justify-between gap-3 border-t border-foreground/8 pt-4">
        {caregiver.center ? (
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-foreground">
              {caregiver.center.name}
            </p>
            <p className="inline-flex items-center gap-1 text-[11px] text-foreground-muted">
              <MapPinIcon className="h-3 w-3 shrink-0" />
              {caregiver.center.city}, {caregiver.center.state}
            </p>
          </div>
        ) : (
          <span />
        )}

        <Link
          href={`/parent/caregivers/${caregiver.id}`}
          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-foreground/15 bg-background px-3.5 py-1.5 text-xs font-semibold text-foreground transition hover:bg-surface"
        >
          Profile
          <ArrowRightIcon className="h-3.5 w-3.5" />
        </Link>
        </div>
      </div>
    </article>
  );
}
