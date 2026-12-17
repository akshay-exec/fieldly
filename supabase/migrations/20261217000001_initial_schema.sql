-- =============================================================================
-- Fieldly — Initial Database Schema Migration
-- File: 20261217000001_initial_schema.sql
--
-- Scope:
--   - PostGIS extension for geographic storage and distance calculation
--   - Core tables: profiles, customers, employee_customers, daily_assignments,
--     visits, attendance_events, device_registrations, audit_logs
--   - Singleton config table: app_settings (adjustable radius, accuracy, mode)
--   - Strict Row Level Security (RLS) on every table
--   - Authoritative server-side Punch IN RPC: public.record_punch_in(...)
--
-- Key Business Rules:
--   - Employees can view all active customers (planned + unplanned visits)
--   - Admins can deactivate (soft-delete) or delete customers with no history
--   - Punch OUT is disabled for v1 (app_settings.punch_out_required = false),
--     while schema columns/enums remain ready to enable it later
--   - Default geofence radius: 20m (adjustable globally & per customer)
--   - Default max GPS accuracy: 20m (adjustable globally)
--   - All timestamps stored in UTC (timestamptz); default display/day TZ: Asia/Kolkata
-- =============================================================================

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- Allow unqualified PostGIS types/functions regardless of install schema.
SET search_path = public, extensions;

-- -----------------------------------------------------------------------------
-- 1. Enums
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'user_role') THEN
    CREATE TYPE public.user_role AS ENUM ('employee', 'admin');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'visit_status') THEN
    CREATE TYPE public.visit_status AS ENUM ('in_progress', 'completed', 'cancelled');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'attendance_event_type') THEN
    CREATE TYPE public.attendance_event_type AS ENUM ('punch_in', 'punch_out');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'device_platform') THEN
    CREATE TYPE public.device_platform AS ENUM ('ios', 'android', 'web');
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 2. Utility Trigger Functions
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_geo_point()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, extensions
AS $$
BEGIN
  NEW.location := ST_SetSRID(ST_MakePoint(NEW.longitude, NEW.latitude), 4326)::geography;
  RETURN NEW;
END;
$$;

-- -----------------------------------------------------------------------------
-- 3. App Settings (Singleton Row)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.app_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  default_geofence_radius_meters integer NOT NULL DEFAULT 20 CHECK (default_geofence_radius_meters > 0),
  max_gps_accuracy_meters double precision NOT NULL DEFAULT 20 CHECK (max_gps_accuracy_meters > 0),
  punch_out_required boolean NOT NULL DEFAULT false,
  default_timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.app_settings (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

DROP TRIGGER IF EXISTS trg_app_settings_updated_at ON public.app_settings;
CREATE TRIGGER trg_app_settings_updated_at
  BEFORE UPDATE ON public.app_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 4. Profiles (extends auth.users)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL DEFAULT '',
  phone text,
  role public.user_role NOT NULL DEFAULT 'employee',
  timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Auto-create an employee profile whenever a user is created in Supabase Auth.
-- Never trusts client-supplied metadata for role elevation.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, role, is_active)
  VALUES (
    NEW.id,
    COALESCE(NULLIF(trim(NEW.raw_user_meta_data ->> 'full_name'), ''), split_part(COALESCE(NEW.email, ''), '@', 1)),
    'employee',
    true
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- RLS Helper Functions (SECURITY DEFINER avoids recursive RLS policies)
CREATE OR REPLACE FUNCTION public.is_active_user()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND role = 'admin'
      AND is_active = true
  );
$$;

REVOKE ALL ON FUNCTION public.is_active_user() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_active_user() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

-- -----------------------------------------------------------------------------
-- 5. Customers
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text UNIQUE,
  name text NOT NULL CHECK (length(trim(name)) > 0),
  address text,
  latitude double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  location geography(Point, 4326) NOT NULL,
  geofence_radius_meters integer NOT NULL DEFAULT 20 CHECK (geofence_radius_meters > 0),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_customers_location ON public.customers USING gist (location);
CREATE INDEX IF NOT EXISTS idx_customers_active_name ON public.customers (is_active, name);

DROP TRIGGER IF EXISTS trg_customers_sync_geo ON public.customers;
CREATE TRIGGER trg_customers_sync_geo
  BEFORE INSERT OR UPDATE OF latitude, longitude ON public.customers
  FOR EACH ROW EXECUTE FUNCTION public.sync_geo_point();

