-- =============================================================================
-- Fieldly Migration: Admin Delete User RPC
-- =============================================================================
-- Allows an active administrator to permanently delete an employee or admin
-- account (their attendance events, visits, assignments, profile, and login
-- in auth.users). Prevents an admin from deleting their own account.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.delete_user_as_admin(
  p_user_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_admin_id uuid := auth.uid();
  v_deleted_events integer := 0;
  v_deleted_visits integer := 0;
  v_deleted_assignments integer := 0;
  v_deleted_name text;
  v_deleted_role public.user_role;
BEGIN
  IF v_admin_id IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only active administrators can delete user accounts.'
      USING ERRCODE = '42501';
  END IF;

  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'User ID is required.'
      USING ERRCODE = '22023';
  END IF;

  IF p_user_id = v_admin_id THEN
    RAISE EXCEPTION 'You cannot delete your own administrator account.'
      USING ERRCODE = '22023';
  END IF;

  SELECT full_name, role INTO v_deleted_name, v_deleted_role
  FROM public.profiles
  WHERE id = p_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'User profile not found.'
      USING ERRCODE = 'P0002';
  END IF;

  -- 1. Remove attendance_events linked to this user or their visits
  --    (required because attendance_events.visit_id / employee_id use RESTRICT).
  DELETE FROM public.attendance_events ae
  WHERE ae.employee_id = p_user_id
     OR ae.visit_id IN (SELECT id FROM public.visits WHERE employee_id = p_user_id);
  GET DIAGNOSTICS v_deleted_events = ROW_COUNT;

  -- 2. Remove visits for this user.
  DELETE FROM public.visits
  WHERE employee_id = p_user_id;
  GET DIAGNOSTICS v_deleted_visits = ROW_COUNT;

  -- 3. Remove daily assignments & customer links & devices.
  DELETE FROM public.daily_assignments
  WHERE employee_id = p_user_id;
  GET DIAGNOSTICS v_deleted_assignments = ROW_COUNT;

  DELETE FROM public.employee_customers
  WHERE employee_id = p_user_id;

  DELETE FROM public.device_registrations
  WHERE employee_id = p_user_id;

  -- 4. Null out actor_id on any audit logs created by this user before deleting profile/auth.
  UPDATE public.audit_logs
  SET actor_id = NULL
  WHERE actor_id = p_user_id;

  -- 5. Delete profile and auth user login permanently.
  DELETE FROM public.profiles
  WHERE id = p_user_id;

  DELETE FROM auth.users
  WHERE id = p_user_id;

  -- 6. Record audit entry for traceability.
  INSERT INTO public.audit_logs (
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  ) VALUES (
    v_admin_id,
    'admin.delete_user',
    'profile',
    p_user_id,
    jsonb_build_object(
      'full_name', v_deleted_name,
      'role', v_deleted_role,
      'deleted_events', v_deleted_events,
      'deleted_visits', v_deleted_visits,
      'deleted_assignments', v_deleted_assignments
    )
  );

  RETURN jsonb_build_object(
    'deleted_events', v_deleted_events,
    'deleted_visits', v_deleted_visits,
    'deleted_assignments', v_deleted_assignments
  );
END;
$$;

REVOKE ALL ON FUNCTION public.delete_user_as_admin(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_user_as_admin(uuid) TO authenticated;
