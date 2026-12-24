"use client";

import { useActionState, useState } from "react";
import {
  adminUpsertAgeGroupAction,
  adminUpsertServiceCategoryAction,
  type TaxonomyActionState,
} from "@/features/taxonomy/actions";
import type {
  AgeGroupRecord,
  ServiceCategoryRecord,
} from "@/lib/taxonomy/validation";

export interface AdminTaxonomyManagerProps {
  schemaReady: boolean;
  categories: ServiceCategoryRecord[];
  ageGroups: AgeGroupRecord[];
}

const INITIAL_STATE: TaxonomyActionState = { status: "idle" };

export function AdminTaxonomyManager({
  schemaReady,
  categories,
  ageGroups,
}: AdminTaxonomyManagerProps) {
  const [editingCat, setEditingCat] = useState<ServiceCategoryRecord | null>(null);
  const [editingAge, setEditingAge] = useState<AgeGroupRecord | null>(null);

  const [catState, catAction, isSavingCat] = useActionState(
    adminUpsertServiceCategoryAction,
    INITIAL_STATE,
  );
  const [ageState, ageAction, isSavingAge] = useActionState(
    adminUpsertAgeGroupAction,
    INITIAL_STATE,
  );

  return (
    <div className="space-y-8">
      {!schemaReady ? (
        <div
          role="note"
          className="rounded-2xl border border-[#E9C98E] bg-sun-soft/75 px-4 py-3 text-xs text-[#6D4E10]"
        >
          Dynamic taxonomy tables require pending SQL migration{" "}
          <code>20261224040000_step2_marketplace_modules.sql</code> to be applied. Showing
          baseline default definitions in read-only mode.
        </div>
      ) : null}

      {/* Service Categories Section */}
      <section className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-foreground">Service Categories</h2>
            <p className="text-xs text-foreground-muted">
              Referenced categories cannot be deleted destructively; deactivate unused
              categories to preserve historical bookings.
            </p>
          </div>
          {editingCat ? (
            <button
              type="button"
              onClick={() => setEditingCat(null)}
              className="rounded-full border border-foreground/15 px-3 py-1 text-xs font-semibold"
            >
              + Create New Category
            </button>
          ) : null}
        </div>

        {catState.message ? (
          <div
            role={catState.status === "error" ? "alert" : "status"}
            className={`rounded-2xl border px-4 py-2.5 text-xs font-medium ${
              catState.status === "error"
                ? "border-[#E3A69A] bg-[#FFF1EE] text-[#8A2C1D]"
                : "border-[#9CD5BE] bg-mint-soft/75 text-[#1E543E]"
            }`}
          >
            {catState.message}
          </div>
        ) : null}

        <form
          key={editingCat?.id ?? "new-cat"}
          action={catAction}
          className="grid gap-3 rounded-2xl border border-foreground/10 bg-surface/55 p-4 sm:grid-cols-12"
        >
          {editingCat ? <input type="hidden" name="id" value={editingCat.id} /> : null}
          <div className="sm:col-span-3">
            <label className="block text-[11px] font-semibold text-foreground">
              Category Name *
            </label>
            <input
              name="name"
              type="text"
              required
              defaultValue={editingCat?.name ?? ""}
              placeholder="e.g., After School"
              className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2 text-xs"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="block text-[11px] font-semibold text-foreground">
              Slug {editingCat ? "(locked)" : "*"}
            </label>
            <input
              name="slug"
              type="text"
              readOnly={Boolean(editingCat)}
              defaultValue={editingCat?.slug ?? ""}
              placeholder="after-school"
              className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2 font-mono text-xs read-only:opacity-65"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="block text-[11px] font-semibold text-foreground">
              Description
            </label>
            <input
              name="description"
              type="text"
              maxLength={300}
              defaultValue={editingCat?.description ?? ""}
              placeholder="Optional description"
              className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2 text-xs"
            />
          </div>
          <div className="sm:col-span-1">
            <label className="block text-[11px] font-semibold text-foreground">Order</label>
            <input
              name="displayOrder"
              type="number"
              min={0}
              defaultValue={editingCat?.display_order ?? categories.length + 1}
              className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-2.5 py-2 text-xs"
            />
          </div>
          <div className="flex flex-col justify-between gap-2 sm:col-span-2">
            <label className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
              <input
                type="checkbox"
                name="isActive"
                defaultChecked={editingCat ? editingCat.is_active !== false : true}
                className="h-4 w-4 accent-foreground"
              />
              Active
            </label>
            <button
              type="submit"
              disabled={isSavingCat || !schemaReady}
              className="rounded-full bg-foreground px-4 py-2 text-xs font-semibold text-background hover:bg-foreground/90 disabled:opacity-60"
            >
              {isSavingCat ? "Saving…" : editingCat ? "Update" : "Add"}
            </button>
          </div>
        </form>

        <div className="divide-y divide-foreground/8">
          {categories.map((cat) => (
            <div
              key={cat.id}
              className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-foreground">{cat.name}</span>
                  <span className="font-mono text-[10px] text-foreground-muted">
                    /{cat.slug}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                      cat.is_active !== false
                        ? "bg-mint-soft text-[#1E543E]"
                        : "bg-surface-muted text-foreground-muted"
                    }`}
                  >
                    {cat.is_active !== false ? "Active" : "Inactive"}
                  </span>
                </div>
                {cat.description ? (
                  <p className="mt-0.5 text-foreground-muted">{cat.description}</p>
                ) : null}
              </div>

              <div className="flex items-center gap-3">
                <span className="font-mono text-[11px] text-foreground-muted">
                  Order #{cat.display_order} · {cat.center_count ?? 0} centres
                </span>
                <button
                  type="button"
                  disabled={!schemaReady}
                  onClick={() => setEditingCat(cat)}
                  className="rounded-full border border-foreground/15 px-3 py-1 font-semibold hover:bg-surface disabled:opacity-50"
                >
                  Edit
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Dynamic Age Groups Section */}
      <section className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-foreground">
              Child Age Groups (Months)
            </h2>
            <p className="text-xs text-foreground-muted">
              Active ranges must be non-negative and non-overlapping (enforced in both
              app validation and database trigger).
            </p>
          </div>
          {editingAge ? (
            <button
              type="button"
              onClick={() => setEditingAge(null)}
              className="rounded-full border border-foreground/15 px-3 py-1 text-xs font-semibold"
            >
              + Create New Age Group
            </button>
          ) : null}
        </div>

        {ageState.message ? (
          <div
            role={ageState.status === "error" ? "alert" : "status"}
            className={`rounded-2xl border px-4 py-2.5 text-xs font-medium ${
              ageState.status === "error"
                ? "border-[#E3A69A] bg-[#FFF1EE] text-[#8A2C1D]"
                : "border-[#9CD5BE] bg-mint-soft/75 text-[#1E543E]"
            }`}
          >
            {ageState.message}
          </div>
        ) : null}

        <form
          key={editingAge?.id ?? "new-age"}
          action={ageAction}
          className="grid gap-3 rounded-2xl border border-foreground/10 bg-surface/55 p-4 sm:grid-cols-12"
        >
          {editingAge ? <input type="hidden" name="id" value={editingAge.id} /> : null}
          <div className="sm:col-span-3">
            <label className="block text-[11px] font-semibold text-foreground">Name *</label>
            <input
              name="name"
              type="text"
              required
              defaultValue={editingAge?.name ?? ""}
              placeholder="e.g., Pre-K"
              className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2 text-xs"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-semibold text-foreground">
              Slug {editingAge ? "(locked)" : "*"}
            </label>
            <input
              name="slug"
              type="text"
              readOnly={Boolean(editingAge)}
              defaultValue={editingAge?.slug ?? ""}
              placeholder="pre_k"
              className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2 font-mono text-xs read-only:opacity-65"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-semibold text-foreground">
              Min (months) *
            </label>
            <input
              name="minAgeMonths"
              type="number"
              min={0}
              max={216}
              required
              defaultValue={editingAge?.min_age_months ?? 0}
              className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-2.5 py-2 text-xs"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-semibold text-foreground">
              Max (months) *
            </label>
            <input
              name="maxAgeMonths"
              type="number"
              min={0}
              max={216}
              required
              defaultValue={editingAge?.max_age_months ?? 12}
              className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-2.5 py-2 text-xs"
            />
          </div>
          <div className="sm:col-span-1">
            <label className="block text-[11px] font-semibold text-foreground">Order</label>
            <input
              name="displayOrder"
              type="number"
              min={0}
              defaultValue={editingAge?.display_order ?? ageGroups.length + 1}
              className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-2.5 py-2 text-xs"
            />
          </div>
          <div className="flex flex-col justify-between gap-2 sm:col-span-2">
            <label className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
              <input
                type="checkbox"
                name="isActive"
                defaultChecked={editingAge ? editingAge.is_active !== false : true}
                className="h-4 w-4 accent-foreground"
              />
              Active
            </label>
            <button
              type="submit"
              disabled={isSavingAge || !schemaReady}
              className="rounded-full bg-foreground px-4 py-2 text-xs font-semibold text-background hover:bg-foreground/90 disabled:opacity-60"
            >
              {isSavingAge ? "Saving…" : editingAge ? "Update" : "Add"}
            </button>
          </div>
        </form>

        <div className="divide-y divide-foreground/8">
          {ageGroups.map((ag) => (
            <div
              key={ag.id}
              className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
            >
              <div className="flex items-center gap-2">
                <span className="font-bold text-foreground">{ag.name}</span>
                <span className="font-mono text-[11px] text-foreground-muted">
                  ({ag.min_age_months}–{ag.max_age_months} months · {ag.slug})
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                    ag.is_active !== false
                      ? "bg-mint-soft text-[#1E543E]"
                      : "bg-surface-muted text-foreground-muted"
                  }`}
                >
                  {ag.is_active !== false ? "Active" : "Inactive"}
                </span>
              </div>
              <button
                type="button"
                disabled={!schemaReady}
                onClick={() => setEditingAge(ag)}
                className="rounded-full border border-foreground/15 px-3 py-1 font-semibold hover:bg-surface disabled:opacity-50"
              >
                Edit
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
