'use client';

import { useEffect, useMemo, useState } from 'react';
import { Download } from 'lucide-react';

import { AdminShell } from '@/components/AdminShell';
import { useAdminAuth } from '@/hooks/useAdminAuth';
import { listVisits, type VisitListItem } from '@/services/attendance';
import { csvEscape } from '@/utils/format';

export default function ReportsPage() {
  const { isAdmin } = useAdminAuth();
  const [visits, setVisits] = useState<VisitListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;

    async function init() {
      try {
        const data = await listVisits({ limit: 500 });
        if (active) {
          setVisits(data);
          setErrorMessage(null);
        }
      } catch (err) {
        if (active) {
          setErrorMessage(err instanceof Error ? err.message : 'Unable to load report data.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void init();
    return () => {
      active = false;
    };
  }, [isAdmin]);

  const dailySummary = useMemo(() => {
    const map = new Map<
      string,
      {
        date: string;
        total: number;
        planned: number;
        unplanned: number;
        uniqueCustomers: Set<string>;
      }
    >();

    for (const item of visits) {
      const key = item.visit.visit_date;
      if (!map.has(key)) {
        map.set(key, {
          date: key,
          total: 0,
          planned: 0,
          unplanned: 0,
          uniqueCustomers: new Set(),
        });
      }
      const bucket = map.get(key)!;
      bucket.total += 1;
      if (item.visit.is_planned) bucket.planned += 1;
      else bucket.unplanned += 1;
      bucket.uniqueCustomers.add(item.visit.customer_id);
    }

    return Array.from(map.values())
      .map((b) => ({
        date: b.date,
        total: b.total,
        planned: b.planned,
        unplanned: b.unplanned,
        uniqueCustomers: b.uniqueCustomers.size,
      }))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [visits]);

  function exportSummaryCsv() {
    const headers = ['Date', 'Total Visits', 'Unique Customers', 'Planned', 'Unplanned'];
    const rows = dailySummary.map((r) => [
      r.date,
      r.total,
      r.uniqueCustomers,
      r.planned,
      r.unplanned,
    ]);
    const csv = [headers, ...rows].map((row) => row.map(csvEscape).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'fieldly-daily-summary.csv';
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <AdminShell
      title="Reports"
      description="Daily visit counts (target: ~35 customers per employee per day)."
      actions={
        <button
          onClick={exportSummaryCsv}
          disabled={dailySummary.length === 0}
          className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-3.5 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
        >
          <Download className="h-4 w-4" />
          Export Summary CSV
        </button>
      }
    >
      {errorMessage ? (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700">
          {errorMessage}
        </div>
      ) : null}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {loading ? (
          <div className="py-12 text-center text-sm text-slate-500">Loading report...</div>
        ) : dailySummary.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500">
            No visit data available for reporting yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-xs font-medium uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Total Visits</th>
                  <th className="px-4 py-3">Unique Customers</th>
                  <th className="px-4 py-3">Planned</th>
                  <th className="px-4 py-3">Unplanned</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {dailySummary.map((row) => (
                  <tr key={row.date} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3.5 font-semibold text-slate-900">{row.date}</td>
                    <td className="px-4 py-3.5 font-medium text-teal-800">{row.total}</td>
                    <td className="px-4 py-3.5 text-slate-700">{row.uniqueCustomers}</td>
                    <td className="px-4 py-3.5 text-slate-700">{row.planned}</td>
                    <td className="px-4 py-3.5 text-slate-700">{row.unplanned}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </AdminShell>
  );
}
