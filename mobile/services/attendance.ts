import * as Crypto from 'expo-crypto';

import { getSupabaseClient } from '@/lib/supabase';
import type { AppSettingsRecord, AttendanceEventRecord, PunchInResult, VisitRecord } from '@/types';
import { getTodayDateInTimezone } from '@/utils/format';
import {
  DEFAULT_GEOFENCE_RADIUS_METERS,
  DEFAULT_MAX_GPS_ACCURACY_METERS,
  DEFAULT_PUNCH_OUT_REQUIRED,
  DEFAULT_TIMEZONE,
  TABLES,
} from '../../packages/shared/src/constants';
import type { CapturedGpsReading } from './location';

export interface TodayVisitItem {
  visit: VisitRecord;
  punchInEvent: Pick<
    AttendanceEventRecord,
    | 'id'
    | 'distance_meters'
    | 'accuracy_meters'
    | 'place_label'
    | 'server_timestamp'
    | 'is_offline_sync'
  > | null;
  customerName: string;
  customerAddress: string | null;
}

export function createIdempotencyKey(): string {
  return Crypto.randomUUID();
}

export async function fetchAppSettings(): Promise<AppSettingsRecord> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(TABLES.APP_SETTINGS)
    .select(
      'id, default_geofence_radius_meters, max_gps_accuracy_meters, punch_out_required, show_blocked_attempts, default_timezone, updated_at',
    )
    .eq('id', 1)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  if (!data) {
    return {
      id: 1,
      default_geofence_radius_meters: DEFAULT_GEOFENCE_RADIUS_METERS,
      max_gps_accuracy_meters: DEFAULT_MAX_GPS_ACCURACY_METERS,
      punch_out_required: DEFAULT_PUNCH_OUT_REQUIRED,
      show_blocked_attempts: true,
      default_timezone: DEFAULT_TIMEZONE,
      updated_at: new Date().toISOString(),
    };
  }

  return data as AppSettingsRecord;
}

/**
 * Calls the authoritative server-side `public.record_punch_in` RPC.
 * Identity is derived from auth.uid(), distance is computed via PostGIS, and
 * timestamps are stamped on the server.
 */
export async function submitPunchIn(params: {
  customerId: string;
  idempotencyKey: string;
  location: CapturedGpsReading;
  isOfflineSync?: boolean;
}): Promise<PunchInResult> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc('record_punch_in', {
    p_customer_id: params.customerId,
    p_idempotency_key: params.idempotencyKey,
    p_latitude: params.location.latitude,
    p_longitude: params.location.longitude,
    p_accuracy_meters: params.location.accuracyMeters,
    p_client_captured_at: params.location.capturedAtIso,
    p_is_offline_sync: params.isOfflineSync ?? false,
  });

  if (error) {
    throw new Error(error.message);
  }

  return data as PunchInResult;
}

export async function fetchTodayVisits(
  employeeId: string,
  timeZone?: string,
): Promise<TodayVisitItem[]> {
  const supabase = getSupabaseClient();
  const today = getTodayDateInTimezone(timeZone);

  const { data: visitsData, error: visitsError } = await supabase
    .from(TABLES.VISITS)
    .select(
      'id, employee_id, customer_id, daily_assignment_id, visit_date, status, is_planned, punch_in_at, punch_out_at, created_at, updated_at, customers(name, address)',
    )
    .eq('employee_id', employeeId)
    .eq('visit_date', today)
    .order('punch_in_at', { ascending: false });

  if (visitsError) {
    throw new Error(visitsError.message);
  }

  type JoinedVisitRow = VisitRecord & {
    customers?:
      { name: string; address: string | null } | { name: string; address: string | null }[] | null;
  };
  const visits = (visitsData ?? []) as unknown as JoinedVisitRow[];

  if (visits.length === 0) {
    return [];
  }

  const visitIds = visits.map((v) => v.id);
  const { data: eventsData, error: eventsError } = await supabase
    .from(TABLES.ATTENDANCE_EVENTS)
    .select(
      'visit_id, id, distance_meters, accuracy_meters, place_label, server_timestamp, is_offline_sync',
    )
    .in('visit_id', visitIds)
    .eq('event_type', 'punch_in');

  if (eventsError) {
    throw new Error(eventsError.message);
  }

  const eventByVisit = new Map<string, TodayVisitItem['punchInEvent']>();
  for (const row of eventsData ?? []) {
    eventByVisit.set(row.visit_id as string, {
      id: row.id as string,
      distance_meters: Number(row.distance_meters),
      accuracy_meters: Number(row.accuracy_meters),
      place_label: (row.place_label as string | null) ?? null,
      server_timestamp: row.server_timestamp as string,
      is_offline_sync: Boolean(row.is_offline_sync),
    });
  }

  return visits.map((row) => {
    const customer = Array.isArray(row.customers) ? row.customers[0] : row.customers;

    return {
      visit: {
        id: row.id,
        employee_id: row.employee_id,
        customer_id: row.customer_id,
        daily_assignment_id: row.daily_assignment_id,
        visit_date: row.visit_date,
        status: row.status,
        is_planned: row.is_planned,
        punch_in_at: row.punch_in_at,
        punch_out_at: row.punch_out_at,
        created_at: row.created_at,
        updated_at: row.updated_at,
      },
      punchInEvent: eventByVisit.get(row.id) ?? null,
      customerName: customer?.name ?? 'Customer',
      customerAddress: customer?.address ?? null,
    };
  });
}
