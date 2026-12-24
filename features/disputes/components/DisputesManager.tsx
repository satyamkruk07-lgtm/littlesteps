"use client";

import Link from "next/link";
import { useActionState, useId, useState } from "react";
import {
  createBookingDisputeAction,
  type DisputeActionState,
} from "@/features/disputes/actions";
import {
  DISPUTE_CATEGORY_LABELS,
  DISPUTE_SAFETY_EMERGENCY_GUIDANCE,
  DISPUTE_STATUS_LABELS,
  VALID_DISPUTE_CATEGORIES,
  type DisputeCategory,
  type DisputeRecord,
} from "@/lib/disputes/validation";
import { formatDate, formatShortDate } from "@/lib/parent/format";

export interface DisputesManagerProps {
  role: "parent" | "provider" | "admin";
  schemaReady: boolean;
  disputes: DisputeRecord[];
  eligibleBookings?: Array<{
    id: string;
    centerName: string;
    startsAt: string;
    status: string;
  }>;
  basePath: string;
}

const INITIAL_STATE: DisputeActionState = { status: "idle" };

const PRIORITY_STYLE: Record<DisputeRecord["priority"], string> = {
  normal: "border-foreground/15 bg-surface text-foreground-muted",
  high: "border-[#E9C98E] bg-sun-soft text-[#6D4E10]",
  urgent: "border-[#E3A69A] bg-[#FFF1EE] text-[#8A2C1D]",
};

const STATUS_STYLE: Record<DisputeRecord["status"], string> = {
  opened: "border-[#E9C98E] bg-sun-soft text-[#6D4E10]",
  under_review: "border-[#AFCDE9] bg-sky-soft text-[#224A70]",
  waiting_for_response: "border-[#C6BBE8] bg-lavender-soft text-[#463675]",
  resolved: "border-[#9CD5BE] bg-mint-soft text-[#1E543E]",
  rejected: "border-[#E3A69A] bg-[#FFF1EE] text-[#8A2C1D]",
  closed: "border-foreground/15 bg-surface-muted text-foreground-muted",
};

