import React, { useEffect } from 'react';
import { useStore } from '../context/StoreContext';
import { getEffectiveUnitPrice } from '../shared/pricing';
import type { CmsPage, Product } from '../shared/types';

interface SEOHeadProps {
  product?: Product | null;
  page?: CmsPage | null;
  customTitle?: string;
  customDescription?: string;
}

export const SEOHead: React.FC<SEOHeadProps> = ({
  product,
  page,
  customTitle,
  customDescription,
}) => {
  const { lang, bootstrap } = useStore();
  const seo = bootstrap.settings.seo;
  const identity = bootstrap.settings.store_identity;

  const title =
    customTitle ||
    (product
      ? `${lang === 'ar' ? product.name_ar : product.name_en} — ${lang === 'ar' ? identity.name_ar : identity.name_en}`
      : page
      ? (lang === 'ar' ? page.seo_title_ar || page.title_ar : page.seo_title_en || page.title_en)
      : lang === 'ar'
      ? seo.title_ar
      : seo.title_en);

  const description =
    customDescription ||
    (product
      ? (lang === 'ar' ? product.desc_ar : product.desc_en).slice(0, 155)
      : page
      ? (lang === 'ar' ? page.seo_desc_ar : page.seo_desc_en)
      : lang === 'ar'
      ? seo.desc_ar
      : seo.desc_en);

  useEffect(() => {
    document.title = title;
    const setMeta = (selector: string, attr: string, content: string) => {
      let el = document.querySelector(selector);
      if (!el) {
        el = document.createElement('meta');
        if (selector.includes('property=')) {
          const prop = selector.match(/property="([^"]+)"/)?.[1];
          if (prop) el.setAttribute('property', prop);
        } else {
          const name = selector.match(/name="([^"]+)"/)?.[1];
          if (name) el.setAttribute('name', name);
        }
        document.head.appendChild(el);
      }
      el.setAttribute(attr, content);
    };

    setMeta('meta[name="description"]', 'content', description);
    setMeta('meta[property="og:title"]', 'content', title);
    setMeta('meta[property="og:description"]', 'content', description);
    setMeta('meta[name="twitter:title"]', 'content', title);
    setMeta('meta[name="twitter:description"]', 'content', description);
    if (seo.og_image) {
      setMeta('meta[property="og:image"]', 'content', seo.og_image);
    }

    // hreflang alternate links
    const originUrl = window.location.origin + window.location.pathname;
    const upsertLink = (rel: string, hreflang: string | null, href: string) => {
      const sel = hreflang
        ? `link[rel="${rel}"][hreflang="${hreflang}"]`
        : `link[rel="${rel}"]`;
      let link = document.querySelector(sel);
      if (!link) {
        link = document.createElement('link');
        link.setAttribute('rel', rel);
        if (hreflang) link.setAttribute('hreflang', hreflang);
        document.head.appendChild(link);
      }
      link.setAttribute('href', href);
    };

    upsertLink('canonical', null, originUrl);
    upsertLink('alternate', 'ar', `${originUrl}?lang=ar`);
    upsertLink('alternate', 'en', `${originUrl}?lang=en`);
    upsertLink('alternate', 'x-default', originUrl);

    // Schema.org JSON-LD
    const existingLd = document.getElementById('ch-unique-jsonld');
    if (existingLd) existingLd.remove();

    const script = document.createElement('script');
    script.id = 'ch-unique-jsonld';
    script.type = 'application/ld+json';

    if (product) {
      const { unitPrice } = getEffectiveUnitPrice(product);
      script.textContent = JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: lang === 'ar' ? product.name_ar : product.name_en,
        description: lang === 'ar' ? product.desc_ar : product.desc_en,
        sku: product.sku,
        image: product.images?.map((i) => i.url) ?? [],
        offers: {
          '@type': 'Offer',
          priceCurrency: 'USD',
          price: unitPrice.toFixed(2),
          availability:
            product.stock > 0
              ? 'https://schema.org/InStock'
              : 'https://schema.org/OutOfStock',
        },
      });
    } else {
      script.textContent = JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'Store',
        name: lang === 'ar' ? identity.name_ar : identity.name_en,
        description,
        url: originUrl,
        currenciesAccepted: 'USD',
      });
    }
    document.head.appendChild(script);
  }, [title, description, lang, product, page, seo, identity]);

  return null;
};
