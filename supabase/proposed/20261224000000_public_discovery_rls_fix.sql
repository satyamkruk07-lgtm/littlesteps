-- ============================================================================
-- Little Steps - Trusted 24x7 Childcare Platform
-- PROPOSED Incremental Migration: Phase 11.2 Public Catalog Discovery RLS Fix
-- (DO NOT APPLY TO REMOTE DATABASE WITHOUT EXPLICIT APPROVAL)
--
-- Problem Fixed:
--   In 20261210000000_initial_schema.sql, the SELECT policies for the five
--   public catalog tables (`daycare_centers`, `caregivers`, `pricing_plans`,
--   `availability_slots`, `reviews`) were created `TO anon, authenticated`
--   and included `OR public.owns_provider_profile(...)` / `OR public.owns_center(...)`
--   / `OR public.is_admin()`.
--   Because EXECUTE on `owns_provider_profile()`, `owns_center()`, and
--   `is_admin()` is strictly revoked from `anon`, anonymous REST GET requests
--   raise SQLSTATE 42501 ("permission denied for function owns_provider_profile"
--   or "permission denied for function owns_center") whenever those branches are
--   planned or evaluated for non-public rows.
--
-- Security Design:
--   - Do NOT grant EXECUTE on `owns_provider_profile`, `owns_center`, `is_admin`,
--     `has_provider_profile`, or `provider_has_active_child_booking` to `anon`.
--   - Split each combined SELECT policy into:
--       1) An `anon`-only SELECT policy referencing ONLY public visibility
--          predicates (`is_published` / `is_active` and `is_provider_verified` /
--          `is_center_publicly_visible`, already granted to `anon`).
--       2) An `authenticated`-only SELECT policy preserving exact existing
--          access for Parents, owning Providers, and active Admins.
--   - Unpublished centres, unverified providers, inactive staff/plans/slots,
--     and unpublished reviews remain hidden from `anon`.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. public.daycare_centers
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS daycare_centers_select_policy ON public.daycare_centers;

CREATE POLICY daycare_centers_anon_select_policy
  ON public.daycare_centers FOR SELECT
  TO anon
  USING (
    is_published = true
    AND public.is_provider_verified(provider_id)
  );

CREATE POLICY daycare_centers_authenticated_select_policy
  ON public.daycare_centers FOR SELECT
  TO authenticated
  USING (
    (is_published = true AND public.is_provider_verified(provider_id))
    OR public.owns_provider_profile(provider_id)
    OR public.is_admin()
  );

-- ----------------------------------------------------------------------------
-- 2. public.caregivers
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS caregivers_select_policy ON public.caregivers;

CREATE POLICY caregivers_anon_select_policy
  ON public.caregivers FOR SELECT
  TO anon
  USING (
    is_active = true
    AND public.is_center_publicly_visible(center_id)
  );

CREATE POLICY caregivers_authenticated_select_policy
  ON public.caregivers FOR SELECT
  TO authenticated
  USING (
    (is_active = true AND public.is_center_publicly_visible(center_id))
    OR public.owns_center(center_id)
    OR public.is_admin()
  );

-- ----------------------------------------------------------------------------
-- 3. public.pricing_plans
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS pricing_plans_select_policy ON public.pricing_plans;

CREATE POLICY pricing_plans_anon_select_policy
  ON public.pricing_plans FOR SELECT
  TO anon
  USING (
    is_active = true
    AND public.is_center_publicly_visible(center_id)
  );

CREATE POLICY pricing_plans_authenticated_select_policy
  ON public.pricing_plans FOR SELECT
  TO authenticated
  USING (
    (is_active = true AND public.is_center_publicly_visible(center_id))
    OR public.owns_center(center_id)
    OR public.is_admin()
  );

-- ----------------------------------------------------------------------------
-- 4. public.availability_slots
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS availability_slots_select_policy ON public.availability_slots;

CREATE POLICY availability_slots_anon_select_policy
  ON public.availability_slots FOR SELECT
  TO anon
  USING (
    is_active = true
    AND public.is_center_publicly_visible(center_id)
  );

CREATE POLICY availability_slots_authenticated_select_policy
  ON public.availability_slots FOR SELECT
  TO authenticated
  USING (
    (is_active = true AND public.is_center_publicly_visible(center_id))
    OR public.owns_center(center_id)
    OR public.is_admin()
  );

-- ----------------------------------------------------------------------------
-- 5. public.reviews
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS reviews_select_policy ON public.reviews;

CREATE POLICY reviews_anon_select_policy
  ON public.reviews FOR SELECT
  TO anon
  USING (
    is_published = true
    AND public.is_center_publicly_visible(center_id)
  );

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
-- 6. REASSERT LEAST-PRIVILEGE FUNCTION GRANTS (ANON REMAINS DENIED)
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

REVOKE ALL ON FUNCTION public.is_provider_verified(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_provider_verified(uuid) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.is_center_publicly_visible(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_center_publicly_visible(uuid) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
