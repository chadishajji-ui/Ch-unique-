import type {
  CheckoutVerificationResult,
  Coupon,
  Lang,
  Product,
  Promotion,
  ShippingZone,
} from './types';

export function roundUsd(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatUSD(amount: number, lang: Lang = 'en'): string {
  const safe = Number.isFinite(amount) ? roundUsd(amount) : 0;
  const formatted = new Intl.NumberFormat(lang === 'ar' ? 'en-US' : 'en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
  return lang === 'ar' ? `${formatted} $` : `$${formatted}`;
}

export function getEffectiveUnitPrice(
  product: Pick<Product, 'price_usd' | 'discount_price_usd' | 'discount_start_at' | 'discount_end_at'>,
  now: Date = new Date()
): { unitPrice: number; originalPrice: number; onSale: boolean } {
  const base = roundUsd(product.price_usd);
  if (product.discount_price_usd === null || product.discount_price_usd === undefined) {
    return { unitPrice: base, originalPrice: base, onSale: false };
  }
  const disc = roundUsd(product.discount_price_usd);
  if (disc <= 0 || disc >= base) {
    return { unitPrice: base, originalPrice: base, onSale: false };
  }
  const nowMs = now.getTime();
  if (product.discount_start_at) {
    const startMs = Date.parse(product.discount_start_at);
    if (!Number.isNaN(startMs) && nowMs < startMs) {
      return { unitPrice: base, originalPrice: base, onSale: false };
    }
  }
  if (product.discount_end_at) {
    const endMs = Date.parse(product.discount_end_at);
    if (!Number.isNaN(endMs) && nowMs > endMs) {
      return { unitPrice: base, originalPrice: base, onSale: false };
    }
  }
  return { unitPrice: disc, originalPrice: base, onSale: true };
}

export interface VerifyInputItem {
  productId: number;
  qty: number;
  snapshotPriceUsd?: number;
}

export function evaluateCartOnServer(params: {
  requestedItems: VerifyInputItem[];
  products: Product[];
  coupon: Coupon | null;
  promotions: Promotion[];
  shippingZone: ShippingZone | null;
  pricesVersion: number;
  now?: Date;
}): CheckoutVerificationResult {
  const now = params.now ?? new Date();
  const nowMs = now.getTime();
  const productMap = new Map<number, Product>();
  for (const p of params.products) {
    productMap.set(p.id, p);
  }

  const priceChanges: CheckoutVerificationResult['priceChanges'] = [];
  const stockIssues: CheckoutVerificationResult['stockIssues'] = [];
  const verifiedItems: CheckoutVerificationResult['items'] = [];

  let subtotalUsd = 0;
  let promoDiscountUsd = 0;

  for (const reqItem of params.requestedItems) {
    const qty = Math.max(1, Math.floor(reqItem.qty));
    const product = productMap.get(reqItem.productId);
    if (!product || product.is_archived === 1 || product.is_visible === 0) {
      stockIssues.push({
        productId: reqItem.productId,
        name_ar: 'منتج غير متوفر',
        name_en: 'Unavailable Product',
        requested: qty,
        available: 0,
      });
      continue;
    }

    if (product.stock < qty) {
      stockIssues.push({
        productId: product.id,
        name_ar: product.name_ar,
        name_en: product.name_en,
        requested: qty,
        available: Math.max(0, product.stock),
      });
    }

    const { unitPrice, originalPrice } = getEffectiveUnitPrice(product, now);
    if (
      typeof reqItem.snapshotPriceUsd === 'number' &&
      Math.abs(roundUsd(reqItem.snapshotPriceUsd) - unitPrice) >= 0.01
    ) {
      priceChanges.push({
        productId: product.id,
        name_ar: product.name_ar,
        name_en: product.name_en,
        oldPriceUsd: roundUsd(reqItem.snapshotPriceUsd),
        newPriceUsd: unitPrice,
      });
    }

    // Evaluate Buy X Get Y promotions
    let itemPromoDiscount = 0;
    for (const promo of params.promotions) {
      if (promo.is_active !== 1 || promo.type !== 'buy_x_get_y') continue;
      if (promo.starts_at && nowMs < Date.parse(promo.starts_at)) continue;
      if (promo.expires_at && nowMs > Date.parse(promo.expires_at)) continue;

      const matchesProduct = promo.product_id ? promo.product_id === product.id : false;
      const matchesCategory = promo.category_id
        ? (product.category_ids ?? []).includes(promo.category_id)
        : false;
      const isGlobal = !promo.product_id && !promo.category_id;

      if (matchesProduct || matchesCategory || isGlobal) {
        const bundleSize = promo.buy_qty + promo.get_qty;
        if (bundleSize > 0 && qty >= bundleSize) {
          const bundles = Math.floor(qty / bundleSize);
          const freeUnits = bundles * promo.get_qty;
          const discount = roundUsd(freeUnits * unitPrice * (promo.discount_percent / 100));
          if (discount > itemPromoDiscount) {
            itemPromoDiscount = discount;
          }
        }
      }
    }

    const grossLine = roundUsd(unitPrice * qty);
    const netLine = roundUsd(Math.max(0, grossLine - itemPromoDiscount));

    subtotalUsd = roundUsd(subtotalUsd + grossLine);
    promoDiscountUsd = roundUsd(promoDiscountUsd + itemPromoDiscount);

    verifiedItems.push({
      productId: product.id,
      sku: product.sku,
      name_ar: product.name_ar,
      name_en: product.name_en,
      qty,
      unitPriceUsd: unitPrice,
      originalUnitPriceUsd: originalPrice,
      lineTotalUsd: netLine,
      promoDiscountUsd: itemPromoDiscount,
    });
  }

  // Evaluate coupon
  let couponDiscountUsd = 0;
  let forceFreeShipping = false;
  let couponApplied: CheckoutVerificationResult['couponApplied'] = null;
  const afterPromoTotal = roundUsd(Math.max(0, subtotalUsd - promoDiscountUsd));

  if (params.coupon) {
    const c = params.coupon;
    let valid = c.is_active === 1;
    let reason: string | undefined;

    if (!valid) {
      reason = 'inactive';
    } else if (c.starts_at && nowMs < Date.parse(c.starts_at)) {
      valid = false;
      reason = 'not_started';
    } else if (c.expires_at && nowMs > Date.parse(c.expires_at)) {
      valid = false;
      reason = 'expired';
    } else if (c.max_uses !== null && c.used_count >= c.max_uses) {
      valid = false;
      reason = 'max_uses_reached';
    } else if (afterPromoTotal < c.min_order_usd) {
      valid = false;
      reason = 'min_order_not_met';
    }

    if (valid) {
      const allowedProductIds: number[] = safeJsonArray(c.product_ids_json);
      const allowedCategoryIds: number[] = safeJsonArray(c.category_ids_json);
      const hasScope = allowedProductIds.length > 0 || allowedCategoryIds.length > 0;

      let eligibleAmount = afterPromoTotal;
      if (hasScope) {
        eligibleAmount = 0;
        for (const item of verifiedItems) {
          const prod = productMap.get(item.productId);
          const prodCats = prod?.category_ids ?? [];
          const inProd = allowedProductIds.includes(item.productId);
          const inCat = prodCats.some((cid) => allowedCategoryIds.includes(cid));
          if (inProd || inCat) {
            eligibleAmount = roundUsd(eligibleAmount + item.lineTotalUsd);
          }
        }
        if (eligibleAmount <= 0) {
          valid = false;
          reason = 'not_applicable';
        }
      }

      if (valid) {
        if (c.type === 'percentage') {
          couponDiscountUsd = roundUsd(eligibleAmount * (Math.min(100, Math.max(0, c.value)) / 100));
        } else if (c.type === 'fixed') {
          couponDiscountUsd = roundUsd(Math.min(eligibleAmount, Math.max(0, c.value)));
        } else if (c.type === 'free_shipping') {
          forceFreeShipping = true;
        }
      }
    }

    couponApplied = { code: c.code, valid, reason };
  }

  const netMerchandise = roundUsd(Math.max(0, afterPromoTotal - couponDiscountUsd));

  // Shipping
  let shippingUsd = 0;
  if (params.shippingZone && params.shippingZone.is_active === 1 && !forceFreeShipping) {
    if (
      params.shippingZone.free_above_usd !== null &&
      netMerchandise >= params.shippingZone.free_above_usd
    ) {
      shippingUsd = 0;
    } else {
      shippingUsd = roundUsd(params.shippingZone.rate_usd);
    }
  }

  const grandTotalUsd = roundUsd(netMerchandise + shippingUsd);

  return {
    valid: stockIssues.length === 0 && verifiedItems.length > 0,
    priceChanged: priceChanges.length > 0,
    priceChanges,
    stockIssues,
    items: verifiedItems,
    subtotalUsd,
    promoDiscountUsd,
    couponDiscountUsd,
    couponApplied,
    shippingUsd,
    grandTotalUsd,
    pricesVersion: params.pricesVersion,
  };
}

function safeJsonArray(raw: string): number[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'number') : [];
  } catch {
    return [];
  }
}

