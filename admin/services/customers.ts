import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import type { CustomerRecord } from '@/types';
import { TABLES } from '../../packages/shared/src/constants';

const CUSTOMER_COLUMNS =
  'id, code, name, address, latitude, longitude, geofence_radius_meters, is_active, created_at, updated_at';

export interface CustomerInput {
  code?: string | null;
  name: string;
  address?: string | null;
  latitude: number;
  longitude: number;
  geofence_radius_meters: number;
}

export async function listCustomers(): Promise<CustomerRecord[]> {
  const supabase = createSupabaseBrowserClient();
  const { data, error } = await supabase
    .from(TABLES.CUSTOMERS)
    .select(CUSTOMER_COLUMNS)
    .order('is_active', { ascending: false })
    .order('name', { ascending: true });

  if (error) throw new Error(error.message);
  return (data as CustomerRecord[]) ?? [];
}

export async function createCustomer(input: CustomerInput): Promise<CustomerRecord> {
  const supabase = createSupabaseBrowserClient();
  const { data, error } = await supabase
    .from(TABLES.CUSTOMERS)
    .insert({
      code: input.code?.trim() || null,
      name: input.name.trim(),
      address: input.address?.trim() || null,
      latitude: input.latitude,
      longitude: input.longitude,
      geofence_radius_meters: input.geofence_radius_meters,
      is_active: true,
    })
    .select(CUSTOMER_COLUMNS)
    .single();

  if (error) throw new Error(error.message);
  return data as CustomerRecord;
}

export async function updateCustomer(id: string, input: CustomerInput): Promise<CustomerRecord> {
  const supabase = createSupabaseBrowserClient();
  const { data, error } = await supabase
    .from(TABLES.CUSTOMERS)
    .update({
      code: input.code?.trim() || null,
      name: input.name.trim(),
      address: input.address?.trim() || null,
      latitude: input.latitude,
      longitude: input.longitude,
      geofence_radius_meters: input.geofence_radius_meters,
    })
    .eq('id', id)
    .select(CUSTOMER_COLUMNS)
    .single();

  if (error) throw new Error(error.message);
  return data as CustomerRecord;
}

export async function setCustomerActive(id: string, isActive: boolean): Promise<void> {
  const supabase = createSupabaseBrowserClient();
  const { error } = await supabase
    .from(TABLES.CUSTOMERS)
    .update({ is_active: isActive })
    .eq('id', id);

  if (error) throw new Error(error.message);
}

export async function deleteCustomer(id: string): Promise<void> {
  const supabase = createSupabaseBrowserClient();
  const { error } = await supabase.from(TABLES.CUSTOMERS).delete().eq('id', id);

  if (error) {
    if (error.code === '23503') {
      throw new Error(
        'This customer has recorded visits and cannot be deleted. Deactivate it instead to preserve attendance history.',
      );
    }
    throw new Error(error.message);
  }
}
