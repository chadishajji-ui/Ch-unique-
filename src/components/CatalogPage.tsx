import React, { useMemo, useState } from 'react';
import { Search, SlidersHorizontal } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { useT } from '../i18n/translations';
import { getEffectiveUnitPrice } from '../shared/pricing';
import { ProductCard } from './ProductCard';

interface CatalogPageProps {
  initialCategory?: number | null;
  initialCollection?: number | null;
  initialSort?: string;
  onNavigate: (path: string) => void;
}

export const CatalogPage: React.FC<CatalogPageProps> = ({
  initialCategory = null,
  initialCollection = null,
  initialSort = 'newest',
  onNavigate,
}) => {
  const { lang, bootstrap, products } = useStore();
  const t = useT(lang);

  const [categoryId, setCategoryId] = useState<number | null>(initialCategory);
  const [collectionId, setCollectionId] = useState<number | null>(initialCollection);
  const [search, setSearch] = useState('');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [sort, setSort] = useState(initialSort);

  const filteredProducts = useMemo(() => {
    let list = [...products];

    if (categoryId) {
      // Include subcategories recursively
      const targetIds = new Set<number>([categoryId]);
      let added = true;
      while (added) {
        added = false;
        for (const c of bootstrap.categories) {
          if (c.parent_id && targetIds.has(c.parent_id) && !targetIds.has(c.id)) {
            targetIds.add(c.id);
            added = true;
          }
        }
      }
      list = list.filter((p) => (p.category_ids ?? []).some((cid) => targetIds.has(cid)));
    }

    if (collectionId) {
      list = list.filter((p) => (p.collection_ids ?? []).includes(collectionId));
    }

    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (p) =>
          p.name_ar.toLowerCase().includes(q) ||
          p.name_en.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.tags.toLowerCase().includes(q)
      );
    }

    const minP = Number(minPrice);
    if (minPrice !== '' && Number.isFinite(minP)) {
      list = list.filter((p) => getEffectiveUnitPrice(p).unitPrice >= minP);
    }

    const maxP = Number(maxPrice);
    if (maxPrice !== '' && Number.isFinite(maxP)) {
      list = list.filter((p) => getEffectiveUnitPrice(p).unitPrice <= maxP);
    }

    if (sort === 'bestselling') {
      list.sort((a, b) => b.sales_count - a.sales_count);
    } else if (sort === 'price_asc') {
      list.sort((a, b) => getEffectiveUnitPrice(a).unitPrice - getEffectiveUnitPrice(b).unitPrice);
    } else if (sort === 'price_desc') {
      list.sort((a, b) => getEffectiveUnitPrice(b).unitPrice - getEffectiveUnitPrice(a).unitPrice);
    }

    return list;
  }, [products, categoryId, collectionId, search, minPrice, maxPrice, sort, bootstrap.categories]);

  const resetAll = () => {
    setCategoryId(null);
    setCollectionId(null);
    setSearch('');
    setMinPrice('');
    setMaxPrice('');
    setSort('newest');
  };

  return (
    <main className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-10">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-8 border-b border-stone-200">
        <div>
          <h1
            className="text-3xl sm:text-4xl font-semibold text-[var(--text-primary)]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {t.nav.catalog}
          </h1>
          <p className="mt-2 text-sm text-stone-500">
            {lang === 'ar'
              ? `${filteredProducts.length} قطعة معروضة بالدولار الأمريكي ($ USD)`
              : `${filteredProducts.length} curated objects priced in USD ($)`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-stone-400 absolute top-1/2 -translate-y-1/2 start-3" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.common.searchPlaceholder}
              className="ps-9 pe-3 py-2 text-sm border border-stone-300 bg-white focus:outline-none focus:border-stone-900 w-64"
            />
          </div>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            aria-label={t.common.sortBy}
            className="px-3 py-2 text-sm border border-stone-300 bg-white focus:outline-none focus:border-stone-900"
          >
            <option value="newest">{t.common.sortNewest}</option>
            <option value="bestselling">{t.common.sortBestselling}</option>
            <option value="price_asc">{t.common.sortPriceAsc}</option>
            <option value="price_desc">{t.common.sortPriceDesc}</option>
          </select>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="py-6 flex flex-wrap items-center gap-3 border-b border-stone-200/70 mb-8">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-500 me-2">
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>{lang === 'ar' ? 'تصفية:' : 'Filter:'}</span>
        </span>

        <select
          value={categoryId ?? ''}
          onChange={(e) => setCategoryId(e.target.value ? Number(e.target.value) : null)}
          className="px-3 py-1.5 text-xs font-medium border border-stone-300 bg-white"
        >
          <option value="">{t.common.allCategories}</option>
          {bootstrap.categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.parent_id ? '— ' : ''}
              {lang === 'ar' ? c.name_ar : c.name_en}
            </option>
          ))}
        </select>

        {bootstrap.collections.length > 0 && (
          <select
            value={collectionId ?? ''}
            onChange={(e) => setCollectionId(e.target.value ? Number(e.target.value) : null)}
            className="px-3 py-1.5 text-xs font-medium border border-stone-300 bg-white"
          >
            <option value="">{t.common.allCollections}</option>
            {bootstrap.collections.map((col) => (
              <option key={col.id} value={col.id}>
                {lang === 'ar' ? col.name_ar : col.name_en}
              </option>
            ))}
          </select>
        )}

        <input
          type="number"
          min="0"
          value={minPrice}
          onChange={(e) => setMinPrice(e.target.value)}
          placeholder={t.common.minPrice}
          className="w-28 px-2.5 py-1.5 text-xs border border-stone-300 bg-white tabular-nums"
        />
        <input
          type="number"
          min="0"
          value={maxPrice}
          onChange={(e) => setMaxPrice(e.target.value)}
          placeholder={t.common.maxPrice}
          className="w-28 px-2.5 py-1.5 text-xs border border-stone-300 bg-white tabular-nums"
        />

        {(categoryId || collectionId || search || minPrice || maxPrice) && (
          <button
            type="button"
            onClick={resetAll}
            className="text-xs font-medium text-[var(--accent-color)] hover:underline px-2 cursor-pointer"
          >
            {t.common.resetFilters}
          </button>
        )}
      </div>

      {/* Product Grid */}
      {filteredProducts.length === 0 ? (
        <div className="py-20 text-center border border-stone-200 bg-[var(--bg-surface)]">
          <p className="text-stone-600 text-sm">{t.common.noProducts}</p>
          <button
            type="button"
            onClick={resetAll}
            className="mt-4 bg-[var(--text-primary)] px-5 py-2 text-xs font-medium text-white cursor-pointer"
          >
            {t.common.resetFilters}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
          {filteredProducts.map((p) => (
            <ProductCard
              key={p.id}
              product={p}
              onSelect={(slug) => onNavigate(`/product/${slug}`)}
            />
          ))}
        </div>
      )}
    </main>
  );
};
