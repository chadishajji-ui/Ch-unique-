import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { DEFAULT_STORE_SETTINGS } from '../shared/defaults';
import { getEffectiveUnitPrice } from '../shared/pricing';
import type {
  Banner,
  CartItem,
  Category,
  Collection,
  HomeSection,
  Lang,
  NavMenuItem,
  Product,
  Promotion,
  ShippingZone,
  StoreSettings,
} from '../shared/types';

interface StoreBootstrapData {
  pricesVersion: number;
  settings: StoreSettings;
  categories: Category[];
  collections: Collection[];
  banners: Banner[];
  homeSections: HomeSection[];
  menus: NavMenuItem[];
  shippingZones: ShippingZone[];
  promotions: Promotion[];
  pagesMeta: Array<{
    id: number;
    slug: string;
    title_ar: string;
    title_en: string;
    seo_title_ar: string;
    seo_title_en: string;
    seo_desc_ar: string;
    seo_desc_en: string;
  }>;
}

interface StoreContextValue {
  lang: Lang;
  setLang: (l: Lang) => void;
  toggleLang: () => void;
  bootstrap: StoreBootstrapData;
  products: Product[];
  loading: boolean;
  pricesVersion: number;
  swUpdateAvailable: boolean;
  applySwUpdate: () => void;
  previewDraft: boolean;
  setPreviewDraft: (val: boolean) => void;
  refreshStoreData: (force?: boolean) => Promise<void>;
  cart: CartItem[];
  cartOpen: boolean;
  setCartOpen: (open: boolean) => void;
  addToCart: (product: Product, qty?: number) => void;
  updateCartQty: (productId: number, qty: number) => void;
  removeFromCart: (productId: number) => void;
  clearCart: () => void;
  syncCartSnapshots: (updates: Array<{ productId: number; newPriceUsd: number }>) => void;
  adminAccessToken: string | null;
  setAdminAccessToken: (token: string | null) => void;
}

const CART_STORAGE_KEY = 'ch_unique_cart_v1';
const LANG_STORAGE_KEY = 'ch_unique_lang_v1';
const PRICES_VER_STORAGE_KEY = 'ch_unique_prices_version_v1';

