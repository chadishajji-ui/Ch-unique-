import crypto from 'node:crypto';
import { db } from './db';
import { redisCache } from './redis';
import { DEFAULT_STORE_SETTINGS } from './seed';
import { decryptField, encryptField, hashLookup } from './security';
import {
  buildWhatsAppLink,
  buildWhatsAppOrderMessage,
  evaluateCartOnServer,
  roundUsd,
} from '../src/shared/pricing';
import type {
  Banner,
  Category,
  CmsPage,
  Collection,
  Coupon,
  HomeSection,
  Lang,
  NavMenuItem,
  OrderStatus,
  Product,
  ProductImage,
  Promotion,
  ShippingZone,
  StoreSettings,
} from '../src/shared/types';

export function getDbPricesVersion(): number {
  const row = db
    .prepare('SELECT published_value FROM store_settings WHERE key = ?')
    .get('prices_version') as { published_value: string } | undefined;
  const num = Number(row?.published_value ?? 1);
  return Number.isFinite(num) && num > 0 ? num : 1;
}

export async function getPricesVersion(): Promise<number> {
  const dbVer = getDbPricesVersion();
  return redisCache.getPricesVersion(dbVer);
}

export async function bumpPricesVersion(productIds: number[] = []): Promise<number> {
  const next = getDbPricesVersion() + 1;
  db.prepare(
    "UPDATE store_settings SET published_value = ?, draft_value = ?, updated_at = datetime('now') WHERE key = 'prices_version'"
  ).run(String(next), String(next));
  await redisCache.invalidateCatalog(productIds);
  await redisCache.bumpPricesVersion(next);
  return next;
}

export function getStoreSettingsObject(useDraft = false): StoreSettings {
  const rows = db
    .prepare('SELECT key, published_value, draft_value FROM store_settings WHERE key != ?')
    .all('prices_version') as Array<{
    key: string;
    published_value: string;
    draft_value: string | null;
  }>;

  const result = structuredClone(DEFAULT_STORE_SETTINGS) as unknown as Record<string, unknown>;
  for (const row of rows) {
    const raw = useDraft && row.draft_value ? row.draft_value : row.published_value;
    try {
      result[row.key] = JSON.parse(raw);
    } catch {
      // keep default
    }
  }
  return result as unknown as StoreSettings;
}

export function enrichProducts(rows: Product[]): Product[] {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const placeholders = ids.map(() => '?').join(',');

  const images = db
    .prepare(
      `SELECT id, product_id, url, alt_ar, alt_en, sort_order, is_private
       FROM product_images WHERE product_id IN (${placeholders}) ORDER BY sort_order ASC, id ASC`
    )
    .all(...ids) as ProductImage[];

  const catLinks = db
    .prepare(
      `SELECT product_id, category_id FROM product_categories WHERE product_id IN (${placeholders})`
    )
    .all(...ids) as Array<{ product_id: number; category_id: number }>;

  const colLinks = db
    .prepare(
      `SELECT product_id, collection_id FROM collection_products WHERE product_id IN (${placeholders})`
    )
    .all(...ids) as Array<{ product_id: number; collection_id: number }>;

  const imgMap = new Map<number, ProductImage[]>();
  for (const img of images) {
    const list = imgMap.get(img.product_id) ?? [];
    list.push(img);
    imgMap.set(img.product_id, list);
  }

  const catMap = new Map<number, number[]>();
  for (const c of catLinks) {
    const list = catMap.get(c.product_id) ?? [];
    list.push(c.category_id);
    catMap.set(c.product_id, list);
  }

  const colMap = new Map<number, number[]>();
  for (const c of colLinks) {
    const list = colMap.get(c.product_id) ?? [];
    list.push(c.collection_id);
    colMap.set(c.product_id, list);
  }

  return rows.map((p) => ({
    ...p,
    images: imgMap.get(p.id) ?? [],
    category_ids: catMap.get(p.id) ?? [],
    collection_ids: colMap.get(p.id) ?? [],
  }));
}

export async function getPublicProductsCached(lang: Lang): Promise<Product[]> {
  const cacheKey = `products:list:${lang}`;
  const cached = await redisCache.getJson<Product[]>(cacheKey);
  if (cached) return cached;

  const rows = db
    .prepare(
      `SELECT * FROM products WHERE is_visible = 1 AND is_archived = 0 ORDER BY created_at DESC, id DESC`
    )
    .all() as Product[];
  const enriched = enrichProducts(rows);
  await redisCache.setJson(cacheKey, enriched, 90);
  return enriched;
}

