"use client";

import { useActionState, useState, useTransition } from "react";
import { ConfirmDialog } from "@/components/parent/ConfirmDialog";
import { EmptyState } from "@/components/parent/EmptyState";
import { EditIcon, PlusIcon, TrashIcon } from "@/components/parent/ParentIcons";
import { AgeGroupBadge } from "@/components/parent/StatusBadge";
import { DollarIcon, LockIcon } from "@/components/provider/ProviderIcons";
import {
  createPricingPlanAction,
  deletePricingPlanAction,
  togglePricingPlanActiveAction,
  updatePricingPlanAction,
  type ProviderActionState,
} from "@/features/provider/actions";
import {
  AGE_GROUP_META,
  BILLING_UNIT_LABELS,
  formatCurrency,
} from "@/lib/parent/format";
import { VALID_AGE_GROUPS } from "@/lib/parent/validation";
import type { ProviderPricingPlanRow } from "@/types/provider";

const INITIAL_STATE: ProviderActionState = { status: "idle" };

export function PricingPlansManager({
  plans,
  centers,
}: {
  plans: ProviderPricingPlanRow[];
  centers: Array<{ id: string; name: string; city: string }>;
}) {
  const [showAdd, setShowAdd] = useState(false);
  const [billingUnit, setBillingUnit] = useState<"hourly" | "daily" | "monthly">("hourly");
  const [editing, setEditing] = useState<ProviderPricingPlanRow | null>(null);
  const [deleting, setDeleting] = useState<ProviderPricingPlanRow | null>(null);
  const [feedback, setFeedback] = useState<ProviderActionState>({ status: "idle" });
  const [isPending, startTransition] = useTransition();

  const [createState, createAction, isCreating] = useActionState(
    createPricingPlanAction,
    INITIAL_STATE,
  );
  const [updateState, updateAction, isUpdating] = useActionState(
    updatePricingPlanAction,
    INITIAL_STATE,
  );

  if (centers.length === 0) {
    return (
      <EmptyState
        icon={<DollarIcon className="h-6 w-6" />}
        title="Add a daycare centre first"
        description="Pricing plans belong to a specific daycare centre."
        actionLabel="Create Daycare Centre"
        actionHref="/provider/daycare-centres/new"
      />
    );
  }

  const toggleActive = (plan: ProviderPricingPlanRow) => {
    startTransition(async () => {
      const res = await togglePricingPlanActiveAction(plan.id, !plan.is_active);
      setFeedback(res);
    });
  };

  const confirmDelete = () => {
    if (!deleting) return;
    startTransition(async () => {
      const res = await deletePricingPlanAction(deleting.id);
      setFeedback(res);
      if (res.status === "success") setDeleting(null);
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[1.5rem] border border-foreground/8 bg-surface/75 px-5 py-3.5 text-xs text-foreground-muted">
        <p>
          Once referenced by bookings or subscriptions, a plan&apos;s centre, billing unit, and
          age group are locked by PostgreSQL triggers.
        </p>
        <button
          type="button"
          onClick={() => {
            setShowAdd((p) => !p);
            setEditing(null);
          }}
          className="inline-flex items-center gap-1.5 rounded-full bg-foreground px-4 py-2 text-xs font-semibold text-background hover:bg-foreground/90"
        >
          <PlusIcon className="h-3.5 w-3.5" />
          {showAdd ? "Hide Form" : "New Pricing Plan"}
        </button>
      </div>

      {feedback.message ? (
        <div
          role={feedback.status === "error" ? "alert" : "status"}
          className={`rounded-2xl border px-4 py-3 text-xs font-medium ${
            feedback.status === "error"
              ? "border-[#E3A69A] bg-[#FFF1EE] text-[#8A2C1D]"
              : "border-[#9CD5BE] bg-mint-soft/75 text-[#1E543E]"
          }`}
        >
          {feedback.message}
        </div>
      ) : null}

      {showAdd ? (
        <form
          action={createAction}
          className="rounded-[1.75rem] border border-foreground/10 bg-[#FFFDF9] p-6 space-y-4"
        >
          <h2 className="text-lg font-bold text-foreground">Create Pricing Plan</h2>
          {createState.message ? (
            <p
              role={createState.status === "error" ? "alert" : "status"}
              className={`rounded-xl px-3.5 py-2.5 text-xs font-medium ${
                createState.status === "error"
                  ? "bg-[#FFF1EE] text-[#8A2C1D]"
                  : "bg-mint-soft/75 text-[#1E543E]"
              }`}
            >
              {createState.message}
            </p>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-foreground">Centre</label>
              <select
                name="centerId"
                required
                className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2.5 text-sm"
              >
                {centers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-foreground">Plan name</label>
              <input
                name="name"
                required
                placeholder="e.g., Flexible Hourly Care"
                className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-foreground">Billing unit</label>
              <select
                name="billingUnit"
                value={billingUnit}
                onChange={(e) =>
                  setBillingUnit(e.target.value as "hourly" | "daily" | "monthly")
                }
                className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2.5 text-sm"
              >
                <option value="hourly">Hourly</option>
                <option value="daily">Daily</option>
                <option value="monthly">Monthly</option>
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-4">
            <div>
              <label className="block text-xs font-semibold text-foreground">Price</label>
              <input
                name="priceAmount"
                type="number"
                step="0.01"
                min="0.01"
                required
                placeholder="25.00"
                className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-foreground">Currency</label>
              <input
                name="currency"
                defaultValue="USD"
                maxLength={3}
                className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 font-mono text-sm uppercase"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-foreground">Age group</label>
              <select
                name="ageGroup"
                defaultValue=""
                className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2.5 text-sm"
              >
                <option value="">All age groups</option>
                {VALID_AGE_GROUPS.map((g) => (
                  <option key={g} value={g}>
                    {AGE_GROUP_META[g].label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-foreground">
                Included hrs/mo {billingUnit === "monthly" ? "" : "(monthly only)"}
              </label>
              <input
                name="includedHoursPerMonth"
                type="number"
                min={1}
                max={744}
                disabled={billingUnit !== "monthly"}
                placeholder={billingUnit === "monthly" ? "160" : "—"}
                className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 text-sm disabled:opacity-50"
              />
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-medium text-foreground">
            <input type="checkbox" name="isActive" defaultChecked className="h-4 w-4 accent-foreground" />
            Active and selectable by parents
          </label>

          <div>
            <button
              type="submit"
              disabled={isCreating}
              className="rounded-full bg-foreground px-5 py-2.5 text-sm font-semibold text-background hover:bg-foreground/90 disabled:opacity-60"
            >
              {isCreating ? "Creating…" : "Create Plan"}
            </button>
          </div>
        </form>
      ) : null}

      {editing ? (
        <form
          key={editing.id}
          action={updateAction}
          className="rounded-[1.75rem] border border-[#F1BEAC] bg-peach-soft/22 p-6 space-y-4"
        >
          <input type="hidden" name="planId" value={editing.id} />
          <input type="hidden" name="centerId" value={editing.center_id} />
          <input type="hidden" name="billingUnit" value={editing.billing_unit} />
          <input type="hidden" name="ageGroup" value={editing.age_group ?? ""} />
          <h2 className="text-base font-bold text-foreground">Edit {editing.name}</h2>
          {updateState.message ? (
            <p
              role={updateState.status === "error" ? "alert" : "status"}
              className={`rounded-xl px-3.5 py-2.5 text-xs font-medium ${
                updateState.status === "error"
                  ? "bg-[#FFF1EE] text-[#8A2C1D]"
                  : "bg-mint-soft/75 text-[#1E543E]"
              }`}
            >
              {updateState.message}
            </p>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-foreground">Plan name</label>
              <input
                name="name"
                required
                defaultValue={editing.name}
                className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-foreground">Price</label>
              <input
                name="priceAmount"
                type="number"
                step="0.01"
                min="0.01"
                required
                defaultValue={(editing.price_cents / 100).toFixed(2)}
                className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-foreground">Currency</label>
              <input
                name="currency"
                defaultValue={editing.currency}
                maxLength={3}
                className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 font-mono text-sm uppercase"
              />
            </div>
          </div>
          {editing.billing_unit === "monthly" ? (
            <div className="max-w-xs">
              <label className="block text-xs font-semibold text-foreground">
                Included hours per month
              </label>
              <input
                name="includedHoursPerMonth"
                type="number"
                min={1}
                max={744}
                defaultValue={editing.included_hours_per_month ?? ""}
                className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 text-sm"
              />
            </div>
          ) : null}
          <label className="inline-flex items-center gap-2 text-xs font-medium text-foreground">
            <input
              type="checkbox"
              name="isActive"
              defaultChecked={editing.is_active}
              className="h-4 w-4 accent-foreground"
            />
            Active
          </label>
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={isUpdating}
              className="rounded-full bg-foreground px-5 py-2 text-xs font-semibold text-background hover:bg-foreground/90 disabled:opacity-60"
            >
              {isUpdating ? "Saving…" : "Save Changes"}
            </button>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="rounded-full border border-foreground/15 bg-background px-4 py-2 text-xs font-semibold text-foreground"
            >
              Done
            </button>
          </div>
        </form>
      ) : null}

      {plans.length === 0 ? (
        <EmptyState
          icon={<DollarIcon className="h-6 w-6" />}
          title="No pricing plans created yet"
          description="Create hourly, daily, or monthly plans so parents can submit real booking or subscription requests."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {plans.map((plan) => {
            const totalRefs = plan.booking_ref_count + plan.subscription_ref_count;
            const isLocked = totalRefs > 0;
            return (
              <article
                key={plan.id}
                className="flex flex-col rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-5 shadow-[0_10px_28px_-24px_rgba(29,35,50,0.2)]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded-full bg-surface px-2.5 py-0.5 font-mono text-[10px] font-semibold text-foreground-muted uppercase">
                    {plan.billing_unit}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {isLocked ? (
                      <span
                        title="Referenced by bookings or subscriptions"
                        className="inline-flex items-center gap-1 rounded-full border border-foreground/12 bg-surface-muted px-2 py-0.5 font-mono text-[10px] text-foreground-muted"
                      >
                        <LockIcon className="h-3 w-3" />
                        {totalRefs} ref{totalRefs === 1 ? "" : "s"}
                      </span>
                    ) : null}
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                        plan.is_active
                          ? "bg-mint-soft text-[#1E543E]"
                          : "bg-surface-muted text-foreground-muted"
                      }`}
                    >
                      {plan.is_active ? "Active" : "Paused"}
                    </span>
                  </div>
                </div>

                <h3 className="mt-3 text-base font-bold text-foreground">{plan.name}</h3>
                <p className="text-xs text-foreground-muted">{plan.center?.name}</p>

                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  {plan.age_group ? (
                    <AgeGroupBadge ageGroup={plan.age_group} />
                  ) : (
                    <span className="text-[11px] text-foreground-muted">All age groups</span>
                  )}
                  {plan.included_hours_per_month ? (
                    <span className="text-[11px] text-foreground-muted">
                      · {plan.included_hours_per_month} hrs/mo
                    </span>
                  ) : null}
                </div>

                <p className="mt-4 text-2xl font-bold text-foreground">
                  {formatCurrency(plan.price_cents, plan.currency)}{" "}
                  <span className="text-xs font-normal text-foreground-muted">
                    {BILLING_UNIT_LABELS[plan.billing_unit]}
                  </span>
                </p>

                <div className="mt-auto pt-4">
                  <div className="flex flex-wrap items-center gap-2 border-t border-foreground/8 pt-3.5">
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(plan);
                      setShowAdd(false);
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-foreground/15 px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-surface"
                  >
                    <EditIcon className="h-3.5 w-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => toggleActive(plan)}
                    className="rounded-full border border-foreground/15 px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-surface disabled:opacity-60"
                  >
                    {plan.is_active ? "Deactivate" : "Activate"}
                  </button>
                  {!isLocked ? (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => setDeleting(plan)}
                      aria-label={`Delete ${plan.name}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#E8B2A7] text-[#9E3121] hover:bg-[#FFF0EC]"
                    >
                      <TrashIcon className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleting)}
        title={`Delete ${deleting?.name ?? "plan"}?`}
        description="Only unreferenced pricing plans can be deleted. Existing plans used in bookings or subscriptions must be deactivated instead."
        confirmLabel="Delete Plan"
        cancelLabel="Keep"
        pending={isPending}
        onConfirm={confirmDelete}
        onCancel={() => {
          if (!isPending) setDeleting(null);
        }}
      />
    </div>
  );
}
