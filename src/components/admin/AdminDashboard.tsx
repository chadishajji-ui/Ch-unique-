import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  FileText,
  FolderTree,
  Globe,
  LogOut,
  Package,
  Settings,
  Shield,
  ShoppingCart,
  Tag,
  Truck,
  Users,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { useT } from '../../i18n/translations';
import { formatUSD } from '../../shared/pricing';
import type { AdminSection } from '../../shared/types';
import { AdminAuthGate, type LoggedInAdmin } from './AdminAuthGate';
import { AdminCmsAndSettingsTab } from './AdminCmsAndSettingsTab';
import { AdminOperationsTab } from './AdminOperationsTab';
import { AdminOrdersTab } from './AdminOrdersTab';
import { AdminProductsTab } from './AdminProductsTab';
import { AdminSecurityTab } from './AdminSecurityTab';

type AdminTabId =
  | 'overview'
  | 'orders'
  | 'products'
  | 'categories'
  | 'coupons'
  | 'shipping'
  | 'customers'
  | 'cms'
  | 'settings'
  | 'users'
  | 'audit';

interface AdminDashboardProps {
  onBackToStore: () => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ onBackToStore }) => {
  const {
    lang,
    toggleLang,
    bootstrap,
    products,
    refreshStoreData,
    adminAccessToken,
    setAdminAccessToken,
  } = useStore();
  const t = useT(lang);

  const [adminUser, setAdminUser] = useState<LoggedInAdmin | null>(null);
  const [activeTab, setActiveTab] = useState<AdminTabId>('overview');

  const [overview, setOverview] = useState<{
    stats: {
      totalOrders: number;
      totalRevenueUsd: number;
      pendingPaymentCount: number;
      activeFulfillmentCount: number;
    };
    lowStockProducts: Array<Record<string, unknown>>;
    bestSellers: Array<Record<string, unknown>>;
    notifications: Array<Record<string, unknown>>;
    pricesVersion: number;
    cacheMode: string;
  } | null>(null);

  const apiFetch = useCallback(
    async (url: string, init: RequestInit = {}) => {
      const headers = new Headers(init.headers);
      if (adminAccessToken) {
        headers.set('Authorization', `Bearer ${adminAccessToken}`);
      }
      const res = await fetch(url, { ...init, headers, credentials: 'include' });
      if (res.status === 401) {
        const refRes = await fetch('/api/auth/refresh', {
          method: 'POST',
          headers: { 'X-Requested-With': 'ChUniqueApp' },
          credentials: 'include',
        });
        if (refRes.ok) {
          const d = await refRes.json();
          setAdminAccessToken(d.accessToken);
          headers.set('Authorization', `Bearer ${d.accessToken}`);
          return fetch(url, { ...init, headers, credentials: 'include' });
        }
        setAdminAccessToken(null);
        setAdminUser(null);
      }
      return res;
    },
    [adminAccessToken, setAdminAccessToken]
  );

  const loadOverview = useCallback(async () => {
    if (!adminAccessToken) return;
    const res = await apiFetch('/api/admin/overview');
    if (res.ok) {
      setOverview(await res.json());
    }
  }, [adminAccessToken, apiFetch]);

  useEffect(() => {
    if (adminUser && adminAccessToken) {
      void loadOverview();
    }
  }, [adminUser, adminAccessToken, loadOverview]);

  const handleLogout = async () => {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: { 'X-Requested-With': 'ChUniqueApp' },
      credentials: 'include',
    });
    setAdminAccessToken(null);
    setAdminUser(null);
  };

  if (!adminUser || !adminAccessToken) {
    return (
      <AdminAuthGate
        onAuthenticated={(token, user) => {
          setAdminAccessToken(token);
          setAdminUser(user);
        }}
        onBackToStore={onBackToStore}
      />
    );
  }

  const can = (sec: AdminSection, min: 'view' | 'edit' | 'delete' = 'view') => {
    const rank = { none: 0, view: 1, edit: 2, delete: 3 };
    return (rank[adminUser.permissions[sec]] ?? 0) >= rank[min];
  };

  const navItems: Array<{ id: AdminTabId; label: string; icon: React.ReactNode; visible: boolean }> = [
    { id: 'overview', label: t.admin.tabs.overview, icon: <BarChart3 className="w-4 h-4" />, visible: can('reports') },
    { id: 'orders', label: t.admin.tabs.orders, icon: <ShoppingCart className="w-4 h-4" />, visible: can('orders') },
    { id: 'products', label: t.admin.tabs.products, icon: <Package className="w-4 h-4" />, visible: can('products') },
    { id: 'categories', label: t.admin.tabs.categories, icon: <FolderTree className="w-4 h-4" />, visible: can('categories') },
    { id: 'coupons', label: t.admin.tabs.coupons, icon: <Tag className="w-4 h-4" />, visible: can('coupons') },
    { id: 'shipping', label: t.admin.tabs.shipping, icon: <Truck className="w-4 h-4" />, visible: can('shipping') },
    { id: 'customers', label: t.admin.tabs.customers, icon: <Users className="w-4 h-4" />, visible: can('customers') },
    { id: 'cms', label: t.admin.tabs.cms, icon: <FileText className="w-4 h-4" />, visible: can('pages') },
    { id: 'settings', label: t.admin.tabs.settings, icon: <Settings className="w-4 h-4" />, visible: can('settings') },
    { id: 'users', label: t.admin.tabs.users, icon: <Shield className="w-4 h-4" />, visible: can('users') },
    { id: 'audit', label: t.admin.tabs.audit, icon: <FileText className="w-4 h-4" />, visible: can('audit') },
  ];

  const unreadCount =
    overview?.notifications.filter((n) => Number(n.is_read) === 0).length ?? 0;

  return (
    <div className="min-h-dvh flex flex-col lg:flex-row bg-stone-100 text-stone-900">
      {/* Sidebar */}
      <aside className="w-full lg:w-64 shrink-0 bg-stone-950 text-stone-200 flex flex-col justify-between">
        <div>
          <div className="p-5 border-b border-stone-800 flex items-center justify-between">
            <div>
              <h1 className="text-base font-semibold text-white">{t.admin.title}</h1>
              <p className="text-[11px] text-stone-400 mt-0.5">
                {adminUser.name} · {adminUser.role}
              </p>
            </div>
          </div>

          <nav className="p-3 space-y-1 flex lg:block overflow-x-auto">
            {navItems
              .filter((n) => n.visible)
              .map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    activeTab === item.id
                      ? 'bg-stone-800 text-amber-400'
                      : 'text-stone-300 hover:bg-stone-900 hover:text-white'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              ))}
          </nav>
        </div>

        <div className="p-4 border-t border-stone-800 space-y-2 text-xs">
          <button
            type="button"
            onClick={onBackToStore}
            className="w-full border border-stone-700 py-2 text-stone-200 hover:bg-stone-900 cursor-pointer"
          >
            {t.admin.backToStore}
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-1.5 text-stone-400 hover:text-white py-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{t.admin.logout}</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-stone-200 px-6 py-3.5 flex items-center justify-between gap-4">
          <div className="text-sm font-semibold text-stone-900">
            {navItems.find((n) => n.id === activeTab)?.label}
          </div>
          <div className="flex items-center gap-3">
            {overview && (
              <span className="hidden sm:inline text-[11px] font-mono text-stone-500">
                prices_version: v{overview.pricesVersion} · {overview.cacheMode}
              </span>
            )}
            <button
              type="button"
              onClick={toggleLang}
              className="inline-flex items-center gap-1 border border-stone-300 px-2.5 py-1 text-xs cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'EN' : 'عربي'}</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                await apiFetch('/api/admin/notifications/read', { method: 'POST' });
                await loadOverview();
              }}
              className="relative p-1.5 border border-stone-300 text-stone-700 cursor-pointer"
              title="Mark Notifications Read"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -end-1 bg-amber-700 text-white text-[10px] font-mono px-1">
                  {unreadCount}
                </span>
              )}
            </button>
          </div>
        </header>

        <div className="p-6 flex-1 overflow-y-auto">
          {activeTab === 'overview' && overview && (
            <div className="space-y-6">
              {/* KPI Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-stone-200 p-5">
                  <p className="text-xs text-stone-500">
                    {lang === 'ar' ? 'إجمالي المبيعات (USD)' : 'Total Revenue (USD)'}
                  </p>
                  <p className="mt-2 text-2xl font-mono font-semibold tabular-nums text-stone-900">
                    {formatUSD(overview.stats.totalRevenueUsd, lang)}
                  </p>
                </div>
                <div className="bg-white border border-stone-200 p-5">
                  <p className="text-xs text-stone-500">
                    {lang === 'ar' ? 'إجمالي الطلبات' : 'Total Orders'}
                  </p>
                  <p className="mt-2 text-2xl font-mono font-semibold tabular-nums text-stone-900">
                    {overview.stats.totalOrders}
                  </p>
                </div>
                <div className="bg-white border border-stone-200 p-5">
                  <p className="text-xs text-stone-500">
                    {lang === 'ar' ? 'بانتظار الدفع (Whish Money)' : 'Pending Whish Payment'}
                  </p>
                  <p className="mt-2 text-2xl font-mono font-semibold tabular-nums text-amber-700">
                    {overview.stats.pendingPaymentCount}
                  </p>
                </div>
                <div className="bg-white border border-stone-200 p-5">
                  <p className="text-xs text-stone-500">
                    {lang === 'ar' ? 'تنبيهات انخفاض المخزون' : 'Low Stock Alerts'}
                  </p>
                  <p className="mt-2 text-2xl font-mono font-semibold tabular-nums text-red-700">
                    {overview.lowStockProducts.length}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="bg-white border border-stone-200 p-5 space-y-3">
                  <h3 className="text-sm font-semibold">
                    {lang === 'ar' ? 'الأكثر مبيعاً' : 'Best-Selling Pieces'}
                  </h3>
                  <ul className="divide-y divide-stone-100 text-xs">
                    {overview.bestSellers.map((p) => (
                      <li key={String(p.id)} className="py-2 flex justify-between">
                        <span className="truncate pe-2">
                          {lang === 'ar' ? String(p.name_ar) : String(p.name_en)}
                        </span>
                        <span className="font-mono tabular-nums shrink-0">
                          {String(p.sales_count)} sold · {formatUSD(Number(p.price_usd), lang)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="bg-white border border-stone-200 p-5 space-y-3">
                  <h3 className="text-sm font-semibold flex items-center gap-2 text-amber-800">
                    <AlertTriangle className="w-4 h-4" />
                    <span>{lang === 'ar' ? 'مخزون منخفض' : 'Low Stock Products'}</span>
                  </h3>
                  <ul className="divide-y divide-stone-100 text-xs">
                    {overview.lowStockProducts.map((p) => (
                      <li key={String(p.id)} className="py-2 flex justify-between">
                        <span className="font-mono">{String(p.sku)}</span>
                        <span className="font-mono text-red-700 font-semibold">
                          {String(p.stock)} / {String(p.low_stock_threshold)}
                        </span>
                      </li>
                    ))}
                    {overview.lowStockProducts.length === 0 && (
                      <li className="py-4 text-stone-500">
                        {lang === 'ar' ? 'جميع المنتجات بمخزون كافٍ.' : 'All stock levels healthy.'}
                      </li>
                    )}
                  </ul>
                </div>

                <div className="bg-white border border-stone-200 p-5 space-y-3">
                  <h3 className="text-sm font-semibold">
                    {lang === 'ar' ? 'أحدث الإشعارات' : 'Admin Notifications'}
                  </h3>
                  <ul className="divide-y divide-stone-100 text-xs max-h-60 overflow-y-auto">
                    {overview.notifications.map((n) => (
                      <li key={String(n.id)} className="py-2">
                        <p className="font-medium text-stone-900">
                          {lang === 'ar' ? String(n.title_ar) : String(n.title_en)}
                        </p>
                        <p className="text-stone-500">
                          {lang === 'ar' ? String(n.message_ar) : String(n.message_en)}
                        </p>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'orders' && (
            <AdminOrdersTab
              apiFetch={apiFetch}
              products={products}
              canEdit={can('orders', 'edit')}
            />
          )}

          {activeTab === 'products' && (
            <AdminProductsTab
              apiFetch={apiFetch}
              categories={bootstrap.categories}
              collections={bootstrap.collections}
              canEdit={can('products', 'edit')}
              canDelete={can('products', 'delete')}
              onCatalogMutated={async () => {
                await refreshStoreData(true);
                await loadOverview();
              }}
            />
          )}

          {(activeTab === 'categories' ||
            activeTab === 'coupons' ||
            activeTab === 'shipping' ||
            activeTab === 'customers') && (
            <AdminOperationsTab
              section={activeTab}
              apiFetch={apiFetch}
              canEdit={can(activeTab, 'edit')}
              canDelete={can(activeTab, 'delete')}
              onMutated={() => refreshStoreData(true)}
            />
          )}

          {(activeTab === 'cms' || activeTab === 'settings') && (
            <AdminCmsAndSettingsTab
              mode={activeTab}
              apiFetch={apiFetch}
              canEdit={can(activeTab === 'cms' ? 'pages' : 'settings', 'edit')}
              onMutated={() => refreshStoreData(true)}
            />
          )}

          {(activeTab === 'users' || activeTab === 'audit') && (
            <AdminSecurityTab
              mode={activeTab}
              apiFetch={apiFetch}
              canEditUsers={can('users', 'edit')}
            />
          )}
        </div>
      </div>
    </div>
  );
};
