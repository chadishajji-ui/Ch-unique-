import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, Response, Router } from 'express';
import express from 'express';
import QRCode from 'qrcode';
import { z } from 'zod';
import { db, UPLOADS_PRIVATE_DIR, UPLOADS_PUBLIC_DIR } from './db';
import {
  bumpPricesVersion,
  createAdminNotification,
  enrichProducts,
  getPricesVersion,
  getPublicBootstrap,
  getPublicProductCached,
  getPublicProductsCached,
  getStoreSettingsObject,
  placeOrderTransactional,
  recordAudit,
  saveContentRevision,
  serializeCustomerForAdmin,
  serializeOrderForAdmin,
  verifyCheckoutPayload,
} from './dataService';
import { redisCache } from './redis';
import { DEFAULT_ROLE_PERMISSIONS } from './seed';
import {
  buildOtpAuthUri,
  checkRateLimit,
  detectImageMime,
  encryptField,
  decryptField,
  generateRecoveryCodes,
  generateTotpSecret,
  getClientIp,
  hashIp,
  hashLookup,
  hashPassword,
  isSafeUrl,
  sanitizeRichHtml,
  signJwt,
  signMediaUrl,
  verifyJwt,
  verifyMediaSignature,
  verifyPassword,
  verifyTotpCode,
  verifyTurnstileToken,
} from './security';
import type {
  AdminRole,
  AdminSection,
  CmsPage,
  Lang,
  OrderStatus,
  PermissionLevel,
  Product,
  RolePermissions,
} from '../src/shared/types';
import { getEffectiveUnitPrice, roundUsd } from '../src/shared/pricing';

interface AuthUser {
  id: number;
  email: string;
  name: string;
  role: AdminRole;
  permissions: RolePermissions;
  sid: string;
}

interface AuthedRequest extends Request {
  adminUser?: AuthUser;
}

const PERM_RANK: Record<PermissionLevel, number> = {
  none: 0,
  view: 1,
  edit: 2,
  delete: 3,
};

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const token = header.slice(7).trim();
  const payload = verifyJwt(token, 'access');
  if (!payload) {
    res.status(401).json({ error: 'Invalid or expired session' });
    return;
  }
  const session = db
    .prepare('SELECT revoked, expires_at FROM sessions WHERE id = ? AND user_id = ?')
    .get(payload.sid, payload.sub) as { revoked: number; expires_at: string } | undefined;
  if (!session || session.revoked === 1 || Date.parse(session.expires_at) < Date.now()) {
    res.status(401).json({ error: 'Session revoked or expired' });
    return;
  }
  const userRow = db
    .prepare('SELECT id, email, name, role, permissions_json, is_active FROM users WHERE id = ?')
    .get(payload.sub) as
    | {
        id: number;
        email: string;
        name: string;
        role: AdminRole;
        permissions_json: string;
        is_active: number;
      }
    | undefined;
  if (!userRow || userRow.is_active !== 1) {
    res.status(403).json({ error: 'Account disabled' });
    return;
  }
  let permissions = DEFAULT_ROLE_PERMISSIONS[userRow.role];
  try {
    permissions = { ...permissions, ...JSON.parse(userRow.permissions_json) };
  } catch {
    // keep defaults
  }
  req.adminUser = {
    id: userRow.id,
    email: userRow.email,
    name: userRow.name,
    role: userRow.role,
    permissions,
    sid: payload.sid,
  };
  next();
}

function requirePermission(section: AdminSection, minLevel: PermissionLevel) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const user = req.adminUser;
    if (!user) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const level = user.permissions[section] ?? 'none';
    if (PERM_RANK[level] < PERM_RANK[minLevel]) {
      res.status(403).json({ error: 'Insufficient permissions' });
      return;
    }
    next();
  };
}

function verifySensitiveConfirmation(req: AuthedRequest, res: Response): boolean {
  const user = req.adminUser;
  if (!user) {
    res.status(401).json({ error: 'Unauthorized' });
    return false;
  }
  const reauthCode = String(
    req.headers['x-reauth-code'] || (req.body as Record<string, unknown>)?.reauthCode || ''
  ).trim();
  const reauthPassword = String(
    req.headers['x-reauth-password'] || (req.body as Record<string, unknown>)?.reauthPassword || ''
  );

  if (!reauthCode && !reauthPassword) {
    res.status(428).json({
      error: 'Sensitive action requires password or 2FA confirmation',
      code: 'REAUTH_REQUIRED',
    });
    return false;
  }

  const row = db
    .prepare('SELECT password_hash, totp_secret_enc FROM users WHERE id = ?')
    .get(user.id) as { password_hash: string; totp_secret_enc: string } | undefined;
  if (!row) {
    res.status(401).json({ error: 'Account not found' });
    return false;
  }

  if (reauthCode) {
    const secret = decryptField(row.totp_secret_enc);
    if (verifyTotpCode(secret, reauthCode)) return true;
  }
  if (reauthPassword && verifyPassword(reauthPassword, row.password_hash)) {
    return true;
  }
  res.status(403).json({ error: 'Invalid confirmation credential', code: 'REAUTH_FAILED' });
  return false;
}

function verifyCsrfOrigin(req: Request): boolean {
  if (req.headers['x-requested-with'] === 'ChUniqueApp') return true;
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

function setRefreshCookie(req: Request, res: Response, token: string) {
  const isHttps =
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    process.env.NODE_ENV === 'production';
  res.cookie('ch_refresh', token, {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    partitioned: isHttps,
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/api/auth',
  });
}

function clearRefreshCookie(req: Request, res: Response) {
  const isHttps =
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    process.env.NODE_ENV === 'production';
  res.clearCookie('ch_refresh', {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    partitioned: isHttps,
    path: '/api/auth',
  });
}

function issueAuthSession(req: Request, res: Response, user: { id: number; email: string; role: AdminRole }) {
  const sid = crypto.randomUUID();
  const refreshToken = signJwt({ sub: user.id, email: user.email, role: user.role, sid, type: 'refresh' }, 7 * 24 * 3600);
  const accessToken = signJwt({ sub: user.id, email: user.email, role: user.role, sid, type: 'access' }, 15 * 60);
  const expiresAt = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();

  db.prepare(`
    INSERT INTO sessions (id, user_id, refresh_token_hash, expires_at, revoked, user_agent, ip_hash)
    VALUES (?, ?, ?, ?, 0, ?, ?)
  `).run(
    sid,
    user.id,
    hashLookup(refreshToken),
    expiresAt,
    String(req.headers['user-agent'] ?? '').slice(0, 200),
    hashIp(req)
  );

  setRefreshCookie(req, res, refreshToken);
  return { accessToken, sid };
}

function safeSlug(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9\u0600-\u06ff-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80) || `item-${Date.now()}`
  );
}

