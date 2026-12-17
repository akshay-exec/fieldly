import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

import { env, isSupabaseConfigured } from '../env';

/**
 * Server-side Supabase client for Next.js Server Components, Route Handlers,
 * and Server Actions. Uses cookie-based session persistence via `@supabase/ssr`.
 *
 * SECURITY:
 * - Uses ONLY the public/anon key so PostgreSQL Row Level Security (RLS) is
 *   always enforced on behalf of the signed-in user.
 */
export async function createSupabaseServerClient() {
  if (!isSupabaseConfigured) {
    throw new Error(
      'Supabase is not configured. Copy admin/.env.example to admin/.env.local and set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.',
    );
  }

  const cookieStore = await cookies();

  return createServerClient(env.supabaseUrl, env.supabaseAnonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Called from a Server Component where cookie mutation is disallowed.
          // Session refresh will be handled in middleware once auth is wired up.
        }
      },
    },
  });
}
