import type { ReactNode } from "react";
import { AGE_GROUP_META, formatDate, getInitials } from "@/lib/parent/format";
import { AgeGroupBadge } from "@/components/parent/StatusBadge";
import type { ChildRecord } from "@/types/parent";

export interface ChildProfileCardProps {
  child: ChildRecord;
  actions?: ReactNode;
}

export function ChildProfileCard({ child, actions }: ChildProfileCardProps) {
  const meta = AGE_GROUP_META[child.age_group];

  return (
    <article className="flex flex-col justify-between gap-4 rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-5 shadow-[0_10px_28px_-24px_rgba(29,35,50,0.2)] transition duration-200 hover:border-foreground/15">
      <div className="flex items-start gap-3.5">
        <div
          className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-base font-bold ${meta.avatarClass}`}
          aria-hidden="true"
        >
          {getInitials(child.first_name, "CH")}
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-base font-bold text-foreground">
            {child.first_name}
          </h3>
          <div className="mt-1.5">
            <AgeGroupBadge ageGroup={child.age_group} />
          </div>
          <p className="mt-2.5 text-xs text-foreground-muted">
            Added {formatDate(child.created_at)}
          </p>
        </div>
      </div>

      {actions ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-foreground/8 pt-3.5">
          {actions}
        </div>
      ) : null}
    </article>
  );
}
