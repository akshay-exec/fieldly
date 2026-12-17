# Supabase Edge Functions

No Edge Functions have been implemented yet.

When the database schema is approved, authoritative server-side operations—such as Punch IN / Punch OUT validation, server timestamping, PostGIS distance checks, duplicate-request protection (idempotency keys), and future offline sync ingestion—will live here as Deno/TypeScript Edge Functions.

Security guidelines:

- Always derive employee identity from the verified Supabase Auth JWT (`auth.uid()`).
- Never trust client-supplied timestamps as authoritative attendance timestamps.
- Keep service-role operations strictly inside server-side Edge Functions.
