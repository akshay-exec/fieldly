'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, RefreshCw, Search } from 'lucide-react';

import { AdminShell } from '@/components/AdminShell';
import { useAdminAuth } from '@/hooks/useAdminAuth';
import { listVisits, type VisitListItem } from '@/services/attendance';
import { csvEscape, formatDateTime, formatMeters } from '@/utils/format';

export default function AttendancePage() {
  const { profile, isAdmin } = useAdminAuth();
  const [visits, setVisits] = useState<VisitListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [dateFilter, setDateFilter] = useState('');
  const [search, setSearch] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const timeZone = profile?.timezone;

  const loadVisits = useCallback(async () => {
    if (!isAdmin) return;
    setErrorMessage(null);
    try {
      const data = await listVisits({
        visitDate: dateFilter || undefined,
        limit: 300,
      });
      setVisits(data);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to load attendance.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin, dateFilter]);

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;

    async function init() {
      try {
        const data = await listVisits({
          visitDate: dateFilter || undefined,
          limit: 300,
        });
        if (active) {
          setVisits(data);
          setErrorMessage(null);
        }
      } catch (err) {
        if (active) {
          setErrorMessage(err instanceof Error ? err.message : 'Unable to load attendance.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void init();
    return () => {
      active = false;
    };
  }, [isAdmin, dateFilter]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return visits;
    return visits.filter(
      (item) =>
        item.customerName.toLowerCase().includes(q) ||
        item.employeeName.toLowerCase().includes(q) ||
        (item.customerAddress?.toLowerCase().includes(q) ?? false),
    );
  }, [visits, search]);

  function handleExportCsv() {
    const headers = [
      'Visit Date',
      'Date & Time',
      'Employee',
      'Customer',
      'Place',
      'Type',
      'Distance (m)',
      'GPS Accuracy (m)',
      'Offline Sync',
    ];
    const rows = filtered.map((item) => [
      item.visit.visit_date,
      formatDateTime(item.visit.punch_in_at, timeZone),
      item.employeeName,
      item.customerName,
      item.placeLabel ?? item.customerAddress ?? '',
      item.visit.is_planned ? 'Planned' : 'Unplanned',
      item.distanceMeters != null ? Math.round(item.distanceMeters * 10) / 10 : '',
      item.accuracyMeters != null ? Math.round(item.accuracyMeters * 10) / 10 : '',
      item.isOfflineSync ? 'Yes' : 'No',
    ]);

    const csv = [headers, ...rows].map((row) => row.map(csvEscape).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `fieldly-attendance-${dateFilter || 'all'}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <AdminShell
      title="Attendance"
      description="Verified Punch IN records with place, date, time, distance, and GPS accuracy."
      actions={
        <>
          <button
            onClick={() => {
              setLoading(true);
              void loadVisits();
            }}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-3.5 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            Export CSV
          </button>
        </>
      }
    >
      {errorMessage ? (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700">
          {errorMessage}
        </div>
      ) : null}

      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by employee or customer..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
          />
        </div>
        <div className="flex items-center gap-2">
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => {
              setLoading(true);
              setDateFilter(e.target.value);
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
          />
          {dateFilter ? (
            <button
              onClick={() => {
                setLoading(true);
                setDateFilter('');
              }}
              className="text-xs font-medium text-teal-700 hover:underline"
            >
              Clear date
            </button>
          ) : null}
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {loading ? (
          <div className="py-12 text-center text-sm text-slate-500">Loading records...</div>
        ) : filtered.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500">
            No attendance records match the current filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-xs font-medium uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-3">Date & Time</th>
                  <th className="px-4 py-3">Employee</th>
                  <th className="px-4 py-3">Customer / Place</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Distance</th>
                  <th className="px-4 py-3">GPS Accuracy</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((item) => (
                  <tr key={item.visit.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3.5 text-slate-700 whitespace-nowrap">
                      {formatDateTime(item.visit.punch_in_at, timeZone)}
                    </td>
                    <td className="px-4 py-3.5 font-medium text-slate-900">{item.employeeName}</td>
                    <td className="px-4 py-3.5">
                      <div className="font-medium text-slate-900">{item.customerName}</div>
                      {item.customerAddress ? (
                        <div className="text-xs text-slate-500">{item.customerAddress}</div>
                      ) : null}
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          item.visit.is_planned
                            ? 'bg-teal-50 text-teal-800'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {item.visit.is_planned ? 'Planned' : 'Unplanned'}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 font-medium text-slate-900">
                      {formatMeters(item.distanceMeters)}
                    </td>
                    <td className="px-4 py-3.5 text-slate-600">
                      ±{formatMeters(item.accuracyMeters)}
                    </td>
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
