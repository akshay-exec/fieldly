-- =============================================================================
-- Fieldly — Grant Table & Function Permissions (Defense in Depth)
-- File: 20261217000002_grant_table_permissions.sql
--
-- Fixes "permission denied for table profiles" (and other public tables) when
-- Supabase projects do not auto-grant table privileges to `authenticated` /
-- `service_role`. Row Level Security (RLS) policies remain the row-level gate.
-- =============================================================================

GRANT USAGE ON SCHEMA public TO authenticated, service_role;

-- Read access for authenticated users (filtered strictly by RLS policies).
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

-- Controlled write privileges (still strictly enforced by RLS policies).
GRANT UPDATE ON TABLE public.app_settings, public.profiles TO authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE
  public.customers,
  public.employee_customers,
  public.daily_assignments
TO authenticated;
GRANT INSERT, UPDATE ON TABLE public.device_registrations TO authenticated;

-- Intentionally NO INSERT/UPDATE/DELETE grants for `authenticated` on:
--   - public.visits
--   - public.attendance_events
--   - public.audit_logs
-- Those tables are written strictly by server-side RPCs/triggers.

-- Trusted server-side role (used only in server-only API routes / Edge Functions).
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT ALL ON ALL ROUTINES IN SCHEMA public TO service_role;

-- Ensure RPC & helper function execute grants are present.
GRANT EXECUTE ON FUNCTION public.is_active_user() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_punch_in(
  uuid, uuid, double precision, double precision, double precision, timestamptz, boolean, uuid
) TO authenticated;
