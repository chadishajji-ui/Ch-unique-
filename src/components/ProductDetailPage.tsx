import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Minus, Plus, ShoppingBag } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { useT } from '../i18n/translations';
import { formatUSD, getEffectiveUnitPrice } from '../shared/pricing';
import type { Product } from '../shared/types';
import { ResilientImage } from './ResilientImage';
import { SEOHead } from './SEOHead';

interface ProductDetailPageProps {
  slugOrId: string;
  onNavigate: (path: string) => void;
}

export const ProductDetailPage: React.FC<ProductDetailPageProps> = ({ slugOrId, onNavigate }) => {
  const { lang, products, bootstrap, addToCart } = useStore();
  const t = useT(lang);
  const [product, setProduct] = useState<Product | null>(
    () => products.find((p) => p.slug === slugOrId || String(p.id) === slugOrId) ?? null
  );
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [qty, setQty] = useState(1);

  useEffect(() => {
    setActiveImageIdx(0);
    setQty(1);
    const local = products.find((p) => p.slug === slugOrId || String(p.id) === slugOrId);
    if (local) setProduct(local);

    fetch(`/api/public/products/${encodeURIComponent(slugOrId)}?t=${Date.now()}`, {
      cache: 'no-store',
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { product?: Product } | null) => {
        if (data?.product) setProduct(data.product);
      })
      .catch(() => {});
  }, [slugOrId, products]);

  if (!product) {
    return (
      <main className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-20 text-center">
        <p className="text-stone-600">{t.common.loading}</p>
      </main>
    );
  }

  const title = lang === 'ar' ? product.name_ar : product.name_en;
  const desc = lang === 'ar' ? product.desc_ar : product.desc_en;
  const { unitPrice, originalPrice, onSale } = getEffectiveUnitPrice(product);
  const images = product.images && product.images.length > 0 ? product.images : [];
  const activeImage = images[activeImageIdx]?.url || '';
  const BackIcon = lang === 'ar' ? ArrowRight : ArrowLeft;

  const categoryNames = (product.category_ids ?? [])
    .map((cid) => bootstrap.categories.find((c) => c.id === cid))
    .filter(Boolean)
    .map((c) => (lang === 'ar' ? c!.name_ar : c!.name_en));

  const outOfStock = product.stock <= 0;

  return (
    <main className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-10">
      <SEOHead product={product} />

      <button
        type="button"
        onClick={() => onNavigate('/catalog')}
        className="inline-flex items-center gap-2 text-xs font-medium text-stone-600 hover:text-[var(--text-primary)] mb-8 cursor-pointer"
      >
        <BackIcon className="w-4 h-4" />
        <span>{t.nav.catalog}</span>
      </button>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
        {/* Gallery Left/Start */}
        <div className="lg:col-span-7 space-y-4 lg:sticky lg:top-24">
          <div className="aspect-[4/3] w-full overflow-hidden border border-stone-200 bg-stone-100">
            <ResilientImage
              src={activeImage}
              alt={title}
              className="h-full w-full object-cover"
            />
          </div>

          {images.length > 1 && (
            <div className="grid grid-cols-4 sm:grid-cols-5 gap-3">
              {images.map((img, idx) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => setActiveImageIdx(idx)}
                  className={`aspect-[4/3] overflow-hidden border transition-colors cursor-pointer ${
                    idx === activeImageIdx
                      ? 'border-[var(--accent-color)] ring-1 ring-[var(--accent-color)]'
                      : 'border-stone-200 opacity-75 hover:opacity-100'
                  }`}
                >
                  <ResilientImage
                    src={img.url}
                    alt={lang === 'ar' ? img.alt_ar || title : img.alt_en || title}
                    className="h-full w-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Contiguous Purchase Module Right/End */}
        <div className="lg:col-span-5 bg-[var(--bg-surface)] border border-stone-200 p-6 sm:p-8 lg:sticky lg:top-24">
          <div className="text-xs text-stone-500 flex flex-wrap items-center gap-2">
            {categoryNames.length > 0 && <span>{categoryNames.join(' / ')}</span>}
            {categoryNames.length > 0 && <span aria-hidden="true">·</span>}
            <span className="font-mono">{product.sku}</span>
          </div>

          <h1
            className="mt-3 text-2xl sm:text-3xl font-semibold text-[var(--text-primary)] leading-snug"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {title}
          </h1>

          <div className="mt-5 flex items-baseline gap-3 tabular-nums">
            <span className="text-2xl font-semibold text-[var(--text-primary)] font-mono">
              {formatUSD(unitPrice, lang)}
            </span>
            {onSale && (
              <span className="text-base text-stone-400 line-through font-mono">
                {formatUSD(originalPrice, lang)}
              </span>
            )}
            <span className="text-xs text-stone-500">({t.common.usd})</span>
          </div>

          <div className="mt-3 text-xs font-medium">
            {outOfStock ? (
              <span className="text-red-700">{t.common.outOfStock}</span>
            ) : product.stock <= product.low_stock_threshold ? (
              <span className="text-amber-700">
                {t.common.lowStock} · {product.stock} {t.common.remaining}
              </span>
            ) : (
              <span className="text-emerald-800">
                {t.common.inStock} · {product.stock} {t.common.remaining}
              </span>
            )}
          </div>

          <p className="mt-6 text-sm text-stone-600 leading-relaxed whitespace-pre-line">{desc}</p>

          {(product.dimensions || product.weight) && (
            <dl className="mt-6 pt-5 border-t border-stone-200 grid grid-cols-2 gap-4 text-xs">
              {product.dimensions && (
                <div>
                  <dt className="text-stone-500">{t.common.dimensions}</dt>
                  <dd className="mt-1 font-medium text-stone-900 tabular-nums">{product.dimensions}</dd>
                </div>
              )}
              {product.weight && (
                <div>
                  <dt className="text-stone-500">{t.common.weight}</dt>
                  <dd className="mt-1 font-medium text-stone-900 tabular-nums">{product.weight}</dd>
                </div>
              )}
            </dl>
          )}

          <div className="mt-8 pt-6 border-t border-stone-200 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-stone-700">{t.common.quantity}</span>
              <div className="inline-flex items-center border border-stone-300 bg-white">
                <button
                  type="button"
                  disabled={qty <= 1 || outOfStock}
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  className="p-2.5 text-stone-600 hover:text-stone-900 disabled:opacity-40 cursor-pointer"
                  aria-label="Decrease quantity"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="px-4 text-sm font-mono tabular-nums">{qty}</span>
                <button
                  type="button"
                  disabled={qty >= product.stock || outOfStock}
                  onClick={() => setQty((q) => Math.min(product.stock, q + 1))}
                  className="p-2.5 text-stone-600 hover:text-stone-900 disabled:opacity-40 cursor-pointer"
                  aria-label="Increase quantity"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <button
              type="button"
              disabled={outOfStock}
              onClick={() => addToCart(product, qty)}
              className="w-full flex items-center justify-center gap-2.5 bg-[var(--text-primary)] py-3.5 px-6 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-color)] disabled:bg-stone-300 disabled:cursor-not-allowed cursor-pointer"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>{outOfStock ? t.common.outOfStock : t.common.addToCart}</span>
            </button>
          </div>
        </div>
      </div>
    </main>
  );
};
