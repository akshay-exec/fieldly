import type { AuthChangeEvent, Session } from '@supabase/supabase-js';

import { isSupabaseConfigured } from '@/lib/env';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import type { ProfileRecord } from '@/types';
import { TABLES } from '../../packages/shared/src/constants';

export async function getCurrentSession(): Promise<Session | null> {
  if (!isSupabaseConfigured) return null;
  const supabase = createSupabaseBrowserClient();
  const { data, error } = await supabase.auth.getSession();
  if (error) throw new Error(error.message);
  return data.session;
}

export function subscribeToAuthChanges(
  callback: (event: AuthChangeEvent, session: Session | null) => void,
) {
  if (!isSupabaseConfigured) {
    return { unsubscribe: () => {} };
  }
  const supabase = createSupabaseBrowserClient();
  const { data } = supabase.auth.onAuthStateChange(callback);
  return { unsubscribe: () => data.subscription.unsubscribe() };
}

export async function signInWithEmail(email: string, password: string): Promise<Session> {
  const supabase = createSupabaseBrowserClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });

  if (error || !data.session) {
    throw new Error(error?.message ?? 'Unable to sign in. Please check your credentials.');
  }
  return data.session;
}

export async function signOut(): Promise<void> {
  if (!isSupabaseConfigured) return;
  const supabase = createSupabaseBrowserClient();
  const { error } = await supabase.auth.signOut();
  if (error) throw new Error(error.message);
}

export async function fetchMyProfile(userId: string): Promise<ProfileRecord | null> {
  const supabase = createSupabaseBrowserClient();
  const { data, error } = await supabase
    .from(TABLES.PROFILES)
    .select('id, full_name, phone, role, timezone, is_active, created_at, updated_at')
    .eq('id', userId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return (data as ProfileRecord | null) ?? null;
}
