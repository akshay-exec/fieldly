import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import type { AuditLogRecord, VisitRecord } from '@/types';
import { getTodayDateInTimezone } from '@/utils/format';
import { TABLES } from '../../packages/shared/src/constants';

export interface VisitListItem {
  visit: VisitRecord;
  employeeName: string;
  customerName: string;
  customerAddress: string | null;
  distanceMeters: number | null;
  accuracyMeters: number | null;
  placeLabel: string | null;
  isOfflineSync: boolean;
}

export interface DashboardSummary {
  activeCustomers: number;
  totalCustomers: number;
  todayVisits: number;
  activeEmployees: number;
  activeAdmins: number;
  rejectedToday: number;
  recentVisits: VisitListItem[];
  recentRejections: AuditLogRecord[];
}

type JoinedVisitRow = VisitRecord & {
  customers?:
    { name: string; address: string | null } | { name: string; address: string | null }[] | null;
  profiles?: { full_name: string } | { full_name: string }[] | null;
};

export async function listVisits(options?: {
  visitDate?: string;
  limit?: number;
}): Promise<VisitListItem[]> {
  const supabase = createSupabaseBrowserClient();
  let query = supabase
    .from(TABLES.VISITS)
    .select(
      'id, employee_id, customer_id, daily_assignment_id, visit_date, status, is_planned, punch_in_at, punch_out_at, created_at, updated_at, customers(name, address), profiles(full_name)',
    )
    .order('punch_in_at', { ascending: false })
    .limit(options?.limit ?? 200);

  if (options?.visitDate) {
    query = query.eq('visit_date', options.visitDate);
  }

  const { data: visitsData, error: visitsError } = await query;
  if (visitsError) throw new Error(visitsError.message);

  const rows = (visitsData ?? []) as unknown as JoinedVisitRow[];
  if (rows.length === 0) return [];

  const visitIds = rows.map((r) => r.id);
  const { data: eventsData, error: eventsError } = await supabase
    .from(TABLES.ATTENDANCE_EVENTS)
    .select('visit_id, distance_meters, accuracy_meters, place_label, is_offline_sync')
    .in('visit_id', visitIds)
    .eq('event_type', 'punch_in');

  if (eventsError) throw new Error(eventsError.message);

  const eventMap = new Map<
    string,
    {
      distance_meters: number;
      accuracy_meters: number;
      place_label: string | null;
      is_offline_sync: boolean;
    }
  >();

  for (const row of eventsData ?? []) {
    eventMap.set(row.visit_id as string, {
      distance_meters: Number(row.distance_meters),
      accuracy_meters: Number(row.accuracy_meters),
      place_label: (row.place_label as string | null) ?? null,
      is_offline_sync: Boolean(row.is_offline_sync),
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
      isOfflineSync: ev?.is_offline_sync ?? false,
    };
  });
}

export async function listRecentRejections(limit = 10): Promise<AuditLogRecord[]> {
  const supabase = createSupabaseBrowserClient();
  const { data, error } = await supabase
    .from(TABLES.AUDIT_LOGS)
    .select('id, actor_id, action, entity_type, entity_id, metadata, created_at')
    .like('action', 'punch_in.rejected%')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) throw new Error(error.message);
  return (data as AuditLogRecord[]) ?? [];
}

export async function getDashboardSummary(timeZone?: string): Promise<DashboardSummary> {
  const supabase = createSupabaseBrowserClient();
  const today = getTodayDateInTimezone(timeZone);

  const [
    customersRes,
    activeCustomersRes,
    employeesRes,
    adminsRes,
    todayVisitsRes,
    recentVisits,
    rejections,
  ] = await Promise.all([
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
    listVisits({ limit: 8 }),
    listRecentRejections(6),
  ]);

  const dayFormatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: timeZone ?? 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const rejectedToday = rejections.filter(
    (log) => dayFormatter.format(new Date(log.created_at)) === today,
  ).length;

  return {
    totalCustomers: customersRes.count ?? 0,
    activeCustomers: activeCustomersRes.count ?? 0,
    activeEmployees: employeesRes.count ?? 0,
    activeAdmins: adminsRes.count ?? 0,
    todayVisits: todayVisitsRes.count ?? 0,
    rejectedToday,
    recentVisits,
    recentRejections: rejections,
  };
}
