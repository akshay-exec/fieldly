-- =============================================================================
-- Fieldly Migration: Blocked Attempts Toggle & Database Reset RPC
-- =============================================================================
-- 1. Adds app_settings.show_blocked_attempts (admin toggle in Configuration).
-- 2. Adds public.reset_blocked_attempts_as_admin() RPC so admins can clear
--    blocked Punch IN entries (punch_in.rejected%) from audit_logs.
--    Note: The mobile Admin Console also filters strictly to today's date in
--    the reporting timezone so the display auto-resets every day at midnight.
-- =============================================================================

ALTER TABLE public.app_settings
  ADD COLUMN IF NOT EXISTS show_blocked_attempts boolean NOT NULL DEFAULT true;

CREATE OR REPLACE FUNCTION public.reset_blocked_attempts_as_admin()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id uuid := auth.uid();
  v_deleted integer := 0;
BEGIN
  IF v_admin_id IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only active administrators can reset blocked attempts.'
      USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.audit_logs
  WHERE action LIKE 'punch_in.rejected%';
  GET DIAGNOSTICS v_deleted = ROW_COUNT;

  RETURN v_deleted;
END;
$$;

REVOKE ALL ON FUNCTION public.reset_blocked_attempts_as_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reset_blocked_attempts_as_admin() TO authenticated;
