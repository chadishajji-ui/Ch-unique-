import React, { useCallback, useEffect, useState } from 'react';
import { Download, MessageCircle, Plus, Printer, Search } from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { useT } from '../../i18n/translations';
import { buildWhatsAppLink, formatUSD } from '../../shared/pricing';
import type { OrderStatus, Product } from '../../shared/types';

interface AdminOrderItem {
  id: number;
  product_id: number;
  sku: string;
  name_ar: string;
  name_en: string;
  qty: number;
  unit_price_usd: number;
  line_total_usd: number;
}

interface AdminOrder {
  id: number;
  order_number: string;
  customer_name: string;
  phone: string;
  city: string;
  address: string;
  subtotal_usd: number;
  discount_usd: number;
  shipping_usd: number;
  total_usd: number;
  status: OrderStatus;
  source: string;
  internal_notes: string;
  whish_reference: string;
  created_at: string;
  items: AdminOrderItem[];
  history: Array<{
    id: number;
    old_status: string | null;
    new_status: string;
    note: string;
    changed_by: string;
    created_at: string;
  }>;
}

interface AdminOrdersTabProps {
  apiFetch: (url: string, init?: RequestInit) => Promise<Response>;
  products: Product[];
  canEdit: boolean;
}

const STATUSES: OrderStatus[] = [
  'pending_payment',
  'paid',
  'preparing',
  'shipped',
  'completed',
  'cancelled',
];

