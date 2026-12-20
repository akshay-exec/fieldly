# Supabase Edge Functions

Functions in this folder:

1. **`create-employee`** (`create-employee/index.ts`)
   - Allows an active Fieldly administrator (`role = 'admin'`, `is_active = true`) to create new employee/admin email & password accounts safely from the mobile app without exposing `SUPABASE_SERVICE_ROLE_KEY`.
   - Enforces JWT verification (`verify_jwt = true`), verifies caller identity and admin role via `profiles`, auto-confirms the created Auth user, upserts `profiles`, and writes an entry to `audit_logs`.

Deploy via Supabase CLI:

```bash
npx supabase functions deploy create-employee
```

Or deploy directly in **Supabase Dashboard → Edge Functions → Deploy a new function → Via Editor** using the contents of `create-employee/index.ts`.