DROP TRIGGER IF EXISTS trg_customers_updated_at ON public.customers;
CREATE TRIGGER trg_customers_updated_at
  BEFORE UPDATE ON public.customers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 6. Employee Customers (regular pool for scaling multi-employee teams)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.employee_customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  is_active boolean NOT NULL DEFAULT true,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (employee_id, customer_id)
);

CREATE INDEX IF NOT EXISTS idx_employee_customers_employee ON public.employee_customers (employee_id, is_active);

-- -----------------------------------------------------------------------------
-- 7. Daily Assignments (optional planned visit route)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.daily_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  assignment_date date NOT NULL,
  sequence_order integer CHECK (sequence_order IS NULL OR sequence_order > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (employee_id, customer_id, assignment_date)
);

CREATE INDEX IF NOT EXISTS idx_daily_assignments_emp_date
  ON public.daily_assignments (employee_id, assignment_date, sequence_order);

-- -----------------------------------------------------------------------------
-- 8. Device Registrations
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.device_registrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  device_identifier text NOT NULL CHECK (length(trim(device_identifier)) > 0),
  platform public.device_platform NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  last_seen_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (employee_id, device_identifier)
);

-- -----------------------------------------------------------------------------
-- 9. Visits
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.visits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  daily_assignment_id uuid REFERENCES public.daily_assignments(id) ON DELETE SET NULL,
  visit_date date NOT NULL,
  status public.visit_status NOT NULL DEFAULT 'completed',
  is_planned boolean NOT NULL DEFAULT false,
  punch_in_at timestamptz NOT NULL DEFAULT now(),
  punch_out_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (punch_out_at IS NULL OR punch_out_at >= punch_in_at)
);

-- Prevent multiple simultaneous in_progress visits when punch-out mode is enabled.
CREATE UNIQUE INDEX IF NOT EXISTS idx_visits_one_active_per_employee
  ON public.visits (employee_id)
  WHERE status = 'in_progress';

CREATE INDEX IF NOT EXISTS idx_visits_employee_date ON public.visits (employee_id, visit_date DESC);
CREATE INDEX IF NOT EXISTS idx_visits_customer_date ON public.visits (customer_id, visit_date DESC);

DROP TRIGGER IF EXISTS trg_visits_updated_at ON public.visits;
CREATE TRIGGER trg_visits_updated_at
  BEFORE UPDATE ON public.visits
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 10. Attendance Events (immutable append-only ledger)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.attendance_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  visit_id uuid NOT NULL REFERENCES public.visits(id) ON DELETE RESTRICT,
  employee_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  event_type public.attendance_event_type NOT NULL,
  idempotency_key uuid NOT NULL UNIQUE,
  latitude double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  location geography(Point, 4326) NOT NULL,
  accuracy_meters double precision NOT NULL CHECK (accuracy_meters >= 0),
  distance_meters double precision NOT NULL CHECK (distance_meters >= 0),
  within_geofence boolean NOT NULL,
  place_label text,
  client_captured_at timestamptz,
  server_timestamp timestamptz NOT NULL DEFAULT now(),
  is_offline_sync boolean NOT NULL DEFAULT false,
  device_registration_id uuid REFERENCES public.device_registrations(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (visit_id, event_type)
);

