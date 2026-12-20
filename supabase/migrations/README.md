# Supabase Migrations

Migrations in this folder:

1. `20261217000001_initial_schema.sql` — Initial schema, PostGIS, 8 core tables + `app_settings`, RLS policies, `public.record_punch_in(...)`, and explicit least-privilege grants.
2. `20261217000002_grant_table_permissions.sql` — Standalone grant patch for projects that ran migration #1 before the explicit `GRANT` block was added.
3. `20261220000001_once_per_day_unless_assigned.sql` — Adds `daily_assignments.allow_revisit` and enforces one punch-in per customer per day unless an admin enables the one-time **Allow Re-visit** flag (auto-reset to `false` once used).

See [`../../docs/DATABASE_SCHEMA.md`](../../docs/DATABASE_SCHEMA.md) for the full design summary.
