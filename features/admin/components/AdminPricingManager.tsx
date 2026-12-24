"use client";

import { useActionState, useState, useTransition } from "react";
import { ConfirmDialog } from "@/components/parent/ConfirmDialog";
import { EmptyState } from "@/components/parent/EmptyState";
import { PlusIcon, TrashIcon } from "@/components/parent/ParentIcons";
import { AgeGroupBadge } from "@/components/parent/StatusBadge";
import { DollarIcon, LockIcon } from "@/components/provider/ProviderIcons";
import {
  adminCreatePricingPlanAction,
  adminDeletePricingPlanAction,
  adminTogglePricingPlanAction,
  type AdminActionState,
} from "@/features/admin/actions";
import {
  AGE_GROUP_META,
  BILLING_UNIT_LABELS,
  formatCurrency,
} from "@/lib/parent/format";
import { VALID_AGE_GROUPS } from "@/lib/parent/validation";
import type { AdminPricingPlanRow } from "@/types/admin";

const INITIAL_STATE: AdminActionState = { status: "idle" };

export function AdminPricingManager({
  plans,
  centers,
}: {
  plans: AdminPricingPlanRow[];
  centers: Array<{ id: string; name: string; city: string }>;
}) {
  const [showAdd, setShowAdd] = useState(false);
  const [billingUnit, setBillingUnit] = useState<"hourly" | "daily" | "monthly">("hourly");
  const [deleting, setDeleting] = useState<AdminPricingPlanRow | null>(null);
  const [feedback, setFeedback] = useState<AdminActionState>({ status: "idle" });
  const [isPending, startTransition] = useTransition();

  const [createState, createAction, isCreating] = useActionState(
    adminCreatePricingPlanAction,
    INITIAL_STATE,
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[1.5rem] border border-foreground/8 bg-surface/75 px-5 py-3.5 text-xs text-foreground-muted">
        <p>
          Referenced pricing plans cannot be deleted or structurally altered—deactivate them
          instead to stop new selections while keeping history intact.
        </p>
        {centers.length > 0 ? (
          <button
            type="button"
            onClick={() => setShowAdd((p) => !p)}
            className="inline-flex items-center gap-1.5 rounded-full bg-foreground px-4 py-2 text-xs font-semibold text-background"
          >
            <PlusIcon className="h-3.5 w-3.5" />
            {showAdd ? "Hide Form" : "Add Plan"}
          </button>
        ) : null}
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

      {showAdd && centers.length > 0 ? (
        <form
          action={createAction}
          className="rounded-[1.75rem] border border-foreground/10 bg-[#FFFDF9] p-6 space-y-4"
        >
          <h2 className="text-base font-bold text-foreground">Create Pricing Plan (Admin)</h2>
          {createState.message ? (
            <p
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
            <select
              name="centerId"
              required
              aria-label="Daycare centre"
              className="rounded-xl border border-foreground/15 bg-background px-3 py-2.5 text-sm"
            >
              {centers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.city})
                </option>
              ))}
            </select>
            <input
              name="name"
              required
              aria-label="Plan name"
              placeholder="Plan name"
              className="rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 text-sm"
            />
            <select
              name="billingUnit"
              value={billingUnit}
              onChange={(e) => setBillingUnit(e.target.value as "hourly" | "daily" | "monthly")}
              aria-label="Billing unit"
              className="rounded-xl border border-foreground/15 bg-background px-3 py-2.5 text-sm"
            >
              <option value="hourly">Hourly</option>
              <option value="daily">Daily</option>
              <option value="monthly">Monthly</option>
            </select>
          </div>
          <div className="grid gap-4 sm:grid-cols-4">
            <input
              name="priceAmount"
              type="number"
              step="0.01"
              min="0.01"
              required
              aria-label="Price amount"
              placeholder="Price"
              className="rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 text-sm"
            />
            <input
              name="currency"
              defaultValue="USD"
              maxLength={3}
              aria-label="Currency code"
              className="rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 font-mono text-sm uppercase"
            />
            <select
              name="ageGroup"
              defaultValue=""
              aria-label="Target age group"
              className="rounded-xl border border-foreground/15 bg-background px-3 py-2.5 text-sm"
            >
              <option value="">All ages</option>
              {VALID_AGE_GROUPS.map((g) => (
                <option key={g} value={g}>
                  {AGE_GROUP_META[g].label}
                </option>
              ))}
            </select>
            <input
              name="includedHoursPerMonth"
              type="number"
              min={1}
              max={744}
              disabled={billingUnit !== "monthly"}
              aria-label="Included hours per month"
              placeholder={billingUnit === "monthly" ? "Hours/mo" : "—"}
              className="rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 text-sm disabled:opacity-50"
            />
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-medium">
            <input type="checkbox" name="isActive" defaultChecked className="h-4 w-4 accent-foreground" />
            Active
          </label>
          <div>
            <button
              type="submit"
              disabled={isCreating}
              className="rounded-full bg-foreground px-5 py-2 text-xs font-semibold text-background"
            >
              {isCreating ? "Creating…" : "Create Plan"}
            </button>
          </div>
        </form>
      ) : null}

      {plans.length === 0 ? (
        <EmptyState
          icon={<DollarIcon className="h-6 w-6" />}
          title="No pricing plans found"
          description="Pricing plans created by providers or admins will appear here with live booking/subscription reference counts."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {plans.map((plan) => {
            const totalRefs = plan.booking_ref_count + plan.subscription_ref_count;
            const locked = totalRefs > 0;
            return (
              <article
                key={plan.id}
                className="flex flex-col rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded-full bg-surface px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-foreground-muted">
                    {plan.billing_unit}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {locked ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-surface-muted px-2 py-0.5 font-mono text-[10px] text-foreground-muted">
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
                      {plan.is_active ? "Active" : "Inactive"}
                    </span>
                  </div>
                </div>
                <h3 className="mt-2.5 text-base font-bold text-foreground">{plan.name}</h3>
                <p className="text-xs text-foreground-muted">
                  {plan.center?.name} · {plan.center?.city}
                </p>
                {plan.age_group ? (
                  <div className="mt-2">
                    <AgeGroupBadge ageGroup={plan.age_group} />
                  </div>
                ) : null}
                <p className="mt-3 text-xl font-bold text-foreground">
                  {formatCurrency(plan.price_cents, plan.currency)}{" "}
                  <span className="text-xs font-normal text-foreground-muted">
                    {BILLING_UNIT_LABELS[plan.billing_unit]}
                  </span>
                </p>
                <p className="mt-1 font-mono text-[10px] text-foreground-muted">
                  Bookings: {plan.booking_ref_count} · Subs: {plan.subscription_ref_count}
                </p>

                <div className="mt-auto pt-4">
                  <div className="flex items-center gap-2 border-t border-foreground/8 pt-3">
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() =>
                        startTransition(async () => {
                          setFeedback(
                            await adminTogglePricingPlanAction(plan.id, !plan.is_active),
                          );
                        })
                      }
                      className="rounded-full border border-foreground/15 px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-surface"
                    >
                      {plan.is_active ? "Deactivate" : "Activate"}
                    </button>
                    {!locked ? (
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => setDeleting(plan)}
                        aria-label={`Delete ${plan.name}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#E8B2A7] text-[#9E3121]"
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
        description="Deletes this unreferenced pricing plan permanently."
        confirmLabel="Delete Plan"
        cancelLabel="Keep"
        pending={isPending}
        onConfirm={() => {
          if (!deleting) return;
          startTransition(async () => {
            const res = await adminDeletePricingPlanAction(deleting.id);
            setFeedback(res);
            if (res.status === "success") setDeleting(null);
          });
        }}
        onCancel={() => {
          if (!isPending) setDeleting(null);
        }}
      />
    </div>
  );
}
