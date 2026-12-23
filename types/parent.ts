export type AgeGroup = "infant" | "toddler" | "preschool" | "school_age";

export type BillingUnit = "hourly" | "daily" | "monthly";

export type SlotType = "hourly" | "daily";

export type BookingType = "hourly" | "daily" | "monthly";

export type BookingStatus =
  | "requested"
  | "accepted"
  | "rejected"
  | "cancelled"
  | "completed";

export type SubscriptionStatus =
  | "pending"
  | "active"
  | "paused"
  | "cancelled"
  | "expired";

export type Phase1PaymentStatus = "unpaid_phase1" | "offline_settled";

export type DemoPaymentStatus = "pending" | "successful" | "failed" | "cancelled";

export interface DemoPaymentSummary {
  id: string;
  payment_status: DemoPaymentStatus;
  payment_mode: "demo";
  transaction_reference: string;
  amount_cents: number;
  currency: string;
  paid_at: string | null;
  created_at: string;
}

export interface DemoPaymentRpcResult {
  id: string;
  booking_id: string | null;
  subscription_id: string | null;
  amount_cents: number;
  currency: string;
  payment_status: DemoPaymentStatus;
  payment_mode: "demo";
  transaction_reference: string;
  paid_at: string | null;
  created_at: string;
}

export interface DemoPaymentRecord {
  id: string;
  user_id: string;
  center_id: string;
  booking_id: string | null;
  subscription_id: string | null;
  amount_cents: number;
  currency: string;
  payment_provider: "demo";
  payment_mode: "demo";
  payment_method: "Demo Payment";
  payment_status: DemoPaymentStatus;
  transaction_reference: string;
  failure_reason: string | null;
  paid_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ParentPaymentListItem extends DemoPaymentRecord {
  center: {
    id: string;
    name: string;
    city: string;
    state: string;
  } | null;
  booking: {
    id: string;
    status: BookingStatus;
    booking_type: BookingType;
    starts_at: string;
    ends_at: string;
    child: { first_name: string; age_group: AgeGroup } | null;
    pricing_plan: { name: string } | null;
  } | null;
  subscription: {
    id: string;
    status: SubscriptionStatus;
    current_period_start: string;
    current_period_end: string;
    child: { first_name: string; age_group: AgeGroup } | null;
    pricing_plan: { name: string; included_hours_per_month: number | null } | null;
  } | null;
}

export type NotificationType =
  | "booking_requested"
  | "booking_accepted"
  | "booking_rejected"
  | "booking_cancelled"
  | "booking_completed"
  | "subscription_created"
  | "subscription_updated"
  | "provider_verified"
  | "provider_rejected"
  | "document_reviewed"
  | "review_received"
  | "system";

export interface ChildRecord {
  id: string;
  parent_id: string;
  first_name: string;
  age_group: AgeGroup;
  created_at: string;
  updated_at: string;
}

export interface DaycareCenterSummary {
  id: string;
  provider_id: string;
  name: string;
  slug: string;
  description: string | null;
  address_line1: string;
  address_line2: string | null;
  city: string;
  state: string;
  postal_code: string;
  country: string;
  is_24_7: boolean;
  min_age_months: number;
  max_age_months: number;
  total_capacity: number;
  is_published: boolean;
  contact_phone: string | null;
  contact_email: string | null;
  created_at: string;
  updated_at: string;
}

export interface PricingPlanRecord {
  id: string;
  center_id: string;
  name: string;
  billing_unit: BillingUnit;
  price_cents: number;
  currency: string;
  age_group: AgeGroup | null;
  included_hours_per_month: number | null;
  is_active: boolean;
}

export interface AvailabilitySlotRecord {
  id: string;
  center_id: string;
  slot_type: SlotType;
  starts_at: string;
  ends_at: string;
  capacity: number;
  booked_count: number;
  is_active: boolean;
}

export interface CaregiverRecord {
  id: string;
  center_id: string;
  display_name: string;
  title: string;
  bio: string | null;
  years_experience: number;
  certifications: string[];
  languages: string[];
  is_background_checked: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface PublicReviewRecord {
  id: string;
  booking_id: string;
  center_id: string;
  rating: number;
  comment: string | null;
  is_published: boolean;
  created_at: string;
  updated_at: string;
}

export interface ParentReviewRecord extends PublicReviewRecord {
  parent_id: string;
  center: {
    id: string;
    name: string;
    city: string;
    state: string;
  } | null;
}

export interface DaycareCardModel extends DaycareCenterSummary {
  min_price_cents: number | null;
  min_price_currency: string;
  min_price_unit: BillingUnit | null;
  avg_rating: number | null;
  review_count: number;
  upcoming_open_slots: number;
}

export interface CaregiverCardModel extends CaregiverRecord {
  center: {
    id: string;
    name: string;
    city: string;
    state: string;
    is_24_7: boolean;
  } | null;
}

export interface BookingListItem {
  id: string;
  parent_id: string;
  child_id: string;
  center_id: string;
  slot_id: string | null;
  pricing_plan_id: string;
  subscription_id: string | null;
  booking_type: BookingType;
  status: BookingStatus;
  payment_status: Phase1PaymentStatus;
  post_completion_contact_authorized: boolean;
  starts_at: string;
  ends_at: string;
  total_price_cents: number;
  currency: string;
  parent_notes: string | null;
  provider_notes: string | null;
  status_changed_at: string;
  created_at: string;
  updated_at: string;
  child: {
    id: string;
    first_name: string;
    age_group: AgeGroup;
  } | null;
  center: {
    id: string;
    name: string;
    city: string;
    state: string;
    address_line1: string;
    is_24_7: boolean;
  } | null;
  pricing_plan: {
    id: string;
    name: string;
    billing_unit: BillingUnit;
  } | null;
  latest_payment?: DemoPaymentSummary | null;
}

export interface SubscriptionListItem {
  id: string;
  parent_id: string;
  child_id: string;
  center_id: string;
  pricing_plan_id: string;
  status: SubscriptionStatus;
  payment_status: Phase1PaymentStatus;
  monthly_price_cents: number;
  currency: string;
  current_period_start: string;
  current_period_end: string;
  approved_at: string | null;
  approval_notes: string | null;
  cancelled_at: string | null;
  cancellation_reason: string | null;
  created_at: string;
  updated_at: string;
  child: {
    id: string;
    first_name: string;
    age_group: AgeGroup;
  } | null;
  center: {
    id: string;
    name: string;
    city: string;
    state: string;
  } | null;
  pricing_plan: {
    id: string;
    name: string;
    included_hours_per_month: number | null;
  } | null;
  latest_payment?: DemoPaymentSummary | null;
}

export interface NotificationRecord {
  id: string;
  user_id: string;
  type: NotificationType;
  title: string;
  body: string;
  related_booking_id: string | null;
  related_center_id: string | null;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ParentOverviewData {
  stats: {
    childrenCount: number;
    upcomingBookingsCount: number;
    activeSubscriptionsCount: number;
    pendingRequestsCount: number;
    unreadNotificationsCount: number;
  };
  childrenPreview: ChildRecord[];
  upcomingBookings: BookingListItem[];
  recommendedCenters: DaycareCardModel[];
}

export interface QueryResult<T> {
  data: T;
  error: string | null;
}

export interface DaycareDetailData {
  center: DaycareCenterSummary;
  pricingPlans: PricingPlanRecord[];
  availabilitySlots: AvailabilitySlotRecord[];
  caregivers: CaregiverRecord[];
  reviews: PublicReviewRecord[];
  avgRating: number | null;
  reviewCount: number;
  children: ChildRecord[];
  activeSubscriptions: SubscriptionListItem[];
}

export interface CaregiverDetailData {
  caregiver: CaregiverCardModel;
  centerPlansCount: number;
}

export interface EligibleReviewBooking {
  id: string;
  center_id: string;
  starts_at: string;
  ends_at: string;
  child: { first_name: string } | null;
  center: { id: string; name: string; city: string; state: string } | null;
}
