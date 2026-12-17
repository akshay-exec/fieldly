import { getSupabaseClient } from '@/lib/supabase';
import type { CustomerRecord } from '@/types';
import { getTodayDateInTimezone } from '@/utils/format';
import { TABLES } from '../../packages/shared/src/constants';

const CUSTOMER_COLUMNS =
  'id, code, name, address, latitude, longitude, geofence_radius_meters, is_active, created_at, updated_at';

export async function fetchActiveCustomers(searchQuery?: string): Promise<CustomerRecord[]> {
  const supabase = getSupabaseClient();
  let query = supabase
    .from(TABLES.CUSTOMERS)
    .select(CUSTOMER_COLUMNS)
    .eq('is_active', true)
    .order('name', { ascending: true });

  const trimmed = searchQuery?.trim();
  if (trimmed) {
    const escaped = trimmed.replaceAll(',', ' ');
    query = query.or(`name.ilike.%${escaped}%,code.ilike.%${escaped}%,address.ilike.%${escaped}%`);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(error.message);
  }
  return (data as CustomerRecord[]) ?? [];
}

export async function fetchCustomerById(customerId: string): Promise<CustomerRecord | null> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(TABLES.CUSTOMERS)
    .select(CUSTOMER_COLUMNS)
    .eq('id', customerId)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }
  return (data as CustomerRecord | null) ?? null;
}

export async function fetchTodayPlannedCustomerIds(
  employeeId: string,
  timeZone?: string,
): Promise<Map<string, number | null>> {
  const supabase = getSupabaseClient();
  const today = getTodayDateInTimezone(timeZone);

  const { data, error } = await supabase
    .from(TABLES.DAILY_ASSIGNMENTS)
    .select('customer_id, sequence_order')
    .eq('employee_id', employeeId)
    .eq('assignment_date', today);

  if (error) {
    throw new Error(error.message);
  }

  const planned = new Map<string, number | null>();
  for (const row of data ?? []) {
    planned.set(row.customer_id as string, (row.sequence_order as number | null) ?? null);
  }
  return planned;
}
