'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  ClipboardCheck,
  RefreshCw,
  ShieldCheck,
  Store,
  Users,
} from 'lucide-react';

import { AdminShell } from '@/components/AdminShell';
import { useAdminAuth } from '@/hooks/useAdminAuth';
import { getDashboardSummary, type DashboardSummary } from '@/services/attendance';
import { formatDateTime, formatMeters } from '@/utils/format';

export default function DashboardPage() {
  const { profile, isAdmin } = useAdminAuth();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const timeZone = profile?.timezone;

  const loadSummary = useCallback(async () => {
    if (!isAdmin) return;
    setErrorMessage(null);
    try {
      const data = await getDashboardSummary(timeZone);
      setSummary(data);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin, timeZone]);

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;

    async function init() {
      try {
        const data = await getDashboardSummary(timeZone);
        if (active) {
          setSummary(data);
          setErrorMessage(null);
        }
      } catch (err) {
        if (active) {
          setErrorMessage(err instanceof Error ? err.message : 'Unable to load dashboard.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void init();
    return () => {
      active = false;
    };
  }, [isAdmin, timeZone]);

  return (
    <AdminShell
      title="Overview"
      description="Live summary of customers, visits, and GPS verification activity."
      actions={
        <button
          onClick={() => {
            setLoading(true);
            void loadSummary();
          }}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      }
    >
      {errorMessage ? (
        <div className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {errorMessage}
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard
          label="Active Customers"
          value={summary ? `${summary.activeCustomers}` : '—'}
          hint={summary ? `${summary.totalCustomers} total in directory` : undefined}
          icon={Store}
          tone="teal"
        />
        <StatCard
          label="Today's Visits"
          value={summary ? `${summary.todayVisits}` : '—'}
          hint="GPS-verified Punch INs"
          icon={ClipboardCheck}
          tone="emerald"
        />
        <StatCard
          label="Active Employees"
          value={summary ? `${summary.activeEmployees}` : '—'}
          hint="Field workforce"
          icon={Users}
          tone="slate"
        />
        <StatCard
          label="Active Admins"
          value={summary ? `${summary.activeAdmins}` : '—'}
          hint="Dashboard managers"
          icon={ShieldCheck}
          tone="teal"
        />
        <StatCard
          label="Rejected Today"
          value={summary ? `${summary.rejectedToday}` : '—'}
          hint="Outside premises / low GPS"
          icon={AlertTriangle}
          tone={summary && summary.rejectedToday > 0 ? 'amber' : 'slate'}
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">Recent Visits</h2>
            <Link
              href="/attendance"
              className="inline-flex items-center gap-1 text-sm font-medium text-teal-700 hover:text-teal-800"
            >
              View all
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          {loading ? (
            <div className="py-10 text-center text-sm text-slate-500">Loading visits...</div>
          ) : !summary || summary.recentVisits.length === 0 ? (
            <div className="rounded-xl bg-slate-50 py-10 text-center">
              <p className="text-sm font-medium text-slate-700">No visits recorded yet</p>
              <p className="mt-1 text-xs text-slate-500">
                Add a customer in{' '}
                <Link href="/customers" className="text-teal-700 underline">
                  Customers
                </Link>{' '}
                and punch in from the mobile app.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-100 text-xs font-medium uppercase tracking-wide text-slate-500">
                    <th className="pb-2.5 pr-4">Customer</th>
                    <th className="pb-2.5 pr-4">Employee</th>
                    <th className="pb-2.5 pr-4">Date & Time</th>
                    <th className="pb-2.5 text-right">Distance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {summary.recentVisits.map((item) => (
                    <tr key={item.visit.id} className="hover:bg-slate-50/70">
                      <td className="py-3 pr-4">
                        <div className="font-medium text-slate-900">{item.customerName}</div>
                        <div className="text-xs text-slate-500">
                          {item.visit.is_planned ? 'Planned' : 'Unplanned'}
                        </div>
                      </td>
                      <td className="py-3 pr-4 text-slate-700">{item.employeeName}</td>
                      <td className="py-3 pr-4 text-slate-600">
                        {formatDateTime(item.visit.punch_in_at, timeZone)}
                      </td>
                      <td className="py-3 text-right font-medium text-slate-900">
                        {formatMeters(item.distanceMeters)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="mb-4 text-base font-semibold text-slate-900">Recent Blocked Attempts</h2>
          {loading ? (
            <div className="py-10 text-center text-sm text-slate-500">Loading...</div>
          ) : !summary || summary.recentRejections.length === 0 ? (
            <div className="rounded-xl bg-slate-50 py-10 text-center text-sm text-slate-500">
              No blocked attempts yet.
            </div>
          ) : (
            <ul className="space-y-3">
              {summary.recentRejections.map((log) => (
                <li
                  key={log.id}
                  className="rounded-xl border border-amber-100 bg-amber-50/60 p-3 text-xs"
                >
                  <div className="font-semibold text-amber-900">
                    {log.action.replace('punch_in.rejected_', '').replaceAll('_', ' ')}
                  </div>
                  <div className="mt-1 text-amber-800">
                    {formatDateTime(log.created_at, timeZone)}
                  </div>
                  {typeof log.metadata?.distance_meters === 'number' ? (
                    <div className="mt-1 text-amber-700">
                      Distance: {formatMeters(log.metadata.distance_meters)} (allowed:{' '}
                      {formatMeters(log.metadata.allowed_radius_meters as number)})
                    </div>
                  ) : null}
                  {typeof log.metadata?.accuracy_meters === 'number' &&
                  log.action.includes('accuracy') ? (
                    <div className="mt-1 text-amber-700">
                      Accuracy: ±{formatMeters(log.metadata.accuracy_meters)}
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </AdminShell>
  );
}

function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  icon: typeof Store;
  tone: 'teal' | 'emerald' | 'slate' | 'amber';
}) {
  const toneClasses = {
    teal: 'bg-teal-50 text-teal-700',
    emerald: 'bg-emerald-50 text-emerald-700',
    slate: 'bg-slate-100 text-slate-700',
    amber: 'bg-amber-50 text-amber-700',
  }[tone];

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-slate-500">{label}</span>
        <div className={`flex h-9 w-9 items-center justify-center rounded-xl ${toneClasses}`}>
          <Icon className="h-4.5 w-4.5" />
        </div>
      </div>
      <div className="mt-3 text-3xl font-bold tracking-tight text-slate-900">{value}</div>
      {hint ? <p className="mt-1 text-xs text-slate-500">{hint}</p> : null}
    </div>
  );
}
