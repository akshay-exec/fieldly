# Fieldly — Project Overview

**Tagline:** Every Visit. Every Location. Every Record.  
**Category:** Field Workforce Management

## Purpose

Fieldly is a GPS-verified employee attendance and customer visit tracking platform. Field employees visit approximately **35 customers per day**, manually selecting a customer before arriving and recording a **Punch IN** and **Punch OUT** event with GPS coordinates, reported horizontal accuracy, and authoritative server-generated timestamps.

Initially the deployment supports a single employee, while the architecture, data model, authentication, and authorization policies are designed from day one for multiple employees and administrators.

## Core Capabilities (Planned)

### Employee Mobile Application (`mobile/`)

- Secure login via Supabase Authentication.
- View and search assigned customers.
- Manually select a customer before visiting.
- Capture a single GPS reading during **Punch IN** and **Punch OUT** (no continuous background tracking).
- View active visit state and daily visit history.
- Future support for offline attendance queue & sync with idempotency protection.

### Administrator Web Dashboard (`admin/`)

- Overview dashboard.
- Employee and customer management.
- Assigning customers and daily visit schedules.
- Attendance and visit history inspection.
- GPS location verification against customer coordinates (via PostGIS distances).
- Reports and exports.

### Backend (`supabase/`)

- PostgreSQL with PostGIS extension for geographic storage and distance calculation.
- Supabase Auth for identity (`auth.uid()`).
- Row Level Security (RLS) on every table.
- Supabase Edge Functions for authoritative server-side attendance validation and timestamping.

## Key Architectural Principles

1. **Clear separation of concerns** — `mobile/`, `admin/`, `supabase/`, and `packages/shared/` remain decoupled.
2. **Service-layer isolation** — UI components never call Supabase directly; all data access belongs in `services/`.
3. **Zero client secrets** — Only public/publishable keys are bundled in `mobile/` and `admin/`. Service-role keys stay strictly server-side.
4. **Authoritative server time** — Server-generated timestamps are the single source of truth; client timestamps are retained only for audit/offline context.
5. **Idempotent attendance events** — Every punch carries a client-generated idempotency key so retries or offline replays never produce duplicate records.
6. **Privacy-conscious location capture** — One-shot GPS capture at Punch IN and Punch OUT only; no continuous background location tracking.

## Current Project Stage

**Initial Project Structure Only.**  
No database tables, migrations, Edge Functions, fake API endpoints, or completed feature screens have been implemented yet. See [`DATABASE_SCHEMA.md`](./DATABASE_SCHEMA.md) for the proposed schema awaiting review.
