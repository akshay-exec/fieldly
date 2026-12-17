import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

import { env, isSupabaseConfigured } from './env';

/**
 * Shared singleton Supabase client for the Fieldly mobile application.
 *
 * SECURITY:
 * - Uses ONLY the public project URL and publishable/anon key.
 * - Never import this directly inside UI screens/components; consume it from
 *   modules inside `mobile/services/`.
 * - Employee identity is always derived server-side from the authenticated JWT.
 *
 * NOTE: On web SSR/static builds `window` is undefined, so AsyncStorage is
 * only attached on native platforms or when running in a browser context.
 */
let cachedClient: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient {
  if (cachedClient) {
    return cachedClient;
  }

  if (!isSupabaseConfigured) {
    throw new Error(
      'Supabase is not configured. Copy mobile/.env.example to mobile/.env and set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY.',
    );
  }

  const hasBrowserStorage = typeof window !== 'undefined';

  cachedClient = createClient(env.supabaseUrl, env.supabaseAnonKey, {
    auth: {
      storage: Platform.OS === 'web' && !hasBrowserStorage ? undefined : AsyncStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  });

  return cachedClient;
}
