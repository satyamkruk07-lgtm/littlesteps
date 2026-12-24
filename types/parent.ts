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

export type ContentModerationStatus = "pending" | "approved" | "rejected";

export type ReviewModerationStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "changes_requested";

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

export type ServicePeriod = "day" | "night" | "emergency" | "full_24_7";

export interface PublicCenterLocationMatch {
  center_id: string;
  postal_prefix: string | null;
  has_coordinates: boolean;
  approx_lat: number | null;
  approx_lng: number | null;
  approximate_km: number | null;
}

export interface PublicDaycareCenterSummary {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  city: string;
  state: string;
  country: string;
  is_24_7: boolean;
  min_age_months: number;
  max_age_months: number;
  total_capacity?: number | null;
  offers_day_care?: boolean;
  offers_night_care?: boolean;
  offers_emergency_care?: boolean;
  day_start_time?: string | null;
  day_end_time?: string | null;
  night_start_time?: string | null;
  night_end_time?: string | null;
}

export interface DaycareCenterSummary {
  id: string;
  provider_id: string;
  name: string;
  slug: string;
  description: string | null;
  approved_description?: string | null;
  description_moderation_status?: ContentModerationStatus;
  description_rejection_reason?: string | null;
  address_line1: string;
  address_line2: string | null;
  city: string;
  state: string;
  postal_code: string;
  country: string;
  latitude?: number | null;
  longitude?: number | null;
  is_24_7: boolean;
  offers_day_care?: boolean;
  offers_night_care?: boolean;
  offers_emergency_care?: boolean;
  day_start_time?: string | null;
  day_end_time?: string | null;
  night_start_time?: string | null;
  night_end_time?: string | null;
  emergency_contact_note?: string | null;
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
  is_active?: boolean;
}

export interface AvailabilitySlotRecord {
  id: string;
  center_id: string;
  slot_type: SlotType;
  starts_at: string;
  ends_at: string;
  has_availability?: boolean;
  capacity?: number | null;
  booked_count?: number | null;
  is_active?: boolean;
}

export interface CaregiverRecord {
  id: string;
  center_id: string;
  display_name: string;
  title: string;
  bio: string | null;
  approved_bio?: string | null;
  bio_moderation_status?: ContentModerationStatus;
  bio_rejection_reason?: string | null;
  bg_verified_by?: string | null;
  bg_verified_at?: string | null;
  years_experience: number;
  certifications: string[];
  languages: string[];
  is_background_checked: boolean;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface PublicReviewRecord {
  id: string;
  booking_id?: string;
  center_id: string;
  rating: number;
  comment: string | null;
  is_published?: boolean;
  moderation_status?: ReviewModerationStatus;
  moderation_notes?: string | null;
  moderated_at?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface ParentReviewRecord extends PublicReviewRecord {
  booking_id: string;
  parent_id: string;
  is_published: boolean;
  center: {
    id: string;
    name: string;
    city: string;
    state: string;
  } | null;
}

export interface DaycareCardModel extends PublicDaycareCenterSummary {
  min_price_cents: number | null;
  min_price_currency: string;
  min_price_unit: BillingUnit | null;
  avg_rating: number | null;
  review_count: number;
  upcoming_open_slots: number;
  approximate_km?: number | null;
  approx_lat?: number | null;
  approx_lng?: number | null;
  postal_prefix?: string | null;
  categories?: Array<{ slug: string; name: string }>;
  age_group_slugs?: string[];
  verified_certifications_count?: number;
  verified_certification_categories?: string[];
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
    address_line1?: string | null;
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

export interface PublicCenterCertification {
  id: string;
  center_id: string;
  certification_category: string;
  issuing_authority: string | null;
  verified_at: string | null;
  expires_at: string | null;
}

export interface DaycareDetailData {
  center: PublicDaycareCenterSummary;
  pricingPlans: PricingPlanRecord[];
  availabilitySlots: AvailabilitySlotRecord[];
  caregivers: CaregiverRecord[];
  reviews: PublicReviewRecord[];
  avgRating: number | null;
  reviewCount: number;
  children: ChildRecord[];
  activeSubscriptions: SubscriptionListItem[];
  verifiedCertifications?: PublicCenterCertification[];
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
