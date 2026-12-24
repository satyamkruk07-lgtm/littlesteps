-- ============================================================================
-- Little Steps - Trusted 24x7 Childcare Platform
-- PROPOSED Incremental Migration: Phase 11 FIND-01 Remediation (Option A)
-- Dedicated Safe Public Catalog Views & Base-Table Privilege Hardening
-- (DO NOT APPLY TO REMOTE DATABASE WITHOUT EXPLICIT APPROVAL)
--
-- Remediates Pre-Deployment Review Findings:
-- - FIND-01: Anonymous GET on public catalog base tables raised 42501
--   ("permission denied for function owns_provider_profile" / "owns_center").
-- - REV-01 (High): Table-level GRANT SELECT on public.reviews TO anon exposed
--   reviews.parent_id (auth.users.id) and reviews.booking_id.
-- - REV-02 (Medium): Table-level GRANT SELECT TO anon exposed sensitive/direct
--   daycare contact/street/GPS/provider_id/capacity fields and live
--   availability_slots.booked_count headcounts.
-- - REV-03 (Low): Anonymous EXECUTE on is_provider_verified(uuid) created an
--   approval-status boolean oracle for arbitrary provider UUIDs.
--
-- Security Architecture (Option A):
-- 1. REVOKE ALL base-table privileges on the 5 catalog tables from PUBLIC and
--    anon (eliminating both table-level and any column-level SELECT/DML grants).
-- 2. Restrict base-table SELECT RLS policies strictly `TO authenticated`,
--    preserving existing Parent, owning Provider, and Admin workflows intact.
-- 3. Create 5 explicit-projection, read-only public views with
--    `WITH (security_barrier = true, security_invoker = false)` that enforce
--    published + verified-provider filtering directly via SQL JOINs (independent
--    of owner BYPASSRLS):
--      * public.public_daycare_centers
--      * public.public_caregivers
--      * public.public_pricing_plans
--      * public.public_availability_slots (boolean has_availability only; no counts)
--      * public.public_reviews (no parent_id, no booking_id)
-- 4. Grant SELECT ONLY on the 5 public views to anon and authenticated.
-- 5. Revoke anonymous and PUBLIC EXECUTE from all 7 ownership/admin/visibility
--    helper functions (including is_provider_verified & is_center_publicly_visible),
--    retaining EXECUTE strictly for authenticated.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. BASE TABLE PRIVILEGE HARDENING (REVOKE ALL FROM PUBLIC & ANON)
-- ----------------------------------------------------------------------------
-- Reassert minimum-required authenticated grants while removing every base-table
-- and column-level privilege from PUBLIC and anon.

REVOKE ALL ON public.daycare_centers FROM PUBLIC, anon;
REVOKE ALL ON public.caregivers FROM PUBLIC, anon;
REVOKE ALL ON public.pricing_plans FROM PUBLIC, anon;
REVOKE ALL ON public.availability_slots FROM PUBLIC, anon;
REVOKE ALL ON public.reviews FROM PUBLIC, anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.daycare_centers TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.caregivers TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pricing_plans TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.availability_slots TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.reviews TO authenticated;

-- ----------------------------------------------------------------------------
-- 2. RESTRICT BASE-TABLE SELECT RLS POLICIES STRICTLY TO AUTHENTICATED
-- ----------------------------------------------------------------------------
-- Remove combined `TO anon, authenticated` policies (and any legacy named
-- policies) so anonymous access to base tables fails closed at both privilege
-- and RLS layers. Authenticated Parent/Provider/Admin access is unchanged.

-- 2.1 public.daycare_centers
DROP POLICY IF EXISTS daycare_centers_select_policy ON public.daycare_centers;
DROP POLICY IF EXISTS daycare_centers_anon_select_policy ON public.daycare_centers;
DROP POLICY IF EXISTS daycare_centers_authenticated_select_policy ON public.daycare_centers;

CREATE POLICY daycare_centers_authenticated_select_policy
  ON public.daycare_centers FOR SELECT
  TO authenticated
  USING (
    (is_published = true AND public.is_provider_verified(provider_id))
    OR public.owns_provider_profile(provider_id)
    OR public.is_admin()
  );

