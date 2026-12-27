import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  MessageCircle,
  Minus,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { useT } from '../i18n/translations';
import { formatUSD } from '../shared/pricing';
import type { CheckoutVerificationResult } from '../shared/types';
import { ResilientImage } from './ResilientImage';

interface CartDrawerProps {
  onNavigate: (path: string) => void;
}

export const CartDrawer: React.FC<CartDrawerProps> = ({ onNavigate }) => {
  const {
    lang,
    bootstrap,
    cart,
    cartOpen,
    setCartOpen,
    updateCartQty,
    removeFromCart,
    clearCart,
    syncCartSnapshots,
  } = useStore();
  const t = useT(lang);

  const [step, setStep] = useState<'cart' | 'checkout' | 'success'>('cart');
  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [shippingZoneId, setShippingZoneId] = useState<number | null>(
    bootstrap.shippingZones[0]?.id ?? null
  );
  const [address, setAddress] = useState('');
  const [couponCode, setCouponCode] = useState('');
  const [verification, setVerification] = useState<CheckoutVerificationResult | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [orderResult, setOrderResult] = useState<{
    orderNumber: string;
    whatsappUrl: string;
    whatsappMessage: string;
    grandTotalUsd: number;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  if (!cartOpen) return null;

  const snapshotSubtotal = cart.reduce(
    (sum, item) => sum + item.snapshotPriceUsd * item.qty,
    0
  );

  const selectedZone =
    bootstrap.shippingZones.find((z) => z.id === shippingZoneId) ??
    bootstrap.shippingZones[0] ??
    null;

  const runServerVerify = async (): Promise<CheckoutVerificationResult | null> => {
    if (cart.length === 0) return null;
    setVerifying(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/public/checkout/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: cart.map((i) => ({
            productId: i.productId,
            qty: i.qty,
            snapshotPriceUsd: i.snapshotPriceUsd,
          })),
          couponCode: couponCode.trim() || undefined,
          shippingZoneId: selectedZone?.id ?? null,
        }),
      });
      if (!res.ok) {
        setErrorMsg(lang === 'ar' ? 'تعذر التحقق من الأسعار حالياً.' : 'Unable to verify prices.');
        return null;
      }
      const data = (await res.json()) as CheckoutVerificationResult;
      setVerification(data);
      if (data.priceChanged) {
        syncCartSnapshots(
          data.priceChanges.map((pc) => ({
            productId: pc.productId,
            newPriceUsd: pc.newPriceUsd,
          }))
        );
      }
      return data;
    } catch {
      setErrorMsg(
        lang === 'ar'
          ? 'الاتصال غير متاح. يرجى الاتصال بالإنترنت لإتمام الطلب.'
          : 'Network unavailable. Connect to verify live prices and submit order.'
      );
      return null;
    } finally {
      setVerifying(false);
    }
  };

  const handleGoToCheckout = async () => {
    setStep('checkout');
    if (!shippingZoneId && bootstrap.shippingZones[0]) {
      setShippingZoneId(bootstrap.shippingZones[0].id);
    }
    await runServerVerify();
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!customerName.trim() || !phone.trim() || !address.trim()) {
      setErrorMsg(
        lang === 'ar'
          ? 'يرجى تعبئة الاسم ورقم الهاتف والعنوان التفصيلي.'
          : 'Please complete your name, phone number, and delivery address.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const cityLabel = selectedZone
        ? lang === 'ar'
          ? selectedZone.city_ar
          : selectedZone.city_en
        : 'Beirut';

      const res = await fetch('/api/public/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lang,
          customerName: customerName.trim(),
          phone: phone.trim(),
          city: cityLabel,
          address: address.trim(),
          shippingZoneId: selectedZone?.id ?? null,
          couponCode: couponCode.trim() || undefined,
          acceptPriceUpdate: Boolean(verification),
          items: cart.map((i) => ({
            productId: i.productId,
            qty: i.qty,
            snapshotPriceUsd: i.snapshotPriceUsd,
          })),
        }),
      });

      const data = await res.json();
      if (res.status === 409 && data.reason === 'PRICE_CHANGED') {
        setVerification(data.verification);
        syncCartSnapshots(
          data.verification.priceChanges.map((pc: { productId: number; newPriceUsd: number }) => ({
            productId: pc.productId,
            newPriceUsd: pc.newPriceUsd,
          }))
        );
        return;
      }

      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || (lang === 'ar' ? 'تعذر إتمام الطلب.' : 'Could not place order.'));
        if (data.verification) setVerification(data.verification);
        return;
      }

      setOrderResult({
        orderNumber: data.orderNumber,
        whatsappUrl: data.whatsappUrl,
        whatsappMessage: data.whatsappMessage,
        grandTotalUsd: data.verification.grandTotalUsd,
      });
      clearCart();
      setStep('success');
    } catch {
      setErrorMsg(lang === 'ar' ? 'خطأ في الاتصال بالخادم.' : 'Server connection error.');
    } finally {
      setSubmitting(false);
    }
  };

  const closeDrawer = () => {
    setCartOpen(false);
    if (step === 'success') {
      setStep('cart');
      setOrderResult(null);
      setVerification(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[2px]">
      <div className="flex h-full w-full max-w-md flex-col bg-[var(--bg-surface)] shadow-2xl border-s border-stone-200">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-stone-200 px-6 py-4">
          <h2
            className="text-xl font-semibold text-[var(--text-primary)]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {step === 'cart'
              ? t.cart.title
              : step === 'checkout'
              ? t.cart.checkoutTitle
              : t.cart.orderSuccessTitle}
          </h2>
          <button
            type="button"
            onClick={closeDrawer}
            className="p-1.5 text-stone-500 hover:text-stone-900 cursor-pointer"
            aria-label={t.common.close}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {step === 'cart' && (
            <>
              {cart.length === 0 ? (
                <div className="py-16 text-center">
                  <p className="text-sm text-stone-500 leading-relaxed">{t.cart.empty}</p>
                  <button
                    type="button"
                    onClick={() => {
                      closeDrawer();
                      onNavigate('/catalog');
                    }}
                    className="mt-5 bg-[var(--text-primary)] px-5 py-2.5 text-xs font-medium text-white cursor-pointer"
                  >
                    {t.cart.browseCatalog}
                  </button>
                </div>
              ) : (
                <>
                  <p className="text-xs text-stone-500 bg-stone-50 border border-stone-200 p-3 leading-relaxed">
                    {t.cart.snapshotNote}
                  </p>
                  <ul className="divide-y divide-stone-200">
                    {cart.map((item) => (
                      <li key={item.productId} className="py-4 flex gap-4">
                        <div className="h-20 w-24 shrink-0 overflow-hidden border border-stone-200 bg-stone-100">
                          <ResilientImage
                            src={item.image_url}
                            alt={lang === 'ar' ? item.name_ar : item.name_en}
                            className="h-full w-full object-cover"
                          />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs text-stone-400 font-mono">{item.sku}</p>
                          <h3 className="text-sm font-semibold text-stone-900 truncate">
                            {lang === 'ar' ? item.name_ar : item.name_en}
                          </h3>
                          <p className="mt-1 text-sm font-mono tabular-nums text-[var(--text-primary)]">
                            {formatUSD(item.snapshotPriceUsd, lang)}
                          </p>
                          <div className="mt-2.5 flex items-center justify-between">
                            <div className="inline-flex items-center border border-stone-300">
                              <button
                                type="button"
                                onClick={() => updateCartQty(item.productId, item.qty - 1)}
                                className="p-1 text-stone-600 hover:text-stone-900 cursor-pointer"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="px-2.5 text-xs font-mono tabular-nums">
                                {item.qty}
                              </span>
                              <button
                                type="button"
                                onClick={() => updateCartQty(item.productId, item.qty + 1)}
                                className="p-1 text-stone-600 hover:text-stone-900 cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() => removeFromCart(item.productId)}
                              className="p-1 text-stone-400 hover:text-red-700 cursor-pointer"
                              aria-label={t.common.delete}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </>
          )}

          {step === 'checkout' && (
            <form id="checkout-form" onSubmit={handleSubmitOrder} className="space-y-4">
              {verification?.priceChanged && (
                <div className="border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 space-y-1.5">
                  <div className="flex items-center gap-2 font-semibold">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>{t.cart.priceChangedAlert}</span>
                  </div>
                  {verification.priceChanges.map((pc) => (
                    <div key={pc.productId} className="flex justify-between font-mono tabular-nums">
                      <span>{lang === 'ar' ? pc.name_ar : pc.name_en}</span>
                      <span>
                        {formatUSD(pc.oldPriceUsd, lang)} → {formatUSD(pc.newPriceUsd, lang)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {verification && verification.stockIssues.length > 0 && (
                <div className="border border-red-300 bg-red-50 p-3.5 text-xs text-red-900 space-y-1">
                  <p className="font-semibold">{t.cart.stockIssueAlert}</p>
                  {verification.stockIssues.map((si) => (
                    <p key={si.productId}>
                      {lang === 'ar' ? si.name_ar : si.name_en}: {si.available}
                    </p>
                  ))}
                </div>
              )}

              {errorMsg && (
                <div className="border border-red-300 bg-red-50 p-3 text-xs text-red-800">
                  {errorMsg}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">
                  {t.cart.fullName}
                </label>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="w-full border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">
                  {t.cart.phone}
                </label>
                <input
                  type="tel"
                  required
                  dir="ltr"
                  placeholder="+961 70 000 000"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">
                  {t.cart.shippingZone}
                </label>
                <select
                  value={selectedZone?.id ?? ''}
                  onChange={(e) => setShippingZoneId(Number(e.target.value))}
                  className="w-full border border-stone-300 bg-white px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
                >
                  {bootstrap.shippingZones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {lang === 'ar'
                        ? `${z.name_ar} (${formatUSD(z.rate_usd, 'ar')})`
                        : `${z.name_en} (${formatUSD(z.rate_usd, 'en')})`}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">
                  {t.cart.address}
                </label>
                <textarea
                  rows={2}
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
                />
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={couponCode}
                  onChange={(e) => setCouponCode(e.target.value)}
                  placeholder={t.cart.couponCode}
                  className="flex-1 border border-stone-300 px-3 py-2 text-xs uppercase font-mono focus:border-stone-900 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={verifying}
                  onClick={runServerVerify}
                  className="border border-stone-900 px-3 py-2 text-xs font-medium text-stone-900 hover:bg-stone-900 hover:text-white transition-colors whitespace-nowrap cursor-pointer"
                >
                  {verifying ? t.common.loading : t.cart.applyCoupon}
                </button>
              </div>

              {verification && (
                <div className="border border-stone-200 bg-stone-50 p-4 space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-stone-600">{t.cart.subtotal}</span>
                    <span className="font-mono tabular-nums">
                      {formatUSD(verification.subtotalUsd, lang)}
                    </span>
                  </div>
                  {verification.promoDiscountUsd > 0 && (
                    <div className="flex justify-between text-emerald-800">
                      <span>{t.cart.promoDiscount}</span>
                      <span className="font-mono tabular-nums">
                        -{formatUSD(verification.promoDiscountUsd, lang)}
                      </span>
                    </div>
                  )}
                  {verification.couponDiscountUsd > 0 && (
                    <div className="flex justify-between text-emerald-800">
                      <span>
                        {t.cart.couponDiscount} ({verification.couponApplied?.code})
                      </span>
                      <span className="font-mono tabular-nums">
                        -{formatUSD(verification.couponDiscountUsd, lang)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-stone-600">{t.cart.shipping}</span>
                    <span className="font-mono tabular-nums">
                      {verification.shippingUsd === 0
                        ? t.cart.freeShipping
                        : formatUSD(verification.shippingUsd, lang)}
                    </span>
                  </div>
                  <div className="pt-2 border-t border-stone-200 flex justify-between text-sm font-semibold text-stone-900">
                    <span>{t.cart.grandTotal}</span>
                    <span className="font-mono tabular-nums">
                      {formatUSD(verification.grandTotalUsd, lang)}
                    </span>
                  </div>
                </div>
              )}
            </form>
          )}

          {step === 'success' && orderResult && (
            <div className="py-4 space-y-5">
              <div className="flex items-center gap-3 text-emerald-800">
                <CheckCircle2 className="w-7 h-7 shrink-0" />
                <div>
                  <p className="text-xs text-stone-500">{t.cart.orderNumberLabel}</p>
                  <p className="text-lg font-mono font-semibold text-stone-900">
                    {orderResult.orderNumber}
                  </p>
                </div>
              </div>

              <div className="border border-stone-200 bg-stone-50 p-4 text-xs text-stone-700 leading-relaxed space-y-2">
                <p className="font-semibold text-stone-900">
                  {t.cart.grandTotal}:{' '}
                  <span className="font-mono tabular-nums">
                    {formatUSD(orderResult.grandTotalUsd, lang)}
                  </span>
                </p>
                <p>{t.cart.whishStepNote}</p>
              </div>

              <a
                href={orderResult.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full flex items-center justify-center gap-2 bg-emerald-800 py-3.5 px-4 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors"
              >
                <MessageCircle className="w-4 h-4" />
                <span>{t.cart.openWhatsAppBtn}</span>
              </a>

              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(orderResult.whatsappMessage);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                }}
                className="w-full flex items-center justify-center gap-2 border border-stone-300 py-2.5 px-4 text-xs font-medium text-stone-700 hover:border-stone-900 cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? t.cart.copied : t.cart.copyOrderMsg}</span>
              </button>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        {cart.length > 0 && step === 'cart' && (
          <div className="border-t border-stone-200 p-6 space-y-4 bg-stone-50">
            <div className="flex items-center justify-between text-sm font-semibold">
              <span>{t.cart.subtotalEstimate}</span>
              <span className="font-mono tabular-nums">{formatUSD(snapshotSubtotal, lang)}</span>
            </div>
            <button
              type="button"
              onClick={handleGoToCheckout}
              className="w-full bg-[var(--text-primary)] py-3.5 text-xs font-medium text-white hover:bg-[var(--accent-color)] transition-colors cursor-pointer"
            >
              {t.cart.proceedCheckout}
            </button>
          </div>
        )}

        {step === 'checkout' && (
          <div className="border-t border-stone-200 p-6 space-y-2.5 bg-stone-50">
            <button
              type="submit"
              form="checkout-form"
              disabled={submitting || verifying || (verification ? !verification.valid : false)}
              className="w-full flex items-center justify-center gap-2 bg-[var(--text-primary)] py-3.5 text-xs font-medium text-white hover:bg-[var(--accent-color)] disabled:opacity-50 transition-colors cursor-pointer"
            >
              <MessageCircle className="w-4 h-4" />
              <span>{submitting ? t.common.loading : t.cart.confirmWhatsApp}</span>
            </button>
            <button
              type="button"
              onClick={() => setStep('cart')}
              className="w-full py-2 text-xs text-stone-600 hover:text-stone-900 cursor-pointer"
            >
              {t.cart.backToCart}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
