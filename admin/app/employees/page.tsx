'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { UserPlus, X } from 'lucide-react';

import { AdminShell } from '@/components/AdminShell';
import { useAdminAuth } from '@/hooks/useAdminAuth';
import { createEmployeeAccount, listProfiles, updateProfileAccess } from '@/services/employees';
import type { ProfileRecord, UserRole } from '@/types';
import { formatDateTime } from '@/utils/format';

export default function EmployeesPage() {
  const { session, profile: myProfile, isAdmin } = useAdminAuth();
  const [profiles, setProfiles] = useState<ProfileRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<UserRole>('employee');
  const [modalError, setModalError] = useState<string | null>(null);

  const loadProfiles = useCallback(async () => {
    if (!isAdmin) return;
    setErrorMessage(null);
    try {
      const data = await listProfiles();
      setProfiles(data);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to load users.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;

    async function init() {
      try {
        const data = await listProfiles();
        if (active) {
          setProfiles(data);
          setErrorMessage(null);
        }
      } catch (err) {
        if (active) {
          setErrorMessage(err instanceof Error ? err.message : 'Unable to load users.');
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

  function openCreateModal() {
    setModalError(null);
    setFullName('');
    setEmail('');
    setPassword('');
    setPhone('');
    setRole('employee');
    setModalOpen(true);
  }

  async function handleCreateSubmit(e: FormEvent) {
    e.preventDefault();
    setModalError(null);
    setNotice(null);
    setCreating(true);
    try {
      await createEmployeeAccount({ fullName, email, password, phone, role });
      setModalOpen(false);
      setNotice(`Created ${role} account for "${fullName.trim()}". They can sign in now.`);
      await loadProfiles();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Unable to create employee.');
    } finally {
      setCreating(false);
    }
  }

  async function handleRoleChange(target: ProfileRecord, nextRole: UserRole) {
    if (target.id === session?.user.id && nextRole !== 'admin') {
      setErrorMessage('You cannot remove your own admin role.');
      return;
    }
    setErrorMessage(null);
    setNotice(null);
    try {
      await updateProfileAccess(target.id, { role: nextRole });
      setNotice(`Updated role for "${target.full_name || 'User'}" to ${nextRole}.`);
      await loadProfiles();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to update role.');
    }
  }

  async function handleToggleActive(target: ProfileRecord) {
    if (target.id === session?.user.id && target.is_active) {
      setErrorMessage('You cannot deactivate your own account.');
      return;
    }
    setErrorMessage(null);
    setNotice(null);
    try {
      await updateProfileAccess(target.id, { is_active: !target.is_active });
      setNotice(
        target.is_active
          ? `Deactivated "${target.full_name || 'User'}".`
          : `Reactivated "${target.full_name || 'User'}".`,
      );
      await loadProfiles();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to update status.');
    }
  }

  return (
    <AdminShell
      title="Employees"
      description="Add employee logins, manage roles, and control active access."
      actions={
        <button
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
        >
          <UserPlus className="h-4 w-4" />
          Add Employee
        </button>
      }
    >
      {errorMessage ? (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700">
          {errorMessage}
        </div>
      ) : null}
      {notice ? (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-800">
          {notice}
        </div>
      ) : null}

      <div className="space-y-6">
        <ProfileSection
          title="Employees"
          subtitle="Field staff who visit customer locations and punch in from the mobile app."
          items={profiles.filter((p) => p.role === 'employee')}
          emptyText="No employee accounts yet. Click Add Employee to create one."
          loading={loading}
          currentUserId={session?.user.id}
          timeZone={myProfile?.timezone}
          onRoleChange={handleRoleChange}
          onToggleActive={handleToggleActive}
        />

        <ProfileSection
          title="Administrators"
          subtitle="Managers with full access to customers, settings, attendance, and users."
          items={profiles.filter((p) => p.role === 'admin')}
          emptyText="No administrator accounts found."
          loading={loading}
          currentUserId={session?.user.id}
          timeZone={myProfile?.timezone}
          onRoleChange={handleRoleChange}
          onToggleActive={handleToggleActive}
        />
      </div>

      {modalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Add Employee</h2>
              <button
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Full Name *</label>
                <input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Rahul Nair"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Email *</label>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="employee@company.com"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Temporary Password * (min 8 characters)
                </label>
                <input
                  required
                  type="password"
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Phone (optional)
                  </label>
                  <input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 ..."
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Role *</label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as UserRole)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
                  >
                    <option value="employee">employee</option>
                    <option value="admin">admin</option>
                  </select>
                </div>
              </div>

              {modalError ? (
                <div className="rounded-xl bg-red-50 p-3 text-xs text-red-700">{modalError}</div>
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
                  disabled={creating}
                  className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
                >
                  {creating ? 'Creating...' : 'Create Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </AdminShell>
  );
}

function ProfileSection({
  title,
  subtitle,
  items,
  emptyText,
  loading,
  currentUserId,
  timeZone,
  onRoleChange,
  onToggleActive,
}: {
  title: string;
  subtitle: string;
  items: ProfileRecord[];
  emptyText: string;
  loading: boolean;
  currentUserId?: string;
  timeZone?: string;
  onRoleChange: (target: ProfileRecord, nextRole: UserRole) => Promise<void>;
  onToggleActive: (target: ProfileRecord) => Promise<void>;
}) {
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            {title}{' '}
            <span className="ml-1 text-sm font-medium text-slate-500">({items.length})</span>
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>
        </div>
      </div>

      {loading ? (
        <div className="py-10 text-center text-sm text-slate-500">Loading...</div>
      ) : items.length === 0 ? (
        <div className="py-10 text-center text-sm text-slate-500">{emptyText}</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-xs font-medium uppercase tracking-wide text-slate-500">
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Created</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((p) => {
                const isMe = p.id === currentUserId;
                return (
                  <tr key={p.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3.5">
                      <div className="font-semibold text-slate-900">
                        {p.full_name || 'Unnamed User'} {isMe ? '(You)' : ''}
                      </div>
                      <div className="text-xs text-slate-500">
                        {p.phone ? `${p.phone} • ` : ''}
                        <span className="font-mono">{p.id}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <select
                        value={p.role}
                        disabled={isMe}
                        onChange={(e) => void onRoleChange(p, e.target.value as UserRole)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 disabled:bg-slate-50 disabled:text-slate-500"
                      >
                        <option value="employee">employee</option>
                        <option value="admin">admin</option>
                      </select>
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          p.is_active
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {p.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-slate-600">
                      {formatDateTime(p.created_at, timeZone)}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <button
                        disabled={isMe}
                        onClick={() => void onToggleActive(p)}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                      >
                        {p.is_active ? 'Deactivate' : 'Reactivate'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