export async function getPublicProductCached(idOrSlug: string): Promise<Product | null> {
  const numericId = Number(idOrSlug);
  const isNum = Number.isInteger(numericId) && numericId > 0;
  if (isNum) {
    const cached = await redisCache.getJson<Product>(`product:${numericId}`);
    if (cached) return cached;
  }
  const row = isNum
    ? (db
        .prepare('SELECT * FROM products WHERE id = ? AND is_visible = 1 AND is_archived = 0')
        .get(numericId) as Product | undefined)
    : (db
        .prepare('SELECT * FROM products WHERE slug = ? AND is_visible = 1 AND is_archived = 0')
        .get(idOrSlug) as Product | undefined);

  if (!row) return null;
  const [enriched] = enrichProducts([row]);
  await redisCache.setJson(`product:${enriched.id}`, enriched, 90);
  return enriched;
}

export async function getPublicBootstrap(includeDraft = false) {
  const pricesVersion = await getPricesVersion();
  if (!includeDraft) {
    const cached = await redisCache.getJson<Record<string, unknown>>('storefront:bootstrap');
    if (cached && cached.pricesVersion === pricesVersion) {
      return cached;
    }
  }

  const nowIso = new Date().toISOString();
  const settings = getStoreSettingsObject(includeDraft);

  const categories = db
    .prepare('SELECT * FROM categories WHERE is_active = 1 ORDER BY sort_order ASC, id ASC')
    .all() as Category[];

  const collections = db
    .prepare('SELECT * FROM collections WHERE is_active = 1 ORDER BY sort_order ASC, id ASC')
    .all() as Collection[];

  const banners = (
    db.prepare('SELECT * FROM banners WHERE is_active = 1 ORDER BY sort_order ASC, id ASC').all() as Banner[]
  ).filter((b) => {
    if (b.starts_at && nowIso < b.starts_at) return false;
    if (b.ends_at && nowIso > b.ends_at) return false;
    return true;
  });

  const homeSections = db
    .prepare('SELECT * FROM home_sections WHERE is_visible = 1 ORDER BY sort_order ASC, id ASC')
    .all() as HomeSection[];

  const menus = db
    .prepare('SELECT * FROM navigation_menus WHERE is_visible = 1 ORDER BY sort_order ASC, id ASC')
    .all() as NavMenuItem[];

  const shippingZones = db
    .prepare('SELECT * FROM shipping_zones WHERE is_active = 1 ORDER BY sort_order ASC, id ASC')
    .all() as ShippingZone[];

  const promotions = (
    db.prepare('SELECT * FROM promotions WHERE is_active = 1').all() as Promotion[]
  ).filter((p) => {
    if (p.starts_at && nowIso < p.starts_at) return false;
    if (p.expires_at && nowIso > p.expires_at) return false;
    return true;
  });

  const pagesMeta = db
    .prepare(
      'SELECT id, slug, title_ar, title_en, seo_title_ar, seo_title_en, seo_desc_ar, seo_desc_en, updated_at FROM pages WHERE is_published = 1'
    )
    .all();

  const payload = {
    pricesVersion,
    settings,
    categories,
    collections,
    banners,
    homeSections,
    menus,
    shippingZones,
    promotions,
    pagesMeta,
    cacheMode: redisCache.getMode(),
  };

  if (!includeDraft) {
    await redisCache.setJson('storefront:bootstrap', payload, 60);
  }
  return payload;
}

