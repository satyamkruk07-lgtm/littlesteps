-- ============================================================================
-- Little Steps - Trusted 24x7 Childcare Platform
-- Initial PostgreSQL Schema, RLS Policies, Triggers, and Transactional RPCs
--
-- Phase 1 Scope & Security Guarantees:
-- - Parent contact privacy: providers cannot read public.profiles directly
--   and can access parent phone/name only via get_booking_parent_contact()
--   for accepted bookings or explicitly authorized completed workflows.
-- - Unified physical capacity: active monthly subscriptions + active/requested
--   hourly/daily bookings cannot exceed daycare_centers.total_capacity at any
--   overlapping point in time, enforced under row-level FOR UPDATE locks.
-- - Phase 1 payment scope: online payments are disabled/out-of-scope; pending
--   subscriptions require explicit provider/admin approval and never appear paid.
-- - Admin provisioning: admin privileges exist solely in public.admin_users;
--   public signup and user_metadata can never grant admin access.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. ENUM TYPES
-- ----------------------------------------------------------------------------

CREATE TYPE public.user_role AS ENUM (
  'parent',
  'provider'
);

CREATE TYPE public.verification_status AS ENUM (
  'pending',
  'under_review',
  'approved',
  'rejected',
  'suspended'
);

CREATE TYPE public.document_type AS ENUM (
  'government_id',
  'childcare_license',
  'background_check',
  'first_aid_certification',
  'safety_inspection',
  'insurance_certificate',
  'other'
);

CREATE TYPE public.slot_type AS ENUM (
  'hourly',
  'daily'
);

CREATE TYPE public.pricing_billing_unit AS ENUM (
  'hourly',
  'daily',
  'monthly'
);

CREATE TYPE public.booking_type AS ENUM (
  'hourly',
  'daily',
  'monthly'
);

CREATE TYPE public.booking_status AS ENUM (
  'requested',
  'accepted',
  'rejected',
  'cancelled',
  'completed'
);

CREATE TYPE public.subscription_status AS ENUM (
  'pending',
  'active',
  'paused',
  'cancelled',
  'expired'
);

CREATE TYPE public.phase1_payment_status AS ENUM (
  'unpaid_phase1',
  'offline_settled'
);

CREATE TYPE public.notification_type AS ENUM (
  'booking_requested',
  'booking_accepted',
  'booking_rejected',
  'booking_cancelled',
  'booking_completed',
  'subscription_created',
  'subscription_updated',
  'provider_verified',
  'provider_rejected',
  'document_reviewed',
  'review_received',
  'system'
);

-- ----------------------------------------------------------------------------
-- 2. CORE TABLES
-- ----------------------------------------------------------------------------

-- 2.1 profiles
-- Account profile linked 1:1 with auth.users.
-- Admin access is NEVER stored or checked via profiles.role; it resides
-- exclusively in public.admin_users. Only the account owner and admins can
-- read rows from this table.
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.user_role NOT NULL DEFAULT 'parent',
  full_name text NOT NULL DEFAULT '' CHECK (char_length(full_name) <= 120),
  phone text CHECK (phone IS NULL OR phone ~ '^\+?[0-9\s\-()]{7,20}$'),
  avatar_url text CHECK (avatar_url IS NULL OR char_length(avatar_url) <= 500),
  city text CHECK (city IS NULL OR char_length(btrim(city)) BETWEEN 1 AND 100),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2.2 admin_users
