import React, { useEffect, useState } from 'react';
import { Lock, ShieldCheck } from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { useT } from '../../i18n/translations';
import type { AdminRole, RolePermissions } from '../../shared/types';

export interface LoggedInAdmin {
  id: number;
  email: string;
  name: string;
  role: AdminRole;
  permissions: RolePermissions;
}

interface AdminAuthGateProps {
  onAuthenticated: (token: string, user: LoggedInAdmin) => void;
  onBackToStore: () => void;
}

export const AdminAuthGate: React.FC<AdminAuthGateProps> = ({
  onAuthenticated,
  onBackToStore,
}) => {
  const { lang } = useStore();
  const t = useT(lang);

  const [checking, setChecking] = useState(true);
  const [needsBootstrap, setNeedsBootstrap] = useState(false);

  // Login fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');

  // Bootstrap fields
  const [name, setName] = useState('');
  const [setupData, setSetupData] = useState<{
    setupToken: string;
    totpSecret: string;
    qrDataUrl: string;
    recoveryCodes: string[];
  } | null>(null);

  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        // Try refreshing existing HttpOnly session first
        const refreshRes = await fetch('/api/auth/refresh', {
          method: 'POST',
          headers: { 'X-Requested-With': 'ChUniqueApp' },
          credentials: 'include',
        });
        if (refreshRes.ok && active) {
          const data = await refreshRes.json();
          onAuthenticated(data.accessToken, data.user);
          return;
        }
        const statusRes = await fetch('/api/auth/status');
        if (statusRes.ok && active) {
          const st = await statusRes.json();
          setNeedsBootstrap(Boolean(st.needsBootstrap));
        }
      } catch {
        // ignore
      } finally {
        if (active) setChecking(false);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [onAuthenticated]);

  const handleBootstrapPrepare = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/bootstrap/prepare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Error preparing setup');
        return;
      }
      setSetupData(data);
    } catch {
      setError('Connection failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBootstrapComplete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!setupData) return;
    setError('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/bootstrap/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          setupToken: setupData.setupToken,
          totpCode,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Invalid 2FA code');
        return;
      }
      onAuthenticated(data.accessToken, data.user);
    } catch {
      setError('Connection failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email, password, totpCode }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Authentication failed');
        return;
      }
      onAuthenticated(data.accessToken, data.user);
    } catch {
      setError('Connection failed');
    } finally {
      setSubmitting(false);
    }
  };

  if (checking) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-stone-50">
        <p className="text-sm text-stone-500">{t.common.loading}</p>
      </div>
    );
  }

  return (
    <div className="min-h-dvh flex items-center justify-center bg-stone-100 p-4">
      <div className="w-full max-w-md bg-white border border-stone-200 p-8 shadow-sm">
        <div className="flex items-center justify-between mb-6 pb-4 border-b border-stone-200">
          <div className="flex items-center gap-2.5">
            <Lock className="w-5 h-5 text-[var(--accent-color)]" />
            <h1 className="text-lg font-semibold text-stone-900">
              {needsBootstrap ? t.admin.bootstrapTitle : t.admin.loginTitle}
            </h1>
          </div>
          <button
            type="button"
            onClick={onBackToStore}
            className="text-xs text-stone-500 hover:text-stone-900 underline cursor-pointer"
          >
            {t.admin.backToStore}
          </button>
        </div>

        {error && (
          <div className="mb-4 border border-red-300 bg-red-50 p-3 text-xs text-red-800">
            {error}
          </div>
        )}

        {needsBootstrap && !setupData && (
          <form onSubmit={handleBootstrapPrepare} className="space-y-4">
            <p className="text-xs text-stone-600 leading-relaxed">{t.admin.bootstrapDesc}</p>
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">
                {t.admin.name}
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">
                {t.admin.email}
              </label>
              <input
                type="email"
                required
                dir="ltr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">
                {t.admin.password}
              </label>
              <input
                type="password"
                required
                minLength={8}
                dir="ltr"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="w-full bg-stone-900 py-3 text-xs font-medium text-white hover:bg-stone-800 cursor-pointer"
            >
              {submitting ? t.common.loading : t.admin.prepare2fa}
            </button>
          </form>
        )}

        {needsBootstrap && setupData && (
          <form onSubmit={handleBootstrapComplete} className="space-y-4">
            <p className="text-xs text-stone-600 leading-relaxed">{t.admin.scanQrNote}</p>
            <div className="flex flex-col items-center bg-stone-50 border border-stone-200 p-4">
              <img src={setupData.qrDataUrl} alt="2FA QR Code" className="w-40 h-40" />
              <p className="mt-2 text-xs font-mono text-stone-700 select-all break-all text-center">
                {setupData.totpSecret}
              </p>
            </div>
            <div className="bg-amber-50 border border-amber-200 p-3">
              <p className="text-[11px] font-semibold text-amber-900 mb-1">
                {lang === 'ar' ? 'أكواد الاسترداد للطوارئ:' : 'Emergency Recovery Codes:'}
              </p>
              <div className="grid grid-cols-2 gap-1 font-mono text-[11px] text-amber-950">
                {setupData.recoveryCodes.map((c) => (
                  <span key={c}>{c}</span>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">
                {t.admin.totpCode}
              </label>
              <input
                type="text"
                required
                dir="ltr"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                placeholder="123456"
                className="w-full border border-stone-300 px-3 py-2 text-sm font-mono focus:border-stone-900 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="w-full flex items-center justify-center gap-2 bg-stone-900 py-3 text-xs font-medium text-white hover:bg-stone-800 cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{submitting ? t.common.loading : t.admin.verifyComplete}</span>
            </button>
          </form>
        )}

        {!needsBootstrap && (
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">
                {t.admin.email}
              </label>
              <input
                type="email"
                required
                dir="ltr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">
                {t.admin.password}
              </label>
              <input
                type="password"
                required
                dir="ltr"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">
                {t.admin.totpCode}
              </label>
              <input
                type="text"
                required
                dir="ltr"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                placeholder="123456"
                className="w-full border border-stone-300 px-3 py-2 text-sm font-mono focus:border-stone-900 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="w-full bg-stone-900 py-3 text-xs font-medium text-white hover:bg-stone-800 cursor-pointer"
            >
              {submitting ? t.common.loading : t.admin.signIn}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
