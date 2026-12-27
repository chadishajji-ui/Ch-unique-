import { db } from './db';
import { encryptField, hashLookup } from './security';
import type { AdminRole, RolePermissions, StoreSettings } from '../src/shared/types';

export const DEFAULT_ROLE_PERMISSIONS: Record<AdminRole, RolePermissions> = {
  manager: {
    orders: 'delete',
    products: 'delete',
    categories: 'delete',
    coupons: 'delete',
    shipping: 'delete',
    customers: 'delete',
    pages: 'delete',
    banners: 'delete',
    menus: 'delete',
    settings: 'delete',
    reports: 'view',
    users: 'delete',
    audit: 'view',
  },
  orders_staff: {
    orders: 'edit',
    products: 'view',
    categories: 'view',
    coupons: 'view',
    shipping: 'view',
    customers: 'view',
    pages: 'none',
    banners: 'none',
    menus: 'none',
    settings: 'none',
    reports: 'view',
    users: 'none',
    audit: 'none',
  },
  inventory_staff: {
    orders: 'view',
    products: 'edit',
    categories: 'edit',
    coupons: 'none',
    shipping: 'none',
    customers: 'none',
    pages: 'none',
    banners: 'none',
    menus: 'none',
    settings: 'none',
    reports: 'view',
    users: 'none',
    audit: 'none',
  },
};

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
      'مرحباً {name}، شكراً لطلبكم رقم {order_number} من Ch Unique.\nالإجمالي المستحق: {total}\nيرجى تحويل المبلغ عبر Whish Money إلى الحساب: {whish_id}\nثم إرسال صورة الإيصال هنا لتأكيد الطلب.',
    payment_request_en:
      'Hello {name}, thank you for order {order_number} from Ch Unique.\nTotal Due: {total}\nPlease transfer via Whish Money to ID: {whish_id}\nand reply with the receipt screenshot.',
    preparing_ar:
      'بدأ تجهيز طلبيتك رقم {order_number} بنجاح بعد تأكيد الدفع عبر Whish Money. سنوافيكم بتفاصيل الشحن فور انطلاقها.',
    preparing_en:
      'Your order is now being prepared! Order {order_number} payment via Whish Money is confirmed. We will notify you once shipped.',
    shipped_ar: 'تم شحن طلبيتك رقم {order_number} من Ch Unique وهي في طريقها إليكم.',
    shipped_en: 'Your Ch Unique order {order_number} has been shipped and is on its way.',
    delay_ar: 'نعتذر عن أي تأخير طفيف في شحن الطلب رقم {order_number}، فريقنا يتابع توصيله بأسرع وقت.',
    delay_en: 'We apologize for a slight delay on order {order_number}. Our team is prioritizing delivery.',
    return_ar: 'تم تسجيل طلب الاسترجاع للطلب رقم {order_number}، وسيتواصل معكم فريقنا لاستكمال الإجراءات.',
    return_en: 'Your return request for order {order_number} has been logged. Our concierge will follow up shortly.',
  },
  whish_money: {
    account_id: 'WHISH-CH-884210',
    account_name: 'Ch Unique Gallery',
    instructions_ar: 'يتم الدفع بالدولار الأمريكي عبر تطبيق Whish Money إلى المعرف أعلاه، ثم إرسال لقطة الشاشة عبر واتساب.',
    instructions_en: 'Send exact USD amount via Whish Money app to the ID above, then share your transfer receipt on WhatsApp.',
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
    desc_ar: 'اكتشف تحفاً فنية نادرة، بورسلاناً مذهباً، وصناديق هدايا دمشقية فاخرة مع شحن آمن وطلب مباشر عبر واتساب.',
    desc_en: 'Discover rare brass antiques, hand-painted porcelain, and Damascene keepsake gifts with seamless WhatsApp ordering.',
    keywords: 'antiques, luxury gifts, damascene, porcelain, Ch Unique, تحف, هدايا فاخرة',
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

export function seedInitialData() {
  const existingSetting = db
    .prepare('SELECT key FROM store_settings WHERE key = ?')
    .get('prices_version');
  if (existingSetting) return;

  const insertSetting = db.prepare(
    'INSERT OR IGNORE INTO store_settings (key, published_value, draft_value) VALUES (?, ?, ?)'
  );
  insertSetting.run('prices_version', '1', '1');
  for (const [key, val] of Object.entries(DEFAULT_STORE_SETTINGS)) {
    const serialized = JSON.stringify(val);
    insertSetting.run(key, serialized, serialized);
  }

  // Categories & Subcategories
  const insertCat = db.prepare(`
    INSERT INTO categories (parent_id, slug, name_ar, name_en, desc_ar, desc_en, image_url, sort_order, is_active)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);
  const c1 = insertCat.run(
    null,
    'brass-antiques',
    'تحف نحاسية وفلكية',
    'Brass & Celestial Antiques',
    'إسطرلابات ونحاسيات مشغولة يدوياً بطابع كلاسيكي عريق.',
    'Hand-cast brass armillary spheres, candlesticks, and maritime instruments.',
    '/src/assets/images/product_brass_astrolabe_1798391616793.jpg',
    1
  ).lastInsertRowid as number;

  const c2 = insertCat.run(
    null,
    'fine-porcelain',
    'خزف وبورسلان فاخر',
    'Fine Porcelain & Ceramics',
    'مزهريات وأوانٍ خزفية مرسومة يدوياً بلمسات ذهبية.',
    'Hand-painted Chinoiserie porcelain vases and gilded ceramic heirlooms.',
    '/src/assets/images/product_porcelain_vase_1798391616646.jpg',
    2
  ).lastInsertRowid as number;

  const c3 = insertCat.run(
    null,
    'artisan-keepsakes',
    'صناديق وهدايا تراثية',
    'Artisan Keepsake Boxes',
    'صناديق جوز مطعّمة بالصدف الطبيعي وهدايا مقتناة.',
    'Damascene walnut and mother-of-pearl inlaid jewelry and gift chests.',
    '/src/assets/images/product_damascus_box_1798391615693.jpg',
    3
  ).lastInsertRowid as number;

  const c4 = insertCat.run(
    null,
    'crystal-tableware',
    'كريستال وأواني ضيافة',
    'Crystal & Hospitality',
    'أطقم ضيافة فضية ودورق كريستال بوهيمي منحوت يدوياً.',
    'Bohemian hand-cut crystal decanters and engraved silver hospitality sets.',
    '/src/assets/images/product_crystal_decanter_1798391616275.jpg',
    4
  ).lastInsertRowid as number;

  // Subcategory under Brass
  const c5 = insertCat.run(
    c1,
    'desk-instruments',
    'أدوات مكتبية تراثية',
    'Heritage Desk Instruments',
    'تحف مكتبية فاخرة لهدايا كبار الشخصيات.',
    'Refined desk sculptures and collector pieces for executive gifting.',
    '/src/assets/images/product_brass_astrolabe_1798391616793.jpg',
    5
  ).lastInsertRowid as number;

  // Collections
  const insertCol = db.prepare(
    'INSERT INTO collections (slug, name_ar, name_en, desc_ar, desc_en, is_active, sort_order) VALUES (?, ?, ?, ?, ?, 1, ?)'
  );
  const colWedding = insertCol.run(
    'wedding-gifts',
    'هدايا الزفاف والمناسبات',
    'Wedding & Milestone Gifts',
    'قطع خالدة مُغلفة بعناية لتليق بأجمل المناسبات.',
    'Timeless presentation pieces curated for weddings and anniversaries.',
    1
  ).lastInsertRowid as number;
  const colBest = insertCol.run(
    'best-sellers',
    'الأكثر مبيعاً',
    'Collector Favorites',
    'القطع الأكثر طلباً من مقتني التحف.',
    'Our most sought-after heirloom editions.',
    2
  ).lastInsertRowid as number;

  // Products
  const insertProd = db.prepare(`
    INSERT INTO products (
      slug, sku, name_ar, name_en, desc_ar, desc_en,
      price_usd, discount_price_usd, discount_start_at, discount_end_at,
      stock, low_stock_threshold, dimensions, weight, tags,
      is_visible, is_archived, is_featured, sales_count
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?, ?)
  `);
  const insertImg = db.prepare(
    'INSERT INTO product_images (product_id, url, alt_ar, alt_en, sort_order, is_private) VALUES (?, ?, ?, ?, ?, 0)'
  );
  const linkCat = db.prepare('INSERT INTO product_categories (product_id, category_id) VALUES (?, ?)');
  const linkCol = db.prepare(
    'INSERT INTO collection_products (collection_id, product_id, sort_order) VALUES (?, ?, ?)'
  );

  const productsSeed = [
    {
      slug: 'celestial-brass-armillary-sphere',
      sku: 'CH-BR-101',
      name_ar: 'كرة فلكية نحاسية عتيقة (إسطرلاب)',
      name_en: 'Celestial Brushed Brass Armillary Sphere',
      desc_ar:
        'تحفة فلكية مصبوبة من النحاس المصقول يدوياً مع نقوش للأبراج والدرجات الملاحية، ترتكز على قاعدة كلاسيكية أنيقة تضفي هيبة على المكاتب والمكتبات.',
      desc_en:
        'Hand-cast brushed brass armillary sphere etched with zodiacal and meridian markings, poised on a turned pedestal base for executive studies and galleries.',
      price_usd: 285,
      discount_price_usd: 245,
      stock: 6,
      dimensions: '28 × 22 × 34 cm',
      weight: '2.4 kg',
      tags: 'brass,astrolabe,desk,gift',
      is_featured: 1,
      sales_count: 42,
      images: [
        '/src/assets/images/product_brass_astrolabe_1798391616793.jpg',
        '/src/assets/images/hero_antiques_atelier_1798391615454.jpg',
      ],
      cats: [c1, c5],
      cols: [colBest],
    },
    {
      slug: 'cobalt-ivory-porcelain-ginger-jar',
      sku: 'CH-PO-204',
      name_ar: 'مزهرية بورسلان عاجي وأزرق مذهّب',
      name_en: 'Cobalt & Ivory Gilded Porcelain Jar',
      desc_ar:
        'مزهرية بورسلان فاخرة مرسومة باليد بزخارف نباتية زرقاء عميقة وحافة مطعّمة بورق الذهب عيار 24، مثالية لمداخل القصور والصالونات الراقية.',
      desc_en:
        'Hand-glazed ivory porcelain lidded ginger jar with botanical cobalt brushwork and 24k gold-leaf rim detailing.',
      price_usd: 195,
      discount_price_usd: null,
      stock: 9,
      dimensions: '21 × 21 × 36 cm',
      weight: '1.9 kg',
      tags: 'porcelain,vase,gilded,decor',
      is_featured: 1,
      sales_count: 37,
      images: ['/src/assets/images/product_porcelain_vase_1798391616646.jpg'],
      cats: [c2],
      cols: [colWedding, colBest],
    },
    {
      slug: 'damascene-walnut-mother-of-pearl-box',
      sku: 'CH-DM-308',
      name_ar: 'صندوق مجوهرات دمشقي مطعّم بالصدف',
      name_en: 'Damascene Walnut & Mother-of-Pearl Chest',
      desc_ar:
        'صندوق مقتنيات تراثي مصنوع من خشب الجوز المعتّق ومطعّم يدوياً بالصدف البحري الطبيعي ومبطن بالمخمل الناعم من الداخل.',
      desc_en:
        'Heirloom walnut wood keepsake chest hand-inlaid with natural mother-of-pearl geometric marquetry and velvet interior lining.',
      price_usd: 165,
      discount_price_usd: 145,
      stock: 11,
      dimensions: '26 × 18 × 12 cm',
      weight: '1.15 kg',
      tags: 'damascene,box,wedding,keepsake',
      is_featured: 1,
      sales_count: 58,
      images: [
        '/src/assets/images/product_damascus_box_1798391615693.jpg',
        '/src/assets/images/hero_antiques_atelier_1798391615454.jpg',
      ],
      cats: [c3],
      cols: [colWedding, colBest],
    },
    {
      slug: 'bohemian-cut-crystal-decanter-set',
      sku: 'CH-CR-412',
      name_ar: 'دورق كريستال بوهيمي منحوت مع صينية نحاسية',
      name_en: 'Hand-Cut Bohemian Crystal Decanter & Tray',
      desc_ar:
        'دورق كريستال نقي مقطوع يدوياً بنقوش هندسية عاكسة للضوء مع كأس تقديم متطابق وصينية نحاسية مصقولة لتقديم الضيافة الفاخرة.',
      desc_en:
        'Faceted hand-cut bohemian crystal decanter paired with matching goblet on a brushed antique brass presentation tray.',
      price_usd: 220,
      discount_price_usd: null,
      stock: 4,
      dimensions: '30 × 30 × 29 cm',
      weight: '2.8 kg',
      tags: 'crystal,decanter,hospitality,gift',
      is_featured: 1,
      sales_count: 29,
      images: ['/src/assets/images/product_crystal_decanter_1798391616275.jpg'],
      cats: [c4],
      cols: [colWedding],
    },
    {
      slug: 'engraved-silver-dallah-hospitality-set',
      sku: 'CH-SL-519',
      name_ar: 'طقم دلة فضية منقوشة مع فناجين بورسلان',
      name_en: 'Engraved Silver Dallah & Finjan Heritage Set',
      desc_ar:
        'دلة عربية مطلية بالفضة المعتّقة ومنقوشة يدوياً بأدق الزخارف التراثية، تأتي مع فنجانين من البورسلان المذهب وصينية نحاسية منقوشة.',
      desc_en:
        'Artisan-engraved vintage silver-plated Arabic dallah coffee pot accompanied by two gilded porcelain finjan cups on an etched brass tray.',
      price_usd: 310,
      discount_price_usd: 275,
      stock: 2,
      dimensions: '38 × 38 × 32 cm',
      weight: '3.1 kg',
      tags: 'silver,dallah,coffee,arabic,wedding',
      is_featured: 1,
      sales_count: 46,
      images: ['/src/assets/images/product_silver_tea_set_1798391617086.jpg'],
      cats: [c4, c1],
      cols: [colWedding, colBest],
    },
    {
      slug: 'atelier-brass-candlestick-amber-duo',
      sku: 'CH-AT-603',
      name_ar: 'ثنائي شمعدان نحاسي ومزهرية عنبر منفوخة',
      name_en: 'Atelier Brass Candlestick & Amber Vessel Set',
      desc_ar:
        'مجموعة تنسيق طاولة حصرية تجمع بين شمعدان نحاسي ثقيل مصبوب يدوياً ومزهرية زجاجية منفوخة بلون العنبر الدافئ.',
      desc_en:
        'Curated tabletop pairing uniting a heavy turned-brass taper candlestick with a hand-blown amber glass botanical vessel.',
      price_usd: 150,
      discount_price_usd: null,
      stock: 8,
      dimensions: '24 × 15 × 33 cm',
      weight: '1.7 kg',
      tags: 'brass,amber,candlestick,atelier',
      is_featured: 0,
      sales_count: 21,
      images: ['/src/assets/images/hero_antiques_atelier_1798391615454.jpg'],
      cats: [c1, c3],
      cols: [colWedding],
    },
  ];

  for (const p of productsSeed) {
    const prodId = insertProd.run(
      p.slug,
      p.sku,
      p.name_ar,
      p.name_en,
      p.desc_ar,
      p.desc_en,
      p.price_usd,
      p.discount_price_usd,
      null,
      null,
      p.stock,
      3,
      p.dimensions,
      p.weight,
      p.tags,
      p.is_featured,
      p.sales_count
    ).lastInsertRowid as number;

    p.images.forEach((url, idx) => {
      insertImg.run(prodId, url, p.name_ar, p.name_en, idx);
    });
    for (const cid of p.cats) linkCat.run(prodId, cid);
    for (const colId of p.cols) linkCol.run(colId, prodId, 0);
  }

  // Coupons
  const insertCoupon = db.prepare(`
    INSERT INTO coupons (code, type, value, min_order_usd, max_uses, used_count, is_active)
    VALUES (?, ?, ?, ?, ?, ?, 1)
  `);
  insertCoupon.run('WELCOME10', 'percentage', 10, 80, 500, 14);
  insertCoupon.run('FREESHIP', 'free_shipping', 0, 120, 200, 6);

  // Promotions (Buy 2 Get 1 at 50% off on Artisan Keepsake Boxes)
  db.prepare(`
    INSERT INTO promotions (name_ar, name_en, type, buy_qty, get_qty, discount_percent, category_id, is_active)
    VALUES (?, ?, 'buy_x_get_y', 2, 1, 50, ?, 1)
  `).run('اشترِ 2 واحصل على الثالثة بخصم 50%', 'Buy 2 Get 3rd at 50% Off', c3);

  // Shipping Zones
  const insertZone = db.prepare(`
    INSERT INTO shipping_zones (name_ar, name_en, city_ar, city_en, rate_usd, free_above_usd, method_name_ar, method_name_en, is_active, sort_order)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `);
  const z1 = insertZone.run('بيروت الكبرى', 'Greater Beirut', 'بيروت', 'Beirut', 5, 150, 'توصيل خاص بنفس اليوم', 'Same-Day White Glove', 1).lastInsertRowid as number;
  insertZone.run('جبل لبنان', 'Mount Lebanon', 'جبل لبنان', 'Mount Lebanon', 7, 180, 'مندوب مؤمن للتحف', 'Insured Courier', 2);
  insertZone.run('طرابلس والشمال والجنوب', 'North & South', 'طرابلس / صيدا', 'Tripoli / Sidon', 10, 220, 'شحن مبرد ومغلف', 'Protective Transit', 3);
  insertZone.run('الشحن الدولي السريع', 'International Express', 'دولي (DHL)', 'International (DHL)', 35, null, 'شحن دولي مؤمن', 'DHL Insured Express', 4);

  // CMS Pages
  const insertPage = db.prepare(`
    INSERT INTO pages (slug, title_ar, title_en, content_ar, content_en, seo_title_ar, seo_title_en, seo_desc_ar, seo_desc_en, is_published)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);
  insertPage.run(
    'about',
    'من نحن — Ch Unique',
    'About Ch Unique',
    '<h2>حكاية Ch Unique</h2><p>تأسس متجر <strong>Ch Unique</strong> ليكون ملاذاً لعشاق التحف النادرة والهدايا التي تحمل قيمة فنية وتاريخية لا تزول. ننتقي كل قطعة بعناية من حرفيين وورش تراثية لنقدمها لكم بتغليف فاخر وتوثيق كامل.</p><h3>التزامنا بالجودة والأصالة</h3><ul><li>فحص دقيق لكل قطعة تحفة قبل العرض.</li><li>تغليف مخصص للهدايا الفاخرة يحفظ سلامة المقتنيات أثناء الشحن.</li><li>خدمة عملاء شخصية عبر واتساب من لحظة الاختيار حتى التسليم.</li></ul>',
    '<h2>The Ch Unique Atelier</h2><p>Founded for collectors of rare decorative objects and heirloom gifts, <strong>Ch Unique</strong> curates hand-cast brass, gilded porcelain, and Damascene craftsmanship designed to endure across generations.</p><h3>Our Provenance Pledge</h3><ul><li>Individual inspection and archival finishing on every antique object.</li><li>Protective museum-grade gift wrapping on all orders.</li><li>Dedicated concierge ordering via WhatsApp and Whish Money.</li></ul>',
    'من نحن | Ch Unique للتحف والهدايا',
    'About Us | Ch Unique Antiques & Gifts',
    'تعرف على قصة متجر Ch Unique للتحف النادرة والهدايا الفاخرة.',
    'Discover the heritage and craftsmanship philosophy behind Ch Unique.',
  );
  insertPage.run(
    'shipping',
    'سياسة الشحن والتوصيل',
    'Shipping & White-Glove Delivery',
    '<h2>التغليف والشحن المؤمن</h2><p>تُغلف جميع التحف والقطع الزجاجية والبورسلان بمواد حماية مزدوجة الطبقات داخل صناديق هدايا فاخرة. التوصيل مجاني داخل بيروت للطلبات فوق 150 دولاراً.</p>',
    '<h2>Insured Packaging & Delivery</h2><p>Every fragile heirloom is double-cushioned inside bespoke presentation boxes. Complimentary Beirut delivery applies on orders above $150 USD.</p>',
    'سياسة الشحن | Ch Unique',
    'Shipping Policy | Ch Unique',
    'تفاصيل الشحن والتوصيل المؤمن للتحف والهدايا.',
    'Insured delivery zones, rates, and protective packaging details.',
  );
  insertPage.run(
    'returns',
    'سياسة الاسترجاع والاستبدال',
    'Returns & Authenticity Guarantee',
    '<h2>الاستبدال والاسترجاع</h2><p>نضمن وصول تحفتك بحالة مثالية. في حال وجود أي ضرر أثناء النقل أو عدم مطابقة المواصفات، يحق لك الاستبدال الكامل خلال 7 أيام من الاستلام.</p>',
    '<h2>Returns & Condition Guarantee</h2><p>Every item is guaranteed to arrive in gallery condition. Should transit damage occur, we offer full replacement or refund within 7 days of delivery.</p>',
    'سياسة الاسترجاع | Ch Unique',
    'Returns Policy | Ch Unique',
    'سياسة الاستبدال والاسترجاع لمتجر Ch Unique.',
    'Authenticity and 7-day transit protection guarantee.',
  );
  insertPage.run(
    'privacy',
    'سياسة الخصوصية',
    'Privacy Policy',
    '<h2>حماية بياناتكم</h2><p>تُشفّر أرقام الهواتف وعناوين التوصيل في قاعدة بياناتنا ولا تُستخدم إلا لتنسيق الطلب والشحن عبر قنواتنا الرسمية.</p>',
    '<h2>Customer Privacy</h2><p>All customer phone numbers and delivery addresses are encrypted at rest and used strictly for order fulfillment.</p>',
    'الخصوصية | Ch Unique',
    'Privacy Policy | Ch Unique',
    'كيف يحمي Ch Unique بيانات العملاء.',
    'How Ch Unique encrypts and protects your personal order details.',
  );
  insertPage.run(
    'terms',
    'الشروط والأحكام',
    'Terms & Conditions',
    '<h2>الشروط والأحكام</h2><p>يتم اعتماد السعر الرسمي بالدولار الأمريكي المحدث من الخادم وقت تأكيد الطلب، وتبدأ مرحلة التجهيز فور تأكيد تحويل Whish Money.</p>',
    '<h2>Terms of Service</h2><p>All prices are billed in USD and verified against live server pricing at checkout. Order preparation begins upon Whish Money confirmation.</p>',
    'الشروط والأحكام | Ch Unique',
    'Terms & Conditions | Ch Unique',
    'الشروط والأحكام الخاصة بالطلب والدفع.',
    'Terms governing USD pricing, Whish Money transfers, and order fulfillment.',
  );

  // Promo Banners
  db.prepare(`
    INSERT INTO banners (title_ar, title_en, subtitle_ar, subtitle_en, cta_label_ar, cta_label_en, link_url, image_url, sort_order, is_active)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `).run(
    'مجموعة المقتنيات الملكية 2026',
    'The Heirloom Gallery Collection',
    'تحف نحاسية، بورسلان مذهب، وصناديق صدف دمشقية مختارة بعناية لهدايا تدوم العمر.',
    'Hand-cast brass astrolabes, gilded porcelain, and inlaid Damascene keepsakes curated for lifelong gifting.',
    'استكشف المجموعة',
    'Explore Collection',
    '/catalog',
    '/src/assets/images/hero_antiques_atelier_1798391615454.jpg',
    1
  );

  // Home Sections
  const insertHomeSec = db.prepare(`
    INSERT INTO home_sections (section_key, title_ar, title_en, subtitle_ar, subtitle_en, cta_ar, cta_en, sort_order, is_visible)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);
  insertHomeSec.run(
    'categories',
    'الأقسام الرئيسية',
    'Curated Departments',
    'اختيارات منتقاة بعناية من أرقى الحرف التقليدية والفنون الزخرفية.',
    'Explore antiques and giftware organized by material and heritage craft.',
    'تصفح كل الأقسام',
    'View All Categories',
    1
  );
  insertHomeSec.run(
    'newest',
    'أحدث التحف والهدايا',
    'New Arrivals',
    'إصدارات محدودة وصلت حديثاً إلى صالة العرض.',
    'Recently cataloged one-of-a-kind objects and luxury gift sets.',
    'عرض الكتالوج الكامل',
    'Shop All Pieces',
    2
  );
  insertHomeSec.run(
    'bestsellers',
    'الأكثر طلباً واقتناءً',
    'Collector Favorites',
    'القطع الأكثر إهداءً في المناسبات والأعراس.',
    'Signature pieces favored for weddings, anniversaries, and executive gifting.',
    'اكتشف الأكثر مبيعاً',
    'Browse Favorites',
    3
  );
  insertHomeSec.run(
    'craftsmanship',
    'تغليف ملكي ودفع موثوق عبر Whish Money',
    'Bespoke Gift Wrapping & Whish Money Concierge',
    'نراجع كل قطعة يدوياً ونرسلها في تغليف هدايا فاخر، مع تنسيق مباشر وسلس عبر WhatsApp.',
    'Each piece is inspected, wrapped in signature presentation packaging, and confirmed directly via WhatsApp.',
    'تواصل مع المعرض',
    'Contact Atelier',
    4
  );

  // Navigation Menus
  const insertMenu = db.prepare(
    'INSERT INTO navigation_menus (location, label_ar, label_en, url, sort_order, is_visible) VALUES (?, ?, ?, ?, ?, 1)'
  );
  insertMenu.run('header', 'الرئيسية', 'Home', '/', 1);
  insertMenu.run('header', 'التحف والهدايا', 'Collection', '/catalog', 2);
  insertMenu.run('header', 'من نحن', 'About', '/page/about', 3);
  insertMenu.run('header', 'تواصل معنا', 'Contact', '/contact', 4);

  insertMenu.run('footer', 'من نحن', 'About Us', '/page/about', 1);
  insertMenu.run('footer', 'الشحن والتوصيل', 'Shipping Policy', '/page/shipping', 2);
  insertMenu.run('footer', 'الاسترجاع', 'Returns', '/page/returns', 3);
  insertMenu.run('footer', 'الخصوصية', 'Privacy', '/page/privacy', 4);
  insertMenu.run('footer', 'الشروط والأحكام', 'Terms', '/page/terms', 5);

  // Sample Orders & Customers so Dashboard Reports/Orders/Customers are immediately populated
  const custPhone1 = '+961 71 442 890';
  const cust1Id = db
    .prepare(
      'INSERT INTO customers (name, phone_hash, phone_enc, city, address_enc, orders_count, total_spent_usd) VALUES (?, ?, ?, ?, ?, 1, 250)'
    )
    .run(
      'ليلى الحسن / Layla Al-Hassan',
      hashLookup(custPhone1),
      encryptField(custPhone1),
      'Beirut',
      encryptField('Verdun Street, Al-Manar Bldg, Floor 4')
    ).lastInsertRowid as number;

  const ord1Id = db
    .prepare(`
      INSERT INTO orders (
        order_number, customer_id, customer_name, phone_enc, city, address_enc,
        shipping_zone_id, subtotal_usd, discount_usd, shipping_usd, total_usd,
        status, source, internal_notes, whish_reference
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 245, 0, 5, 250, 'preparing', 'whatsapp', 'Gift wrap requested', 'WH-90412')
    `)
    .run(
      'CHU-2026-1001',
      cust1Id,
      'ليلى الحسن / Layla Al-Hassan',
      encryptField(custPhone1),
      'Beirut',
      encryptField('Verdun Street, Al-Manar Bldg, Floor 4'),
      z1
    ).lastInsertRowid as number;

  db.prepare(`
    INSERT INTO order_items (order_id, product_id, sku, name_ar, name_en, qty, unit_price_usd, line_total_usd)
    VALUES (?, 1, 'CH-BR-101', 'كرة فلكية نحاسية عتيقة (إسطرلاب)', 'Celestial Brushed Brass Armillary Sphere', 1, 245, 245)
  `).run(ord1Id);

  db.prepare(
    'INSERT INTO order_status_history (order_id, old_status, new_status, note, changed_by) VALUES (?, ?, ?, ?, ?)'
  ).run(ord1Id, 'pending_payment', 'paid', 'Whish Money receipt verified', 'system@chunique.store');
  db.prepare(
    'INSERT INTO order_status_history (order_id, old_status, new_status, note, changed_by) VALUES (?, ?, ?, ?, ?)'
  ).run(ord1Id, 'paid', 'preparing', 'بدأ تجهيز طلبيتك — Gift boxing started', 'system@chunique.store');

  const custPhone2 = '+961 3 881 204';
  const cust2Id = db
    .prepare(
      'INSERT INTO customers (name, phone_hash, phone_enc, city, address_enc, orders_count, total_spent_usd) VALUES (?, ?, ?, ?, ?, 1, 195)'
    )
    .run(
      'طارق منصور / Tarek Mansour',
      hashLookup(custPhone2),
      encryptField(custPhone2),
      'Beirut',
      encryptField('Achrafieh, Sassine Square, Bldg 19')
    ).lastInsertRowid as number;

  const ord2Id = db
    .prepare(`
      INSERT INTO orders (
        order_number, customer_id, customer_name, phone_enc, city, address_enc,
        shipping_zone_id, subtotal_usd, discount_usd, shipping_usd, total_usd,
        status, source, internal_notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 195, 0, 0, 195, 'pending_payment', 'whatsapp', 'Awaiting Whish Money transfer')
    `)
    .run(
      'CHU-2026-1002',
      cust2Id,
      'طارق منصور / Tarek Mansour',
      encryptField(custPhone2),
      'Beirut',
      encryptField('Achrafieh, Sassine Square, Bldg 19'),
      z1
    ).lastInsertRowid as number;

  db.prepare(`
    INSERT INTO order_items (order_id, product_id, sku, name_ar, name_en, qty, unit_price_usd, line_total_usd)
    VALUES (?, 2, 'CH-PO-204', 'مزهرية بورسلان عاجي وأزرق مذهّب', 'Cobalt & Ivory Gilded Porcelain Jar', 1, 195, 195)
  `).run(ord2Id);

  db.prepare(
    'INSERT INTO order_status_history (order_id, old_status, new_status, note, changed_by) VALUES (?, NULL, ?, ?, ?)'
  ).run(ord2Id, 'pending_payment', 'Order created via WhatsApp checkout', 'customer');

  // Low stock notification for Silver Dallah (stock = 2 <= threshold 3)
  db.prepare(`
    INSERT INTO admin_notifications (type, title_ar, title_en, message_ar, message_en)
    VALUES ('low_stock', 'تنبيه انخفاض المخزون', 'Low Stock Alert', 'المنتج CH-SL-519 متبقٍ منه قطعتان فقط.', 'Product CH-SL-519 has only 2 units remaining.')
  `).run();
}
