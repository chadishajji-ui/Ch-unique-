import React from 'react';
import { ArrowLeft, ArrowRight, ShieldCheck, Sparkles } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { useT } from '../i18n/translations';
import { ProductCard } from './ProductCard';
import { ResilientImage } from './ResilientImage';

interface StoreHomeProps {
  onNavigate: (path: string) => void;
}

export const StoreHome: React.FC<StoreHomeProps> = ({ onNavigate }) => {
  const { lang, bootstrap, products } = useStore();
  const t = useT(lang);
  const ArrowIcon = lang === 'ar' ? ArrowLeft : ArrowRight;

  const activeBanner = bootstrap.banners[0];
  const heroTitle = activeBanner
    ? lang === 'ar'
      ? activeBanner.title_ar
      : activeBanner.title_en
    : lang === 'ar'
    ? bootstrap.settings.store_identity.name_ar
    : bootstrap.settings.store_identity.name_en;

  const heroSubtitle = activeBanner
    ? lang === 'ar'
      ? activeBanner.subtitle_ar
      : activeBanner.subtitle_en
    : lang === 'ar'
    ? bootstrap.settings.store_identity.tagline_ar
    : bootstrap.settings.store_identity.tagline_en;

  const heroCta = activeBanner
    ? lang === 'ar'
      ? activeBanner.cta_label_ar || t.home.exploreBtn
      : activeBanner.cta_label_en || t.home.exploreBtn
    : t.home.exploreBtn;

  const heroImg =
    activeBanner?.image_url || '/src/assets/images/hero_antiques_atelier_1798391615454.jpg';

  const topCategories = bootstrap.categories.filter((c) => c.parent_id === null).slice(0, 4);
  const newestProducts = products.slice(0, 3);
  const bestSellers = [...products].sort((a, b) => b.sales_count - a.sales_count).slice(0, 3);

  const visibleSections = [...bootstrap.homeSections]
    .filter((s) => s.is_visible === 1)
    .sort((a, b) => a.sort_order - b.sort_order);

  return (
    <main className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
      {/* 1. Storefront Hero Showcase (Split Editorial Layout) */}
      <section className="py-10 lg:py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          <div className="lg:col-span-5 flex flex-col justify-center py-4">
            <p className="text-xs font-medium tracking-wider text-[var(--accent-color)] mb-3">
              {t.home.heroKicker}
            </p>
            <h1
              className="text-3xl sm:text-5xl font-semibold text-[var(--text-primary)] leading-[1.15] text-balance"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {heroTitle}
            </h1>
            <p className="mt-5 text-base text-stone-600 leading-relaxed max-w-lg">
              {heroSubtitle}
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => onNavigate(activeBanner?.link_url || '/catalog')}
                className="inline-flex items-center gap-2.5 bg-[var(--text-primary)] px-6 py-3 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-color)] whitespace-nowrap cursor-pointer"
              >
                <span>{heroCta}</span>
                <ArrowIcon className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/page/about')}
                className="text-sm font-medium text-stone-700 hover:text-[var(--text-primary)] underline underline-offset-4 cursor-pointer"
              >
                {t.nav.about}
              </button>
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="aspect-[16/9] lg:h-full w-full overflow-hidden border border-stone-200 bg-stone-100">
              <ResilientImage
                src={heroImg}
                alt={heroTitle}
                className="h-full w-full object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Data-Driven Home Sections (ordered and toggled from No-Code Admin) */}
      {visibleSections.map((sec) => {
        const title = lang === 'ar' ? sec.title_ar : sec.title_en;
        const subtitle = lang === 'ar' ? sec.subtitle_ar : sec.subtitle_en;
        const cta = lang === 'ar' ? sec.cta_ar : sec.cta_en;

        if (sec.section_key === 'categories') {
          return (
            <section key={sec.id} className="py-12 border-t border-stone-200/80">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
                <div>
                  <h2
                    className="text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    {title}
                  </h2>
                  {subtitle && <p className="mt-2 text-sm text-stone-500">{subtitle}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('/catalog')}
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--accent-color)] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>{cta || t.home.viewAll}</span>
                  <ArrowIcon className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                {topCategories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => onNavigate(`/catalog?category=${cat.id}`)}
                    className="group text-start border border-stone-200 bg-[var(--bg-surface)] overflow-hidden transition-transform duration-200 hover:-translate-y-0.5 cursor-pointer"
                  >
                    <div className="aspect-[4/3] w-full overflow-hidden bg-stone-100">
                      <ResilientImage
                        src={cat.image_url}
                        alt={lang === 'ar' ? cat.name_ar : cat.name_en}
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    </div>
                    <div className="p-4">
                      <h3 className="text-base font-semibold text-[var(--text-primary)]">
                        {lang === 'ar' ? cat.name_ar : cat.name_en}
                      </h3>
                      <p className="mt-1 text-xs text-stone-500 line-clamp-2">
                        {lang === 'ar' ? cat.desc_ar : cat.desc_en}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          );
        }

        if (sec.section_key === 'newest') {
          return (
            <section key={sec.id} className="py-12 border-t border-stone-200/80">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
                <div>
                  <h2
                    className="text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    {title}
                  </h2>
                  {subtitle && <p className="mt-2 text-sm text-stone-500">{subtitle}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('/catalog?sort=newest')}
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--accent-color)] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>{cta || t.home.viewAll}</span>
                  <ArrowIcon className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
                {newestProducts.map((p) => (
                  <ProductCard key={p.id} product={p} onSelect={(slug) => onNavigate(`/product/${slug}`)} />
                ))}
              </div>
            </section>
          );
        }

        if (sec.section_key === 'bestsellers') {
          return (
            <section key={sec.id} className="py-12 border-t border-stone-200/80">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
                <div>
                  <h2
                    className="text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    {title}
                  </h2>
                  {subtitle && <p className="mt-2 text-sm text-stone-500">{subtitle}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('/catalog?sort=bestselling')}
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--accent-color)] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>{cta || t.home.viewAll}</span>
                  <ArrowIcon className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
                {bestSellers.map((p) => (
                  <ProductCard key={p.id} product={p} onSelect={(slug) => onNavigate(`/product/${slug}`)} />
                ))}
              </div>
            </section>
          );
        }

        if (sec.section_key === 'craftsmanship') {
          return (
            <section key={sec.id} className="py-14 border-t border-stone-200/80">
              <div className="bg-[var(--bg-surface)] border border-stone-200 p-8 sm:p-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                <div className="lg:col-span-7">
                  <div className="inline-flex items-center gap-2 text-xs font-medium text-[var(--accent-color)] mb-3">
                    <Sparkles className="w-4 h-4" />
                    <span>{lang === 'ar' ? 'تجربة اقتناء موثوقة' : 'Concierge Provenance'}</span>
                  </div>
                  <h2
                    className="text-2xl sm:text-3xl font-semibold text-[var(--text-primary)] text-balance"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    {title}
                  </h2>
                  <p className="mt-3 text-sm sm:text-base text-stone-600 leading-relaxed max-w-2xl">
                    {subtitle}
                  </p>
                </div>
                <div className="lg:col-span-5 flex flex-col sm:flex-row lg:flex-col items-start lg:items-end justify-center gap-4">
                  <div className="flex items-center gap-3 text-xs text-stone-600">
                    <ShieldCheck className="w-5 h-5 text-[var(--accent-color)] shrink-0" />
                    <span>
                      {lang === 'ar'
                        ? `الدفع المؤمن بالدولار عبر Whish Money (${bootstrap.settings.whish_money.account_id})`
                        : `Verified USD settlement via Whish Money (${bootstrap.settings.whish_money.account_id})`}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('/contact')}
                    className="inline-flex items-center gap-2 bg-[var(--text-primary)] px-6 py-3 text-xs font-medium text-white hover:bg-[var(--accent-color)] transition-colors cursor-pointer"
                  >
                    <span>{cta || t.nav.contact}</span>
                    <ArrowIcon className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </section>
          );
        }

        return null;
      })}
    </main>
  );
};