-- Privileged allowlist for platform administrators.
-- Public signup and authenticated clients can never insert/update/delete rows.
CREATE TABLE public.admin_users (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  is_active boolean NOT NULL DEFAULT true,
  granted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  notes text CHECK (notes IS NULL OR char_length(notes) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2.3 children
-- Minimized child records: strictly excludes medical records, allergies,
-- medications, immunization data, exact DOB, government IDs, and child photos.
CREATE TABLE public.children (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  first_name text NOT NULL CHECK (char_length(btrim(first_name)) BETWEEN 1 AND 60),
  age_group text NOT NULL CHECK (age_group IN ('infant', 'toddler', 'preschool', 'school_age')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2.4 provider_profiles
-- Provider organization onboarding and admin verification state.
CREATE TABLE public.provider_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  organization_name text NOT NULL CHECK (char_length(btrim(organization_name)) BETWEEN 2 AND 150),
  bio text CHECK (bio IS NULL OR char_length(bio) <= 1000),
  license_number text CHECK (license_number IS NULL OR char_length(btrim(license_number)) BETWEEN 2 AND 80),
  verification_status public.verification_status NOT NULL DEFAULT 'pending',
  verified_at timestamptz,
  verified_by uuid REFERENCES public.admin_users(user_id) ON DELETE SET NULL,
  rejection_reason text CHECK (rejection_reason IS NULL OR char_length(rejection_reason) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2.5 daycare_centers
-- Physical childcare centers operated by verified providers.
-- Cannot be published unless parent provider_profiles.verification_status = 'approved'.
CREATE TABLE public.daycare_centers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id uuid NOT NULL REFERENCES public.provider_profiles(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 150),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' AND char_length(slug) BETWEEN 3 AND 120),
  description text CHECK (description IS NULL OR char_length(description) <= 2000),
  address_line1 text NOT NULL CHECK (char_length(btrim(address_line1)) BETWEEN 3 AND 200),
  address_line2 text CHECK (address_line2 IS NULL OR char_length(address_line2) <= 200),
  city text NOT NULL CHECK (char_length(btrim(city)) BETWEEN 2 AND 100),
  state text NOT NULL CHECK (char_length(btrim(state)) BETWEEN 2 AND 100),
  postal_code text NOT NULL CHECK (char_length(btrim(postal_code)) BETWEEN 3 AND 20),
  country text NOT NULL DEFAULT 'US' CHECK (char_length(btrim(country)) BETWEEN 2 AND 60),
  latitude numeric(9, 6) CHECK (latitude IS NULL OR (latitude BETWEEN -90 AND 90)),
  longitude numeric(9, 6) CHECK (longitude IS NULL OR (longitude BETWEEN -180 AND 180)),
  contact_phone text CHECK (contact_phone IS NULL OR contact_phone ~ '^\+?[0-9\s\-()]{7,20}$'),
  contact_email text CHECK (contact_email IS NULL OR contact_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  is_24_7 boolean NOT NULL DEFAULT true,
  min_age_months integer NOT NULL DEFAULT 0 CHECK (min_age_months >= 0 AND min_age_months <= 216),
  max_age_months integer NOT NULL DEFAULT 144 CHECK (max_age_months >= min_age_months AND max_age_months <= 216),
  total_capacity integer NOT NULL CHECK (total_capacity > 0 AND total_capacity <= 500),
  is_published boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2.6 caregivers
-- Staff members assigned to a daycare center.
-- Excludes private personal PII (SSN, home address, personal docs).
CREATE TABLE public.caregivers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  center_id uuid NOT NULL REFERENCES public.daycare_centers(id) ON DELETE CASCADE,
  display_name text NOT NULL CHECK (char_length(btrim(display_name)) BETWEEN 2 AND 100),
  title text NOT NULL DEFAULT 'Childcare Specialist' CHECK (char_length(btrim(title)) BETWEEN 2 AND 100),
  bio text CHECK (bio IS NULL OR char_length(bio) <= 800),
  years_experience smallint NOT NULL DEFAULT 0 CHECK (years_experience >= 0 AND years_experience <= 60),
  certifications text[] NOT NULL DEFAULT '{}',
  languages text[] NOT NULL DEFAULT ARRAY['English'],
  is_background_checked boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2.7 provider_documents
-- Private verification document metadata pointing to private Storage objects.
CREATE TABLE public.provider_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id uuid NOT NULL REFERENCES public.provider_profiles(id) ON DELETE CASCADE,
  center_id uuid REFERENCES public.daycare_centers(id) ON DELETE CASCADE,
  caregiver_id uuid REFERENCES public.caregivers(id) ON DELETE CASCADE,
  document_type public.document_type NOT NULL,
  storage_bucket text NOT NULL DEFAULT 'provider-documents' CHECK (storage_bucket = 'provider-documents'),
  storage_path text NOT NULL UNIQUE CHECK (char_length(btrim(storage_path)) BETWEEN 5 AND 500),
  original_filename text NOT NULL CHECK (char_length(btrim(original_filename)) BETWEEN 1 AND 255),
  mime_type text NOT NULL CHECK (mime_type IN ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  file_size_bytes integer NOT NULL CHECK (file_size_bytes > 0 AND file_size_bytes <= 10485760),
  verification_status public.verification_status NOT NULL DEFAULT 'pending',
  reviewed_by uuid REFERENCES public.admin_users(user_id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  reviewer_notes text CHECK (reviewer_notes IS NULL OR char_length(reviewer_notes) <= 500),
  expires_at date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2.8 pricing_plans
-- Hourly, daily, and monthly pricing plans per daycare center.
CREATE TABLE public.pricing_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  center_id uuid NOT NULL REFERENCES public.daycare_centers(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 100),
  billing_unit public.pricing_billing_unit NOT NULL,
  price_cents integer NOT NULL CHECK (price_cents > 0),
  currency char(3) NOT NULL DEFAULT 'USD' CHECK (currency ~ '^[A-Z]{3}$'),
  age_group text CHECK (age_group IS NULL OR age_group IN ('infant', 'toddler', 'preschool', 'school_age')),
  included_hours_per_month integer CHECK (included_hours_per_month IS NULL OR included_hours_per_month > 0),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_pricing_plans_monthly_hours
    CHECK (billing_unit = 'monthly' OR included_hours_per_month IS NULL)
);

-- 2.9 availability_slots
-- Bookable hourly or daily capacity windows at a daycare center.
CREATE TABLE public.availability_slots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  center_id uuid NOT NULL REFERENCES public.daycare_centers(id) ON DELETE CASCADE,
  slot_type public.slot_type NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  capacity integer NOT NULL CHECK (capacity > 0 AND capacity <= 500),
  booked_count integer NOT NULL DEFAULT 0 CHECK (booked_count >= 0 AND booked_count <= capacity),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_availability_slots_time_range CHECK (ends_at > starts_at),
  CONSTRAINT uq_availability_slots_window UNIQUE (center_id, slot_type, starts_at, ends_at)
);

-- 2.10 subscriptions
-- Monthly childcare subscriptions per child at a center.
-- Phase 1 starts as 'pending' with payment_status = 'unpaid_phase1' and
-- requires explicit provider/admin approval to transition to 'active'.
CREATE TABLE public.subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  child_id uuid NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  center_id uuid NOT NULL REFERENCES public.daycare_centers(id) ON DELETE CASCADE,
  pricing_plan_id uuid NOT NULL REFERENCES public.pricing_plans(id) ON DELETE RESTRICT,
  status public.subscription_status NOT NULL DEFAULT 'pending',
  payment_status public.phase1_payment_status NOT NULL DEFAULT 'unpaid_phase1',
  monthly_price_cents integer NOT NULL CHECK (monthly_price_cents > 0),
  currency char(3) NOT NULL DEFAULT 'USD' CHECK (currency ~ '^[A-Z]{3}$'),
  current_period_start timestamptz NOT NULL,
  current_period_end timestamptz NOT NULL,
  approved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  approved_at timestamptz,
  approval_notes text CHECK (approval_notes IS NULL OR char_length(approval_notes) <= 300),
  cancelled_at timestamptz,
  cancellation_reason text CHECK (cancellation_reason IS NULL OR char_length(cancellation_reason) <= 300),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_subscriptions_period CHECK (current_period_end > current_period_start),
  CONSTRAINT chk_subscriptions_pending_not_paid
    CHECK (status <> 'pending' OR (payment_status = 'unpaid_phase1' AND approved_by IS NULL AND approved_at IS NULL))
);

-- 2.11 bookings
-- Hourly, daily, and monthly-backed childcare bookings.
CREATE TABLE public.bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  child_id uuid NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  center_id uuid NOT NULL REFERENCES public.daycare_centers(id) ON DELETE CASCADE,
  slot_id uuid REFERENCES public.availability_slots(id) ON DELETE RESTRICT,
  pricing_plan_id uuid NOT NULL REFERENCES public.pricing_plans(id) ON DELETE RESTRICT,
  subscription_id uuid REFERENCES public.subscriptions(id) ON DELETE RESTRICT,
  booking_type public.booking_type NOT NULL,
  status public.booking_status NOT NULL DEFAULT 'requested',
  payment_status public.phase1_payment_status NOT NULL DEFAULT 'unpaid_phase1',
  post_completion_contact_authorized boolean NOT NULL DEFAULT false,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  total_price_cents integer NOT NULL CHECK (total_price_cents >= 0),
  currency char(3) NOT NULL DEFAULT 'USD' CHECK (currency ~ '^[A-Z]{3}$'),
  parent_notes text CHECK (parent_notes IS NULL OR char_length(parent_notes) <= 300),
  provider_notes text CHECK (provider_notes IS NULL OR char_length(provider_notes) <= 300),
  status_changed_at timestamptz NOT NULL DEFAULT now(),
  status_changed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_bookings_time_range CHECK (ends_at > starts_at),
  CONSTRAINT chk_bookings_type_refs CHECK (
    (booking_type IN ('hourly', 'daily') AND slot_id IS NOT NULL AND subscription_id IS NULL)
    OR
    (booking_type = 'monthly' AND subscription_id IS NOT NULL)
  ),
  CONSTRAINT chk_bookings_post_completion_auth
    CHECK (post_completion_contact_authorized = false OR status = 'completed')
);

-- 2.12 reviews
-- Verified parent reviews restricted to completed bookings (1 review per booking).
CREATE TABLE public.reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL UNIQUE REFERENCES public.bookings(id) ON DELETE CASCADE,
  parent_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  center_id uuid NOT NULL REFERENCES public.daycare_centers(id) ON DELETE CASCADE,
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text CHECK (comment IS NULL OR char_length(comment) <= 1500),
  is_published boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2.13 notifications
-- User-scoped notifications populated by system triggers or admins.
CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  type public.notification_type NOT NULL,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 140),
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 600),
  related_booking_id uuid REFERENCES public.bookings(id) ON DELETE SET NULL,
  related_center_id uuid REFERENCES public.daycare_centers(id) ON DELETE SET NULL,
  is_read boolean NOT NULL DEFAULT false,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 3. INDEXES
-- ----------------------------------------------------------------------------

CREATE INDEX idx_profiles_role ON public.profiles (role);

CREATE INDEX idx_children_parent_id ON public.children (parent_id);

CREATE INDEX idx_provider_profiles_verification_status
  ON public.provider_profiles (verification_status);

CREATE INDEX idx_daycare_centers_provider_id ON public.daycare_centers (provider_id);
CREATE INDEX idx_daycare_centers_published_city
  ON public.daycare_centers (is_published, city, state)
  WHERE is_published = true;

CREATE INDEX idx_caregivers_center_id ON public.caregivers (center_id);
CREATE INDEX idx_caregivers_active_center
  ON public.caregivers (center_id)
  WHERE is_active = true;

CREATE INDEX idx_provider_documents_provider_id ON public.provider_documents (provider_id);
CREATE INDEX idx_provider_documents_center_id ON public.provider_documents (center_id);
CREATE INDEX idx_provider_documents_caregiver_id ON public.provider_documents (caregiver_id);
CREATE INDEX idx_provider_documents_status ON public.provider_documents (verification_status);

CREATE INDEX idx_pricing_plans_center_id ON public.pricing_plans (center_id);
CREATE INDEX idx_pricing_plans_active_center
  ON public.pricing_plans (center_id, billing_unit)
  WHERE is_active = true;

CREATE INDEX idx_availability_slots_center_window
  ON public.availability_slots (center_id, slot_type, starts_at, ends_at)
  WHERE is_active = true;

CREATE INDEX idx_subscriptions_parent_id ON public.subscriptions (parent_id);
CREATE INDEX idx_subscriptions_child_id ON public.subscriptions (child_id);
CREATE INDEX idx_subscriptions_center_status ON public.subscriptions (center_id, status);
CREATE INDEX idx_subscriptions_active_window
  ON public.subscriptions (center_id, current_period_start, current_period_end)
  WHERE status = 'active';
CREATE INDEX idx_subscriptions_pricing_plan_id ON public.subscriptions (pricing_plan_id);
CREATE UNIQUE INDEX idx_subscriptions_one_open_per_child_center
  ON public.subscriptions (child_id, center_id)
  WHERE status IN ('pending', 'active', 'paused');

CREATE INDEX idx_bookings_parent_id ON public.bookings (parent_id, created_at DESC);
CREATE INDEX idx_bookings_center_status ON public.bookings (center_id, status, starts_at);
CREATE INDEX idx_bookings_center_dropin_capacity
  ON public.bookings (center_id, starts_at, ends_at)
  WHERE booking_type IN ('hourly', 'daily') AND status IN ('requested', 'accepted');
CREATE INDEX idx_bookings_child_status ON public.bookings (child_id, status, starts_at, ends_at);
CREATE INDEX idx_bookings_slot_id ON public.bookings (slot_id) WHERE slot_id IS NOT NULL;
CREATE INDEX idx_bookings_subscription_id ON public.bookings (subscription_id) WHERE subscription_id IS NOT NULL;

CREATE INDEX idx_reviews_center_published
  ON public.reviews (center_id, created_at DESC)
  WHERE is_published = true;
CREATE INDEX idx_reviews_parent_id ON public.reviews (parent_id);

CREATE INDEX idx_notifications_user_unread
  ON public.notifications (user_id, is_read, created_at DESC);
CREATE INDEX idx_notifications_related_booking
  ON public.notifications (related_booking_id)
  WHERE related_booking_id IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 4. SECURITY DEFINER HELPER FUNCTIONS (RLS-SAFE, PINNED search_path)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_users au
    WHERE au.user_id = (SELECT auth.uid())
      AND au.is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_provider_verified(p_provider_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.provider_profiles pp
    WHERE pp.id = p_provider_id
      AND pp.verification_status = 'approved'
  );
$$;

CREATE OR REPLACE FUNCTION public.owns_provider_profile(p_provider_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.provider_profiles pp
    WHERE pp.id = p_provider_id
      AND pp.user_id = (SELECT auth.uid())
  );
$$;

CREATE OR REPLACE FUNCTION public.owns_center(p_center_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.daycare_centers dc
    JOIN public.provider_profiles pp ON pp.id = dc.provider_id
    WHERE dc.id = p_center_id
      AND pp.user_id = (SELECT auth.uid())
  );
$$;

CREATE OR REPLACE FUNCTION public.is_center_publicly_visible(p_center_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.daycare_centers dc
    JOIN public.provider_profiles pp ON pp.id = dc.provider_id
    WHERE dc.id = p_center_id
      AND dc.is_published = true
      AND pp.verification_status = 'approved'
  );
$$;

CREATE OR REPLACE FUNCTION public.provider_has_active_child_booking(p_child_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.bookings b
    JOIN public.daycare_centers dc ON dc.id = b.center_id
    JOIN public.provider_profiles pp ON pp.id = dc.provider_id
    WHERE b.child_id = p_child_id
      AND b.status IN ('requested', 'accepted')
      AND pp.user_id = (SELECT auth.uid())
  );
$$;

CREATE OR REPLACE FUNCTION public.has_provider_profile()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.provider_profiles pp
    WHERE pp.user_id = (SELECT auth.uid())
  );
$$;

-- Unified peak physical occupancy across active monthly subscriptions AND
-- active/requested hourly & daily drop-in bookings for any point in [start, end).
-- Internal-only helper invoked under row-level FOR UPDATE center lock.
CREATE OR REPLACE FUNCTION public.get_center_peak_occupancy(
  p_center_id uuid,
  p_window_start timestamptz,
  p_window_end timestamptz
)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH candidate_points AS (
    SELECT p_window_start AS pt
    UNION
    SELECT s.current_period_start AS pt
    FROM public.subscriptions s
    WHERE s.center_id = p_center_id
      AND s.status = 'active'
      AND s.current_period_start >= p_window_start
      AND s.current_period_start < p_window_end
    UNION
    SELECT b.starts_at AS pt
    FROM public.bookings b
    WHERE b.center_id = p_center_id
      AND b.booking_type IN ('hourly', 'daily')
      AND b.status IN ('requested', 'accepted')
      AND b.starts_at >= p_window_start
      AND b.starts_at < p_window_end
  ),
  point_loads AS (
    SELECT
      cp.pt,
      (
        SELECT count(*)::integer
        FROM public.subscriptions s
        WHERE s.center_id = p_center_id
          AND s.status = 'active'
          AND s.current_period_start <= cp.pt
          AND cp.pt < s.current_period_end
      ) + (
        SELECT count(*)::integer
        FROM public.bookings b
        WHERE b.center_id = p_center_id
          AND b.booking_type IN ('hourly', 'daily')
          AND b.status IN ('requested', 'accepted')
          AND b.starts_at <= cp.pt
          AND cp.pt < b.ends_at
      ) AS total_occupied
    FROM candidate_points cp
  )
  SELECT COALESCE(MAX(total_occupied), 0)::integer
  FROM point_loads;
$$;

-- ----------------------------------------------------------------------------
-- 5. AUTH SIGNUP & INTEGRITY / BUSINESS-RULE TRIGGER FUNCTIONS
-- ----------------------------------------------------------------------------

-- 5.1 Auto-create profile on auth.users insert; NEVER assign admin role.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role public.user_role := 'parent';
  v_full_name text;
BEGIN
  IF COALESCE(NEW.raw_user_meta_data ->> 'intended_role', '') = 'provider' THEN
    v_role := 'provider';
  END IF;

  v_full_name := NULLIF(btrim(COALESCE(NEW.raw_user_meta_data ->> 'full_name', '')), '');
  IF v_full_name IS NULL THEN
    v_full_name := COALESCE(NULLIF(split_part(COALESCE(NEW.email, ''), '@', 1), ''), 'Little Steps User');
  END IF;
  v_full_name := left(v_full_name, 120);

  INSERT INTO public.profiles (id, role, full_name)
  VALUES (NEW.id, v_role, v_full_name)
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- 5.2 Prevent non-admin users from altering profiles.role or immutable id.
CREATE OR REPLACE FUNCTION public.guard_profile_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'profiles.id is immutable';
  END IF;

  IF pg_trigger_depth() = 1 AND (SELECT auth.uid()) IS NOT NULL AND NOT public.is_admin() THEN
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'Unauthorized: role cannot be changed directly';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- 5.3 Guard provider_profiles verification fields and sync published centers.
CREATE OR REPLACE FUNCTION public.guard_provider_profile_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_is_admin boolean := public.is_admin();
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF v_uid IS NOT NULL AND NOT v_is_admin THEN
      NEW.user_id := v_uid;
      NEW.verification_status := 'pending';
      NEW.verified_at := NULL;
      NEW.verified_by := NULL;
      NEW.rejection_reason := NULL;
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'provider_profiles.user_id is immutable';
  END IF;

  IF v_uid IS NOT NULL AND NOT v_is_admin THEN
    IF NEW.verification_status IS DISTINCT FROM OLD.verification_status
       OR NEW.verified_at IS DISTINCT FROM OLD.verified_at
       OR NEW.verified_by IS DISTINCT FROM OLD.verified_by
       OR NEW.rejection_reason IS DISTINCT FROM OLD.rejection_reason THEN
      RAISE EXCEPTION 'Unauthorized: only administrators can modify verification status';
    END IF;
  END IF;

  IF NEW.verification_status IS DISTINCT FROM OLD.verification_status THEN
    IF NEW.verification_status = 'approved' THEN
      NEW.verified_at := COALESCE(NEW.verified_at, now());
      NEW.verified_by := COALESCE(NEW.verified_by, v_uid);
      NEW.rejection_reason := NULL;
      UPDATE public.profiles SET role = 'provider' WHERE id = NEW.user_id AND role <> 'provider';
    ELSE
      UPDATE public.daycare_centers
      SET is_published = false
      WHERE provider_id = NEW.id
        AND is_published = true;

      IF NEW.verification_status IN ('pending', 'under_review') THEN
        NEW.verified_at := NULL;
        NEW.verified_by := NULL;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_provider_verification_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.verification_status IS DISTINCT FROM OLD.verification_status THEN
    IF NEW.verification_status = 'approved' THEN
      INSERT INTO public.notifications (user_id, type, title, body)
      VALUES (
        NEW.user_id,
        'provider_verified',
        'Provider verification approved',
        'Your organization has been verified. You may now publish daycare centers.'
      );
    ELSIF NEW.verification_status IN ('rejected', 'suspended') THEN
      INSERT INTO public.notifications (user_id, type, title, body)
      VALUES (
        NEW.user_id,
        'provider_rejected',
        'Provider verification update',
        CASE
          WHEN NEW.verification_status = 'rejected' THEN 'Your provider verification requires updates before publishing.'
          ELSE 'Your provider verification has been suspended and published centers were unpublished.'
        END
      );
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- 5.4 Require verified provider before publishing any daycare center and lock capacity decreases.
CREATE OR REPLACE FUNCTION public.guard_daycare_center_publish()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_peak_occupancy integer;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.provider_id IS DISTINCT FROM OLD.provider_id THEN
    RAISE EXCEPTION 'daycare_centers.provider_id is immutable';
  END IF;

  IF NEW.is_published = true AND NOT public.is_provider_verified(NEW.provider_id) THEN
    RAISE EXCEPTION 'Provider must be verified by an administrator before publishing a daycare center';
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.total_capacity < OLD.total_capacity THEN
    IF EXISTS (
      SELECT 1 FROM public.availability_slots s
      WHERE s.center_id = NEW.id AND s.capacity > NEW.total_capacity
    ) THEN
      RAISE EXCEPTION 'Cannot lower total_capacity below an existing availability slot capacity';
    END IF;

    v_peak_occupancy := public.get_center_peak_occupancy(
      NEW.id,
      now(),
      now() + interval '10 years'
    );
    IF NEW.total_capacity < v_peak_occupancy THEN
      RAISE EXCEPTION 'Cannot lower total_capacity (%) below current peak reserved occupancy (%)', NEW.total_capacity, v_peak_occupancy;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- 5.5 Guard caregiver background-checked verification flag.
CREATE OR REPLACE FUNCTION public.guard_caregiver_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_is_admin boolean := public.is_admin();
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.center_id IS DISTINCT FROM OLD.center_id THEN
    RAISE EXCEPTION 'caregivers.center_id is immutable';
  END IF;

  IF v_uid IS NOT NULL AND NOT v_is_admin THEN
    IF TG_OP = 'INSERT' THEN
      NEW.is_background_checked := false;
    ELSIF NEW.is_background_checked IS DISTINCT FROM OLD.is_background_checked THEN
      RAISE EXCEPTION 'Unauthorized: only administrators can modify caregiver background check status';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- 5.6 Guard provider_documents ownership, folder scoping, and review metadata.
CREATE OR REPLACE FUNCTION public.guard_provider_document_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_is_admin boolean := public.is_admin();
  v_provider_user_id uuid;
BEGIN
  SELECT pp.user_id INTO v_provider_user_id
  FROM public.provider_profiles pp
  WHERE pp.id = NEW.provider_id;

  IF v_provider_user_id IS NULL THEN
    RAISE EXCEPTION 'Referenced provider profile does not exist';
  END IF;

  IF NEW.center_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.daycare_centers dc
      WHERE dc.id = NEW.center_id AND dc.provider_id = NEW.provider_id
    ) THEN
      RAISE EXCEPTION 'Document center_id does not belong to provider_id';
    END IF;
  END IF;

  IF NEW.caregiver_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.caregivers cg
      JOIN public.daycare_centers dc ON dc.id = cg.center_id
      WHERE cg.id = NEW.caregiver_id AND dc.provider_id = NEW.provider_id
    ) THEN
      RAISE EXCEPTION 'Document caregiver_id does not belong to provider_id';
    END IF;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF v_uid IS NOT NULL AND NOT v_is_admin THEN
      IF NEW.storage_path NOT LIKE (v_uid::text || '/%') THEN
        RAISE EXCEPTION 'storage_path must be scoped under the authenticated provider user prefix';
      END IF;
      NEW.verification_status := 'pending';
      NEW.reviewed_by := NULL;
      NEW.reviewed_at := NULL;
      NEW.reviewer_notes := NULL;
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.provider_id IS DISTINCT FROM OLD.provider_id
     OR NEW.storage_bucket IS DISTINCT FROM OLD.storage_bucket
     OR NEW.storage_path IS DISTINCT FROM OLD.storage_path THEN
    RAISE EXCEPTION 'Document ownership and storage path are immutable';
  END IF;

  IF v_uid IS NOT NULL AND NOT v_is_admin THEN
    IF NEW.verification_status IS DISTINCT FROM OLD.verification_status
       OR NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by
       OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at
       OR NEW.reviewer_notes IS DISTINCT FROM OLD.reviewer_notes THEN
      RAISE EXCEPTION 'Unauthorized: only administrators can review verification documents';
    END IF;
  END IF;

  IF NEW.verification_status IS DISTINCT FROM OLD.verification_status THEN
    IF NEW.verification_status IN ('approved', 'rejected', 'suspended') THEN
      NEW.reviewed_by := COALESCE(NEW.reviewed_by, v_uid);
      NEW.reviewed_at := COALESCE(NEW.reviewed_at, now());
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_document_reviewed()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_provider_user_id uuid;
BEGIN
  IF NEW.verification_status IS DISTINCT FROM OLD.verification_status
     AND NEW.verification_status IN ('approved', 'rejected', 'suspended') THEN
    SELECT pp.user_id INTO v_provider_user_id
    FROM public.provider_profiles pp
    WHERE pp.id = NEW.provider_id;

    IF v_provider_user_id IS NOT NULL THEN
      INSERT INTO public.notifications (user_id, type, title, body, related_center_id)
      VALUES (
        v_provider_user_id,
        'document_reviewed',
        'Verification document reviewed',
        format('Document "%s" status updated to %s.', NEW.original_filename, NEW.verification_status),
        NEW.center_id
      );
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- 5.7 Guard availability_slots capacity bounds and direct booked_count tampering.
CREATE OR REPLACE FUNCTION public.guard_availability_slot_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_center_capacity integer;
  v_uid uuid := (SELECT auth.uid());
