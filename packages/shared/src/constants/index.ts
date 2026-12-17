/**
 * Shared Fieldly constants.
 * Server-side `app_settings` and `customers` remain the authoritative values.
 */

export const APP_NAME = 'Fieldly';
export const APP_TAGLINE = 'Every Visit. Every Location. Every Record.';

export const PLANNED_DAILY_CUSTOMER_TARGET = 35;

/** Default app/reporting timezone (all DB timestamps stored in UTC timestamptz). */
export const DEFAULT_TIMEZONE = 'Asia/Kolkata';

/** Default maximum allowed GPS horizontal accuracy in meters (adjustable in app_settings). */
export const DEFAULT_MAX_GPS_ACCURACY_METERS = 20;

/** Default per-customer geofence radius in meters (adjustable in app_settings & per customer). */
export const DEFAULT_GEOFENCE_RADIUS_METERS = 20;

/** Punch OUT is disabled for v1 (adjustable in app_settings.punch_out_required). */
export const DEFAULT_PUNCH_OUT_REQUIRED = false;

/**
 * Database table names matching supabase/migrations/20261217000001_initial_schema.sql.
 */
export const TABLES = {
  APP_SETTINGS: 'app_settings',
  PROFILES: 'profiles',
  CUSTOMERS: 'customers',
  EMPLOYEE_CUSTOMERS: 'employee_customers',
  DAILY_ASSIGNMENTS: 'daily_assignments',
  VISITS: 'visits',
  ATTENDANCE_EVENTS: 'attendance_events',
  DEVICE_REGISTRATIONS: 'device_registrations',
  AUDIT_LOGS: 'audit_logs',
} as const;
