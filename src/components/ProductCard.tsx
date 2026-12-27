import React from 'react';
import { ShoppingBag } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { useT } from '../i18n/translations';
import { formatUSD, getEffectiveUnitPrice } from '../shared/pricing';
import type { Product } from '../shared/types';
import { ResilientImage } from './ResilientImage';

interface ProductCardProps {
  product: Product;
  onSelect: (slug: string) => void;
}

export const ProductCard: React.FC<ProductCardProps> = ({ product, onSelect }) => {
  const { lang, bootstrap, addToCart } = useStore();
  const t = useT(lang);
  const { unitPrice, originalPrice, onSale } = getEffectiveUnitPrice(product);
  const title = lang === 'ar' ? product.name_ar : product.name_en;
  const primaryImg = product.images?.[0]?.url;

  const firstCatId = product.category_ids?.[0];
  const category = bootstrap.categories.find((c) => c.id === firstCatId);
  const catName = category ? (lang === 'ar' ? category.name_ar : category.name_en) : '';

  const outOfStock = product.stock <= 0;
  const isLow = product.stock > 0 && product.stock <= product.low_stock_threshold;

  return (
    <article className="group flex flex-col bg-[var(--bg-surface)] border border-stone-200/90 transition-transform duration-200 hover:-translate-y-0.5">
      <button
        type="button"
        onClick={() => onSelect(product.slug)}
        className="relative aspect-[4/3] w-full overflow-hidden bg-stone-100 cursor-pointer block"
      >
        <ResilientImage
          src={primaryImg}
          alt={title}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
      </button>

      <div className="flex flex-1 flex-col justify-between p-5">
        <div>
          {/* Unboxed clean metadata separated by typographic dot */}
          <div className="flex items-center justify-between gap-2 text-xs text-stone-500">
            <span className="truncate">
              {catName ? `${catName} · ` : ''}
              {product.sku}
            </span>
            {onSale ? (
              <span className="text-[var(--accent-color)] font-medium whitespace-nowrap">
                {t.home.saleLabel}
              </span>
            ) : isLow ? (
              <span className="text-amber-700 font-medium whitespace-nowrap">
                {product.stock} {t.common.remaining}
              </span>
            ) : null}
          </div>

          <button
            type="button"
            onClick={() => onSelect(product.slug)}
            className="mt-2 block text-start cursor-pointer"
          >
            <h3 className="text-base font-semibold text-[var(--text-primary)] leading-snug line-clamp-2 group-hover:text-[var(--accent-color)] transition-colors">
              {title}
            </h3>
          </button>
        </div>

        <div className="mt-5 pt-3 border-t border-stone-100 flex items-center justify-between gap-3">
          <div className="flex items-baseline gap-2 tabular-nums">
            <span className="text-base font-semibold text-[var(--text-primary)] font-mono">
              {formatUSD(unitPrice, lang)}
            </span>
            {onSale && (
              <span className="text-xs text-stone-400 line-through font-mono">
                {formatUSD(originalPrice, lang)}
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={outOfStock}
            onClick={() => addToCart(product, 1)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              outOfStock
                ? 'bg-stone-100 text-stone-400 cursor-not-allowed'
                : 'bg-[var(--text-primary)] text-white hover:bg-[var(--accent-color)]'
            }`}
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>{outOfStock ? t.common.outOfStock : t.home.quickAdd}</span>
          </button>
        </div>
      </div>
    </article>
  );
};
