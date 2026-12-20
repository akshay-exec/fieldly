import { getSupabaseClient } from '@/lib/supabase';
import type {
  AppSettingsRecord,
  AuditLogRecord,
  CustomerRecord,
  DailyAssignmentRecord,
  ProfileRecord,
  UserRole,
  VisitRecord,
} from '@/types';
import { getTodayDateInTimezone } from '@/utils/format';
import { DEFAULT_TIMEZONE, TABLES } from '../../packages/shared/src/constants';

const CUSTOMER_COLUMNS =
  'id, code, name, address, latitude, longitude, geofence_radius_meters, is_active, created_at, updated_at';

export interface AdminCustomerInput {
  code?: string | null;
  name: string;
  address?: string | null;
  latitude: number;
  longitude: number;
  geofence_radius_meters: number;
}

export interface AdminVisitItem {
  visit: VisitRecord;
  employeeName: string;
  customerName: string;
  customerAddress: string | null;
  distanceMeters: number | null;
  accuracyMeters: number | null;
  placeLabel: string | null;
}

export interface MobileAdminSummary {
  activeCustomers: number;
  totalCustomers: number;
  todayVisits: number;
  activeEmployees: number;
  activeAdmins: number;
  rejectedToday: number;
  recentRejections: AuditLogRecord[];
}

type JoinedAdminVisitRow = VisitRecord & {
  customers?:
    { name: string; address: string | null } | { name: string; address: string | null }[] | null;
  profiles?: { full_name: string } | { full_name: string }[] | null;
};

export async function fetchMobileAdminSummary(timeZone?: string): Promise<MobileAdminSummary> {
  const supabase = getSupabaseClient();
  const tz = timeZone ?? DEFAULT_TIMEZONE;
  const today = getTodayDateInTimezone(tz);

  const [customersRes, activeCustomersRes, employeesRes, adminsRes, todayVisitsRes, rejectionsRes] =
    await Promise.all([
      supabase.from(TABLES.CUSTOMERS).select('id', { count: 'exact', head: true }),
      supabase
        .from(TABLES.CUSTOMERS)
        .select('id', { count: 'exact', head: true })
        .eq('is_active', true),
      supabase
        .from(TABLES.PROFILES)
        .select('id', { count: 'exact', head: true })
        .eq('is_active', true)
        .eq('role', 'employee'),
      supabase
        .from(TABLES.PROFILES)
        .select('id', { count: 'exact', head: true })
        .eq('is_active', true)
        .eq('role', 'admin'),
      supabase
        .from(TABLES.VISITS)
        .select('id', { count: 'exact', head: true })
        .eq('visit_date', today),
      supabase
        .from(TABLES.AUDIT_LOGS)
        .select('id, actor_id, action, entity_type, entity_id, metadata, created_at')
        .like('action', 'punch_in.rejected%')
        .order('created_at', { ascending: false })
        .limit(8),
    ]);

  if (rejectionsRes.error) {
    throw new Error(rejectionsRes.error.message);
  }

  const recentRejections = (rejectionsRes.data as AuditLogRecord[]) ?? [];
  const dayFormatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const rejectedToday = recentRejections.filter(
    (log) => dayFormatter.format(new Date(log.created_at)) === today,
  ).length;

  return {
    totalCustomers: customersRes.count ?? 0,
    activeCustomers: activeCustomersRes.count ?? 0,
    activeEmployees: employeesRes.count ?? 0,
    activeAdmins: adminsRes.count ?? 0,
    todayVisits: todayVisitsRes.count ?? 0,
    rejectedToday,
    recentRejections,
  };
}

export async function listAllCustomersForAdmin(): Promise<CustomerRecord[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(TABLES.CUSTOMERS)
    .select(CUSTOMER_COLUMNS)
    .order('is_active', { ascending: false })
    .order('name', { ascending: true });

  if (error) throw new Error(error.message);
  return (data as CustomerRecord[]) ?? [];
}

export async function createCustomerAsAdmin(input: AdminCustomerInput): Promise<CustomerRecord> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(TABLES.CUSTOMERS)
    .insert({
      code: input.code?.trim() || null,
      name: input.name.trim(),
      address: input.address?.trim() || null,
      latitude: input.latitude,
      longitude: input.longitude,
      geofence_radius_meters: Math.round(input.geofence_radius_meters),
      is_active: true,
    })
    .select(CUSTOMER_COLUMNS)
    .single();

  if (error) throw new Error(error.message);
  return data as CustomerRecord;
}

