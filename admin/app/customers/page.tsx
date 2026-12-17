'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Crosshair, Pencil, Plus, Power, Search, Trash2, X } from 'lucide-react';

import { AdminShell } from '@/components/AdminShell';
import { useAdminAuth } from '@/hooks/useAdminAuth';
import {
  createCustomer,
  deleteCustomer,
  listCustomers,
  setCustomerActive,
  updateCustomer,
} from '@/services/customers';
import { fetchAppSettings } from '@/services/settings';
import type { CustomerRecord } from '@/types';
import { formatMeters } from '@/utils/format';

type StatusFilter = 'all' | 'active' | 'inactive';

interface FormState {
  id: string | null;
  code: string;
  name: string;
  address: string;
  latitude: string;
  longitude: string;
  geofence_radius_meters: string;
}

const emptyForm = (defaultRadius: number): FormState => ({
  id: null,
  code: '',
  name: '',
  address: '',
  latitude: '',
  longitude: '',
  geofence_radius_meters: String(defaultRadius),
});

export default function CustomersPage() {
  const { isAdmin } = useAdminAuth();
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [defaultRadius, setDefaultRadius] = useState(20);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<FormState>(() => emptyForm(20));
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);

  const loadData = useCallback(async () => {
    if (!isAdmin) return;
    setErrorMessage(null);
    try {
      const [rows, settings] = await Promise.all([listCustomers(), fetchAppSettings()]);
      setCustomers(rows);
      setDefaultRadius(settings.default_geofence_radius_meters);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to load customers.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;

    async function init() {
      try {
        const [rows, settings] = await Promise.all([listCustomers(), fetchAppSettings()]);
        if (active) {
          setCustomers(rows);
          setDefaultRadius(settings.default_geofence_radius_meters);
          setErrorMessage(null);
        }
      } catch (err) {
        if (active) {
          setErrorMessage(err instanceof Error ? err.message : 'Unable to load customers.');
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

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (statusFilter === 'active' && !c.is_active) return false;
      if (statusFilter === 'inactive' && c.is_active) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.code?.toLowerCase().includes(q) ?? false) ||
        (c.address?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [customers, search, statusFilter]);

  function openCreateModal() {
    setErrorMessage(null);
    setNotice(null);
    setForm(emptyForm(defaultRadius));
    setModalOpen(true);
  }

  function openEditModal(customer: CustomerRecord) {
    setErrorMessage(null);
    setNotice(null);
    setForm({
      id: customer.id,
      code: customer.code ?? '',
      name: customer.name,
      address: customer.address ?? '',
      latitude: String(customer.latitude),
      longitude: String(customer.longitude),
      geofence_radius_meters: String(customer.geofence_radius_meters),
    });
    setModalOpen(true);
  }

  function handleUseCurrentLocation() {
    if (!navigator.geolocation) {
      setErrorMessage('Geolocation is not supported in this browser.');
      return;
    }
    setLocating(true);
    setErrorMessage(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setForm((prev) => ({
          ...prev,
          latitude: pos.coords.latitude.toFixed(6),
          longitude: pos.coords.longitude.toFixed(6),
        }));
        setLocating(false);
      },
      (err) => {
        setErrorMessage(`Unable to get location: ${err.message}`);
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMessage(null);
    setNotice(null);

    const latitude = Number(form.latitude);
    const longitude = Number(form.longitude);
    const radius = Number(form.geofence_radius_meters);

    if (Number.isNaN(latitude) || latitude < -90 || latitude > 90) {
      setErrorMessage('Latitude must be a number between -90 and 90.');
      return;
    }
    if (Number.isNaN(longitude) || longitude < -180 || longitude > 180) {
      setErrorMessage('Longitude must be a number between -180 and 180.');
      return;
    }
    if (Number.isNaN(radius) || radius <= 0) {
      setErrorMessage('Geofence distance must be greater than 0 meters.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        code: form.code,
        name: form.name,
        address: form.address,
        latitude,
        longitude,
        geofence_radius_meters: Math.round(radius),
      };

      if (form.id) {
        await updateCustomer(form.id, payload);
        setNotice(`Updated "${form.name.trim()}".`);
      } else {
        await createCustomer(payload);
        setNotice(`Added "${form.name.trim()}".`);
      }

      setModalOpen(false);
      await loadData();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to save customer.');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(customer: CustomerRecord) {
    setErrorMessage(null);
    setNotice(null);
    try {
      await setCustomerActive(customer.id, !customer.is_active);
      setNotice(
        customer.is_active
          ? `Deactivated "${customer.name}". Employees can no longer punch in here.`
          : `Reactivated "${customer.name}".`,
      );
      await loadData();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to update status.');
    }
  }

  async function handleDelete(customer: CustomerRecord) {
    const confirmed = window.confirm(
      `Permanently delete "${customer.name}"?\n\nNote: Customers with past visits cannot be deleted—deactivate them instead.`,
    );
    if (!confirmed) return;

    setErrorMessage(null);
    setNotice(null);
    try {
      await deleteCustomer(customer.id);
      setNotice(`Deleted "${customer.name}".`);
      await loadData();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to delete customer.');
    }
  }

  return (
    <AdminShell
      title="Customers"
      description="Add, edit, deactivate, or delete customer visit locations and adjust geofence distances."
      actions={
        <button
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
        >
          <Plus className="h-4 w-4" />
          Add Customer
        </button>
      }
    >
      {errorMessage && !modalOpen ? (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700">
          {errorMessage}
        </div>
      ) : null}
      {notice ? (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-800">
          {notice}
        </div>
      ) : null}

      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, code, or address..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
          />
        </div>

        <div className="flex gap-1.5">
          {(['all', 'active', 'inactive'] as StatusFilter[]).map((mode) => (
            <button
              key={mode}
              onClick={() => setStatusFilter(mode)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition ${
                statusFilter === mode
                  ? 'bg-teal-700 text-white'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {mode}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {loading ? (
          <div className="py-12 text-center text-sm text-slate-500">Loading customers...</div>
        ) : filtered.length === 0 ? (
          <div className="py-12 text-center">
            <p className="text-sm font-medium text-slate-700">No customers found</p>
            <p className="mt-1 text-xs text-slate-500">
              Click <strong>Add Customer</strong> to register your first location.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-xs font-medium uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Coordinates</th>
                  <th className="px-4 py-3">Allowed Distance</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((customer) => (
                  <tr key={customer.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3.5">
                      <div className="font-semibold text-slate-900">{customer.name}</div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        {customer.code ? `${customer.code} • ` : ''}
                        {customer.address || 'No address description'}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs text-slate-600">
                      {customer.latitude.toFixed(6)}, {customer.longitude.toFixed(6)}
                    </td>
                    <td className="px-4 py-3.5 font-medium text-slate-800">
                      {formatMeters(customer.geofence_radius_meters)}
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          customer.is_active
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {customer.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => openEditModal(customer)}
                          title="Edit customer"
                          className="rounded-lg p-2 text-slate-600 hover:bg-slate-100"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => void handleToggleActive(customer)}
                          title={customer.is_active ? 'Deactivate' : 'Reactivate'}
                          className={`rounded-lg p-2 ${
                            customer.is_active
                              ? 'text-amber-600 hover:bg-amber-50'
                              : 'text-emerald-600 hover:bg-emerald-50'
                          }`}
                        >
                          <Power className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => void handleDelete(customer)}
                          title="Delete customer"
                          className="rounded-lg p-2 text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">
                {form.id ? 'Edit Customer' : 'Add Customer'}
              </h2>
              <button
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Customer Name *
                  </label>
                  <input
                    required
                    value={form.name}
                    onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="e.g. ABC Supermarket"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Code (optional)
                  </label>
                  <input
                    value={form.code}
                    onChange={(e) => setForm((p) => ({ ...p, code: e.target.value }))}
                    placeholder="CUST-001"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Address / Place
                </label>
                <input
                  value={form.address}
                  onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))}
                  placeholder="Street, area, landmark"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Latitude *
                  </label>
                  <input
                    required
                    type="number"
                    step="any"
                    value={form.latitude}
                    onChange={(e) => setForm((p) => ({ ...p, latitude: e.target.value }))}
                    placeholder="e.g. 9.931233"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Longitude *
                  </label>
                  <input
                    required
                    type="number"
                    step="any"
                    value={form.longitude}
                    onChange={(e) => setForm((p) => ({ ...p, longitude: e.target.value }))}
                    placeholder="e.g. 76.267304"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={handleUseCurrentLocation}
                disabled={locating}
                className="inline-flex items-center gap-2 rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-medium text-teal-800 hover:bg-teal-100 disabled:opacity-60"
              >
                <Crosshair className="h-3.5 w-3.5" />
                {locating ? 'Getting location...' : 'Use my current browser location'}
              </button>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Allowed Punch IN Distance (meters) *
                </label>
                <input
                  required
                  type="number"
                  min={1}
                  max={5000}
                  value={form.geofence_radius_meters}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, geofence_radius_meters: e.target.value }))
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
                />
                <p className="mt-1 text-xs text-slate-500">
                  Default is {defaultRadius} m. Increase if GPS drifts indoors for this site.
                </p>
              </div>

              {errorMessage ? (
                <div className="rounded-xl bg-red-50 p-3 text-xs text-red-700">{errorMessage}</div>
              ) : null}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
                >
                  {saving ? 'Saving...' : form.id ? 'Save Changes' : 'Add Customer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </AdminShell>
  );
}
