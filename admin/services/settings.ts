import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import type { AppSettingsRecord } from '@/types';
import {
  DEFAULT_GEOFENCE_RADIUS_METERS,
  DEFAULT_MAX_GPS_ACCURACY_METERS,
  DEFAULT_PUNCH_OUT_REQUIRED,
  DEFAULT_TIMEZONE,
  TABLES,
} from '../../packages/shared/src/constants';

export async function fetchAppSettings(): Promise<AppSettingsRecord> {
  const supabase = createSupabaseBrowserClient();
  const { data, error } = await supabase
    .from(TABLES.APP_SETTINGS)
    .select(
      'id, default_geofence_radius_meters, max_gps_accuracy_meters, punch_out_required, default_timezone, updated_at',
    )
    .eq('id', 1)
    .maybeSingle();

  if (error) throw new Error(error.message);

  if (!data) {
    return {
      id: 1,
      default_geofence_radius_meters: DEFAULT_GEOFENCE_RADIUS_METERS,
      max_gps_accuracy_meters: DEFAULT_MAX_GPS_ACCURACY_METERS,
      punch_out_required: DEFAULT_PUNCH_OUT_REQUIRED,
      default_timezone: DEFAULT_TIMEZONE,
      updated_at: new Date().toISOString(),
    };
  }

  return data as AppSettingsRecord;
}

export async function updateAppSettings(
  updates: Pick<
    AppSettingsRecord,
    | 'default_geofence_radius_meters'
    | 'max_gps_accuracy_meters'
    | 'punch_out_required'
    | 'default_timezone'
  >,
): Promise<AppSettingsRecord> {
  const supabase = createSupabaseBrowserClient();
  const { data, error } = await supabase
    .from(TABLES.APP_SETTINGS)
    .update(updates)
    .eq('id', 1)
    .select(
      'id, default_geofence_radius_meters, max_gps_accuracy_meters, punch_out_required, default_timezone, updated_at',
    )
    .single();

  if (error) throw new Error(error.message);
  return data as AppSettingsRecord;
}
