# Fieldly — Database Schema (Finalized for Migration #1)

> **Migration file:** [`supabase/migrations/20261217000001_initial_schema.sql`](../supabase/migrations/20261217000001_initial_schema.sql)  
> **Status:** Written and ready to run in the Supabase SQL Editor (not yet applied to a remote project).

## Finalized Business Rules

| #   | Rule                   | Behavior                                                                                                                                             |
| --- | ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Geofence enforcement   | **Block Punch IN** outside the customer's geofence with a clear warning showing distance vs. allowed radius.                                         |
| 2   | GPS accuracy threshold | **20 m** default max (`app_settings.max_gps_accuracy_meters`), adjustable later by admin.                                                            |
| 3   | Geofence distance      | **20 m** default radius (`customers.geofence_radius_meters` & `app_settings.default_geofence_radius_meters`), adjustable globally and per customer.  |
| 4   | Customer access        | Employees can view **all active customers** (planned + unplanned). Admins can deactivate (`is_active = false`) or delete customers without history.  |
| 5   | Punch OUT (v1)         | **Disabled for now** (`app_settings.punch_out_required = false`). Each Punch IN records `visits.status = 'completed'`. Schema stays Punch-OUT-ready. |
| 6   | Offline attendance     | `attendance_events` stores `idempotency_key`, `client_captured_at`, authoritative `server_timestamp`, and `is_offline_sync`.                         |
| 7   | Timezone & display     | All DB timestamps stored in **UTC (`timestamptz`)**; `Asia/Kolkata` (`+05:30`) is the default display & reporting-day timezone.                      |

## Tables Created

1. **`app_settings`** _(tiny singleton config table, `id = 1`)_ — `default_geofence_radius_meters` (20), `max_gps_accuracy_meters` (20), `punch_out_required` (`false`), `default_timezone` (`Asia/Kolkata`).
2. **`profiles`** — Extends `auth.users` via `on_auth_user_created` trigger (defaults to `role = 'employee'`).
3. **`customers`** — Stores `latitude`, `longitude`, trigger-synced PostGIS `location` (`geography(Point, 4326)` + GiST index), adjustable `geofence_radius_meters` (default 20), and `is_active`.
4. **`employee_customers`** — Optional regular assignment links for future multi-employee scaling.
5. **`daily_assignments`** — Optional planned route per employee per date.
6. **`device_registrations`** — Registered employee devices.
7. **`visits`** — Visit lifecycle records. `ON DELETE RESTRICT` on `customer_id` and `employee_id` preserves historical records when admins manage customers.
8. **`attendance_events`** — Immutable append-only ledger with `idempotency_key` (UNIQUE), trigger-synced PostGIS `location`, server-computed `distance_meters`, `within_geofence`, `place_label`, `client_captured_at`, authoritative `server_timestamp`, and `is_offline_sync`.
9. **`audit_logs`** — Immutable trail for recorded and rejected punch attempts and future admin actions.

## Server-Side Punch IN RPC

- **`public.record_punch_in(...)`** (`SECURITY DEFINER`, `search_path = public, extensions`)
  - Derives employee identity exclusively from `auth.uid()` (checks `is_active = true`).
  - Handles duplicate requests safely via `idempotency_key`.
  - Reads `app_settings` for accuracy threshold and `punch_out_required`.
  - Validates active customer, GPS accuracy, and PostGIS `ST_Distance` against `customers.geofence_radius_meters`.
  - Logs rejected attempts to `audit_logs` and returns a structured JSON payload (`success`, `code`, `message`, `distance_meters`, `allowed_radius_meters`, etc.).
  - Auto-links matching `daily_assignments` row when present (`is_planned = true`).
  - Inserts `visits`, `attendance_events`, and `audit_logs` atomically using server `now()`.

## Important Operational Note on 20 m Radius + 20 m Accuracy

With both `geofence_radius_meters = 20` and `max_gps_accuracy_meters = 20`:

- Outdoors with clear sky, phones usually lock within 5–15 m accuracy, so this works well.
- Indoors or under heavy concrete roofs, you can easily widen a specific customer's `geofence_radius_meters` or bump `app_settings.max_gps_accuracy_meters` anytime—no app rebuild needed.
