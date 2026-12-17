/**
 * Typed environment variable access for the Fieldly mobile app.
 *
 * SECURITY: Only EXPO_PUBLIC_* variables may be read here.
 * Never add service-role or private server secrets to the mobile bundle.
 */
export const env = {
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ?? '',
  supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '',
} as const;

export const isSupabaseConfigured = env.supabaseUrl.length > 0 && env.supabaseAnonKey.length > 0;
