import type { StoreSettings } from './types';

export const DEFAULT_STORE_SETTINGS: StoreSettings = {
  store_identity: {
    name_ar: 'Ch Unique | شـي يـونيك',
    name_en: 'Ch Unique',
    tagline_ar: 'تحف نادرة وهدايا منتقاة بعناية',
    tagline_en: 'Curated Antiques & Heirloom Gifts',
    logo_url: '',
    favicon_url: '/icon.svg',
    default_lang: 'ar',
    timezone: 'Asia/Beirut',
    currency: 'USD',
  },
  theme: {
    bg_canvas: '#FAF8F5',
    bg_surface: '#FFFFFF',
    text_primary: '#1C1917',
    accent_color: '#9A7B3E',
    display_font_en: 'Cormorant Garamond',
    body_font_en: 'Plus Jakarta Sans',
    display_font_ar: 'Amiri',
    body_font_ar: 'IBM Plex Sans Arabic',
  },
  whatsapp: {
    phone: '96170123456',
    welcome_ar: 'مرحباً بكم في Ch Unique، يسعدنا مساعدتكم في اختيار هديتكم أو تحفتكم الفريدة.',
    welcome_en: 'Welcome to Ch Unique. We are delighted to assist you with our curated antiques & gifts.',
    payment_request_ar:
      'مرحباً {name}، شكراً لطلبكم رقم {order_number} من Ch Unique.\nالإجمالي المستحق: {total}\nيرجى تحويل المبلغ عبر Whish Money إلى الحساب: {whish_id}',
    payment_request_en:
      'Hello {name}, thank you for order {order_number} from Ch Unique.\nTotal Due: {total}\nPlease transfer via Whish Money to ID: {whish_id}',
    preparing_ar:
      'بدأ تجهيز طلبيتك رقم {order_number} بنجاح بعد تأكيد الدفع عبر Whish Money.',
    preparing_en:
      'Your order is now being prepared! Order {order_number} payment via Whish Money is confirmed.',
    shipped_ar: 'تم شحن طلبيتك رقم {order_number} من Ch Unique.',
    shipped_en: 'Your Ch Unique order {order_number} has been shipped.',
    delay_ar: 'نعتذر عن تأخير طفيف في الطلب رقم {order_number}.',
    delay_en: 'We apologize for a slight delay on order {order_number}.',
    return_ar: 'تم تسجيل طلب الاسترجاع للطلب رقم {order_number}.',
    return_en: 'Your return request for order {order_number} has been logged.',
  },
  whish_money: {
    account_id: 'WHISH-CH-884210',
    account_name: 'Ch Unique Gallery',
    instructions_ar: 'يتم الدفع بالدولار الأمريكي عبر تطبيق Whish Money إلى المعرف أعلاه.',
    instructions_en: 'Send exact USD amount via Whish Money app to the ID above.',
  },
  contact: {
    email: 'concierge@chunique.store',
    whatsapp: '96170123456',
    address_ar: 'وسط المدينة، شارع المعرض التاريخي، مبنى التحف رقم 14',
    address_en: '14 Heritage Gallery Street, Downtown Atelier',
    hours_ar: 'الإثنين - السبت: 10:00 صباحاً - 8:00 مساءً',
    hours_en: 'Mon – Sat: 10:00 AM – 8:00 PM',
    instagram: 'https://instagram.com',
    facebook: 'https://facebook.com',
    tiktok: 'https://tiktok.com',
  },
  seo: {
    title_ar: 'Ch Unique — متجر التحف النادرة والهدايا الفاخرة',
    title_en: 'Ch Unique — Curated Antiques & Heirloom Gifts',
    desc_ar: 'اكتشف تحفاً فنية نادرة، بورسلاناً مذهباً، وصناديق هدايا دمشقية فاخرة.',
    desc_en: 'Discover rare brass antiques, hand-painted porcelain, and Damascene keepsake gifts.',
    keywords: 'antiques, luxury gifts, Ch Unique',
    og_image: '/src/assets/images/hero_antiques_atelier_1798391615454.jpg',
  },
  pwa: {
    app_name: 'Ch Unique Antiques & Gifts',
    short_name: 'Ch Unique',
    theme_color: '#1C1917',
    bg_color: '#FAF8F5',
    update_msg_ar: 'يتوفر تحديث جديد للكتالوج والأسعار. انقر للتحديث الفوري.',
    update_msg_en: 'A fresh catalog and price update is ready. Tap to refresh.',
  },
};