export function DisputesManager({
  role,
  schemaReady,
  disputes,
  eligibleBookings = [],
  basePath,
}: DisputesManagerProps) {
  const [selectedCategory, setSelectedCategory] =
    useState<DisputeCategory>("booking_issue");
  const bookingFieldId = useId();
  const categoryFieldId = useId();
  const subjectFieldId = useId();
  const descFieldId = useId();
  const [state, formAction, isPending] = useActionState(
    createBookingDisputeAction,
    INITIAL_STATE,
  );

  return (
    <div className="space-y-6">
      {!schemaReady ? (
        <div
          role="note"
          className="rounded-2xl border border-[#E9C98E] bg-sun-soft/75 px-4 py-3 text-xs text-[#6D4E10]"
        >
          Booking dispute tables require pending SQL migration{" "}
          <code>20261224040000_step2_marketplace_modules.sql</code> to be applied.
        </div>
      ) : null}

      {role === "parent" ? (
        <section className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6 space-y-4">
          <div>
            <h2 className="text-base font-bold text-foreground">
              Open a Booking Dispute
            </h2>
            <p className="mt-1 text-xs text-foreground-muted">
              Raise an issue strictly against one of your own bookings. Safety complaints
              are automatically elevated to urgent administrator review.
            </p>
          </div>

          {selectedCategory === "safety_concern" ? (
            <div
              role="alert"
              className="rounded-2xl border border-[#E3A69A] bg-[#FFF1EE] px-4 py-3 text-xs leading-relaxed text-[#8A2C1D]"
            >
              {DISPUTE_SAFETY_EMERGENCY_GUIDANCE}
            </div>
          ) : null}

          {state.message ? (
            <div
              role={state.status === "error" ? "alert" : "status"}
              className={`rounded-2xl border px-4 py-3 text-xs font-medium ${
                state.status === "error"
                  ? "border-[#E3A69A] bg-[#FFF1EE] text-[#8A2C1D]"
                  : "border-[#9CD5BE] bg-mint-soft/75 text-[#1E543E]"
              }`}
            >
              {state.message}
            </div>
          ) : null}

          {eligibleBookings.length === 0 ? (
            <p className="rounded-2xl bg-surface/65 px-4 py-4 text-xs text-foreground-muted">
              You have no bookings available to dispute yet.
            </p>
          ) : (
            <form action={formAction} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor={bookingFieldId} className="block text-xs font-semibold text-foreground">
                    Booking <span className="text-[#B83B28]">*</span>
                  </label>
                  <select
                    id={bookingFieldId}
                    name="bookingId"
                    required
                    className="mt-1.5 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2 text-xs text-foreground"
                  >
                    {eligibleBookings.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.centerName} · {formatShortDate(b.startsAt)} ({b.status})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor={categoryFieldId} className="block text-xs font-semibold text-foreground">
                    Dispute category <span className="text-[#B83B28]">*</span>
                  </label>
                  <select
                    id={categoryFieldId}
                    name="category"
                    value={selectedCategory}
                    onChange={(e) =>
                      setSelectedCategory(e.target.value as DisputeCategory)
                    }
                    required
                    className="mt-1.5 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2 text-xs text-foreground"
                  >
                    {VALID_DISPUTE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {DISPUTE_CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor={subjectFieldId} className="block text-xs font-semibold text-foreground">
                  Subject <span className="text-[#B83B28]">*</span>
                </label>
                <input
                  id={subjectFieldId}
                  type="text"
                  name="subject"
                  required
                  minLength={3}
                  maxLength={140}
                  placeholder="Brief summary of the concern"
                  className="mt-1.5 w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2 text-sm text-foreground"
                />
              </div>

              <div>
                <label htmlFor={descFieldId} className="block text-xs font-semibold text-foreground">
                  Detailed description <span className="text-[#B83B28]">*</span>
                </label>
                <textarea
                  id={descFieldId}
                  name="description"
                  rows={3}
                  required
                  minLength={10}
                  maxLength={2000}
                  placeholder="Describe dates, communication, and desired resolution without exposing sensitive unrelated details…"
                  className="mt-1.5 w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2 text-sm text-foreground"
                />
              </div>

              <button
                type="submit"
                disabled={isPending || !schemaReady}
                className="rounded-full bg-foreground px-5 py-2.5 text-xs font-semibold text-background hover:bg-foreground/90 disabled:opacity-60"
              >
                {isPending ? "Submitting Dispute…" : "Submit Dispute"}
              </button>
            </form>
          )}
        </section>
      ) : null}

      <section className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6">
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-foreground">
            Disputes ({disputes.length})
          </h2>
        </div>

        {disputes.length === 0 ? (
          <p className="rounded-2xl bg-surface/60 px-4 py-8 text-center text-xs text-foreground-muted">
            No disputes found in this queue.
          </p>
        ) : (
          <ul className="divide-y divide-foreground/8">
            {disputes.map((d) => (
              <li
                key={d.id}
                className="flex flex-wrap items-center justify-between gap-3 py-4"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${STATUS_STYLE[d.status]}`}
                    >
                      {DISPUTE_STATUS_LABELS[d.status]}
                    </span>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${PRIORITY_STYLE[d.priority]}`}
                    >
                      {d.priority}
                    </span>
                    <span className="font-mono text-[11px] text-foreground-muted">
                      {DISPUTE_CATEGORY_LABELS[d.category]}
                    </span>
                  </div>
                  <p className="text-sm font-bold text-foreground">{d.subject}</p>
                  <p className="text-xs text-foreground-muted">
                    {d.center_name ?? "Centre"} · Booking{" "}
                    <span className="font-mono">{d.booking_id.slice(0, 8)}…</span> · Opened{" "}
                    {formatDate(d.created_at)}
                  </p>
                </div>

                <Link
                  href={`${basePath}/${d.id}`}
                  className="rounded-full border border-foreground/15 bg-background px-4 py-1.5 text-xs font-semibold text-foreground hover:bg-surface"
                >
                  Open Case
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
