import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

type UserRole = 'employee' | 'admin';

interface CreateEmployeeBody {
  fullName?: string;
  email?: string;
  password?: string;
  phone?: string;
  role?: UserRole;
}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

/**
 * Fieldly Edge Function: create-employee
 *
 * Allows an active administrator to create a new employee/admin login safely
 * without ever placing SUPABASE_SERVICE_ROLE_KEY in the mobile app.
 *
 * SECURITY:
 * - SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY are injected
 *   automatically by the Supabase Edge Function runtime.
 * - Verifies caller JWT cryptographically and enforces `profiles.role === 'admin'`
 *   and `profiles.is_active === true` before touching auth.admin.createUser.
 */
Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return jsonResponse({ error: 'Server environment variables are not configured.' }, 500);
  }

  const authHeader = request.headers.get('Authorization') ?? '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return jsonResponse({ error: 'Authentication required.' }, 401);
  }

  // 1. Verify caller identity with their JWT and public/anon key.
  const userClient = createClient(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  const { data: userData, error: userError } = await userClient.auth.getUser(token);
  if (userError || !userData.user) {
    return jsonResponse({ error: 'Invalid or expired session.' }, 401);
  }

  // 2. Enforce active admin role under the caller's authenticated session.
  const { data: callerProfile, error: callerError } = await userClient
    .from('profiles')
    .select('role, is_active')
    .eq('id', userData.user.id)
    .maybeSingle();

  if (callerError) {
    return jsonResponse({ error: `Failed to verify admin role: ${callerError.message}` }, 500);
  }

  if (!callerProfile?.is_active || callerProfile.role !== 'admin') {
    return jsonResponse({ error: 'Only active administrators can create users.' }, 403);
  }

  // 3. Parse and validate request payload.
  let body: CreateEmployeeBody;
  try {
    body = (await request.json()) as CreateEmployeeBody;
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
  }

  const fullName = body.fullName?.trim() ?? '';
  const email = body.email?.trim().toLowerCase() ?? '';
  const password = body.password ?? '';
  const phone = body.phone?.trim() || null;
  const role: UserRole = body.role === 'admin' ? 'admin' : 'employee';

  if (!fullName) {
    return jsonResponse({ error: 'Full name is required.' }, 400);
  }
  if (!email || !email.includes('@')) {
    return jsonResponse({ error: 'A valid email address is required.' }, 400);
  }
  if (password.length < 8) {
    return jsonResponse({ error: 'Password must be at least 8 characters long.' }, 400);
  }

  // 4. Create the user using the privileged server-only client.
  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: created, error: createError } = await adminClient.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });

  if (createError || !created.user) {
    return jsonResponse({ error: createError?.message ?? 'Unable to create user account.' }, 400);
  }

  // 5. Ensure profile row has full_name, phone, and assigned role.
  const { error: profileError } = await adminClient.from('profiles').upsert(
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
    return jsonResponse({ error: profileError.message }, 500);
  }

  // 6. Log creation to audit_logs.
  await adminClient.from('audit_logs').insert({
    actor_id: userData.user.id,
    action: 'employee.created',
    entity_type: 'profiles',
    entity_id: created.user.id,
    metadata: { role, email, source: 'edge_function' },
  });

  return jsonResponse(
    {
      id: created.user.id,
      email: created.user.email,
      full_name: fullName,
      role,
    },
    201,
  );
});