export function buildWhatsAppOrderMessage(params: {
  lang: Lang;
  storeName: string;
  orderNumber: string;
  customerName: string;
  phone: string;
  city: string;
  address: string;
  items: CheckoutVerificationResult['items'];
  subtotalUsd: number;
  discountUsd: number;
  shippingUsd: number;
  grandTotalUsd: number;
  couponCode?: string;
}): string {
  const isAr = params.lang === 'ar';
  const lines: string[] = [];
  if (isAr) {
    lines.push(`*طلب جديد من متجر ${params.storeName}*`);
    lines.push(`رقم الطلب: *${params.orderNumber}*`);
    lines.push(`------------------`);
    lines.push(`الاسم: ${params.customerName}`);
    lines.push(`الهاتف: ${params.phone}`);
    lines.push(`المدينة: ${params.city}`);
    lines.push(`العنوان: ${params.address}`);
    lines.push(`------------------`);
    lines.push(`*المنتجات:*`);
    for (const item of params.items) {
      lines.push(
        `• ${item.name_ar} (${item.sku}) × ${item.qty} = ${formatUSD(item.lineTotalUsd, 'ar')}`
      );
    }
    lines.push(`------------------`);
    lines.push(`المجموع الفرعي: ${formatUSD(params.subtotalUsd, 'ar')}`);
    if (params.discountUsd > 0) {
      lines.push(
        `الخصم${params.couponCode ? ` (${params.couponCode})` : ''}: -${formatUSD(params.discountUsd, 'ar')}`
      );
    }
    lines.push(`الشحن: ${params.shippingUsd === 0 ? 'مجاني' : formatUSD(params.shippingUsd, 'ar')}`);
    lines.push(`*الإجمالي المستحق بالدولار: ${formatUSD(params.grandTotalUsd, 'ar')}*`);
    lines.push(`بانتظار تعليمات الدفع عبر Whish Money.`);
  } else {
    lines.push(`*New Order — ${params.storeName}*`);
    lines.push(`Order #: *${params.orderNumber}*`);
    lines.push(`------------------`);
    lines.push(`Customer: ${params.customerName}`);
    lines.push(`Phone: ${params.phone}`);
    lines.push(`City: ${params.city}`);
    lines.push(`Address: ${params.address}`);
    lines.push(`------------------`);
    lines.push(`*Items:*`);
    for (const item of params.items) {
      lines.push(
        `• ${item.name_en} (${item.sku}) × ${item.qty} = ${formatUSD(item.lineTotalUsd, 'en')}`
      );
    }
    lines.push(`------------------`);
    lines.push(`Subtotal: ${formatUSD(params.subtotalUsd, 'en')}`);
    if (params.discountUsd > 0) {
      lines.push(
        `Discount${params.couponCode ? ` (${params.couponCode})` : ''}: -${formatUSD(params.discountUsd, 'en')}`
      );
    }
    lines.push(`Shipping: ${params.shippingUsd === 0 ? 'Free' : formatUSD(params.shippingUsd, 'en')}`);
    lines.push(`*Grand Total (USD): ${formatUSD(params.grandTotalUsd, 'en')}*`);
    lines.push(`Awaiting Whish Money payment instructions.`);
  }
  return lines.join('\n');
}

export function buildWhatsAppLink(phone: string, message: string): string {
  const digits = phone.replace(/[^\d]/g, '');
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}