BEGIN
  SELECT dc.total_capacity INTO v_center_capacity
  FROM public.daycare_centers dc
  WHERE dc.id = NEW.center_id;

  IF v_center_capacity IS NULL THEN
    RAISE EXCEPTION 'Referenced daycare center does not exist';
  END IF;

  IF NEW.capacity > v_center_capacity THEN
    RAISE EXCEPTION 'Slot capacity (%) cannot exceed center total capacity (%)', NEW.capacity, v_center_capacity;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF pg_trigger_depth() = 1 AND v_uid IS NOT NULL AND NOT public.is_admin() THEN
      NEW.booked_count := 0;
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.center_id IS DISTINCT FROM OLD.center_id THEN
    RAISE EXCEPTION 'availability_slots.center_id is immutable';
  END IF;

  IF NEW.booked_count IS DISTINCT FROM OLD.booked_count
     AND pg_trigger_depth() = 1
     AND v_uid IS NOT NULL
     AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: booked_count is managed exclusively by transactional booking workflows';
  END IF;

  IF NEW.capacity < NEW.booked_count THEN
    RAISE EXCEPTION 'Slot capacity (%) cannot be reduced below current booked_count (%)', NEW.capacity, NEW.booked_count;
  END IF;

  RETURN NEW;
END;
$$;