export async function updateCustomerAsAdmin(
  id: string,
  input: AdminCustomerInput,
): Promise<CustomerRecord> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(TABLES.CUSTOMERS)
    .update({
      code: input.code?.trim() || null,
      name: input.name.trim(),
      address: input.address?.trim() || null,
      latitude: input.latitude,
      longitude: input.longitude,
      geofence_radius_meters: Math.round(input.geofence_radius_meters),
    })
    .eq('id', id)
    .select(CUSTOMER_COLUMNS)
    .single();

  if (error) throw new Error(error.message);
  return data as CustomerRecord;
}

export async function setCustomerActiveAsAdmin(id: string, isActive: boolean): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from(TABLES.CUSTOMERS)
    .update({ is_active: isActive })
    .eq('id', id);

  if (error) throw new Error(error.message);
}

export async function deleteCustomerAsAdmin(id: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.from(TABLES.CUSTOMERS).delete().eq('id', id);

  if (error) {
    if (error.code === '23503') {
      throw new Error(
        'This customer has visit history and cannot be deleted. Deactivate it instead.',
      );
    }
    throw new Error(error.message);
  }
}

export async function listAllVisitsForAdmin(limit = 100): Promise<AdminVisitItem[]> {
  const supabase = getSupabaseClient();
  const { data: visitsData, error: visitsError } = await supabase
    .from(TABLES.VISITS)
    .select(
      'id, employee_id, customer_id, daily_assignment_id, visit_date, status, is_planned, punch_in_at, punch_out_at, created_at, updated_at, customers(name, address), profiles(full_name)',
    )
    .order('punch_in_at', { ascending: false })
    .limit(limit);

  if (visitsError) throw new Error(visitsError.message);

  const rows = (visitsData ?? []) as unknown as JoinedAdminVisitRow[];
  if (rows.length === 0) return [];

  const visitIds = rows.map((r) => r.id);
  const { data: eventsData, error: eventsError } = await supabase
    .from(TABLES.ATTENDANCE_EVENTS)
    .select('visit_id, distance_meters, accuracy_meters, place_label')
    .in('visit_id', visitIds)
    .eq('event_type', 'punch_in');

  if (eventsError) throw new Error(eventsError.message);

  const eventMap = new Map<
    string,
    { distance_meters: number; accuracy_meters: number; place_label: string | null }
  >();
  for (const row of eventsData ?? []) {
    eventMap.set(row.visit_id as string, {
      distance_meters: Number(row.distance_meters),
      accuracy_meters: Number(row.accuracy_meters),
      place_label: (row.place_label as string | null) ?? null,
    });
  }

  return rows.map((row) => {
    const customer = Array.isArray(row.customers) ? row.customers[0] : row.customers;
    const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
    const ev = eventMap.get(row.id);

    return {
      visit: {
        id: row.id,
        employee_id: row.employee_id,
        customer_id: row.customer_id,
        daily_assignment_id: row.daily_assignment_id,
        visit_date: row.visit_date,
        status: row.status,
        is_planned: row.is_planned,
        punch_in_at: row.punch_in_at,
        punch_out_at: row.punch_out_at,
        created_at: row.created_at,
        updated_at: row.updated_at,
      },
      employeeName: profile?.full_name || 'Employee',
      customerName: customer?.name ?? 'Customer',
      customerAddress: customer?.address ?? null,
      distanceMeters: ev?.distance_meters ?? null,
      accuracyMeters: ev?.accuracy_meters ?? null,
      placeLabel: ev?.place_label ?? null,
    };
  });
}

export async function updateAppSettingsAsAdmin(
  updates: Pick<
    AppSettingsRecord,
    | 'default_geofence_radius_meters'
    | 'max_gps_accuracy_meters'
    | 'punch_out_required'
    | 'default_timezone'
  >,
): Promise<AppSettingsRecord> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(TABLES.APP_SETTINGS)
    .update(updates)
    .eq('id', 1)
    .select(
      'id, default_geofence_radius_meters, max_gps_accuracy_meters, punch_out_required, default_timezone, updated_at',
    )
    .single();

  if (error) throw new Error(error.message);
  return data as AppSettingsRecord;
}

export async function listProfilesForAdmin(): Promise<ProfileRecord[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(TABLES.PROFILES)
    .select('id, full_name, phone, role, timezone, is_active, created_at, updated_at')
    .order('role', { ascending: true })
    .order('full_name', { ascending: true });

  if (error) throw new Error(error.message);
  return (data as ProfileRecord[]) ?? [];
}

export async function updateProfileAccessAsAdmin(
  id: string,
  updates: { role?: UserRole; is_active?: boolean },
): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.from(TABLES.PROFILES).update(updates).eq('id', id);
  if (error) throw new Error(error.message);
}

