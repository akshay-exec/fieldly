# Fieldly

**Every Visit. Every Location. Every Record.**

Fieldly is a GPS-verified employee attendance and customer visit tracking platform built for field workforce teams (~35 customer visits per employee per day).

## What's Implemented

### Mobile App (`mobile/`) — Expo (React Native + TypeScript)
- Secure employee & admin sign-in via Supabase Authentication
- Active customer directory with search, `All` / `Planned Today` filter, and pull-to-refresh
- One-shot foreground GPS capture during Punch IN (**no continuous background tracking**)
- Server-verified geofence & GPS accuracy check with clear warnings when outside premises or signal is weak
- Today's visit history (place, date/time, verified distance, planned/unplanned badge)
- Profile tab displaying live server attendance rules (`app_settings`)
- **Built-in Admin Tab** (visible strictly when `role === 'admin' && is_active`):
  - **Overview** — separate KPIs for Active Customers, Today's Visits, Active Employees, Active Admins, plus blocked attempts
  - **Daily Planned Routes** — assign and reorder stops (`#1..#35`) per employee and date
  - **Manage Customers** — add/edit with one-tap **"Use Current Phone GPS"**, deactivate/reactivate, and delete
  - **Employees & Admins** — separate role lists, role/status controls, and **+ Add User** via the `create-employee` Edge Function
  - **All Employee Visits**, **Daily Reports** (vs. 35/day target), and **Attendance Rules**
- Ready for installable Android APK builds via `mobile/eas.json` (`preview` profile)

### Admin Dashboard (`admin/`) — Next.js (App Router + Tailwind CSS)
- Role-protected Admin Console (`role === 'admin' && is_active === true`)
- **Overview** — separate KPI cards for Active Customers, Today's Visits, Active Employees, Active Admins, and Rejected Today, plus recent visits & blocked attempts
- **Customers** — search/filter, add (with browser geolocation helper), edit, deactivate/reactivate, and delete (protects historical visits), with adjustable per-customer geofence distance
- **Attendance** — full Punch IN ledger with date filter, search, and CSV export
- **Employees** — separate tables for Employees and Administrators, role/active controls, and **Add Employee** modal backed by server-only `POST /api/employees`
- **Reports** — daily visit summary (total, unique customers, planned vs. unplanned) + CSV export
- **Settings** — adjust global default premises distance (`20 m`), max GPS accuracy (`20 m`), reporting timezone (`Asia/Kolkata`), and future `punch_out_required` flag

### Backend (`supabase/`) — PostgreSQL + PostGIS + RLS
- `app_settings` + 8 core tables: `profiles`, `customers`, `employee_customers`, `daily_assignments`, `visits`, `attendance_events`, `device_registrations`, `audit_logs`
- Strict Row Level Security (RLS) + explicit least-privilege `GRANT` privileges on every table
- Authoritative `public.record_punch_in(...)` RPC: derives identity from `auth.uid()`, checks GPS accuracy, calculates PostGIS distance (`ST_Distance`), enforces `idempotency_key` deduplication, logs rejected attempts, and stamps UTC server time
- **`create-employee` Edge Function** (`supabase/functions/create-employee/`) — lets active admins create new employee/admin accounts securely without exposing `SUPABASE_SERVICE_ROLE_KEY` to mobile clients

## Repository Structure

```text
fieldly/
├── mobile/                  # Expo (React Native + TypeScript + Expo Router) employee app
├── admin/                   # Next.js (App Router + TypeScript + Tailwind CSS) admin dashboard
│   └── app/
│       ├── api/employees/   # Server-only route for creating employee accounts
│       ├── attendance/
│       ├── customers/
│       ├── dashboard/
│       ├── employees/
│       ├── login/
│       ├── reports/
│       └── settings/
├── packages/shared/         # Shared TypeScript domain types and constants
├── supabase/
│   └── migrations/          # Initial PostGIS + RLS schema and grants patch
├── docs/                    # Architecture, schema, API model, and dev guide
├── .env.example
├── .gitignore
├── package.json
└── README.md
```

## Quick Start

### 1. Install dependencies
```bash
npm run install:all
```
*(On Windows PowerShell, use `npm.cmd` if `npm.ps1` is blocked by execution policy.)*

### 2. Set up Supabase
1. Create a project at [supabase.com](https://supabase.com).
2. Run both migrations in order in **SQL Editor**:
   - [`supabase/migrations/20261217000001_initial_schema.sql`](./supabase/migrations/20261217000001_initial_schema.sql)
   - [`supabase/migrations/20261217000002_grant_table_permissions.sql`](./supabase/migrations/20261217000002_grant_table_permissions.sql) *(only needed if you ran an earlier version of #1 without the `GRANT` block)*
3. Create your first user under **Authentication → Users** (check **Auto Confirm User**), then promote it to admin:
   ```sql
   UPDATE public.profiles
   SET role = 'admin', is_active = true
   WHERE id = (SELECT id FROM auth.users WHERE email = 'your-email@example.com');
   ```

### 3. Configure environment variables
Copy the templates (never commit real `.env` files):

```powershell
Copy-Item mobile\.env.example mobile\.env
Copy-Item admin\.env.example admin\.env.local
```

- **`mobile/.env`** — `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY` (publishable/anon key only)
- **`admin/.env.local`** — `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and optionally `SUPABASE_SERVICE_ROLE_KEY` *(server-only; required for the in-app **Add Employee** button — never prefix with `NEXT_PUBLIC_`)*

### 4. Run the apps
```bash
# Admin dashboard (http://localhost:3000)
npm run admin:dev

# Mobile app (Expo Go)
npm run mobile:start
```

### 5. Quality checks
```bash
npm run typecheck
npm run lint
npm run format:check
```

## Security Principles
- Never place `SUPABASE_SERVICE_ROLE_KEY` or secret keys in `mobile/` or browser bundles.
- Employee identity is always derived server-side from the authenticated JWT (`auth.uid()`).
- Server-generated UTC timestamps are authoritative for all attendance records.
- Duplicate punches are prevented via client-generated UUID `idempotency_key`s.
- All distances are computed server-side using PostGIS `ST_Distance`.
- Location is captured **only** during Punch IN (no continuous background tracking).

## Documentation
- [Project Overview](./docs/PROJECT_OVERVIEW.md)
- [Database Schema](./docs/DATABASE_SCHEMA.md)
- [API & Backend Communication](./docs/API_DOCUMENTATION.md)
- [Development Guide](./docs/DEVELOPMENT_GUIDE.md)
