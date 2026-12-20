"use client";

import { useActionState, useMemo, useState, useTransition } from "react";
import { ConfirmDialog } from "@/components/parent/ConfirmDialog";
import { EmptyState } from "@/components/parent/EmptyState";
import { CalendarIcon, ClockIcon, PlusIcon, TrashIcon } from "@/components/parent/ParentIcons";
import { LockIcon } from "@/components/provider/ProviderIcons";
import {
  createAvailabilitySlotAction,
  deleteAvailabilitySlotAction,
  updateAvailabilitySlotAction,
  type ProviderActionState,
} from "@/features/provider/actions";
import { formatShortDate, formatTimeRange } from "@/lib/parent/format";
import type { ProviderAvailabilitySlotRow } from "@/types/provider";

const INITIAL_STATE: ProviderActionState = { status: "idle" };

function defaultInputRange(): { start: string; end: string } {
  const dt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  const datePart = `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
  return { start: `${datePart}T09:00`, end: `${datePart}T12:00` };
}

export function AvailabilityCalendarManager({
  slots,
  centers,
}: {
  slots: ProviderAvailabilitySlotRow[];
  centers: Array<{ id: string; name: string; city: string; total_capacity: number }>;
}) {
  const defaults = useMemo(() => defaultInputRange(), []);
  const [viewMode, setViewMode] = useState<"calendar" | "list">("calendar");
  const [centerFilter, setCenterFilter] = useState("");
  const [deleting, setDeleting] = useState<ProviderAvailabilitySlotRow | null>(null);
  const [feedback, setFeedback] = useState<ProviderActionState>({ status: "idle" });
  const [isPending, startTransition] = useTransition();

  const [createState, createAction, isCreating] = useActionState(
    createAvailabilitySlotAction,
    INITIAL_STATE,
  );

  const visibleSlots = useMemo(
    () => (centerFilter ? slots.filter((s) => s.center_id === centerFilter) : slots),
    [slots, centerFilter],
  );

  const groupedByDay = useMemo(() => {
    const map = new Map<string, ProviderAvailabilitySlotRow[]>();
    for (const s of visibleSlots) {
      const key = formatShortDate(s.starts_at);
      const list = map.get(key) ?? [];
      list.push(s);
      map.set(key, list);
    }
    return Array.from(map.entries());
  }, [visibleSlots]);

  if (centers.length === 0) {
    return (
      <EmptyState
        icon={<ClockIcon className="h-6 w-6" />}
        title="Add a daycare centre first"
        description="Availability slots are tied to your daycare centres."
        actionLabel="Create Daycare Centre"
        actionHref="/provider/daycare-centres/new"
      />
    );
  }

  const toggleActive = (slot: ProviderAvailabilitySlotRow) => {
    startTransition(async () => {
      const res = await updateAvailabilitySlotAction(slot.id, {
        isActive: !slot.is_active,
      });
      setFeedback(res);
    });
  };

  const confirmDelete = () => {
    if (!deleting) return;
    startTransition(async () => {
      const res = await deleteAvailabilitySlotAction(deleting.id);
      setFeedback(res);
      if (res.status === "success") setDeleting(null);
    });
  };

  return (
    <div className="space-y-6">
      {/* Create Slot Form */}
      <form
        action={createAction}
        className="rounded-[1.75rem] border border-foreground/10 bg-[#FFFDF9] p-6 shadow-[0_14px_34px_-26px_rgba(29,35,50,0.2)] space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-foreground">Add Availability Slot</h2>
            <p className="text-xs text-foreground-muted">
              Slot type and time window become locked once <code className="rounded bg-surface px-1 py-0.5 font-mono text-[10px]">booked_count &gt; 0</code>.
              You can still deactivate a slot safely to pause new requests.
            </p>
          </div>
        </div>

        {createState.message ? (
          <div
            role={createState.status === "error" ? "alert" : "status"}
            className={`rounded-2xl border px-4 py-3 text-xs font-medium ${
              createState.status === "error"
                ? "border-[#E3A69A] bg-[#FFF1EE] text-[#8A2C1D]"
                : "border-[#9CD5BE] bg-mint-soft/75 text-[#1E543E]"
            }`}
          >
            {createState.message}
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label className="block text-xs font-semibold text-foreground">Centre</label>
            <select
              name="centerId"
              required
              className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2.5 text-sm"
            >
              {centers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} (max {c.total_capacity})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-foreground">Slot type</label>
            <select
              name="slotType"
              defaultValue="hourly"
              className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2.5 text-sm"
            >
              <option value="hourly">Hourly</option>
              <option value="daily">Daily</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-foreground">Starts at</label>
            <input
              name="startsAt"
              type="datetime-local"
              defaultValue={defaults.start}
              required
              className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2.5 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-foreground">Ends at</label>
            <input
              name="endsAt"
              type="datetime-local"
              defaultValue={defaults.end}
              required
              className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2.5 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-foreground">Capacity</label>
            <input
              name="capacity"
              type="number"
              min={1}
              max={500}
              defaultValue={5}
              required
              className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2.5 text-sm"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-foreground">
            <input type="checkbox" name="isActive" defaultChecked className="h-4 w-4 accent-foreground" />
            Active for booking requests
          </label>
          <button
            type="submit"
            disabled={isCreating}
            className="inline-flex items-center gap-1.5 rounded-full bg-foreground px-5 py-2.5 text-sm font-semibold text-background hover:bg-foreground/90 disabled:opacity-60"
          >
            <PlusIcon className="h-4 w-4" />
            {isCreating ? "Adding…" : "Add Time Slot"}
          </button>
        </div>
      </form>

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

      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <select
            value={centerFilter}
            onChange={(e) => setCenterFilter(e.target.value)}
            aria-label="Filter slots by centre"
            className="rounded-xl border border-foreground/15 bg-[#FFFDF9] px-3 py-2 text-xs font-medium text-foreground"
          >
            <option value="">All centres</option>
            {centers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="inline-flex rounded-full bg-surface p-1">
          <button
            type="button"
            onClick={() => setViewMode("calendar")}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              viewMode === "calendar"
                ? "bg-foreground text-background"
                : "text-foreground-muted hover:text-foreground"
            }`}
          >
            Grouped Day View
          </button>
          <button
            type="button"
            onClick={() => setViewMode("list")}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              viewMode === "list"
                ? "bg-foreground text-background"
                : "text-foreground-muted hover:text-foreground"
            }`}
          >
            Table List
          </button>
        </div>
      </div>

      {visibleSlots.length === 0 ? (
        <EmptyState
          icon={<CalendarIcon className="h-6 w-6" />}
          title="No availability slots published"
          description="Use the form above to open hourly or daily care windows for parents to book."
        />
      ) : viewMode === "calendar" ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {groupedByDay.map(([dayLabel, daySlots]) => (
            <section
              key={dayLabel}
              className="rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-5 space-y-3"
            >
              <div className="flex items-center justify-between border-b border-foreground/8 pb-2.5">
                <h3 className="text-sm font-bold text-foreground">{dayLabel}</h3>
                <span className="font-mono text-[10px] text-foreground-muted">
                  {daySlots.length} slot{daySlots.length === 1 ? "" : "s"}
                </span>
              </div>
              <div className="space-y-2.5">
                {daySlots.map((slot) => {
                  const available = Math.max(0, slot.capacity - slot.booked_count);
                  const locked = slot.booked_count > 0;
                  return (
                    <div
                      key={slot.id}
                      className="rounded-xl border border-foreground/8 bg-surface/50 p-3 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-foreground">
                            {formatTimeRange(slot.starts_at, slot.ends_at)}
                          </p>
                          <p className="truncate text-[11px] text-foreground-muted">
                            {slot.center?.name} · {slot.slot_type}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                            !slot.is_active
                              ? "bg-surface-muted text-foreground-muted"
                              : available > 0
                                ? "bg-mint-soft text-[#1E543E]"
                                : "bg-[#FFF1EE] text-[#8A2C1D]"
                          }`}
                        >
                          {!slot.is_active ? "Paused" : `${available} open`}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-foreground-muted">
                        <span className="font-mono">
                          {slot.booked_count}/{slot.capacity} booked
                        </span>
                        <div className="flex items-center gap-1.5">
                          {locked ? (
                            <span
                              title="Time & type locked because bookings exist"
                              className="inline-flex items-center gap-0.5 rounded-full bg-surface-muted px-2 py-0.5 text-[10px]"
                            >
                              <LockIcon className="h-2.5 w-2.5" />
                              Locked
                            </span>
                          ) : null}
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => toggleActive(slot)}
                            className="rounded-full border border-foreground/15 bg-background px-2.5 py-0.5 text-[10px] font-semibold text-foreground hover:bg-surface"
                          >
                            {slot.is_active ? "Pause" : "Resume"}
                          </button>
                          {!locked ? (
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => setDeleting(slot)}
                              aria-label="Delete unbooked slot"
                              className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-[#E8B2A7] text-[#9E3121] hover:bg-[#FFF0EC]"
                            >
                              <TrashIcon className="h-3 w-3" />
                            </button>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9]">
          <table className="w-full min-w-[680px] text-left text-xs">
            <thead className="border-b border-foreground/8 bg-surface/65 font-mono text-[10px] tracking-wider text-foreground-muted uppercase">
              <tr>
                <th className="px-4 py-3">Date &amp; Time</th>
                <th className="px-4 py-3">Centre</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Booked / Cap</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-foreground/6">
              {visibleSlots.map((slot) => {
                const available = Math.max(0, slot.capacity - slot.booked_count);
                const locked = slot.booked_count > 0;
                return (
                  <tr key={slot.id}>
                    <td className="px-4 py-3 font-medium text-foreground">
                      {formatShortDate(slot.starts_at)} ·{" "}
                      {formatTimeRange(slot.starts_at, slot.ends_at)}
                    </td>
                    <td className="px-4 py-3 text-foreground-muted">{slot.center?.name}</td>
                    <td className="px-4 py-3 capitalize text-foreground-muted">
                      {slot.slot_type}
                    </td>
                    <td className="px-4 py-3 font-mono text-foreground">
                      {slot.booked_count} / {slot.capacity} ({available} left)
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold ${
                          slot.is_active
                            ? "bg-mint-soft text-[#1E543E]"
                            : "bg-surface-muted text-foreground-muted"
                        }`}
                      >
                        {slot.is_active ? "Active" : "Paused"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right space-x-1.5">
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => toggleActive(slot)}
                        className="rounded-full border border-foreground/15 px-3 py-1 font-semibold text-foreground hover:bg-surface"
                      >
                        {slot.is_active ? "Pause" : "Resume"}
                      </button>
                      {!locked ? (
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => setDeleting(slot)}
                          className="rounded-full border border-[#E8B2A7] px-3 py-1 font-semibold text-[#9E3121] hover:bg-[#FFF0EC]"
                        >
                          Delete
                        </button>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete unbooked slot?"
        description="This permanently removes the availability slot from your schedule."
        confirmLabel="Delete Slot"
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
