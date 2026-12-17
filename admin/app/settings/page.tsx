'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Save } from 'lucide-react';

import { AdminShell } from '@/components/AdminShell';
import { useAdminAuth } from '@/hooks/useAdminAuth';
import { fetchAppSettings, updateAppSettings } from '@/services/settings';

export default function SettingsPage() {
  const { isAdmin } = useAdminAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [defaultRadius, setDefaultRadius] = useState('20');
  const [maxAccuracy, setMaxAccuracy] = useState('20');
  const [punchOutRequired, setPunchOutRequired] = useState(false);
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;

    async function init() {
      try {
        const s = await fetchAppSettings();
        if (active) {
          setDefaultRadius(String(s.default_geofence_radius_meters));
          setMaxAccuracy(String(s.max_gps_accuracy_meters));
          setPunchOutRequired(s.punch_out_required);
          setTimezone(s.default_timezone);
          setErrorMessage(null);
        }
      } catch (err) {
        if (active) {
          setErrorMessage(err instanceof Error ? err.message : 'Unable to load settings.');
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

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setErrorMessage(null);
    setSavedMessage(null);

    const radius = Number(defaultRadius);
    const accuracy = Number(maxAccuracy);

    if (Number.isNaN(radius) || radius <= 0) {
      setErrorMessage('Default geofence distance must be greater than 0 meters.');
      return;
    }
    if (Number.isNaN(accuracy) || accuracy <= 0) {
      setErrorMessage('Max GPS accuracy must be greater than 0 meters.');
      return;
    }

    setSaving(true);
    try {
      await updateAppSettings({
        default_geofence_radius_meters: Math.round(radius),
        max_gps_accuracy_meters: accuracy,
        punch_out_required: punchOutRequired,
        default_timezone: timezone.trim() || 'Asia/Kolkata',
      });
      setSavedMessage('Settings saved. Changes apply immediately on the next Punch IN.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <AdminShell
      title="Settings"
      description="Adjust global distance, GPS accuracy threshold, and timezone without rebuilding the app."
    >
      <div className="max-w-2xl rounded-2xl border border-slate-200 bg-white p-6">
        {loading ? (
          <div className="py-10 text-center text-sm text-slate-500">Loading settings...</div>
        ) : (
          <form onSubmit={handleSave} className="space-y-5">
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-800">
                Default Premises Distance (meters)
              </label>
              <input
                type="number"
                min={1}
                max={5000}
                required
                value={defaultRadius}
                onChange={(e) => setDefaultRadius(e.target.value)}
                className="w-full max-w-xs rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
              />
              <p className="mt-1 text-xs text-slate-500">
                Pre-filled when adding new customers. Existing customers keep their individual
                distance unless edited.
              </p>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-800">
                Max Acceptable GPS Accuracy (meters)
              </label>
              <input
                type="number"
                min={1}
                max={500}
                step="any"
                required
                value={maxAccuracy}
                onChange={(e) => setMaxAccuracy(e.target.value)}
                className="w-full max-w-xs rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
              />
              <p className="mt-1 text-xs text-slate-500">
                Enforced server-side during every Punch IN. Widen slightly if employees punch in
                indoors.
              </p>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-800">
                Reporting & Display Timezone
              </label>
              <input
                type="text"
                required
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="w-full max-w-xs rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
              />
              <p className="mt-1 text-xs text-slate-500">
                All timestamps are stored in UTC; this timezone defines daily report boundaries
                (e.g. <code>Asia/Kolkata</code>).
              </p>
            </div>

            <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <input
                id="punchOut"
                type="checkbox"
                checked={punchOutRequired}
                onChange={(e) => setPunchOutRequired(e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
              />
              <div>
                <label htmlFor="punchOut" className="text-sm font-medium text-slate-800">
                  Require Punch OUT (future feature)
                </label>
                <p className="text-xs text-slate-500">
                  Keep unchecked for v1 (Punch IN completes each visit immediately).
                </p>
              </div>
            </div>

            {errorMessage ? (
              <div className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{errorMessage}</div>
            ) : null}

            {savedMessage ? (
              <div className="flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{savedMessage}</span>
              </div>
            ) : null}

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Saving...' : 'Save Settings'}
            </button>
          </form>
        )}
      </div>
    </AdminShell>
  );
}
