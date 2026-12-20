"use client";

import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import { SendIcon } from "@/components/admin/AdminIcons";
import { ConfirmDialog } from "@/components/parent/ConfirmDialog";
import { EmptyState } from "@/components/parent/EmptyState";
import { BellIcon, TrashIcon } from "@/components/parent/ParentIcons";
import {
  adminDeleteNotificationAction,
  adminSendNotificationAction,
  type AdminActionState,
} from "@/features/admin/actions";
import { formatRelativeTime, NOTIFICATION_TYPE_LABELS } from "@/lib/parent/format";
import type { AdminNotificationRow, AdminNotificationTargetUser } from "@/types/admin";

const INITIAL_STATE: AdminActionState = { status: "idle" };

export function AdminNotificationsManager({
  notifications,
  users,
}: {
  notifications: AdminNotificationRow[];
  users: AdminNotificationTargetUser[];
}) {
  const [deleting, setDeleting] = useState<AdminNotificationRow | null>(null);
  const [delFeedback, setDelFeedback] = useState<AdminActionState>({ status: "idle" });
  const [isPending, startTransition] = useTransition();

  const [sendState, sendAction, isSending] = useActionState(
    adminSendNotificationAction,
    INITIAL_STATE,
  );

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="space-y-4 lg:col-span-8">
        {delFeedback.message ? (
          <div
            className={`rounded-2xl border px-4 py-3 text-xs font-medium ${
              delFeedback.status === "error"
                ? "border-[#E3A69A] bg-[#FFF1EE] text-[#8A2C1D]"
                : "border-[#9CD5BE] bg-mint-soft/75 text-[#1E543E]"
            }`}
          >
            {delFeedback.message}
          </div>
        ) : null}

        {notifications.length === 0 ? (
          <EmptyState
            icon={<BellIcon className="h-6 w-6" />}
            title="No notifications recorded"
            description="System and manual notifications across the platform appear here."
          />
        ) : (
          <div className="space-y-3">
            {notifications.map((n) => (
              <article
                key={n.id}
                className="flex flex-col gap-3 rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-5 sm:flex-row sm:items-start sm:justify-between"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-surface px-2 py-0.5 font-mono text-[10px] font-medium text-foreground-muted">
                      {NOTIFICATION_TYPE_LABELS[n.type]}
                    </span>
                    <span className="text-[11px] text-foreground-muted">
                      To: <strong className="text-foreground">{n.recipient?.full_name || "User"}</strong>{" "}
                      ({n.recipient?.role ?? "—"})
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[10px] ${
                        n.is_read
                          ? "bg-surface-muted text-foreground-muted"
                          : "bg-peach-soft text-[#8A3B24]"
                      }`}
                    >
                      {n.is_read ? "Read" : "Unread"}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-foreground">{n.title}</h3>
                  <p className="text-xs leading-relaxed text-foreground-muted">{n.body}</p>
                  <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px]">
                    <span className="font-mono text-foreground-muted">
                      {formatRelativeTime(n.created_at)}
                    </span>
                    {n.related_booking_id ? (
                      <Link
                        href={`/admin/bookings/${n.related_booking_id}`}
                        className="font-semibold text-foreground underline underline-offset-2"
                      >
                        View Booking
                      </Link>
                    ) : null}
                    {n.related_center_id ? (
                      <Link
                        href={`/admin/daycare-centres/${n.related_center_id}`}
                        className="font-semibold text-foreground underline underline-offset-2"
                      >
                        View Centre
                      </Link>
                    ) : null}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => setDeleting(n)}
                  aria-label="Delete notification"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#E8B2A7] text-[#9E3121] hover:bg-[#FFF0EC]"
                >
                  <TrashIcon className="h-3.5 w-3.5" />
                </button>
              </article>
            ))}
          </div>
        )}
      </div>

      <aside className="lg:col-span-4">
        <form
          action={sendAction}
          className="rounded-[1.75rem] border border-foreground/10 bg-[#FFFDF9] p-6 space-y-4 lg:sticky lg:top-24"
        >
          <div>
            <h2 className="text-base font-bold text-foreground">Send Targeted Alert</h2>
            <p className="mt-1 text-xs text-foreground-muted">
              Sends one in-app notification to a specific user row in <code className="font-mono text-[10px]">public.notifications</code>.
              Mass broadcast tables are not part of Phase 8.
            </p>
          </div>

          {sendState.message ? (
            <div
              role={sendState.status === "error" ? "alert" : "status"}
              className={`rounded-xl px-3.5 py-2.5 text-xs font-medium ${
                sendState.status === "error"
                  ? "bg-[#FFF1EE] text-[#8A2C1D]"
                  : "bg-mint-soft/75 text-[#1E543E]"
              }`}
            >
              {sendState.message}
            </div>
          ) : null}

          <div>
            <label className="block text-xs font-semibold text-foreground">Recipient</label>
            <select
              name="userId"
              required
              className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2 text-sm"
            >
              <option value="">Select user…</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.full_name?.trim() || u.id.slice(0, 8)} ({u.role})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-foreground">Type</label>
            <select
              name="type"
              defaultValue="system"
              className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2 text-sm"
            >
              <option value="system">Platform Update (system)</option>
              <option value="provider_verified">Provider Verified</option>
              <option value="provider_rejected">Provider Update</option>
              <option value="document_reviewed">Document Review</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-foreground">Title</label>
            <input
              name="title"
              required
              maxLength={140}
              className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-foreground">Message</label>
            <textarea
              name="body"
              rows={3}
              required
              maxLength={600}
              className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={isSending || users.length === 0}
            className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-foreground px-5 py-2.5 text-sm font-semibold text-background hover:bg-foreground/90 disabled:opacity-55"
          >
            <SendIcon className="h-4 w-4" />
            {isSending ? "Sending…" : "Send Notification"}
          </button>
        </form>
      </aside>

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete notification record?"
        description="Removes this notification from the recipient's inbox permanently."
        confirmLabel="Delete"
        cancelLabel="Keep"
        pending={isPending}
        onConfirm={() => {
          if (!deleting) return;
          startTransition(async () => {
            const res = await adminDeleteNotificationAction(deleting.id);
            setDelFeedback(res);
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
