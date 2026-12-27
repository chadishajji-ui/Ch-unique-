// Central Redis Cache Layer (Upstash Redis REST compatible + TTL in-memory fallback for preview)
// Strictly caches public non-sensitive data only (products, categories, public settings, prices_version).
// Never stores PII, tokens, or credentials.

interface CacheEntry {
  value: string;
  expiresAt: number | null;
}

class RedisCacheClient {
  private memoryStore = new Map<string, CacheEntry>();
  private pricesVersionLocal = 1;

  private get upstashUrl(): string | null {
    return process.env.UPSTASH_REDIS_REST_URL?.trim() || null;
  }

  private get upstashToken(): string | null {
    return process.env.UPSTASH_REDIS_REST_TOKEN?.trim() || null;
  }

  private get isRemote(): boolean {
    return Boolean(this.upstashUrl && this.upstashToken);
  }

  private async upstashCommand<T = unknown>(command: (string | number)[]): Promise<T | null> {
    if (!this.upstashUrl || !this.upstashToken) return null;
    try {
      const res = await fetch(this.upstashUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.upstashToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(command),
      });
      if (!res.ok) return null;
      const json = (await res.json()) as { result?: T };
      return json.result ?? null;
    } catch {
      return null;
    }
  }

  async getJson<T>(key: string): Promise<T | null> {
    if (this.isRemote) {
      const raw = await this.upstashCommand<string | null>(['GET', key]);
      if (!raw) return null;
      try {
        return JSON.parse(raw) as T;
      } catch {
        return null;
      }
    }

    const entry = this.memoryStore.get(key);
    if (!entry) return null;
    if (entry.expiresAt !== null && Date.now() > entry.expiresAt) {
      this.memoryStore.delete(key);
      return null;
    }
    try {
      return JSON.parse(entry.value) as T;
    } catch {
      return null;
    }
  }

  async setJson(key: string, data: unknown, ttlSeconds = 60): Promise<void> {
    const serialized = JSON.stringify(data);
    if (this.isRemote) {
      await this.upstashCommand(['SET', key, serialized, 'EX', ttlSeconds]);
      return;
    }
    this.memoryStore.set(key, {
      value: serialized,
      expiresAt: ttlSeconds > 0 ? Date.now() + ttlSeconds * 1000 : null,
    });
  }

  async del(keys: string[]): Promise<void> {
    if (keys.length === 0) return;
    if (this.isRemote) {
      await this.upstashCommand(['DEL', ...keys]);
    }
    for (const k of keys) {
      this.memoryStore.delete(k);
    }
  }

  async getPricesVersion(fallbackFromDb = 1): Promise<number> {
    if (this.isRemote) {
      const val = await this.upstashCommand<string | null>(['GET', 'prices_version']);
      if (val !== null) {
        const num = Number(val);
        if (Number.isFinite(num) && num > 0) return num;
      }
      await this.upstashCommand(['SET', 'prices_version', String(fallbackFromDb)]);
      return fallbackFromDb;
    }
    if (this.pricesVersionLocal < fallbackFromDb) {
      this.pricesVersionLocal = fallbackFromDb;
    }
    return this.pricesVersionLocal;
  }

  async bumpPricesVersion(newVersion: number): Promise<number> {
    if (this.isRemote) {
      await this.upstashCommand(['SET', 'prices_version', String(newVersion)]);
    }
    this.pricesVersionLocal = newVersion;
    return newVersion;
  }

  async invalidateCatalog(productIds: number[] = []): Promise<void> {
    const keys = [
      'products:list:ar',
      'products:list:en',
      'categories:all',
      'collections:all',
      'settings:public',
      'storefront:bootstrap',
    ];
    for (const id of productIds) {
      keys.push(`product:${id}`);
    }
    await this.del(keys);
  }

  getMode(): 'upstash-rest' | 'memory-fallback' {
    return this.isRemote ? 'upstash-rest' : 'memory-fallback';
  }
}

export const redisCache = new RedisCacheClient();
