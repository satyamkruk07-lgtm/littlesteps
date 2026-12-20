import Link from "next/link";
import type { ReactNode } from "react";
import { NOTIFICATION_TYPE_LABELS, formatRelativeTime } from "@/lib/parent/format";
import { BellIcon } from "@/components/parent/ParentIcons";
import type { NotificationRecord } from "@/types/parent";

export interface NotificationItemProps {
  notification: NotificationRecord;
  actions?: ReactNode;
}

export function NotificationItem({ notification, actions }: NotificationItemProps) {
  return (
    <article
      className={`flex flex-col gap-3 rounded-[1.5rem] border p-5 transition sm:flex-row sm:items-start sm:justify-between ${
        notification.is_read
          ? "border-foreground/8 bg-[#FFFDF9]/80"
          : "border-[#F1BEAC] bg-peach-soft/28 shadow-[0_10px_28px_-24px_rgba(224,122,95,0.35)]"
      }`}
    >
      <div className="flex min-w-0 flex-1 items-start gap-3.5">
        <div
          className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${
            notification.is_read
              ? "bg-surface-muted text-foreground-muted"
              : "bg-peach-soft text-[#9E452C]"
          }`}
        >
          <BellIcon className="h-4.5 w-4.5" />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            {!notification.is_read ? (
              <span
                className="h-2 w-2 rounded-full bg-peach-accent"
                aria-label="Unread"
              />
            ) : null}
            <h3 className="text-sm font-bold text-foreground">{notification.title}</h3>
            <span className="rounded-full bg-surface px-2 py-0.5 font-mono text-[10px] font-medium text-foreground-muted">
              {NOTIFICATION_TYPE_LABELS[notification.type]}
            </span>
          </div>

          <p className="mt-1 text-sm leading-relaxed text-foreground-muted">
            {notification.body}
          </p>

          <div className="mt-2.5 flex flex-wrap items-center gap-3 text-xs">
            <span className="font-mono text-[11px] text-foreground-muted">
              {formatRelativeTime(notification.created_at)}
            </span>
            {notification.related_booking_id ? (
              <Link
                href={`/parent/bookings/${notification.related_booking_id}`}
                className="font-semibold text-foreground underline decoration-foreground/25 underline-offset-4 hover:decoration-foreground"
              >
                View Booking
              </Link>
            ) : null}
            {notification.related_center_id ? (
              <Link
                href={`/parent/daycare/${notification.related_center_id}`}
                className="font-semibold text-foreground underline decoration-foreground/25 underline-offset-4 hover:decoration-foreground"
              >
                View Center
              </Link>
            ) : null}
          </div>
        </div>
      </div>

      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </article>
  );
}
