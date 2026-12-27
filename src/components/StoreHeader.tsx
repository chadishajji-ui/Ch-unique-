import React, { useState } from 'react';
import { Globe, Menu, ShoppingBag, X } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { useT } from '../i18n/translations';
import { PWAInstallButton } from './PWAComponents';

interface StoreHeaderProps {
  currentPath: string;
  onNavigate: (path: string) => void;
}

export const StoreHeader: React.FC<StoreHeaderProps> = ({ currentPath, onNavigate }) => {
  const { lang, toggleLang, bootstrap, cart, setCartOpen, previewDraft } = useStore();
  const t = useT(lang);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const identity = bootstrap.settings.store_identity;
  const brandTitle = lang === 'ar' ? identity.name_ar : identity.name_en;
  const headerMenus = bootstrap.menus.filter((m) => m.location === 'header' && m.is_visible === 1);
  const cartCount = cart.reduce((sum, item) => sum + item.qty, 0);

  const handleNav = (url: string) => {
    setMobileMenuOpen(false);
    onNavigate(url);
  };

  return (
    <>
      {previewDraft && (
        <div className="bg-amber-900 text-amber-50 text-center py-1.5 px-4 text-xs font-medium">
          {t.common.previewDraftBadge}
        </div>
      )}
      <header className="sticky top-0 z-40 border-b border-stone-200/80 bg-[var(--bg-canvas)]/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 md:gap-8 px-4 sm:px-6 lg:px-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="md:hidden p-2 -ms-2 text-stone-700 hover:text-stone-900"
              aria-label="Toggle Menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <button
              type="button"
              onClick={() => handleNav('/')}
              className="flex items-center gap-2.5 text-start whitespace-nowrap shrink-0 cursor-pointer"
            >
              {identity.logo_url ? (
                <img
                  src={identity.logo_url}
                  alt={brandTitle}
                  referrerPolicy="no-referrer"
                  className="h-8 w-auto object-contain"
                />
              ) : null}
              <span
                className="text-xl sm:text-2xl font-semibold tracking-tight text-[var(--text-primary)] whitespace-nowrap shrink-0"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {brandTitle}
              </span>
            </button>
          </div>

          {/* Zone 2: Concise single-line navigation links */}
          <nav className="hidden md:flex items-center gap-6 lg:gap-7 text-sm font-medium text-stone-600">
            {headerMenus.map((item) => {
              const active = currentPath === item.url;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNav(item.url)}
                  className={`whitespace-nowrap shrink-0 transition-colors pb-0.5 cursor-pointer ${
                    active
                      ? 'text-[var(--text-primary)] border-b border-[var(--accent-color)]'
                      : 'hover:text-[var(--text-primary)]'
                  }`}
                >
                  {lang === 'ar' ? item.label_ar : item.label_en}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => handleNav('/admin')}
              className={`whitespace-nowrap shrink-0 transition-colors pb-0.5 cursor-pointer ${
                currentPath.startsWith('/admin')
                  ? 'text-[var(--text-primary)] border-b border-[var(--accent-color)]'
                  : 'hover:text-[var(--text-primary)]'
              }`}
            >
              {t.nav.admin}
            </button>
          </nav>

          {/* Zone 3: Language Switcher + PWA Install + Bag Action */}
          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={toggleLang}
              className="inline-flex items-center gap-1.5 border border-stone-300/90 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:border-stone-900 hover:text-stone-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              aria-label="Switch Language"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'EN' : 'عربي'}</span>
            </button>
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="inline-flex items-center gap-2 bg-[var(--text-primary)] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:opacity-90 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>{t.nav.cart}</span>
              <span className="tabular-nums font-mono text-[11px] opacity-90">({cartCount})</span>
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-stone-200 bg-[var(--bg-surface)] px-4 py-4 space-y-2">
            {headerMenus.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.url)}
                className="block w-full text-start py-2 text-sm font-medium text-stone-800 hover:text-[var(--accent-color)]"
              >
                {lang === 'ar' ? item.label_ar : item.label_en}
              </button>
            ))}
            <button
              type="button"
              onClick={() => handleNav('/admin')}
              className="block w-full text-start py-2 text-sm font-medium text-stone-800 hover:text-[var(--accent-color)]"
            >
              {t.nav.admin}
            </button>
          </div>
        )}
      </header>
    </>
  );
};
