import Link from "next/link";
import { BookingCard } from "@/components/parent/BookingCard";
import { EmptyState } from "@/components/parent/EmptyState";
import { CalendarIcon } from "@/components/parent/ParentIcons";
import type { BookingListItem } from "@/types/parent";

export type BookingsFilterTab =
  | "all"
  | "upcoming"
  | "history"
  | "requested"
  | "accepted"
  | "completed"
  | "cancelled"
  | "rejected";

const TABS: Array<{ key: BookingsFilterTab; label: string; href: string }> = [
  { key: "all", label: "All", href: "/parent/bookings" },
  { key: "upcoming", label: "Upcoming", href: "/parent/bookings/upcoming" },
  { key: "history", label: "History", href: "/parent/bookings/history" },
  { key: "requested", label: "Pending", href: "/parent/bookings?tab=requested" },
  { key: "accepted", label: "Accepted", href: "/parent/bookings?tab=accepted" },
  { key: "completed", label: "Completed", href: "/parent/bookings?tab=completed" },
  { key: "rejected", label: "Rejected", href: "/parent/bookings?tab=rejected" },
  { key: "cancelled", label: "Cancelled", href: "/parent/bookings?tab=cancelled" },
];

export function filterBookingsByTab(
  bookings: BookingListItem[],
  tab: BookingsFilterTab,
): BookingListItem[] {
  const nowMs = Date.now();
  switch (tab) {
    case "upcoming":
      return bookings.filter(
        (b) =>
          (b.status === "requested" || b.status === "accepted") &&
          new Date(b.ends_at).getTime() >= nowMs,
      );
    case "history":
      return bookings.filter(
        (b) =>
          b.status === "completed" ||
          b.status === "cancelled" ||
          b.status === "rejected" ||
          new Date(b.ends_at).getTime() < nowMs,
      );
    case "requested":
    case "accepted":
    case "completed":
    case "cancelled":
    case "rejected":
      return bookings.filter((b) => b.status === tab);
    default:
      return bookings;
  }
}

export function BookingsListView({
  bookings,
  activeTab,
}: {
  bookings: BookingListItem[];
  activeTab: BookingsFilterTab;
}) {
  const filtered = filterBookingsByTab(bookings, activeTab);

  return (
    <div className="space-y-6">
      <div
        role="tablist"
        aria-label="Filter bookings by status"
        className="flex flex-wrap gap-2"
      >
        {TABS.map((tab) => {
          const isActive = activeTab === tab.key;
          const count = filterBookingsByTab(bookings, tab.key).length;
          return (
            <Link
              key={tab.key}
              href={tab.href}
              role="tab"
              aria-selected={isActive}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                isActive
                  ? "border-foreground bg-foreground text-background"
                  : "border-foreground/12 bg-[#FFFDF9] text-foreground-muted hover:bg-surface hover:text-foreground"
              }`}
            >
              {tab.label}
              <span
                className={`rounded-full px-1.5 py-0.2 font-mono text-[10px] ${
                  isActive ? "bg-background/20 text-background" : "bg-surface text-foreground-muted"
                }`}
              >
                {count}
              </span>
            </Link>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<CalendarIcon className="h-6 w-6" />}
          title={
            activeTab === "history"
              ? "No past bookings yet"
              : activeTab === "upcoming"
                ? "No upcoming bookings"
                : `No ${activeTab === "all" ? "" : activeTab + " "}bookings found`
          }
          description="Explore verified daycare centers to choose an available hourly, daily, or monthly care window."
          actionLabel="Discover Daycare"
          actionHref="/parent/daycare"
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((booking) => (
            <BookingCard key={booking.id} booking={booking} />
          ))}
        </div>
      )}
    </div>
  );
}