-- 5.8 Guard monthly subscriptions: Phase 1 pending/approval workflow, unified capacity, state machine.
CREATE OR REPLACE FUNCTION public.guard_subscription_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_is_admin boolean := public.is_admin();
  v_child_parent uuid;
  v_child_age_group text;
  v_center_capacity integer;
  v_center_published boolean;
  v_provider_status public.verification_status;
  v_plan public.pricing_plans%ROWTYPE;
  v_peak_occupancy integer;
  v_is_parent boolean;
  v_is_provider boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF v_uid IS NOT NULL AND NOT v_is_admin THEN
      NEW.parent_id := v_uid;
      NEW.status := 'pending';
      NEW.payment_status := 'unpaid_phase1';
      NEW.approved_by := NULL;
      NEW.approved_at := NULL;
      NEW.approval_notes := NULL;
      NEW.cancelled_at := NULL;
    END IF;

    -- Lock hierarchy: daycare_centers -> children
    SELECT dc.total_capacity, dc.is_published, pp.verification_status
    INTO v_center_capacity, v_center_published, v_provider_status
    FROM public.daycare_centers dc
    JOIN public.provider_profiles pp ON pp.id = dc.provider_id
    WHERE dc.id = NEW.center_id
    FOR UPDATE OF dc;

    IF v_center_capacity IS NULL THEN
      RAISE EXCEPTION 'Daycare center not found';
    END IF;

    IF NOT v_center_published OR v_provider_status <> 'approved' THEN
      RAISE EXCEPTION 'Cannot subscribe to an unpublished or unverified daycare center';
    END IF;

    SELECT c.parent_id, c.age_group
    INTO v_child_parent, v_child_age_group
    FROM public.children c
    WHERE c.id = NEW.child_id
    FOR UPDATE;

    IF v_child_parent IS NULL OR v_child_parent <> NEW.parent_id THEN
      RAISE EXCEPTION 'Child record not found or not owned by parent';
    END IF;

    SELECT * INTO v_plan
    FROM public.pricing_plans pl
    WHERE pl.id = NEW.pricing_plan_id
      AND pl.center_id = NEW.center_id
      AND pl.is_active = true;

    IF v_plan.id IS NULL OR v_plan.billing_unit <> 'monthly' THEN
      RAISE EXCEPTION 'Selected pricing plan is not an active monthly plan for this center';
    END IF;

    IF v_plan.age_group IS NOT NULL AND v_plan.age_group <> v_child_age_group THEN
      RAISE EXCEPTION 'Child age group (%) does not match pricing plan age group (%)', v_child_age_group, v_plan.age_group;
    END IF;

    -- Verify unified capacity is available right now (pending requests do not consume capacity yet).
    v_peak_occupancy := public.get_center_peak_occupancy(
      NEW.center_id,
      NEW.current_period_start,
      NEW.current_period_end
    );

    IF (v_peak_occupancy + 1) > v_center_capacity THEN
      RAISE EXCEPTION 'Center has reached unified physical capacity (%) for the requested subscription period', v_center_capacity;
    END IF;

    NEW.monthly_price_cents := v_plan.price_cents;
    NEW.currency := v_plan.currency;

    RETURN NEW;
  END IF;

  -- UPDATE path
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.parent_id IS DISTINCT FROM OLD.parent_id
     OR NEW.child_id IS DISTINCT FROM OLD.child_id
     OR NEW.center_id IS DISTINCT FROM OLD.center_id
     OR NEW.pricing_plan_id IS DISTINCT FROM OLD.pricing_plan_id
     OR NEW.monthly_price_cents IS DISTINCT FROM OLD.monthly_price_cents
     OR NEW.currency IS DISTINCT FROM OLD.currency
     OR NEW.current_period_start IS DISTINCT FROM OLD.current_period_start
     OR NEW.current_period_end IS DISTINCT FROM OLD.current_period_end
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Core subscription attributes cannot be modified after creation';
  END IF;

  v_is_parent := (v_uid = OLD.parent_id);
  v_is_provider := public.owns_center(OLD.center_id);

  IF v_uid IS NOT NULL AND NOT v_is_admin THEN
    IF NEW.payment_status IS DISTINCT FROM OLD.payment_status AND NOT v_is_provider THEN
      RAISE EXCEPTION 'Unauthorized: only center provider or administrator can update offline payment status';
    END IF;
    IF NEW.approval_notes IS DISTINCT FROM OLD.approval_notes AND NOT v_is_provider THEN
      RAISE EXCEPTION 'Unauthorized: only center provider or administrator can edit approval_notes';
    END IF;
    IF NEW.approved_by IS DISTINCT FROM OLD.approved_by OR NEW.approved_at IS DISTINCT FROM OLD.approved_at THEN
      RAISE EXCEPTION 'approved_by and approved_at are managed automatically on approval';
    END IF;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF OLD.status IN ('cancelled', 'expired') AND NOT v_is_admin THEN
      RAISE EXCEPTION 'Terminal subscription status (%) cannot transition', OLD.status;
    END IF;

    IF NEW.status = 'active' THEN
      IF v_uid IS NOT NULL AND NOT ((v_is_provider AND NOT v_is_parent) OR v_is_admin) THEN
        RAISE EXCEPTION 'Unauthorized: only the center provider or an administrator can activate a subscription';
      END IF;
      IF OLD.status NOT IN ('pending', 'paused') THEN
        RAISE EXCEPTION 'Cannot activate subscription from status %', OLD.status;
      END IF;

      -- Lock daycare_centers and verify unified physical capacity (active subs + drop-in bookings).
      SELECT dc.total_capacity INTO v_center_capacity
      FROM public.daycare_centers dc
      WHERE dc.id = OLD.center_id
      FOR UPDATE;

      v_peak_occupancy := public.get_center_peak_occupancy(
        OLD.center_id,
        OLD.current_period_start,
        OLD.current_period_end
      );

      IF (v_peak_occupancy + 1) > v_center_capacity THEN
        RAISE EXCEPTION 'Cannot activate subscription: unified physical capacity (%) would be exceeded by existing bookings/subscriptions', v_center_capacity;
      END IF;

      IF OLD.status = 'pending' THEN
        NEW.approved_by := COALESCE(v_uid, NEW.approved_by);
        NEW.approved_at := COALESCE(NEW.approved_at, now());
      END IF;
    ELSIF NEW.status = 'paused' THEN
      IF v_uid IS NOT NULL AND NOT (v_is_provider OR v_is_admin) THEN
        RAISE EXCEPTION 'Unauthorized: only provider or administrator can pause a subscription';
      END IF;
      IF OLD.status <> 'active' THEN
        RAISE EXCEPTION 'Subscription can only be paused when active';
      END IF;
    ELSIF NEW.status = 'cancelled' THEN
      IF v_uid IS NOT NULL AND NOT (v_is_parent OR v_is_provider OR v_is_admin) THEN
        RAISE EXCEPTION 'Unauthorized cancellation';
      END IF;
      NEW.cancelled_at := COALESCE(NEW.cancelled_at, now());
    ELSIF NEW.status = 'expired' THEN
      IF v_uid IS NOT NULL AND NOT (v_is_provider OR v_is_admin) THEN
        RAISE EXCEPTION 'Unauthorized expiration';
      END IF;
    ELSE
      RAISE EXCEPTION 'Invalid subscription transition from % to %', OLD.status, NEW.status;
    END IF;
  END IF;

  -- Pending subscriptions must never appear offline-settled before approval.
  IF NEW.status = 'pending' AND NEW.payment_status <> 'unpaid_phase1' THEN
    RAISE EXCEPTION 'Pending subscriptions cannot be marked settled prior to approval';
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_subscription_events()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_provider_user_id uuid;
  v_center_name text;
BEGIN
  SELECT pp.user_id, dc.name
  INTO v_provider_user_id, v_center_name
  FROM public.daycare_centers dc
  JOIN public.provider_profiles pp ON pp.id = dc.provider_id
  WHERE dc.id = NEW.center_id;

  IF TG_OP = 'INSERT' AND v_provider_user_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, type, title, body, related_center_id)
    VALUES (
      v_provider_user_id,
      'subscription_created',
      'New monthly subscription request',
      format('A parent requested a monthly childcare subscription at %s awaiting approval.', v_center_name),
      NEW.center_id
    );
  ELSIF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
    -- Cancel future requested/accepted monthly bookings when a subscription leaves active state.
    IF OLD.status = 'active' AND NEW.status IN ('paused', 'cancelled', 'expired') THEN
      UPDATE public.bookings
      SET status = 'cancelled',
          provider_notes = COALESCE(provider_notes, 'Subscription is no longer active')
      WHERE subscription_id = NEW.id
        AND status IN ('requested', 'accepted')
        AND starts_at > now();
    END IF;

    INSERT INTO public.notifications (user_id, type, title, body, related_center_id)
    VALUES (
      NEW.parent_id,
      'subscription_updated',
      'Monthly subscription updated',
      format('Your monthly subscription at %s is now %s.', v_center_name, NEW.status),
      NEW.center_id
    );
  END IF;

  RETURN NEW;
END;
$$;

-- 5.9 Transactional booking validation, deterministic locking, and unified capacity management.
CREATE OR REPLACE FUNCTION public.handle_booking_insert_and_capacity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_is_admin boolean := public.is_admin();
  v_center_capacity integer;
  v_center_published boolean;
  v_provider_status public.verification_status;
  v_child_parent uuid;
  v_child_age_group text;
  v_plan public.pricing_plans%ROWTYPE;
  v_slot public.availability_slots%ROWTYPE;
  v_sub public.subscriptions%ROWTYPE;
  v_peak_occupancy integer;
  v_used_monthly_hours numeric;
  v_new_booking_hours numeric;
  v_units integer;
