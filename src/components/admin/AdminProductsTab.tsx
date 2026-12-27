import React, { useCallback, useEffect, useState } from 'react';
import { Archive, Copy, Download, History, Percent, Plus, Upload } from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { useT } from '../../i18n/translations';
import { formatUSD } from '../../shared/pricing';
import type { Category, Collection, Product } from '../../shared/types';
import { ReauthModal } from './ReauthModal';

interface AdminProductsTabProps {
  apiFetch: (url: string, init?: RequestInit) => Promise<Response>;
  categories: Category[];
  collections: Collection[];
  canEdit: boolean;
  canDelete: boolean;
  onCatalogMutated: () => Promise<void>;
}

export const AdminProductsTab: React.FC<AdminProductsTabProps> = ({
  apiFetch,
  categories,
  collections,
  canEdit,
  canDelete,
  onCatalogMutated,
}) => {
  const { lang } = useStore();
  const t = useT(lang);

  const [products, setProducts] = useState<Product[]>([]);
  const [editing, setEditing] = useState<Product | null>(null);
  const [isNew, setIsNew] = useState(false);

  // Form states
  const [sku, setSku] = useState('');
  const [nameAr, setNameAr] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [descAr, setDescAr] = useState('');
  const [descEn, setDescEn] = useState('');
  const [priceUsd, setPriceUsd] = useState('100');
  const [discountUsd, setDiscountUsd] = useState('');
  const [discountStart, setDiscountStart] = useState('');
  const [discountEnd, setDiscountEnd] = useState('');
  const [stock, setStock] = useState('5');
  const [lowThreshold, setLowThreshold] = useState('3');
  const [dimensions, setDimensions] = useState('');
  const [weight, setWeight] = useState('');
  const [tags, setTags] = useState('');
  const [isVisible, setIsVisible] = useState(true);
  const [isFeatured, setIsFeatured] = useState(false);
  const [instantApply, setInstantApply] = useState(true);
  const [imageUrls, setImageUrls] = useState<string[]>([]);
  const [selectedCats, setSelectedCats] = useState<number[]>([]);
  const [selectedCols, setSelectedCols] = useState<number[]>([]);

  // Price history & bulk discount & CSV
  const [priceHistory, setPriceHistory] = useState<Array<Record<string, unknown>> | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkTargetType, setBulkTargetType] = useState<'category' | 'collection'>('category');
  const [bulkTargetId, setBulkTargetId] = useState<number>(categories[0]?.id ?? 1);
  const [bulkDiscType, setBulkDiscType] = useState<'percentage' | 'fixed' | 'clear'>('percentage');
  const [bulkValue, setBulkValue] = useState('15');
  const [csvImportText, setCsvImportText] = useState('');
  const [csvOpen, setCsvOpen] = useState(false);

  const [pendingSensitiveAction, setPendingSensitiveAction] = useState<
    ((cred: { reauthCode?: string; reauthPassword?: string }) => Promise<void>) | null
  >(null);

  const loadProducts = useCallback(async () => {
    const res = await apiFetch('/api/admin/products');
    if (res.ok) {
      const data = await res.json();
      setProducts(data.products);
    }
  }, [apiFetch]);

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  const openNew = () => {
    setIsNew(true);
    setEditing({} as Product);
    setSku(`CH-${Math.floor(1000 + Math.random() * 9000)}`);
    setNameAr('');
    setNameEn('');
    setDescAr('');
    setDescEn('');
    setPriceUsd('120');
    setDiscountUsd('');
    setDiscountStart('');
    setDiscountEnd('');
    setStock('5');
    setLowThreshold('3');
    setDimensions('');
    setWeight('');
    setTags('');
    setIsVisible(true);
    setIsFeatured(false);
    setInstantApply(true);
    setImageUrls([]);
    setSelectedCats(categories[0] ? [categories[0].id] : []);
    setSelectedCols([]);
  };

  const openEdit = (p: Product) => {
    setIsNew(false);
    setEditing(p);
    setSku(p.sku);
    setNameAr(p.name_ar);
    setNameEn(p.name_en);
    setDescAr(p.desc_ar);
    setDescEn(p.desc_en);
    setPriceUsd(String(p.price_usd));
    setDiscountUsd(p.discount_price_usd ? String(p.discount_price_usd) : '');
    setDiscountStart(p.discount_start_at || '');
    setDiscountEnd(p.discount_end_at || '');
    setStock(String(p.stock));
    setLowThreshold(String(p.low_stock_threshold));
    setDimensions(p.dimensions);
    setWeight(p.weight);
    setTags(p.tags);
    setIsVisible(p.is_visible === 1);
    setIsFeatured(p.is_featured === 1);
    setInstantApply(true);
    setImageUrls((p.images ?? []).map((i) => i.url));
    setSelectedCats(p.category_ids ?? []);
    setSelectedCols(p.collection_ids ?? []);
  };

  const handleImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const res = await apiFetch('/api/admin/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dataBase64: reader.result, isPrivate: false }),
      });
      if (res.ok) {
        const d = await res.json();
        setImageUrls((prev) => [...prev, d.url]);
      }
    };
    reader.readAsDataURL(file);
  };

  const saveProduct = async (cred?: { reauthCode?: string; reauthPassword?: string }) => {
    const payload = {
      sku,
      name_ar: nameAr,
      name_en: nameEn,
      desc_ar: descAr,
      desc_en: descEn,
      price_usd: Number(priceUsd),
      discount_price_usd: discountUsd ? Number(discountUsd) : null,
      discount_start_at: discountStart || null,
      discount_end_at: discountEnd || null,
      stock: Number(stock),
      low_stock_threshold: Number(lowThreshold),
      dimensions,
      weight,
      tags,
      is_visible: isVisible ? 1 : 0,
      is_featured: isFeatured ? 1 : 0,
      instantApply,
      images: imageUrls.map((url) => ({ url, alt_ar: nameAr, alt_en: nameEn })),
      category_ids: selectedCats,
      collection_ids: selectedCols,
      ...cred,
    };

    const url = isNew ? '/api/admin/products' : `/api/admin/products/${editing?.id}`;
    const method = isNew ? 'POST' : 'PATCH';
    const res = await apiFetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (res.status === 428) {
      setPendingSensitiveAction(() => async (c: { reauthCode?: string; reauthPassword?: string }) =>
        saveProduct(c)
      );
      return;
    }

    if (res.ok) {
      setEditing(null);
      await loadProducts();
      await onCatalogMutated();
    }
  };

  const duplicateProduct = async (id: number) => {
    const res = await apiFetch(`/api/admin/products/${id}/duplicate`, { method: 'POST' });
    if (res.ok) await loadProducts();
  };

  const archiveProduct = (p: Product) => {
    const archived = p.is_archived === 0;
    setPendingSensitiveAction(() => async (cred: { reauthCode?: string; reauthPassword?: string }) => {
      const res = await apiFetch(`/api/admin/products/${p.id}/archive`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ archived, ...cred }),
      });
      if (res.ok) {
        await loadProducts();
        await onCatalogMutated();
      }
    });
  };

  const viewPriceHistory = async (id: number) => {
    const res = await apiFetch(`/api/admin/products/${id}/price-history`);
    if (res.ok) {
      const data = await res.json();
      setPriceHistory(data.history);
    }
  };

  const applyBulkDiscount = async (cred: { reauthCode?: string; reauthPassword?: string }) => {
    const res = await apiFetch('/api/admin/products/bulk-discount', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        targetType: bulkTargetType,
        targetId: bulkTargetId,
        discountType: bulkDiscType,
        value: Number(bulkValue),
        ...cred,
      }),
    });
    if (res.ok) {
      setBulkOpen(false);
      await loadProducts();
      await onCatalogMutated();
    }
  };

  const exportCsv = async () => {
    const res = await apiFetch('/api/admin/products/export-csv');
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ch-unique-products.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const importCsv = async () => {
    const res = await apiFetch('/api/admin/products/import-csv', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ csvText: csvImportText }),
    });
    if (res.ok) {
      setCsvOpen(false);
      setCsvImportText('');
      await loadProducts();
      await onCatalogMutated();
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-stone-200 p-4">
        <p className="text-xs text-stone-600">
          {lang === 'ar'
            ? `إجمالي المنتجات: ${products.length} · تسعير مباشر بالدولار الأمريكي ($)`
            : `Total Catalog: ${products.length} items · Live USD ($) pricing`}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 border border-stone-300 px-3 py-1.5 text-xs hover:border-stone-900 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{lang === 'ar' ? 'تصدير CSV' : 'Export CSV'}</span>
          </button>
          {canEdit && (
            <>
              <button
                type="button"
                onClick={() => setCsvOpen(true)}
                className="inline-flex items-center gap-1.5 border border-stone-300 px-3 py-1.5 text-xs hover:border-stone-900 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{lang === 'ar' ? 'استيراد CSV' : 'Import CSV'}</span>
              </button>
              <button
                type="button"
                onClick={() => setBulkOpen(true)}
                className="inline-flex items-center gap-1.5 border border-stone-300 px-3 py-1.5 text-xs hover:border-stone-900 cursor-pointer"
              >
                <Percent className="w-3.5 h-3.5" />
                <span>{lang === 'ar' ? 'خصم جماعي' : 'Bulk Discount'}</span>
              </button>
              <button
                type="button"
                onClick={openNew}
                className="inline-flex items-center gap-1.5 bg-stone-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-stone-800 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{lang === 'ar' ? 'إضافة منتج' : 'New Product'}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Products Table */}
      <div className="bg-white border border-stone-200 overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-stone-50 border-b border-stone-200 text-stone-500">
            <tr>
              <th className="py-2.5 px-3 text-start">SKU</th>
              <th className="py-2.5 px-3 text-start">{lang === 'ar' ? 'المنتج' : 'Product'}</th>
              <th className="py-2.5 px-3 text-end">{lang === 'ar' ? 'السعر ($)' : 'Price ($)'}</th>
              <th className="py-2.5 px-3 text-end">{lang === 'ar' ? 'المخزون' : 'Stock'}</th>
              <th className="py-2.5 px-3 text-start">{lang === 'ar' ? 'الحالة' : 'Visibility'}</th>
              <th className="py-2.5 px-3 text-end">{lang === 'ar' ? 'إجراءات' : 'Actions'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {products.map((p) => (
              <tr key={p.id} className={p.is_archived ? 'opacity-50 bg-stone-50' : ''}>
                <td className="py-2.5 px-3 font-mono">{p.sku}</td>
                <td className="py-2.5 px-3 font-medium text-stone-900">
                  {lang === 'ar' ? p.name_ar : p.name_en}
                </td>
                <td className="py-2.5 px-3 text-end font-mono tabular-nums">
                  {formatUSD(p.price_usd, lang)}
                  {p.discount_price_usd ? (
                    <span className="block text-[11px] text-amber-700">
                      → {formatUSD(p.discount_price_usd, lang)}
                    </span>
                  ) : null}
                </td>
                <td className="py-2.5 px-3 text-end font-mono tabular-nums">
                  <span className={p.stock <= p.low_stock_threshold ? 'text-red-700 font-semibold' : ''}>
                    {p.stock}
                  </span>
                </td>
                <td className="py-2.5 px-3">
                  {p.is_archived
                    ? lang === 'ar'
                      ? 'مؤرشف'
                      : 'Archived'
                    : p.is_visible
                    ? lang === 'ar'
                      ? 'ظاهر'
                      : 'Visible'
                    : lang === 'ar'
                    ? 'مخفي'
                    : 'Hidden'}
                </td>
                <td className="py-2.5 px-3 text-end space-x-2 rtl:space-x-reverse whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => void viewPriceHistory(p.id)}
                    className="text-stone-500 hover:text-stone-900"
                    title="Price History"
                  >
                    <History className="w-3.5 h-3.5 inline" />
                  </button>
                  {canEdit && (
                    <>
                      <button
                        type="button"
                        onClick={() => openEdit(p)}
                        className="text-stone-700 hover:underline font-medium cursor-pointer"
                      >
                        {t.common.edit}
                      </button>
                      <button
                        type="button"
                        onClick={() => void duplicateProduct(p.id)}
                        className="text-stone-500 hover:text-stone-900"
                        title="Duplicate"
                      >
                        <Copy className="w-3.5 h-3.5 inline" />
                      </button>
                    </>
                  )}
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => archiveProduct(p)}
                      className="text-amber-700 hover:text-amber-900"
                      title="Archive / Restore"
                    >
                      <Archive className="w-3.5 h-3.5 inline" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Product Editor Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto bg-white border border-stone-200 p-6 space-y-4">
            <h3 className="text-base font-semibold">
              {isNew ? (lang === 'ar' ? 'منتج جديد' : 'New Product') : `${t.common.edit}: ${sku}`}
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block mb-1 font-medium">SKU</label>
                <input
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                  className="w-full border border-stone-300 px-3 py-2 font-mono"
                />
              </div>
              <div className="flex items-end gap-4 pb-2">
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={isVisible}
                    onChange={(e) => setIsVisible(e.target.checked)}
                  />
                  <span>{lang === 'ar' ? 'إظهار في المتجر' : 'Visible'}</span>
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={isFeatured}
                    onChange={(e) => setIsFeatured(e.target.checked)}
                  />
                  <span>{lang === 'ar' ? 'مميز' : 'Featured'}</span>
                </label>
              </div>
              <div>
                <label className="block mb-1 font-medium">{lang === 'ar' ? 'الاسم بالعربية' : 'Arabic Name'}</label>
                <input
                  value={nameAr}
                  onChange={(e) => setNameAr(e.target.value)}
                  className="w-full border border-stone-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block mb-1 font-medium">{lang === 'ar' ? 'الاسم بالإنجليزية' : 'English Name'}</label>
                <input
                  value={nameEn}
                  onChange={(e) => setNameEn(e.target.value)}
                  className="w-full border border-stone-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block mb-1 font-medium">{lang === 'ar' ? 'الوصف بالعربية' : 'Arabic Description'}</label>
                <textarea
                  rows={3}
                  value={descAr}
                  onChange={(e) => setDescAr(e.target.value)}
                  className="w-full border border-stone-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block mb-1 font-medium">{lang === 'ar' ? 'الوصف بالإنجليزية' : 'English Description'}</label>
                <textarea
                  rows={3}
                  value={descEn}
                  onChange={(e) => setDescEn(e.target.value)}
                  className="w-full border border-stone-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block mb-1 font-medium">{lang === 'ar' ? 'السعر (USD $)' : 'Price (USD $)'}</label>
                <input
                  type="number"
                  step="0.01"
                  value={priceUsd}
                  onChange={(e) => setPriceUsd(e.target.value)}
                  className="w-full border border-stone-300 px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="block mb-1 font-medium">{lang === 'ar' ? 'سعر الخصم (اختياري $)' : 'Discount Price ($)'}</label>
                <input
                  type="number"
                  step="0.01"
                  value={discountUsd}
                  onChange={(e) => setDiscountUsd(e.target.value)}
                  className="w-full border border-stone-300 px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="block mb-1 font-medium">{lang === 'ar' ? 'بداية الخصم المجدول' : 'Discount Starts'}</label>
                <input
                  type="datetime-local"
                  value={discountStart}
                  onChange={(e) => setDiscountStart(e.target.value)}
                  className="w-full border border-stone-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block mb-1 font-medium">{lang === 'ar' ? 'نهاية الخصم المجدول' : 'Discount Ends'}</label>
                <input
                  type="datetime-local"
                  value={discountEnd}
                  onChange={(e) => setDiscountEnd(e.target.value)}
                  className="w-full border border-stone-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block mb-1 font-medium">{lang === 'ar' ? 'الكمية بالمخزون' : 'Stock'}</label>
                <input
                  type="number"
                  value={stock}
                  onChange={(e) => setStock(e.target.value)}
                  className="w-full border border-stone-300 px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="block mb-1 font-medium">{lang === 'ar' ? 'حد تنبيه انخفاض المخزون' : 'Low Stock Threshold'}</label>
                <input
                  type="number"
                  value={lowThreshold}
                  onChange={(e) => setLowThreshold(e.target.value)}
                  className="w-full border border-stone-300 px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="block mb-1 font-medium">{t.common.dimensions}</label>
                <input
                  value={dimensions}
                  onChange={(e) => setDimensions(e.target.value)}
                  className="w-full border border-stone-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block mb-1 font-medium">{t.common.weight}</label>
                <input
                  value={weight}
                  onChange={(e) => setWeight(e.target.value)}
                  className="w-full border border-stone-300 px-3 py-2"
                />
              </div>
            </div>

            <div className="text-xs space-y-2">
              <label className="block font-medium">{lang === 'ar' ? 'الأقسام المرتبطة:' : 'Categories:'}</label>
              <div className="flex flex-wrap gap-2">
                {categories.map((c) => (
                  <label key={c.id} className="inline-flex items-center gap-1 border px-2 py-1">
                    <input
                      type="checkbox"
                      checked={selectedCats.includes(c.id)}
                      onChange={(e) =>
                        setSelectedCats((prev) =>
                          e.target.checked ? [...prev, c.id] : prev.filter((x) => x !== c.id)
                        )
                      }
                    />
                    <span>{lang === 'ar' ? c.name_ar : c.name_en}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="text-xs space-y-2">
              <label className="block font-medium">{lang === 'ar' ? 'المجموعات:' : 'Collections:'}</label>
              <div className="flex flex-wrap gap-2">
                {collections.map((col) => (
                  <label key={col.id} className="inline-flex items-center gap-1 border px-2 py-1">
                    <input
                      type="checkbox"
                      checked={selectedCols.includes(col.id)}
                      onChange={(e) =>
                        setSelectedCols((prev) =>
                          e.target.checked ? [...prev, col.id] : prev.filter((x) => x !== col.id)
                        )
                      }
                    />
                    <span>{lang === 'ar' ? col.name_ar : col.name_en}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="text-xs space-y-2">
              <label className="block font-medium">{lang === 'ar' ? 'صور المنتج (رفع آمن مع فحص Magic Bytes):' : 'Product Images:'}</label>
              <input type="file" accept="image/*" onChange={handleImageFile} />
              <div className="flex flex-wrap gap-2 mt-2">
                {imageUrls.map((u, idx) => (
                  <div key={u + idx} className="border p-1 flex items-center gap-2">
                    <img src={u} alt="" className="w-12 h-10 object-cover" />
                    <button
                      type="button"
                      onClick={() => setImageUrls((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-red-700 text-[11px]"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs font-medium text-amber-900 bg-amber-50 border border-amber-200 p-2.5">
              <input
                type="checkbox"
                checked={instantApply}
                onChange={(e) => setInstantApply(e.target.checked)}
              />
              <span>
                {lang === 'ar'
                  ? 'تطبيق فوري للسعر (مسح كاش Redis ورفع prices_version فوراً)'
                  : 'Instant Apply Price (invalidate Redis cache & bump prices_version immediately)'}
              </span>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="border border-stone-300 px-4 py-2 text-xs"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                onClick={() => void saveProduct()}
                className="bg-stone-900 text-white px-5 py-2 text-xs font-medium cursor-pointer"
              >
                {t.common.save}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Discount Modal */}
      {bulkOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md bg-white border border-stone-200 p-6 space-y-4 text-xs">
            <h3 className="text-base font-semibold">
              {lang === 'ar' ? 'خصم جماعي على قسم أو مجموعة' : 'Bulk Category / Collection Discount'}
            </h3>
            <select
              value={bulkTargetType}
              onChange={(e) => setBulkTargetType(e.target.value as 'category' | 'collection')}
              className="w-full border border-stone-300 px-3 py-2"
            >
              <option value="category">{lang === 'ar' ? 'قسم' : 'Category'}</option>
              <option value="collection">{lang === 'ar' ? 'مجموعة' : 'Collection'}</option>
            </select>
            <select
              value={bulkTargetId}
              onChange={(e) => setBulkTargetId(Number(e.target.value))}
              className="w-full border border-stone-300 px-3 py-2"
            >
              {(bulkTargetType === 'category' ? categories : collections).map((item) => (
                <option key={item.id} value={item.id}>
                  {lang === 'ar' ? item.name_ar : item.name_en}
                </option>
              ))}
            </select>
            <div className="flex gap-2">
              <select
                value={bulkDiscType}
                onChange={(e) => setBulkDiscType(e.target.value as 'percentage' | 'fixed' | 'clear')}
                className="flex-1 border border-stone-300 px-3 py-2"
              >
                <option value="percentage">{lang === 'ar' ? 'نسبة مئوية %' : 'Percentage %'}</option>
                <option value="fixed">{lang === 'ar' ? 'مبلغ ثابت $' : 'Fixed Amount $'}</option>
                <option value="clear">{lang === 'ar' ? 'إلغاء الخصومات' : 'Clear Discounts'}</option>
              </select>
              {bulkDiscType !== 'clear' && (
                <input
                  type="number"
                  value={bulkValue}
                  onChange={(e) => setBulkValue(e.target.value)}
                  className="w-24 border border-stone-300 px-3 py-2 font-mono"
                />
              )}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setBulkOpen(false)}
                className="border border-stone-300 px-4 py-2"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                onClick={() => setPendingSensitiveAction(() => applyBulkDiscount)}
                className="bg-stone-900 text-white px-4 py-2"
              >
                {lang === 'ar' ? 'تطبيق' : 'Apply'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CSV Import Modal */}
      {csvOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg bg-white border border-stone-200 p-6 space-y-3 text-xs">
            <h3 className="text-base font-semibold">
              {lang === 'ar' ? 'استيراد وتحديث المنتجات والأسعار (CSV)' : 'Batch CSV Import'}
            </h3>
            <p className="text-stone-500 font-mono">
              sku,name_en,name_ar,price_usd,discount_price_usd,stock
            </p>
            <textarea
              rows={6}
              value={csvImportText}
              onChange={(e) => setCsvImportText(e.target.value)}
              placeholder={'sku,name_en,name_ar,price_usd,discount_price_usd,stock\nCH-BR-101,Armillary Sphere,كرة فلكية,285,245,6'}
              className="w-full border border-stone-300 p-2 font-mono"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCsvOpen(false)} className="border px-4 py-2">
                {t.common.cancel}
              </button>
              <button type="button" onClick={importCsv} className="bg-stone-900 text-white px-4 py-2">
                {lang === 'ar' ? 'تنفيذ الاستيراد' : 'Import'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Price History Modal */}
      {priceHistory && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg bg-white border border-stone-200 p-6 space-y-3 text-xs">
            <h3 className="text-base font-semibold">
              {lang === 'ar' ? 'سجل تغييرات السعر' : 'Price Change History'}
            </h3>
            <div className="max-h-64 overflow-y-auto divide-y">
              {priceHistory.map((h) => (
                <div key={String(h.id)} className="py-2 flex justify-between font-mono">
                  <span>
                    ${String(h.old_price_usd)} → ${String(h.new_price_usd)} ({String(h.reason)})
                  </span>
                  <span className="text-stone-500">
                    {String(h.changed_by)} · {String(h.created_at)}
                  </span>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setPriceHistory(null)}
              className="w-full border border-stone-300 py-2"
            >
              {t.common.close}
            </button>
          </div>
        </div>
      )}

      <ReauthModal
        open={Boolean(pendingSensitiveAction)}
        onClose={() => setPendingSensitiveAction(null)}
        onConfirm={async (cred) => {
          if (pendingSensitiveAction) await pendingSensitiveAction(cred);
        }}
      />
    </div>
  );
};
