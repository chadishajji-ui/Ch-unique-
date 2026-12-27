// Cloudflare Workers Edge Runtime for Ch Unique
// Uses Cloudflare D1 (prepared statements), R2 (MEDIA_BUCKET), KV (KV_CACHE),
// Upstash Redis REST API (prices_version + catalog cache), and WebCrypto security.

import { evaluateCartOnServer } from '../src/shared/pricing';
import type { Coupon, Product, Promotion, ShippingZone } from '../src/shared/types';

export interface Env {
  DB: D1Database;
  MEDIA_BUCKET: R2Bucket;
  KV_CACHE: KVNamespace;
  ASSETS: Fetcher;
  APP_URL: string;
  JWT_SECRET: string;
  ENCRYPTION_KEY: string;
  MEDIA_SIGNING_SECRET: string;
  UPSTASH_REDIS_REST_URL?: string;
  UPSTASH_REDIS_REST_TOKEN?: string;
  TURNSTILE_SECRET_KEY?: string;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  all<T = unknown>(): Promise<{ results: T[] }>;
  first<T = unknown>(): Promise<T | null>;
  run(): Promise<{ meta: { last_row_id?: number; changes?: number } }>;
}

interface R2Bucket {
  get(key: string): Promise<{ body: ReadableStream; httpMetadata?: { contentType?: string } } | null>;
  put(key: string, value: ArrayBuffer | Uint8Array, options?: { httpMetadata?: { contentType?: string } }): Promise<void>;
}

interface KVNamespace {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
}

interface Fetcher {
  fetch(request: Request): Promise<Response>;
}

function withSecurityHeaders(res: Response): Response {
  const headers = new Headers(res.headers);
  headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  headers.set(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https:; connect-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; object-src 'none'; base-uri 'self';"
  );
  return new Response(res.body, { status: res.status, headers });
}

async function redisGet(env: Env, key: string): Promise<string | null> {
  if (env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN) {
    const res = await fetch(env.UPSTASH_REDIS_REST_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.UPSTASH_REDIS_REST_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(['GET', key]),
    });
    if (res.ok) {
      const json = (await res.json()) as { result?: string | null };
      if (json.result) return json.result;
    }
  }
  return env.KV_CACHE.get(key);
}

async function redisSet(env: Env, key: string, value: string, ttlSeconds: number): Promise<void> {
  if (env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN) {
    await fetch(env.UPSTASH_REDIS_REST_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.UPSTASH_REDIS_REST_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(['SET', key, value, 'EX', ttlSeconds]),
    });
  }
  await env.KV_CACHE.put(key, value, { expirationTtl: ttlSeconds });
}

async function getPricesVersion(env: Env): Promise<number> {
  const cached = await redisGet(env, 'prices_version');
  if (cached) {
    const n = Number(cached);
    if (Number.isFinite(n) && n > 0) return n;
  }
  const row = await env.DB.prepare('SELECT published_value FROM store_settings WHERE key = ?')
    .bind('prices_version')
    .first<{ published_value: string }>();
  const ver = Number(row?.published_value ?? 1);
  await redisSet(env, 'prices_version', String(ver), 120);
  return ver;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.protocol === 'http:' && url.hostname !== 'localhost') {
      url.protocol = 'https:';
      return Response.redirect(url.toString(), 301);
    }

    if (url.pathname === '/api/public/prices-version') {
      const pricesVersion = await getPricesVersion(env);
      return withSecurityHeaders(
        Response.json({ pricesVersion, cacheMode: env.UPSTASH_REDIS_REST_URL ? 'upstash-rest' : 'cloudflare-kv' })
      );
    }

    if (url.pathname === '/api/public/products' && request.method === 'GET') {
      const lang = url.searchParams.get('lang') === 'en' ? 'en' : 'ar';
      const pricesVersion = await getPricesVersion(env);
      const cacheKey = `products:list:${lang}`;
      const cached = await redisGet(env, cacheKey);
      if (cached) {
        return withSecurityHeaders(Response.json({ pricesVersion, products: JSON.parse(cached) }));
      }
      const { results } = await env.DB.prepare(
        'SELECT * FROM products WHERE is_visible = 1 AND is_archived = 0 ORDER BY created_at DESC'
      ).all<Product>();
      await redisSet(env, cacheKey, JSON.stringify(results), 90);
      return withSecurityHeaders(Response.json({ pricesVersion, products: results }));
    }

    if (url.pathname === '/api/public/checkout/verify' && request.method === 'POST') {
      const body = (await request.json()) as {
        items: Array<{ productId: number; qty: number; snapshotPriceUsd?: number }>;
        couponCode?: string;
        shippingZoneId?: number | null;
      };
      const pricesVersion = await getPricesVersion(env);
      const { results: products } = await env.DB.prepare(
        'SELECT * FROM products WHERE is_visible = 1 AND is_archived = 0'
      ).all<Product>();
      const coupon = body.couponCode
        ? await env.DB.prepare('SELECT * FROM coupons WHERE UPPER(code) = UPPER(?)')
            .bind(body.couponCode.trim())
            .first<Coupon>()
        : null;
      const { results: promotions } = await env.DB.prepare(
        'SELECT * FROM promotions WHERE is_active = 1'
      ).all<Promotion>();
      const shippingZone = body.shippingZoneId
        ? await env.DB.prepare('SELECT * FROM shipping_zones WHERE id = ? AND is_active = 1')
            .bind(body.shippingZoneId)
            .first<ShippingZone>()
        : null;

      const result = evaluateCartOnServer({
        requestedItems: body.items ?? [],
        products,
        coupon,
        promotions,
        shippingZone,
        pricesVersion,
      });
      return withSecurityHeaders(Response.json(result));
    }

    if (url.pathname.startsWith('/api/media/public/') && request.method === 'GET') {
      const key = decodeURIComponent(url.pathname.replace('/api/media/public/', ''));
      const object = await env.MEDIA_BUCKET.get(key);
      if (!object) return withSecurityHeaders(new Response('Not found', { status: 404 }));
      return withSecurityHeaders(
        new Response(object.body, {
          headers: {
            'Content-Type': object.httpMetadata?.contentType || 'application/octet-stream',
            'Cache-Control': 'public, max-age=31536000, immutable',
          },
        })
      );
    }

    // Serve SPA assets from Cloudflare Pages / Assets
    const assetRes = await env.ASSETS.fetch(request);
    return withSecurityHeaders(assetRes);
  },
};