export interface CreateEmployeeInput {
  fullName: string;
  email: string;
  password: string;
  phone?: string;
  role: UserRole;
}

/**
 * Calls the deployed `create-employee` Supabase Edge Function.
 * SUPABASE_SERVICE_ROLE_KEY stays strictly inside the Edge Function runtime.
 */
export async function createEmployeeViaEdgeFunction(input: CreateEmployeeInput): Promise<void> {
  const supabase = getSupabaseClient();
  const { error, response } = await supabase.functions.invoke('create-employee', {
    body: {
      fullName: input.fullName.trim(),
      email: input.email.trim().toLowerCase(),
      password: input.password,
      phone: input.phone?.trim() || undefined,
      role: input.role,
    },
  });

  if (error) {
    if (response) {
      let serverError: string | null = null;
      try {
        const body = (await response.json()) as { error?: string };
        serverError = body?.error ?? null;
      } catch {
        // Non-JSON response body; fall back to status/error message below.
      }

      if (serverError) {
        throw new Error(serverError);
      }

      if (response.status === 404) {
        throw new Error(
          'The "create-employee" Edge Function is not deployed yet. Deploy it in Supabase Dashboard → Edge Functions first.',
        );
      }
    }

    throw new Error(error.message || 'Unable to create employee account.');
  }
}

export async function listDailyAssignmentsForAdmin(
  employeeId: string,
  assignmentDate: string,
): Promise<DailyAssignmentRecord[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(TABLES.DAILY_ASSIGNMENTS)
    .select('id, employee_id, customer_id, assignment_date, sequence_order, created_at')
    .eq('employee_id', employeeId)
    .eq('assignment_date', assignmentDate)
    .order('sequence_order', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: true });

  if (error) throw new Error(error.message);
  return (data as DailyAssignmentRecord[]) ?? [];
}

export async function addDailyAssignmentAsAdmin(params: {
  employeeId: string;
  customerId: string;
  assignmentDate: string;
  sequenceOrder: number;
}): Promise<DailyAssignmentRecord> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(TABLES.DAILY_ASSIGNMENTS)
    .insert({
      employee_id: params.employeeId,
      customer_id: params.customerId,
      assignment_date: params.assignmentDate,
      sequence_order: params.sequenceOrder,
    })
    .select('id, employee_id, customer_id, assignment_date, sequence_order, created_at')
    .single();

  if (error) throw new Error(error.message);
  return data as DailyAssignmentRecord;
}

export async function removeDailyAssignmentAsAdmin(assignmentId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.from(TABLES.DAILY_ASSIGNMENTS).delete().eq('id', assignmentId);

  if (error) throw new Error(error.message);
}

export async function swapDailyAssignmentOrderAsAdmin(
  first: { id: string; sequenceOrder: number },
  second: { id: string; sequenceOrder: number },
): Promise<void> {
  const supabase = getSupabaseClient();
  const [r1, r2] = await Promise.all([
    supabase
      .from(TABLES.DAILY_ASSIGNMENTS)
      .update({ sequence_order: first.sequenceOrder })
      .eq('id', first.id),
    supabase
      .from(TABLES.DAILY_ASSIGNMENTS)
      .update({ sequence_order: second.sequenceOrder })
      .eq('id', second.id),
  ]);

  if (r1.error) throw new Error(r1.error.message);
  if (r2.error) throw new Error(r2.error.message);
}

export interface DailyReportRow {
  date: string;
  totalVisits: number;
  uniqueCustomers: number;
  plannedVisits: number;
  unplannedVisits: number;
}

export async function fetchDailyReportsForAdmin(limit = 500): Promise<DailyReportRow[]> {
  const items = await listAllVisitsForAdmin(limit);
  const buckets = new Map<
    string,
    {
      date: string;
      totalVisits: number;
      plannedVisits: number;
      unplannedVisits: number;
      customers: Set<string>;
    }
  >();

  for (const item of items) {
    const key = item.visit.visit_date;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        date: key,
        totalVisits: 0,
        plannedVisits: 0,
        unplannedVisits: 0,
        customers: new Set<string>(),
      };
      buckets.set(key, bucket);
    }
    bucket.totalVisits += 1;
    if (item.visit.is_planned) bucket.plannedVisits += 1;
    else bucket.unplannedVisits += 1;
    bucket.customers.add(item.visit.customer_id);
  }

  return Array.from(buckets.values())
    .map((b) => ({
      date: b.date,
      totalVisits: b.totalVisits,
      uniqueCustomers: b.customers.size,
      plannedVisits: b.plannedVisits,
      unplannedVisits: b.unplannedVisits,
    }))
    .sort((a, b) => b.date.localeCompare(a.date));
}
