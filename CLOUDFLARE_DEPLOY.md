# Ch Unique — التشغيل والنشر على Cloudflare (Pages + Workers + D1 + R2 + KV + Redis)

## 1. التشغيل المحلي للمعاينة (Local Development)
```bash
npm install
cp .env.example .env
npm run dev
```
يعمل الخادم على `http://localhost:3000` متضمناً قاعدة بيانات SQLite متوافقة مع D1، وتطبيق الـ PWA، وواجهة المتجر ولوحة التحكم.

---

## 2. إعداد موارد Cloudflare للإنتاج
1. **إنشاء قاعدة بيانات D1 وتطبيق التهجير**:
   ```bash
   npx wrangler d1 create ch-unique-db
   # انسخ database_id وضعه في wrangler.toml
   npx wrangler d1 migrations apply ch-unique-db --remote
   ```
2. **إنشاء R2 Bucket للصور والملفات**:
   ```bash
   npx wrangler r2 bucket create ch-unique-media
   ```
3. **إنشاء KV Namespace**:
   ```bash
   npx wrangler kv namespace create KV_CACHE
   # انسخ id وضعه في wrangler.toml
   ```
4. **إعداد Upstash Redis**:
   - أنشئ قاعدة Redis في Upstash وانسخ `UPSTASH_REDIS_REST_URL` و `UPSTASH_REDIS_REST_TOKEN`.
5. **إضافة الأسرار إلى Cloudflare Secrets** (لا تضعها أبداً في الكود):
   ```bash
   npx wrangler secret put JWT_SECRET
   npx wrangler secret put ENCRYPTION_KEY
   npx wrangler secret put MEDIA_SIGNING_SECRET
   npx wrangler secret put UPSTASH_REDIS_REST_URL
   npx wrangler secret put UPSTASH_REDIS_REST_TOKEN
   npx wrangler secret put TURNSTILE_SECRET_KEY
   ```

---

## 3. البناء والنشر
```bash
npm run build
npx wrangler deploy
```

---

## 4. قواعد الحماية والأمان على Cloudflare Dashboard
- **Cloudflare WAF**: فعّل **OWASP Core Ruleset** و **Cloudflare Managed Ruleset** و **Bot Fight Mode**.
- **Rate Limiting Rules**:
  - مسار `/api/auth/login`: حد 10 طلبات كل 15 دقيقة لكل IP.
  - مسار `/api/public/orders`: حد 10 طلبات كل 5 دقائق لكل IP.
- **SSL/TLS**: وضع **Full (Strict)**، وتفعيل **Always Use HTTPS** و **Minimum TLS Version 1.2** و **HSTS**.
- **Cloudflare Access (اختياري لطبقة إضافية)**: أضف تطبيق Access لحماية مسار `/admin` ببريد الإدارة مع MFA.
- **النسخ الاحتياطي لقاعدة D1**:
  ```bash
  npx wrangler d1 export ch-unique-db --remote --output=backup-$(date +%F).sql
  ```
  أو استخدم زر **تصدير النسخة الاحتياطية (Backup JSON)** من داخل لوحة التحكم.
