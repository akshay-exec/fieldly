/**
 * TypeScript interfaces mirroring supabase/migrations/20261217000001_initial_schema.sql.
 *
 * Once applied in Supabase, you can also regenerate authoritative types with:
 *   npx supabase gen types typescript --local > packages/shared/src/types/database.ts
 */

import type { AttendanceEventType, UserRole, VisitStatus } from './domain';

export interface AppSettingsRecord {
  id: number;
  default_geofence_radius_meters: number;
  max_gps_accuracy_meters: number;
  punch_out_required: boolean;
  show_blocked_attempts: boolean;
  default_timezone: string;
  updated_at: string;
}

export interface ProfileRecord {
  id: string;
  full_name: string;
  phone: string | null;
  role: UserRole;
  timezone: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface CustomerRecord {
  id: string;
  code: string | null;
  name: string;
  address: string | null;
  latitude: number;
  longitude: number;
  geofence_radius_meters: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface EmployeeCustomerRecord {
  id: string;
  employee_id: string;
  customer_id: string;
  is_active: boolean;
  assigned_at: string;
}

export interface DailyAssignmentRecord {
  id: string;
  employee_id: string;
  customer_id: string;
  /** Date string (YYYY-MM-DD) in organization timezone (default: Asia/Kolkata). */
  assignment_date: string;
  sequence_order: number | null;
  /** One-time admin override allowing a second Punch IN on the same day. */
  allow_revisit: boolean;
  created_at: string;
}

export interface VisitRecord {
  id: string;
  employee_id: string;
  customer_id: string;
  daily_assignment_id: string | null;
  /** Date string (YYYY-MM-DD) in organization timezone (default: Asia/Kolkata). */
  visit_date: string;
  status: VisitStatus;
  is_planned: boolean;
  /** Authoritative UTC server timestamp. */
  punch_in_at: string;
  /** Authoritative UTC server timestamp (null when punch-out is disabled). */
  punch_out_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AttendanceEventRecord {
  id: string;
  visit_id: string;
  employee_id: string;
  customer_id: string;
  event_type: AttendanceEventType;
  idempotency_key: string;
  latitude: number;
  longitude: number;
  accuracy_meters: number;
  distance_meters: number;
  within_geofence: boolean;
  place_label: string | null;
  client_captured_at: string | null;
  /** Authoritative UTC server timestamp. */
  server_timestamp: string;
  is_offline_sync: boolean;
  device_registration_id: string | null;
  created_at: string;
}

export interface DeviceRegistrationRecord {
  id: string;
  employee_id: string;
  device_identifier: string;
  platform: 'ios' | 'android' | 'web';
  is_active: boolean;
  last_seen_at: string | null;
  created_at: string;
}

export interface AuditLogRecord {
  id: string;
  actor_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export type PunchInErrorCode =
  | 'UNAUTHENTICATED'
  | 'ACCOUNT_INACTIVE'
  | 'INVALID_INPUT'
  | 'INVALID_LOCATION'
  | 'IDEMPOTENCY_CONFLICT'
  | 'CUSTOMER_INACTIVE'
  | 'ALREADY_VISITED_TODAY'
  | 'GPS_ACCURACY_TOO_LOW'
  | 'OUTSIDE_GEOFENCE'
  | 'ACTIVE_VISIT_EXISTS';

export interface PunchInSuccessResult {
  success: true;
  duplicate: boolean;
  visit_id: string;
  event_id: string;
  server_timestamp: string;
  visit_date: string;
  distance_meters: number;
  allowed_radius_meters?: number;
  place_label: string | null;
  is_planned: boolean;
  status: VisitStatus;
}

export interface PunchInFailureResult {
  success: false;
  code: PunchInErrorCode;
  message: string;
  distance_meters?: number;
  allowed_radius_meters?: number;
  accuracy_meters?: number;
  max_accuracy_meters?: number;
}

export type PunchInResult = PunchInSuccessResult | PunchInFailureResult;
