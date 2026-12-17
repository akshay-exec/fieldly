# Fieldly — API & Backend Communication Documentation

> **Status:** Architecture Specification Only — **No API endpoints or Edge Functions are implemented yet.**

This document explains how `mobile/` and `admin/` will communicate with Supabase once the schema is reviewed and implemented.

## Communication Architecture

1. **Supabase Auth**
   - Mobile persists sessions securely in device storage (`AsyncStorage` or `SecureStore` in production hardening).
   - Admin persists sessions via HTTP cookies using `@supabase/ssr` for Next.js App Router compatibility.
   - All authenticated requests carry the user's JWT; employee identity is **always** derived server-side from `auth.uid()`.

2. **Direct PostgREST Queries (via `services/` + RLS)**
   - Standard authorized reads (e.g., assigned customers, own visit history) and admin CRUD operations go through typed modules inside `mobile/services/` and `admin/services/`.
   - Every table is protected by PostgreSQL Row Level Security (RLS).

3. **Authoritative Writes (Supabase Edge Functions / RPCs)**
   - Sensitive workflows—especially **Punch IN** and **Punch OUT**—will **not** insert directly from the client into `visits` or `attendance_events`.
   - Instead, they will invoke server-side Supabase Edge Functions (in `supabase/functions/`) or tightly scoped `SECURITY DEFINER` RPCs that:
     - Verify the authenticated JWT (`auth.uid()`).
     - Validate employee assignment and active status.
     - Check idempotency key to ignore or return duplicate punch requests safely.
     - Compute `distance_meters` server-side using PostGIS `ST_Distance`.
     - Record `server_timestamp` using PostgreSQL `now()` as the authoritative time.
     - Write audit/event records transactionally.

## Security Boundaries

- `mobile/` and `admin/` browser code only ever receive **public** keys (`EXPO_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`).
- `SUPABASE_SERVICE_ROLE_KEY` is strictly restricted to server-side Supabase Edge Functions / trusted backend environments.
- UI components never import the Supabase client directly; they call hooks/services.

## Future Offline Sync Considerations

When offline attendance synchronization is introduced:

- Each queued punch stores a UUID `idempotency_key`, GPS coordinates, `accuracy_meters`, and `client_captured_at`.
- Replaying queued actions sends them sequentially to the same server-side ingestion boundary, allowing safe deduplication without risking double-punches.