export const AdminOrdersTab: React.FC<AdminOrdersTabProps> = ({ apiFetch, products, canEdit }) => {
  const { lang, bootstrap } = useStore();
  const t = useT(lang);

  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [query, setQuery] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [selected, setSelected] = useState<AdminOrder | null>(null);

  const [newStatus, setNewStatus] = useState<OrderStatus>('paid');
  const [statusNote, setStatusNote] = useState('');
  const [whishRef, setWhishRef] = useState('');
  const [editNotes, setEditNotes] = useState('');

  // Manual order modal
  const [manualOpen, setManualOpen] = useState(false);
  const [mName, setMName] = useState('');
  const [mPhone, setMPhone] = useState('');
  const [mCity, setMCity] = useState('Beirut');
  const [mAddress, setMAddress] = useState('');
  const [mProductId, setMProductId] = useState<number>(products[0]?.id ?? 1);
  const [mQty, setMQty] = useState(1);

  const [printOrder, setPrintOrder] = useState<AdminOrder | null>(null);

  const loadOrders = useCallback(async () => {
    const params = new URLSearchParams();
    if (statusFilter) params.set('status', statusFilter);
    if (query) params.set('q', query);
    if (dateFrom) params.set('from', dateFrom);
    if (dateTo) params.set('to', dateTo);
    const res = await apiFetch(`/api/admin/orders?${params.toString()}`);
    if (res.ok) {
      const data = await res.json();
      setOrders(data.orders);
      if (selected) {
        const updated = data.orders.find((o: AdminOrder) => o.id === selected.id);
        if (updated) setSelected(updated);
      }
    }
  }, [apiFetch, statusFilter, query, dateFrom, dateTo, selected]);

  useEffect(() => {
    void loadOrders();
  }, [statusFilter, dateFrom, dateTo]);

  const selectOrder = (ord: AdminOrder) => {
    setSelected(ord);
    setNewStatus(ord.status);
    setWhishRef(ord.whish_reference || '');
    setEditNotes(ord.internal_notes || '');
    setStatusNote('');
  };

  const updateStatus = async () => {
    if (!selected) return;
    const res = await apiFetch(`/api/admin/orders/${selected.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: newStatus,
        note: statusNote,
        whishReference: whishRef,
      }),
    });
    if (res.ok) {
      setStatusNote('');
      await loadOrders();
    }
  };

  const saveNotes = async () => {
    if (!selected) return;
    const res = await apiFetch(`/api/admin/orders/${selected.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ internalNotes: editNotes }),
    });
    if (res.ok) await loadOrders();
  };

  const createManualOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/api/admin/orders/manual', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lang,
        customerName: mName,
        phone: mPhone,
        city: mCity,
        address: mAddress,
        shippingZoneId: bootstrap.shippingZones[0]?.id ?? null,
        items: [{ productId: mProductId, qty: mQty }],
      }),
    });
    if (res.ok) {
      setManualOpen(false);
      setMName('');
      setMPhone('');
      setMAddress('');
      await loadOrders();
    }
  };

  const fillTemplate = (tpl: string, ord: AdminOrder) =>
    tpl
      .replace(/\{name\}/g, ord.customer_name)
      .replace(/\{order_number\}/g, ord.order_number)
      .replace(/\{total\}/g, formatUSD(ord.total_usd, lang))
      .replace(/\{whish_id\}/g, bootstrap.settings.whish_money.account_id);

  const downloadCsv = async () => {
    const res = await apiFetch('/api/admin/orders/export-csv');
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ch-unique-orders.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const waTemplates = bootstrap.settings.whatsapp;

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-stone-200 p-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-stone-400 absolute top-1/2 -translate-y-1/2 start-2.5" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void loadOrders()}
              placeholder={lang === 'ar' ? 'بحث برقم الطلب أو العميل...' : 'Search order # or customer...'}
              className="ps-8 pe-3 py-1.5 text-xs border border-stone-300 w-52"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-stone-300 bg-white"
          >
            <option value="">{lang === 'ar' ? 'كل الحالات' : 'All Statuses'}</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {t.statuses[s]}
              </option>
            ))}
          </select>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="px-2 py-1.5 text-xs border border-stone-300"
          />
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="px-2 py-1.5 text-xs border border-stone-300"
          />
          <button
            type="button"
            onClick={() => void loadOrders()}
            className="px-3 py-1.5 text-xs bg-stone-100 border border-stone-300 hover:bg-stone-200 cursor-pointer"
          >
            {lang === 'ar' ? 'تطبيق' : 'Filter'}
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={downloadCsv}
            className="inline-flex items-center gap-1.5 border border-stone-300 px-3 py-1.5 text-xs font-medium text-stone-700 hover:border-stone-900 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV / Excel</span>
          </button>
          {canEdit && (
            <button
              type="button"
              onClick={() => setManualOpen(true)}
              className="inline-flex items-center gap-1.5 bg-stone-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-stone-800 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'طلب يدوي' : 'Manual Order'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Split Table + Detail */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-stone-200 overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-stone-50 border-b border-stone-200 text-stone-500">
              <tr>
                <th className="py-2.5 px-3 text-start font-medium">{lang === 'ar' ? 'رقم الطلب' : 'Order #'}</th>
                <th className="py-2.5 px-3 text-start font-medium">{lang === 'ar' ? 'العميل' : 'Customer'}</th>
                <th className="py-2.5 px-3 text-start font-medium">{lang === 'ar' ? 'الحالة' : 'Status'}</th>
                <th className="py-2.5 px-3 text-end font-medium">{lang === 'ar' ? 'الإجمالي' : 'Total USD'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {orders.map((ord) => (
                <tr
                  key={ord.id}
                  onClick={() => selectOrder(ord)}
                  className={`cursor-pointer hover:bg-stone-50 ${
                    selected?.id === ord.id ? 'bg-amber-50/60' : ''
                  }`}
                >
                  <td className="py-2.5 px-3 font-mono font-medium text-stone-900">
                    {ord.order_number}
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="font-medium text-stone-800">{ord.customer_name}</div>
                    <div className="text-[11px] text-stone-400">{ord.city}</div>
                  </td>
                  <td className="py-2.5 px-3">
                    <span
                      className={`font-medium ${
                        ord.status === 'paid' || ord.status === 'completed'
                          ? 'text-emerald-700'
                          : ord.status === 'pending_payment'
                          ? 'text-amber-700'
                          : ord.status === 'cancelled'
                          ? 'text-red-700'
                          : 'text-stone-700'
                      }`}
                    >
                      {t.statuses[ord.status]}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-end font-mono tabular-nums font-semibold">
                    {formatUSD(ord.total_usd, lang)}
                  </td>
                </tr>
              ))}
              {orders.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-stone-500">
                    {lang === 'ar' ? 'لا توجد طلبات مطابقة.' : 'No orders match filters.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Selected Order Details */}
        <div className="lg:col-span-5 bg-white border border-stone-200 p-5 space-y-5">
          {!selected ? (
            <p className="text-xs text-stone-500 py-10 text-center">
              {lang === 'ar'
                ? 'اختر طلباً لعرض التفاصيل وتغيير الحالة وإرسال رسائل الواتساب.'
                : 'Select an order to inspect details, update status, or send WhatsApp templates.'}
            </p>
          ) : (
            <>
              <div className="flex items-center justify-between border-b border-stone-200 pb-3">
                <div>
                  <p className="font-mono font-semibold text-base text-stone-900">
                    {selected.order_number}
                  </p>
                  <p className="text-[11px] text-stone-500">{selected.created_at}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPrintOrder(selected);
                    setTimeout(() => window.print(), 100);
                  }}
                  className="inline-flex items-center gap-1.5 border border-stone-300 px-3 py-1.5 text-xs hover:border-stone-900 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'طباعة فاتورة / ملصق' : 'Print Invoice / Label'}</span>
                </button>
              </div>

              <div className="text-xs space-y-1 text-stone-700">
                <p>
                  <strong>{lang === 'ar' ? 'العميل:' : 'Customer:'}</strong> {selected.customer_name}
                </p>
                <p dir="ltr" className="text-start font-mono">
                  {selected.phone}
                </p>
                <p>
                  <strong>{lang === 'ar' ? 'العنوان:' : 'Address:'}</strong> {selected.city} —{' '}
                  {selected.address}
                </p>
              </div>

              <div className="border-t border-b border-stone-200 py-3 space-y-1.5 text-xs">
                {selected.items.map((it) => (
                  <div key={it.id} className="flex justify-between tabular-nums">
                    <span>
                      {lang === 'ar' ? it.name_ar : it.name_en} × {it.qty}
                    </span>
                    <span className="font-mono">{formatUSD(it.line_total_usd, lang)}</span>
                  </div>
                ))}
                <div className="pt-2 border-t border-stone-100 flex justify-between font-semibold text-stone-900">
                  <span>{lang === 'ar' ? 'الإجمالي' : 'Total USD'}</span>
                  <span className="font-mono tabular-nums">
                    {formatUSD(selected.total_usd, lang)}
                  </span>
                </div>
              </div>

              {/* One-Click WhatsApp Customer Templates (Whish Money + Preparing) */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-stone-800">
                  {lang === 'ar' ? 'قوالب رسائل WhatsApp الفورية:' : 'One-Click WhatsApp Templates:'}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    {
                      label: lang === 'ar' ? 'طلب دفع Whish Money' : 'Whish Payment Request',
                      msg: fillTemplate(
                        lang === 'ar' ? waTemplates.payment_request_ar : waTemplates.payment_request_en,
                        selected
                      ),
                    },
                    {
                      label: lang === 'ar' ? 'بدأ تجهيز طلبيتك' : 'Order Being Prepared',
                      msg: fillTemplate(
                        lang === 'ar' ? waTemplates.preparing_ar : waTemplates.preparing_en,
                        selected
                      ),
                    },
                    {
                      label: lang === 'ar' ? 'إشعار الشحن' : 'Shipped Notice',
                      msg: fillTemplate(
                        lang === 'ar' ? waTemplates.shipped_ar : waTemplates.shipped_en,
                        selected
                      ),
                    },
                    {
                      label: lang === 'ar' ? 'إشعار تأخير / استرجاع' : 'Delay Notice',
                      msg: fillTemplate(
                        lang === 'ar' ? waTemplates.delay_ar : waTemplates.delay_en,
                        selected
                      ),
                    },
                  ].map((tpl) => (
                    <a
                      key={tpl.label}
                      href={buildWhatsAppLink(selected.phone, tpl.msg)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 border border-emerald-700/40 bg-emerald-50 px-2.5 py-2 text-[11px] font-medium text-emerald-900 hover:bg-emerald-100 text-center"
                    >
                      <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{tpl.label}</span>
                    </a>
                  ))}
                </div>
              </div>

              {canEdit && (
                <div className="space-y-3 pt-2 border-t border-stone-200">
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={newStatus}
                      onChange={(e) => setNewStatus(e.target.value as OrderStatus)}
                      className="border border-stone-300 px-2.5 py-1.5 text-xs bg-white"
                    >
                      {STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {t.statuses[s]}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={whishRef}
                      onChange={(e) => setWhishRef(e.target.value)}
                      placeholder="Whish Ref #"
                      className="border border-stone-300 px-2.5 py-1.5 text-xs font-mono"
                    />
                  </div>
                  <input
                    type="text"
                    value={statusNote}
                    onChange={(e) => setStatusNote(e.target.value)}
                    placeholder={lang === 'ar' ? 'ملاحظة سجل الحالة...' : 'Status change note...'}
                    className="w-full border border-stone-300 px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={updateStatus}
                    className="w-full bg-stone-900 py-2 text-xs font-medium text-white hover:bg-stone-800 cursor-pointer"
                  >
                    {lang === 'ar' ? 'تحديث الحالة' : 'Update Order Status'}
                  </button>

                  <div className="pt-2 space-y-2">
                    <textarea
                      rows={2}
                      value={editNotes}
                      onChange={(e) => setEditNotes(e.target.value)}
                      placeholder={lang === 'ar' ? 'ملاحظات داخلية...' : 'Internal notes...'}
                      className="w-full border border-stone-300 px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={saveNotes}
                      className="border border-stone-300 px-3 py-1 text-xs hover:border-stone-900 cursor-pointer"
                    >
                      {lang === 'ar' ? 'حفظ الملاحظة' : 'Save Note'}
                    </button>
                  </div>
                </div>
              )}

              {/* History Timeline */}
              <div className="pt-3 border-t border-stone-200 space-y-2">
                <p className="text-xs font-semibold text-stone-800">
                  {lang === 'ar' ? 'سجل تغييرات الطلب:' : 'Order History:'}
                </p>
                <ul className="space-y-1.5 text-[11px] text-stone-600">
                  {selected.history.map((h) => (
                    <li key={h.id} className="border-b border-stone-100 pb-1">
                      <span className="font-medium text-stone-900">
                        {t.statuses[h.new_status as OrderStatus] || h.new_status}
                      </span>{' '}
                      · {h.changed_by} · <span className="font-mono">{h.created_at}</span>
                      {h.note && <div className="text-stone-500">{h.note}</div>}
                    </li>
                  ))}
                </ul>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Printable Invoice & Shipping Label Overlay */}
      {printOrder && (
        <div className="hidden print:block fixed inset-0 bg-white p-10 z-[100] text-black">
          <div className="border-2 border-black p-6 space-y-4">
            <div className="flex justify-between items-center border-b pb-4">
              <div>
                <h1 className="text-2xl font-bold">Ch Unique — Invoice & Shipping Label</h1>
                <p className="text-sm font-mono">{printOrder.order_number}</p>
              </div>
              <p className="text-sm font-mono">{printOrder.created_at}</p>
            </div>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <p className="font-bold">Ship To:</p>
                <p>{printOrder.customer_name}</p>
                <p>{printOrder.phone}</p>
                <p>
                  {printOrder.city} — {printOrder.address}
                </p>
              </div>
              <div className="text-end">
                <p className="font-bold">Settlement (USD):</p>
                <p>Status: {printOrder.status}</p>
                <p>Total: {formatUSD(printOrder.total_usd, 'en')}</p>
              </div>
            </div>
            <table className="w-full text-sm border-t border-b py-2">
              <thead>
                <tr className="text-start border-b">
                  <th className="py-1">SKU</th>
                  <th className="py-1">Item</th>
                  <th className="py-1">Qty</th>
                  <th className="py-1 text-end">Total</th>
                </tr>
              </thead>
              <tbody>
                {printOrder.items.map((it) => (
                  <tr key={it.id}>
                    <td className="py-1 font-mono">{it.sku}</td>
                    <td className="py-1">{it.name_en} / {it.name_ar}</td>
                    <td className="py-1">{it.qty}</td>
                    <td className="py-1 text-end font-mono">{formatUSD(it.line_total_usd, 'en')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Manual Order Modal */}
      {manualOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={createManualOrder}
            className="w-full max-w-md bg-white border border-stone-200 p-6 space-y-4"
          >
            <h3 className="text-base font-semibold">
              {lang === 'ar' ? 'إنشاء طلب يدوي' : 'Create Manual Order'}
            </h3>
            <input
              type="text"
              required
              placeholder={t.cart.fullName}
              value={mName}
              onChange={(e) => setMName(e.target.value)}
              className="w-full border border-stone-300 px-3 py-2 text-xs"
            />
            <input
              type="text"
              required
              placeholder={t.cart.phone}
              value={mPhone}
              onChange={(e) => setMPhone(e.target.value)}
              className="w-full border border-stone-300 px-3 py-2 text-xs"
            />
            <input
              type="text"
              required
              placeholder="City"
              value={mCity}
              onChange={(e) => setMCity(e.target.value)}
              className="w-full border border-stone-300 px-3 py-2 text-xs"
            />
            <input
              type="text"
              required
              placeholder={t.cart.address}
              value={mAddress}
              onChange={(e) => setMAddress(e.target.value)}
              className="w-full border border-stone-300 px-3 py-2 text-xs"
            />
            <div className="flex gap-2">
              <select
                value={mProductId}
                onChange={(e) => setMProductId(Number(e.target.value))}
                className="flex-1 border border-stone-300 px-2 py-2 text-xs"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.sku} — {lang === 'ar' ? p.name_ar : p.name_en} (${p.price_usd})
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={1}
                value={mQty}
                onChange={(e) => setMQty(Number(e.target.value))}
                className="w-20 border border-stone-300 px-2 py-2 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setManualOpen(false)}
                className="border border-stone-300 px-4 py-2 text-xs"
              >
                {t.common.cancel}
              </button>
              <button type="submit" className="bg-stone-900 text-white px-4 py-2 text-xs">
                {t.common.create}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
