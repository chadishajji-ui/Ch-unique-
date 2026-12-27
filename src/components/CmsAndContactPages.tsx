import React, { useEffect, useState } from 'react';
import { Clock, Mail, MapPin, MessageCircle } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { useT } from '../i18n/translations';
import { buildWhatsAppLink } from '../shared/pricing';
import type { CmsPage } from '../shared/types';
import { SEOHead } from './SEOHead';

export const CmsPageView: React.FC<{ slug: string }> = ({ slug }) => {
  const { lang } = useStore();
  const t = useT(lang);
  const [page, setPage] = useState<CmsPage | null>(null);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    setPage(null);
    setNotFound(false);
    fetch(`/api/public/pages/${encodeURIComponent(slug)}?t=${Date.now()}`, { cache: 'no-store' })
      .then((res) => {
        if (!res.ok) throw new Error('Not found');
        return res.json();
      })
      .then((data: { page: CmsPage }) => setPage(data.page))
      .catch(() => setNotFound(true));
  }, [slug]);

  if (notFound) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-20 text-center">
        <p className="text-stone-600">404 — Page not found</p>
      </main>
    );
  }

  if (!page) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-20 text-center">
        <p className="text-stone-500 text-sm">{t.common.loading}</p>
      </main>
    );
  }

  const title = lang === 'ar' ? page.title_ar : page.title_en;
  const html = lang === 'ar' ? page.content_ar : page.content_en;

  return (
    <main className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 py-14">
      <SEOHead page={page} />
      <article className="bg-[var(--bg-surface)] border border-stone-200 p-8 sm:p-12">
        <h1
          className="text-3xl sm:text-4xl font-semibold text-[var(--text-primary)] pb-6 border-b border-stone-200"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          {title}
        </h1>
        <div
          className="mt-8 space-y-4 text-stone-700 leading-relaxed prose-headings:font-semibold prose-h2:text-2xl prose-h3:text-lg prose-ul:list-disc prose-ul:ps-6"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      </article>
    </main>
  );
};

export const ContactPageView: React.FC = () => {
  const { lang, bootstrap } = useStore();
  const t = useT(lang);
  const { contact, whatsapp } = bootstrap.settings;

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState(false);
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState('');

  const waLink = buildWhatsAppLink(
    contact.whatsapp || whatsapp.phone,
    lang === 'ar' ? whatsapp.welcome_ar : whatsapp.welcome_en
  );

  const submitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setErr('');
    try {
      const res = await fetch('/api/public/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, phone, message }),
      });
      if (!res.ok) {
        const d = await res.json();
        setErr(d.error || 'Error');
        return;
      }
      setSent(true);
      setName('');
      setEmail('');
      setPhone('');
      setMessage('');
    } catch {
      setErr('Network error');
    } finally {
      setSending(false);
    }
  };

  return (
    <main className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-14">
      <SEOHead customTitle={`${t.contact.title} — Ch Unique`} />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
        <div className="lg:col-span-5 space-y-6">
          <h1
            className="text-3xl sm:text-4xl font-semibold text-[var(--text-primary)]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {t.contact.title}
          </h1>
          <p className="text-sm text-stone-600 leading-relaxed">{t.contact.subtitle}</p>

          <div className="space-y-4 pt-4 border-t border-stone-200 text-sm text-stone-700">
            <div className="flex items-start gap-3">
              <MapPin className="w-4 h-4 text-[var(--accent-color)] mt-1 shrink-0" />
              <div>
                <p className="font-medium text-stone-900">{t.contact.addressLabel}</p>
                <p className="text-stone-600">
                  {lang === 'ar' ? contact.address_ar : contact.address_en}
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Clock className="w-4 h-4 text-[var(--accent-color)] mt-1 shrink-0" />
              <div>
                <p className="font-medium text-stone-900">{t.contact.hoursLabel}</p>
                <p className="text-stone-600">
                  {lang === 'ar' ? contact.hours_ar : contact.hours_en}
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Mail className="w-4 h-4 text-[var(--accent-color)] mt-1 shrink-0" />
              <div>
                <p className="font-medium text-stone-900">{t.contact.emailLabel}</p>
                <p className="text-stone-600 font-mono">{contact.email}</p>
              </div>
            </div>
          </div>

          <a
            href={waLink}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2.5 bg-emerald-800 px-5 py-3 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors"
          >
            <MessageCircle className="w-4 h-4" />
            <span>{t.contact.whatsappDirect}</span>
          </a>
        </div>

        <div className="lg:col-span-7 bg-[var(--bg-surface)] border border-stone-200 p-8">
          <h2
            className="text-2xl font-semibold text-[var(--text-primary)] mb-6"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {t.contact.formTitle}
          </h2>

          {sent ? (
            <div className="border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-900">
              {t.contact.sentSuccess}
            </div>
          ) : (
            <form onSubmit={submitForm} className="space-y-4">
              {err && <p className="text-xs text-red-700">{err}</p>}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    {t.contact.name}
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
                    {t.contact.email}
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">
                  {t.contact.phone}
                </label>
                <input
                  type="tel"
                  dir="ltr"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">
                  {t.contact.message}
                </label>
                <textarea
                  rows={4}
                  required
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  className="w-full border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={sending}
                className="bg-[var(--text-primary)] px-6 py-3 text-xs font-medium text-white hover:bg-[var(--accent-color)] transition-colors cursor-pointer"
              >
                {sending ? t.common.loading : t.contact.send}
              </button>
            </form>
          )}
        </div>
      </div>
    </main>
  );
};