BEGIN
  IF v_uid IS NOT NULL AND NOT v_is_admin THEN
    NEW.parent_id := v_uid;
    NEW.status := 'requested';
    NEW.payment_status := 'unpaid_phase1';
    NEW.post_completion_contact_authorized := false;
    NEW.provider_notes := NULL;
  END IF;

  -- Strict deterministic lock order:
  -- 1. daycare_centers -> 2. subscriptions (if monthly) -> 3. children -> 4. availability_slots
  SELECT dc.total_capacity, dc.is_published, pp.verification_status
  INTO v_center_capacity, v_center_published, v_provider_status
  FROM public.daycare_centers dc
  JOIN public.provider_profiles pp ON pp.id = dc.provider_id
  WHERE dc.id = NEW.center_id
  FOR UPDATE OF dc;

  IF v_center_capacity IS NULL THEN
    RAISE EXCEPTION 'Daycare center not found';
  END IF;

  IF NOT v_center_published OR v_provider_status <> 'approved' THEN
    RAISE EXCEPTION 'Bookings are only allowed at published, verified daycare centers';
  END IF;

  IF NEW.booking_type = 'monthly' THEN
    IF NEW.subscription_id IS NULL THEN
      RAISE EXCEPTION 'Monthly bookings require an active subscription';
    END IF;

    SELECT * INTO v_sub
    FROM public.subscriptions sub
    WHERE sub.id = NEW.subscription_id
    FOR UPDATE;

    IF v_sub.id IS NULL
       OR v_sub.parent_id <> NEW.parent_id
       OR v_sub.child_id <> NEW.child_id
       OR v_sub.center_id <> NEW.center_id
       OR v_sub.pricing_plan_id <> NEW.pricing_plan_id THEN
      RAISE EXCEPTION 'Subscription does not match parent, child, center, or pricing plan';
    END IF;

    IF v_sub.status <> 'active' THEN
      RAISE EXCEPTION 'Subscription must be active to create monthly bookings';
    END IF;
  END IF;

  SELECT c.parent_id, c.age_group
  INTO v_child_parent, v_child_age_group
  FROM public.children c
  WHERE c.id = NEW.child_id
  FOR UPDATE;

  IF v_child_parent IS NULL OR v_child_parent <> NEW.parent_id THEN
    RAISE EXCEPTION 'Child record not found or not owned by parent';
  END IF;

  SELECT * INTO v_plan
  FROM public.pricing_plans pl
  WHERE pl.id = NEW.pricing_plan_id
    AND pl.center_id = NEW.center_id
    AND pl.is_active = true;

  IF v_plan.id IS NULL THEN
    RAISE EXCEPTION 'Active pricing plan not found for this center';
  END IF;

  IF v_plan.billing_unit::text <> NEW.booking_type::text THEN
    RAISE EXCEPTION 'Pricing plan billing unit (%) does not match booking type (%)', v_plan.billing_unit, NEW.booking_type;
  END IF;

  IF v_plan.age_group IS NOT NULL AND v_plan.age_group <> v_child_age_group THEN
    RAISE EXCEPTION 'Child age group (%) does not match pricing plan age group (%)', v_child_age_group, v_plan.age_group;
  END IF;

  IF NEW.booking_type IN ('hourly', 'daily') THEN
    IF NEW.slot_id IS NULL OR NEW.subscription_id IS NOT NULL THEN
      RAISE EXCEPTION 'Hourly and daily bookings require an availability slot and no subscription';
    END IF;

    SELECT * INTO v_slot
    FROM public.availability_slots s
    WHERE s.id = NEW.slot_id
      AND s.center_id = NEW.center_id
    FOR UPDATE;

    IF v_slot.id IS NULL OR NOT v_slot.is_active THEN
      RAISE EXCEPTION 'Availability slot is missing or inactive for this center';
    END IF;

    IF v_slot.slot_type::text <> NEW.booking_type::text THEN
      RAISE EXCEPTION 'Availability slot type (%) does not match booking type (%)', v_slot.slot_type, NEW.booking_type;
    END IF;

    IF v_slot.starts_at <= now() THEN
      RAISE EXCEPTION 'Cannot book an availability slot that has already started';
    END IF;

    IF v_slot.booked_count >= v_slot.capacity THEN
      RAISE EXCEPTION 'Availability slot is at full capacity';
    END IF;

    NEW.starts_at := v_slot.starts_at;
    NEW.ends_at := v_slot.ends_at;
    NEW.currency := v_plan.currency;

    -- Unified physical capacity check: active monthly subscriptions + overlapping drop-ins + 1 <= total_capacity
    v_peak_occupancy := public.get_center_peak_occupancy(
      NEW.center_id,
      NEW.starts_at,
      NEW.ends_at
    );

    IF (v_peak_occupancy + 1) > v_center_capacity THEN
      RAISE EXCEPTION 'Center physical capacity (%) reached when combining active subscriptions and drop-in bookings', v_center_capacity;
    END IF;

    IF NEW.booking_type = 'hourly' THEN
      v_units := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (NEW.ends_at - NEW.starts_at)) / 3600.0)::integer);
    ELSE
      v_units := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (NEW.ends_at - NEW.starts_at)) / 86400.0)::integer);
    END IF;
    NEW.total_price_cents := v_units * v_plan.price_cents;

  ELSE
    -- Monthly booking covered by an active monthly subscription (already counts 1 seat in unified occupancy)
    IF NEW.slot_id IS NOT NULL THEN
      SELECT * INTO v_slot
      FROM public.availability_slots s
      WHERE s.id = NEW.slot_id
        AND s.center_id = NEW.center_id
      FOR UPDATE;

      IF v_slot.id IS NULL OR NOT v_slot.is_active THEN
        RAISE EXCEPTION 'Availability slot is missing or inactive for this center';
      END IF;

      IF v_slot.starts_at <= now() THEN
        RAISE EXCEPTION 'Cannot book an availability slot that has already started';
      END IF;

      IF v_slot.starts_at < v_sub.current_period_start OR v_slot.ends_at > v_sub.current_period_end THEN
        RAISE EXCEPTION 'Slot window falls outside the active subscription period';
      END IF;

      IF v_slot.booked_count >= v_slot.capacity THEN
        RAISE EXCEPTION 'Availability slot is at full capacity';
      END IF;

      NEW.starts_at := v_slot.starts_at;
      NEW.ends_at := v_slot.ends_at;
    ELSE
      IF NEW.starts_at < v_sub.current_period_start OR NEW.ends_at > v_sub.current_period_end THEN
        RAISE EXCEPTION 'Booking window falls outside the active subscription period';
      END IF;

      IF NEW.starts_at <= now() THEN
        RAISE EXCEPTION 'Booking start time must be in the future';
      END IF;
    END IF;

    -- Confirm overall center occupancy invariant still holds
    v_peak_occupancy := public.get_center_peak_occupancy(
      NEW.center_id,
      NEW.starts_at,
      NEW.ends_at
    );
    IF v_peak_occupancy > v_center_capacity THEN
      RAISE EXCEPTION 'Center physical capacity (%) exceeded for the selected period', v_center_capacity;
    END IF;

    IF v_plan.included_hours_per_month IS NOT NULL THEN
      SELECT COALESCE(
        SUM(EXTRACT(EPOCH FROM (b.ends_at - b.starts_at)) / 3600.0),
        0
      )
      INTO v_used_monthly_hours
      FROM public.bookings b
      WHERE b.subscription_id = NEW.subscription_id
        AND b.status IN ('requested', 'accepted', 'completed')
        AND b.starts_at >= v_sub.current_period_start
        AND b.ends_at <= v_sub.current_period_end;

      v_new_booking_hours := EXTRACT(EPOCH FROM (NEW.ends_at - NEW.starts_at)) / 3600.0;

      IF (v_used_monthly_hours + v_new_booking_hours) > v_plan.included_hours_per_month THEN
        RAISE EXCEPTION 'Monthly subscription included hours (%) exceeded', v_plan.included_hours_per_month;
      END IF;
    END IF;

    NEW.currency := v_plan.currency;
    NEW.total_price_cents := 0;
  END IF;

  -- Prevent double-booking the same child across overlapping time windows.
  IF EXISTS (
    SELECT 1
    FROM public.bookings b
    WHERE b.child_id = NEW.child_id
      AND b.status IN ('requested', 'accepted')
      AND tstzrange(b.starts_at, b.ends_at, '[)') && tstzrange(NEW.starts_at, NEW.ends_at, '[)')
  ) THEN
    RAISE EXCEPTION 'Child already has an active or requested booking during this time window';
  END IF;

  -- Reserve slot seat atomically once all checks succeed.
  IF NEW.slot_id IS NOT NULL THEN
    UPDATE public.availability_slots
    SET booked_count = booked_count + 1
    WHERE id = NEW.slot_id;
  END IF;

  NEW.status_changed_at := now();
  NEW.status_changed_by := COALESCE(v_uid, NEW.parent_id);

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.handle_booking_update_and_capacity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_is_admin boolean := public.is_admin();
  v_is_parent boolean := (v_uid = OLD.parent_id);
  v_is_provider boolean := public.owns_center(OLD.center_id);
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.parent_id IS DISTINCT FROM OLD.parent_id
     OR NEW.child_id IS DISTINCT FROM OLD.child_id
     OR NEW.center_id IS DISTINCT FROM OLD.center_id
     OR NEW.slot_id IS DISTINCT FROM OLD.slot_id
     OR NEW.pricing_plan_id IS DISTINCT FROM OLD.pricing_plan_id
     OR NEW.subscription_id IS DISTINCT FROM OLD.subscription_id
     OR NEW.booking_type IS DISTINCT FROM OLD.booking_type
     OR NEW.starts_at IS DISTINCT FROM OLD.starts_at
     OR NEW.ends_at IS DISTINCT FROM OLD.ends_at
     OR NEW.total_price_cents IS DISTINCT FROM OLD.total_price_cents
     OR NEW.currency IS DISTINCT FROM OLD.currency
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Core booking attributes are immutable after creation';
  END IF;

  IF pg_trigger_depth() = 1 AND v_uid IS NOT NULL AND NOT v_is_admin THEN
    IF NEW.parent_notes IS DISTINCT FROM OLD.parent_notes AND NOT v_is_parent THEN
      RAISE EXCEPTION 'Unauthorized: only the parent can edit parent_notes';
    END IF;
    IF NEW.provider_notes IS DISTINCT FROM OLD.provider_notes AND NOT v_is_provider THEN
      RAISE EXCEPTION 'Unauthorized: only the center provider can edit provider_notes';
    END IF;
    IF NEW.post_completion_contact_authorized IS DISTINCT FROM OLD.post_completion_contact_authorized AND NOT v_is_parent THEN
      RAISE EXCEPTION 'Unauthorized: only the parent or administrator can update completed-booking contact authorization';
    END IF;
    IF NEW.payment_status IS DISTINCT FROM OLD.payment_status AND NOT v_is_provider THEN
      RAISE EXCEPTION 'Unauthorized: only the center provider or administrator can update offline payment status';
    END IF;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF OLD.status IN ('rejected', 'cancelled', 'completed') THEN
      RAISE EXCEPTION 'Booking in terminal status (%) cannot transition', OLD.status;
    END IF;

    IF OLD.status = 'requested' THEN
      IF NEW.status = 'cancelled' THEN
        IF v_uid IS NOT NULL AND NOT (v_is_parent OR v_is_admin OR pg_trigger_depth() > 1) THEN
          RAISE EXCEPTION 'Unauthorized: only parent or admin can cancel a requested booking';
        END IF;
      ELSIF NEW.status IN ('accepted', 'rejected') THEN
        IF v_uid IS NOT NULL AND NOT ((v_is_provider AND NOT v_is_parent) OR v_is_admin) THEN
          RAISE EXCEPTION 'Unauthorized: only the center provider or admin can accept or reject a booking';
        END IF;
      ELSE
        RAISE EXCEPTION 'Invalid booking transition from requested to %', NEW.status;
      END IF;
    ELSIF OLD.status = 'accepted' THEN
      IF NEW.status = 'cancelled' THEN
        IF v_uid IS NOT NULL AND NOT (v_is_parent OR v_is_provider OR v_is_admin OR pg_trigger_depth() > 1) THEN
          RAISE EXCEPTION 'Unauthorized cancellation';
        END IF;
      ELSIF NEW.status = 'completed' THEN
        IF v_uid IS NOT NULL AND NOT (v_is_provider OR v_is_admin) THEN
          RAISE EXCEPTION 'Unauthorized: only provider or admin can mark a booking completed';
        END IF;
      ELSE
        RAISE EXCEPTION 'Invalid booking transition from accepted to %', NEW.status;
      END IF;
    END IF;

    -- Release reserved slot seat when booking is rejected or cancelled.
    IF OLD.slot_id IS NOT NULL
       AND OLD.status IN ('requested', 'accepted')
       AND NEW.status IN ('rejected', 'cancelled') THEN
      PERFORM 1 FROM public.availability_slots WHERE id = OLD.slot_id FOR UPDATE;
      UPDATE public.availability_slots
      SET booked_count = GREATEST(booked_count - 1, 0)
      WHERE id = OLD.slot_id;
    END IF;

    NEW.status_changed_at := now();
    NEW.status_changed_by := COALESCE(v_uid, NEW.status_changed_by);
  END IF;

  IF NEW.status = 'requested' AND NEW.payment_status <> 'unpaid_phase1' THEN
    RAISE EXCEPTION 'Requested bookings cannot be marked settled prior to acceptance';
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.handle_booking_delete_capacity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF OLD.slot_id IS NOT NULL AND OLD.status IN ('requested', 'accepted') THEN
    PERFORM 1 FROM public.availability_slots WHERE id = OLD.slot_id FOR UPDATE;
    UPDATE public.availability_slots
    SET booked_count = GREATEST(booked_count - 1, 0)
    WHERE id = OLD.slot_id;
  END IF;
  RETURN OLD;
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_booking_events()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_provider_user_id uuid;
  v_center_name text;
  v_notif_type public.notification_type;
