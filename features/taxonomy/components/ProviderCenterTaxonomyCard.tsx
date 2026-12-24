"use client";

import { useActionState } from "react";
import {
  providerSaveCenterTaxonomyAction,
  type TaxonomyActionState,
} from "@/features/taxonomy/actions";
import type {
  AgeGroupRecord,
  ServiceCategoryRecord,
} from "@/lib/taxonomy/validation";

export interface ProviderCenterTaxonomyCardProps {
  centerId: string;
  schemaReady: boolean;
  categories: ServiceCategoryRecord[];
  ageGroups: AgeGroupRecord[];
  selectedCategoryIds: string[];
  selectedAgeGroupIds: string[];
}

const INITIAL_STATE: TaxonomyActionState = { status: "idle" };

export function ProviderCenterTaxonomyCard({
  centerId,
  schemaReady,
  categories,
  ageGroups,
  selectedCategoryIds,
  selectedAgeGroupIds,
}: ProviderCenterTaxonomyCardProps) {
  const [state, formAction, isPending] = useActionState(
    providerSaveCenterTaxonomyAction,
    INITIAL_STATE,
  );

  return (
    <section className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6 space-y-5">
      <div>
        <h2 className="text-base font-bold text-foreground">
          Supported Service Categories &amp; Age Groups
        </h2>
        <p className="mt-1 text-xs text-foreground-muted">
          Select Admin-approved categories and developmental age groups supported by this facility.
        </p>
      </div>

      {!schemaReady ? (
        <p className="rounded-xl border border-[#E9C98E] bg-sun-soft/65 px-4 py-2.5 text-xs text-[#6D4E10]">
          Center taxonomy assignment activates after proposed migration{" "}
          <code>20261224040000_step2_marketplace_modules.sql</code> is applied.
        </p>
      ) : null}

      {state.message ? (
        <div
          role={state.status === "error" ? "alert" : "status"}
          className={`rounded-2xl border px-4 py-2.5 text-xs font-medium ${
            state.status === "error"
              ? "border-[#E3A69A] bg-[#FFF1EE] text-[#8A2C1D]"
              : "border-[#9CD5BE] bg-mint-soft/75 text-[#1E543E]"
          }`}
        >
          {state.message}
        </div>
      ) : null}

      <form action={formAction} className="space-y-4">
        <input type="hidden" name="centerId" value={centerId} />

        <div>
          <p className="text-xs font-semibold text-foreground">Service Categories</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {categories.map((cat) => (
              <label
                key={cat.id}
                className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-foreground/15 bg-background px-3.5 py-1.5 text-xs font-medium text-foreground"
              >
                <input
                  type="checkbox"
                  name="categoryIds"
                  value={cat.id}
                  defaultChecked={selectedCategoryIds.includes(cat.id)}
                  disabled={!schemaReady}
                  className="h-3.5 w-3.5 accent-foreground"
                />
                {cat.name}
              </label>
            ))}
          </div>
        </div>

        <div>
          <p className="text-xs font-semibold text-foreground">Supported Age Groups</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {ageGroups.map((ag) => (
              <label
                key={ag.id}
                className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-foreground/15 bg-background px-3.5 py-1.5 text-xs font-medium text-foreground"
              >
                <input
                  type="checkbox"
                  name="ageGroupIds"
                  value={ag.id}
                  defaultChecked={selectedAgeGroupIds.includes(ag.id)}
                  disabled={!schemaReady}
                  className="h-3.5 w-3.5 accent-foreground"
                />
                {ag.name} ({ag.min_age_months}–{ag.max_age_months}m)
              </label>
            ))}
          </div>
        </div>

        <button
          type="submit"
          disabled={isPending || !schemaReady}
          className="rounded-full bg-foreground px-5 py-2 text-xs font-semibold text-background hover:bg-foreground/90 disabled:opacity-60"
        >
          {isPending ? "Saving…" : "Save Categories & Age Groups"}
        </button>
      </form>
    </section>
  );
}
