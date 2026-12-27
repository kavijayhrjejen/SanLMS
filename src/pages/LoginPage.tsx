import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, Lock, MessageCircle, ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { sanitizeAssetUrl, sanitizeExternalUrl } from '../lib/urlSafety';

export function LoginPage() {
  const { user, settingsLoaded, siteSettings, configStatus, login, register, refreshSettings } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Registration fields
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [school, setSchool] = useState('');
  const [district, setDistrict] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const reason = searchParams.get('reason');
  const safeLogoUrl = sanitizeAssetUrl(siteSettings.logo_url);
  const safeWhatsApp = sanitizeExternalUrl(siteSettings.support_whatsapp);

  useEffect(() => {
    refreshSettings();
  }, [refreshSettings]);

  useEffect(() => {
    if (user) {
      navigate(user.role === 'admin' ? '/admin' : '/dashboard', { replace: true });
    }
  }, [user, navigate]);

  const initials = siteSettings.site_name
    .split(' ')
    .filter(Boolean)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      const signedIn = await login(email, password);
      navigate(signedIn.role === 'admin' ? '/admin' : '/dashboard', { replace: true });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      const res = await register({
        fullName,
        email,
        password,
        phone,
        school,
        district,
      });
      setSuccessMsg(
        res.studentCode
          ? `${res.message} Student ID: ${res.studentCode}`
          : res.message
      );
      setMode('login');
      setPassword('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[100dvh] w-full overflow-x-clip bg-[#F7F7F6] text-[#0A0A0A] flex flex-col items-center justify-center px-4 py-10 sm:px-6">
      <main className="w-full max-w-md space-y-6">
        {/* Dynamic Academy Logo & Brand Mark (synced with Admin Site Settings) */}
        <div className="flex flex-col items-center text-center gap-3 min-h-[88px] justify-center">
          {!settingsLoaded && !siteSettings.site_name ? (
            <>
              <div className="w-12 h-12 bg-[#E4E4E7] rounded-sm animate-pulse" />
              <div className="h-5 w-40 bg-[#E4E4E7] rounded-sm animate-pulse" />
            </>
          ) : (
            <>
              {safeLogoUrl ? (
                <img
                  src={safeLogoUrl}
                  alt={siteSettings.site_name ? `${siteSettings.site_name} logo` : 'Portal logo'}
                  referrerPolicy="no-referrer"
                  className="h-14 max-w-[220px] object-contain"
                />
              ) : (
                <div className="w-12 h-12 bg-[#0A0A0A] text-[#F4C400] border border-[#0A0A0A] rounded-sm flex items-center justify-center font-bold text-base tracking-tight">
                  {initials || 'LMS'}
                </div>
              )}
              {siteSettings.site_name && (
                <h1 className="text-lg font-bold tracking-tight text-[#0A0A0A]">
                  {siteSettings.site_name}
                </h1>
              )}
            </>
          )}
        </div>

        {/* Single Device / Session Lock Alert */}
        {reason === 'logged_in_elsewhere' && (
          <div
            role="alert"
            className="bg-[#0A0A0A] text-white border-l-4 border-[#D81B60] rounded-sm p-4 flex items-start gap-3 text-xs"
          >
            <ShieldAlert className="w-4 h-4 text-[#F4C400] shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-white">
                Your account was signed in on another device.
              </p>
              <p className="text-neutral-300 mt-1">
                Only one active session is allowed per student account. Sign in again to continue on this device.
              </p>
            </div>
          </div>
        )}

        {/* Environment Readiness Notice when Supabase keys aren't set yet */}
        {!configStatus.supabaseConfigured && (
          <div className="bg-white border border-[#D81B60] rounded-sm p-4 text-xs space-y-1.5">
            <div className="flex items-center gap-2 font-semibold text-[#D81B60]">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Supabase Environment Variables Not Configured</span>
            </div>
            <p className="text-neutral-600 leading-relaxed">
              Add <code className="font-mono text-[#0A0A0A]">NEXT_PUBLIC_SUPABASE_URL</code>,{' '}
              <code className="font-mono text-[#0A0A0A]">NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code>, and{' '}
              <code className="font-mono text-[#0A0A0A]">SUPABASE_SECRET_KEY</code> to your environment secrets and run{' '}
              <code className="font-mono text-[#0A0A0A]">supabase/migration.sql</code> in Supabase SQL Editor.
            </p>
          </div>
        )}

        {/* Auth Card (Sign In / Student Registration) */}
        <div className="bg-white border border-[#E4E4E7] rounded-sm overflow-hidden">
          <div className="grid grid-cols-2 border-b border-[#E4E4E7] bg-[#F7F7F6]">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setErrorMsg(null);
              }}
              className={`py-3 text-xs font-semibold transition-colors cursor-pointer ${
                mode === 'login'
                  ? 'bg-white text-[#0A0A0A] border-b-2 border-[#D81B60]'
                  : 'text-neutral-500 hover:text-[#0A0A0A]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setErrorMsg(null);
                setSuccessMsg(null);
              }}
              className={`py-3 text-xs font-semibold transition-colors cursor-pointer ${
                mode === 'register'
                  ? 'bg-white text-[#0A0A0A] border-b-2 border-[#D81B60]'
                  : 'text-neutral-500 hover:text-[#0A0A0A]'
              }`}
            >
              Student Registration
            </button>
          </div>

          <div className="p-6 space-y-4">
            {errorMsg && (
              <div
                role="alert"
                className="p-3 bg-[#F7F7F6] border-l-2 border-[#D81B60] text-xs text-[#D81B60] font-medium"
              >
                {errorMsg}
              </div>
            )}

            {successMsg && (
              <div className="p-3 bg-[#0A0A0A] text-white border-l-2 border-[#F4C400] text-xs">
                {successMsg}
              </div>
            )}

            {mode === 'login' ? (
              <form onSubmit={handleLoginSubmit} className="space-y-4 text-xs">
                <div>
                  <label
                    htmlFor="login-email"
                    className="block font-semibold text-[#0A0A0A] mb-1.5"
                  >
                    Email Address
                  </label>
                  <input
                    id="login-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3 py-2.5 bg-white border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm text-[#0A0A0A]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="login-password"
                    className="block font-semibold text-[#0A0A0A] mb-1.5"
                  >
                    Password
                  </label>
                  <input
                    id="login-password"
                    type="password"
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-3 py-2.5 bg-white border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm text-[#0A0A0A]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-bold uppercase tracking-wide bg-[#0A0A0A] text-[#F4C400] hover:bg-neutral-800 disabled:opacity-50 rounded-sm transition-colors cursor-pointer"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>{submitting ? 'Signing In...' : 'Sign In to Portal'}</span>
                </button>
              </form>
            ) : (
              <form onSubmit={handleRegisterSubmit} className="space-y-3.5 text-xs">
                <div>
                  <label
                    htmlFor="reg-full-name"
                    className="block font-semibold text-[#0A0A0A] mb-1"
                  >
                    Full Name
                  </label>
                  <input
                    id="reg-full-name"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3 py-2 border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="reg-email"
                      className="block font-semibold text-[#0A0A0A] mb-1"
                    >
                      Email Address
                    </label>
                    <input
                      id="reg-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full px-3 py-2 border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="reg-phone"
                      className="block font-semibold text-[#0A0A0A] mb-1"
                    >
                      WhatsApp Phone
                    </label>
                    <input
                      id="reg-phone"
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full px-3 py-2 font-mono border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm tabular-nums"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="reg-school"
                      className="block font-semibold text-[#0A0A0A] mb-1"
                    >
                      School
                    </label>
                    <input
                      id="reg-school"
                      type="text"
                      value={school}
                      onChange={(e) => setSchool(e.target.value)}
                      className="w-full px-3 py-2 border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="reg-district"
                      className="block font-semibold text-[#0A0A0A] mb-1"
                    >
                      District
                    </label>
                    <input
                      id="reg-district"
                      type="text"
                      value={district}
                      onChange={(e) => setDistrict(e.target.value)}
                      className="w-full px-3 py-2 border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="reg-password"
                    className="block font-semibold text-[#0A0A0A] mb-1"
                  >
                    Password (min 6 characters)
                  </label>
                  <input
                    id="reg-password"
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-3 py-2 border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 text-xs font-bold uppercase tracking-wide bg-[#0A0A0A] text-[#F4C400] hover:bg-neutral-800 disabled:opacity-50 rounded-sm transition-colors cursor-pointer"
                >
                  {submitting ? 'Submitting Registration...' : 'Request Student Account'}
                </button>
              </form>
            )}
          </div>
        </div>

        {/* Direct WhatsApp Support Link */}
        {safeWhatsApp && (
          <div className="text-center">
            <a
              href={safeWhatsApp}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 text-xs text-neutral-600 hover:text-[#D81B60] transition-colors font-medium"
            >
              <MessageCircle className="w-3.5 h-3.5 text-[#D81B60]" />
              <span>Need help signing in? Contact Support on WhatsApp</span>
            </a>
          </div>
        )}
      </main>
    </div>
  );
}
