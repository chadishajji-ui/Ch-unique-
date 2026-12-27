import React from 'react';
import { MessageCircle } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { useT } from '../i18n/translations';
import { buildWhatsAppLink } from '../shared/pricing';

interface StoreFooterProps {
  onNavigate: (path: string) => void;
}

export const StoreFooter: React.FC<StoreFooterProps> = ({ onNavigate }) => {
  const { lang, bootstrap } = useStore();
  const t = useT(lang);
  const { store_identity, contact, whatsapp } = bootstrap.settings;

  const brandName = lang === 'ar' ? store_identity.name_ar : store_identity.name_en;
  const tagline = lang === 'ar' ? store_identity.tagline_ar : store_identity.tagline_en;
  const footerMenus = bootstrap.menus.filter((m) => m.location === 'footer' && m.is_visible === 1);
  const waHref = buildWhatsAppLink(
    contact.whatsapp || whatsapp.phone,
    lang === 'ar' ? whatsapp.welcome_ar : whatsapp.welcome_en
  );

  return (
    <footer className="border-t border-stone-200 bg-[var(--bg-surface)] text-stone-700 mt-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-14">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-10">
          <div>
            <h2
              className="text-2xl font-semibold text-[var(--text-primary)]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {brandName}
            </h2>
            <p className="mt-3 text-sm text-stone-500 leading-relaxed max-w-sm">{tagline}</p>
            <p className="mt-4 text-xs text-stone-500">
              {lang === 'ar' ? contact.address_ar : contact.address_en}
            </p>
            <p className="mt-1 text-xs text-stone-500">
              {lang === 'ar' ? contact.hours_ar : contact.hours_en}
            </p>
          </div>

          <div>
            <h3 className="text-xs font-semibold tracking-wider text-stone-900 mb-4">
              {lang === 'ar' ? 'روابط سريعة' : 'Gallery & Policies'}
            </h3>
            <ul className="space-y-2.5 text-sm">
              {footerMenus.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => onNavigate(item.url)}
                    className="text-stone-600 hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                  >
                    {lang === 'ar' ? item.label_ar : item.label_en}
                  </button>
                </li>
              ))}
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('/contact')}
                  className="text-stone-600 hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                >
                  {t.nav.contact}
                </button>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-semibold tracking-wider text-stone-900 mb-4">
              {lang === 'ar' ? 'خدمة العملاء والدفع' : 'Concierge & Whish Money'}
            </h3>
            <p className="text-sm text-stone-500 leading-relaxed mb-4">
              {lang === 'ar'
                ? 'تُعتمد جميع الأسعار بالدولار الأمريكي ($ USD). يتم تأكيد الطلب عبر WhatsApp والدفع عبر Whish Money.'
                : 'All pieces are priced in USD ($). Orders are confirmed via WhatsApp and settled via Whish Money.'}
            </p>
            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 border border-stone-900 px-4 py-2 text-xs font-medium text-stone-900 hover:bg-stone-900 hover:text-white transition-colors"
            >
              <MessageCircle className="w-4 h-4" />
              <span>{t.contact.whatsappDirect}</span>
            </a>
            <div className="mt-4 flex items-center gap-4 text-xs text-stone-500">
              {contact.instagram && (
                <a href={contact.instagram} target="_blank" rel="noopener noreferrer" className="hover:text-stone-900">
                  Instagram
                </a>
              )}
              {contact.facebook && (
                <a href={contact.facebook} target="_blank" rel="noopener noreferrer" className="hover:text-stone-900">
                  Facebook
                </a>
              )}
              {contact.tiktok && (
                <a href={contact.tiktok} target="_blank" rel="noopener noreferrer" className="hover:text-stone-900">
                  TikTok
                </a>
              )}
            </div>
          </div>
        </div>

        <div className="mt-12 pt-6 border-t border-stone-200/80 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-stone-500">
          <span>
            © {new Date().getFullYear()} {brandName}
          </span>
          <button
            type="button"
            onClick={() => onNavigate('/admin')}
            className="hover:text-stone-900 transition-colors cursor-pointer"
          >
            {t.nav.admin}
          </button>
        </div>
      </div>
    </footer>
  );
};
