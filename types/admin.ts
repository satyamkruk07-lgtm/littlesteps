import type {
  ParentApprovalStatus,
  ProviderProfileRecord,
  UserProfileRecord,
  VerificationStatus,
} from "@/types/auth";
import type {
  AgeGroup,
  BillingUnit,
  BookingStatus,
  BookingType,
  ChildRecord,
  ContentModerationStatus,
  DaycareCenterSummary,
  DemoPaymentRecord,
  DemoPaymentStatus,
  NotificationRecord,
  NotificationType,
  Phase1PaymentStatus,
  PricingPlanRecord,
  ReviewModerationStatus,
  SubscriptionStatus,
} from "@/types/parent";
import type { DocumentType, ProviderDocumentRecord } from "@/types/provider";

export interface ParentApprovalLogRow {
  id: string;
  parent_id: string;
  admin_user_id: string | null;
  previous_status: string;
  new_status: ParentApprovalStatus;
  public_reason: string | null;
  internal_notes: string | null;
  created_at: string;
}

export interface AdminUserListRow extends UserProfileRecord {
  children_count: number;
  bookings_count: number;
  subscriptions_count: number;
}

export interface AdminUserDetailData {
  profile: UserProfileRecord;
  isAlsoAdmin: boolean;
  children: ChildRecord[];
  bookings: AdminBookingRow[];
  subscriptions: AdminSubscriptionRow[];
  approvalLogs: ParentApprovalLogRow[];
}

export interface AdminProviderListRow extends ProviderProfileRecord {
  owner_name: string;
  owner_city: string | null;
  centers_count: number;
  published_centers_count: number;
  documents_count: number;
  pending_documents_count: number;
}

export interface AdminProviderDetailData {
  provider: ProviderProfileRecord;
  ownerProfile: UserProfileRecord | null;
  centers: DaycareCenterSummary[];
  documents: ProviderDocumentRecord[];
  caregivers: AdminCaregiverRow[];
}

export interface AdminDocumentRow extends ProviderDocumentRecord {
  provider: {
    id: string;
    organization_name: string;
    verification_status: VerificationStatus;
  } | null;
  center: {
    id: string;
    name: string;
  } | null;
  caregiver: {
    id: string;
    display_name: string;
  } | null;
}

export interface AdminCenterRow extends DaycareCenterSummary {
  provider: {
    id: string;
    organization_name: string;
    verification_status: VerificationStatus;
  } | null;
  caregivers_count: number;
  plans_count: number;
}

export interface AdminCaregiverRow {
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
  created_at: string;
  updated_at: string;
  center: {
    id: string;
    name: string;
    city: string;
    provider_id: string;
    provider: {
      id: string;
      organization_name: string;
    } | null;
  } | null;
}

export interface AdminBookingModerationNoteRow {
  id: string;
  booking_id: string;
  admin_user_id: string | null;
  action_status: BookingStatus | null;
  note: string;
  created_at: string;
}

export interface AdminBookingRow {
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
  parent: { id: string; full_name: string } | null;
  child: { id: string; first_name: string; age_group: AgeGroup } | null;
  center: {
    id: string;
    name: string;
    city: string;
    state: string;
    provider: { id: string; organization_name: string } | null;
  } | null;
  pricing_plan: { id: string; name: string; billing_unit: BillingUnit } | null;
}

export interface AdminSubscriptionRow {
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
  parent: { id: string; full_name: string } | null;
  child: { id: string; first_name: string; age_group: AgeGroup } | null;
  center: { id: string; name: string; city: string; state: string } | null;
  pricing_plan: { id: string; name: string; included_hours_per_month: number | null } | null;
}

export interface AdminPricingPlanRow extends PricingPlanRecord {
  center: {
    id: string;
    name: string;
    city: string;
    state: string;
  } | null;
  booking_ref_count: number;
  subscription_ref_count: number;
}

export interface AdminReviewRow {
  id: string;
  booking_id: string;
  parent_id: string;
  center_id: string;
  rating: number;
  comment: string | null;
  is_published: boolean;
  moderation_status?: ReviewModerationStatus;
  moderation_notes?: string | null;
  moderated_at?: string | null;
  created_at: string;
  updated_at: string;
  parent: { id: string; full_name: string } | null;
  center: { id: string; name: string; city: string; state: string } | null;
}

export interface ContentModerationLogRow {
  id: string;
  target_type: "center_description" | "caregiver" | "review";
  target_id: string;
  admin_user_id: string | null;
  decision: string;
  notes: string | null;
  created_at: string;
}

export interface AdminNotificationRow extends NotificationRecord {
  recipient: { id: string; full_name: string; role: string } | null;
}

export interface AdminOverviewData {
  stats: {
    totalParents: number;
    totalProviders: number;
    pendingProviderVerification: number;
    approvedProviders: number;
    totalCenters: number;
    publishedCenters: number;
    pendingCenterApprovals: number;
    totalBookings: number;
    upcomingBookings: number;
    activeSubscriptions: number;
    pendingDocuments: number;
    unpublishedReviews: number;
  };
  recentProviders: Array<{
    id: string;
    organization_name: string;
    verification_status: VerificationStatus;
    created_at: string;
  }>;
  recentCenters: Array<{
    id: string;
    name: string;
    city: string;
    is_published: boolean;
    created_at: string;
  }>;
  recentBookings: AdminBookingRow[];
  recentReviews: AdminReviewRow[];
}

export interface AdminReportsData {
  parentRegistrationsByMonth: Array<{ label: string; count: number }>;
  providerRegistrationsByMonth: Array<{ label: string; count: number }>;
  bookingsByMonth: Array<{ label: string; count: number }>;
  verificationBreakdown: Array<{ status: VerificationStatus; count: number }>;
  centerPublication: { published: number; draft: number };
  bookingStatusBreakdown: Array<{ status: BookingStatus; count: number }>;
  subscriptionStatusBreakdown: Array<{ status: SubscriptionStatus; count: number }>;
  ratingDistribution: Array<{ rating: number; count: number }>;
  documentStatusBreakdown: Array<{ status: VerificationStatus; count: number }>;
  documentTypeBreakdown: Array<{ type: DocumentType; count: number }>;
}

export interface AdminNotificationTargetUser {
  id: string;
  full_name: string;
  role: string;
}

export type AdminNotificationPayloadType = NotificationType;

export interface AdminPaymentRow extends DemoPaymentRecord {
  user: { id: string; full_name: string } | null;
  center: { id: string; name: string; city: string; state: string } | null;
  booking: {
    id: string;
    status: BookingStatus;
    booking_type: BookingType;
    starts_at: string;
    ends_at: string;
    child: { first_name: string } | null;
  } | null;
  subscription: {
    id: string;
    status: SubscriptionStatus;
    current_period_start: string;
    current_period_end: string;
    child: { first_name: string } | null;
    pricing_plan: { name: string } | null;
  } | null;
}

export interface AdminPaymentsPageData {
  payments: AdminPaymentRow[];
  schemaPending: boolean;
  counts: {
    total: number;
    successful: number;
    failed: number;
    cancelled: number;
    bookingCount: number;
    subscriptionCount: number;
    simulatedTotalsByCurrency: Array<{ currency: string; totalCents: number }>;
  };
}

export type AdminPaymentFilterStatus = "" | DemoPaymentStatus;
