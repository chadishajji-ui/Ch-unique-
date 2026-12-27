import React, { useCallback, useEffect, useState } from 'react';
import { Eye, Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { useT } from '../../i18n/translations';
import type { Banner, CmsPage, HomeSection, NavMenuItem, StoreSettings } from '../../shared/types';
import { ReauthModal } from './ReauthModal';

interface AdminCmsAndSettingsTabProps {
  mode: 'cms' | 'settings';
  apiFetch: (url: string, init?: RequestInit) => Promise<Response>;
  canEdit: boolean;
  onMutated: () => Promise<void>;
}

export const AdminCmsAndSettingsTab: React.FC<AdminCmsAndSettingsTabProps> = ({
  mode,
  apiFetch,
  canEdit,
  onMutated,
}) => {
  const { lang, previewDraft, setPreviewDraft } = useStore();
  const t = useT(lang);

  // CMS state
  const [pages, setPages] = useState<CmsPage[]>([]);
  const [banners, setBanners] = useState<Banner[]>([]);
  const [homeSections, setHomeSections] = useState<HomeSection[]>([]);
  const [menus, setMenus] = useState<NavMenuItem[]>([]);
  const [editingPage, setEditingPage] = useState<Partial<CmsPage> | null>(null);
  const [bannerTitleAr, setBannerTitleAr] = useState('');
  const [bannerTitleEn, setBannerTitleEn] = useState('');
  const [bannerImg, setBannerImg] = useState('');
  const [menuLoc, setMenuLoc] = useState<'header' | 'footer'>('header');
  const [menuLabelAr, setMenuLabelAr] = useState('');
  const [menuLabelEn, setMenuLabelEn] = useState('');
  const [menuUrl, setMenuUrl] = useState('/page/about');

  // Settings & Revisions state
  const [settingsForm, setSettingsForm] = useState<StoreSettings | null>(null);
  const [revisions, setRevisions] = useState<Array<Record<string, unknown>>>([]);
  const [savedNotice, setSavedNotice] = useState('');
  const [pendingSensitive, setPendingSensitive] = useState<
    ((cred: { reauthCode?: string; reauthPassword?: string }) => Promise<void>) | null
  >(null);

  const loadData = useCallback(async () => {
    if (mode === 'cms') {
      const res = await apiFetch('/api/admin/cms');
      if (res.ok) {
        const d = await res.json();
        setPages(d.pages);
        setBanners(d.banners);
        setHomeSections(d.homeSections);
        setMenus(d.menus);
      }
    } else {
      const res = await apiFetch('/api/admin/settings');
      if (res.ok) {
        const d = await res.json();
        setSettingsForm(previewDraft ? d.draft : d.published);
        setRevisions(d.revisions);
      }
    }
  }, [mode, apiFetch, previewDraft]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const insertRichTag = (field: 'content_ar' | 'content_en', snippet: string) => {
    if (!editingPage) return;
    setEditingPage({
      ...editingPage,
      [field]: `${editingPage[field] || ''}\n${snippet}`,
    });
  };

  const savePage = async () => {
    if (!editingPage) return;
    const isNew = !editingPage.id;
    const res = await apiFetch(isNew ? '/api/admin/pages' : `/api/admin/pages/${editingPage.id}`, {
      method: isNew ? 'POST' : 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(editingPage),
    });
    if (res.ok) {
      setEditingPage(null);
      await loadData();
      await onMutated();
    }
  };

  const uploadBannerImg = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const res = await apiFetch('/api/admin/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dataBase64: reader.result }),
      });
      if (res.ok) {
        const d = await res.json();
        setBannerImg(d.url);
      }
    };
    reader.readAsDataURL(file);
  };

  const saveSettings = async (
    saveMode: 'draft' | 'publish',
    cred?: { reauthCode?: string; reauthPassword?: string }
  ) => {
    if (!settingsForm) return;
    const res = await apiFetch('/api/admin/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: saveMode, settings: settingsForm, ...cred }),
    });
    if (res.status === 428) {
      setPendingSensitive(() => async (c: { reauthCode?: string; reauthPassword?: string }) =>
        saveSettings(saveMode, c)
      );
      return;
    }
    if (res.ok) {
      setSavedNotice(
        saveMode === 'draft'
          ? lang === 'ar'
            ? 'تم حفظ المسودة للمعاينة.'
            : 'Draft saved for preview.'
          : lang === 'ar'
          ? 'تم نشر الإعدادات ومسح الكاش فوراً.'
          : 'Published & cache invalidated.'
      );
      setTimeout(() => setSavedNotice(''), 3000);
      await loadData();
      await onMutated();
    }
  };

  const restoreRevision = async (revId: number) => {
    const res = await apiFetch(`/api/admin/revisions/${revId}/restore`, { method: 'POST' });
    if (res.ok) {
      await loadData();
      await onMutated();
    }
  };

  if (mode === 'cms') {
    return (
      <div className="space-y-6">
        {/* Rich Pages */}
        <div className="bg-white border border-stone-200 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">
              {lang === 'ar' ? 'الصفحات الغنية (من نحن، السياسات، إلخ)' : 'CMS Pages & Rich Text'}
            </h3>
            {canEdit && (
              <button
                type="button"
                onClick={() =>
                  setEditingPage({
                    slug: '',
                    title_ar: '',
                    title_en: '',
                    content_ar: '<p></p>',
                    content_en: '<p></p>',
                    is_published: 1,
                  })
                }
                className="inline-flex items-center gap-1.5 bg-stone-900 text-white px-3 py-1.5 text-xs cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{lang === 'ar' ? 'صفحة جديدة' : 'New Page'}</span>
              </button>
            )}
          </div>
          <div className="divide-y divide-stone-100 text-xs">
            {pages.map((p) => (
              <div key={p.id} className="py-2.5 flex items-center justify-between">
                <span>
                  <strong className="font-mono">/page/{p.slug}</strong> · {p.title_ar} / {p.title_en}
                </span>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => setEditingPage(p)}
                    className="underline font-medium cursor-pointer"
                  >
                    {t.common.edit}
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Home Sections Ordering & Visibility */}
        <div className="bg-white border border-stone-200 p-5 space-y-4">
          <h3 className="text-sm font-semibold">
            {lang === 'ar' ? 'ترتيب ونصوص أقسام الصفحة الرئيسية' : 'Homepage Sections & Order'}
          </h3>
          <div className="space-y-3">
            {homeSections.map((sec) => (
              <div key={sec.id} className="border border-stone-200 p-3 grid grid-cols-1 md:grid-cols-6 gap-2 text-xs items-center">
                <span className="font-mono font-semibold">{sec.section_key}</span>
                <input
                  value={sec.title_ar}
                  onChange={(e) =>
                    setHomeSections((prev) =>
                      prev.map((s) => (s.id === sec.id ? { ...s, title_ar: e.target.value } : s))
                    )
                  }
                  className="border border-stone-300 px-2 py-1"
                />
                <input
                  value={sec.title_en}
                  onChange={(e) =>
                    setHomeSections((prev) =>
                      prev.map((s) => (s.id === sec.id ? { ...s, title_en: e.target.value } : s))
                    )
                  }
                  className="border border-stone-300 px-2 py-1"
                />
                <input
                  type="number"
                  value={sec.sort_order}
                  onChange={(e) =>
                    setHomeSections((prev) =>
                      prev.map((s) =>
                        s.id === sec.id ? { ...s, sort_order: Number(e.target.value) } : s
                      )
                    )
                  }
                  className="border border-stone-300 px-2 py-1 font-mono"
                />
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={sec.is_visible === 1}
                    onChange={(e) =>
                      setHomeSections((prev) =>
                        prev.map((s) =>
                          s.id === sec.id ? { ...s, is_visible: e.target.checked ? 1 : 0 } : s
                        )
                      )
                    }
                  />
                  <span>{lang === 'ar' ? 'ظاهر' : 'Visible'}</span>
                </label>
                {canEdit && (
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/admin/home-sections/${sec.id}`, {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(sec),
                      });
                      await onMutated();
                    }}
                    className="bg-stone-900 text-white py-1 px-3 cursor-pointer"
                  >
                    {t.common.save}
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Banners & Menus */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-stone-200 p-5 space-y-4">
            <h3 className="text-sm font-semibold">
              {lang === 'ar' ? 'البانرات الإعلانية' : 'Promotional Banners'}
            </h3>
            {canEdit && (
              <div className="grid grid-cols-2 gap-2 text-xs">
                <input
                  placeholder="Title AR"
                  value={bannerTitleAr}
                  onChange={(e) => setBannerTitleAr(e.target.value)}
                  className="border px-2.5 py-1.5"
                />
                <input
                  placeholder="Title EN"
                  value={bannerTitleEn}
                  onChange={(e) => setBannerTitleEn(e.target.value)}
                  className="border px-2.5 py-1.5"
                />
                <input type="file" accept="image/*" onChange={uploadBannerImg} className="col-span-2" />
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch('/api/admin/banners', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        title_ar: bannerTitleAr,
                        title_en: bannerTitleEn,
                        image_url: bannerImg || '/src/assets/images/hero_antiques_atelier_1798391615454.jpg',
                      }),
                    });
                    setBannerTitleAr('');
                    setBannerTitleEn('');
                    await loadData();
                    await onMutated();
                  }}
                  className="col-span-2 bg-stone-900 text-white py-1.5"
                >
                  {t.common.create}
                </button>
              </div>
            )}
            <ul className="divide-y text-xs">
              {banners.map((b) => (
                <li key={b.id} className="py-2 flex justify-between items-center">
                  <span>
                    {b.title_ar} / {b.title_en}
                  </span>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/admin/banners/${b.id}`, { method: 'DELETE' });
                        await loadData();
                        await onMutated();
                      }}
                      className="text-red-700"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>

          <div className="bg-white border border-stone-200 p-5 space-y-4">
            <h3 className="text-sm font-semibold">
              {lang === 'ar' ? 'قوائم التصفح والتذييل' : 'Header & Footer Menus'}
            </h3>
            {canEdit && (
              <div className="grid grid-cols-2 gap-2 text-xs">
                <select
                  value={menuLoc}
                  onChange={(e) => setMenuLoc(e.target.value as 'header' | 'footer')}
                  className="border px-2.5 py-1.5"
                >
                  <option value="header">Header</option>
                  <option value="footer">Footer</option>
                </select>
                <input
                  placeholder="/catalog or /page/about"
                  value={menuUrl}
                  onChange={(e) => setMenuUrl(e.target.value)}
                  className="border px-2.5 py-1.5 font-mono"
                />
                <input
                  placeholder="Label AR"
                  value={menuLabelAr}
                  onChange={(e) => setMenuLabelAr(e.target.value)}
                  className="border px-2.5 py-1.5"
                />
                <input
                  placeholder="Label EN"
                  value={menuLabelEn}
                  onChange={(e) => setMenuLabelEn(e.target.value)}
                  className="border px-2.5 py-1.5"
                />
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch('/api/admin/menus', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        location: menuLoc,
                        label_ar: menuLabelAr,
                        label_en: menuLabelEn,
                        url: menuUrl,
                      }),
                    });
                    setMenuLabelAr('');
                    setMenuLabelEn('');
                    await loadData();
                    await onMutated();
                  }}
                  className="col-span-2 bg-stone-900 text-white py-1.5"
                >
                  {t.common.create}
                </button>
              </div>
            )}
            <ul className="divide-y text-xs">
              {menus.map((m) => (
                <li key={m.id} className="py-2 flex justify-between items-center">
                  <span>
                    [{m.location}] {m.label_ar} / {m.label_en} → <span className="font-mono">{m.url}</span>
                  </span>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/admin/menus/${m.id}`, { method: 'DELETE' });
                        await loadData();
                        await onMutated();
                      }}
                      className="text-red-700"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Rich Text Page Editor Modal */}
        {editingPage && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto bg-white border p-6 space-y-4 text-xs">
              <h3 className="text-base font-semibold">{lang === 'ar' ? 'محرر الصفحة الغنية' : 'Rich Page Editor'}</h3>
              <div className="grid grid-cols-3 gap-2">
                <input
                  placeholder="slug (e.g. warranty)"
                  value={editingPage.slug || ''}
                  onChange={(e) => setEditingPage({ ...editingPage, slug: e.target.value })}
                  className="border px-2.5 py-1.5 font-mono"
                />
                <input
                  placeholder="Title AR"
                  value={editingPage.title_ar || ''}
                  onChange={(e) => setEditingPage({ ...editingPage, title_ar: e.target.value })}
                  className="border px-2.5 py-1.5"
                />
                <input
                  placeholder="Title EN"
                  value={editingPage.title_en || ''}
                  onChange={(e) => setEditingPage({ ...editingPage, title_en: e.target.value })}
                  className="border px-2.5 py-1.5"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold">Content AR (HTML)</span>
                  <div className="space-x-1">
                    <button type="button" onClick={() => insertRichTag('content_ar', '<h2>عنوان فرعي</h2>')} className="border px-1.5 py-0.5">H2</button>
                    <button type="button" onClick={() => insertRichTag('content_ar', '<strong>نص عريض</strong>')} className="border px-1.5 py-0.5">B</button>
                    <button type="button" onClick={() => insertRichTag('content_ar', '<ul><li>نقطة</li></ul>')} className="border px-1.5 py-0.5">List</button>
                    <button type="button" onClick={() => insertRichTag('content_ar', '<a href="/catalog">رابط</a>')} className="border px-1.5 py-0.5">Link</button>
                  </div>
                </div>
                <textarea
                  rows={4}
                  value={editingPage.content_ar || ''}
                  onChange={(e) => setEditingPage({ ...editingPage, content_ar: e.target.value })}
                  className="w-full border p-2 font-mono"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold">Content EN (HTML)</span>
                  <div className="space-x-1">
                    <button type="button" onClick={() => insertRichTag('content_en', '<h2>Section Heading</h2>')} className="border px-1.5 py-0.5">H2</button>
                    <button type="button" onClick={() => insertRichTag('content_en', '<strong>Bold</strong>')} className="border px-1.5 py-0.5">B</button>
                    <button type="button" onClick={() => insertRichTag('content_en', '<ul><li>Item</li></ul>')} className="border px-1.5 py-0.5">List</button>
                    <button type="button" onClick={() => insertRichTag('content_en', '<a href="/catalog">Link</a>')} className="border px-1.5 py-0.5">Link</button>
                  </div>
                </div>
                <textarea
                  rows={4}
                  value={editingPage.content_en || ''}
                  onChange={(e) => setEditingPage({ ...editingPage, content_en: e.target.value })}
                  className="w-full border p-2 font-mono"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setEditingPage(null)} className="border px-4 py-2">
                  {t.common.cancel}
                </button>
                <button type="button" onClick={savePage} className="bg-stone-900 text-white px-5 py-2">
                  {t.common.save}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (!settingsForm) return <p className="text-xs text-stone-500">{t.common.loading}</p>;

  return (
    <div className="space-y-6">
      {/* Draft / Live Preview / Publish Bar */}
      <div className="bg-white border border-stone-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={previewDraft}
              onChange={(e) => setPreviewDraft(e.target.checked)}
            />
            <Eye className="w-4 h-4 text-amber-700" />
            <span>
              {lang === 'ar' ? 'تفعيل المعاينة الفورية للمسودة' : 'Live Draft Preview'}
            </span>
          </label>
          {savedNotice && <span className="text-xs text-emerald-700 font-medium">{savedNotice}</span>}
        </div>
        {canEdit && (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void saveSettings('draft')}
              className="border border-stone-300 px-3.5 py-2 text-xs font-medium hover:border-stone-900 cursor-pointer"
            >
              {lang === 'ar' ? 'حفظ كمسودة' : 'Save Draft'}
            </button>
            <button
              type="button"
              onClick={() => void saveSettings('publish')}
              className="inline-flex items-center gap-1.5 bg-stone-900 px-4 py-2 text-xs font-medium text-white hover:bg-stone-800 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'نشر فوري للمتجر' : 'Publish Changes'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Store Identity, Theme Colors & Fonts, WhatsApp & Whish Money */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
        <div className="bg-white border border-stone-200 p-5 space-y-3">
          <h3 className="text-sm font-semibold">
            {lang === 'ar' ? 'الهوية والألوان والخطوط (No-Code Theme)' : 'Identity, Colors & Typography'}
          </h3>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block mb-1">Store Name AR</label>
              <input
                value={settingsForm.store_identity.name_ar}
                onChange={(e) =>
                  setSettingsForm({
                    ...settingsForm,
                    store_identity: { ...settingsForm.store_identity, name_ar: e.target.value },
                  })
                }
                className="w-full border px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="block mb-1">Store Name EN</label>
              <input
                value={settingsForm.store_identity.name_en}
                onChange={(e) =>
                  setSettingsForm({
                    ...settingsForm,
                    store_identity: { ...settingsForm.store_identity, name_en: e.target.value },
                  })
                }
                className="w-full border px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="block mb-1">Canvas Background</label>
              <input
                type="color"
                value={settingsForm.theme.bg_canvas}
                onChange={(e) =>
                  setSettingsForm({
                    ...settingsForm,
                    theme: { ...settingsForm.theme, bg_canvas: e.target.value },
                  })
                }
                className="w-full h-9 border"
              />
            </div>
            <div>
              <label className="block mb-1">Accent Color (Gold/Brass)</label>
              <input
                type="color"
                value={settingsForm.theme.accent_color}
                onChange={(e) =>
                  setSettingsForm({
                    ...settingsForm,
                    theme: { ...settingsForm.theme, accent_color: e.target.value },
                  })
                }
                className="w-full h-9 border"
              />
            </div>
          </div>
        </div>

        <div className="bg-white border border-stone-200 p-5 space-y-3">
          <h3 className="text-sm font-semibold">
            {lang === 'ar' ? 'إعدادات WhatsApp و Whish Money' : 'WhatsApp & Whish Money'}
          </h3>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block mb-1">WhatsApp Phone</label>
              <input
                dir="ltr"
                value={settingsForm.whatsapp.phone}
                onChange={(e) =>
                  setSettingsForm({
                    ...settingsForm,
                    whatsapp: { ...settingsForm.whatsapp, phone: e.target.value },
                  })
                }
                className="w-full border px-2.5 py-1.5 font-mono"
              />
            </div>
            <div>
              <label className="block mb-1">Whish Money Account ID</label>
              <input
                dir="ltr"
                value={settingsForm.whish_money.account_id}
                onChange={(e) =>
                  setSettingsForm({
                    ...settingsForm,
                    whish_money: { ...settingsForm.whish_money, account_id: e.target.value },
                  })
                }
                className="w-full border px-2.5 py-1.5 font-mono"
              />
            </div>
            <div className="col-span-2">
              <label className="block mb-1">Preparing Template AR ("بدأ تجهيز طلبيتك")</label>
              <textarea
                rows={2}
                value={settingsForm.whatsapp.preparing_ar}
                onChange={(e) =>
                  setSettingsForm({
                    ...settingsForm,
                    whatsapp: { ...settingsForm.whatsapp, preparing_ar: e.target.value },
                  })
                }
                className="w-full border p-2"
              />
            </div>
            <div className="col-span-2">
              <label className="block mb-1">Preparing Template EN</label>
              <textarea
                rows={2}
                value={settingsForm.whatsapp.preparing_en}
                onChange={(e) =>
                  setSettingsForm({
                    ...settingsForm,
                    whatsapp: { ...settingsForm.whatsapp, preparing_en: e.target.value },
                  })
                }
                className="w-full border p-2"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Undo / Archived Revisions */}
      <div className="bg-white border border-stone-200 p-5 space-y-3">
        <h3 className="text-sm font-semibold">
          {lang === 'ar' ? 'التراجع والنسخ المؤرشفة (Undo Revisions)' : 'Content Revisions & Undo'}
        </h3>
        <div className="divide-y divide-stone-100 text-xs max-h-60 overflow-y-auto">
          {revisions.map((rev) => (
            <div key={String(rev.id)} className="py-2 flex items-center justify-between">
              <span>
                <strong className="font-mono">{String(rev.entity_type)}</strong> #{String(rev.entity_id)} · {String(rev.changed_by)} · {String(rev.created_at)}
              </span>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => void restoreRevision(Number(rev.id))}
                  className="inline-flex items-center gap-1 border border-stone-300 px-2.5 py-1 hover:border-stone-900 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>{lang === 'ar' ? 'تراجع واستعادة' : 'Undo / Restore'}</span>
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      <ReauthModal
        open={Boolean(pendingSensitive)}
        onClose={() => setPendingSensitive(null)}
        onConfirm={async (cred) => {
          if (pendingSensitive) await pendingSensitive(cred);
        }}
      />
    </div>
  );
};
