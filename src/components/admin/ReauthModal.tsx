import React, { useState } from 'react';
import { ShieldAlert, X } from 'lucide-react';
import { useStore } from '../../context/StoreContext';

interface ReauthModalProps {
  open: boolean;
  onClose: () => void;
  onConfirm: (cred: { reauthCode?: string; reauthPassword?: string }) => Promise<void>;
}

export const ReauthModal: React.FC<ReauthModalProps> = ({ open, onClose, onConfirm }) => {
  const { lang } = useStore();
  const [mode, setMode] = useState<'totp' | 'password'>('totp');
  const [val, setVal] = useState('');
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!val.trim()) return;
    setBusy(true);
    try {
      await onConfirm(mode === 'totp' ? { reauthCode: val.trim() } : { reauthPassword: val });
      setVal('');
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-sm bg-white border border-stone-200 p-6 shadow-xl">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2 text-amber-800">
            <ShieldAlert className="w-5 h-5" />
            <h3 className="text-sm font-semibold text-stone-900">
              {lang === 'ar' ? 'تأكيد أمني لإجراء حساس' : 'Sensitive Action Confirmation'}
            </h3>
          </div>
          <button type="button" onClick={onClose} className="text-stone-400 hover:text-stone-900">
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-stone-600 leading-relaxed mb-4">
          {lang === 'ar'
            ? 'يتطلب هذا التعديل (الأسعار، الصلاحيات، الإعدادات، أو الحذف) تأكيداً إضافياً برمز 2FA أو كلمة المرور.'
            : 'Modifying prices, permissions, published settings, or archiving requires 2FA code or password confirmation.'}
        </p>

        <div className="flex border border-stone-200 mb-3 text-xs">
          <button
            type="button"
            onClick={() => {
              setMode('totp');
              setVal('');
            }}
            className={`flex-1 py-1.5 font-medium ${mode === 'totp' ? 'bg-stone-900 text-white' : 'text-stone-600'}`}
          >
            {lang === 'ar' ? 'رمز 2FA' : '2FA Code'}
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('password');
              setVal('');
            }}
            className={`flex-1 py-1.5 font-medium ${mode === 'password' ? 'bg-stone-900 text-white' : 'text-stone-600'}`}
          >
            {lang === 'ar' ? 'كلمة المرور' : 'Password'}
          </button>
        </div>

        <form onSubmit={submit} className="space-y-3">
          <input
            type={mode === 'password' ? 'password' : 'text'}
            required
            autoFocus
            dir="ltr"
            value={val}
            onChange={(e) => setVal(e.target.value)}
            placeholder={mode === 'totp' ? '123456' : '••••••••'}
            className="w-full border border-stone-300 px-3 py-2 text-sm font-mono focus:border-stone-900 focus:outline-none"
          />
          <div className="flex gap-2 justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs text-stone-600 border border-stone-300"
            >
              {lang === 'ar' ? 'إلغاء' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-xs font-medium bg-stone-900 text-white hover:bg-stone-800"
            >
              {busy ? '...' : lang === 'ar' ? 'تأكيد وتنفيذ' : 'Confirm'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
