/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { Component, useCallback, useEffect, useState } from 'react';
import { StoreProvider } from './context/StoreContext';
import { CartDrawer } from './components/CartDrawer';
import { CatalogPage } from './components/CatalogPage';
import { CmsPageView, ContactPageView } from './components/CmsAndContactPages';
import { ProductDetailPage } from './components/ProductDetailPage';
import { PWAStatusBars } from './components/PWAComponents';
import { SEOHead } from './components/SEOHead';
import { StoreFooter } from './components/StoreFooter';
import { StoreHeader } from './components/StoreHeader';
import { AdminDashboard } from './components/admin/AdminDashboard';
import { StoreHome } from './components/StoreHome';

class AppErrorBoundary extends Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-dvh flex flex-col items-center justify-center p-6 text-center bg-stone-50 text-stone-900">
          <h1 className="text-xl font-semibold">Ch Unique</h1>
          <p className="mt-2 text-sm text-stone-600">
            Something went wrong while loading this view. Please refresh the page.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 bg-stone-900 px-5 py-2 text-xs text-white"
          >
            Reload
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function StoreShell() {
  const [route, setRoute] = useState<string>(
    () => window.location.pathname + window.location.search
  );

  const navigate = useCallback((nextPath: string) => {
    const target = nextPath.startsWith('/') ? nextPath : `/${nextPath}`;
    window.history.pushState({}, '', target);
    setRoute(target);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setRoute(window.location.pathname + window.location.search);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const [pathname, searchPart = ''] = route.split('?');
  const params = new URLSearchParams(searchPart);

  if (pathname.startsWith('/admin')) {
    return (
      <>
        <AdminDashboard onBackToStore={() => navigate('/')} />
        <PWAStatusBars />
      </>
    );
  }

  let content: React.ReactNode = <StoreHome onNavigate={navigate} />;
  if (pathname === '/' || pathname === '') {
    content = (
      <>
        <SEOHead />
        <StoreHome onNavigate={navigate} />
      </>
    );
  } else if (pathname === '/catalog') {
    const catParam = params.get('category');
    const colParam = params.get('collection');
    const sortParam = params.get('sort') || 'newest';
    content = (
      <>
        <SEOHead />
        <CatalogPage
          initialCategory={catParam ? Number(catParam) : null}
          initialCollection={colParam ? Number(colParam) : null}
          initialSort={sortParam}
          onNavigate={navigate}
        />
      </>
    );
  } else if (pathname.startsWith('/product/')) {
    const slug = decodeURIComponent(pathname.replace('/product/', ''));
    content = <ProductDetailPage slugOrId={slug} onNavigate={navigate} />;
  } else if (pathname.startsWith('/page/')) {
    const slug = decodeURIComponent(pathname.replace('/page/', ''));
    content = <CmsPageView slug={slug} />;
  } else if (pathname === '/contact') {
    content = <ContactPageView />;
  }

  return (
    <div className="min-h-dvh flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <StoreHeader currentPath={pathname} onNavigate={navigate} />
      <div className="flex-1">{content}</div>
      <StoreFooter onNavigate={navigate} />
      <CartDrawer onNavigate={navigate} />
      <PWAStatusBars />
    </div>
  );
}

export default function App() {
  return (
    <AppErrorBoundary>
      <StoreProvider>
        <StoreShell />
      </StoreProvider>
    </AppErrorBoundary>
  );
}
