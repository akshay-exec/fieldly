-- =============================================================================
-- Fieldly — Once-Per-Day Punch Rule with One-Time Admin "Allow Re-visit"
-- File: 20261220000001_once_per_day_unless_assigned.sql
--
-- Rule:
--   - An employee can punch in at a given customer only ONCE per day.
--   - An admin can grant a one-time "Allow Re-visit" by setting
--     `daily_assignments.allow_revisit = true` for that employee, customer, and date.
--   - When the employee uses that re-visit, `allow_revisit` is automatically
--     reset to `false` inside the same database transaction.
-- =============================================================================

ALTER TABLE public.daily_assignments
  ADD COLUMN IF NOT EXISTS allow_revisit boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.record_punch_in(
  p_customer_id uuid,
  p_idempotency_key uuid,
  p_latitude double precision,
  p_longitude double precision,
  p_accuracy_meters double precision,
  p_client_captured_at timestamptz DEFAULT NULL,
  p_is_offline_sync boolean DEFAULT false,
  p_device_registration_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_employee_id uuid := auth.uid();
  v_now timestamptz := now();
  v_settings public.app_settings%ROWTYPE;
  v_customer public.customers%ROWTYPE;
  v_existing public.attendance_events%ROWTYPE;
  v_existing_visit public.visits%ROWTYPE;
  v_device_id uuid := NULL;
  v_point geography(Point, 4326);
  v_distance double precision;
  v_visit_date date;
  v_assignment_id uuid;
  v_allow_revisit boolean := false;
  v_is_planned boolean := false;
  v_already_visited boolean := false;
  v_status public.visit_status;
  v_visit_id uuid;
  v_event_id uuid;
  v_place_label text;
BEGIN
  -- 1. Authenticate & check active profile
  IF v_employee_id IS NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'UNAUTHENTICATED',
      'message', 'You must be signed in to punch in.'
    );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = v_employee_id AND is_active = true
  ) THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'ACCOUNT_INACTIVE',
      'message', 'Your account is inactive. Please contact your administrator.'
    );
  END IF;

  -- 2. Validate required parameters
  IF p_customer_id IS NULL OR p_idempotency_key IS NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'INVALID_INPUT',
      'message', 'Customer and idempotency key are required.'
    );
  END IF;

  IF p_latitude IS NULL OR p_latitude < -90 OR p_latitude > 90
     OR p_longitude IS NULL OR p_longitude < -180 OR p_longitude > 180
     OR p_accuracy_meters IS NULL OR p_accuracy_meters < 0 THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'INVALID_LOCATION',
      'message', 'Valid GPS coordinates and accuracy are required.'
    );
  END IF;

  -- 3. Idempotency check (safe retries & offline queue replays)
  SELECT * INTO v_existing
  FROM public.attendance_events
  WHERE idempotency_key = p_idempotency_key;

  IF FOUND THEN
    IF v_existing.employee_id <> v_employee_id THEN
      RETURN jsonb_build_object(
        'success', false,
        'code', 'IDEMPOTENCY_CONFLICT',
        'message', 'This request key cannot be reused.'
      );
    END IF;

    SELECT * INTO v_existing_visit
    FROM public.visits
    WHERE id = v_existing.visit_id;

    RETURN jsonb_build_object(
      'success', true,
      'duplicate', true,
      'visit_id', v_existing.visit_id,
      'event_id', v_existing.id,
      'server_timestamp', v_existing.server_timestamp,
      'visit_date', v_existing_visit.visit_date,
      'distance_meters', round(v_existing.distance_meters::numeric, 1),
      'place_label', v_existing.place_label,
      'is_planned', v_existing_visit.is_planned,
      'status', v_existing_visit.status
    );
  END IF;

  -- 4. Load adjustable server settings
  SELECT * INTO v_settings
  FROM public.app_settings
  WHERE id = 1;

  -- 5. Verify optional device registration belongs to this employee
  IF p_device_registration_id IS NOT NULL THEN
    SELECT id INTO v_device_id
    FROM public.device_registrations
    WHERE id = p_device_registration_id
      AND employee_id = v_employee_id
      AND is_active = true;
  END IF;

  -- 6. Validate customer exists & is active
  SELECT * INTO v_customer
  FROM public.customers
  WHERE id = p_customer_id
    AND is_active = true;

  IF NOT FOUND THEN
    INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
    VALUES (
      v_employee_id,
      'punch_in.rejected_customer_inactive',
      'customers',
      p_customer_id,
      jsonb_build_object('accuracy_meters', p_accuracy_meters)
    );

    RETURN jsonb_build_object(
      'success', false,
      'code', 'CUSTOMER_INACTIVE',
      'message', 'This customer is inactive or unavailable.'
    );
  END IF;

  -- 7. Check today's date, assignment, and once-per-day rule
  v_visit_date := (v_now AT TIME ZONE v_settings.default_timezone)::date;

  SELECT id, allow_revisit
  INTO v_assignment_id, v_allow_revisit
  FROM public.daily_assignments
  WHERE employee_id = v_employee_id
    AND customer_id = v_customer.id
    AND assignment_date = v_visit_date;

  v_is_planned := v_assignment_id IS NOT NULL;
  v_allow_revisit := COALESCE(v_allow_revisit, false);

  v_already_visited := EXISTS (
    SELECT 1
    FROM public.visits
    WHERE employee_id = v_employee_id
      AND customer_id = v_customer.id
      AND visit_date = v_visit_date
  );

  IF v_already_visited AND NOT v_allow_revisit THEN
    INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
    VALUES (
      v_employee_id,
      'punch_in.rejected_already_visited_today',
      'customers',
      v_customer.id,
      jsonb_build_object('visit_date', v_visit_date)
    );

    RETURN jsonb_build_object(
      'success', false,
      'code', 'ALREADY_VISITED_TODAY',
      'message', format('You have already punched in at %s today.', v_customer.name)
    );
  END IF;

  v_place_label := CASE
    WHEN v_customer.address IS NOT NULL AND length(trim(v_customer.address)) > 0
      THEN v_customer.name || ' — ' || v_customer.address
    ELSE v_customer.name
  END;

  -- 8. Enforce GPS accuracy threshold
  IF p_accuracy_meters > v_settings.max_gps_accuracy_meters THEN
    INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
    VALUES (
      v_employee_id,
      'punch_in.rejected_low_accuracy',
      'customers',
      v_customer.id,
      jsonb_build_object(
        'accuracy_meters', p_accuracy_meters,
        'max_allowed_accuracy_meters', v_settings.max_gps_accuracy_meters,
        'is_offline_sync', p_is_offline_sync
      )
    );

    RETURN jsonb_build_object(
      'success', false,
      'code', 'GPS_ACCURACY_TOO_LOW',
      'message', format(
        'GPS accuracy is %sm (must be within %sm). Please move to an open spot and retry.',
        round(p_accuracy_meters::numeric, 1),
        v_settings.max_gps_accuracy_meters
      ),
      'accuracy_meters', round(p_accuracy_meters::numeric, 1),
      'max_accuracy_meters', v_settings.max_gps_accuracy_meters
    );
  END IF;

  -- 9. Compute exact server-side PostGIS distance
  v_point := ST_SetSRID(ST_MakePoint(p_longitude, p_latitude), 4326)::geography;
  v_distance := ST_Distance(v_customer.location, v_point);

  IF v_distance > v_customer.geofence_radius_meters THEN
    INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
    VALUES (
      v_employee_id,
      'punch_in.rejected_outside_geofence',
      'customers',
      v_customer.id,
      jsonb_build_object(
        'distance_meters', round(v_distance::numeric, 1),
        'allowed_radius_meters', v_customer.geofence_radius_meters,
        'accuracy_meters', p_accuracy_meters,
        'is_offline_sync', p_is_offline_sync
      )
    );

    RETURN jsonb_build_object(
      'success', false,
      'code', 'OUTSIDE_GEOFENCE',
      'message', format(
        'You cannot punch in outside customer premises. You are %sm away (allowed: %sm).',
        round(v_distance::numeric, 1),
        v_customer.geofence_radius_meters
      ),
      'distance_meters', round(v_distance::numeric, 1),
      'allowed_radius_meters', v_customer.geofence_radius_meters
    );
  END IF;

  v_status := CASE WHEN v_settings.punch_out_required THEN 'in_progress' ELSE 'completed' END;

  -- 10. Create visit & immutable attendance event atomically
  BEGIN
    INSERT INTO public.visits (
      employee_id,
      customer_id,
      daily_assignment_id,
      visit_date,
      status,
      is_planned,
      punch_in_at
    )
    VALUES (
      v_employee_id,
      v_customer.id,
      v_assignment_id,
      v_visit_date,
      v_status,
      v_is_planned,
      v_now
    )
    RETURNING id INTO v_visit_id;
  EXCEPTION WHEN unique_violation THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'ACTIVE_VISIT_EXISTS',
      'message', 'You already have an active visit in progress. Please complete it first.'
    );
  END;

  -- Consume the one-time re-visit override when used.
  IF v_already_visited AND v_allow_revisit AND v_assignment_id IS NOT NULL THEN
    UPDATE public.daily_assignments
    SET allow_revisit = false
    WHERE id = v_assignment_id;
  END IF;

  INSERT INTO public.attendance_events (
    visit_id,
    employee_id,
    customer_id,
    event_type,
    idempotency_key,
    latitude,
    longitude,
    accuracy_meters,
    distance_meters,
    within_geofence,
    place_label,
    client_captured_at,
    server_timestamp,
    is_offline_sync,
    device_registration_id
  )
  VALUES (
    v_visit_id,
    v_employee_id,
    v_customer.id,
    'punch_in',
    p_idempotency_key,
    p_latitude,
    p_longitude,
    p_accuracy_meters,
    v_distance,
    true,
    v_place_label,
    p_client_captured_at,
    v_now,
    p_is_offline_sync,
    v_device_id
  )
  RETURNING id INTO v_event_id;

  INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    v_employee_id,
    'punch_in.recorded',
    'visits',
    v_visit_id,
    jsonb_build_object(
      'customer_id', v_customer.id,
      'distance_meters', round(v_distance::numeric, 1),
      'allowed_radius_meters', v_customer.geofence_radius_meters,
      'accuracy_meters', round(p_accuracy_meters::numeric, 1),
      'is_planned', v_is_planned,
      'is_revisit', v_already_visited,
      'is_offline_sync', p_is_offline_sync
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'duplicate', false,
    'visit_id', v_visit_id,
    'event_id', v_event_id,
    'server_timestamp', v_now,
    'visit_date', v_visit_date,
    'distance_meters', round(v_distance::numeric, 1),
    'allowed_radius_meters', v_customer.geofence_radius_meters,
    'place_label', v_place_label,
    'is_planned', v_is_planned,
    'status', v_status
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_punch_in(uuid, uuid, double precision, double precision, double precision, timestamptz, boolean, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_punch_in(uuid, uuid, double precision, double precision, double precision, timestamptz, boolean, uuid) TO authenticated;
