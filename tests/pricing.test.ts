import { describe, expect, it } from 'vitest';
import {
  buildWhatsAppLink,
  buildWhatsAppOrderMessage,
  evaluateCartOnServer,
  formatUSD,
  getEffectiveUnitPrice,
} from '../src/shared/pricing';
import type { Coupon, Product, Promotion, ShippingZone } from '../src/shared/types';

function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 1,
    slug: 'brass-astrolabe',
    sku: 'CH-BR-101',
    name_ar: 'كرة فلكية نحاسية',
    name_en: 'Brass Armillary Sphere',
    desc_ar: 'وصف',
    desc_en: 'Description',
    price_usd: 200,
    discount_price_usd: null,
    discount_start_at: null,
    discount_end_at: null,
    stock: 10,
    low_stock_threshold: 2,
    dimensions: '20x20',
    weight: '2kg',
    tags: 'brass',
    is_visible: 1,
    is_archived: 0,
    is_featured: 1,
    sales_count: 5,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    category_ids: [1],
    collection_ids: [],
    ...overrides,
  };
}

describe('Ch Unique USD Pricing & Checkout Flow', () => {
  it('formats USD correctly for AR and EN', () => {
    expect(formatUSD(145.5, 'en')).toBe('$145.50');
    expect(formatUSD(145.5, 'ar')).toBe('145.50 $');
  });

  it('respects scheduled discount windows', () => {
    const now = new Date('2026-06-15T12:00:00Z');
    const active = makeProduct({
      price_usd: 200,
      discount_price_usd: 150,
      discount_start_at: '2026-06-01T00:00:00Z',
      discount_end_at: '2026-06-30T23:59:59Z',
    });
    expect(getEffectiveUnitPrice(active, now)).toEqual({
      unitPrice: 150,
      originalPrice: 200,
      onSale: true,
    });

    const expired = makeProduct({
      price_usd: 200,
      discount_price_usd: 150,
      discount_end_at: '2026-06-10T00:00:00Z',
    });
    expect(getEffectiveUnitPrice(expired, now)).toEqual({
      unitPrice: 200,
      originalPrice: 200,
      onSale: false,
    });
  });

  it('detects snapshot price drift and recalculates with server price', () => {
    const prod = makeProduct({ id: 1, price_usd: 285, discount_price_usd: 245 });
    const result = evaluateCartOnServer({
      requestedItems: [{ productId: 1, qty: 2, snapshotPriceUsd: 210 }],
      products: [prod],
      coupon: null,
      promotions: [],
      shippingZone: null,
      pricesVersion: 4,
    });

    expect(result.valid).toBe(true);
    expect(result.priceChanged).toBe(true);
    expect(result.priceChanges[0]).toMatchObject({
      productId: 1,
      oldPriceUsd: 210,
      newPriceUsd: 245,
    });
    expect(result.subtotalUsd).toBe(490);
    expect(result.grandTotalUsd).toBe(490);
  });

  it('evaluates Buy X Get Y promotions, coupons, and free shipping thresholds', () => {
    const prod = makeProduct({ id: 3, price_usd: 100, category_ids: [3] });
    const promo: Promotion = {
      id: 1,
      name_ar: 'اشتر 2 واحصل على الثالثة بنصف السعر',
      name_en: 'Buy 2 Get 1 at 50%',
      type: 'buy_x_get_y',
      buy_qty: 2,
      get_qty: 1,
      discount_percent: 50,
      category_id: 3,
      product_id: null,
      starts_at: null,
      expires_at: null,
      is_active: 1,
    };
    const coupon: Coupon = {
      id: 1,
      code: 'WELCOME10',
      type: 'percentage',
      value: 10,
      min_order_usd: 100,
      max_uses: 100,
      used_count: 1,
      starts_at: null,
      expires_at: null,
      product_ids_json: '[]',
      category_ids_json: '[]',
      is_active: 1,
    };
    const zone: ShippingZone = {
      id: 1,
      name_ar: 'بيروت',
      name_en: 'Beirut',
      city_ar: 'بيروت',
      city_en: 'Beirut',
      rate_usd: 5,
      free_above_usd: 150,
      method_name_ar: 'توصيل',
      method_name_en: 'Courier',
      is_active: 1,
      sort_order: 1,
    };

    const res = evaluateCartOnServer({
      requestedItems: [{ productId: 3, qty: 3, snapshotPriceUsd: 100 }],
      products: [prod],
      coupon,
      promotions: [promo],
      shippingZone: zone,
      pricesVersion: 2,
    });

    // 3 * $100 = $300 gross; Buy 2 Get 1 at 50% -> -$50 promo => $250
    // 10% coupon on $250 => -$25 => $225 net >= $150 free shipping => $0 shipping
    expect(res.subtotalUsd).toBe(300);
    expect(res.promoDiscountUsd).toBe(50);
    expect(res.couponDiscountUsd).toBe(25);
    expect(res.shippingUsd).toBe(0);
    expect(res.grandTotalUsd).toBe(225);
  });

  it('rejects insufficient stock and builds formatted WhatsApp URL', () => {
    const prod = makeProduct({ id: 2, stock: 1 });
    const res = evaluateCartOnServer({
      requestedItems: [{ productId: 2, qty: 4 }],
      products: [prod],
      coupon: null,
      promotions: [],
      shippingZone: null,
      pricesVersion: 1,
    });
    expect(res.valid).toBe(false);
    expect(res.stockIssues[0]).toMatchObject({ productId: 2, requested: 4, available: 1 });

    const msg = buildWhatsAppOrderMessage({
      lang: 'ar',
      storeName: 'Ch Unique',
      orderNumber: 'CHU-2026-99101',
      customerName: 'سارة',
      phone: '+96170111222',
      city: 'بيروت',
      address: 'الحمرا',
      items: [
        {
          productId: 1,
          sku: 'CH-BR-101',
          name_ar: 'كرة فلكية',
          name_en: 'Armillary Sphere',
          qty: 1,
          unitPriceUsd: 245,
          originalUnitPriceUsd: 285,
          lineTotalUsd: 245,
          promoDiscountUsd: 0,
        },
      ],
      subtotalUsd: 245,
      discountUsd: 0,
      shippingUsd: 5,
      grandTotalUsd: 250,
    });

    const url = buildWhatsAppLink('+961 70 123 456', msg);
    expect(url.startsWith('https://wa.me/96170123456?text=')).toBe(true);
    expect(decodeURIComponent(url)).toContain('CHU-2026-99101');
    expect(decodeURIComponent(url)).toContain('250.00 $');
  });
});