BEGIN
  SELECT pp.user_id, dc.name
  INTO v_provider_user_id, v_center_name
  FROM public.daycare_centers dc
  JOIN public.provider_profiles pp ON pp.id = dc.provider_id
  WHERE dc.id = NEW.center_id;

  IF TG_OP = 'INSERT' THEN
    IF v_provider_user_id IS NOT NULL THEN
      INSERT INTO public.notifications (user_id, type, title, body, related_booking_id, related_center_id)
      VALUES (
        v_provider_user_id,
        'booking_requested',
        'New booking request',
        format('A parent requested a %s booking at %s.', NEW.booking_type, v_center_name),
        NEW.id,
        NEW.center_id
      );
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    v_notif_type := CASE NEW.status
      WHEN 'accepted' THEN 'booking_accepted'
      WHEN 'rejected' THEN 'booking_rejected'
      WHEN 'cancelled' THEN 'booking_cancelled'
      WHEN 'completed' THEN 'booking_completed'
      ELSE 'system'
    END;

    IF NEW.status = 'cancelled' AND NEW.status_changed_by = NEW.parent_id THEN
      IF v_provider_user_id IS NOT NULL THEN
        INSERT INTO public.notifications (user_id, type, title, body, related_booking_id, related_center_id)
        VALUES (
          v_provider_user_id,
          'booking_cancelled',
          'Booking cancelled by parent',
          format('A booking at %s was cancelled by the parent.', v_center_name),
          NEW.id,
          NEW.center_id
        );
      END IF;
    ELSE
      INSERT INTO public.notifications (user_id, type, title, body, related_booking_id, related_center_id)
      VALUES (
        NEW.parent_id,
        v_notif_type,
        format('Booking %s', NEW.status),
        format('Your booking at %s is now %s.', v_center_name, NEW.status),
        NEW.id,
        NEW.center_id
      );
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- 5.10 Guard reviews: only completed booking owners can create reviews.
CREATE OR REPLACE FUNCTION public.guard_review_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_is_admin boolean := public.is_admin();
  v_booking public.bookings%ROWTYPE;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF v_uid IS NOT NULL AND NOT v_is_admin THEN
      NEW.parent_id := v_uid;
      NEW.is_published := true;
    END IF;

    SELECT * INTO v_booking
    FROM public.bookings b
    WHERE b.id = NEW.booking_id;

    IF v_booking.id IS NULL
       OR v_booking.parent_id <> NEW.parent_id
       OR v_booking.center_id <> NEW.center_id
       OR v_booking.status <> 'completed' THEN
      RAISE EXCEPTION 'Reviews require a completed booking owned by the reviewing parent at the target center';
    END IF;

    RETURN NEW;
  END IF;

  IF NEW.booking_id IS DISTINCT FROM OLD.booking_id
     OR NEW.parent_id IS DISTINCT FROM OLD.parent_id
     OR NEW.center_id IS DISTINCT FROM OLD.center_id THEN
    RAISE EXCEPTION 'Review references (booking_id, parent_id, center_id) are immutable';
  END IF;

  IF v_uid IS NOT NULL AND NOT v_is_admin THEN
    IF OLD.is_published = false AND NEW.is_published = true THEN
      RAISE EXCEPTION 'Unauthorized: moderated reviews can only be republished by an administrator';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_review_received()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_provider_user_id uuid;
  v_center_name text;
BEGIN
  SELECT pp.user_id, dc.name
  INTO v_provider_user_id, v_center_name
  FROM public.daycare_centers dc
  JOIN public.provider_profiles pp ON pp.id = dc.provider_id
  WHERE dc.id = NEW.center_id;

  IF v_provider_user_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, type, title, body, related_booking_id, related_center_id)
    VALUES (
      v_provider_user_id,
      'review_received',
      'New parent review received',
      format('Your center %s received a %s-star review.', v_center_name, NEW.rating),
      NEW.booking_id,
      NEW.center_id
    );
  END IF;

  RETURN NEW;
END;
$$;

-- 5.11 Guard notifications: recipients can only update read state.
CREATE OR REPLACE FUNCTION public.guard_notification_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
BEGIN
  IF v_uid IS NOT NULL AND NOT public.is_admin() THEN
    IF NEW.user_id IS DISTINCT FROM OLD.user_id
       OR NEW.type IS DISTINCT FROM OLD.type
       OR NEW.title IS DISTINCT FROM OLD.title
       OR NEW.body IS DISTINCT FROM OLD.body
       OR NEW.related_booking_id IS DISTINCT FROM OLD.related_booking_id
       OR NEW.related_center_id IS DISTINCT FROM OLD.related_center_id
       OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Unauthorized: only notification read state can be updated';
    END IF;
  END IF;

  IF NEW.is_read = true AND OLD.is_read = false AND NEW.read_at IS NULL THEN
    NEW.read_at := now();
  ELSIF NEW.is_read = false THEN
    NEW.read_at := NULL;
  END IF;

  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 6. ATTACH TRIGGERS
-- ----------------------------------------------------------------------------

CREATE TRIGGER trg_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_profiles_guard_update BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.guard_profile_update();

CREATE TRIGGER trg_admin_users_updated_at BEFORE UPDATE ON public.admin_users FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_children_updated_at BEFORE UPDATE ON public.children FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_provider_profiles_updated_at BEFORE UPDATE ON public.provider_profiles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_provider_profiles_guard BEFORE INSERT OR UPDATE ON public.provider_profiles FOR EACH ROW EXECUTE FUNCTION public.guard_provider_profile_changes();
CREATE TRIGGER trg_provider_profiles_notify AFTER UPDATE ON public.provider_profiles FOR EACH ROW EXECUTE FUNCTION public.notify_provider_verification_change();

CREATE TRIGGER trg_daycare_centers_updated_at BEFORE UPDATE ON public.daycare_centers FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_daycare_centers_guard BEFORE INSERT OR UPDATE ON public.daycare_centers FOR EACH ROW EXECUTE FUNCTION public.guard_daycare_center_publish();

CREATE TRIGGER trg_caregivers_updated_at BEFORE UPDATE ON public.caregivers FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_caregivers_guard BEFORE INSERT OR UPDATE ON public.caregivers FOR EACH ROW EXECUTE FUNCTION public.guard_caregiver_changes();

CREATE TRIGGER trg_provider_documents_updated_at BEFORE UPDATE ON public.provider_documents FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_provider_documents_guard BEFORE INSERT OR UPDATE ON public.provider_documents FOR EACH ROW EXECUTE FUNCTION public.guard_provider_document_changes();
CREATE TRIGGER trg_provider_documents_notify AFTER UPDATE ON public.provider_documents FOR EACH ROW EXECUTE FUNCTION public.notify_document_reviewed();

CREATE TRIGGER trg_pricing_plans_updated_at BEFORE UPDATE ON public.pricing_plans FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_availability_slots_updated_at BEFORE UPDATE ON public.availability_slots FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_availability_slots_guard BEFORE INSERT OR UPDATE ON public.availability_slots FOR EACH ROW EXECUTE FUNCTION public.guard_availability_slot_changes();

CREATE TRIGGER trg_subscriptions_updated_at BEFORE UPDATE ON public.subscriptions FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_subscriptions_guard BEFORE INSERT OR UPDATE ON public.subscriptions FOR EACH ROW EXECUTE FUNCTION public.guard_subscription_changes();
CREATE TRIGGER trg_subscriptions_notify AFTER INSERT OR UPDATE ON public.subscriptions FOR EACH ROW EXECUTE FUNCTION public.notify_subscription_events();

CREATE TRIGGER trg_bookings_updated_at BEFORE UPDATE ON public.bookings FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_bookings_insert_capacity BEFORE INSERT ON public.bookings FOR EACH ROW EXECUTE FUNCTION public.handle_booking_insert_and_capacity();
CREATE TRIGGER trg_bookings_update_capacity BEFORE UPDATE ON public.bookings FOR EACH ROW EXECUTE FUNCTION public.handle_booking_update_and_capacity();
CREATE TRIGGER trg_bookings_delete_capacity BEFORE DELETE ON public.bookings FOR EACH ROW EXECUTE FUNCTION public.handle_booking_delete_capacity();
CREATE TRIGGER trg_bookings_notify AFTER INSERT OR UPDATE ON public.bookings FOR EACH ROW EXECUTE FUNCTION public.notify_booking_events();

CREATE TRIGGER trg_reviews_updated_at BEFORE UPDATE ON public.reviews FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_reviews_guard BEFORE INSERT OR UPDATE ON public.reviews FOR EACH ROW EXECUTE FUNCTION public.guard_review_changes();
CREATE TRIGGER trg_reviews_notify AFTER INSERT ON public.reviews FOR EACH ROW EXECUTE FUNCTION public.notify_review_received();

CREATE TRIGGER trg_notifications_updated_at BEFORE UPDATE ON public.notifications FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_notifications_guard_update BEFORE UPDATE ON public.notifications FOR EACH ROW EXECUTE FUNCTION public.guard_notification_update();

-- ----------------------------------------------------------------------------
-- 7. TRANSACTIONAL RPC FUNCTIONS
-- ----------------------------------------------------------------------------

-- 7.1 Create a booking atomically (hourly, daily, or monthly-backed)
CREATE OR REPLACE FUNCTION public.create_booking(
  p_child_id uuid,
  p_center_id uuid,
  p_pricing_plan_id uuid,
  p_booking_type public.booking_type,
  p_slot_id uuid DEFAULT NULL,
  p_subscription_id uuid DEFAULT NULL,
  p_starts_at timestamptz DEFAULT NULL,
  p_ends_at timestamptz DEFAULT NULL,
  p_parent_notes text DEFAULT NULL
)
RETURNS public.bookings
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_booking public.bookings%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_booking_type = 'monthly' AND p_slot_id IS NULL AND (p_starts_at IS NULL OR p_ends_at IS NULL) THEN
    RAISE EXCEPTION 'p_starts_at and p_ends_at are required for monthly bookings without a slot';
  END IF;

  INSERT INTO public.bookings (
    parent_id,
    child_id,
    center_id,
    slot_id,
    pricing_plan_id,
    subscription_id,
    booking_type,
    status,
    starts_at,
    ends_at,
    total_price_cents,
    parent_notes
  )
  VALUES (
    v_uid,
    p_child_id,
    p_center_id,
    p_slot_id,
    p_pricing_plan_id,
    p_subscription_id,
    p_booking_type,
    'requested',
    COALESCE(p_starts_at, now() + interval '1 hour'),
    COALESCE(p_ends_at, now() + interval '2 hours'),
    0,
    p_parent_notes
  )
  RETURNING * INTO v_booking;

  RETURN v_booking;
