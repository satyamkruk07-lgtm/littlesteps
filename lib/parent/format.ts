import type {
  AgeGroup,
  BillingUnit,
  BookingStatus,
  BookingType,
  DemoPaymentStatus,
  NotificationType,
  Phase1PaymentStatus,
  SubscriptionStatus,
} from "@/types/parent";

export const AGE_GROUP_META: Record<
  AgeGroup,
  { label: string; shortLabel: string; range: string; badgeClass: string; avatarClass: string }
> = {
  infant: {
    label: "Infant",
    shortLabel: "Infant",
    range: "0 – 12 mo",
    badgeClass: "border-[#F1BEAC] bg-peach-soft text-[#8A3B24]",
    avatarClass: "bg-peach-soft text-[#8A3B24]",
  },
  toddler: {
    label: "Toddler",
    shortLabel: "Toddler",
    range: "1 – 3 yrs",
    badgeClass: "border-[#EAD389] bg-sun-soft text-[#735914]",
    avatarClass: "bg-sun-soft text-[#735914]",
  },
  preschool: {
    label: "Preschool",
    shortLabel: "Preschool",
    range: "3 – 5 yrs",
    badgeClass: "border-[#9CD5BE] bg-mint-soft text-[#1E543E]",
    avatarClass: "bg-mint-soft text-[#1E543E]",
  },
  school_age: {
    label: "School Age",
    shortLabel: "School Age",
    range: "5 – 12 yrs",
    badgeClass: "border-[#B3CEEC] bg-sky-soft text-[#214B73]",
    avatarClass: "bg-sky-soft text-[#214B73]",
  },
};

export const BOOKING_STATUS_META: Record<
  BookingStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  requested: {
    label: "Pending Review",
    badgeClass: "border-[#EAD389] bg-sun-soft/90 text-[#6F5512]",
    dotClass: "bg-[#C79624]",
  },
  accepted: {
    label: "Accepted",
    badgeClass: "border-[#9CD5BE] bg-mint-soft/90 text-[#1E543E]",
    dotClass: "bg-mint-accent",
  },
  completed: {
    label: "Completed",
    badgeClass: "border-[#B3CEEC] bg-sky-soft/90 text-[#214B73]",
    dotClass: "bg-sky-accent",
  },
  rejected: {
    label: "Rejected",
    badgeClass: "border-[#E8B2A7] bg-[#FFF0EC] text-[#8A2C1D]",
    dotClass: "bg-[#C94B38]",
  },
  cancelled: {
    label: "Cancelled",
    badgeClass: "border-foreground/12 bg-surface-muted text-foreground-muted",
    dotClass: "bg-foreground-muted",
  },
};

export const SUBSCRIPTION_STATUS_META: Record<
  SubscriptionStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  pending: {
    label: "Pending Approval",
    badgeClass: "border-[#EAD389] bg-sun-soft/90 text-[#6F5512]",
    dotClass: "bg-[#C79624]",
  },
  active: {
    label: "Active",
    badgeClass: "border-[#9CD5BE] bg-mint-soft/90 text-[#1E543E]",
    dotClass: "bg-mint-accent",
  },
  paused: {
    label: "Paused",
    badgeClass: "border-[#CBBCEB] bg-lavender-soft text-[#4E3B87]",
    dotClass: "bg-lavender-accent",
  },
  cancelled: {
    label: "Cancelled",
    badgeClass: "border-foreground/12 bg-surface-muted text-foreground-muted",
    dotClass: "bg-foreground-muted",
  },
  expired: {
    label: "Expired",
    badgeClass: "border-foreground/12 bg-surface-muted text-foreground-muted",
    dotClass: "bg-foreground-muted",
  },
};

export const PAYMENT_STATUS_LABELS: Record<Phase1PaymentStatus, string> = {
  unpaid_phase1: "Offline / pending demo payment",
  offline_settled: "Settled offline with center",
};

export const DEMO_PAYMENT_NOTICE = "DEMO PAYMENT — NO REAL MONEY WILL BE CHARGED.";
export const DEMO_RECEIPT_NOTICE = "DEMO RECEIPT — NOT A REAL PAYMENT RECEIPT.";

export const DEMO_PAYMENT_STATUS_META: Record<
  DemoPaymentStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  pending: {
    label: "Demo Pending",
    badgeClass: "border-[#EAD389] bg-sun-soft/90 text-[#6F5512]",
    dotClass: "bg-[#C79624]",
  },
  successful: {
    label: "Demo Paid",
    badgeClass: "border-[#9CD5BE] bg-mint-soft/90 text-[#1E543E]",
    dotClass: "bg-mint-accent",
  },
  failed: {
    label: "Demo Failed",
    badgeClass: "border-[#E8B2A7] bg-[#FFF0EC] text-[#8A2C1D]",
    dotClass: "bg-[#C94B38]",
  },
  cancelled: {
    label: "Demo Cancelled",
    badgeClass: "border-foreground/12 bg-surface-muted text-foreground-muted",
    dotClass: "bg-foreground-muted",
  },
};

export const BILLING_UNIT_LABELS: Record<BillingUnit | BookingType, string> = {
  hourly: "per hour",
  daily: "per day",
  monthly: "per month",
};

export const NOTIFICATION_TYPE_LABELS: Record<NotificationType, string> = {
  booking_requested: "Booking Request",
  booking_accepted: "Booking Accepted",
  booking_rejected: "Booking Rejected",
  booking_cancelled: "Booking Cancelled",
  booking_completed: "Booking Completed",
  subscription_created: "Subscription Request",
  subscription_updated: "Subscription Update",
  provider_verified: "Provider Verified",
  provider_rejected: "Provider Update",
  document_reviewed: "Document Review",
  review_received: "Review",
  system: "Platform Update",
};

export function formatCurrency(cents: number, currency = "USD"): string {
  const safeCurrency = /^[A-Z]{3}$/.test(currency) ? currency : "USD";
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: safeCurrency,
      maximumFractionDigits: cents % 100 === 0 ? 0 : 2,
    }).format(cents / 100);
  } catch {
    return `${safeCurrency} ${(cents / 100).toFixed(2)}`;
  }
}

export function formatAgeMonthsRange(minMonths: number, maxMonths: number): string {
  const fmt = (m: number) => {
    if (m < 12) return `${m} mo`;
    const yrs = Math.floor(m / 12);
    const rem = m % 12;
    return rem === 0 ? `${yrs} yr${yrs === 1 ? "" : "s"}` : `${yrs}y ${rem}m`;
  };
  return `${fmt(minMonths)} – ${fmt(maxMonths)}`;
}

export function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

export function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(date);
}

export function formatTimeRange(startIso: string, endIso: string): string {
  const start = new Date(startIso);
  const end = new Date(endIso);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return `${startIso} – ${endIso}`;
  }
  const timeFmt = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
  return `${timeFmt.format(start)} – ${timeFmt.format(end)}`;
}

export function formatRelativeTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.round(diffMs / 60000);
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.round(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return formatDate(iso);
}

export function getInitials(name: string, fallback = "LS"): string {
  const cleaned = name.trim();
  if (!cleaned) return fallback;
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}