export function recordAudit(params: {
  actorId: number | null;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId: string | number;
  oldValue?: unknown;
  newValue?: unknown;
  ipHash?: string;
}) {
  db.prepare(`
    INSERT INTO audit_logs (actor_id, actor_email, action, entity_type, entity_id, old_value_json, new_value_json, ip_hash)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    params.actorId,
    params.actorEmail,
    params.action,
    params.entityType,
    String(params.entityId),
    params.oldValue !== undefined ? JSON.stringify(params.oldValue) : null,
    params.newValue !== undefined ? JSON.stringify(params.newValue) : null,
    params.ipHash ?? ''
  );
}

export function saveContentRevision(
  entityType: string,
  entityId: string | number,
  snapshot: unknown,
  changedBy: string
) {
  db.prepare(`
    INSERT INTO content_revisions (entity_type, entity_id, snapshot_json, changed_by)
    VALUES (?, ?, ?, ?)
  `).run(entityType, String(entityId), JSON.stringify(snapshot), changedBy);
}

export function createAdminNotification(params: {
  type: 'new_order' | 'low_stock' | 'security_alert';
  title_ar: string;
  title_en: string;
  message_ar: string;
  message_en: string;
}) {
  db.prepare(`
    INSERT INTO admin_notifications (type, title_ar, title_en, message_ar, message_en)
    VALUES (?, ?, ?, ?, ?)
  `).run(params.type, params.title_ar, params.title_en, params.message_ar, params.message_en);
}

export async function verifyCheckoutPayload(params: {
  items: Array<{ productId: number; qty: number; snapshotPriceUsd?: number }>;
  couponCode?: string;
  shippingZoneId?: number | null;
}) {
  const pricesVersion = await getPricesVersion();
  const ids = [...new Set(params.items.map((i) => i.productId))];
  let products: Product[] = [];
  if (ids.length > 0) {
    const placeholders = ids.map(() => '?').join(',');
    const rows = db
      .prepare(`SELECT * FROM products WHERE id IN (${placeholders})`)
      .all(...ids) as Product[];
    products = enrichProducts(rows);
  }

  let coupon: Coupon | null = null;
  if (params.couponCode && params.couponCode.trim()) {
    coupon =
      (db
        .prepare('SELECT * FROM coupons WHERE UPPER(code) = UPPER(?)')
        .get(params.couponCode.trim()) as Coupon | undefined) ?? null;
  }

  const promotions = db.prepare('SELECT * FROM promotions WHERE is_active = 1').all() as Promotion[];
  let shippingZone: ShippingZone | null = null;
  if (params.shippingZoneId) {
    shippingZone =
      (db
        .prepare('SELECT * FROM shipping_zones WHERE id = ? AND is_active = 1')
        .get(params.shippingZoneId) as ShippingZone | undefined) ?? null;
  }

  return evaluateCartOnServer({
    requestedItems: params.items,
    products,
    coupon,
    promotions,
    shippingZone,
    pricesVersion,
  });
}

export async function placeOrderTransactional(params: {
  lang: Lang;
  customerName: string;
  phone: string;
  city: string;
  address: string;
  shippingZoneId: number | null;
  couponCode?: string;
  items: Array<{ productId: number; qty: number; snapshotPriceUsd?: number }>;
  acceptPriceUpdate?: boolean;
  source?: 'whatsapp' | 'manual';
  internalNotes?: string;
  actorEmail?: string;
}) {
  const verification = await verifyCheckoutPayload({
    items: params.items,
    couponCode: params.couponCode,
    shippingZoneId: params.shippingZoneId,
  });

  if (verification.priceChanged && !params.acceptPriceUpdate) {
    return { ok: false as const, reason: 'PRICE_CHANGED' as const, verification };
  }

  if (!verification.valid) {
    return { ok: false as const, reason: 'INVALID_CART' as const, verification };
  }

  const totalDiscount = roundUsd(verification.promoDiscountUsd + verification.couponDiscountUsd);
  const orderNumber = `CHU-${new Date().getFullYear()}-${crypto.randomInt(10000, 99999)}`;
  const touchedProductIds: number[] = [];

  const runTx = db.transaction(() => {
    const phoneHash = hashLookup(params.phone);
    const phoneEnc = encryptField(params.phone.trim());
    const addressEnc = encryptField(params.address.trim());

    let customer = db
      .prepare('SELECT id, orders_count, total_spent_usd FROM customers WHERE phone_hash = ?')
      .get(phoneHash) as { id: number; orders_count: number; total_spent_usd: number } | undefined;

    if (!customer) {
      const custId = db
        .prepare(`
          INSERT INTO customers (name, phone_hash, phone_enc, city, address_enc, orders_count, total_spent_usd)
          VALUES (?, ?, ?, ?, ?, 1, ?)
        `)
        .run(
          params.customerName.trim(),
          phoneHash,
          phoneEnc,
          params.city.trim(),
          addressEnc,
          verification.grandTotalUsd
        ).lastInsertRowid as number;
      customer = { id: custId, orders_count: 1, total_spent_usd: verification.grandTotalUsd };
    } else {
      db.prepare(`
        UPDATE customers
        SET name = ?, phone_enc = ?, city = ?, address_enc = ?,
            orders_count = orders_count + 1,
            total_spent_usd = total_spent_usd + ?,
            updated_at = datetime('now')
        WHERE id = ?
      `).run(
        params.customerName.trim(),
        phoneEnc,
        params.city.trim(),
        addressEnc,
        verification.grandTotalUsd,
        customer.id
      );
    }

    const orderId = db
      .prepare(`
        INSERT INTO orders (
          order_number, customer_id, customer_name, phone_enc, city, address_enc,
          shipping_zone_id, coupon_code, subtotal_usd, discount_usd, shipping_usd, total_usd,
          status, source, internal_notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_payment', ?, ?)
      `)
      .run(
        orderNumber,
        customer.id,
        params.customerName.trim(),
        phoneEnc,
        params.city.trim(),
        addressEnc,
        params.shippingZoneId,
        verification.couponApplied?.valid ? verification.couponApplied.code : null,
        verification.subtotalUsd,
        totalDiscount,
        verification.shippingUsd,
        verification.grandTotalUsd,
        params.source ?? 'whatsapp',
        params.internalNotes ?? ''
      ).lastInsertRowid as number;

    const insertItem = db.prepare(`
      INSERT INTO order_items (order_id, product_id, sku, name_ar, name_en, qty, unit_price_usd, line_total_usd)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const decStock = db.prepare(`
      UPDATE products
      SET stock = stock - ?, sales_count = sales_count + ?, updated_at = datetime('now')
      WHERE id = ? AND stock >= ?
    `);

    for (const item of verification.items) {
      const updated = decStock.run(item.qty, item.qty, item.productId, item.qty);
      if (updated.changes === 0) {
        throw new Error(`INSUFFICIENT_STOCK:${item.productId}`);
      }
      touchedProductIds.push(item.productId);
      insertItem.run(
        orderId,
        item.productId,
        item.sku,
        item.name_ar,
        item.name_en,
        item.qty,
        item.unitPriceUsd,
        item.lineTotalUsd
      );

      const prodAfter = db
        .prepare('SELECT stock, low_stock_threshold, sku FROM products WHERE id = ?')
        .get(item.productId) as { stock: number; low_stock_threshold: number; sku: string } | undefined;
      if (prodAfter && prodAfter.stock <= prodAfter.low_stock_threshold) {
        createAdminNotification({
          type: 'low_stock',
          title_ar: 'تنبيه انخفاض المخزون',
          title_en: 'Low Stock Alert',
          message_ar: `المنتج ${prodAfter.sku} وصل إلى ${prodAfter.stock} قطعة متبقية.`,
          message_en: `SKU ${prodAfter.sku} is down to ${prodAfter.stock} units remaining.`,
        });
      }
    }

    if (verification.couponApplied?.valid) {
      db.prepare('UPDATE coupons SET used_count = used_count + 1 WHERE UPPER(code) = UPPER(?)').run(
        verification.couponApplied.code
      );
    }

    db.prepare(`
      INSERT INTO order_status_history (order_id, old_status, new_status, note, changed_by)
      VALUES (?, NULL, 'pending_payment', ?, ?)
    `).run(
      orderId,
      params.source === 'manual' ? 'Manual order created in dashboard' : 'Order submitted to WhatsApp',
      params.actorEmail ?? 'customer'
    );

    createAdminNotification({
      type: 'new_order',
      title_ar: `طلب جديد ${orderNumber}`,
      title_en: `New Order ${orderNumber}`,
      message_ar: `طلب بقيمة $${verification.grandTotalUsd.toFixed(2)} من ${params.customerName.trim()}`,
      message_en: `Order worth $${verification.grandTotalUsd.toFixed(2)} from ${params.customerName.trim()}`,
    });

    return { orderId };
  });

  const { orderId } = runTx();
  await redisCache.invalidateCatalog(touchedProductIds);

  const settings = getStoreSettingsObject(false);
  const storeName =
    params.lang === 'ar' ? settings.store_identity.name_ar : settings.store_identity.name_en;
  const waText = buildWhatsAppOrderMessage({
    lang: params.lang,
    storeName,
    orderNumber,
    customerName: params.customerName.trim(),
    phone: params.phone.trim(),
    city: params.city.trim(),
    address: params.address.trim(),
    items: verification.items,
    subtotalUsd: verification.subtotalUsd,
    discountUsd: totalDiscount,
    shippingUsd: verification.shippingUsd,
    grandTotalUsd: verification.grandTotalUsd,
    couponCode: verification.couponApplied?.valid ? verification.couponApplied.code : undefined,
  });

  return {
    ok: true as const,
    orderId,
    orderNumber,
    verification,
    whatsappUrl: buildWhatsAppLink(settings.whatsapp.phone, waText),
    whatsappMessage: waText,
  };
}

export function serializeOrderForAdmin(orderRow: Record<string, unknown>) {
  return {
    ...orderRow,
    phone: decryptField(String(orderRow.phone_enc ?? '')),
    address: decryptField(String(orderRow.address_enc ?? '')),
    phone_enc: undefined,
    address_enc: undefined,
  };
}

export function serializeCustomerForAdmin(custRow: Record<string, unknown>) {
  return {
    ...custRow,
    phone: decryptField(String(custRow.phone_enc ?? '')),
    address: decryptField(String(custRow.address_enc ?? '')),
    phone_enc: undefined,
    address_enc: undefined,
    phone_hash: undefined,
  };
}
