"use client";

import { useState, useTransition } from "react";
import { ConfirmDialog } from "@/components/parent/ConfirmDialog";
import { EmptyState } from "@/components/parent/EmptyState";
import { NotificationItem } from "@/components/parent/NotificationItem";
import { BellIcon, CheckIcon, TrashIcon } from "@/components/parent/ParentIcons";
import {
  deleteNotificationAction,
  markAllNotificationsReadAction,
  markNotificationReadAction,
  type SimpleActionState,
} from "@/features/parent/actions";
import type { NotificationRecord } from "@/types/parent";

export interface NotificationsFeedProps {
  notifications: NotificationRecord[];
}

export function NotificationsFeed({ notifications }: NotificationsFeedProps) {
  const [deleting, setDeleting] = useState<NotificationRecord | null>(null);
  const [feedback, setFeedback] = useState<SimpleActionState>({ status: "idle" });
  const [isPending, startTransition] = useTransition();

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const toggleRead = (n: NotificationRecord) => {
    startTransition(async () => {
      const res = await markNotificationReadAction(n.id, !n.is_read);
      if (res.status === "error") setFeedback(res);
    });
  };

  const markAllRead = () => {
    startTransition(async () => {
      const res = await markAllNotificationsReadAction();
      setFeedback(res);
    });
  };

  const handleConfirmDelete = () => {
    if (!deleting) return;
    startTransition(async () => {
      const res = await deleteNotificationAction(deleting.id);
      setFeedback(res);
      if (res.status === "success") {
        setDeleting(null);
      }
    });
  };

  if (notifications.length === 0) {
    return (
      <EmptyState
        icon={<BellIcon className="h-6 w-6" />}
        title="You're all caught up"
        description="Booking confirmations, status updates, and subscription notices will appear here as they happen."
        actionLabel="Discover Daycare"
        actionHref="/parent/daycare"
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
            onClick={markAllRead}
            className="inline-flex items-center gap-1.5 rounded-full border border-foreground/15 bg-background px-4 py-1.5 text-xs font-semibold text-foreground transition hover:bg-surface disabled:opacity-60"
          >
            <CheckIcon className="h-3.5 w-3.5" />
            Mark All Read
          </button>
        ) : null}
      </div>

      {feedback.status === "success" && feedback.message ? (
        <div
          role="status"
          className="rounded-2xl border border-[#9CD5BE] bg-mint-soft/75 px-4 py-3 text-xs font-medium text-[#1E543E]"
        >
          {feedback.message}
        </div>
      ) : null}

      {feedback.status === "error" && feedback.message ? (
        <div
          role="alert"
          className="rounded-2xl border border-[#E3A69A] bg-[#FFF1EE] px-4 py-3 text-xs font-medium text-[#8A2C1D]"
        >
          {feedback.message}
        </div>
      ) : null}

      <div className="space-y-3">
        {notifications.map((n) => (
          <NotificationItem
            key={n.id}
            notification={n}
            actions={
              <>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => toggleRead(n)}
                  className="rounded-full border border-foreground/12 bg-background px-3 py-1.5 text-xs font-semibold text-foreground transition hover:bg-surface disabled:opacity-60"
                >
                  {n.is_read ? "Mark Unread" : "Mark Read"}
                </button>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => setDeleting(n)}
                  aria-label={`Delete notification ${n.title}`}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#E8B2A7] bg-background text-[#9E3121] transition hover:bg-[#FFF0EC] disabled:opacity-60"
                >
                  <TrashIcon className="h-3.5 w-3.5" />
                </button>
              </>
            }
          />
        ))}
      </div>

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete notification?"
        description="This removes the notification permanently from your inbox."
        confirmLabel="Delete"
        cancelLabel="Keep"
        pending={isPending}
        onConfirm={handleConfirmDelete}
        onCancel={() => {
          if (!isPending) setDeleting(null);
        }}
      />
    </div>
  );
}