const StoreContext = createContext<StoreContextValue | null>(null);

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<Lang>(() => {
    try {
      const saved = localStorage.getItem(LANG_STORAGE_KEY);
      if (saved === 'en' || saved === 'ar') return saved;
    } catch {
      // ignore
    }
    return 'ar';
  });

  const [bootstrap, setBootstrap] = useState<StoreBootstrapData>({
    pricesVersion: 1,
    settings: DEFAULT_STORE_SETTINGS,
    categories: [],
    collections: [],
    banners: [],
    homeSections: [],
    menus: [],
    shippingZones: [],
    promotions: [],
    pagesMeta: [],
  });
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [pricesVersion, setPricesVersion] = useState<number>(() => {
    try {
      return Number(localStorage.getItem(PRICES_VER_STORAGE_KEY) || '1');
    } catch {
      return 1;
    }
  });
  const [swUpdateAvailable, setSwUpdateAvailable] = useState(false);
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const [previewDraft, setPreviewDraft] = useState(false);
  const [adminAccessToken, setAdminAccessToken] = useState<string | null>(null);
  const [cartOpen, setCartOpen] = useState(false);

  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const raw = localStorage.getItem(CART_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    return [];
  });

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    try {
      localStorage.setItem(LANG_STORAGE_KEY, next);
    } catch {
      // ignore
    }
  }, []);

  const toggleLang = useCallback(() => {
    setLang(lang === 'ar' ? 'en' : 'ar');
  }, [lang, setLang]);

  // Apply RTL/LTR & Language + Dynamic Data-Driven Theme Variables
  useEffect(() => {
    const html = document.documentElement;
    html.lang = lang;
    html.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);

  useEffect(() => {
    const t = bootstrap.settings.theme;
    const root = document.documentElement.style;
    root.setProperty('--bg-canvas', t.bg_canvas || '#FAF8F5');
    root.setProperty('--bg-surface', t.bg_surface || '#FFFFFF');
    root.setProperty('--text-primary', t.text_primary || '#1C1917');
    root.setProperty('--accent-color', t.accent_color || '#9A7B3E');
    root.setProperty(
      '--font-display',
      lang === 'ar' ? `'${t.display_font_ar}', serif` : `'${t.display_font_en}', serif`
    );
    root.setProperty(
      '--font-body',
      lang === 'ar' ? `'${t.body_font_ar}', sans-serif` : `'${t.body_font_en}', sans-serif`
    );
  }, [bootstrap.settings.theme, lang]);

  // Persist cart in localStorage
  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // ignore
    }
  }, [cart]);

  const refreshStoreData = useCallback(
    async (force = false) => {
      try {
        const headers: Record<string, string> = {};
        if (previewDraft && adminAccessToken) {
          headers.Authorization = `Bearer ${adminAccessToken}`;
        }
        const bootUrl =
          previewDraft && adminAccessToken
            ? `/api/public/bootstrap?previewDraft=1&t=${Date.now()}`
            : `/api/public/bootstrap${force ? `?t=${Date.now()}` : ''}`;

        const [bootRes, prodRes] = await Promise.all([
          fetch(bootUrl, { headers, cache: 'no-store' }),
          fetch(`/api/public/products?lang=${lang}${force ? `&t=${Date.now()}` : ''}`, {
            cache: 'no-store',
          }),
        ]);
        if (bootRes.ok) {
          const bootJson = (await bootRes.json()) as StoreBootstrapData;
          setBootstrap(bootJson);
          setPricesVersion(bootJson.pricesVersion);
          try {
            localStorage.setItem(PRICES_VER_STORAGE_KEY, String(bootJson.pricesVersion));
          } catch {
            // ignore
          }
        }
        if (prodRes.ok) {
          const prodJson = (await prodRes.json()) as { products: Product[]; pricesVersion: number };
          setProducts(prodJson.products);
        }
      } catch {
        // offline fallback keeps current state
      } finally {
        setLoading(false);
      }
    },
    [lang, previewDraft, adminAccessToken]
  );

  useEffect(() => {
    void refreshStoreData();
  }, [refreshStoreData]);

  // Compare local prices_version with server on app open & visibilitychange
  useEffect(() => {
    const checkVersion = async () => {
      if (!navigator.onLine) return;
      try {
        const res = await fetch(`/api/public/prices-version?t=${Date.now()}`, {
          cache: 'no-store',
        });
        if (!res.ok) return;
        const data = (await res.json()) as { pricesVersion: number };
        if (data.pricesVersion && data.pricesVersion !== pricesVersion) {
          await refreshStoreData(true);
        }
      } catch {
        // ignore offline errors
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void checkVersion();
      }
    };
    window.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', checkVersion);
    return () => {
      window.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', checkVersion);
    };
  }, [pricesVersion, refreshStoreData]);

  // Register PWA Service Worker update notification listener
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    let refreshing = false;

    const onControllerChange = () => {
      if (!refreshing) {
        refreshing = true;
        window.location.reload();
      }
    };
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);

    navigator.serviceWorker.getRegistration().then((reg) => {
      if (!reg) return;
      if (reg.waiting) {
        setWaitingWorker(reg.waiting);
        setSwUpdateAvailable(true);
      }
      reg.addEventListener('updatefound', () => {
        const newWorker = reg.installing;
        if (!newWorker) return;
        newWorker.addEventListener('statechange', () => {
          if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
            setWaitingWorker(newWorker);
            setSwUpdateAvailable(true);
          }
        });
      });
    });

    return () => {
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
    };
  }, []);

  const applySwUpdate = useCallback(() => {
    if (waitingWorker) {
      waitingWorker.postMessage({ type: 'SKIP_WAITING' });
    } else {
      window.location.reload();
    }
  }, [waitingWorker]);

  const addToCart = useCallback((product: Product, qty = 1) => {
    if (product.stock <= 0) return;
    const { unitPrice } = getEffectiveUnitPrice(product);
    const primaryImage = product.images?.[0]?.url || '';
    setCart((prev) => {
      const existing = prev.find((item) => item.productId === product.id);
      if (existing) {
        const nextQty = Math.min(product.stock, existing.qty + qty);
        return prev.map((item) =>
          item.productId === product.id
            ? { ...item, qty: nextQty, snapshotPriceUsd: unitPrice }
            : item
        );
      }
      return [
        ...prev,
        {
          productId: product.id,
          qty: Math.min(product.stock, qty),
          snapshotPriceUsd: unitPrice,
          name_ar: product.name_ar,
          name_en: product.name_en,
          image_url: primaryImage,
          sku: product.sku,
        },
      ];
    });
    setCartOpen(true);
  }, []);

  const updateCartQty = useCallback((productId: number, qty: number) => {
    if (qty <= 0) {
      setCart((prev) => prev.filter((item) => item.productId !== productId));
      return;
    }
    setCart((prev) =>
      prev.map((item) => (item.productId === productId ? { ...item, qty } : item))
    );
  }, []);

  const removeFromCart = useCallback((productId: number) => {
    setCart((prev) => prev.filter((item) => item.productId !== productId));
  }, []);

  const clearCart = useCallback(() => setCart([]), []);

  const syncCartSnapshots = useCallback(
    (updates: Array<{ productId: number; newPriceUsd: number }>) => {
      const map = new Map(updates.map((u) => [u.productId, u.newPriceUsd]));
      setCart((prev) =>
        prev.map((item) =>
          map.has(item.productId)
            ? { ...item, snapshotPriceUsd: map.get(item.productId)! }
            : item
        )
      );
    },
    []
  );

  return (
    <StoreContext.Provider
      value={{
        lang,
        setLang,
        toggleLang,
        bootstrap,
        products,
        loading,
        pricesVersion,
        swUpdateAvailable,
        applySwUpdate,
        previewDraft,
        setPreviewDraft,
        refreshStoreData,
        cart,
        cartOpen,
        setCartOpen,
        addToCart,
        updateCartQty,
        removeFromCart,
        clearCart,
        syncCartSnapshots,
        adminAccessToken,
        setAdminAccessToken,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
};

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