END;
$$;

-- 7.2 Transition booking status atomically (accept, reject, cancel, complete)
CREATE OR REPLACE FUNCTION public.transition_booking_status(
  p_booking_id uuid,
  p_new_status public.booking_status,
  p_notes text DEFAULT NULL
)
RETURNS public.bookings
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_existing public.bookings%ROWTYPE;
  v_updated public.bookings%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_existing
  FROM public.bookings b
  WHERE b.id = p_booking_id
  FOR UPDATE;

  IF v_existing.id IS NULL THEN
    RAISE EXCEPTION 'Booking not found or access denied';
  END IF;

  UPDATE public.bookings
  SET
    status = p_new_status,
    parent_notes = CASE
      WHEN v_uid = v_existing.parent_id AND p_notes IS NOT NULL THEN p_notes
      ELSE parent_notes
    END,
    provider_notes = CASE
      WHEN public.owns_center(v_existing.center_id) AND v_uid <> v_existing.parent_id AND p_notes IS NOT NULL THEN p_notes
      ELSE provider_notes
    END
  WHERE id = p_booking_id
  RETURNING * INTO v_updated;

  RETURN v_updated;
END;
$$;

-- 7.3 Explicit parent opt-in for completed-booking contact follow-up
CREATE OR REPLACE FUNCTION public.authorize_completed_booking_contact(
  p_booking_id uuid,
  p_authorized boolean
)
RETURNS public.bookings
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_updated public.bookings%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  UPDATE public.bookings
  SET post_completion_contact_authorized = p_authorized
  WHERE id = p_booking_id
    AND status = 'completed'
    AND (parent_id = v_uid OR public.is_admin())
  RETURNING * INTO v_updated;

  IF v_updated.id IS NULL THEN
    RAISE EXCEPTION 'Completed booking not found or access denied';
  END IF;

  RETURN v_updated;
END;
$$;

