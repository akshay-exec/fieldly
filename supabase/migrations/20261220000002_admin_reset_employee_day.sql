-- =============================================================================
-- Fieldly Migration: Admin Reset Employee Day RPC
-- =============================================================================
-- Allows an active administrator to permanently reset a single employee's
-- day (today's attendance events, visits, and daily planned assignments)
-- while recording an audit log entry for traceability.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.reset_employee_day_as_admin(
  p_employee_id uuid,
  p_date date
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id uuid := auth.uid();
  v_deleted_events integer := 0;
  v_deleted_visits integer := 0;
  v_deleted_assignments integer := 0;
BEGIN
  IF v_admin_id IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only active administrators can reset daily attendance data.'
      USING ERRCODE = '42501';
  END IF;

  IF p_employee_id IS NULL OR p_date IS NULL THEN
    RAISE EXCEPTION 'Employee ID and date are required.'
      USING ERRCODE = '22023';
  END IF;

  -- 1. Remove attendance_events linked to this employee's visits on p_date
  --    (required because attendance_events.visit_id uses ON DELETE RESTRICT).
  DELETE FROM public.attendance_events ae
  USING public.visits v
  WHERE ae.visit_id = v.id
    AND v.employee_id = p_employee_id
    AND v.visit_date = p_date;
  GET DIAGNOSTICS v_deleted_events = ROW_COUNT;

  -- 2. Remove visits for this employee on p_date.
  DELETE FROM public.visits
  WHERE employee_id = p_employee_id
    AND visit_date = p_date;
  GET DIAGNOSTICS v_deleted_visits = ROW_COUNT;

  -- 3. Remove daily planned assignments for this employee on p_date.
  DELETE FROM public.daily_assignments
  WHERE employee_id = p_employee_id
    AND assignment_date = p_date;
  GET DIAGNOSTICS v_deleted_assignments = ROW_COUNT;

  -- 4. Write audit log entry so resets remain traceable.
  INSERT INTO public.audit_logs (
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  ) VALUES (
    v_admin_id,
    'admin.reset_employee_day',
    'profile',
    p_employee_id,
    jsonb_build_object(
      'date', p_date,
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

REVOKE ALL ON FUNCTION public.reset_employee_day_as_admin(uuid, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reset_employee_day_as_admin(uuid, date) TO authenticated;
