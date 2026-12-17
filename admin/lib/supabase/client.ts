import { createBrowserClient } from '@supabase/ssr';

import { env, isSupabaseConfigured } from '../env';

/**
 * Browser-side Supabase client for Next.js Client Components.
 *
 * SECURITY:
 * - Uses ONLY NEXT_PUBLIC_* public/anon keys.
 * - Never import this directly in UI components; use `admin/services/`.
 */
export function createSupabaseBrowserClient() {
  if (!isSupabaseConfigured) {
    throw new Error(
      'Supabase is not configured. Copy admin/.env.example to admin/.env.local and set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.',
    );
  }

  return createBrowserClient(env.supabaseUrl, env.supabaseAnonKey);
}
