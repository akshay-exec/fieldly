# Fieldly

**Every Visit. Every Location. Every Record.**

Fieldly is a GPS-verified employee attendance and customer visit tracking platform designed for field workforce teams (~35 customer visits per employee per day).

> **Project Status:** Initial monorepo foundation only.  
> Database migrations, backend Edge Functions, and feature screens are intentionally **not** implemented yet pending schema review.

## Repository Structure

```text
fieldly/
├── mobile/             # Expo (React Native + TypeScript + Expo Router) employee app
├── admin/              # Next.js (App Router + TypeScript + Tailwind CSS) admin dashboard
├── packages/
│   └── shared/         # Shared TypeScript domain types and constants
├── supabase/           # Supabase config, migrations/, functions/, and seed.sql placeholder
├── docs/               # Architecture, schema draft, API model, and dev guide
├── .editorconfig
├── .env.example
├── .gitignore
├── .prettierignore
├── .prettierrc
├── package.json
└── README.md
```

## Technology Stack

- **Mobile:** React Native, Expo, TypeScript, Expo Router, Expo Location, React Native Paper, `@supabase/supabase-js`
- **Admin:** Next.js (App Router), TypeScript, Tailwind CSS, shadcn/ui-ready utilities, `@supabase/supabase-js`, `@supabase/ssr`
- **Backend:** Supabase (PostgreSQL + PostGIS, Auth, Row Level Security, Edge Functions)
- **Tooling:** npm, TypeScript, ESLint, Prettier, Git/GitHub

## Quick Start

```bash
# 1. Install dependencies (root + mobile + admin)
npm run install:all

# 2. Configure environment variables
#    Copy mobile/.env.example -> mobile/.env
#    Copy admin/.env.example  -> admin/.env.local

# 3. Run the apps
npm run mobile:start   # Expo mobile app
npm run admin:dev      # Next.js admin dashboard (http://localhost:3000)

# 4. Quality checks
npm run typecheck
npm run lint
npm run format:check
```

## Key Security & Architecture Rules

- Never place Supabase service-role or secret keys in `mobile/` or `admin/` client code.
- Derive employee identity strictly from the authenticated Supabase session (`auth.uid()`).
- Use server-generated timestamps as authoritative attendance timestamps.
- Enforce duplicate-punch protection with idempotency keys.
- Compute distances server-side with PostGIS.
- Capture GPS **only** on Punch IN and Punch OUT (no continuous background tracking).
- Keep all Supabase/API access inside `services/` modules.

## Documentation

- [Project Overview](./docs/PROJECT_OVERVIEW.md)
- [Proposed Database Schema (Draft)](./docs/DATABASE_SCHEMA.md)
- [API & Backend Communication](./docs/API_DOCUMENTATION.md)
- [Development Guide](./docs/DEVELOPMENT_GUIDE.md)