-- 2.2 public.caregivers
DROP POLICY IF EXISTS caregivers_select_policy ON public.caregivers;
DROP POLICY IF EXISTS caregivers_anon_select_policy ON public.caregivers;
DROP POLICY IF EXISTS caregivers_authenticated_select_policy ON public.caregivers;

CREATE POLICY caregivers_authenticated_select_policy
  ON public.caregivers FOR SELECT
  TO authenticated
  USING (
    (is_active = true AND public.is_center_publicly_visible(center_id))
    OR public.owns_center(center_id)
    OR public.is_admin()
  );

-- 2.3 public.pricing_plans
DROP POLICY IF EXISTS pricing_plans_select_policy ON public.pricing_plans;
DROP POLICY IF EXISTS pricing_plans_anon_select_policy ON public.pricing_plans;
DROP POLICY IF EXISTS pricing_plans_authenticated_select_policy ON public.pricing_plans;

CREATE POLICY pricing_plans_authenticated_select_policy
  ON public.pricing_plans FOR SELECT
  TO authenticated
  USING (
    (is_active = true AND public.is_center_publicly_visible(center_id))
    OR public.owns_center(center_id)
    OR public.is_admin()
  );

-- 2.4 public.availability_slots
DROP POLICY IF EXISTS availability_slots_select_policy ON public.availability_slots;
DROP POLICY IF EXISTS availability_slots_anon_select_policy ON public.availability_slots;
DROP POLICY IF EXISTS availability_slots_authenticated_select_policy ON public.availability_slots;

CREATE POLICY availability_slots_authenticated_select_policy
  ON public.availability_slots FOR SELECT
  TO authenticated
  USING (
    (is_active = true AND public.is_center_publicly_visible(center_id))
    OR public.owns_center(center_id)
    OR public.is_admin()
  );

-- 2.5 public.reviews
DROP POLICY IF EXISTS reviews_select_policy ON public.reviews;
DROP POLICY IF EXISTS reviews_anon_select_policy ON public.reviews;
DROP POLICY IF EXISTS reviews_authenticated_select_policy ON public.reviews;

CREATE POLICY reviews_authenticated_select_policy
  ON public.reviews FOR SELECT
  TO authenticated
  USING (
    (is_published = true AND public.is_center_publicly_visible(center_id))
    OR (SELECT auth.uid()) = parent_id
    OR public.owns_center(center_id)
    OR public.is_admin()
  );

-- ----------------------------------------------------------------------------
-- 3. DEDICATED SAFE PUBLIC CATALOG VIEWS
-- ----------------------------------------------------------------------------
-- Security notes:
-- - `security_invoker = false` (view owner privileges) allows anonymous SELECT
--   on these views WITHOUT granting anon any privilege on underlying base
--   tables or helper functions.
-- - `security_barrier = true` prevents caller-supplied leaky predicates from
--   evaluating before the view's publication/verification filters.
-- - Because a privileged owner may hold BYPASSRLS, every view explicitly embeds
--   the full verification and publication JOIN + WHERE predicates and projects
--   strictly non-PII public columns (no SELECT *).

-- 3.1 public.public_daycare_centers
-- Excludes: provider_id, contact_phone, contact_email, address_line1,
--           address_line2, postal_code, latitude, longitude, total_capacity,
--           is_published, created_at, updated_at.
CREATE OR REPLACE VIEW public.public_daycare_centers
WITH (security_barrier = true, security_invoker = false)
AS
SELECT
  dc.id,
  dc.name,
  dc.slug,
  dc.description,
  dc.city,
  dc.state,
  dc.country,
  dc.is_24_7,
  dc.min_age_months,
  dc.max_age_months
FROM public.daycare_centers AS dc
JOIN public.provider_profiles AS pp
  ON pp.id = dc.provider_id
WHERE dc.is_published = true
  AND pp.verification_status = 'approved';

-- 3.2 public.public_caregivers
-- Excludes: is_background_checked, is_active, created_at, updated_at
-- (base schema already omits personal phone/email/home address/documents).
CREATE OR REPLACE VIEW public.public_caregivers
WITH (security_barrier = true, security_invoker = false)
AS
SELECT
  cg.id,
  cg.center_id,
  cg.display_name,
  cg.title,
  cg.bio,
  cg.years_experience,
  cg.certifications,
  cg.languages
