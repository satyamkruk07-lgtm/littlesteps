"use client";

import Link from "next/link";
import { useActionState, useId } from "react";
import {
  adminTransitionDisputeAction,
  postDisputeReplyAction,
  type DisputeActionState,
} from "@/features/disputes/actions";
import {
  DISPUTE_CATEGORY_LABELS,
  DISPUTE_SAFETY_EMERGENCY_GUIDANCE,
  DISPUTE_STATUS_LABELS,
  VALID_DISPUTE_STATUSES,
  type DisputeAuditLogRecord,
  type DisputeMessageRecord,
  type DisputeRecord,
} from "@/lib/disputes/validation";
import { formatDate } from "@/lib/parent/format";

export interface DisputeDetailPanelProps {
  role: "parent" | "provider" | "admin";
  backHref: string;
  dispute: DisputeRecord;
  messages: DisputeMessageRecord[];
  auditLogs?: DisputeAuditLogRecord[];
}

const INITIAL_STATE: DisputeActionState = { status: "idle" };

export function DisputeDetailPanel({
  role,
  backHref,
  dispute,
  messages,
  auditLogs = [],
}: DisputeDetailPanelProps) {
  const replyFieldId = useId();
  const statusFieldId = useId();
  const priorityFieldId = useId();
  const summaryFieldId = useId();
  const [replyState, replyAction, isReplying] = useActionState(
    postDisputeReplyAction,
    INITIAL_STATE,
  );
  const [adminState, adminAction, isTransitioning] = useActionState(
    adminTransitionDisputeAction,
    INITIAL_STATE,
  );

  const isClosedForNonAdmin =
    role !== "admin" &&
    (dispute.status === "resolved" ||
      dispute.status === "rejected" ||
      dispute.status === "closed");

  return (
    <div className="space-y-6">
      <div>
        <Link
          href={backHref}
          className="text-xs font-semibold text-foreground-muted hover:text-foreground"
        >
          ← Back to Disputes
        </Link>
      </div>

      {dispute.category === "safety_concern" ? (
        <div
          role="alert"
          className="rounded-2xl border border-[#E3A69A] bg-[#FFF1EE] px-4 py-3 text-xs leading-relaxed text-[#8A2C1D]"
        >
          {DISPUTE_SAFETY_EMERGENCY_GUIDANCE}
        </div>
      ) : null}

      <section className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-foreground/15 bg-surface px-3 py-0.5 font-mono text-[11px] font-semibold uppercase text-foreground">
            {DISPUTE_STATUS_LABELS[dispute.status]}
          </span>
          <span className="rounded-full border border-[#E9C98E] bg-sun-soft px-3 py-0.5 font-mono text-[11px] font-semibold uppercase text-[#6D4E10]">
            Priority: {dispute.priority}
          </span>
          <span className="font-mono text-xs text-foreground-muted">
            {DISPUTE_CATEGORY_LABELS[dispute.category]}
          </span>
        </div>

        <h1 className="text-xl font-bold text-foreground">{dispute.subject}</h1>
        <p className="text-sm leading-relaxed text-foreground-muted">
          {dispute.description}
        </p>
        <p className="font-mono text-[11px] text-foreground-muted">
          Booking {dispute.booking_id} · Opened {formatDate(dispute.created_at)}
        </p>

        {dispute.resolution_summary ? (
          <div className="rounded-2xl border border-[#9CD5BE] bg-mint-soft/55 px-4 py-3 text-xs text-[#1E543E]">
            <strong>Resolution Summary:</strong> {dispute.resolution_summary}
          </div>
        ) : null}
      </section>

      <section className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6 space-y-4">
        <h2 className="text-base font-bold text-foreground">
          Case Communication ({messages.length})
        </h2>

        <div className="space-y-3">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`rounded-2xl border px-4 py-3 text-xs ${
                m.is_internal_admin_note
                  ? "border-[#E9C98E] bg-sun-soft/65 text-[#6D4E10]"
                  : "border-foreground/10 bg-surface/55 text-foreground"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] uppercase">
                <span className="font-bold">
                  {m.sender_role}
                  {m.is_internal_admin_note ? " · INTERNAL ADMIN NOTE" : ""}
                </span>
                <span className="text-foreground-muted">{formatDate(m.created_at)}</span>
              </div>
              <p className="mt-1.5 whitespace-pre-wrap leading-relaxed text-sm">
                {m.message}
              </p>
            </div>
          ))}
        </div>

        {replyState.message ? (
          <div
            role={replyState.status === "error" ? "alert" : "status"}
            className={`rounded-2xl border px-4 py-2.5 text-xs font-medium ${
              replyState.status === "error"
                ? "border-[#E3A69A] bg-[#FFF1EE] text-[#8A2C1D]"
                : "border-[#9CD5BE] bg-mint-soft/75 text-[#1E543E]"
            }`}
          >
            {replyState.message}
          </div>
        ) : null}

        {isClosedForNonAdmin ? (
          <p className="rounded-xl bg-surface/65 px-4 py-3 text-xs text-foreground-muted">
            This dispute has been finalized ({DISPUTE_STATUS_LABELS[dispute.status]}).
            Further messages are closed.
          </p>
        ) : (
          <form action={replyAction} className="space-y-3 pt-2">
            <input type="hidden" name="disputeId" value={dispute.id} />
            <label htmlFor={replyFieldId} className="sr-only">
              Reply message
            </label>
            <textarea
              id={replyFieldId}
              name="message"
              rows={3}
              required
              maxLength={1500}
              placeholder={
                role === "admin"
                  ? "Write an update visible to participants, or check internal note below…"
                  : "Write a response on this case…"
              }
              className="w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2 text-sm text-foreground"
            />
            {role === "admin" ? (
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[#6D4E10]">
                <input
                  type="checkbox"
                  name="isInternalAdminNote"
                  className="h-4 w-4 accent-foreground"
                />
                Save as private internal Admin note (hidden from Parent &amp; Provider)
              </label>
            ) : null}
            <div>
              <button
                type="submit"
                disabled={isReplying}
                className="rounded-full bg-foreground px-5 py-2 text-xs font-semibold text-background hover:bg-foreground/90 disabled:opacity-60"
              >
                {isReplying ? "Sending…" : "Post Message"}
              </button>
            </div>
          </form>
        )}
      </section>

      {role === "admin" ? (
        <section className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6 space-y-4">
          <h2 className="text-base font-bold text-foreground">
            Administrator Dispute Decision
          </h2>

          {adminState.message ? (
            <div
              role={adminState.status === "error" ? "alert" : "status"}
              className={`rounded-2xl border px-4 py-2.5 text-xs font-medium ${
                adminState.status === "error"
                  ? "border-[#E3A69A] bg-[#FFF1EE] text-[#8A2C1D]"
                  : "border-[#9CD5BE] bg-mint-soft/75 text-[#1E543E]"
              }`}
            >
              {adminState.message}
            </div>
          ) : null}

          <form action={adminAction} className="space-y-4">
            <input type="hidden" name="disputeId" value={dispute.id} />
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor={statusFieldId} className="block text-xs font-semibold text-foreground">
                  New Status
                </label>
                <select
                  id={statusFieldId}
                  name="newStatus"
                  defaultValue={dispute.status}
                  className="mt-1.5 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2 text-xs"
                >
                  {VALID_DISPUTE_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {DISPUTE_STATUS_LABELS[st]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor={priorityFieldId} className="block text-xs font-semibold text-foreground">
                  Priority
                </label>
                <select
                  id={priorityFieldId}
                  name="priority"
                  defaultValue={dispute.priority}
                  className="mt-1.5 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2 text-xs"
                >
                  <option value="normal">Normal</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </select>
              </div>
            </div>
            <div>
              <label htmlFor={summaryFieldId} className="block text-xs font-semibold text-foreground">
                Resolution / Decision Summary
              </label>
              <textarea
                id={summaryFieldId}
                name="resolutionSummary"
                rows={2}
                maxLength={1000}
                defaultValue={dispute.resolution_summary ?? ""}
                placeholder="Official resolution note recorded in case audit history…"
                className="mt-1.5 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2 text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={isTransitioning}
              className="rounded-full bg-foreground px-5 py-2 text-xs font-semibold text-background hover:bg-foreground/90 disabled:opacity-60"
            >
              {isTransitioning ? "Updating Case…" : "Update Dispute Status"}
            </button>
          </form>

          {auditLogs.length > 0 ? (
            <div className="border-t border-foreground/8 pt-4">
              <p className="text-xs font-bold text-foreground">
                Immutable Dispute Audit Trail ({auditLogs.length})
              </p>
              <ul className="mt-2 space-y-1.5 font-mono text-[11px] text-foreground-muted">
                {auditLogs.map((log) => (
                  <li key={log.id}>
                    {formatDate(log.created_at)} · {log.actor_role.toUpperCase()} ·{" "}
                    {log.action_summary}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