function csvEscape(val: unknown): string {
  const str = String(val ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function createApiRouter(): Router {
  const router = express.Router();

  // ---------------- PUBLIC ROUTES ----------------

  router.get('/public/prices-version', async (_req, res) => {
    const pricesVersion = await getPricesVersion();
    res.setHeader('Cache-Control', 'no-store');
    res.json({ pricesVersion, cacheMode: redisCache.getMode() });
  });

  router.get('/public/bootstrap', async (req: AuthedRequest, res) => {
    let includeDraft = false;
    if (req.query.previewDraft === '1' && req.headers.authorization?.startsWith('Bearer ')) {
      const payload = verifyJwt(req.headers.authorization.slice(7).trim(), 'access');
      if (payload) includeDraft = true;
    }
    const data = await getPublicBootstrap(includeDraft);
    res.setHeader('Cache-Control', 'no-store');
    res.json(data);
  });

  router.get('/public/products', async (req, res) => {
    const lang: Lang = req.query.lang === 'en' ? 'en' : 'ar';
    const pricesVersion = await getPricesVersion();
    let products = await getPublicProductsCached(lang);

    const categoryId = Number(req.query.categoryId);
    if (Number.isInteger(categoryId) && categoryId > 0) {
      // Include subcategories recursively
      const allCats = db.prepare('SELECT id, parent_id FROM categories').all() as Array<{
        id: number;
        parent_id: number | null;
      }>;
      const targetIds = new Set<number>([categoryId]);
      let added = true;
      while (added) {
        added = false;
        for (const c of allCats) {
          if (c.parent_id && targetIds.has(c.parent_id) && !targetIds.has(c.id)) {
            targetIds.add(c.id);
            added = true;
          }
        }
      }
      products = products.filter((p) => (p.category_ids ?? []).some((cid) => targetIds.has(cid)));
    }

    const collectionId = Number(req.query.collectionId);
    if (Number.isInteger(collectionId) && collectionId > 0) {
      products = products.filter((p) => (p.collection_ids ?? []).includes(collectionId));
    }

    const search = String(req.query.search ?? '').trim().toLowerCase();
    if (search) {
      products = products.filter(
        (p) =>
          p.name_ar.toLowerCase().includes(search) ||
          p.name_en.toLowerCase().includes(search) ||
          p.sku.toLowerCase().includes(search) ||
          p.tags.toLowerCase().includes(search)
      );
    }

    const minPrice = Number(req.query.minPrice);
    if (Number.isFinite(minPrice) && minPrice > 0) {
      products = products.filter((p) => getEffectiveUnitPrice(p).unitPrice >= minPrice);
    }
    const maxPrice = Number(req.query.maxPrice);
    if (Number.isFinite(maxPrice) && maxPrice > 0) {
      products = products.filter((p) => getEffectiveUnitPrice(p).unitPrice <= maxPrice);
    }

    if (req.query.featured === '1') {
      products = products.filter((p) => p.is_featured === 1);
    }

    const sort = String(req.query.sort ?? 'newest');
    if (sort === 'bestselling') {
      products = [...products].sort((a, b) => b.sales_count - a.sales_count);
    } else if (sort === 'price_asc') {
      products = [...products].sort(
        (a, b) => getEffectiveUnitPrice(a).unitPrice - getEffectiveUnitPrice(b).unitPrice
      );
    } else if (sort === 'price_desc') {
      products = [...products].sort(
        (a, b) => getEffectiveUnitPrice(b).unitPrice - getEffectiveUnitPrice(a).unitPrice
      );
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json({ pricesVersion, products });
  });

  router.get('/public/products/:idOrSlug', async (req, res) => {
    const pricesVersion = await getPricesVersion();
    const product = await getPublicProductCached(String(req.params.idOrSlug));
    if (!product) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ pricesVersion, product });
  });

  router.get('/public/pages/:slug', (req, res) => {
    const page = db
      .prepare('SELECT * FROM pages WHERE slug = ? AND is_published = 1')
      .get(String(req.params.slug)) as CmsPage | undefined;
    if (!page) {
      res.status(404).json({ error: 'Page not found' });
      return;
    }
    if (page.scheduled_publish_at && Date.parse(page.scheduled_publish_at) > Date.now()) {
      res.status(404).json({ error: 'Page not published yet' });
      return;
    }
    res.json({ page });
  });

  const checkoutVerifySchema = z.object({
    items: z
      .array(
        z.object({
          productId: z.number().int().positive(),
          qty: z.number().int().min(1).max(99),
          snapshotPriceUsd: z.number().nonnegative().optional(),
        })
      )
      .min(1),
    couponCode: z.string().max(40).optional(),
    shippingZoneId: z.number().int().positive().nullable().optional(),
  });

  router.post('/public/checkout/verify', async (req, res) => {
    const parsed = checkoutVerifySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid cart payload' });
      return;
    }
    const result = await verifyCheckoutPayload(parsed.data);
    res.json(result);
  });

  const createOrderSchema = z.object({
    lang: z.enum(['ar', 'en']).default('ar'),
    customerName: z.string().trim().min(2).max(120),
    phone: z.string().trim().min(6).max(30),
    city: z.string().trim().min(2).max(80),
    address: z.string().trim().min(4).max(300),
    shippingZoneId: z.number().int().positive().nullable(),
    couponCode: z.string().max(40).optional(),
    acceptPriceUpdate: z.boolean().optional(),
    turnstileToken: z.string().optional(),
    items: z
      .array(
        z.object({
          productId: z.number().int().positive(),
          qty: z.number().int().min(1).max(99),
          snapshotPriceUsd: z.number().nonnegative().optional(),
        })
      )
      .min(1),
  });

  router.post('/public/orders', async (req, res) => {
    const ip = getClientIp(req);
    if (!checkRateLimit(`order:${ip}`, 10, 5 * 60 * 1000)) {
      res.status(429).json({ error: 'Too many order attempts. Please wait a few minutes.' });
      return;
    }
    const parsed = createOrderSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please complete all required delivery fields.' });
      return;
    }
    const humanOk = await verifyTurnstileToken(parsed.data.turnstileToken, ip);
    if (!humanOk) {
      res.status(403).json({ error: 'Human verification failed' });
      return;
    }

    try {
      const outcome = await placeOrderTransactional({
        lang: parsed.data.lang,
        customerName: parsed.data.customerName,
        phone: parsed.data.phone,
        city: parsed.data.city,
        address: parsed.data.address,
        shippingZoneId: parsed.data.shippingZoneId,
        couponCode: parsed.data.couponCode,
        items: parsed.data.items,
        acceptPriceUpdate: parsed.data.acceptPriceUpdate,
        source: 'whatsapp',
      });

      if (!outcome.ok) {
        const status = outcome.reason === 'PRICE_CHANGED' ? 409 : 400;
        res.status(status).json(outcome);
        return;
      }

      res.status(201).json(outcome);
    } catch {
      res.status(409).json({ error: 'Unable to reserve requested stock. Please refresh your cart.' });
    }
  });

  const contactSchema = z.object({
    name: z.string().trim().min(2).max(100),
    email: z.string().trim().email().max(120),
    phone: z.string().trim().max(30).optional().default(''),
    message: z.string().trim().min(5).max(1500),
    turnstileToken: z.string().optional(),
  });

  router.post('/public/contact', async (req, res) => {
    const ip = getClientIp(req);
    if (!checkRateLimit(`contact:${ip}`, 5, 10 * 60 * 1000)) {
      res.status(429).json({ error: 'Too many messages sent. Please try again later.' });
      return;
    }
    const parsed = contactSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid inquiry details' });
      return;
    }
    const humanOk = await verifyTurnstileToken(parsed.data.turnstileToken, ip);
    if (!humanOk) {
      res.status(403).json({ error: 'Verification failed' });
      return;
    }

    db.prepare(
      'INSERT INTO contact_inquiries (name, email, phone_enc, message) VALUES (?, ?, ?, ?)'
    ).run(
      parsed.data.name,
      parsed.data.email,
      encryptField(parsed.data.phone),
      parsed.data.message
    );

    createAdminNotification({
      type: 'new_order',
      title_ar: 'استفسار عميل جديد',
      title_en: 'New Customer Inquiry',
      message_ar: `رسالة جديدة من ${parsed.data.name}`,
      message_en: `New inquiry received from ${parsed.data.name}`,
    });

    res.status(201).json({ ok: true });
  });

  // Media serving (public & signed private)
  router.get('/media/public/:filename', (req, res) => {
    const safeName = path.basename(String(req.params.filename));
    const resolved = path.resolve(UPLOADS_PUBLIC_DIR, safeName);
    if (!resolved.startsWith(UPLOADS_PUBLIC_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).end();
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(resolved);
  });

  router.get('/media/private/:filename', (req, res) => {
    const safeName = path.basename(String(req.params.filename));
    const exp = String(req.query.exp ?? '');
    const sig = String(req.query.sig ?? '');
    if (!verifyMediaSignature(safeName, exp, sig)) {
      res.status(403).json({ error: 'Invalid or expired media signature' });
      return;
    }
    const resolved = path.resolve(UPLOADS_PRIVATE_DIR, safeName);
    if (!resolved.startsWith(UPLOADS_PRIVATE_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).end();
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.sendFile(resolved);
  });

  // ---------------- AUTH & MANDATORY 2FA ROUTES ----------------

  router.get('/auth/status', (_req, res) => {
    const countRow = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
    res.json({
      needsBootstrap: countRow.cnt === 0,
      turnstileSiteKey: process.env.VITE_TURNSTILE_SITE_KEY || '',
    });
  });

  router.post('/auth/bootstrap/prepare', async (req, res) => {
    const countRow = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
    if (countRow.cnt > 0) {
      res.status(409).json({ error: 'Admin account already initialized' });
      return;
    }
    const parsed = z
      .object({
        name: z.string().trim().min(2).max(80),
        email: z.string().trim().email().max(120),
        password: z.string().min(8).max(120),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide valid name, email, and password (min 8 chars)' });
      return;
    }

    const totpSecret = generateTotpSecret();
    const otpauthUri = buildOtpAuthUri(parsed.data.email, totpSecret, 'Ch Unique Admin');
    const qrDataUrl = await QRCode.toDataURL(otpauthUri, { width: 220, margin: 1 });
    const recovery = generateRecoveryCodes();

    const setupToken = signJwt(
      {
        sub: 0,
        email: parsed.data.email.toLowerCase(),
        role: JSON.stringify({
          name: parsed.data.name,
          passwordHash: hashPassword(parsed.data.password),
          totpSecret,
          recoveryHashed: recovery.hashed,
        }),
        sid: 'bootstrap',
        type: 'access',
      },
      600
    );

    res.json({
      setupToken,
      totpSecret,
      qrDataUrl,
      recoveryCodes: recovery.plain,
    });
  });

  router.post('/auth/bootstrap/complete', (req, res) => {
    const countRow = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
    if (countRow.cnt > 0) {
      res.status(409).json({ error: 'Admin account already initialized' });
      return;
    }
    const parsed = z
      .object({
        setupToken: z.string().min(10),
        totpCode: z.string().trim().min(6).max(12),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Verification code required' });
      return;
    }
    const claims = verifyJwt(parsed.data.setupToken, 'access');
    if (!claims || claims.sid !== 'bootstrap') {
      res.status(400).json({ error: 'Setup session expired. Please restart setup.' });
      return;
    }
    const payloadData = JSON.parse(claims.role) as {
      name: string;
      passwordHash: string;
      totpSecret: string;
      recoveryHashed: string[];
    };

    const codeValid =
      verifyTotpCode(payloadData.totpSecret, parsed.data.totpCode) ||
      payloadData.recoveryHashed.includes(hashLookup(parsed.data.totpCode));

    if (!codeValid) {
      res.status(400).json({ error: 'Invalid 2FA verification code' });
      return;
    }

    const userId = db
      .prepare(`
        INSERT INTO users (email, name, password_hash, role, permissions_json, totp_secret_enc, totp_enabled, recovery_codes_hash, is_active)
        VALUES (?, ?, ?, 'manager', ?, ?, 1, ?, 1)
      `)
      .run(
        claims.email,
        payloadData.name,
        payloadData.passwordHash,
        JSON.stringify(DEFAULT_ROLE_PERMISSIONS.manager),
        encryptField(payloadData.totpSecret),
        JSON.stringify(payloadData.recoveryHashed)
      ).lastInsertRowid as number;

    const { accessToken } = issueAuthSession(req, res, {
      id: userId,
      email: claims.email,
      role: 'manager',
    });

    recordAudit({
      actorId: userId,
      actorEmail: claims.email,
      action: 'ADMIN_BOOTSTRAP',
      entityType: 'user',
      entityId: userId,
      ipHash: hashIp(req),
    });

    res.status(201).json({
      accessToken,
      user: {
        id: userId,
        email: claims.email,
        name: payloadData.name,
        role: 'manager',
        permissions: DEFAULT_ROLE_PERMISSIONS.manager,
      },
    });
  });

  router.post('/auth/login', async (req, res) => {
    const ip = getClientIp(req);
    if (!checkRateLimit(`login:${ip}`, 10, 15 * 60 * 1000)) {
      createAdminNotification({
        type: 'security_alert',
        title_ar: 'تنبيه أمني: محاولات دخول متكررة',
        title_en: 'Security Alert: Rate-limited Login',
        message_ar: 'تم رصد محاولات تسجيل دخول متكررة وحظرها مؤقتاً.',
        message_en: 'Repeated failed login attempts detected and rate-limited.',
      });
      res.status(429).json({ error: 'Too many login attempts. Try again later.' });
      return;
    }

    const parsed = z
      .object({
        email: z.string().trim().email(),
        password: z.string().min(1),
        totpCode: z.string().trim().min(6).max(20),
        turnstileToken: z.string().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Email, password, and 2FA code are required' });
      return;
    }

    const humanOk = await verifyTurnstileToken(parsed.data.turnstileToken, ip);
    if (!humanOk) {
      res.status(403).json({ error: 'Turnstile verification failed' });
      return;
    }

    const user = db
      .prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?)')
      .get(parsed.data.email) as
      | {
          id: number;
          email: string;
          name: string;
          password_hash: string;
          role: AdminRole;
          permissions_json: string;
          totp_secret_enc: string;
          recovery_codes_hash: string;
          is_active: number;
          failed_attempts: number;
          locked_until: string | null;
        }
      | undefined;

    if (!user || user.is_active !== 1) {
      res.status(401).json({ error: 'Invalid credentials' });
      return;
    }

    if (user.locked_until && Date.parse(user.locked_until) > Date.now()) {
      res.status(423).json({ error: 'Account temporarily locked due to failed attempts' });
      return;
    }

    const envOverride = process.env.ADMIN_BOOTSTRAP_PASSWORD?.trim();
    const passOk =
      verifyPassword(parsed.data.password, user.password_hash) ||
      (user.role === 'manager' && Boolean(envOverride && parsed.data.password === envOverride));

    if (!passOk) {
      const nextFails = user.failed_attempts + 1;
      const lockUntil =
        nextFails >= 5 ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : null;
      db.prepare('UPDATE users SET failed_attempts = ?, locked_until = ? WHERE id = ?').run(
        nextFails,
        lockUntil,
        user.id
      );
      if (nextFails >= 3) {
        createAdminNotification({
          type: 'security_alert',
          title_ar: 'تنبيه محاولات دخول فاشلة',
          title_en: 'Failed Admin Login Attempts',
          message_ar: `تم تسجيل ${nextFails} محاولات دخول فاشلة للحساب ${user.email}`,
          message_en: `${nextFails} failed login attempts recorded for ${user.email}`,
        });
      }
      res.status(401).json({ error: 'Invalid credentials' });
      return;
    }

    const secret = decryptField(user.totp_secret_enc);
    let twoFactorOk = verifyTotpCode(secret, parsed.data.totpCode);
    if (!twoFactorOk) {
      const recoveryList = JSON.parse(user.recovery_codes_hash || '[]') as string[];
      const codeHash = hashLookup(parsed.data.totpCode);
      const idx = recoveryList.indexOf(codeHash);
      if (idx !== -1) {
        twoFactorOk = true;
        recoveryList.splice(idx, 1);
        db.prepare('UPDATE users SET recovery_codes_hash = ? WHERE id = ?').run(
          JSON.stringify(recoveryList),
          user.id
        );
      }
    }

    if (!twoFactorOk) {
      res.status(401).json({ error: 'Invalid 2FA verification code' });
      return;
    }

    db.prepare('UPDATE users SET failed_attempts = 0, locked_until = NULL WHERE id = ?').run(user.id);
    const { accessToken } = issueAuthSession(req, res, {
      id: user.id,
      email: user.email,
      role: user.role,
    });

    recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: 'LOGIN',
      entityType: 'session',
      entityId: user.id,
      ipHash: hashIp(req),
    });

    let permissions = DEFAULT_ROLE_PERMISSIONS[user.role];
    try {
      permissions = { ...permissions, ...JSON.parse(user.permissions_json) };
    } catch {
      // keep default
    }

    res.json({
      accessToken,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        permissions,
      },
    });
  });

  router.post('/auth/refresh', (req, res) => {
    if (!verifyCsrfOrigin(req)) {
      res.status(403).json({ error: 'CSRF origin check failed' });
      return;
    }
    const refreshToken = req.cookies?.ch_refresh as string | undefined;
    if (!refreshToken) {
      res.status(401).json({ error: 'No refresh session' });
      return;
    }
    const payload = verifyJwt(refreshToken, 'refresh');
    if (!payload) {
      clearRefreshCookie(req, res);
      res.status(401).json({ error: 'Invalid refresh token' });
      return;
    }
    const session = db
      .prepare('SELECT revoked, expires_at, refresh_token_hash FROM sessions WHERE id = ? AND user_id = ?')
      .get(payload.sid, payload.sub) as
      | { revoked: number; expires_at: string; refresh_token_hash: string }
      | undefined;

    if (
      !session ||
      session.revoked === 1 ||
      Date.parse(session.expires_at) < Date.now() ||
      session.refresh_token_hash !== hashLookup(refreshToken)
    ) {
      clearRefreshCookie(req, res);
      res.status(401).json({ error: 'Session expired or revoked' });
      return;
    }

    const user = db
      .prepare('SELECT id, email, name, role, permissions_json, is_active FROM users WHERE id = ?')
      .get(payload.sub) as
      | {
          id: number;
          email: string;
          name: string;
          role: AdminRole;
          permissions_json: string;
          is_active: number;
        }
      | undefined;

    if (!user || user.is_active !== 1) {
      res.status(403).json({ error: 'Account disabled' });
      return;
    }

    const accessToken = signJwt(
      { sub: user.id, email: user.email, role: user.role, sid: payload.sid, type: 'access' },
      15 * 60
    );
    let permissions = DEFAULT_ROLE_PERMISSIONS[user.role];
    try {
      permissions = { ...permissions, ...JSON.parse(user.permissions_json) };
    } catch {
      // keep default
    }

    res.json({
      accessToken,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        permissions,
      },
    });
  });

  router.post('/auth/logout', (req, res) => {
    if (!verifyCsrfOrigin(req)) {
      res.status(403).json({ error: 'CSRF origin check failed' });
      return;
    }
    const refreshToken = req.cookies?.ch_refresh as string | undefined;
    if (refreshToken) {
      const payload = verifyJwt(refreshToken, 'refresh');
      if (payload) {
        db.prepare('UPDATE sessions SET revoked = 1 WHERE id = ?').run(payload.sid);
      }
    }
    clearRefreshCookie(req, res);
    res.json({ ok: true });
  });

  router.get('/auth/me', requireAuth, (req: AuthedRequest, res) => {
    res.json({ user: req.adminUser });
  });

  // ---------------- ADMIN ROUTES ----------------

  router.get('/admin/overview', requireAuth, requirePermission('reports', 'view'), async (_req, res) => {
    const stats = db
      .prepare(`
        SELECT
          COUNT(*) as totalOrders,
          COALESCE(SUM(CASE WHEN status != 'cancelled' THEN total_usd ELSE 0 END), 0) as totalRevenueUsd,
          COALESCE(SUM(CASE WHEN status = 'pending_payment' THEN 1 ELSE 0 END), 0) as pendingPaymentCount,
          COALESCE(SUM(CASE WHEN status IN ('paid','preparing') THEN 1 ELSE 0 END), 0) as activeFulfillmentCount
        FROM orders
      `)
      .get() as Record<string, number>;

    const lowStockProducts = db
      .prepare(
        'SELECT id, sku, name_ar, name_en, stock, low_stock_threshold FROM products WHERE is_archived = 0 AND stock <= low_stock_threshold ORDER BY stock ASC'
      )
      .all();

    const bestSellers = db
      .prepare(
        'SELECT id, sku, name_ar, name_en, price_usd, sales_count, stock FROM products WHERE is_archived = 0 ORDER BY sales_count DESC LIMIT 6'
      )
      .all();

    const notifications = db
      .prepare('SELECT * FROM admin_notifications ORDER BY created_at DESC, id DESC LIMIT 20')
      .all();

    const pricesVersion = await getPricesVersion();
    res.json({
      stats,
      lowStockProducts,
      bestSellers,
      notifications,
      pricesVersion,
      cacheMode: redisCache.getMode(),
    });
  });

  router.post('/admin/notifications/read', requireAuth, (_req, res) => {
    db.prepare('UPDATE admin_notifications SET is_read = 1').run();
    res.json({ ok: true });
  });

  // Secure Media Upload (Magic bytes + max 5MB + random filename)
  router.post('/admin/upload', requireAuth, requirePermission('products', 'edit'), (req, res) => {
    const parsed = z
      .object({
        dataBase64: z.string().min(10),
        isPrivate: z.boolean().optional().default(false),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid upload payload' });
      return;
    }

    const base64Clean = parsed.data.dataBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
    const buffer = Buffer.from(base64Clean, 'base64');
    if (buffer.length > 5 * 1024 * 1024) {
      res.status(413).json({ error: 'Image exceeds 5MB limit' });
      return;
    }

    const detected = detectImageMime(buffer);
    if (!detected) {
      res.status(400).json({ error: 'Unsupported or invalid image file (magic bytes mismatch)' });
      return;
    }

    const filename = `${crypto.randomUUID()}.${detected.ext}`;
    const targetDir = parsed.data.isPrivate ? UPLOADS_PRIVATE_DIR : UPLOADS_PUBLIC_DIR;
    const resolved = path.resolve(targetDir, filename);
    if (!resolved.startsWith(targetDir + path.sep)) {
      res.status(400).json({ error: 'Invalid file path' });
      return;
    }
    fs.writeFileSync(resolved, buffer);

    const url = parsed.data.isPrivate
      ? signMediaUrl(filename, 3600)
      : `/api/media/public/${encodeURIComponent(filename)}`;

    res.status(201).json({ url, filename, mime: detected.mime, isPrivate: parsed.data.isPrivate });
  });

  // Products Admin
  router.get('/admin/products', requireAuth, requirePermission('products', 'view'), (_req, res) => {
    const rows = db.prepare('SELECT * FROM products ORDER BY is_archived ASC, id DESC').all() as Product[];
    res.json({ products: enrichProducts(rows) });
  });

  const productInputSchema = z.object({
    sku: z.string().trim().min(2).max(40),
    slug: z.string().trim().max(90).optional(),
    name_ar: z.string().trim().min(1).max(180),
    name_en: z.string().trim().min(1).max(180),
    desc_ar: z.string().max(5000).default(''),
    desc_en: z.string().max(5000).default(''),
    price_usd: z.number().positive().max(1000000),
    discount_price_usd: z.number().nonnegative().nullable().optional(),
    discount_start_at: z.string().nullable().optional(),
    discount_end_at: z.string().nullable().optional(),
    stock: z.number().int().min(0).max(100000),
    low_stock_threshold: z.number().int().min(0).max(1000).default(3),
    dimensions: z.string().max(120).default(''),
    weight: z.string().max(60).default(''),
    tags: z.string().max(300).default(''),
    is_visible: z.number().int().min(0).max(1).default(1),
    is_featured: z.number().int().min(0).max(1).default(0),
    instantApply: z.boolean().optional().default(true),
    images: z
      .array(
        z.object({
          url: z.string().refine(isSafeUrl, 'Unsafe image URL'),
          alt_ar: z.string().max(180).default(''),
          alt_en: z.string().max(180).default(''),
        })
      )
      .default([]),
    category_ids: z.array(z.number().int().positive()).default([]),
    collection_ids: z.array(z.number().int().positive()).default([]),
  });

  router.post(
    '/admin/products',
    requireAuth,
    requirePermission('products', 'edit'),
    async (req: AuthedRequest, res) => {
      const parsed = productInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid product fields', details: parsed.error.flatten() });
        return;
      }
      const d = parsed.data;
      const slug = safeSlug(d.slug || d.name_en || d.sku);
      try {
        const productId = db.transaction(() => {
          const id = db
            .prepare(`
              INSERT INTO products (
                slug, sku, name_ar, name_en, desc_ar, desc_en,
                price_usd, discount_price_usd, discount_start_at, discount_end_at,
                stock, low_stock_threshold, dimensions, weight, tags, is_visible, is_featured
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `)
            .run(
              `${slug}-${crypto.randomInt(10, 99)}`,
              d.sku,
              d.name_ar,
              d.name_en,
              d.desc_ar,
              d.desc_en,
              roundUsd(d.price_usd),
              d.discount_price_usd ?? null,
              d.discount_start_at ?? null,
              d.discount_end_at ?? null,
              d.stock,
              d.low_stock_threshold,
              d.dimensions,
              d.weight,
              d.tags,
              d.is_visible,
              d.is_featured
            ).lastInsertRowid as number;

          const insImg = db.prepare(
            'INSERT INTO product_images (product_id, url, alt_ar, alt_en, sort_order) VALUES (?, ?, ?, ?, ?)'
          );
          d.images.forEach((img, idx) => insImg.run(id, img.url, img.alt_ar, img.alt_en, idx));

          const insCat = db.prepare('INSERT INTO product_categories (product_id, category_id) VALUES (?, ?)');
          for (const cid of d.category_ids) insCat.run(id, cid);

          const insCol = db.prepare('INSERT INTO collection_products (collection_id, product_id) VALUES (?, ?)');
          for (const colId of d.collection_ids) insCol.run(colId, id);

          db.prepare(
            'INSERT INTO price_history (product_id, old_price_usd, new_price_usd, old_discount_usd, new_discount_usd, reason, changed_by) VALUES (?, ?, ?, NULL, ?, ?, ?)'
          ).run(id, d.price_usd, d.price_usd, d.discount_price_usd ?? null, 'initial_create', req.adminUser!.email);

          return id;
        })();

        const pricesVersion = await bumpPricesVersion([productId]);
        recordAudit({
          actorId: req.adminUser!.id,
          actorEmail: req.adminUser!.email,
          action: 'CREATE_PRODUCT',
          entityType: 'product',
          entityId: productId,
          newValue: { sku: d.sku, price_usd: d.price_usd },
          ipHash: hashIp(req),
        });

        res.status(201).json({ id: productId, pricesVersion });
      } catch {
        res.status(409).json({ error: 'Duplicate SKU or slug' });
      }
    }
  );

  router.patch(
    '/admin/products/:id',
    requireAuth,
    requirePermission('products', 'edit'),
    async (req: AuthedRequest, res) => {
      const id = Number(req.params.id);
      const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(id) as Product | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Product not found' });
        return;
      }

      const parsed = productInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid product data' });
        return;
      }
      const d = parsed.data;
      const priceChanged =
        Math.abs(existing.price_usd - roundUsd(d.price_usd)) >= 0.01 ||
        existing.discount_price_usd !== (d.discount_price_usd ?? null);

      if (priceChanged && !verifySensitiveConfirmation(req, res)) {
        return;
      }

      saveContentRevision('product', id, existing, req.adminUser!.email);

      db.transaction(() => {
        db.prepare(`
          UPDATE products SET
            sku = ?, name_ar = ?, name_en = ?, desc_ar = ?, desc_en = ?,
            price_usd = ?, discount_price_usd = ?, discount_start_at = ?, discount_end_at = ?,
            stock = ?, low_stock_threshold = ?, dimensions = ?, weight = ?, tags = ?,
            is_visible = ?, is_featured = ?, updated_at = datetime('now')
          WHERE id = ?
        `).run(
          d.sku,
          d.name_ar,
          d.name_en,
          d.desc_ar,
          d.desc_en,
          roundUsd(d.price_usd),
          d.discount_price_usd ?? null,
          d.discount_start_at ?? null,
          d.discount_end_at ?? null,
          d.stock,
          d.low_stock_threshold,
          d.dimensions,
          d.weight,
          d.tags,
          d.is_visible,
          d.is_featured,
          id
        );

        db.prepare('DELETE FROM product_images WHERE product_id = ?').run(id);
        const insImg = db.prepare(
          'INSERT INTO product_images (product_id, url, alt_ar, alt_en, sort_order) VALUES (?, ?, ?, ?, ?)'
        );
        d.images.forEach((img, idx) => insImg.run(id, img.url, img.alt_ar, img.alt_en, idx));

        db.prepare('DELETE FROM product_categories WHERE product_id = ?').run(id);
        const insCat = db.prepare('INSERT INTO product_categories (product_id, category_id) VALUES (?, ?)');
        for (const cid of d.category_ids) insCat.run(id, cid);

        db.prepare('DELETE FROM collection_products WHERE product_id = ?').run(id);
        const insCol = db.prepare('INSERT INTO collection_products (collection_id, product_id) VALUES (?, ?)');
        for (const colId of d.collection_ids) insCol.run(colId, id);

        if (priceChanged) {
          db.prepare(
            'INSERT INTO price_history (product_id, old_price_usd, new_price_usd, old_discount_usd, new_discount_usd, reason, changed_by) VALUES (?, ?, ?, ?, ?, ?, ?)'
          ).run(
            id,
            existing.price_usd,
            roundUsd(d.price_usd),
            existing.discount_price_usd,
            d.discount_price_usd ?? null,
            d.instantApply ? 'instant_apply' : 'update',
            req.adminUser!.email
          );
        }
      })();

      const pricesVersion = d.instantApply
        ? await bumpPricesVersion([id])
        : (await redisCache.invalidateCatalog([id]), await getPricesVersion());

      recordAudit({
        actorId: req.adminUser!.id,
        actorEmail: req.adminUser!.email,
        action: 'UPDATE_PRODUCT',
        entityType: 'product',
        entityId: id,
        oldValue: { price_usd: existing.price_usd, stock: existing.stock },
        newValue: { price_usd: d.price_usd, stock: d.stock, instantApply: d.instantApply },
        ipHash: hashIp(req),
      });

      res.json({ ok: true, pricesVersion });
    }
  );

  router.get('/admin/products/:id/price-history', requireAuth, requirePermission('products', 'view'), (req, res) => {
    const rows = db
      .prepare('SELECT * FROM price_history WHERE product_id = ? ORDER BY created_at DESC, id DESC')
      .all(Number(req.params.id));
    res.json({ history: rows });
  });

  router.post('/admin/products/:id/duplicate', requireAuth, requirePermission('products', 'edit'), async (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const [orig] = enrichProducts(
      db.prepare('SELECT * FROM products WHERE id = ?').all(id) as Product[]
    );
    if (!orig) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }
    const newSku = `${orig.sku}-COPY-${crypto.randomInt(10, 99)}`;
    const newSlug = `${orig.slug}-copy-${crypto.randomInt(100, 999)}`;
    const newId = db.transaction(() => {
      const createdId = db
        .prepare(`
          INSERT INTO products (
            slug, sku, name_ar, name_en, desc_ar, desc_en, price_usd, discount_price_usd,
            stock, low_stock_threshold, dimensions, weight, tags, is_visible, is_featured
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0)
        `)
        .run(
          newSlug,
          newSku,
          `${orig.name_ar} (نسخة)`,
          `${orig.name_en} (Copy)`,
          orig.desc_ar,
          orig.desc_en,
          orig.price_usd,
          orig.discount_price_usd,
          orig.stock,
          orig.low_stock_threshold,
          orig.dimensions,
          orig.weight,
          orig.tags
        ).lastInsertRowid as number;
      const insImg = db.prepare(
        'INSERT INTO product_images (product_id, url, alt_ar, alt_en, sort_order) VALUES (?, ?, ?, ?, ?)'
      );
      (orig.images ?? []).forEach((img, idx) =>
        insImg.run(createdId, img.url, img.alt_ar, img.alt_en, idx)
      );
      for (const cid of orig.category_ids ?? []) {
        db.prepare('INSERT INTO product_categories (product_id, category_id) VALUES (?, ?)').run(createdId, cid);
      }
      return createdId;
    })();
    await redisCache.invalidateCatalog([newId]);
    recordAudit({
      actorId: req.adminUser!.id,
      actorEmail: req.adminUser!.email,
      action: 'DUPLICATE_PRODUCT',
      entityType: 'product',
      entityId: newId,
      ipHash: hashIp(req),
    });
    res.status(201).json({ id: newId });
  });

  router.post('/admin/products/:id/archive', requireAuth, requirePermission('products', 'delete'), async (req: AuthedRequest, res) => {
    if (!verifySensitiveConfirmation(req, res)) return;
    const id = Number(req.params.id);
    const archived = req.body?.archived === false ? 0 : 1;
    db.prepare("UPDATE products SET is_archived = ?, is_visible = ?, updated_at = datetime('now') WHERE id = ?").run(
      archived,
      archived ? 0 : 1,
      id
    );
    const pricesVersion = await bumpPricesVersion([id]);
    recordAudit({
      actorId: req.adminUser!.id,
      actorEmail: req.adminUser!.email,
      action: archived ? 'ARCHIVE_PRODUCT' : 'RESTORE_PRODUCT',
      entityType: 'product',
      entityId: id,
      ipHash: hashIp(req),
    });
    res.json({ ok: true, pricesVersion });
  });

  // Bulk category/collection discount
  router.post('/admin/products/bulk-discount', requireAuth, requirePermission('products', 'edit'), async (req: AuthedRequest, res) => {
    if (!verifySensitiveConfirmation(req, res)) return;
    const parsed = z
      .object({
        targetType: z.enum(['category', 'collection']),
        targetId: z.number().int().positive(),
        discountType: z.enum(['percentage', 'fixed', 'clear']),
        value: z.number().nonnegative().default(0),
        startsAt: z.string().nullable().optional(),
        endsAt: z.string().nullable().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid bulk discount parameters' });
      return;
    }

    const d = parsed.data;
    const prodRows =
      d.targetType === 'category'
        ? (db
            .prepare(
              'SELECT p.* FROM products p JOIN product_categories pc ON p.id = pc.product_id WHERE pc.category_id = ? AND p.is_archived = 0'
            )
            .all(d.targetId) as Product[])
        : (db
            .prepare(
              'SELECT p.* FROM products p JOIN collection_products cp ON p.id = cp.product_id WHERE cp.collection_id = ? AND p.is_archived = 0'
            )
            .all(d.targetId) as Product[]);

    const touchedIds: number[] = [];
    db.transaction(() => {
      for (const p of prodRows) {
        let newDisc: number | null = null;
        if (d.discountType === 'percentage') {
          newDisc = roundUsd(Math.max(1, p.price_usd * (1 - Math.min(90, d.value) / 100)));
        } else if (d.discountType === 'fixed') {
          newDisc = roundUsd(Math.max(1, p.price_usd - d.value));
        }
        db.prepare(
          "UPDATE products SET discount_price_usd = ?, discount_start_at = ?, discount_end_at = ?, updated_at = datetime('now') WHERE id = ?"
        ).run(newDisc, d.startsAt ?? null, d.endsAt ?? null, p.id);
        db.prepare(
          'INSERT INTO price_history (product_id, old_price_usd, new_price_usd, old_discount_usd, new_discount_usd, reason, changed_by) VALUES (?, ?, ?, ?, ?, ?, ?)'
        ).run(p.id, p.price_usd, p.price_usd, p.discount_price_usd, newDisc, 'bulk_discount', req.adminUser!.email);
        touchedIds.push(p.id);
      }
    })();

    const pricesVersion = await bumpPricesVersion(touchedIds);
    recordAudit({
      actorId: req.adminUser!.id,
      actorEmail: req.adminUser!.email,
      action: 'BULK_DISCOUNT',
      entityType: d.targetType,
      entityId: d.targetId,
      newValue: { discountType: d.discountType, value: d.value, count: touchedIds.length },
      ipHash: hashIp(req),
    });
    res.json({ updatedCount: touchedIds.length, pricesVersion });
  });

  // CSV Export & Import for Products
  router.get('/admin/products/export-csv', requireAuth, requirePermission('products', 'view'), (_req, res) => {
    const rows = db.prepare('SELECT * FROM products WHERE is_archived = 0 ORDER BY id ASC').all() as Product[];
    const header = ['sku', 'name_en', 'name_ar', 'price_usd', 'discount_price_usd', 'stock', 'dimensions', 'weight', 'tags', 'is_visible'].join(',');
    const lines = rows.map((r) =>
      [r.sku, r.name_en, r.name_ar, r.price_usd, r.discount_price_usd ?? '', r.stock, r.dimensions, r.weight, r.tags, r.is_visible]
        .map(csvEscape)
        .join(',')
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="ch-unique-products.csv"');
    res.send('\uFEFF' + [header, ...lines].join('\n'));
  });

  router.post('/admin/products/import-csv', requireAuth, requirePermission('products', 'edit'), async (req: AuthedRequest, res) => {
    const csvText = String(req.body?.csvText ?? '');
    const lines = csvText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length < 2) {
      res.status(400).json({ error: 'CSV must contain header and at least one row' });
      return;
    }

    let updated = 0;
    let created = 0;
    const touchedIds: number[] = [];

    db.transaction(() => {
      for (let i = 1; i < lines.length; i++) {
        const cols = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
        if (cols.length < 6) continue;
        const [sku, name_en, name_ar, priceStr, discStr, stockStr, dimensions = '', weight = '', tags = ''] = cols;
        const price_usd = roundUsd(Number(priceStr));
        const discount_price_usd = discStr ? roundUsd(Number(discStr)) : null;
        const stock = Math.max(0, Math.floor(Number(stockStr)));
        if (!sku || !Number.isFinite(price_usd) || price_usd <= 0) continue;

        const existing = db.prepare('SELECT id, price_usd FROM products WHERE sku = ?').get(sku) as
          | { id: number; price_usd: number }
          | undefined;
        if (existing) {
          db.prepare(
            "UPDATE products SET name_en = ?, name_ar = ?, price_usd = ?, discount_price_usd = ?, stock = ?, updated_at = datetime('now') WHERE id = ?"
          ).run(name_en || sku, name_ar || sku, price_usd, discount_price_usd, stock, existing.id);
          touchedIds.push(existing.id);
          updated++;
        } else {
          const newId = db
            .prepare(`
              INSERT INTO products (slug, sku, name_en, name_ar, price_usd, discount_price_usd, stock, dimensions, weight, tags, is_visible)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
            `)
            .run(
              `${safeSlug(name_en || sku)}-${crypto.randomInt(10, 99)}`,
              sku,
              name_en || sku,
              name_ar || sku,
              price_usd,
              discount_price_usd,
              stock,
              dimensions,
              weight,
              tags
            ).lastInsertRowid as number;
          touchedIds.push(newId);
          created++;
        }
      }
    })();

    const pricesVersion = await bumpPricesVersion(touchedIds);
    recordAudit({
      actorId: req.adminUser!.id,
      actorEmail: req.adminUser!.email,
      action: 'IMPORT_PRODUCTS_CSV',
      entityType: 'product',
      entityId: 'batch',
      newValue: { updated, created },
      ipHash: hashIp(req),
    });
    res.json({ updated, created, pricesVersion });
  });

  // Categories & Collections Admin
  router.get('/admin/categories', requireAuth, requirePermission('categories', 'view'), (_req, res) => {
    const categories = db.prepare('SELECT * FROM categories ORDER BY sort_order ASC, id ASC').all();
    const collections = db.prepare('SELECT * FROM collections ORDER BY sort_order ASC, id ASC').all();
    res.json({ categories, collections });
  });

  router.post('/admin/categories', requireAuth, requirePermission('categories', 'edit'), async (req: AuthedRequest, res) => {
    const parsed = z
      .object({
        parent_id: z.number().int().positive().nullable().default(null),
        name_ar: z.string().trim().min(1).max(120),
        name_en: z.string().trim().min(1).max(120),
        desc_ar: z.string().max(1000).default(''),
        desc_en: z.string().max(1000).default(''),
        image_url: z.string().default(''),
        sort_order: z.number().int().default(0),
        is_active: z.number().int().min(0).max(1).default(1),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid category fields' });
      return;
    }
    const d = parsed.data;
    const id = db
      .prepare(
        'INSERT INTO categories (parent_id, slug, name_ar, name_en, desc_ar, desc_en, image_url, sort_order, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run(
        d.parent_id,
        `${safeSlug(d.name_en)}-${crypto.randomInt(10, 99)}`,
        d.name_ar,
        d.name_en,
        d.desc_ar,
        d.desc_en,
        d.image_url && isSafeUrl(d.image_url) ? d.image_url : '',
        d.sort_order,
        d.is_active
      ).lastInsertRowid as number;
    await bumpPricesVersion();
    recordAudit({
      actorId: req.adminUser!.id,
      actorEmail: req.adminUser!.email,
      action: 'CREATE_CATEGORY',
      entityType: 'category',
      entityId: id,
      newValue: d,
      ipHash: hashIp(req),
    });
    res.status(201).json({ id });
  });

  router.patch('/admin/categories/:id', requireAuth, requirePermission('categories', 'edit'), async (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const d = req.body as Record<string, unknown>;
    db.prepare(`
      UPDATE categories SET parent_id = ?, name_ar = ?, name_en = ?, desc_ar = ?, desc_en = ?, image_url = ?, sort_order = ?, is_active = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(
      d.parent_id ? Number(d.parent_id) : null,
      String(d.name_ar ?? ''),
      String(d.name_en ?? ''),
      String(d.desc_ar ?? ''),
      String(d.desc_en ?? ''),
      d.image_url && isSafeUrl(String(d.image_url)) ? String(d.image_url) : '',
      Number(d.sort_order ?? 0),
      Number(d.is_active ?? 1),
      id
    );
    await bumpPricesVersion();
    res.json({ ok: true });
  });

  router.delete('/admin/categories/:id', requireAuth, requirePermission('categories', 'delete'), async (req: AuthedRequest, res) => {
    if (!verifySensitiveConfirmation(req, res)) return;
    db.prepare('DELETE FROM categories WHERE id = ?').run(Number(req.params.id));
    await bumpPricesVersion();
    res.json({ ok: true });
  });

  router.post('/admin/collections', requireAuth, requirePermission('categories', 'edit'), async (req, res) => {
    const d = req.body as Record<string, unknown>;
    const id = db
      .prepare('INSERT INTO collections (slug, name_ar, name_en, desc_ar, desc_en, sort_order, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)')
      .run(
        `${safeSlug(String(d.name_en ?? 'col'))}-${crypto.randomInt(10, 99)}`,
        String(d.name_ar ?? ''),
        String(d.name_en ?? ''),
        String(d.desc_ar ?? ''),
        String(d.desc_en ?? ''),
        Number(d.sort_order ?? 0)
      ).lastInsertRowid as number;
    await bumpPricesVersion();
    res.status(201).json({ id });
  });

  // Coupons & Promotions
  router.get('/admin/coupons', requireAuth, requirePermission('coupons', 'view'), (_req, res) => {
    const coupons = db.prepare('SELECT * FROM coupons ORDER BY id DESC').all();
    const promotions = db.prepare('SELECT * FROM promotions ORDER BY id DESC').all();
    res.json({ coupons, promotions });
  });

  router.post('/admin/coupons', requireAuth, requirePermission('coupons', 'edit'), (req: AuthedRequest, res) => {
    const parsed = z
      .object({
        code: z.string().trim().min(2).max(40),
        type: z.enum(['percentage', 'fixed', 'free_shipping']),
        value: z.number().nonnegative().default(0),
        min_order_usd: z.number().nonnegative().default(0),
        max_uses: z.number().int().positive().nullable().default(null),
        starts_at: z.string().nullable().default(null),
        expires_at: z.string().nullable().default(null),
        product_ids: z.array(z.number().int()).default([]),
        category_ids: z.array(z.number().int()).default([]),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid coupon parameters' });
      return;
    }
    const d = parsed.data;
    try {
      const id = db
        .prepare(`
          INSERT INTO coupons (code, type, value, min_order_usd, max_uses, starts_at, expires_at, product_ids_json, category_ids_json, is_active)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
        `)
        .run(
          d.code.toUpperCase(),
          d.type,
          d.value,
          d.min_order_usd,
          d.max_uses,
          d.starts_at,
          d.expires_at,
          JSON.stringify(d.product_ids),
          JSON.stringify(d.category_ids)
        ).lastInsertRowid as number;
      recordAudit({
        actorId: req.adminUser!.id,
        actorEmail: req.adminUser!.email,
        action: 'CREATE_COUPON',
        entityType: 'coupon',
        entityId: id,
        newValue: d,
        ipHash: hashIp(req),
      });
      res.status(201).json({ id });
    } catch {
      res.status(409).json({ error: 'Coupon code already exists' });
    }
  });

  router.patch('/admin/coupons/:id', requireAuth, requirePermission('coupons', 'edit'), (req, res) => {
    db.prepare('UPDATE coupons SET is_active = ? WHERE id = ?').run(
      Number(req.body?.is_active ?? 1),
      Number(req.params.id)
    );
    res.json({ ok: true });
  });

  router.delete('/admin/coupons/:id', requireAuth, requirePermission('coupons', 'delete'), (req, res) => {
    db.prepare('DELETE FROM coupons WHERE id = ?').run(Number(req.params.id));
    res.json({ ok: true });
  });

  router.post('/admin/promotions', requireAuth, requirePermission('coupons', 'edit'), async (req, res) => {
    const parsed = z
      .object({
        name_ar: z.string().trim().min(1),
        name_en: z.string().trim().min(1),
        buy_qty: z.number().int().min(1).default(2),
        get_qty: z.number().int().min(1).default(1),
        discount_percent: z.number().min(1).max(100).default(100),
        category_id: z.number().int().positive().nullable().default(null),
        product_id: z.number().int().positive().nullable().default(null),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid promotion data' });
      return;
    }
    const d = parsed.data;
    const id = db
      .prepare(`
        INSERT INTO promotions (name_ar, name_en, type, buy_qty, get_qty, discount_percent, category_id, product_id, is_active)
        VALUES (?, ?, 'buy_x_get_y', ?, ?, ?, ?, ?, 1)
      `)
      .run(d.name_ar, d.name_en, d.buy_qty, d.get_qty, d.discount_percent, d.category_id, d.product_id)
      .lastInsertRowid as number;
    await bumpPricesVersion();
    res.status(201).json({ id });
  });

  router.delete('/admin/promotions/:id', requireAuth, requirePermission('coupons', 'delete'), async (req, res) => {
    db.prepare('DELETE FROM promotions WHERE id = ?').run(Number(req.params.id));
    await bumpPricesVersion();
    res.json({ ok: true });
  });

  // Shipping Zones
  router.get('/admin/shipping-zones', requireAuth, requirePermission('shipping', 'view'), (_req, res) => {
    res.json({ zones: db.prepare('SELECT * FROM shipping_zones ORDER BY sort_order ASC, id ASC').all() });
  });

  router.post('/admin/shipping-zones', requireAuth, requirePermission('shipping', 'edit'), async (req, res) => {
    const parsed = z
      .object({
        name_ar: z.string().min(1),
        name_en: z.string().min(1),
        city_ar: z.string().min(1),
        city_en: z.string().min(1),
        rate_usd: z.number().nonnegative(),
        free_above_usd: z.number().nonnegative().nullable().default(null),
        method_name_ar: z.string().default('توصيل قياسي'),
        method_name_en: z.string().default('Standard Delivery'),
        is_active: z.number().int().min(0).max(1).default(1),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid shipping zone' });
      return;
    }
    const d = parsed.data;
    const id = db
      .prepare(`
        INSERT INTO shipping_zones (name_ar, name_en, city_ar, city_en, rate_usd, free_above_usd, method_name_ar, method_name_en, is_active)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(d.name_ar, d.name_en, d.city_ar, d.city_en, d.rate_usd, d.free_above_usd, d.method_name_ar, d.method_name_en, d.is_active)
      .lastInsertRowid as number;
    await bumpPricesVersion();
    res.status(201).json({ id });
  });

  router.patch('/admin/shipping-zones/:id', requireAuth, requirePermission('shipping', 'edit'), async (req, res) => {
    const d = req.body as Record<string, unknown>;
    db.prepare(`
      UPDATE shipping_zones SET name_ar = ?, name_en = ?, city_ar = ?, city_en = ?, rate_usd = ?, free_above_usd = ?, method_name_ar = ?, method_name_en = ?, is_active = ?
      WHERE id = ?
    `).run(
      String(d.name_ar ?? ''),
      String(d.name_en ?? ''),
      String(d.city_ar ?? ''),
      String(d.city_en ?? ''),
      Number(d.rate_usd ?? 0),
      d.free_above_usd !== null && d.free_above_usd !== '' ? Number(d.free_above_usd) : null,
      String(d.method_name_ar ?? ''),
      String(d.method_name_en ?? ''),
      Number(d.is_active ?? 1),
      Number(req.params.id)
    );
    await bumpPricesVersion();
    res.json({ ok: true });
  });

  router.delete('/admin/shipping-zones/:id', requireAuth, requirePermission('shipping', 'delete'), async (req, res) => {
    db.prepare('DELETE FROM shipping_zones WHERE id = ?').run(Number(req.params.id));
    await bumpPricesVersion();
    res.json({ ok: true });
  });

  // Orders & Customers Admin
  router.get('/admin/orders', requireAuth, requirePermission('orders', 'view'), (req, res) => {
    const status = String(req.query.status ?? '').trim();
    const q = String(req.query.q ?? '').trim().toLowerCase();
    const from = String(req.query.from ?? '').trim();
    const to = String(req.query.to ?? '').trim();

    let rows = db.prepare('SELECT * FROM orders ORDER BY created_at DESC, id DESC').all() as Array<
      Record<string, unknown>
    >;
    if (status) rows = rows.filter((r) => r.status === status);
    if (from) rows = rows.filter((r) => String(r.created_at) >= from);
    if (to) rows = rows.filter((r) => String(r.created_at) <= `${to} 23:59:59`);

    const items = db.prepare('SELECT * FROM order_items').all() as Array<Record<string, unknown>>;
    const history = db
      .prepare('SELECT * FROM order_status_history ORDER BY created_at ASC, id ASC')
      .all() as Array<Record<string, unknown>>;

    const itemMap = new Map<number, Array<Record<string, unknown>>>();
    for (const it of items) {
      const oid = Number(it.order_id);
      const list = itemMap.get(oid) ?? [];
      list.push(it);
      itemMap.set(oid, list);
    }

    const histMap = new Map<number, Array<Record<string, unknown>>>();
    for (const h of history) {
      const oid = Number(h.order_id);
      const list = histMap.get(oid) ?? [];
      list.push(h);
      histMap.set(oid, list);
    }

    let serialized = rows.map((r) => ({
      ...serializeOrderForAdmin(r),
      items: itemMap.get(Number(r.id)) ?? [],
      history: histMap.get(Number(r.id)) ?? [],
    }));

    if (q) {
      serialized = serialized.filter(
        (o: Record<string, unknown>) =>
          String(o.order_number).toLowerCase().includes(q) ||
          String(o.customer_name).toLowerCase().includes(q) ||
          String(o.city).toLowerCase().includes(q) ||
          String(o.phone).toLowerCase().includes(q)
      );
    }

    res.json({ orders: serialized });
  });

  router.post('/admin/orders/manual', requireAuth, requirePermission('orders', 'edit'), async (req: AuthedRequest, res) => {
    const parsed = z
      .object({
        lang: z.enum(['ar', 'en']).default('ar'),
        customerName: z.string().min(2),
        phone: z.string().min(6),
        city: z.string().min(2),
        address: z.string().min(4),
        shippingZoneId: z.number().int().positive().nullable().default(null),
        couponCode: z.string().optional(),
        internalNotes: z.string().optional(),
        items: z.array(z.object({ productId: z.number().int().positive(), qty: z.number().int().min(1) })).min(1),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid manual order payload' });
      return;
    }
    try {
      const outcome = await placeOrderTransactional({
        ...parsed.data,
        acceptPriceUpdate: true,
        source: 'manual',
        actorEmail: req.adminUser!.email,
      });
      if (!outcome.ok) {
        res.status(400).json(outcome);
        return;
      }
      recordAudit({
        actorId: req.adminUser!.id,
        actorEmail: req.adminUser!.email,
        action: 'CREATE_MANUAL_ORDER',
        entityType: 'order',
        entityId: outcome.orderId,
        newValue: { orderNumber: outcome.orderNumber },
        ipHash: hashIp(req),
      });
      res.status(201).json(outcome);
    } catch {
      res.status(409).json({ error: 'Insufficient stock for manual order' });
    }
  });

  router.patch('/admin/orders/:id/status', requireAuth, requirePermission('orders', 'edit'), (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const parsed = z
      .object({
        status: z.enum(['pending_payment', 'paid', 'preparing', 'shipped', 'completed', 'cancelled']),
        note: z.string().max(400).default(''),
        whishReference: z.string().max(120).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid status' });
      return;
    }
    const existing = db.prepare('SELECT status, whish_reference FROM orders WHERE id = ?').get(id) as
      | { status: OrderStatus; whish_reference: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    db.transaction(() => {
      db.prepare(
        "UPDATE orders SET status = ?, whish_reference = ?, updated_at = datetime('now') WHERE id = ?"
      ).run(
        parsed.data.status,
        parsed.data.whishReference !== undefined ? parsed.data.whishReference : existing.whish_reference,
        id
      );
      db.prepare(
        'INSERT INTO order_status_history (order_id, old_status, new_status, note, changed_by) VALUES (?, ?, ?, ?, ?)'
      ).run(id, existing.status, parsed.data.status, parsed.data.note, req.adminUser!.email);
    })();

    recordAudit({
      actorId: req.adminUser!.id,
      actorEmail: req.adminUser!.email,
      action: 'ORDER_STATUS_CHANGE',
      entityType: 'order',
      entityId: id,
      oldValue: { status: existing.status },
      newValue: { status: parsed.data.status, whishReference: parsed.data.whishReference },
      ipHash: hashIp(req),
    });
    res.json({ ok: true });
  });

  // Edit order details before payment + internal notes
  router.patch('/admin/orders/:id', requireAuth, requirePermission('orders', 'edit'), (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM orders WHERE id = ?').get(id) as
      | { status: OrderStatus; internal_notes: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    const internalNotes = String(req.body?.internalNotes ?? existing.internal_notes);
    if (existing.status === 'pending_payment' && req.body?.city && req.body?.address) {
      db.prepare(
        "UPDATE orders SET customer_name = ?, city = ?, address_enc = ?, internal_notes = ?, updated_at = datetime('now') WHERE id = ?"
      ).run(
        String(req.body.customerName ?? ''),
        String(req.body.city),
        encryptField(String(req.body.address)),
        internalNotes,
        id
      );
    } else {
      db.prepare("UPDATE orders SET internal_notes = ?, updated_at = datetime('now') WHERE id = ?").run(
        internalNotes,
        id
      );
    }
    res.json({ ok: true });
  });

  router.get('/admin/orders/export-csv', requireAuth, requirePermission('orders', 'view'), (_req, res) => {
    const rows = db.prepare('SELECT * FROM orders ORDER BY created_at DESC').all() as Array<
      Record<string, unknown>
    >;
    const header = ['order_number', 'customer_name', 'phone', 'city', 'address', 'status', 'subtotal_usd', 'discount_usd', 'shipping_usd', 'total_usd', 'whish_reference', 'created_at'].join(',');
    const lines = rows.map((r) => {
      const o = serializeOrderForAdmin(r) as Record<string, unknown>;
      return [
        o.order_number,
        o.customer_name,
        o.phone,
        o.city,
        o.address,
        o.status,
        o.subtotal_usd,
        o.discount_usd,
        o.shipping_usd,
        o.total_usd,
        o.whish_reference,
        o.created_at,
      ]
        .map(csvEscape)
        .join(',');
    });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="ch-unique-orders.csv"');
    res.send('\uFEFF' + [header, ...lines].join('\n'));
  });

  router.get('/admin/customers', requireAuth, requirePermission('customers', 'view'), (_req, res) => {
    const customers = (
      db.prepare('SELECT * FROM customers ORDER BY total_spent_usd DESC, id DESC').all() as Array<
        Record<string, unknown>
      >
    ).map(serializeCustomerForAdmin);
    res.json({ customers });
  });

  router.get('/admin/customers/export-csv', requireAuth, requirePermission('customers', 'view'), (_req, res) => {
    const customers = (
      db.prepare('SELECT * FROM customers ORDER BY id DESC').all() as Array<Record<string, unknown>>
    ).map(serializeCustomerForAdmin) as Array<Record<string, unknown>>;
    const header = ['id', 'name', 'phone', 'city', 'address', 'orders_count', 'total_spent_usd'].join(',');
    const lines = customers.map((c) =>
      [c.id, c.name, c.phone, c.city, c.address, c.orders_count, c.total_spent_usd]
        .map(csvEscape)
        .join(',')
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="ch-unique-customers.csv"');
    res.send('\uFEFF' + [header, ...lines].join('\n'));
  });

  // CMS Pages, Banners, Home Sections, Menus
  router.get('/admin/cms', requireAuth, requirePermission('pages', 'view'), (_req, res) => {
    res.json({
      pages: db.prepare('SELECT * FROM pages ORDER BY id ASC').all(),
      banners: db.prepare('SELECT * FROM banners ORDER BY sort_order ASC, id ASC').all(),
      homeSections: db.prepare('SELECT * FROM home_sections ORDER BY sort_order ASC, id ASC').all(),
      menus: db.prepare('SELECT * FROM navigation_menus ORDER BY location ASC, sort_order ASC').all(),
    });
  });

  router.post('/admin/pages', requireAuth, requirePermission('pages', 'edit'), async (req: AuthedRequest, res) => {
    const d = req.body as Record<string, unknown>;
    const slug = safeSlug(String(d.slug || d.title_en || 'page'));
    const id = db
      .prepare(`
        INSERT INTO pages (slug, title_ar, title_en, content_ar, content_en, seo_title_ar, seo_title_en, seo_desc_ar, seo_desc_en, seo_keywords, og_image, is_published, scheduled_publish_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        slug,
        String(d.title_ar ?? ''),
        String(d.title_en ?? ''),
        sanitizeRichHtml(String(d.content_ar ?? '')),
        sanitizeRichHtml(String(d.content_en ?? '')),
        String(d.seo_title_ar ?? ''),
        String(d.seo_title_en ?? ''),
        String(d.seo_desc_ar ?? ''),
        String(d.seo_desc_en ?? ''),
        String(d.seo_keywords ?? ''),
        d.og_image && isSafeUrl(String(d.og_image)) ? String(d.og_image) : '',
        Number(d.is_published ?? 1),
        d.scheduled_publish_at ? String(d.scheduled_publish_at) : null
      ).lastInsertRowid as number;
    await bumpPricesVersion();
    recordAudit({
      actorId: req.adminUser!.id,
      actorEmail: req.adminUser!.email,
      action: 'CREATE_PAGE',
      entityType: 'page',
      entityId: id,
      ipHash: hashIp(req),
    });
    res.status(201).json({ id });
  });

  router.patch('/admin/pages/:id', requireAuth, requirePermission('pages', 'edit'), async (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM pages WHERE id = ?').get(id);
    if (!existing) {
      res.status(404).json({ error: 'Page not found' });
      return;
    }
    saveContentRevision('page', id, existing, req.adminUser!.email);
    const d = req.body as Record<string, unknown>;
    db.prepare(`
      UPDATE pages SET
        title_ar = ?, title_en = ?, content_ar = ?, content_en = ?,
        seo_title_ar = ?, seo_title_en = ?, seo_desc_ar = ?, seo_desc_en = ?,
        seo_keywords = ?, og_image = ?, is_published = ?, scheduled_publish_at = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(
      String(d.title_ar ?? ''),
      String(d.title_en ?? ''),
      sanitizeRichHtml(String(d.content_ar ?? '')),
      sanitizeRichHtml(String(d.content_en ?? '')),
      String(d.seo_title_ar ?? ''),
      String(d.seo_title_en ?? ''),
      String(d.seo_desc_ar ?? ''),
      String(d.seo_desc_en ?? ''),
      String(d.seo_keywords ?? ''),
      d.og_image && isSafeUrl(String(d.og_image)) ? String(d.og_image) : '',
      Number(d.is_published ?? 1),
      d.scheduled_publish_at ? String(d.scheduled_publish_at) : null,
      id
    );
    await bumpPricesVersion();
    res.json({ ok: true });
  });

  router.delete('/admin/pages/:id', requireAuth, requirePermission('pages', 'delete'), async (req, res) => {
    db.prepare('DELETE FROM pages WHERE id = ?').run(Number(req.params.id));
    await bumpPricesVersion();
    res.json({ ok: true });
  });

  router.post('/admin/banners', requireAuth, requirePermission('banners', 'edit'), async (req, res) => {
    const d = req.body as Record<string, unknown>;
    const id = db
      .prepare(`
        INSERT INTO banners (title_ar, title_en, subtitle_ar, subtitle_en, cta_label_ar, cta_label_en, link_url, image_url, starts_at, ends_at, sort_order, is_active)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        String(d.title_ar ?? ''),
        String(d.title_en ?? ''),
        String(d.subtitle_ar ?? ''),
        String(d.subtitle_en ?? ''),
        String(d.cta_label_ar ?? ''),
        String(d.cta_label_en ?? ''),
        d.link_url && isSafeUrl(String(d.link_url)) ? String(d.link_url) : '/catalog',
        d.image_url && isSafeUrl(String(d.image_url)) ? String(d.image_url) : '',
        d.starts_at ? String(d.starts_at) : null,
        d.ends_at ? String(d.ends_at) : null,
        Number(d.sort_order ?? 0),
        Number(d.is_active ?? 1)
      ).lastInsertRowid as number;
    await bumpPricesVersion();
    res.status(201).json({ id });
  });

  router.patch('/admin/banners/:id', requireAuth, requirePermission('banners', 'edit'), async (req, res) => {
    const d = req.body as Record<string, unknown>;
    db.prepare(`
      UPDATE banners SET title_ar = ?, title_en = ?, subtitle_ar = ?, subtitle_en = ?, cta_label_ar = ?, cta_label_en = ?, link_url = ?, image_url = ?, starts_at = ?, ends_at = ?, sort_order = ?, is_active = ?
      WHERE id = ?
    `).run(
      String(d.title_ar ?? ''),
      String(d.title_en ?? ''),
      String(d.subtitle_ar ?? ''),
      String(d.subtitle_en ?? ''),
      String(d.cta_label_ar ?? ''),
      String(d.cta_label_en ?? ''),
      d.link_url && isSafeUrl(String(d.link_url)) ? String(d.link_url) : '/catalog',
      d.image_url && isSafeUrl(String(d.image_url)) ? String(d.image_url) : '',
      d.starts_at ? String(d.starts_at) : null,
      d.ends_at ? String(d.ends_at) : null,
      Number(d.sort_order ?? 0),
      Number(d.is_active ?? 1),
      Number(req.params.id)
    );
    await bumpPricesVersion();
    res.json({ ok: true });
  });

  router.delete('/admin/banners/:id', requireAuth, requirePermission('banners', 'delete'), async (req, res) => {
    db.prepare('DELETE FROM banners WHERE id = ?').run(Number(req.params.id));
    await bumpPricesVersion();
    res.json({ ok: true });
  });

  router.patch('/admin/home-sections/:id', requireAuth, requirePermission('pages', 'edit'), async (req, res) => {
    const d = req.body as Record<string, unknown>;
    db.prepare(`
      UPDATE home_sections SET title_ar = ?, title_en = ?, subtitle_ar = ?, subtitle_en = ?, cta_ar = ?, cta_en = ?, sort_order = ?, is_visible = ?
      WHERE id = ?
    `).run(
      String(d.title_ar ?? ''),
      String(d.title_en ?? ''),
      String(d.subtitle_ar ?? ''),
      String(d.subtitle_en ?? ''),
      String(d.cta_ar ?? ''),
      String(d.cta_en ?? ''),
      Number(d.sort_order ?? 0),
      Number(d.is_visible ?? 1),
      Number(req.params.id)
    );
    await bumpPricesVersion();
    res.json({ ok: true });
  });

  router.post('/admin/menus', requireAuth, requirePermission('menus', 'edit'), async (req, res) => {
    const d = req.body as Record<string, unknown>;
    const id = db
      .prepare('INSERT INTO navigation_menus (location, label_ar, label_en, url, sort_order, is_visible) VALUES (?, ?, ?, ?, ?, ?)')
      .run(
        d.location === 'footer' ? 'footer' : 'header',
        String(d.label_ar ?? ''),
        String(d.label_en ?? ''),
        d.url && isSafeUrl(String(d.url)) ? String(d.url) : '/',
        Number(d.sort_order ?? 0),
        Number(d.is_visible ?? 1)
      ).lastInsertRowid as number;
    await bumpPricesVersion();
    res.status(201).json({ id });
  });

  router.delete('/admin/menus/:id', requireAuth, requirePermission('menus', 'delete'), async (req, res) => {
    db.prepare('DELETE FROM navigation_menus WHERE id = ?').run(Number(req.params.id));
    await bumpPricesVersion();
    res.json({ ok: true });
  });

  // Settings (Draft + Publish + Undo Revisions)
  router.get('/admin/settings', requireAuth, requirePermission('settings', 'view'), (_req, res) => {
    res.json({
      published: getStoreSettingsObject(false),
      draft: getStoreSettingsObject(true),
      revisions: db
        .prepare("SELECT * FROM content_revisions WHERE entity_type IN ('settings','page','product') ORDER BY created_at DESC, id DESC LIMIT 30")
        .all(),
    });
  });

  router.patch('/admin/settings', requireAuth, requirePermission('settings', 'edit'), async (req: AuthedRequest, res) => {
    const mode = req.body?.mode === 'draft' ? 'draft' : 'publish';
    const settingsPayload = req.body?.settings as Record<string, unknown> | undefined;
    if (!settingsPayload || typeof settingsPayload !== 'object') {
      res.status(400).json({ error: 'Invalid settings object' });
      return;
    }
    if (mode === 'publish' && !verifySensitiveConfirmation(req, res)) {
      return;
    }

    const currentPublished = getStoreSettingsObject(false);
    saveContentRevision('settings', 'global', currentPublished, req.adminUser!.email);

    db.transaction(() => {
      for (const [key, val] of Object.entries(settingsPayload)) {
        if (key === 'prices_version') continue;
        const json = JSON.stringify(val);
        if (mode === 'draft') {
          db.prepare("UPDATE store_settings SET draft_value = ?, updated_at = datetime('now') WHERE key = ?").run(json, key);
        } else {
          db.prepare(
            "UPDATE store_settings SET published_value = ?, draft_value = ?, updated_at = datetime('now') WHERE key = ?"
          ).run(json, json, key);
        }
      }
    })();

    let pricesVersion = await getPricesVersion();
    if (mode === 'publish') {
      pricesVersion = await bumpPricesVersion();
      recordAudit({
        actorId: req.adminUser!.id,
        actorEmail: req.adminUser!.email,
        action: 'PUBLISH_SETTINGS',
        entityType: 'settings',
        entityId: 'global',
        ipHash: hashIp(req),
      });
    }
    res.json({ ok: true, mode, pricesVersion });
  });

  // Undo / Restore Revision
  router.post('/admin/revisions/:id/restore', requireAuth, requirePermission('settings', 'edit'), async (req: AuthedRequest, res) => {
    const rev = db.prepare('SELECT * FROM content_revisions WHERE id = ?').get(Number(req.params.id)) as
      | { entity_type: string; entity_id: string; snapshot_json: string }
      | undefined;
    if (!rev) {
      res.status(404).json({ error: 'Revision not found' });
      return;
    }
    const snap = JSON.parse(rev.snapshot_json) as Record<string, unknown>;
    if (rev.entity_type === 'settings') {
      for (const [key, val] of Object.entries(snap)) {
        const json = JSON.stringify(val);
        db.prepare("UPDATE store_settings SET published_value = ?, draft_value = ?, updated_at = datetime('now') WHERE key = ?").run(json, json, key);
      }
    } else if (rev.entity_type === 'page') {
      db.prepare(`
        UPDATE pages SET title_ar = ?, title_en = ?, content_ar = ?, content_en = ?, is_published = ?, updated_at = datetime('now') WHERE id = ?
      `).run(snap.title_ar, snap.title_en, snap.content_ar, snap.content_en, snap.is_published, Number(rev.entity_id));
    } else if (rev.entity_type === 'product') {
      db.prepare(`
        UPDATE products SET name_ar = ?, name_en = ?, desc_ar = ?, desc_en = ?, price_usd = ?, discount_price_usd = ?, stock = ?, updated_at = datetime('now') WHERE id = ?
      `).run(snap.name_ar, snap.name_en, snap.desc_ar, snap.desc_en, snap.price_usd, snap.discount_price_usd, snap.stock, Number(rev.entity_id));
    }

    const pricesVersion = await bumpPricesVersion();
    recordAudit({
      actorId: req.adminUser!.id,
      actorEmail: req.adminUser!.email,
      action: 'UNDO_REVISION',
      entityType: rev.entity_type,
      entityId: rev.entity_id,
      ipHash: hashIp(req),
    });
    res.json({ ok: true, pricesVersion });
  });

  // Users, RBAC & Sessions Management
  router.get('/admin/users', requireAuth, requirePermission('users', 'view'), (_req, res) => {
    const users = db
      .prepare('SELECT id, email, name, role, permissions_json, totp_enabled, is_active, created_at FROM users ORDER BY id ASC')
      .all();
    const sessions = db
      .prepare('SELECT id, user_id, revoked, expires_at, user_agent, created_at FROM sessions WHERE revoked = 0 ORDER BY created_at DESC')
      .all();
    res.json({ users, sessions });
  });

  router.post('/admin/users', requireAuth, requirePermission('users', 'edit'), async (req: AuthedRequest, res) => {
    if (!verifySensitiveConfirmation(req, res)) return;
    const parsed = z
      .object({
        name: z.string().trim().min(2),
        email: z.string().trim().email(),
        password: z.string().min(8),
        role: z.enum(['manager', 'orders_staff', 'inventory_staff']),
        permissions: z.record(z.string(), z.enum(['none', 'view', 'edit', 'delete'])).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid staff user fields' });
      return;
    }
    const d = parsed.data;
    const totpSecret = generateTotpSecret();
    const recovery = generateRecoveryCodes();
    const perms = { ...DEFAULT_ROLE_PERMISSIONS[d.role], ...(d.permissions ?? {}) };

    try {
      const userId = db
        .prepare(`
          INSERT INTO users (email, name, password_hash, role, permissions_json, totp_secret_enc, totp_enabled, recovery_codes_hash, is_active)
          VALUES (?, ?, ?, ?, ?, ?, 1, ?, 1)
        `)
        .run(
          d.email.toLowerCase(),
          d.name,
          hashPassword(d.password),
          d.role,
          JSON.stringify(perms),
          encryptField(totpSecret),
          JSON.stringify(recovery.hashed)
        ).lastInsertRowid as number;

      const qrDataUrl = await QRCode.toDataURL(buildOtpAuthUri(d.email, totpSecret, 'Ch Unique Admin'));
      recordAudit({
        actorId: req.adminUser!.id,
        actorEmail: req.adminUser!.email,
        action: 'CREATE_STAFF_USER',
        entityType: 'user',
        entityId: userId,
        newValue: { email: d.email, role: d.role },
        ipHash: hashIp(req),
      });
      res.status(201).json({ id: userId, totpSecret, qrDataUrl, recoveryCodes: recovery.plain });
    } catch {
      res.status(409).json({ error: 'Email already registered' });
    }
  });

  router.patch('/admin/users/:id', requireAuth, requirePermission('users', 'edit'), (req: AuthedRequest, res) => {
    if (!verifySensitiveConfirmation(req, res)) return;
    const id = Number(req.params.id);
    const d = req.body as Record<string, unknown>;
    const role = (d.role as AdminRole) || 'orders_staff';
    const perms = d.permissions ? JSON.stringify(d.permissions) : JSON.stringify(DEFAULT_ROLE_PERMISSIONS[role]);
    db.prepare("UPDATE users SET role = ?, permissions_json = ?, is_active = ?, updated_at = datetime('now') WHERE id = ?").run(
      role,
      perms,
      Number(d.is_active ?? 1),
      id
    );
    recordAudit({
      actorId: req.adminUser!.id,
      actorEmail: req.adminUser!.email,
      action: 'UPDATE_USER_PERMISSIONS',
      entityType: 'user',
      entityId: id,
      newValue: { role, is_active: d.is_active },
      ipHash: hashIp(req),
    });
    res.json({ ok: true });
  });

  router.post('/admin/users/:id/revoke-sessions', requireAuth, requirePermission('users', 'edit'), (req: AuthedRequest, res) => {
    if (!verifySensitiveConfirmation(req, res)) return;
    const id = Number(req.params.id);
    db.prepare('UPDATE sessions SET revoked = 1 WHERE user_id = ?').run(id);
    recordAudit({
      actorId: req.adminUser!.id,
      actorEmail: req.adminUser!.email,
      action: 'REVOKE_USER_SESSIONS',
      entityType: 'user',
      entityId: id,
      ipHash: hashIp(req),
    });
    res.json({ ok: true });
  });

  // Immutable Audit Logs & Database Backup Export
  router.get('/admin/audit-logs', requireAuth, requirePermission('audit', 'view'), (_req, res) => {
    const logs = db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC, id DESC LIMIT 150').all();
    res.json({ logs });
  });

  router.get('/admin/backup', requireAuth, requirePermission('settings', 'view'), (req: AuthedRequest, res) => {
    const tables = ['categories', 'collections', 'products', 'product_images', 'coupons', 'promotions', 'shipping_zones', 'pages', 'banners', 'home_sections', 'navigation_menus', 'store_settings'];
    const snapshot: Record<string, unknown> = { exportedAt: new Date().toISOString() };
    for (const t of tables) {
      snapshot[t] = db.prepare(`SELECT * FROM ${t}`).all();
    }
    recordAudit({
      actorId: req.adminUser!.id,
      actorEmail: req.adminUser!.email,
      action: 'EXPORT_BACKUP',
      entityType: 'database',
      entityId: 'snapshot',
      ipHash: hashIp(req),
    });
    res.setHeader('Content-Disposition', 'attachment; filename="ch-unique-d1-backup.json"');
    res.json(snapshot);
  });

  // Centralized error handler hiding internals
  router.use((_err: Error, _req: Request, res: Response, _next: NextFunction) => {
    res.status(500).json({ error: 'An unexpected server error occurred.' });
  });

  return router;
}
