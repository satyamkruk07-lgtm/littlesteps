"use client";

import { useRouter } from "next/navigation";
import {
  useActionState,
  useMemo,
  useState,
  useSyncExternalStore,
  useTransition,
} from "react";
import { ConfirmDialog } from "@/components/parent/ConfirmDialog";
import { EmptyState } from "@/components/parent/EmptyState";
import {
  CalendarIcon,
  ClockIcon,
  PlusIcon,
  TrashIcon,
} from "@/components/parent/ParentIcons";
import { LockIcon } from "@/components/provider/ProviderIcons";
import {
  bulkCreateAvailabilitySlotsAction,
  createAvailabilitySlotAction,
  deleteAvailabilitySlotAction,
  editAvailabilitySlotAction,
  updateAvailabilitySlotAction,
  type ProviderActionState,
} from "@/features/provider/actions";
import { formatShortDate, formatTimeRange } from "@/lib/parent/format";
import type { ProviderAvailabilitySlotRow } from "@/types/provider";

const INITIAL_STATE: ProviderActionState = { status: "idle" };

const WEEKDAYS = [
  { value: 1, label: "Mon" },
  { value: 2, label: "Tue" },
  { value: 3, label: "Wed" },
  { value: 4, label: "Thu" },
  { value: 5, label: "Fri" },
  { value: 6, label: "Sat" },
  { value: 0, label: "Sun" },
];

type CalendarView = "month" | "week" | "day" | "list";

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function toDateKey(dt: Date): string {
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
}

