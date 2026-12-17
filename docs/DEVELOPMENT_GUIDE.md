# Fieldly — Development Guide

## Prerequisites

- **Node.js** `>= 20` (LTS recommended) and **npm**
- **Git**
- **Expo Go** (on iOS/Android) or an Android Emulator / iOS Simulator for mobile testing
- **Supabase account** (hosted project) or **Docker Desktop + Supabase CLI** for local database development (optional until migrations begin)

> **Windows PowerShell note:** If `npm` fails with an execution policy error for `npm.ps1`, use `npm.cmd` and `npx.cmd` in PowerShell, or run commands from Command Prompt / Git Bash.

## Initial Installation

From the repository root (`d:\fieldly`):

```bash
# Install root tooling (Prettier)
npm install

# Install mobile app dependencies (if not already installed)
npm --prefix mobile install

# Install admin app dependencies (if not already installed)
npm --prefix admin install
```

Or run all three together:

```bash
npm run install:all
```

## Environment Variables

Copy each example file and fill in your real Supabase project values once your project is created:

```bash
# Mobile app
cp mobile/.env.example mobile/.env

# Admin dashboard
cp admin/.env.example admin/.env.local

# Supabase CLI / Edge Functions (optional, local dev only)
cp supabase/.env.example supabase/.env
```

On Windows PowerShell, use `Copy-Item` instead of `cp`:

```powershell
Copy-Item mobile\.env.example mobile\.env
Copy-Item admin\.env.example admin\.env.local
Copy-Item supabase\.env.example supabase\.env
```

Never commit `.env`, `.env.local`, or any secret/service-role keys.

## Running the Applications

From the repository root:

```bash
# Start Expo mobile dev server
npm run mobile:start

# Start Expo for specific platforms
npm run mobile:android
npm run mobile:ios
npm run mobile:web

# Start Next.js admin dashboard (http://localhost:3000)
npm run admin:dev
```

## Code Quality Commands

```bash
# Type-check both apps
npm run typecheck

# Lint both apps
npm run lint

# Format all files with Prettier
npm run format

# Check formatting without modifying files
npm run format:check
```

## Supabase Local Setup (When Ready for Schema Implementation)

1. Install Docker Desktop and start it.
2. Run `npx supabase start` inside the repository root (uses `supabase/config.toml`).
3. Create migrations under `supabase/migrations/` only after finalizing [`DATABASE_SCHEMA.md`](./DATABASE_SCHEMA.md).
4. Generate authoritative TypeScript types after migrations are applied:
   ```bash
   npx supabase gen types typescript --local > packages/shared/src/types/database.ts
   ```
5. Optionally install shadcn/ui inside `admin/` when building admin UI screens:
   ```bash
   cd admin && npx shadcn@latest init
   ```

## Recommended Workflow

- Work incrementally on one feature slice at a time.
- Keep UI components decoupled from Supabase calls (`services/` layer).
- Run `npm run typecheck`, `npm run lint`, and `npm run format:check` before opening a pull request.
