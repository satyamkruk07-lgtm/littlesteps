import type { ProviderProfileRecord, VerificationStatus } from "@/types/auth";
import type {
  CertificationCategory,
  CertificationStatus,
} from "@/lib/provider/certification";
import type {
  AgeGroup,
  AvailabilitySlotRecord,
  BillingUnit,
  BookingStatus,
  BookingType,
  CaregiverRecord,
  DaycareCenterSummary,
  DemoPaymentStatus,
  NotificationRecord,
  Phase1PaymentStatus,
  PricingPlanRecord,
  SubscriptionStatus,
} from "@/types/parent";

export interface ProviderPaymentSummary {
  id: string;
  booking_id: string | null;
  subscription_id: string | null;
  payment_status: DemoPaymentStatus;
  payment_mode: "demo";
  transaction_reference: string;
  amount_cents: number;
  currency: string;
  paid_at: string | null;
  created_at: string;
}

export type DocumentType =
  | "government_id"
  | "childcare_license"
  | "background_check"
  | "first_aid_certification"
  | "safety_inspection"
  | "insurance_certificate"
  | "other";

export interface ProviderDocumentRecord {
  id: string;
  provider_id: string;
  center_id: string | null;
  caregiver_id: string | null;
  document_type: DocumentType;
  storage_bucket: "provider-documents";
  storage_path: string;
  original_filename: string;
  mime_type: "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
  file_size_bytes: number;
  verification_status: VerificationStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  reviewer_notes: string | null;
  expires_at: string | null;
  certification_category?: CertificationCategory;
  document_number?: string | null;
  issuing_authority?: string | null;
  issued_at?: string | null;
  certification_status?: CertificationStatus;
  malware_scan_status?: string | null;
  metadata_stripped?: boolean;
  created_at: string;
  updated_at: string;
}

export interface ProviderCaregiverRow extends CaregiverRecord {
  center: {
    id: string;
    name: string;
    city: string;
    state: string;
    is_published: boolean;
  } | null;
}

export interface ProviderPricingPlanRow extends PricingPlanRecord {
  is_active: boolean;
  center: {
    id: string;
    name: string;
    city: string;
    state: string;
  } | null;
  booking_ref_count: number;
  subscription_ref_count: number;
}

export interface ProviderAvailabilitySlotRow extends AvailabilitySlotRecord {
  capacity: number;
  booked_count: number;
  is_active: boolean;
  center: {
    id: string;
    name: string;
    city: string;
    total_capacity: number;
  } | null;
}

export interface ProviderBookingRow {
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
  } | null;
  pricing_plan: {
    id: string;
    name: string;
    billing_unit: BillingUnit;
  } | null;
  latest_payment?: ProviderPaymentSummary | null;
}

export interface ParentContactResult {
  booking_id: string;
  parent_full_name: string;
  parent_phone: string | null;
}

export interface ProviderSubscriptionRow {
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
  latest_payment?: ProviderPaymentSummary | null;
}

export interface ProviderReviewRow {
  id: string;
  booking_id: string;
  center_id: string;
  rating: number;
  comment: string | null;
  is_published: boolean;
  created_at: string;
  updated_at: string;
  center: {
    id: string;
    name: string;
    city: string;
    state: string;
  } | null;
}

export interface ProviderOverviewData {
  providerProfile: ProviderProfileRecord | null;
  stats: {
    totalCenters: number;
    publishedCenters: number;
    pendingApprovalCenters: number;
    upcomingBookings: number;
    pendingBookingRequests: number;
    activeCaregivers: number;
    openUpcomingSlots: number;
    totalSlotSpotsLeft: number;
    pendingDocuments: number;
    unreadNotifications: number;
  };
  recentBookings: ProviderBookingRow[];
  recentNotifications: NotificationRecord[];
  centers: DaycareCenterSummary[];
  documentsCount: number;
}