CREATE INDEX IF NOT EXISTS idx_attendance_events_location ON public.attendance_events USING gist (location);
CREATE INDEX IF NOT EXISTS idx_attendance_events_employee_ts ON public.attendance_events (employee_id, server_timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_attendance_events_customer_ts ON public.attendance_events (customer_id, server_timestamp DESC);

DROP TRIGGER IF EXISTS trg_attendance_events_sync_geo ON public.attendance_events;
CREATE TRIGGER trg_attendance_events_sync_geo
  BEFORE INSERT ON public.attendance_events
  FOR EACH ROW EXECUTE FUNCTION public.sync_geo_point();

-- -----------------------------------------------------------------------------
-- 11. Audit Logs (immutable append-only trail)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON public.audit_logs (entity_type, entity_id);

-- -----------------------------------------------------------------------------
-- 12. Row Level Security (RLS) Policies
-- -----------------------------------------------------------------------------
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.device_registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.visits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- app_settings
CREATE POLICY "Authenticated users can read app settings"
  ON public.app_settings FOR SELECT
  TO authenticated
  USING (public.is_active_user());

CREATE POLICY "Admins can update app settings"
  ON public.app_settings FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- profiles
CREATE POLICY "Users can read own profile"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (id = auth.uid() OR public.is_admin());

CREATE POLICY "Admins can update profiles"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- customers (employees see all active customers; admins see and manage all)
CREATE POLICY "Active users can read active customers"
  ON public.customers FOR SELECT
  TO authenticated
  USING ((is_active = true AND public.is_active_user()) OR public.is_admin());

CREATE POLICY "Admins can insert customers"
  ON public.customers FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY "Admins can update customers"
  ON public.customers FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "Admins can delete customers without history"
  ON public.customers FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- employee_customers
CREATE POLICY "Employees read own customer links"
  ON public.employee_customers FOR SELECT
  TO authenticated
  USING (employee_id = auth.uid() OR public.is_admin());

CREATE POLICY "Admins manage employee customer links"
  ON public.employee_customers FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- daily_assignments
CREATE POLICY "Employees read own daily assignments"
  ON public.daily_assignments FOR SELECT
  TO authenticated
  USING (employee_id = auth.uid() OR public.is_admin());

CREATE POLICY "Admins manage daily assignments"
  ON public.daily_assignments FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- device_registrations
CREATE POLICY "Employees read own devices"
  ON public.device_registrations FOR SELECT
  TO authenticated
  USING (employee_id = auth.uid() OR public.is_admin());

CREATE POLICY "Employees register own devices"
  ON public.device_registrations FOR INSERT
  TO authenticated
  WITH CHECK (employee_id = auth.uid() AND public.is_active_user());

CREATE POLICY "Employees update own devices or admins manage all"
  ON public.device_registrations FOR UPDATE
  TO authenticated
  USING ((employee_id = auth.uid() AND public.is_active_user()) OR public.is_admin())
  WITH CHECK ((employee_id = auth.uid() AND public.is_active_user()) OR public.is_admin());

-- visits (writes strictly via server-side RPCs)
CREATE POLICY "Employees read own visits"
  ON public.visits FOR SELECT
  TO authenticated
  USING (employee_id = auth.uid() OR public.is_admin());

-- attendance_events (immutable; writes strictly via server-side RPCs)
CREATE POLICY "Employees read own attendance events"
  ON public.attendance_events FOR SELECT
  TO authenticated
  USING (employee_id = auth.uid() OR public.is_admin());

-- audit_logs (admins read-only; writes strictly via server-side functions/triggers)
CREATE POLICY "Admins read audit logs"
  ON public.audit_logs FOR SELECT
  TO authenticated
  USING (public.is_admin());

-- -----------------------------------------------------------------------------
-- 13. Authoritative Server-Side Punch IN RPC
-- -----------------------------------------------------------------------------
-- Derives employee identity from auth.uid(), validates GPS accuracy & PostGIS
-- distance, guarantees idempotency, logs rejected attempts, and stamps UTC time.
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
  v_is_planned boolean := false;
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

  v_place_label := CASE
    WHEN v_customer.address IS NOT NULL AND length(trim(v_customer.address)) > 0
      THEN v_customer.name || ' — ' || v_customer.address
    ELSE v_customer.name
  END;

  -- 7. Enforce GPS accuracy threshold (default 20m, adjustable in app_settings)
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

  -- 8. Compute exact server-side PostGIS distance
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

  -- 9. Check planned assignment for today (in configured timezone)
  v_visit_date := (v_now AT TIME ZONE v_settings.default_timezone)::date;

  SELECT id INTO v_assignment_id
  FROM public.daily_assignments
  WHERE employee_id = v_employee_id
    AND customer_id = v_customer.id
    AND assignment_date = v_visit_date;

  v_is_planned := v_assignment_id IS NOT NULL;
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

-- -----------------------------------------------------------------------------
-- 14. Explicit Least-Privilege Table Grants (RLS enforces row-level access)
-- -----------------------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO authenticated, service_role;

GRANT SELECT ON TABLE
  public.app_settings,
  public.profiles,
  public.customers,
  public.employee_customers,
  public.daily_assignments,
  public.device_registrations,
  public.visits,
  public.attendance_events,
  public.audit_logs
TO authenticated;

GRANT UPDATE ON TABLE public.app_settings, public.profiles TO authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE
  public.customers,
  public.employee_customers,
  public.daily_assignments
TO authenticated;
GRANT INSERT, UPDATE ON TABLE public.device_registrations TO authenticated;

GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT ALL ON ALL ROUTINES IN SCHEMA public TO service_role;
