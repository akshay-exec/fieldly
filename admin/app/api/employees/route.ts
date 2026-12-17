import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

import type { UserRole } from '@/types';
import { TABLES } from '../../../../packages/shared/src/constants';

interface CreateEmployeeBody {
  fullName?: string;
  email?: string;
  password?: string;
  phone?: string;
  role?: UserRole;
}

/**
 * POST /api/employees
 *
 * Server-only endpoint allowing an active Fieldly admin to create a new
 * employee or admin account in Supabase Auth.
 *
 * SECURITY:
 * - SUPABASE_SERVICE_ROLE_KEY is read strictly on the server (never NEXT_PUBLIC_*).
 * - Caller JWT is verified cryptographically via Supabase Auth before checking
 *   `profiles.role === 'admin' && profiles.is_active === true`.
 */
export async function POST(request: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';

  if (!supabaseUrl || !anonKey) {
    return NextResponse.json(
      { error: 'Supabase public configuration is missing on the server.' },
      { status: 500 },
    );
  }

  if (!serviceRoleKey) {
    return NextResponse.json(
      {
        error:
          'Server key missing: add SUPABASE_SERVICE_ROLE_KEY (your Secret / service_role key, WITHOUT NEXT_PUBLIC_) to admin/.env.local and restart `npm run admin:dev`.',
      },
      { status: 503 },
    );
  }

  const authHeader = request.headers.get('authorization') ?? '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  // 1. Verify caller identity with the public/anon client using their JWT.
  const userClient = createClient(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  const { data: userData, error: userError } = await userClient.auth.getUser(token);
  if (userError || !userData.user) {
    return NextResponse.json({ error: 'Invalid or expired session.' }, { status: 401 });
  }

  // 2. Enforce active admin role using the caller's authenticated session.
  const { data: callerProfile, error: callerError } = await userClient
    .from(TABLES.PROFILES)
    .select('role, is_active')
    .eq('id', userData.user.id)
    .maybeSingle();

  if (callerError) {
    return NextResponse.json(
      { error: `Failed to verify admin role: ${callerError.message}` },
      { status: 500 },
    );
  }

  if (!callerProfile?.is_active || callerProfile.role !== 'admin') {
    return NextResponse.json(
      { error: 'Only active administrators can create users.' },
      { status: 403 },
    );
  }

  // 3. Initialize privileged server-only client.
  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // 4. Parse and validate body.
  let body: CreateEmployeeBody;
  try {
    body = (await request.json()) as CreateEmployeeBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const fullName = body.fullName?.trim() ?? '';
  const email = body.email?.trim().toLowerCase() ?? '';
  const password = body.password ?? '';
  const phone = body.phone?.trim() || null;
  const role: UserRole = body.role === 'admin' ? 'admin' : 'employee';

  if (!fullName) {
    return NextResponse.json({ error: 'Full name is required.' }, { status: 400 });
  }
  if (!email || !email.includes('@')) {
    return NextResponse.json({ error: 'A valid email address is required.' }, { status: 400 });
  }
  if (password.length < 8) {
    return NextResponse.json(
      { error: 'Password must be at least 8 characters long.' },
      { status: 400 },
    );
  }

  // 5. Create Supabase Auth user (auto-confirmed so employee can log in immediately).
  const { data: created, error: createError } = await adminClient.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });

  if (createError || !created.user) {
    return NextResponse.json(
      { error: createError?.message ?? 'Unable to create user.' },
      { status: 400 },
    );
  }

  // 6. Ensure profile row reflects full_name, phone, and requested role.
  const { error: profileError } = await adminClient.from(TABLES.PROFILES).upsert(
    {
      id: created.user.id,
      full_name: fullName,
      phone,
      role,
      is_active: true,
    },
    { onConflict: 'id' },
  );

  if (profileError) {
    return NextResponse.json({ error: profileError.message }, { status: 500 });
  }

  // 7. Record audit log.
  await adminClient.from(TABLES.AUDIT_LOGS).insert({
    actor_id: userData.user.id,
    action: 'employee.created',
    entity_type: 'profiles',
    entity_id: created.user.id,
    metadata: { role, email },
  });

  return NextResponse.json(
    {
      id: created.user.id,
      email: created.user.email,
      full_name: fullName,
      role,
    },
    { status: 201 },
  );
}
