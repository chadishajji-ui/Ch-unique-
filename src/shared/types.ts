export type Lang = 'ar' | 'en';

export type OrderStatus =
  | 'pending_payment'
  | 'paid'
  | 'preparing'
  | 'shipped'
  | 'completed'
  | 'cancelled';

export type AdminRole = 'manager' | 'orders_staff' | 'inventory_staff';

export type PermissionLevel = 'none' | 'view' | 'edit' | 'delete';

export type AdminSection =
  | 'orders'
  | 'products'
  | 'categories'
  | 'coupons'
  | 'shipping'
  | 'customers'
  | 'pages'
  | 'banners'
  | 'menus'
  | 'settings'
  | 'reports'
  | 'users'
  | 'audit';

export type RolePermissions = Record<AdminSection, PermissionLevel>;

export interface Category {
  id: number;
  parent_id: number | null;
  slug: string;
  name_ar: string;
  name_en: string;
  desc_ar: string;
  desc_en: string;
  image_url: string;
  sort_order: number;
  is_active: number;
}

export interface ProductImage {
  id: number;
  product_id: number;
  url: string;
  alt_ar: string;
  alt_en: string;
  sort_order: number;
  is_private: number;
}

export interface Product {
  id: number;
  slug: string;
  sku: string;
  name_ar: string;
  name_en: string;
  desc_ar: string;
  desc_en: string;
  price_usd: number;
  discount_price_usd: number | null;
  discount_start_at: string | null;
  discount_end_at: string | null;
  stock: number;
  low_stock_threshold: number;
  dimensions: string;
  weight: string;
  tags: string;
  is_visible: number;
  is_archived: number;
  is_featured: number;
  sales_count: number;
  created_at: string;
  updated_at: string;
  images?: ProductImage[];
  category_ids?: number[];
  collection_ids?: number[];
}

export interface Collection {
  id: number;
  slug: string;
  name_ar: string;
  name_en: string;
  desc_ar: string;
  desc_en: string;
  is_active: number;
  sort_order: number;
  product_ids?: number[];
}

export interface Coupon {
  id: number;
  code: string;
  type: 'percentage' | 'fixed' | 'free_shipping';
  value: number;
  min_order_usd: number;
  max_uses: number | null;
  used_count: number;
  starts_at: string | null;
  expires_at: string | null;
  product_ids_json: string;
  category_ids_json: string;
  is_active: number;
}

export interface Promotion {
  id: number;
  name_ar: string;
  name_en: string;
  type: 'buy_x_get_y';
  buy_qty: number;
  get_qty: number;
  discount_percent: number;
  category_id: number | null;
  product_id: number | null;
  starts_at: string | null;
  expires_at: string | null;
  is_active: number;
}

export interface ShippingZone {
  id: number;
  name_ar: string;
  name_en: string;
  city_ar: string;
  city_en: string;
  rate_usd: number;
  free_above_usd: number | null;
  method_name_ar: string;
  method_name_en: string;
  is_active: number;
  sort_order: number;
}

export interface CmsPage {
  id: number;
  slug: string;
  title_ar: string;
  title_en: string;
  content_ar: string;
  content_en: string;
  seo_title_ar: string;
  seo_title_en: string;
  seo_desc_ar: string;
  seo_desc_en: string;
  seo_keywords: string;
  og_image: string;
  is_published: number;
  scheduled_publish_at: string | null;
  updated_at: string;
}

export interface Banner {
  id: number;
  title_ar: string;
  title_en: string;
  subtitle_ar: string;
  subtitle_en: string;
  cta_label_ar: string;
  cta_label_en: string;
  link_url: string;
  image_url: string;
  starts_at: string | null;
  ends_at: string | null;
  sort_order: number;
  is_active: number;
}

export interface HomeSection {
  id: number;
  section_key: string;
  title_ar: string;
  title_en: string;
  subtitle_ar: string;
  subtitle_en: string;
  cta_ar: string;
  cta_en: string;
  sort_order: number;
  is_visible: number;
  config_json: string;
}

export interface NavMenuItem {
  id: number;
  location: 'header' | 'footer';
  label_ar: string;
  label_en: string;
  url: string;
  sort_order: number;
  is_visible: number;
}

export interface StoreSettings {
  store_identity: {
    name_ar: string;
    name_en: string;
    tagline_ar: string;
    tagline_en: string;
    logo_url: string;
    favicon_url: string;
    default_lang: Lang;
    timezone: string;
    currency: 'USD';
  };
  theme: {
    bg_canvas: string;
    bg_surface: string;
    text_primary: string;
    accent_color: string;
    display_font_en: string;
    body_font_en: string;
    display_font_ar: string;
    body_font_ar: string;
  };
  whatsapp: {
    phone: string;
    welcome_ar: string;
    welcome_en: string;
    payment_request_ar: string;
    payment_request_en: string;
    preparing_ar: string;
    preparing_en: string;
    shipped_ar: string;
    shipped_en: string;
    delay_ar: string;
    delay_en: string;
    return_ar: string;
    return_en: string;
  };
  whish_money: {
    account_id: string;
    account_name: string;
    instructions_ar: string;
    instructions_en: string;
  };
  contact: {
    email: string;
    whatsapp: string;
    address_ar: string;
    address_en: string;
    hours_ar: string;
    hours_en: string;
    instagram: string;
    facebook: string;
    tiktok: string;
  };
  seo: {
    title_ar: string;
    title_en: string;
    desc_ar: string;
    desc_en: string;
    keywords: string;
    og_image: string;
  };
  pwa: {
    app_name: string;
    short_name: string;
    theme_color: string;
    bg_color: string;
    update_msg_ar: string;
    update_msg_en: string;
  };
}

export interface CartItem {
  productId: number;
  qty: number;
  snapshotPriceUsd: number;
  name_ar: string;
  name_en: string;
  image_url: string;
  sku: string;
}

export interface CheckoutVerificationResult {
  valid: boolean;
  priceChanged: boolean;
  priceChanges: Array<{
    productId: number;
    name_ar: string;
    name_en: string;
    oldPriceUsd: number;
    newPriceUsd: number;
  }>;
  stockIssues: Array<{
    productId: number;
    name_ar: string;
    name_en: string;
    requested: number;
    available: number;
  }>;
  items: Array<{
    productId: number;
    sku: string;
    name_ar: string;
    name_en: string;
    qty: number;
    unitPriceUsd: number;
    originalUnitPriceUsd: number;
    lineTotalUsd: number;
    promoDiscountUsd: number;
  }>;
  subtotalUsd: number;
  promoDiscountUsd: number;
  couponDiscountUsd: number;
  couponApplied: { code: string; valid: boolean; reason?: string } | null;
  shippingUsd: number;
  grandTotalUsd: number;
  pricesVersion: number;
}
