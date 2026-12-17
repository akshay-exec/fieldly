/**
 * Typed environment variable access for the Fieldly admin dashboard.
 *
 * SECURITY: Only NEXT_PUBLIC_* variables may be read by client components.
 * Never expose service-role or private server secrets to the browser.
 */
export const env = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
  supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '',
} as const;

export const isSupabaseConfigured = env.supabaseUrl.length > 0 && env.supabaseAnonKey.length > 0;
