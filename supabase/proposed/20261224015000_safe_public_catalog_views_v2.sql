-- ============================================================================
-- Little Steps - Trusted 24x7 Childcare Platform
-- PROPOSED Incremental Migration (v2): Phase 11 FIND-01 Remediation (Option A)
-- Dedicated Safe Public Catalog Views & Base-Table Privilege Hardening
-- (DO NOT APPLY TO REMOTE DATABASE WITHOUT EXPLICIT APPROVAL)
--
-- Revision over 20261224014000_safe_public_catalog_views.sql:
-- - Explicitly reasserts `REVOKE ALL ON public.provider_profiles FROM PUBLIC, anon`
--   and `GRANT SELECT, INSERT, UPDATE, DELETE ON public.provider_profiles TO authenticated`
--   so base-table privilege hardening explicitly covers all 6 underlying tables
--   referenced by the public views.
-- - Preserves all 5 safe public catalog views (`security_barrier = true`,
--   `security_invoker = false`), exact allowlisted columns, `TO authenticated`
--   base-table SELECT policies, and helper function EXECUTE revocations.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. BASE TABLE PRIVILEGE HARDENING (5 CATALOG TABLES + provider_profiles)
-- ----------------------------------------------------------------------------

REVOKE ALL ON public.provider_profiles FROM PUBLIC, anon;
REVOKE ALL ON public.daycare_centers FROM PUBLIC, anon;
REVOKE ALL ON public.caregivers FROM PUBLIC, anon;
REVOKE ALL ON public.pricing_plans FROM PUBLIC, anon;
REVOKE ALL ON public.availability_slots FROM PUBLIC, anon;
REVOKE ALL ON public.reviews FROM PUBLIC, anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.provider_profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.daycare_centers TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.caregivers TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pricing_plans TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.availability_slots TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.reviews TO authenticated;

-- ----------------------------------------------------------------------------
-- 2. RESTRICT BASE-TABLE SELECT RLS POLICIES STRICTLY TO AUTHENTICATED
-- ----------------------------------------------------------------------------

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
-- 3. DEDICATED SAFE PUBLIC CATALOG VIEWS (EXACT ALLOWLISTED COLUMNS)
-- ----------------------------------------------------------------------------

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
