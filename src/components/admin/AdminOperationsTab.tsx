import React, { useCallback, useEffect, useState } from 'react';
import { Download, Plus, Trash2 } from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { useT } from '../../i18n/translations';
import { formatUSD } from '../../shared/pricing';
import type { Category, Collection, Coupon, Promotion, ShippingZone } from '../../shared/types';
import { ReauthModal } from './ReauthModal';

interface AdminOperationsTabProps {
  section: 'categories' | 'coupons' | 'shipping' | 'customers';
  apiFetch: (url: string, init?: RequestInit) => Promise<Response>;
  canEdit: boolean;
  canDelete: boolean;
  onMutated: () => Promise<void>;
}

export const AdminOperationsTab: React.FC<AdminOperationsTabProps> = ({
  section,
  apiFetch,
  canEdit,
  canDelete,
  onMutated,
}) => {
  const { lang } = useStore();
  const t = useT(lang);

  // Categories & Collections
  const [categories, setCategories] = useState<Category[]>([]);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [catNameAr, setCatNameAr] = useState('');
  const [catNameEn, setCatNameEn] = useState('');
  const [catParentId, setCatParentId] = useState<string>('');
  const [colNameAr, setColNameAr] = useState('');
  const [colNameEn, setColNameEn] = useState('');

  // Coupons & Promos
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [code, setCode] = useState('');
  const [cType, setCType] = useState<'percentage' | 'fixed' | 'free_shipping'>('percentage');
  const [cVal, setCVal] = useState('10');
  const [cMin, setCMin] = useState('50');
  const [promoNameAr, setPromoNameAr] = useState('');
  const [promoNameEn, setPromoNameEn] = useState('');
  const [buyQty, setBuyQty] = useState('2');
  const [getQty, setGetQty] = useState('1');
  const [promoDisc, setPromoDisc] = useState('100');

  // Shipping
  const [zones, setZones] = useState<ShippingZone[]>([]);
  const [zNameAr, setZNameAr] = useState('');
  const [zNameEn, setZNameEn] = useState('');
  const [zCityAr, setZCityAr] = useState('');
  const [zCityEn, setZCityEn] = useState('');
  const [zRate, setZRate] = useState('5');
  const [zFreeAbove, setZFreeAbove] = useState('150');

  // Customers
  const [customers, setCustomers] = useState<Array<Record<string, unknown>>>([]);

  const [pendingAction, setPendingAction] = useState<
    ((cred: { reauthCode?: string; reauthPassword?: string }) => Promise<void>) | null
  >(null);

  const loadSectionData = useCallback(async () => {
    if (section === 'categories') {
      const res = await apiFetch('/api/admin/categories');
      if (res.ok) {
        const d = await res.json();
        setCategories(d.categories);
        setCollections(d.collections);
      }
    } else if (section === 'coupons') {
      const res = await apiFetch('/api/admin/coupons');
      if (res.ok) {
        const d = await res.json();
        setCoupons(d.coupons);
        setPromotions(d.promotions);
      }
    } else if (section === 'shipping') {
      const res = await apiFetch('/api/admin/shipping-zones');
      if (res.ok) {
        const d = await res.json();
        setZones(d.zones);
      }
    } else if (section === 'customers') {
      const res = await apiFetch('/api/admin/customers');
      if (res.ok) {
        const d = await res.json();
        setCustomers(d.customers);
      }
    }
  }, [section, apiFetch]);

  useEffect(() => {
    void loadSectionData();
  }, [loadSectionData]);

  const addCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/api/admin/categories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        parent_id: catParentId ? Number(catParentId) : null,
        name_ar: catNameAr,
        name_en: catNameEn,
      }),
    });
    if (res.ok) {
      setCatNameAr('');
      setCatNameEn('');
      await loadSectionData();
      await onMutated();
    }
  };

  const addCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/api/admin/collections', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name_ar: colNameAr, name_en: colNameEn }),
    });
    if (res.ok) {
      setColNameAr('');
      setColNameEn('');
      await loadSectionData();
      await onMutated();
    }
  };

  const addCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/api/admin/coupons', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code,
        type: cType,
        value: Number(cVal),
        min_order_usd: Number(cMin),
      }),
    });
    if (res.ok) {
      setCode('');
      await loadSectionData();
    }
  };

  const addPromo = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/api/admin/promotions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name_ar: promoNameAr,
        name_en: promoNameEn,
        buy_qty: Number(buyQty),
        get_qty: Number(getQty),
        discount_percent: Number(promoDisc),
      }),
    });
    if (res.ok) {
      setPromoNameAr('');
      setPromoNameEn('');
      await loadSectionData();
      await onMutated();
    }
  };

  const addZone = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/api/admin/shipping-zones', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name_ar: zNameAr,
        name_en: zNameEn,
        city_ar: zCityAr,
        city_en: zCityEn,
        rate_usd: Number(zRate),
        free_above_usd: zFreeAbove ? Number(zFreeAbove) : null,
      }),
    });
    if (res.ok) {
      setZNameAr('');
      setZNameEn('');
      setZCityAr('');
      setZCityEn('');
      await loadSectionData();
      await onMutated();
    }
  };

  const downloadCustomersCsv = async () => {
    const res = await apiFetch('/api/admin/customers/export-csv');
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ch-unique-customers.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  if (section === 'categories') {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-stone-200 p-5 space-y-4">
          <h3 className="text-sm font-semibold">
            {lang === 'ar' ? 'الأقسام والأقسام الفرعية' : 'Categories & Subcategories'}
          </h3>
          {canEdit && (
            <form onSubmit={addCategory} className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              <input
                required
                placeholder={lang === 'ar' ? 'الاسم بالعربية' : 'Arabic Name'}
                value={catNameAr}
                onChange={(e) => setCatNameAr(e.target.value)}
                className="border border-stone-300 px-2.5 py-1.5"
              />
              <input
                required
                placeholder={lang === 'ar' ? 'الاسم بالإنجليزية' : 'English Name'}
                value={catNameEn}
                onChange={(e) => setCatNameEn(e.target.value)}
                className="border border-stone-300 px-2.5 py-1.5"
              />
              <select
                value={catParentId}
                onChange={(e) => setCatParentId(e.target.value)}
                className="border border-stone-300 px-2.5 py-1.5"
              >
                <option value="">{lang === 'ar' ? 'قسم رئيسي' : 'Top-Level Category'}</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {lang === 'ar' ? c.name_ar : c.name_en}
                  </option>
                ))}
              </select>
              <button type="submit" className="bg-stone-900 text-white py-1.5 px-3 flex items-center justify-center gap-1">
                <Plus className="w-3.5 h-3.5" />
                <span>{t.common.create}</span>
              </button>
            </form>
          )}
          <ul className="divide-y divide-stone-100 text-xs">
            {categories.map((c) => (
              <li key={c.id} className="py-2.5 flex items-center justify-between">
                <span>
                  {c.parent_id ? '↳ ' : ''}
                  <strong>{c.name_ar}</strong> · {c.name_en}
                </span>
                {canDelete && (
                  <button
                    type="button"
                    onClick={() =>
                      setPendingAction(() => async (cred: { reauthCode?: string; reauthPassword?: string }) => {
                        await apiFetch(`/api/admin/categories/${c.id}`, {
                          method: 'DELETE',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify(cred),
                        });
                        await loadSectionData();
                        await onMutated();
                      })
                    }
                    className="text-red-700 hover:text-red-900"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>

        <div className="bg-white border border-stone-200 p-5 space-y-4">
          <h3 className="text-sm font-semibold">
            {lang === 'ar' ? 'مجموعات المنتجات اليدوية' : 'Curated Collections'}
          </h3>
          {canEdit && (
            <form onSubmit={addCollection} className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
              <input
                required
                placeholder={lang === 'ar' ? 'اسم المجموعة عربي' : 'Collection AR'}
                value={colNameAr}
                onChange={(e) => setColNameAr(e.target.value)}
                className="border border-stone-300 px-2.5 py-1.5"
              />
              <input
                required
                placeholder={lang === 'ar' ? 'اسم المجموعة إنجليزي' : 'Collection EN'}
                value={colNameEn}
                onChange={(e) => setColNameEn(e.target.value)}
                className="border border-stone-300 px-2.5 py-1.5"
              />
              <button type="submit" className="bg-stone-900 text-white py-1.5 px-3">
                {t.common.create}
              </button>
            </form>
          )}
          <ul className="divide-y divide-stone-100 text-xs">
            {collections.map((col) => (
              <li key={col.id} className="py-2.5">
                <strong>{col.name_ar}</strong> · {col.name_en}
              </li>
            ))}
          </ul>
        </div>

        <ReauthModal
          open={Boolean(pendingAction)}
          onClose={() => setPendingAction(null)}
          onConfirm={async (cred) => {
            if (pendingAction) await pendingAction(cred);
          }}
        />
      </div>
    );
  }

  if (section === 'coupons') {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-stone-200 p-5 space-y-4">
          <h3 className="text-sm font-semibold">
            {lang === 'ar' ? 'كوبونات الخصم' : 'Discount Coupons'}
          </h3>
          {canEdit && (
            <form onSubmit={addCoupon} className="grid grid-cols-2 gap-2 text-xs">
              <input
                required
                placeholder="CODE (e.g. VIP20)"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                className="border border-stone-300 px-2.5 py-1.5 font-mono"
              />
              <select
                value={cType}
                onChange={(e) => setCType(e.target.value as 'percentage' | 'fixed' | 'free_shipping')}
                className="border border-stone-300 px-2.5 py-1.5"
              >
                <option value="percentage">% Percentage</option>
                <option value="fixed">$ Fixed USD</option>
                <option value="free_shipping">Free Shipping</option>
              </select>
              <input
                type="number"
                placeholder="Value"
                value={cVal}
                onChange={(e) => setCVal(e.target.value)}
                className="border border-stone-300 px-2.5 py-1.5 font-mono"
              />
              <input
                type="number"
                placeholder="Min Order ($)"
                value={cMin}
                onChange={(e) => setCMin(e.target.value)}
                className="border border-stone-300 px-2.5 py-1.5 font-mono"
              />
              <button type="submit" className="col-span-2 bg-stone-900 text-white py-2">
                {t.common.create}
              </button>
            </form>
          )}
          <ul className="divide-y divide-stone-100 text-xs">
            {coupons.map((c) => (
              <li key={c.id} className="py-2.5 flex items-center justify-between">
                <span>
                  <strong className="font-mono">{c.code}</strong> · {c.type} ({c.value}) · min ${c.min_order_usd} · used {c.used_count}
                </span>
                {canDelete && (
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/admin/coupons/${c.id}`, { method: 'DELETE' });
                      await loadSectionData();
                    }}
                    className="text-red-700"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>

        <div className="bg-white border border-stone-200 p-5 space-y-4">
          <h3 className="text-sm font-semibold">
            {lang === 'ar' ? 'عروض اشترِ X واحصل على Y' : 'Buy X Get Y Promotions'}
          </h3>
          {canEdit && (
            <form onSubmit={addPromo} className="grid grid-cols-2 gap-2 text-xs">
              <input
                required
                placeholder={lang === 'ar' ? 'اسم العرض عربي' : 'Promo Name AR'}
                value={promoNameAr}
                onChange={(e) => setPromoNameAr(e.target.value)}
                className="border border-stone-300 px-2.5 py-1.5"
              />
              <input
                required
                placeholder={lang === 'ar' ? 'اسم العرض إنجليزي' : 'Promo Name EN'}
                value={promoNameEn}
                onChange={(e) => setPromoNameEn(e.target.value)}
                className="border border-stone-300 px-2.5 py-1.5"
              />
              <input
                type="number"
                min={1}
                placeholder="Buy Qty"
                value={buyQty}
                onChange={(e) => setBuyQty(e.target.value)}
                className="border border-stone-300 px-2.5 py-1.5 font-mono"
              />
              <input
                type="number"
                min={1}
                placeholder="Get Qty"
                value={getQty}
                onChange={(e) => setGetQty(e.target.value)}
                className="border border-stone-300 px-2.5 py-1.5 font-mono"
              />
              <input
                type="number"
                min={1}
                max={100}
                placeholder="Discount % on Y"
                value={promoDisc}
                onChange={(e) => setPromoDisc(e.target.value)}
                className="border border-stone-300 px-2.5 py-1.5 font-mono"
              />
              <button type="submit" className="bg-stone-900 text-white py-2">
                {t.common.create}
              </button>
            </form>
          )}
          <ul className="divide-y divide-stone-100 text-xs">
            {promotions.map((pr) => (
              <li key={pr.id} className="py-2.5 flex justify-between items-center">
                <span>
                  <strong>{lang === 'ar' ? pr.name_ar : pr.name_en}</strong> · Buy {pr.buy_qty} Get {pr.get_qty} ({pr.discount_percent}% off)
                </span>
                {canDelete && (
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/admin/promotions/${pr.id}`, { method: 'DELETE' });
                      await loadSectionData();
                      await onMutated();
                    }}
                    className="text-red-700"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      </div>
    );
  }

  if (section === 'shipping') {
    return (
      <div className="bg-white border border-stone-200 p-5 space-y-5">
        <h3 className="text-sm font-semibold">
          {lang === 'ar' ? 'مناطق الشحن والتوصيل ($ USD)' : 'Shipping Zones & Delivery Methods'}
        </h3>
        {canEdit && (
          <form onSubmit={addZone} className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-xs">
            <input
              required
              placeholder="Zone AR"
              value={zNameAr}
              onChange={(e) => setZNameAr(e.target.value)}
              className="border border-stone-300 px-2.5 py-1.5"
            />
            <input
              required
              placeholder="Zone EN"
              value={zNameEn}
              onChange={(e) => setZNameEn(e.target.value)}
              className="border border-stone-300 px-2.5 py-1.5"
            />
            <input
              required
              placeholder="City AR"
              value={zCityAr}
              onChange={(e) => setZCityAr(e.target.value)}
              className="border border-stone-300 px-2.5 py-1.5"
            />
            <input
              required
              placeholder="City EN"
              value={zCityEn}
              onChange={(e) => setZCityEn(e.target.value)}
              className="border border-stone-300 px-2.5 py-1.5"
            />
            <input
              type="number"
              placeholder="Rate $"
              value={zRate}
              onChange={(e) => setZRate(e.target.value)}
              className="border border-stone-300 px-2.5 py-1.5 font-mono"
            />
            <button type="submit" className="bg-stone-900 text-white py-1.5 px-3">
              {t.common.create}
            </button>
          </form>
        )}
        <table className="w-full text-xs">
          <thead className="bg-stone-50 border-b text-stone-500">
            <tr>
              <th className="py-2 px-3 text-start">{lang === 'ar' ? 'المنطقة' : 'Zone'}</th>
              <th className="py-2 px-3 text-start">{lang === 'ar' ? 'الطريقة' : 'Method'}</th>
              <th className="py-2 px-3 text-end">{lang === 'ar' ? 'التكلفة' : 'Rate'}</th>
              <th className="py-2 px-3 text-end">{lang === 'ar' ? 'مجاني فوق' : 'Free Above'}</th>
              <th className="py-2 px-3 text-end">{lang === 'ar' ? 'الحالة' : 'Active'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {zones.map((z) => (
              <tr key={z.id}>
                <td className="py-2.5 px-3 font-medium">
                  {z.name_ar} / {z.name_en}
                </td>
                <td className="py-2.5 px-3 text-stone-500">
                  {lang === 'ar' ? z.method_name_ar : z.method_name_en}
                </td>
                <td className="py-2.5 px-3 text-end font-mono tabular-nums">
                  {formatUSD(z.rate_usd, lang)}
                </td>
                <td className="py-2.5 px-3 text-end font-mono tabular-nums">
                  {z.free_above_usd ? formatUSD(z.free_above_usd, lang) : '—'}
                </td>
                <td className="py-2.5 px-3 text-end">
                  {canEdit && (
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/admin/shipping-zones/${z.id}`, {
                          method: 'PATCH',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ ...z, is_active: z.is_active ? 0 : 1 }),
                        });
                        await loadSectionData();
                        await onMutated();
                      }}
                      className="underline text-xs cursor-pointer"
                    >
                      {z.is_active ? (lang === 'ar' ? 'مفعّل' : 'Enabled') : (lang === 'ar' ? 'معطّل' : 'Disabled')}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <div className="bg-white border border-stone-200 p-5 space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">
          {lang === 'ar' ? 'قائمة العملاء (مشفرة في القاعدة)' : 'Customers Directory'}
        </h3>
        <button
          type="button"
          onClick={downloadCustomersCsv}
          className="inline-flex items-center gap-1.5 border border-stone-300 px-3 py-1.5 text-xs hover:border-stone-900 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>CSV / Excel</span>
        </button>
      </div>
      <table className="w-full text-xs">
        <thead className="bg-stone-50 border-b text-stone-500">
          <tr>
            <th className="py-2 px-3 text-start">{lang === 'ar' ? 'الاسم' : 'Name'}</th>
            <th className="py-2 px-3 text-start">{lang === 'ar' ? 'الهاتف' : 'Phone'}</th>
            <th className="py-2 px-3 text-start">{lang === 'ar' ? 'المدينة' : 'City'}</th>
            <th className="py-2 px-3 text-end">{lang === 'ar' ? 'الطلبات' : 'Orders'}</th>
            <th className="py-2 px-3 text-end">{lang === 'ar' ? 'إجمالي الإنفاق' : 'Total Spent'}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-stone-100">
          {customers.map((c) => (
            <tr key={String(c.id)}>
              <td className="py-2.5 px-3 font-medium">{String(c.name)}</td>
              <td className="py-2.5 px-3 font-mono" dir="ltr">
                {String(c.phone)}
              </td>
              <td className="py-2.5 px-3">{String(c.city)}</td>
              <td className="py-2.5 px-3 text-end font-mono tabular-nums">{String(c.orders_count)}</td>
              <td className="py-2.5 px-3 text-end font-mono tabular-nums font-semibold">
                {formatUSD(Number(c.total_spent_usd ?? 0), lang)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