-- 7.4 Scoped parent contact lookup for providers (accepted bookings or authorized completed bookings only)
CREATE OR REPLACE FUNCTION public.get_booking_parent_contact(
  p_booking_id uuid
)
RETURNS TABLE (
  booking_id uuid,
  parent_full_name text,
  parent_phone text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_booking public.bookings%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_booking
  FROM public.bookings b
  WHERE b.id = p_booking_id;

  IF v_booking.id IS NULL THEN
    RAISE EXCEPTION 'Booking not found';
  END IF;

  IF NOT (public.is_admin() OR public.owns_center(v_booking.center_id)) THEN
    RAISE EXCEPTION 'Unauthorized: only the booking center provider or an administrator can access parent contact details';
  END IF;

  IF NOT (
    v_booking.status = 'accepted'
    OR (v_booking.status = 'completed' AND v_booking.post_completion_contact_authorized = true)
  ) THEN
    RAISE EXCEPTION 'Parent contact information is restricted to accepted bookings or explicitly authorized completed workflows';
  END IF;

  RETURN QUERY
  SELECT
    v_booking.id AS booking_id,
    p.full_name AS parent_full_name,
    p.phone AS parent_phone
  FROM public.profiles p
  WHERE p.id = v_booking.parent_id;
END;
$$;

-- 7.5 Create monthly subscription request (Phase 1 starts pending/unpaid_phase1)
CREATE OR REPLACE FUNCTION public.create_monthly_subscription(
  p_child_id uuid,
  p_center_id uuid,
  p_pricing_plan_id uuid,
  p_period_start timestamptz DEFAULT now(),
  p_period_end timestamptz DEFAULT (now() + interval '1 month')
)
RETURNS public.subscriptions
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_sub public.subscriptions%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  INSERT INTO public.subscriptions (
    parent_id,
    child_id,
    center_id,
    pricing_plan_id,
    status,
    payment_status,
    monthly_price_cents,
    current_period_start,
    current_period_end
  )
  VALUES (
    v_uid,
    p_child_id,
    p_center_id,
    p_pricing_plan_id,
    'pending',
    'unpaid_phase1',
    1,
    p_period_start,
    p_period_end
  )
  RETURNING * INTO v_sub;

  RETURN v_sub;
END;
$$;

-- 7.6 Phase 1 provider/admin subscription approval & status transitions
CREATE OR REPLACE FUNCTION public.transition_subscription_status(
  p_subscription_id uuid,
  p_new_status public.subscription_status,
  p_notes text DEFAULT NULL,
  p_payment_status public.phase1_payment_status DEFAULT NULL
)
RETURNS public.subscriptions
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_existing public.subscriptions%ROWTYPE;
  v_updated public.subscriptions%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_existing
  FROM public.subscriptions s
  WHERE s.id = p_subscription_id
  FOR UPDATE;

  IF v_existing.id IS NULL THEN
    RAISE EXCEPTION 'Subscription not found or access denied';
  END IF;

  UPDATE public.subscriptions
  SET
    status = p_new_status,
    payment_status = COALESCE(p_payment_status, payment_status),
    approval_notes = CASE
      WHEN (public.owns_center(v_existing.center_id) OR public.is_admin()) AND p_new_status IN ('active', 'paused') AND p_notes IS NOT NULL THEN p_notes
      ELSE approval_notes
    END,
    cancellation_reason = CASE
      WHEN p_new_status = 'cancelled' AND p_notes IS NOT NULL THEN p_notes
      ELSE cancellation_reason
    END
  WHERE id = p_subscription_id
  RETURNING * INTO v_updated;

  RETURN v_updated;
END;
$$;

-- ----------------------------------------------------------------------------
-- 8. LEAST-PRIVILEGE FUNCTION & TABLE GRANTS
-- ----------------------------------------------------------------------------

-- 8.1 Lock down all trigger functions and internal capacity helpers from direct RPC execution
REVOKE ALL ON FUNCTION public.set_updated_at() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_profile_update() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_provider_profile_changes() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_provider_verification_change() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_daycare_center_publish() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_caregiver_changes() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_provider_document_changes() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_document_reviewed() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_availability_slot_changes() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_subscription_changes() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_subscription_events() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_booking_insert_and_capacity() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_booking_update_and_capacity() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_booking_delete_capacity() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_booking_events() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_review_changes() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_review_received() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_notification_update() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_center_peak_occupancy(uuid, timestamptz, timestamptz) FROM PUBLIC, anon, authenticated;

-- 8.2 Authenticated-only RLS helpers (evaluate strictly against caller auth.uid())
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

REVOKE ALL ON FUNCTION public.owns_provider_profile(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owns_provider_profile(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.owns_center(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owns_center(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.provider_has_active_child_booking(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.provider_has_active_child_booking(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.has_provider_profile() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_provider_profile() TO authenticated;

-- 8.3 Public catalog RLS helpers (needed for anon/authenticated discovery SELECT policies)
REVOKE ALL ON FUNCTION public.is_provider_verified(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_provider_verified(uuid) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.is_center_publicly_visible(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_center_publicly_visible(uuid) TO anon, authenticated;

-- 8.4 Transactional user/provider RPCs (authenticated only)
REVOKE ALL ON FUNCTION public.create_booking(
  uuid, uuid, uuid, public.booking_type, uuid, uuid, timestamptz, timestamptz, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_booking(
  uuid, uuid, uuid, public.booking_type, uuid, uuid, timestamptz, timestamptz, text
) TO authenticated;

REVOKE ALL ON FUNCTION public.transition_booking_status(
  uuid, public.booking_status, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.transition_booking_status(
  uuid, public.booking_status, text
) TO authenticated;

REVOKE ALL ON FUNCTION public.authorize_completed_booking_contact(
  uuid, boolean
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.authorize_completed_booking_contact(
  uuid, boolean
) TO authenticated;

REVOKE ALL ON FUNCTION public.get_booking_parent_contact(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_booking_parent_contact(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.create_monthly_subscription(
  uuid, uuid, uuid, timestamptz, timestamptz
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_monthly_subscription(
  uuid, uuid, uuid, timestamptz, timestamptz
) TO authenticated;

REVOKE ALL ON FUNCTION public.transition_subscription_status(
  uuid, public.subscription_status, text, public.phase1_payment_status
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.transition_subscription_status(
  uuid, public.subscription_status, text, public.phase1_payment_status
) TO authenticated;

-- 8.5 Table-level grants (minimum required per role before RLS evaluation)
REVOKE ALL ON public.profiles FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.admin_users FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.children FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.provider_profiles FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.daycare_centers FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.caregivers FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.provider_documents FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.pricing_plans FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.availability_slots FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.subscriptions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.bookings FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.reviews FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.notifications FROM PUBLIC, anon, authenticated;

GRANT SELECT, UPDATE ON public.profiles TO authenticated;
GRANT SELECT ON public.admin_users TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.children TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.provider_profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.provider_documents TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.subscriptions TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.bookings TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.notifications TO authenticated;

GRANT SELECT ON public.daycare_centers TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.daycare_centers TO authenticated;

GRANT SELECT ON public.caregivers TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.caregivers TO authenticated;

GRANT SELECT ON public.pricing_plans TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.pricing_plans TO authenticated;

GRANT SELECT ON public.availability_slots TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.availability_slots TO authenticated;

GRANT SELECT ON public.reviews TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.reviews TO authenticated;

-- ----------------------------------------------------------------------------
-- 9. ROW LEVEL SECURITY ACTIVATION & POLICIES (ALL 13 TABLES)
-- ----------------------------------------------------------------------------

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.children ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.provider_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daycare_centers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.caregivers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.provider_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pricing_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.availability_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

-- 9.1 profiles policies (strictly owner and admin; providers never read raw profiles)
CREATE POLICY profiles_select_policy
  ON public.profiles FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = id OR public.is_admin());

CREATE POLICY profiles_deny_insert_policy
  ON public.profiles FOR INSERT
  TO authenticated
  WITH CHECK (false);

CREATE POLICY profiles_update_policy
  ON public.profiles FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = id OR public.is_admin())
  WITH CHECK ((SELECT auth.uid()) = id OR public.is_admin());

CREATE POLICY profiles_deny_delete_policy
  ON public.profiles FOR DELETE
  TO authenticated
  USING (false);

-- 9.2 admin_users policies
CREATE POLICY admin_users_select_self_policy
  ON public.admin_users FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

CREATE POLICY admin_users_deny_insert_policy
  ON public.admin_users FOR INSERT
  TO authenticated
  WITH CHECK (false);

CREATE POLICY admin_users_deny_update_policy
  ON public.admin_users FOR UPDATE
  TO authenticated
  USING (false)
  WITH CHECK (false);

CREATE POLICY admin_users_deny_delete_policy
  ON public.admin_users FOR DELETE
  TO authenticated
  USING (false);

-- 9.3 children policies
CREATE POLICY children_select_policy
  ON public.children FOR SELECT
  TO authenticated
  USING (
    (SELECT auth.uid()) = parent_id
    OR public.provider_has_active_child_booking(id)
    OR public.is_admin()
  );

CREATE POLICY children_insert_policy
  ON public.children FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT auth.uid()) = parent_id);

CREATE POLICY children_update_policy
  ON public.children FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = parent_id)
  WITH CHECK ((SELECT auth.uid()) = parent_id);

CREATE POLICY children_delete_policy
  ON public.children FOR DELETE
  TO authenticated
  USING ((SELECT auth.uid()) = parent_id);

-- 9.4 provider_profiles policies
CREATE POLICY provider_profiles_select_policy
  ON public.provider_profiles FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id OR public.is_admin());

CREATE POLICY provider_profiles_insert_policy
  ON public.provider_profiles FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND verification_status = 'pending'
    AND verified_at IS NULL
    AND verified_by IS NULL
    AND rejection_reason IS NULL
  );

CREATE POLICY provider_profiles_update_policy
  ON public.provider_profiles FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = user_id OR public.is_admin())
  WITH CHECK ((SELECT auth.uid()) = user_id OR public.is_admin());

CREATE POLICY provider_profiles_delete_policy
  ON public.provider_profiles FOR DELETE
  TO authenticated
  USING (
    ((SELECT auth.uid()) = user_id AND verification_status IN ('pending', 'rejected'))
    OR public.is_admin()
  );

-- 9.5 daycare_centers policies
CREATE POLICY daycare_centers_select_policy
  ON public.daycare_centers FOR SELECT
  TO anon, authenticated
  USING (
    (is_published = true AND public.is_provider_verified(provider_id))
    OR public.owns_provider_profile(provider_id)
    OR public.is_admin()
  );

CREATE POLICY daycare_centers_insert_policy
  ON public.daycare_centers FOR INSERT
  TO authenticated
  WITH CHECK (
    public.owns_provider_profile(provider_id)
    AND (is_published = false OR public.is_provider_verified(provider_id))
  );

CREATE POLICY daycare_centers_update_policy
  ON public.daycare_centers FOR UPDATE
  TO authenticated
  USING (public.owns_provider_profile(provider_id) OR public.is_admin())
  WITH CHECK (
    (public.owns_provider_profile(provider_id) AND (is_published = false OR public.is_provider_verified(provider_id)))
    OR public.is_admin()
  );

CREATE POLICY daycare_centers_delete_policy
  ON public.daycare_centers FOR DELETE
  TO authenticated
  USING (public.owns_provider_profile(provider_id) OR public.is_admin());

-- 9.6 caregivers policies
CREATE POLICY caregivers_select_policy
  ON public.caregivers FOR SELECT
  TO anon, authenticated
  USING (
    (is_active = true AND public.is_center_publicly_visible(center_id))
    OR public.owns_center(center_id)
    OR public.is_admin()
  );

CREATE POLICY caregivers_insert_policy
  ON public.caregivers FOR INSERT
  TO authenticated
  WITH CHECK (public.owns_center(center_id) OR public.is_admin());

CREATE POLICY caregivers_update_policy
  ON public.caregivers FOR UPDATE
  TO authenticated
  USING (public.owns_center(center_id) OR public.is_admin())
  WITH CHECK (public.owns_center(center_id) OR public.is_admin());

CREATE POLICY caregivers_delete_policy
  ON public.caregivers FOR DELETE
  TO authenticated
  USING (public.owns_center(center_id) OR public.is_admin());

-- 9.7 provider_documents policies
CREATE POLICY provider_documents_select_policy
  ON public.provider_documents FOR SELECT
  TO authenticated
  USING (public.owns_provider_profile(provider_id) OR public.is_admin());

CREATE POLICY provider_documents_insert_policy
  ON public.provider_documents FOR INSERT
  TO authenticated
  WITH CHECK (
    public.owns_provider_profile(provider_id)
    AND verification_status = 'pending'
    AND reviewed_by IS NULL
    AND reviewed_at IS NULL
    AND reviewer_notes IS NULL
    AND storage_path LIKE ((SELECT auth.uid())::text || '/%')
  );

CREATE POLICY provider_documents_update_policy
  ON public.provider_documents FOR UPDATE
  TO authenticated
  USING (public.owns_provider_profile(provider_id) OR public.is_admin())
  WITH CHECK (public.owns_provider_profile(provider_id) OR public.is_admin());

CREATE POLICY provider_documents_delete_policy
  ON public.provider_documents FOR DELETE
  TO authenticated
  USING (
    (public.owns_provider_profile(provider_id) AND verification_status IN ('pending', 'rejected'))
    OR public.is_admin()
  );

-- 9.8 pricing_plans policies
CREATE POLICY pricing_plans_select_policy
  ON public.pricing_plans FOR SELECT
  TO anon, authenticated
  USING (
    (is_active = true AND public.is_center_publicly_visible(center_id))
    OR public.owns_center(center_id)
    OR public.is_admin()
  );

CREATE POLICY pricing_plans_insert_policy
  ON public.pricing_plans FOR INSERT
  TO authenticated
  WITH CHECK (public.owns_center(center_id) OR public.is_admin());

CREATE POLICY pricing_plans_update_policy
  ON public.pricing_plans FOR UPDATE
  TO authenticated
  USING (public.owns_center(center_id) OR public.is_admin())
  WITH CHECK (public.owns_center(center_id) OR public.is_admin());

CREATE POLICY pricing_plans_delete_policy
  ON public.pricing_plans FOR DELETE
  TO authenticated
  USING (public.owns_center(center_id) OR public.is_admin());

-- 9.9 availability_slots policies
CREATE POLICY availability_slots_select_policy
  ON public.availability_slots FOR SELECT
  TO anon, authenticated
  USING (
    (is_active = true AND public.is_center_publicly_visible(center_id))
    OR public.owns_center(center_id)
    OR public.is_admin()
  );

CREATE POLICY availability_slots_insert_policy
  ON public.availability_slots FOR INSERT
  TO authenticated
  WITH CHECK (public.owns_center(center_id) OR public.is_admin());

CREATE POLICY availability_slots_update_policy
  ON public.availability_slots FOR UPDATE
  TO authenticated
  USING (public.owns_center(center_id) OR public.is_admin())
  WITH CHECK (public.owns_center(center_id) OR public.is_admin());

CREATE POLICY availability_slots_delete_policy
  ON public.availability_slots FOR DELETE
  TO authenticated
  USING ((public.owns_center(center_id) AND booked_count = 0) OR public.is_admin());

-- 9.10 subscriptions policies
CREATE POLICY subscriptions_select_policy
  ON public.subscriptions FOR SELECT
  TO authenticated
  USING (
    (SELECT auth.uid()) = parent_id
    OR public.owns_center(center_id)
    OR public.is_admin()
  );

CREATE POLICY subscriptions_insert_policy
  ON public.subscriptions FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = parent_id
    AND status = 'pending'
    AND payment_status = 'unpaid_phase1'
    AND approved_by IS NULL
    AND approved_at IS NULL
  );

CREATE POLICY subscriptions_update_policy
  ON public.subscriptions FOR UPDATE
  TO authenticated
  USING (
    (SELECT auth.uid()) = parent_id
    OR public.owns_center(center_id)
    OR public.is_admin()
  )
  WITH CHECK (
    (SELECT auth.uid()) = parent_id
    OR public.owns_center(center_id)
    OR public.is_admin()
  );

CREATE POLICY subscriptions_deny_delete_policy
  ON public.subscriptions FOR DELETE
  TO authenticated
  USING (false);

-- 9.11 bookings policies
CREATE POLICY bookings_select_policy
  ON public.bookings FOR SELECT
  TO authenticated
  USING (
    (SELECT auth.uid()) = parent_id
    OR public.owns_center(center_id)
    OR public.is_admin()
  );

CREATE POLICY bookings_insert_policy
  ON public.bookings FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = parent_id
    AND status = 'requested'
    AND payment_status = 'unpaid_phase1'
    AND post_completion_contact_authorized = false
  );

CREATE POLICY bookings_update_policy
  ON public.bookings FOR UPDATE
  TO authenticated
  USING (
    (SELECT auth.uid()) = parent_id
    OR public.owns_center(center_id)
    OR public.is_admin()
  )
  WITH CHECK (
    (SELECT auth.uid()) = parent_id
    OR public.owns_center(center_id)
    OR public.is_admin()
  );

CREATE POLICY bookings_deny_delete_policy
  ON public.bookings FOR DELETE
  TO authenticated
  USING (false);

-- 9.12 reviews policies
CREATE POLICY reviews_select_policy
  ON public.reviews FOR SELECT
  TO anon, authenticated
  USING (
    (is_published = true AND public.is_center_publicly_visible(center_id))
    OR (SELECT auth.uid()) = parent_id
    OR public.owns_center(center_id)
    OR public.is_admin()
  );

CREATE POLICY reviews_insert_policy
  ON public.reviews FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT auth.uid()) = parent_id);

CREATE POLICY reviews_update_policy
  ON public.reviews FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = parent_id OR public.is_admin())
  WITH CHECK ((SELECT auth.uid()) = parent_id OR public.is_admin());

CREATE POLICY reviews_delete_policy
  ON public.reviews FOR DELETE
  TO authenticated
  USING ((SELECT auth.uid()) = parent_id OR public.is_admin());

-- 9.13 notifications policies
CREATE POLICY notifications_select_policy
  ON public.notifications FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id OR public.is_admin());

CREATE POLICY notifications_insert_policy
  ON public.notifications FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY notifications_update_policy
  ON public.notifications FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = user_id OR public.is_admin())
  WITH CHECK ((SELECT auth.uid()) = user_id OR public.is_admin());

CREATE POLICY notifications_delete_policy
  ON public.notifications FOR DELETE
  TO authenticated
  USING ((SELECT auth.uid()) = user_id OR public.is_admin());

-- ----------------------------------------------------------------------------
-- 10. SUPABASE STORAGE PRIVATE BUCKET & RLS POLICIES FOR VERIFICATION DOCUMENTS
-- ----------------------------------------------------------------------------

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'provider-documents',
  'provider-documents',
  false,
  10485760,
  ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY storage_provider_docs_select
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'provider-documents'
    AND (
      ((storage.foldername(name))[1] = (SELECT auth.uid())::text AND public.has_provider_profile())
      OR public.is_admin()
    )
  );

CREATE POLICY storage_provider_docs_insert
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'provider-documents'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    AND public.has_provider_profile()
  );

CREATE POLICY storage_provider_docs_update
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'provider-documents'
    AND (
      ((storage.foldername(name))[1] = (SELECT auth.uid())::text AND public.has_provider_profile())
      OR public.is_admin()
    )
  )
  WITH CHECK (
    bucket_id = 'provider-documents'
    AND (
      ((storage.foldername(name))[1] = (SELECT auth.uid())::text AND public.has_provider_profile())
      OR public.is_admin()
    )
  );

CREATE POLICY storage_provider_docs_delete
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'provider-documents'
    AND (
      ((storage.foldername(name))[1] = (SELECT auth.uid())::text AND public.has_provider_profile())
      OR public.is_admin()
    )
  );

COMMIT;