FROM public.caregivers AS cg
JOIN public.daycare_centers AS dc
  ON dc.id = cg.center_id
JOIN public.provider_profiles AS pp
  ON pp.id = dc.provider_id
WHERE cg.is_active = true
  AND dc.is_published = true
  AND pp.verification_status = 'approved';

-- 3.3 public.public_pricing_plans
-- Excludes: is_active, created_at, updated_at.
CREATE OR REPLACE VIEW public.public_pricing_plans
WITH (security_barrier = true, security_invoker = false)
AS
SELECT
  pl.id,
  pl.center_id,
  pl.name,
  pl.billing_unit,
  pl.price_cents,
  pl.currency,
  pl.age_group,
  pl.included_hours_per_month
FROM public.pricing_plans AS pl
JOIN public.daycare_centers AS dc
  ON dc.id = pl.center_id
JOIN public.provider_profiles AS pp
  ON pp.id = dc.provider_id
WHERE pl.is_active = true
  AND dc.is_published = true
  AND pp.verification_status = 'approved';

-- 3.4 public.public_availability_slots
-- Excludes: capacity, booked_count, is_active, created_at, updated_at.
-- Exposes only boolean `has_availability` so child headcounts cannot be scraped.
CREATE OR REPLACE VIEW public.public_availability_slots
WITH (security_barrier = true, security_invoker = false)
AS
SELECT
  s.id,
  s.center_id,
  s.slot_type,
  s.starts_at,
  s.ends_at,
  (s.booked_count < s.capacity) AS has_availability
FROM public.availability_slots AS s
JOIN public.daycare_centers AS dc
  ON dc.id = s.center_id
JOIN public.provider_profiles AS pp
  ON pp.id = dc.provider_id
WHERE s.is_active = true
  AND dc.is_published = true
  AND pp.verification_status = 'approved';

-- 3.5 public.public_reviews
-- Excludes: parent_id (auth.users.id), booking_id, is_published, updated_at.
CREATE OR REPLACE VIEW public.public_reviews
WITH (security_barrier = true, security_invoker = false)
AS
SELECT
  r.id,
  r.center_id,
  r.rating,
  r.comment,
  r.created_at
FROM public.reviews AS r
JOIN public.daycare_centers AS dc
  ON dc.id = r.center_id
JOIN public.provider_profiles AS pp
  ON pp.id = dc.provider_id
WHERE r.is_published = true
  AND dc.is_published = true
  AND pp.verification_status = 'approved';

-- ----------------------------------------------------------------------------
-- 4. PUBLIC VIEW GRANTS (READ-ONLY SELECT ONLY)
-- ----------------------------------------------------------------------------
REVOKE ALL ON public.public_daycare_centers FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.public_caregivers FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.public_pricing_plans FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.public_availability_slots FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.public_reviews FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.public_daycare_centers TO anon, authenticated;
GRANT SELECT ON public.public_caregivers TO anon, authenticated;
GRANT SELECT ON public.public_pricing_plans TO anon, authenticated;
GRANT SELECT ON public.public_availability_slots TO anon, authenticated;
GRANT SELECT ON public.public_reviews TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 5. HELPER FUNCTION EXECUTE HARDENING (REVOKE ALL FROM PUBLIC & ANON)
-- ----------------------------------------------------------------------------
-- Because anon queries only the safe public views (not base tables), anon no
-- longer needs EXECUTE on is_provider_verified() or is_center_publicly_visible(),
-- eliminating UUID approval-status oracle probing while preserving authenticated
-- RLS and trigger behavior.

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

REVOKE ALL ON FUNCTION public.owns_provider_profile(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owns_provider_profile(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.owns_center(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owns_center(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.has_provider_profile() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_provider_profile() TO authenticated;

REVOKE ALL ON FUNCTION public.provider_has_active_child_booking(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.provider_has_active_child_booking(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.is_provider_verified(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_provider_verified(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.is_center_publicly_visible(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_center_publicly_visible(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