function toLocalDatetimeInput(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "";
  return `${toDateKey(dt)}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

function localDatetimeToIso(localValue: string): string {
  if (!localValue) return "";
  const dt = new Date(localValue);
  return Number.isNaN(dt.getTime()) ? localValue : dt.toISOString();
}

function startOfWeekMonday(dt: Date): Date {
  const copy = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate());
  const diff = (copy.getDay() + 6) % 7;
  copy.setDate(copy.getDate() - diff);
  return copy;
}

function parseDateKey(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  if (!y || !m || !d) return new Date(2026, 0, 1);
  return new Date(y, m - 1, d);
}

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const SHORT_MONTH_NAMES = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];
const LONG_WEEKDAYS = [
  "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday",
];

function noopSubscribe() {
  return () => {};
}

export function AvailabilityCalendarManager({
  slots,
  centers,
  initialTodayKey,
  initialTomorrowKey,
  initialTwoWeeksKey,
}: {
  slots: ProviderAvailabilitySlotRow[];
  centers: Array<{
    id: string;
    name: string;
    city: string;
    total_capacity: number;
    is_published?: boolean;
  }>;
  initialTodayKey: string;
  initialTomorrowKey: string;
  initialTwoWeeksKey: string;
}) {
  const router = useRouter();
  const [builderTab, setBuilderTab] = useState<"single" | "bulk">("single");
  const [viewMode, setViewMode] = useState<CalendarView>("month");
  const [centerFilter, setCenterFilter] = useState("");
  const [anchorDate, setAnchorDate] = useState<Date>(() => parseDateKey(initialTodayKey));
  const [selectedDayKey, setSelectedDayKey] = useState(initialTomorrowKey);

  // Client timezone snapshot (SSR-safe via useSyncExternalStore; zero setState in useEffect).
  const tzOffsetMinutes = useSyncExternalStore(
    noopSubscribe,
    () => new Date().getTimezoneOffset(),
    () => 0,
  );
  const browserTimeZone = useSyncExternalStore(
    noopSubscribe,
    () => {
      try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone || "";
      } catch {
        return "";
      }
    },
    () => "",
  );
  const clientNowMs = useSyncExternalStore(
    noopSubscribe,
    () => Date.now(),
    () => 0,
  );

  // Single slot form state
  const [singleCenterId, setSingleCenterId] = useState(centers[0]?.id ?? "");
  const [singleSlotType, setSingleSlotType] = useState<"hourly" | "daily">("hourly");
  const [singleStartLocal, setSingleStartLocal] = useState(`${initialTomorrowKey}T09:00`);
  const [singleEndLocal, setSingleEndLocal] = useState(`${initialTomorrowKey}T12:00`);
  const [singleCapacity, setSingleCapacity] = useState(
    Math.min(5, centers[0]?.total_capacity ?? 5),
  );

  // Bulk schedule state
  const [bulkCenterId, setBulkCenterId] = useState(centers[0]?.id ?? "");
  const [bulkSlotType, setBulkSlotType] = useState<"hourly" | "daily">("hourly");
  const [bulkStartDate, setBulkStartDate] = useState(initialTomorrowKey);
  const [bulkEndDate, setBulkEndDate] = useState(initialTwoWeeksKey);
  const [bulkStartTime, setBulkStartTime] = useState("09:00");
  const [bulkEndTime, setBulkEndTime] = useState("12:00");
  const [bulkCapacity, setBulkCapacity] = useState(
    Math.min(5, centers[0]?.total_capacity ?? 5),
  );
  const [bulkWeekdays, setBulkWeekdays] = useState<number[]>([1, 2, 3, 4, 5]);

  // Editing & deletion state
  const [editing, setEditing] = useState<ProviderAvailabilitySlotRow | null>(null);
  const [editSlotType, setEditSlotType] = useState<"hourly" | "daily">("hourly");
  const [editStartLocal, setEditStartLocal] = useState("");
  const [editEndLocal, setEditEndLocal] = useState("");
  const [editCapacity, setEditCapacity] = useState(1);
  const [editActive, setEditActive] = useState(true);

  const [deleting, setDeleting] = useState<ProviderAvailabilitySlotRow | null>(null);
  const [feedback, setFeedback] = useState<ProviderActionState>({ status: "idle" });
  const [isPending, startTransition] = useTransition();

  const [createState, createAction, isCreating] = useActionState(
    async (prev: ProviderActionState, formData: FormData) => {
      const result = await createAvailabilitySlotAction(prev, formData);
      if (result.status === "success") router.refresh();
      return result;
    },
    INITIAL_STATE,
  );
  const [bulkState, bulkAction, isBulkCreating] = useActionState(
    async (prev: ProviderActionState, formData: FormData) => {
      const result = await bulkCreateAvailabilitySlotsAction(prev, formData);
      if (result.status === "success") router.refresh();
      return result;
    },
    INITIAL_STATE,
  );

  const visibleSlots = useMemo(
    () => (centerFilter ? slots.filter((s) => s.center_id === centerFilter) : slots),
    [slots, centerFilter],
  );

  const slotsByDay = useMemo(() => {
    const map = new Map<string, ProviderAvailabilitySlotRow[]>();
    for (const s of visibleSlots) {
      const key = toDateKey(new Date(s.starts_at));
      const list = map.get(key) ?? [];
      list.push(s);
      map.set(key, list);
    }
    return map;
  }, [visibleSlots]);

  const bulkPreviewCount = useMemo(() => {
    if (!bulkStartDate || !bulkEndDate || bulkWeekdays.length === 0) return 0;
    const [sy, sm, sd] = bulkStartDate.split("-").map(Number);
    const [ey, em, ed] = bulkEndDate.split("-").map(Number);
    const startUtc = Date.UTC(sy, sm - 1, sd);
    const endUtc = Date.UTC(ey, em - 1, ed);
    if (Number.isNaN(startUtc) || Number.isNaN(endUtc) || endUtc < startUtc) return 0;
    const days = Math.floor((endUtc - startUtc) / (24 * 60 * 60 * 1000)) + 1;
    if (days > 60) return -1;
    const wdSet = new Set(bulkWeekdays);
    let count = 0;
    for (let i = 0; i < days; i += 1) {
      const d = new Date(startUtc + i * 24 * 60 * 60 * 1000);
      if (wdSet.has(d.getUTCDay())) count += 1;
    }
    return count;
  }, [bulkStartDate, bulkEndDate, bulkWeekdays]);

  const monthCells = useMemo(() => {
    if (!anchorDate) return [];
    const first = new Date(anchorDate.getFullYear(), anchorDate.getMonth(), 1);
    const gridStart = startOfWeekMonday(first);
    const cells: Array<{ date: Date; key: string; inMonth: boolean }> = [];
    for (let i = 0; i < 42; i += 1) {
      const d = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
      cells.push({
        date: d,
        key: toDateKey(d),
        inMonth: d.getMonth() === anchorDate.getMonth(),
      });
    }
    return cells;
  }, [anchorDate]);

  const weekDays = useMemo(() => {
    if (!anchorDate) return [];
    const monday = startOfWeekMonday(anchorDate);
    return Array.from({ length: 7 }).map((_, i) => {
      const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
      return { date: d, key: toDateKey(d) };
    });
  }, [anchorDate]);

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

  const singleCenterMax =
    centers.find((c) => c.id === singleCenterId)?.total_capacity ?? 500;
  const bulkCenterMax =
    centers.find((c) => c.id === bulkCenterId)?.total_capacity ?? 500;
  const activeBuilderCenter = centers.find(
    (c) => c.id === (builderTab === "single" ? singleCenterId : bulkCenterId),
  );

  const openEditor = (slot: ProviderAvailabilitySlotRow) => {
    setEditing(slot);
    setEditSlotType(slot.slot_type);
    setEditStartLocal(toLocalDatetimeInput(slot.starts_at));
    setEditEndLocal(toLocalDatetimeInput(slot.ends_at));
    setEditCapacity(slot.capacity);
    setEditActive(slot.is_active);
    setFeedback({ status: "idle" });
  };

  const prefillDate = (dayKey: string) => {
    setSelectedDayKey(dayKey);
    setSingleStartLocal(`${dayKey}T09:00`);
    setSingleEndLocal(`${dayKey}T12:00`);
  };

  const shiftAnchor = (direction: -1 | 1) => {
    if (!anchorDate) return;
    if (viewMode === "month") {
      setAnchorDate(
        new Date(anchorDate.getFullYear(), anchorDate.getMonth() + direction, 1),
      );
    } else if (viewMode === "week") {
      setAnchorDate(
        new Date(
          anchorDate.getFullYear(),
          anchorDate.getMonth(),
          anchorDate.getDate() + direction * 7,
        ),
      );
    } else {
      const next = new Date(
        anchorDate.getFullYear(),
        anchorDate.getMonth(),
        anchorDate.getDate() + direction,
      );
      setAnchorDate(next);
      setSelectedDayKey(toDateKey(next));
    }
  };

  const jumpToday = () => {
    const today = new Date();
    const clean = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    setAnchorDate(clean);
    setSelectedDayKey(toDateKey(clean));
  };

  const toggleActive = (slot: ProviderAvailabilitySlotRow) => {
    startTransition(async () => {
      const res = await updateAvailabilitySlotAction(slot.id, {
        isActive: !slot.is_active,
      });
      setFeedback(res);
      router.refresh();
    });
  };

  const submitEdit = () => {
    if (!editing) return;
    startTransition(async () => {
      const res = await editAvailabilitySlotAction(editing.id, {
        slotType: editing.booked_count === 0 ? editSlotType : undefined,
        startsAt:
          editing.booked_count === 0 ? localDatetimeToIso(editStartLocal) : undefined,
        endsAt:
          editing.booked_count === 0 ? localDatetimeToIso(editEndLocal) : undefined,
        capacity: editCapacity,
        isActive: editActive,
      });
      setFeedback(res);
      if (res.status === "success") {
        setEditing(null);
        router.refresh();
      }
    });
  };

  const confirmDelete = () => {
    if (!deleting) return;
    startTransition(async () => {
      const res = await deleteAvailabilitySlotAction(deleting.id);
      setFeedback(res);
      if (res.status === "success") {
        setDeleting(null);
        router.refresh();
      }
    });
  };

  const toggleWeekday = (wd: number) => {
    setBulkWeekdays((prev) =>
      prev.includes(wd) ? prev.filter((x) => x !== wd) : [...prev, wd],
    );
  };

  const periodLabel =
    viewMode === "month"
      ? `${MONTH_NAMES[anchorDate.getMonth()]} ${anchorDate.getFullYear()}`
      : viewMode === "week"
        ? (() => {
            const mon = startOfWeekMonday(anchorDate);
            return `Week of ${SHORT_MONTH_NAMES[mon.getMonth()]} ${mon.getDate()}`;
          })()
        : `${LONG_WEEKDAYS[anchorDate.getDay()]}, ${SHORT_MONTH_NAMES[anchorDate.getMonth()]} ${anchorDate.getDate()}, ${anchorDate.getFullYear()}`;

  const selectedDaySlots = selectedDayKey ? (slotsByDay.get(selectedDayKey) ?? []) : [];

  const renderSlotCard = (slot: ProviderAvailabilitySlotRow) => {
    const available = Math.max(0, slot.capacity - slot.booked_count);
    const locked = slot.booked_count > 0;
    const isPast = clientNowMs > 0 && new Date(slot.starts_at).getTime() <= clientNowMs;
    return (
      <div
        key={slot.id}
        className={`rounded-xl border border-foreground/8 p-3 space-y-2 ${
          isPast ? "bg-surface/30 opacity-80" : "bg-surface/50"
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-bold text-foreground">
              {formatTimeRange(slot.starts_at, slot.ends_at)}
            </p>
            <p className="truncate text-[11px] text-foreground-muted">
              {slot.center?.name} · <span className="capitalize">{slot.slot_type}</span>
            </p>
          </div>
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
              isPast
                ? "bg-surface-muted text-foreground-muted"
                : !slot.is_active
                  ? "bg-surface-muted text-foreground-muted"
                  : available > 0
                    ? "bg-mint-soft text-[#1E543E]"
                    : "bg-[#FFF1EE] text-[#8A2C1D]"
            }`}
          >
            {isPast
              ? "Past"
              : !slot.is_active
                ? "Paused"
                : available > 0
                  ? `${available} open`
                  : "Full"}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-foreground-muted">
          <span className="font-mono">
            {slot.booked_count}/{slot.capacity} booked
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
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
              onClick={() => openEditor(slot)}
              className="rounded-full border border-foreground/15 bg-background px-2.5 py-0.5 text-[10px] font-semibold text-foreground hover:bg-surface"
            >
              Edit
            </button>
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
  };

  return (
    <div className="space-y-6">
      {/* Add Single Slot / Bulk Weekly Schedule Card */}
      <div className="rounded-[1.75rem] border border-foreground/10 bg-[#FFFDF9] p-6 shadow-[0_14px_34px_-26px_rgba(29,35,50,0.2)] space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-foreground">Schedule Availability</h2>
            <p className="text-xs text-foreground-muted">
              Slot type and time window become locked once{" "}
              <code className="rounded bg-surface px-1 py-0.5 font-mono text-[10px]">
                booked_count &gt; 0
              </code>
              . Capacity changes and pausing remain available safely.
            </p>
          </div>
          <div className="inline-flex rounded-full bg-surface p-1">
            <button
              type="button"
              onClick={() => setBuilderTab("single")}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                builderTab === "single"
                  ? "bg-foreground text-background"
                  : "text-foreground-muted hover:text-foreground"
              }`}
            >
              Single Slot
            </button>
            <button
              type="button"
              onClick={() => setBuilderTab("bulk")}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                builderTab === "bulk"
                  ? "bg-foreground text-background"
                  : "text-foreground-muted hover:text-foreground"
              }`}
            >
              Bulk Weekly Schedule
            </button>
          </div>
        </div>

        {activeBuilderCenter && activeBuilderCenter.is_published === false ? (
          <div className="rounded-2xl border border-[#EAD389] bg-sun-soft/65 px-4 py-2.5 text-xs text-[#6F5512]">
            <strong>{activeBuilderCenter.name}</strong> is currently unpublished (draft). You can
            prepare slots in advance, and they will remain hidden from parents until an
            administrator verifies your organization and the centre is published.
          </div>
        ) : null}

        {builderTab === "single" ? (
          <form action={createAction} className="space-y-4">
            <input
              type="hidden"
              name="startsAt"
              value={localDatetimeToIso(singleStartLocal)}
            />
            <input
              type="hidden"
              name="endsAt"
              value={localDatetimeToIso(singleEndLocal)}
            />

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
                  value={singleCenterId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSingleCenterId(nextId);
                    const nextMax =
                      centers.find((c) => c.id === nextId)?.total_capacity ?? 500;
                    setSingleCapacity((prev) => Math.max(1, Math.min(prev, nextMax)));
                  }}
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
                  value={singleSlotType}
                  onChange={(e) =>
                    setSingleSlotType(e.target.value === "daily" ? "daily" : "hourly")
                  }
                  className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2.5 text-sm"
                >
                  <option value="hourly">Hourly</option>
                  <option value="daily">Daily</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-foreground">Service mode</label>
                <select
                  name="servicePeriod"
                  defaultValue="day"
                  className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2.5 text-sm"
                >
                  <option value="day">Day Care</option>
                  <option value="night">Night Care</option>
                  <option value="emergency">Emergency Care</option>
                  <option value="full_24_7">24×7 Window</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-foreground">Starts at</label>
                <input
                  type="datetime-local"
                  value={singleStartLocal}
                  onChange={(e) => setSingleStartLocal(e.target.value)}
                  required
                  className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-foreground">Ends at</label>
                <input
                  type="datetime-local"
                  value={singleEndLocal}
                  onChange={(e) => setSingleEndLocal(e.target.value)}
                  required
                  className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-foreground">
                  Capacity (max {singleCenterMax})
                </label>
                <input
                  name="capacity"
                  type="number"
                  min={1}
                  max={singleCenterMax}
                  value={singleCapacity}
                  onChange={(e) => setSingleCapacity(Number(e.target.value))}
                  required
                  className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2.5 text-sm"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-foreground">
                <input
                  type="checkbox"
                  name="isActive"
                  defaultChecked
                  className="h-4 w-4 accent-foreground"
                />
                Active for booking requests
              </label>
              <button
                type="submit"
                disabled={isCreating || !singleStartLocal || !singleEndLocal}
                className="inline-flex items-center gap-1.5 rounded-full bg-foreground px-5 py-2.5 text-sm font-semibold text-background hover:bg-foreground/90 disabled:opacity-60"
              >
                <PlusIcon className="h-4 w-4" />
                {isCreating ? "Adding…" : "Add Time Slot"}
              </button>
            </div>
          </form>
        ) : (
          <form action={bulkAction} className="space-y-4">
            <input type="hidden" name="tzOffsetMinutes" value={tzOffsetMinutes} />
            <input type="hidden" name="timeZone" value={browserTimeZone} />

            {bulkState.message ? (
              <div
                role={bulkState.status === "error" ? "alert" : "status"}
                className={`rounded-2xl border px-4 py-3 text-xs font-medium ${
                  bulkState.status === "error"
                    ? "border-[#E3A69A] bg-[#FFF1EE] text-[#8A2C1D]"
                    : "border-[#9CD5BE] bg-mint-soft/75 text-[#1E543E]"
                }`}
              >
                {bulkState.message}
              </div>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="block text-xs font-semibold text-foreground">Centre</label>
                <select
                  name="centerId"
                  value={bulkCenterId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setBulkCenterId(nextId);
                    const nextMax =
                      centers.find((c) => c.id === nextId)?.total_capacity ?? 500;
                    setBulkCapacity((prev) => Math.max(1, Math.min(prev, nextMax)));
                  }}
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
                  value={bulkSlotType}
                  onChange={(e) =>
                    setBulkSlotType(e.target.value === "daily" ? "daily" : "hourly")
                  }
                  className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2.5 text-sm"
                >
                  <option value="hourly">Hourly</option>
                  <option value="daily">Daily</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-foreground">Start date</label>
                <input
                  type="date"
                  name="startDate"
                  value={bulkStartDate}
                  onChange={(e) => setBulkStartDate(e.target.value)}
                  required
                  className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-foreground">End date</label>
                <input
                  type="date"
                  name="endDate"
                  value={bulkEndDate}
                  onChange={(e) => setBulkEndDate(e.target.value)}
                  required
                  className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2.5 text-sm"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-semibold text-foreground">Start time</label>
                <input
                  type="time"
                  name="startTime"
                  value={bulkStartTime}
                  onChange={(e) => setBulkStartTime(e.target.value)}
                  required
                  className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-foreground">End time</label>
                <input
                  type="time"
                  name="endTime"
                  value={bulkEndTime}
                  onChange={(e) => setBulkEndTime(e.target.value)}
                  required
                  className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-foreground">
                  Capacity (max {bulkCenterMax})
                </label>
                <input
                  type="number"
                  name="capacity"
                  min={1}
                  max={bulkCenterMax}
                  value={bulkCapacity}
                  onChange={(e) => setBulkCapacity(Number(e.target.value))}
                  required
                  className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2.5 text-sm"
                />
              </div>
            </div>

            <div>
              <span className="block text-xs font-semibold text-foreground">Repeat on</span>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {WEEKDAYS.map((wd) => {
                  const checked = bulkWeekdays.includes(wd.value);
                  return (
                    <label
                      key={wd.value}
                      className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-semibold transition ${
                        checked
                          ? "border-foreground bg-foreground text-background"
                          : "border-foreground/15 bg-background text-foreground-muted hover:text-foreground"
                      }`}
                    >
                      <input
                        type="checkbox"
                        name="weekdays"
                        value={wd.value}
                        checked={checked}
                        onChange={() => toggleWeekday(wd.value)}
                        className="sr-only"
                      />
                      {wd.label}
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-foreground/8 pt-3">
              <div className="flex flex-wrap items-center gap-4 text-xs text-foreground-muted">
                <label className="inline-flex items-center gap-2 font-medium text-foreground">
                  <input
                    type="checkbox"
                    name="isActive"
                    defaultChecked
                    className="h-4 w-4 accent-foreground"
                  />
                  Publish immediately
                </label>
                <span className="font-mono text-[11px]">
                  {bulkPreviewCount === -1
                    ? "Range exceeds 60 days"
                    : `${bulkPreviewCount} date${bulkPreviewCount === 1 ? "" : "s"} selected (duplicates & past dates auto-skipped)`}
                </span>
              </div>
              <button
                type="submit"
                disabled={isBulkCreating || bulkPreviewCount <= 0 || bulkPreviewCount > 120}
                className="inline-flex items-center gap-1.5 rounded-full bg-foreground px-5 py-2.5 text-sm font-semibold text-background hover:bg-foreground/90 disabled:opacity-60"
              >
                <PlusIcon className="h-4 w-4" />
                {isBulkCreating ? "Generating…" : "Generate Slots"}
              </button>
            </div>
          </form>
        )}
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

      {/* Edit Slot Panel */}
      {editing ? (
        <div className="rounded-[1.5rem] border border-foreground/15 bg-[#FFFDF9] p-5 shadow-[0_14px_34px_-22px_rgba(29,35,50,0.28)] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-foreground">
                Edit Slot · {editing.center?.name}
              </h3>
              <p className="text-[11px] text-foreground-muted">
                {editing.booked_count > 0
                  ? `${editing.booked_count} booking(s) exist — time window & slot type are locked by database trigger.`
                  : "Unbooked slot — all fields may be updated."}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="rounded-full border border-foreground/15 px-3 py-1 text-xs font-semibold text-foreground-muted hover:text-foreground"
            >
              Close
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label className="block text-[11px] font-semibold text-foreground">Type</label>
              <select
                value={editSlotType}
                disabled={editing.booked_count > 0}
                onChange={(e) =>
                  setEditSlotType(e.target.value === "daily" ? "daily" : "hourly")
                }
                className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2 text-xs disabled:opacity-60"
              >
                <option value="hourly">Hourly</option>
                <option value="daily">Daily</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-foreground">Starts at</label>
              <input
                type="datetime-local"
                value={editStartLocal}
                disabled={editing.booked_count > 0}
                onChange={(e) => setEditStartLocal(e.target.value)}
                className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2 text-xs disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-foreground">Ends at</label>
              <input
                type="datetime-local"
                value={editEndLocal}
                disabled={editing.booked_count > 0}
                onChange={(e) => setEditEndLocal(e.target.value)}
                className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2 text-xs disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-foreground">
                Capacity (min {Math.max(1, editing.booked_count)})
              </label>
              <input
                type="number"
                min={Math.max(1, editing.booked_count)}
                max={editing.center?.total_capacity ?? 500}
                value={editCapacity}
                onChange={(e) => setEditCapacity(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2 text-xs"
              />
            </div>
            <div className="flex items-end">
              <label className="inline-flex items-center gap-2 pb-2 text-xs font-medium text-foreground">
                <input
                  type="checkbox"
                  checked={editActive}
                  onChange={(e) => setEditActive(e.target.checked)}
                  className="h-4 w-4 accent-foreground"
                />
                Active
              </label>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={isPending}
              onClick={() => setEditing(null)}
              className="rounded-full border border-foreground/15 px-4 py-1.5 text-xs font-semibold text-foreground"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={submitEdit}
              className="rounded-full bg-foreground px-5 py-1.5 text-xs font-semibold text-background disabled:opacity-60"
            >
              {isPending ? "Saving…" : "Save Changes"}
            </button>
          </div>
        </div>
      ) : null}

      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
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

          {viewMode !== "list" ? (
            <div className="inline-flex items-center gap-1 rounded-full border border-foreground/12 bg-[#FFFDF9] p-1 text-xs">
              <button
                type="button"
                onClick={() => shiftAnchor(-1)}
                className="rounded-full px-2.5 py-1 font-semibold text-foreground-muted hover:bg-surface hover:text-foreground"
              >
                Prev
              </button>
              <button
                type="button"
                onClick={jumpToday}
                className="rounded-full px-2.5 py-1 font-semibold text-foreground hover:bg-surface"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => shiftAnchor(1)}
                className="rounded-full px-2.5 py-1 font-semibold text-foreground-muted hover:bg-surface hover:text-foreground"
              >
                Next
              </button>
              <span className="px-2 font-bold text-foreground">{periodLabel}</span>
            </div>
          ) : null}
        </div>

        <div className="inline-flex rounded-full bg-surface p-1">
          {(
            [
              { key: "month", label: "Month" },
              { key: "week", label: "Week" },
              { key: "day", label: "Day" },
              { key: "list", label: "Table" },
            ] as const
          ).map((mode) => (
            <button
              key={mode.key}
              type="button"
              onClick={() => setViewMode(mode.key)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                viewMode === mode.key
                  ? "bg-foreground text-background"
                  : "text-foreground-muted hover:text-foreground"
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>
      </div>

      {/* Calendar / List Content */}
      {viewMode === "month" && anchorDate ? (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-4 lg:col-span-8">
            <div className="grid grid-cols-7 gap-1 pb-2 text-center font-mono text-[10px] font-semibold tracking-wider text-foreground-muted uppercase">
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
                <div key={d}>{d}</div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {monthCells.map((cell) => {
                const daySlots = slotsByDay.get(cell.key) ?? [];
                const openCount = daySlots.filter(
                  (s) => s.is_active && s.booked_count < s.capacity,
                ).length;
                const isSelected = cell.key === selectedDayKey;
                return (
                  <button
                    key={cell.key}
                    type="button"
                    onClick={() => {
                      setSelectedDayKey(cell.key);
                      setAnchorDate(cell.date);
                    }}
                    className={`flex min-h-[4.4rem] flex-col items-start justify-between rounded-xl border p-1.5 text-left transition sm:min-h-[5.25rem] sm:p-2 ${
                      isSelected
                        ? "border-foreground bg-foreground text-background"
                        : cell.inMonth
                          ? "border-foreground/8 bg-background text-foreground hover:border-foreground/25"
                          : "border-transparent bg-surface/40 text-foreground-muted/60"
                    }`}
                  >
                    <span className="font-mono text-[11px] font-bold">
                      {cell.date.getDate()}
                    </span>
                    {daySlots.length > 0 ? (
                      <div className="w-full space-y-0.5">
                        <span
                          className={`inline-block rounded-full px-1.5 py-0.5 font-mono text-[9px] font-semibold ${
                            isSelected
                              ? "bg-background/20 text-background"
                              : openCount > 0
                                ? "bg-mint-soft text-[#1E543E]"
                                : "bg-surface-muted text-foreground-muted"
                          }`}
                        >
                          {daySlots.length} slot{daySlots.length === 1 ? "" : "s"}
                        </span>
                      </div>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>

          <aside className="rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-5 space-y-3 lg:col-span-4">
            <div className="flex items-center justify-between gap-2 border-b border-foreground/8 pb-3">
              <div>
                <p className="font-mono text-[10px] font-semibold tracking-wider text-foreground-muted uppercase">
                  Selected Day
                </p>
                <h3 className="text-sm font-bold text-foreground">
                  {selectedDayKey || "Pick a date"}
                </h3>
              </div>
              {selectedDayKey ? (
                <button
                  type="button"
                  onClick={() => {
                    prefillDate(selectedDayKey);
                    setBuilderTab("single");
                  }}
                  className="rounded-full border border-foreground/15 bg-background px-3 py-1 text-[11px] font-semibold text-foreground hover:bg-surface"
                >
                  + Prefill
                </button>
              ) : null}
            </div>
            {selectedDaySlots.length === 0 ? (
              <p className="text-xs leading-relaxed text-foreground-muted">
                No availability slots scheduled for this date. Click <strong>+ Prefill</strong> to add one.
              </p>
            ) : (
              <div className="space-y-2.5">{selectedDaySlots.map(renderSlotCard)}</div>
            )}
          </aside>
        </div>
      ) : viewMode === "week" && anchorDate ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-7">
          {weekDays.map(({ date, key }) => {
            const daySlots = slotsByDay.get(key) ?? [];
            return (
              <section
                key={key}
                className="flex flex-col rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-3.5 space-y-2.5"
              >
                <div className="flex items-center justify-between border-b border-foreground/8 pb-2">
                  <p className="text-xs font-bold text-foreground">
                    {new Intl.DateTimeFormat("en-US", {
                      weekday: "short",
                      month: "short",
                      day: "numeric",
                    }).format(date)}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      prefillDate(key);
                      setBuilderTab("single");
                    }}
                    className="font-mono text-[10px] font-semibold text-foreground-muted hover:text-foreground"
                  >
                    + Add
                  </button>
                </div>
                {daySlots.length === 0 ? (
                  <p className="py-4 text-center text-[11px] text-foreground-muted">
                    No slots
                  </p>
                ) : (
                  <div className="space-y-2">{daySlots.map(renderSlotCard)}</div>
                )}
              </section>
            );
          })}
        </div>
      ) : viewMode === "day" && anchorDate ? (
        <section className="rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-foreground/8 pb-3">
            <h3 className="text-base font-bold text-foreground">{periodLabel}</h3>
            <button
              type="button"
              onClick={() => {
                prefillDate(toDateKey(anchorDate));
                setBuilderTab("single");
              }}
              className="rounded-full border border-foreground/15 bg-background px-3.5 py-1.5 text-xs font-semibold text-foreground hover:bg-surface"
            >
              + Add slot on this day
            </button>
          </div>
          {(slotsByDay.get(toDateKey(anchorDate)) ?? []).length === 0 ? (
            <EmptyState
              icon={<CalendarIcon className="h-6 w-6" />}
              title="No slots on this day"
              description="Use the form above or click '+ Add slot on this day' to schedule care."
            />
          ) : (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {(slotsByDay.get(toDateKey(anchorDate)) ?? []).map(renderSlotCard)}
            </div>
          )}
        </section>
      ) : visibleSlots.length === 0 ? (
        <EmptyState
          icon={<CalendarIcon className="h-6 w-6" />}
          title="No availability slots published"
          description="Use the Single Slot or Bulk Weekly Schedule builder above to open care windows."
        />
      ) : (
        <div className="overflow-x-auto rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9]">
          <table className="w-full min-w-[740px] text-left text-xs">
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
                          clientNowMs > 0 && new Date(slot.starts_at).getTime() <= clientNowMs
                            ? "bg-surface-muted text-foreground-muted"
                            : slot.is_active
                              ? "bg-mint-soft text-[#1E543E]"
                              : "bg-surface-muted text-foreground-muted"
                        }`}
                      >
                        {clientNowMs > 0 && new Date(slot.starts_at).getTime() <= clientNowMs
                          ? "Past"
                          : slot.is_active
                            ? "Active"
                            : "Paused"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => openEditor(slot)}
                        className="rounded-full border border-foreground/15 px-3 py-1 font-semibold text-foreground hover:bg-surface"
                      >
                        Edit
                      </button>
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
