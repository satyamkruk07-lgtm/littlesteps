"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { ConfirmDialog } from "@/components/parent/ConfirmDialog";
import { EmptyState } from "@/components/parent/EmptyState";
import { BellIcon, CheckIcon, TrashIcon } from "@/components/parent/ParentIcons";
import {
  deleteProviderNotificationAction,
  markAllProviderNotificationsReadAction,
  markProviderNotificationReadAction,
  type ProviderActionState,
} from "@/features/provider/actions";
import { formatRelativeTime, NOTIFICATION_TYPE_LABELS } from "@/lib/parent/format";
import type { NotificationRecord } from "@/types/parent";

export function ProviderNotificationsFeed({
  notifications,
}: {
  notifications: NotificationRecord[];
}) {
  const [deleting, setDeleting] = useState<NotificationRecord | null>(null);
  const [feedback, setFeedback] = useState<ProviderActionState>({ status: "idle" });
  const [isPending, startTransition] = useTransition();

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  if (notifications.length === 0) {
    return (
      <EmptyState
        icon={<BellIcon className="h-6 w-6" />}
        title="No notifications yet"
        description="Booking requests, document review updates, and verification decisions will appear here."
        actionLabel="View Bookings"
        actionHref="/provider/bookings"
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="font-mono text-xs text-foreground-muted">
          <strong className="text-foreground">{unreadCount}</strong> unread ·{" "}
          {notifications.length} total
        </p>
        {unreadCount > 0 ? (
          <button
            type="button"
            disabled={isPending}
            onClick={() =>
              startTransition(async () => {
                setFeedback(await markAllProviderNotificationsReadAction());
              })
            }
            className="inline-flex items-center gap-1.5 rounded-full border border-foreground/15 bg-background px-4 py-1.5 text-xs font-semibold text-foreground hover:bg-surface disabled:opacity-60"
          >
            <CheckIcon className="h-3.5 w-3.5" />
            Mark All Read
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

      <div className="space-y-3">
        {notifications.map((n) => (
          <article
            key={n.id}
            className={`flex flex-col gap-3 rounded-[1.5rem] border p-5 sm:flex-row sm:items-start sm:justify-between ${
              n.is_read
                ? "border-foreground/8 bg-[#FFFDF9]/80"
                : "border-[#F1BEAC] bg-peach-soft/28"
            }`}
          >
            <div className="flex min-w-0 flex-1 items-start gap-3.5">
              <div
                className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${
                  n.is_read
                    ? "bg-surface-muted text-foreground-muted"
                    : "bg-peach-soft text-[#9E452C]"
                }`}
              >
                <BellIcon className="h-4.5 w-4.5" />
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  {!n.is_read ? (
                    <span className="h-2 w-2 rounded-full bg-peach-accent" aria-label="Unread" />
                  ) : null}
                  <h3 className="text-sm font-bold text-foreground">{n.title}</h3>
                  <span className="rounded-full bg-surface px-2 py-0.5 font-mono text-[10px] font-medium text-foreground-muted">
                    {NOTIFICATION_TYPE_LABELS[n.type]}
                  </span>
                </div>
                <p className="mt-1 text-sm leading-relaxed text-foreground-muted">{n.body}</p>
                <div className="mt-2.5 flex flex-wrap items-center gap-3 text-xs">
                  <span className="font-mono text-[11px] text-foreground-muted">
                    {formatRelativeTime(n.created_at)}
                  </span>
                  {n.related_booking_id ? (
                    <Link
                      href={`/provider/bookings/${n.related_booking_id}`}
                      className="font-semibold text-foreground underline underline-offset-4"
                    >
                      Open Booking
                    </Link>
                  ) : null}
                  {n.related_center_id ? (
                    <Link
                      href={`/provider/daycare-centres/${n.related_center_id}`}
                      className="font-semibold text-foreground underline underline-offset-4"
                    >
                      Open Centre
                    </Link>
                  ) : null}
                </div>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                disabled={isPending}
                onClick={() =>
                  startTransition(async () => {
                    const res = await markProviderNotificationReadAction(n.id, !n.is_read);
                    if (res.status === "error") setFeedback(res);
                  })
                }
                className="rounded-full border border-foreground/12 bg-background px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-surface"
              >
                {n.is_read ? "Mark Unread" : "Mark Read"}
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={() => setDeleting(n)}
                aria-label={`Delete ${n.title}`}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#E8B2A7] bg-background text-[#9E3121] hover:bg-[#FFF0EC]"
              >
                <TrashIcon className="h-3.5 w-3.5" />
              </button>
            </div>
          </article>
        ))}
      </div>

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete notification?"
        description="This permanently removes this notification from your inbox."
        confirmLabel="Delete"
        cancelLabel="Keep"
        pending={isPending}
        onConfirm={() => {
          if (!deleting) return;
          startTransition(async () => {
            const res = await deleteProviderNotificationAction(deleting.id);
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
