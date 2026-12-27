import React, { useCallback, useEffect, useState } from 'react';
import { Download, KeyRound, ShieldOff, UserPlus } from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import type { AdminRole } from '../../shared/types';
import { ReauthModal } from './ReauthModal';

interface AdminSecurityTabProps {
  mode: 'users' | 'audit';
  apiFetch: (url: string, init?: RequestInit) => Promise<Response>;
  canEditUsers: boolean;
}

export const AdminSecurityTab: React.FC<AdminSecurityTabProps> = ({
  mode,
  apiFetch,
  canEditUsers,
}) => {
  const { lang } = useStore();
  const [users, setUsers] = useState<Array<Record<string, unknown>>>([]);
  const [sessions, setSessions] = useState<Array<Record<string, unknown>>>([]);
  const [auditLogs, setAuditLogs] = useState<Array<Record<string, unknown>>>([]);

  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<AdminRole>('orders_staff');
  const [created2fa, setCreated2fa] = useState<{
    totpSecret: string;
    qrDataUrl: string;
    recoveryCodes: string[];
  } | null>(null);

  const [pendingSensitive, setPendingSensitive] = useState<
    ((cred: { reauthCode?: string; reauthPassword?: string }) => Promise<void>) | null
  >(null);

  const load = useCallback(async () => {
    if (mode === 'users') {
      const res = await apiFetch('/api/admin/users');
      if (res.ok) {
        const d = await res.json();
        setUsers(d.users);
        setSessions(d.sessions);
      }
    } else {
      const res = await apiFetch('/api/admin/audit-logs');
      if (res.ok) {
        const d = await res.json();
        setAuditLogs(d.logs);
      }
    }
  }, [mode, apiFetch]);

  useEffect(() => {
    void load();
  }, [load]);

  const createStaff = (e: React.FormEvent) => {
    e.preventDefault();
    setPendingSensitive(() => async (cred: { reauthCode?: string; reauthPassword?: string }) => {
      const res = await apiFetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName,
          email: newEmail,
          password: newPassword,
          role: newRole,
          ...cred,
        }),
      });
      if (res.ok) {
        const d = await res.json();
        setCreated2fa(d);
        setNewName('');
        setNewEmail('');
        setNewPassword('');
        await load();
      }
    });
  };

  const revokeSessions = (userId: number) => {
    setPendingSensitive(() => async (cred: { reauthCode?: string; reauthPassword?: string }) => {
      const res = await apiFetch(`/api/admin/users/${userId}/revoke-sessions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cred),
      });
      if (res.ok) await load();
    });
  };

  const downloadBackup = async () => {
    const res = await apiFetch('/api/admin/backup');
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ch-unique-d1-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (mode === 'users') {
    return (
      <div className="space-y-6">
        {canEditUsers && (
          <div className="bg-white border border-stone-200 p-5 space-y-4">
            <h3 className="text-sm font-semibold flex items-center gap-2">
              <UserPlus className="w-4 h-4" />
              <span>{lang === 'ar' ? 'إضافة موظف بصلاحيات و 2FA' : 'Add Staff Account (RBAC + 2FA)'}</span>
            </h3>
            <form onSubmit={createStaff} className="grid grid-cols-1 sm:grid-cols-5 gap-2 text-xs">
              <input
                required
                placeholder="Name"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="border px-2.5 py-2"
              />
              <input
                required
                type="email"
                dir="ltr"
                placeholder="staff@chunique.store"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                className="border px-2.5 py-2"
              />
              <input
                required
                type="password"
                minLength={8}
                dir="ltr"
                placeholder="Password (8+)"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="border px-2.5 py-2"
              />
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as AdminRole)}
                className="border px-2.5 py-2 bg-white"
              >
                <option value="manager">Manager (مدير)</option>
                <option value="orders_staff">Orders Staff (موظف طلبات)</option>
                <option value="inventory_staff">Inventory Staff (موظف مخزون)</option>
              </select>
              <button type="submit" className="bg-stone-900 text-white py-2 px-4 cursor-pointer">
                {lang === 'ar' ? 'إنشاء وتوليد 2FA' : 'Create + 2FA'}
              </button>
            </form>

            {created2fa && (
              <div className="border border-amber-300 bg-amber-50 p-4 flex flex-col sm:flex-row items-center gap-4 text-xs">
                <img src={created2fa.qrDataUrl} alt="Staff 2FA QR" className="w-32 h-32 bg-white p-1 border" />
                <div className="space-y-1">
                  <p className="font-semibold">
                    {lang === 'ar' ? 'مفتاح المصادقة الثنائية للموظف الجديد:' : 'Staff 2FA Enrollment Secret:'}
                  </p>
                  <p className="font-mono select-all">{created2fa.totpSecret}</p>
                  <p className="text-stone-600">Recovery: {created2fa.recoveryCodes.join(', ')}</p>
                </div>
              </div>
            )}
          </div>
        )}

        <div className="bg-white border border-stone-200 p-5 space-y-4">
          <h3 className="text-sm font-semibold">
            {lang === 'ar' ? 'فريق الإدارة والجلسات النشطة' : 'Staff Accounts & Active Sessions'}
          </h3>
          <table className="w-full text-xs">
            <thead className="bg-stone-50 border-b text-stone-500">
              <tr>
                <th className="py-2 px-3 text-start">Name</th>
                <th className="py-2 px-3 text-start">Email</th>
                <th className="py-2 px-3 text-start">Role</th>
                <th className="py-2 px-3 text-start">2FA</th>
                <th className="py-2 px-3 text-end">Active Sessions</th>
                <th className="py-2 px-3 text-end">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {users.map((u) => {
                const activeCount = sessions.filter((s) => Number(s.user_id) === Number(u.id)).length;
                return (
                  <tr key={String(u.id)}>
                    <td className="py-2.5 px-3 font-medium">{String(u.name)}</td>
                    <td className="py-2.5 px-3 font-mono">{String(u.email)}</td>
                    <td className="py-2.5 px-3">{String(u.role)}</td>
                    <td className="py-2.5 px-3 text-emerald-700 font-medium">
                      <KeyRound className="w-3.5 h-3.5 inline me-1" />
                      Active
                    </td>
                    <td className="py-2.5 px-3 text-end font-mono tabular-nums">{activeCount}</td>
                    <td className="py-2.5 px-3 text-end">
                      {canEditUsers && (
                        <button
                          type="button"
                          onClick={() => revokeSessions(Number(u.id))}
                          className="inline-flex items-center gap-1 text-red-700 hover:underline cursor-pointer"
                        >
                          <ShieldOff className="w-3.5 h-3.5" />
                          <span>{lang === 'ar' ? 'إلغاء الجلسات' : 'Revoke Sessions'}</span>
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <ReauthModal
          open={Boolean(pendingSensitive)}
          onClose={() => setPendingSensitive(null)}
          onConfirm={async (cred) => {
            if (pendingSensitive) await pendingSensitive(cred);
          }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="bg-white border border-stone-200 p-4 flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold">
            {lang === 'ar' ? 'سجل التدقيق غير القابل للتعديل' : 'Immutable Security Audit Log'}
          </h3>
          <p className="text-xs text-stone-500">
            {lang === 'ar'
              ? 'يُسجل كل إجراء إداري مع الطابع الزمني والمنفذ ولا يمكن تعديله أو حذفه من الواجهة.'
              : 'Append-only log tracking every admin action, actor, timestamp, and value diff.'}
          </p>
        </div>
        <button
          type="button"
          onClick={downloadBackup}
          className="inline-flex items-center gap-1.5 bg-stone-900 text-white px-3.5 py-2 text-xs font-medium cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{lang === 'ar' ? 'نسخة احتياطية D1 JSON' : 'Export D1 Backup'}</span>
        </button>
      </div>

      <div className="bg-white border border-stone-200 overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-stone-50 border-b text-stone-500">
            <tr>
              <th className="py-2 px-3 text-start">Time</th>
              <th className="py-2 px-3 text-start">Actor</th>
              <th className="py-2 px-3 text-start">Action</th>
              <th className="py-2 px-3 text-start">Target</th>
              <th className="py-2 px-3 text-start">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100 font-mono text-[11px]">
            {auditLogs.map((l) => (
              <tr key={String(l.id)}>
                <td className="py-2 px-3 whitespace-nowrap">{String(l.created_at)}</td>
                <td className="py-2 px-3">{String(l.actor_email)}</td>
                <td className="py-2 px-3 font-semibold text-stone-900">{String(l.action)}</td>
                <td className="py-2 px-3">
                  {String(l.entity_type)} #{String(l.entity_id)}
                </td>
                <td className="py-2 px-3 max-w-xs truncate text-stone-500">
                  {String(l.new_value_json || l.old_value_json || '—')}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
