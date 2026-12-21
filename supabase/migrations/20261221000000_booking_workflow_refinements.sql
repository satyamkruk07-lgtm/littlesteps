-- ============================================================================
-- Little Steps - Trusted 24x7 Childcare Platform
-- PROPOSED Incremental Migration (DO NOT APPLY WITHOUT EXPLICIT APPROVAL)
--
-- Phase 9 Booking Workflow Refinements (Security & Integrity Audited):
-- 1. Dedicated Admin-Only Booking Moderation Notes (`public.booking_moderation_notes`):
--    - Keeps internal Admin moderation notes strictly isolated from Parents and
--      Providers via RLS (`public.is_admin()`).
--    - Prevents Admin transitions from overwriting `public.bookings.provider_notes`
--      or leaking internal moderation notes to booking participants.
--    - Preserves `bookings.parent_notes` and `bookings.provider_notes` intact.
-- 2. Updated `public.transition_booking_status(...)`:
--    - Preserves exact signature, `SECURITY INVOKER`, and `SET search_path = ''`.
--    - Routes Admin `p_notes` (when status actually transitions) to
--      `public.booking_moderation_notes` instead of `bookings.provider_notes`.
-- 3. Hardened `public.notify_booking_events()`:
--    - Preserves `SECURITY DEFINER`, `SET search_path = ''`, and single trigger
--      `trg_bookings_notify` (AFTER INSERT OR UPDATE on `public.bookings`).
--    - Uses `LEFT JOIN public.provider_profiles` so `dc.name` is never lost when
--      a provider profile lookup returns no row.
--    - Explicitly identifies active Admin actors (`public.admin_users`) so Admin
--      cancellations notify BOTH Parent and Provider without misattribution.
--    - Emits parent `booking_requested` submission confirmation on INSERT.
--
-- Security & Concurrency Notes:
-- - Does NOT alter `bookings` capacity triggers, row locks, or `booked_count`.
-- - Direct authenticated calls to trigger functions remain revoked.
-- - Wait for explicit user approval before moving to `supabase/migrations/` and
--   applying to the remote Supabase project.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. ADMIN-ONLY BOOKING MODERATION NOTES TABLE, TRIGGERS, GRANTS & RLS
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.booking_moderation_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  admin_user_id uuid REFERENCES public.admin_users(user_id) ON DELETE SET NULL,
  action_status public.booking_status,
  note text NOT NULL CHECK (char_length(btrim(note)) BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_booking_moderation_notes_booking_id
  ON public.booking_moderation_notes (booking_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.guard_booking_moderation_note_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
BEGIN
  IF v_uid IS NOT NULL AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: only administrators can record booking moderation notes'
      USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF v_uid IS NOT NULL THEN
      NEW.admin_user_id := v_uid;
    END IF;
    NEW.note := btrim(NEW.note);
    NEW.created_at := now();
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Booking moderation notes are append-only';
END;
$$;

REVOKE ALL ON FUNCTION public.guard_booking_moderation_note_changes()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_booking_moderation_notes_updated_at ON public.booking_moderation_notes;
CREATE TRIGGER trg_booking_moderation_notes_updated_at
  BEFORE UPDATE ON public.booking_moderation_notes
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_booking_moderation_notes_guard ON public.booking_moderation_notes;
CREATE TRIGGER trg_booking_moderation_notes_guard
  BEFORE INSERT OR UPDATE ON public.booking_moderation_notes
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_booking_moderation_note_changes();

ALTER TABLE public.booking_moderation_notes ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.booking_moderation_notes FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.booking_moderation_notes TO authenticated;

DROP POLICY IF EXISTS booking_moderation_notes_select_policy ON public.booking_moderation_notes;
CREATE POLICY booking_moderation_notes_select_policy
  ON public.booking_moderation_notes FOR SELECT
  TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS booking_moderation_notes_insert_policy ON public.booking_moderation_notes;
CREATE POLICY booking_moderation_notes_insert_policy
  ON public.booking_moderation_notes FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_admin()
    AND (admin_user_id IS NULL OR admin_user_id = (SELECT auth.uid()))
  );

DROP POLICY IF EXISTS booking_moderation_notes_deny_update_policy ON public.booking_moderation_notes;
CREATE POLICY booking_moderation_notes_deny_update_policy
  ON public.booking_moderation_notes FOR UPDATE
  TO authenticated
  USING (false)
  WITH CHECK (false);

DROP POLICY IF EXISTS booking_moderation_notes_deny_delete_policy ON public.booking_moderation_notes;
CREATE POLICY booking_moderation_notes_deny_delete_policy
  ON public.booking_moderation_notes FOR DELETE
  TO authenticated
  USING (false);

-- ----------------------------------------------------------------------------
-- 2. TRANSACTIONAL RPC: transition_booking_status(...)
--    Routes Admin p_notes to public.booking_moderation_notes; never overwrites
--    public.bookings.provider_notes or exposes internal notes to participants.
-- ----------------------------------------------------------------------------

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
  v_is_admin boolean := public.is_admin();
  v_existing public.bookings%ROWTYPE;
  v_updated public.bookings%ROWTYPE;
  v_clean_note text := NULLIF(btrim(COALESCE(p_notes, '')), '');
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_notes IS NOT NULL AND char_length(p_notes) > 300 THEN
    RAISE EXCEPTION 'Notes must be 300 characters or fewer';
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
      WHEN NOT v_is_admin AND v_uid = v_existing.parent_id AND p_notes IS NOT NULL
        THEN p_notes
      ELSE parent_notes
    END,
    provider_notes = CASE
      WHEN NOT v_is_admin
           AND public.owns_center(v_existing.center_id)
           AND v_uid <> v_existing.parent_id
           AND p_notes IS NOT NULL
        THEN p_notes
      ELSE provider_notes
    END
  WHERE id = p_booking_id
  RETURNING * INTO v_updated;

  IF v_is_admin
     AND v_clean_note IS NOT NULL
     AND v_updated.status IS DISTINCT FROM v_existing.status THEN
    INSERT INTO public.booking_moderation_notes (
      booking_id,
      admin_user_id,
      action_status,
      note
    )
    VALUES (
      v_updated.id,
      v_uid,
      v_updated.status,
      v_clean_note
    );
  END IF;

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.transition_booking_status(
  uuid, public.booking_status, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.transition_booking_status(
  uuid, public.booking_status, text
) TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. NOTIFICATION TRIGGER FUNCTION: notify_booking_events()
--    - LEFT JOIN provider_profiles so center name is preserved.
--    - Explicit admin actor check via public.admin_users.
--    - Notifies both parent and provider on Admin cancellation.
--    - Notifies parent (request submitted) and provider (new request) on INSERT.
-- ----------------------------------------------------------------------------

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
  v_is_admin_actor boolean;
  v_is_parent_cancel boolean;
BEGIN
  SELECT
    pp.user_id,
    COALESCE(NULLIF(btrim(dc.name), ''), 'Daycare Centre')
  INTO v_provider_user_id, v_center_name
  FROM public.daycare_centers dc
  LEFT JOIN public.provider_profiles pp ON pp.id = dc.provider_id
  WHERE dc.id = NEW.center_id;

  v_center_name := COALESCE(NULLIF(btrim(v_center_name), ''), 'Daycare Centre');

  IF TG_OP = 'INSERT' THEN
    IF v_provider_user_id IS NOT NULL THEN
      INSERT INTO public.notifications (
        user_id, type, title, body, related_booking_id, related_center_id
      )
      VALUES (
        v_provider_user_id,
        'booking_requested',
        'New booking request',
        format('A parent requested a %s booking at %s.', NEW.booking_type, v_center_name),
        NEW.id,
        NEW.center_id
      );
    END IF;

    INSERT INTO public.notifications (
      user_id, type, title, body, related_booking_id, related_center_id
    )
    VALUES (
      NEW.parent_id,
      'booking_requested',
      'Booking request submitted',
      format(
        'Your %s booking request at %s is pending review by the centre.',
        NEW.booking_type,
        v_center_name
      ),
      NEW.id,
      NEW.center_id
    );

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

    v_is_admin_actor := (
      NEW.status_changed_by IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM public.admin_users au
        WHERE au.user_id = NEW.status_changed_by
          AND au.is_active = true
      )
    );

    v_is_parent_cancel := (
      NEW.status = 'cancelled'
      AND NOT v_is_admin_actor
      AND NEW.status_changed_by = NEW.parent_id
    );

    IF v_is_parent_cancel THEN
      IF v_provider_user_id IS NOT NULL THEN
        INSERT INTO public.notifications (
          user_id, type, title, body, related_booking_id, related_center_id
        )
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
      INSERT INTO public.notifications (
        user_id, type, title, body, related_booking_id, related_center_id
      )
      VALUES (
        NEW.parent_id,
        v_notif_type,
        format('Booking %s', NEW.status),
        CASE
          WHEN NEW.status = 'cancelled' AND v_is_admin_actor THEN
            format('Your booking at %s was cancelled by platform administration.', v_center_name)
          ELSE
            format('Your booking at %s is now %s.', v_center_name, NEW.status)
        END,
        NEW.id,
        NEW.center_id
      );

      -- Notify provider only when an active administrator cancels.
      IF NEW.status = 'cancelled'
         AND v_is_admin_actor
         AND v_provider_user_id IS NOT NULL THEN
        INSERT INTO public.notifications (
          user_id, type, title, body, related_booking_id, related_center_id
        )
        VALUES (
          v_provider_user_id,
          'booking_cancelled',
          'Booking cancelled by administrator',
          format('A booking at %s was cancelled by platform administration.', v_center_name),
          NEW.id,
          NEW.center_id
        );
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.notify_booking_events() FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
