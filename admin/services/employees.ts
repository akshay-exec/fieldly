import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import type { ProfileRecord, UserRole } from '@/types';
import { TABLES } from '../../packages/shared/src/constants';

export interface CreateEmployeeInput {
  fullName: string;
  email: string;
  password: string;
  phone?: string;
  role: UserRole;
}

export async function listProfiles(): Promise<ProfileRecord[]> {
  const supabase = createSupabaseBrowserClient();
  const { data, error } = await supabase
    .from(TABLES.PROFILES)
    .select('id, full_name, phone, role, timezone, is_active, created_at, updated_at')
    .order('role', { ascending: true })
    .order('full_name', { ascending: true });

  if (error) throw new Error(error.message);
  return (data as ProfileRecord[]) ?? [];
}

export async function updateProfileAccess(
  id: string,
  updates: { role?: UserRole; is_active?: boolean; full_name?: string; phone?: string | null },
): Promise<void> {
  const supabase = createSupabaseBrowserClient();
  const { error } = await supabase.from(TABLES.PROFILES).update(updates).eq('id', id);
  if (error) throw new Error(error.message);
}

/**
 * Calls the server-only `/api/employees` route so SUPABASE_SERVICE_ROLE_KEY
 * never enters the browser bundle.
 */
export async function createEmployeeAccount(input: CreateEmployeeInput): Promise<void> {
  const supabase = createSupabaseBrowserClient();
  const { data: sessionData } = await supabase.auth.getSession();
  const accessToken = sessionData.session?.access_token;

  if (!accessToken) {
    throw new Error('Your session expired. Please sign in again.');
  }

  const response = await fetch('/api/employees', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(input),
  });

  const payload = (await response.json().catch(() => ({}))) as { error?: string };
  if (!response.ok) {
    throw new Error(payload.error ?? 'Unable to create employee account.');
  }
}
