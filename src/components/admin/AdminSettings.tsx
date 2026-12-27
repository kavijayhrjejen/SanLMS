import React, { useEffect, useRef, useState } from 'react';
import { Image as ImageIcon, Save, Trash2, Upload } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiFetch } from '../../lib/api';
import { sanitizeAssetUrl } from '../../lib/urlSafety';
import { SiteSettings } from '../../types/lms';

export function AdminSettings() {
  const { siteSettings, setSiteSettingsLocal, refreshSettings, pushToast } = useAuth();
  const [form, setForm] = useState<SiteSettings>(siteSettings);
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingFavicon, setUploadingFavicon] = useState(false);

  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const faviconInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setForm(siteSettings);
  }, [siteSettings]);

  const safeLogoPreview = sanitizeAssetUrl(form.logo_url);
  const safeFaviconPreview = sanitizeAssetUrl(form.favicon_url);

  const handleAssetUpload = async (kind: 'logo' | 'favicon', file: File) => {
    const setBusy = kind === 'logo' ? setUploadingLogo : setUploadingFavicon;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('kind', kind);
      fd.append('file', file);

      const res = await apiFetch<{ url: string; settings: SiteSettings }>(
        '/api/admin/site-settings/upload-asset',
        {
          method: 'POST',
          body: fd,
        }
      );

      if (res.settings) {
        setSiteSettingsLocal(res.settings);
        setForm((prev) => ({
          ...prev,
          logo_url: res.settings.logo_url,
          favicon_url: res.settings.favicon_url,
        }));
      }
      pushToast(
        kind === 'logo' ? 'Site logo uploaded and applied' : 'Favicon uploaded and applied',
        'success'
      );
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : `Failed to upload ${kind}`,
        'warning'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveAsset = async (kind: 'logo' | 'favicon') => {
    const nextForm: SiteSettings = {
      ...form,
      logo_url: kind === 'logo' ? '' : form.logo_url,
      favicon_url: kind === 'favicon' ? '' : form.favicon_url,
    };
    setForm(nextForm);
    try {
      const res = await apiFetch<{ settings: SiteSettings }>('/api/admin/site-settings', {
        method: 'PUT',
        body: JSON.stringify(nextForm),
      });
      if (res.settings) {
        setSiteSettingsLocal(res.settings);
      }
      pushToast(kind === 'logo' ? 'Site logo removed' : 'Favicon removed', 'default');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to remove image', 'warning');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch<{ settings: SiteSettings }>('/api/admin/site-settings', {
        method: 'PUT',
        body: JSON.stringify(form),
      });
      if (res.settings) {
        setSiteSettingsLocal(res.settings);
        setForm(res.settings);
      }
      await refreshSettings();
      pushToast('Site settings saved and applied across the portal', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to save settings', 'warning');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b border-[#E4E4E7]">
        <h2 className="text-lg font-bold tracking-tight text-[#0A0A0A]">
          Site Settings
        </h2>
        <p className="text-xs text-neutral-500 mt-0.5">
          Manage academy branding, support contact, and bank account details shown across the portal.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-6 min-w-0 bg-white border border-[#E4E4E7] rounded-sm p-5 sm:p-6 space-y-5">
          <div className="pb-3 border-b border-[#E4E4E7]">
            <h3 className="text-sm font-bold text-[#0A0A0A]">Academy Branding & Support</h3>
            <p className="text-xs text-neutral-500 mt-0.5">
              Customize academy title, uploaded logo, browser favicon, and WhatsApp support link
            </p>
          </div>

          <div className="space-y-4 text-xs">
            <div>
              <label className="block font-semibold text-[#0A0A0A] mb-1">
                Site Name / Academy Title
              </label>
              <input
                type="text"
                required
                value={form.site_name}
                onChange={(e) => setForm({ ...form, site_name: e.target.value })}
                className="w-full px-3 py-2 border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-[#0A0A0A] mb-1">
                  Primary Instructor Name
                </label>
                <input
                  type="text"
                  value={form.instructor_name}
                  onChange={(e) => setForm({ ...form, instructor_name: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#0A0A0A] mb-1">
                  Active Academic Month
                </label>
                <input
                  type="text"
                  value={form.current_month}
                  onChange={(e) => setForm({ ...form, current_month: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
                />
              </div>
            </div>

            {/* Site Logo Upload */}
            <div className="space-y-2">
              <span className="block font-semibold text-[#0A0A0A]">Site Logo</span>
              <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 bg-[#F7F7F6] border border-[#E4E4E7] rounded-sm">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-12 h-12 bg-white border border-[#E4E4E7] rounded-sm flex items-center justify-center overflow-hidden shrink-0 p-1">
                    {safeLogoPreview ? (
                      <img
                        src={safeLogoPreview}
                        alt="Site logo preview"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <ImageIcon className="w-5 h-5 text-neutral-400" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="font-semibold text-[#0A0A0A]">
                      {safeLogoPreview ? 'Custom logo active' : 'No logo uploaded'}
                    </p>
                    <p className="text-[11px] text-neutral-500">
                      PNG, JPG, or WebP · Max 2 MB
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (file) handleAssetUpload('logo', file);
                    }}
                  />
                  <button
                    type="button"
                    disabled={uploadingLogo}
                    onClick={() => logoInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold bg-[#0A0A0A] text-[#F4C400] hover:bg-neutral-800 disabled:opacity-50 rounded-sm transition-colors cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {uploadingLogo
                        ? 'Uploading...'
                        : safeLogoPreview
                          ? 'Change Logo'
                          : 'Upload Logo'}
                    </span>
                  </button>
                  {safeLogoPreview && (
                    <button
                      type="button"
                      onClick={() => handleRemoveAsset('logo')}
                      className="p-1.5 border border-[#E4E4E7] bg-white hover:border-[#D81B60] hover:text-[#D81B60] rounded-sm transition-colors cursor-pointer"
                      aria-label="Remove logo"
                      title="Remove logo"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Favicon Upload */}
            <div className="space-y-2">
              <span className="block font-semibold text-[#0A0A0A]">Browser Favicon</span>
              <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 bg-[#F7F7F6] border border-[#E4E4E7] rounded-sm">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 bg-white border border-[#E4E4E7] rounded-sm flex items-center justify-center overflow-hidden shrink-0 p-1">
                    {safeFaviconPreview ? (
                      <img
                        src={safeFaviconPreview}
                        alt="Favicon preview"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <ImageIcon className="w-4 h-4 text-neutral-400" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="font-semibold text-[#0A0A0A]">
                      {safeFaviconPreview ? 'Custom favicon active' : 'No favicon uploaded'}
                    </p>
                    <p className="text-[11px] text-neutral-500">
                      PNG, ICO, or WebP (square) · Max 2 MB
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <input
                    ref={faviconInputRef}
                    type="file"
                    accept="image/png,image/x-icon,image/vnd.microsoft.icon,image/webp,image/jpeg,.ico"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (file) handleAssetUpload('favicon', file);
                    }}
                  />
                  <button
                    type="button"
                    disabled={uploadingFavicon}
                    onClick={() => faviconInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold bg-[#0A0A0A] text-[#F4C400] hover:bg-neutral-800 disabled:opacity-50 rounded-sm transition-colors cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {uploadingFavicon
                        ? 'Uploading...'
                        : safeFaviconPreview
                          ? 'Change Favicon'
                          : 'Upload Favicon'}
                    </span>
                  </button>
                  {safeFaviconPreview && (
                    <button
                      type="button"
                      onClick={() => handleRemoveAsset('favicon')}
                      className="p-1.5 border border-[#E4E4E7] bg-white hover:border-[#D81B60] hover:text-[#D81B60] rounded-sm transition-colors cursor-pointer"
                      aria-label="Remove favicon"
                      title="Remove favicon"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div>
              <label className="block font-semibold text-[#0A0A0A] mb-1">
                Support WhatsApp Link
              </label>
              <input
                type="url"
                value={form.support_whatsapp}
                onChange={(e) => setForm({ ...form, support_whatsapp: e.target.value })}
                className="w-full px-3 py-2 font-mono border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
              />
            </div>
          </div>
        </section>

        <section className="lg:col-span-6 min-w-0 bg-white border border-[#E4E4E7] rounded-sm p-5 sm:p-6 space-y-4">
          <div className="pb-3 border-b border-[#E4E4E7]">
            <h3 className="text-sm font-bold text-[#0A0A0A]">Bank Account Details</h3>
            <p className="text-xs text-neutral-500 mt-0.5">
              Displayed live on the Student Class Cards & Payments page
            </p>
          </div>

          <div className="space-y-3.5 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-[#0A0A0A] mb-1">Bank Name</label>
                <input
                  type="text"
                  required
                  value={form.bank_details.bankName}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      bank_details: { ...form.bank_details, bankName: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#0A0A0A] mb-1">Branch Name</label>
                <input
                  type="text"
                  required
                  value={form.bank_details.branchName}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      bank_details: { ...form.bank_details, branchName: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-[#0A0A0A] mb-1">Account Holder Name</label>
              <input
                type="text"
                required
                value={form.bank_details.accountName}
                onChange={(e) =>
                  setForm({
                    ...form,
                    bank_details: { ...form.bank_details, accountName: e.target.value },
                  })
                }
                className="w-full px-3 py-2 border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#0A0A0A] mb-1">Account Number</label>
              <input
                type="text"
                required
                value={form.bank_details.accountNumber}
                onChange={(e) =>
                  setForm({
                    ...form,
                    bank_details: { ...form.bank_details, accountNumber: e.target.value },
                  })
                }
                className="w-full px-3 py-2 font-mono font-semibold border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm tabular-nums"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#0A0A0A] mb-1">
                Payment Instructions
              </label>
              <textarea
                rows={3}
                value={form.bank_details.instructions}
                onChange={(e) =>
                  setForm({
                    ...form,
                    bank_details: { ...form.bank_details, instructions: e.target.value },
                  })
                }
                className="w-full px-3 py-2 border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm resize-none"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-[#E4E4E7] flex items-center justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold uppercase tracking-wide bg-[#0A0A0A] text-[#F4C400] hover:bg-neutral-800 disabled:opacity-50 rounded-sm transition-colors cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save Settings'}</span>
            </button>
          </div>
        </section>
      </form>
    </div>
  );
}
