import React, { useEffect, useMemo, useState } from 'react';
import {
  UtensilsCrossed,
  Eye,
  EyeOff,
  ShieldCheck,
  ArrowRight,
  AlertCircle,
  KeyRound,
  Languages,
  Sun,
  Moon,
  Delete,
  ArrowLeft,
  Crown,
  Users,
} from 'lucide-react';
import { Employee } from '../../types';
import { dataService } from '../../services/dataService';
import { classifySaasKey, isRestaurantCloudSaasMode, normalizeTenantDomainInput, RESTAURANT_GENERIC_DOMAIN, restaurantSaasService, getRestaurantTenantDomain, setRestaurantTenantDomain } from '../../services/saasSubscriptionService';
import { useLanguage, Language } from '../../context/LanguageContext';
import { useTheme } from '../../context/ThemeContext';
import { logoHeightPx } from '../../utils/logoImage';
import { RecoveryKeyGateOverlay } from './RecoveryKeyGate';

interface RestaurantLoginViewProps {
  onLoginSuccess: (user: Employee) => void;
}

const LAST_STAFF_KEY = 'df_last_staff_id';

export const RestaurantLoginView: React.FC<RestaurantLoginViewProps> = ({ onLoginSuccess }) => {
  const { language, isEn, isRoman, setLanguage, t } = useLanguage();
  const fontCls = isEn ? '' : 'font-urdu';
  const { isDark, toggleTheme } = useTheme();
  const settings = dataService.getSettings();

  const [loginId, setLoginId] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [showRecoveryKey, setShowRecoveryKey] = useState<boolean>(false);
  const [showRecoveryNewPwd, setShowRecoveryNewPwd] = useState<boolean>(false);
  const [showSetupPassword, setShowSetupPassword] = useState<boolean>(false);
  const [showSetupConfirm, setShowSetupConfirm] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [showRecovery, setShowRecovery] = useState<boolean>(false);
  const [recoveryInput, setRecoveryInput] = useState<string>('');
  const [recoveryVerified, setRecoveryVerified] = useState<boolean>(false);
  const [recoveryToken, setRecoveryToken] = useState<string>('');
  const [recoveryNewPwd, setRecoveryNewPwd] = useState<string>('');
  const [recoveryMsg, setRecoveryMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [recoveryBusy, setRecoveryBusy] = useState<boolean>(false);
  const [pendingRecoveryKey, setPendingRecoveryKey] = useState<{ key: string; proceed: () => void } | null>(null);
  const [loginDomain, setLoginDomain] = useState<string>('');
  const [showLoginDomain, setShowLoginDomain] = useState<boolean>(false);
  const [recoveryDomain, setRecoveryDomain] = useState<string>('');
  const [recoveryShop, setRecoveryShop] = useState<{ domain?: string; shopName?: string } | null>(null);
  const [recoveryDomainUsed, setRecoveryDomainUsed] = useState<string>('');
  // ONE authoritative configured check: a local credential verifier / the
  // persisted configured flag, OR a provisioned cloud tenant (its admin
  // password lives server-side and verify-tenant-login authenticates it).
  // Either means LOGIN, never the first-run setup form.
  const computeConfigured = () =>
    dataService.isOwnerConfigured() || restaurantSaasService.getSaasCache() != null;
  const [needsSetup, setNeedsSetup] = useState<boolean>(() => !computeConfigured());

  // Employee records hydrate asynchronously (IndexedDB + cloud pull), so a
  // mount-time read can see an empty store on an already-configured device.
  // Re-derive whenever data lands; once configured, stay on login.
  useEffect(() => {
    const recheck = () => {
      if (computeConfigured()) {
        setNeedsSetup(false);
        setMode('owner');
      }
    };
    recheck();
    window.addEventListener('restaurant_db_ready', recheck);
    window.addEventListener('restaurant_data_updated', recheck);
    return () => {
      window.removeEventListener('restaurant_db_ready', recheck);
      window.removeEventListener('restaurant_data_updated', recheck);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [setupPassword, setSetupPassword] = useState<string>('');
  const [setupConfirm, setSetupConfirm] = useState<string>('');
  const [setupMsg, setSetupMsg] = useState<string>('');

  // Smart staff login: tiles for staff who have a PIN verifier set.
  const [staffTick, setStaffTick] = useState(0);
  useEffect(() => {
    const refresh = () => setStaffTick(t => t + 1);
    window.addEventListener('restaurant_db_ready', refresh);
    window.addEventListener('restaurant_data_updated', refresh);
    return () => {
      window.removeEventListener('restaurant_db_ready', refresh);
      window.removeEventListener('restaurant_data_updated', refresh);
    };
  }, []);
  const staffWithPin = useMemo(
    () => dataService.getEmployees().filter(e => e.isActive && (e.pinHash || e.passwordHash)),
    [staffTick]
  );
  const [mode, setMode] = useState<'staff' | 'owner'>(() => (staffWithPin.length > 0 ? 'staff' : 'owner'));
  const [selectedStaff, setSelectedStaff] = useState<Employee | null>(() => {
    try {
      const last = localStorage.getItem(LAST_STAFF_KEY);
      return staffWithPin.find(e => e.employeeId === last) || null;
    } catch {
      return null;
    }
  });
  const [pin, setPin] = useState<string>('');
  const [lockRemaining, setLockRemaining] = useState<number>(0);

  // Lockout countdown for the selected staff / owner ID.
  const activeLockId = mode === 'staff' ? (selectedStaff?.employeeId || '') : loginId.trim();
  useEffect(() => {
    if (!activeLockId) { setLockRemaining(0); return; }
    const tick = () => {
      try {
        const lock = JSON.parse(localStorage.getItem(`df_login_lock_${activeLockId.toLowerCase()}`) || 'null') as { until: number } | null;
        setLockRemaining(lock && lock.until > Date.now() ? Math.ceil((lock.until - Date.now()) / 1000) : 0);
      } catch {
        setLockRemaining(0);
      }
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [activeLockId, isLoading]);

  const handleOwnerSetup = (e: React.FormEvent) => {
    e.preventDefault();
    const pwd = setupPassword.trim();
    if (pwd.length < 6) {
      setSetupMsg(isRoman ? 'Password kam az kam 6 haroof ka ho.' : isEn ? 'Password must be at least 6 characters.' : 'پاس ورڈ کم از کم 6 حروف کا ہو۔');
      return;
    }
    if (pwd !== setupConfirm.trim()) {
      setSetupMsg(isRoman ? 'Password apas me nahi miltay.' : isEn ? 'Passwords do not match.' : 'پاس ورڈ آپس میں نہیں ملتے۔');
      return;
    }
    const res = dataService.setupOwnerCredential(pwd);
    if (!res.success) {
      setSetupMsg(res.message || 'Setup failed.');
      return;
    }
    // Success AND "already configured" both land on the login view — the
    // owner must never be trapped on the setup form.
    setSetupPassword('');
    setSetupConfirm('');
    setNeedsSetup(false);
    setSetupMsg('');
    setMode('owner');
    setLoginId('admin');
    setErrorMessage(
      res.alreadyConfigured
        ? (isRoman ? 'Password pehle se set hai — apne password se login karo.' : isEn ? 'A password is already set — sign in with it.' : 'پاس ورڈ پہلے سے سیٹ ہے — اپنے پاس ورڈ سے لاگ ان کریں۔')
        : (isRoman ? 'Owner password set ho gaya — ab login karo.' : isEn ? 'Owner password set. Please sign in.' : 'مالک کا پاس ورڈ سیٹ ہو گیا — اب لاگ ان کریں۔')
    );
  };

  const doVerifyRecovery = async (val: string, domain?: string) => {
    setRecoveryBusy(true);
    setRecoveryMsg(null);
    const res = await restaurantSaasService.verifyRecoveryKey(val, { domain });
    setRecoveryBusy(false);
    setRecoveryVerified(res.verified);
    setRecoveryToken(res.recoveryToken || '');
    if (res.verified) {
      setRecoveryShop(null);
      setRecoveryDomainUsed(res.domain || domain || '');
      setRecoveryMsg({
        ok: true,
        text: res.shopName ? `Shop mil gayi: ${res.shopName} — ${res.message}` : res.message,
      });
    } else {
      if (res.needsDomain && !recoveryDomain) {
        const cur = getRestaurantTenantDomain();
        if (cur !== RESTAURANT_GENERIC_DOMAIN) setRecoveryDomain(cur);
      }
      setRecoveryMsg({ ok: false, text: res.message });
    }
  };

  const handleVerifyRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = recoveryInput.trim();
    if (!val) return;
    // License key: identify the shop first and confirm it, so a correct
    // key on the wrong domain never reads as "key ghalat hai".
    if (classifySaasKey(val) === 'license' && !recoveryShop) {
      setRecoveryBusy(true);
      setRecoveryMsg(null);
      const found = await restaurantSaasService.resolveKey(val);
      setRecoveryBusy(false);
      if (found.found) {
        setRecoveryShop(found);
        return;
      }
      if (!found.offline) {
        setRecoveryMsg({ ok: false, text: found.message });
        return;
      }
      // Offline: server auto-detect on verify is the fallback.
    }
    await doVerifyRecovery(val, recoveryShop?.domain || recoveryDomain || undefined);
  };

  const handleSaveRecoveredPwd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recoveryVerified) return;
    const np = recoveryNewPwd.trim();
    if (np.length < 6) {
      setRecoveryMsg({ ok: false, text: 'Password kam az kam 6 haroof ka ho.' });
      return;
    }
    setRecoveryBusy(true);
    const owner = dataService.getEmployees().find(e => e.role === 'admin');
    const up = await restaurantSaasService.updatePasswordWithRecovery({
      username: (owner as any)?.username || 'admin',
      newPassword: np,
      recoveryToken,
      domain: recoveryDomainUsed || undefined,
    });
    setRecoveryBusy(false);
    if (!up.ok) {
      setRecoveryMsg({ ok: false, text: up.message || 'Password tabdeel nahi ho saka — dobara koshish karein.' });
      return;
    }
    const res = dataService.resetAdminPassword(np);
    if (!res.success) {
      setRecoveryMsg({ ok: false, text: res.message || 'Password bohat chhota hai.' });
      return;
    }
    const finishReset = () => {
      setLoginId(res.username || 'admin');
      // Never echo a recovered password back into the login form state.
      setPassword('');
      setRecoveryNewPwd('');
      setRecoveryToken('');
      setShowRecovery(false);
      setMode('owner');
      setErrorMessage('');
    };
    if (up.recoveryKey) {
      setPendingRecoveryKey({ key: up.recoveryKey, proceed: finishReset });
    } else {
      finishReset();
    }
  };

  // Shared login attempt (cloud SaaS verify first, then local verifier).
  // Used by both the owner form and the staff PIN pad — same lockout rules.
  const attemptLogin = (cleanId: string, cleanPass: string) => {
    setErrorMessage('');
    if (!cleanId || !cleanPass) {
      setErrorMessage(
        isRoman
          ? 'Pehle staff chuno aur PIN dalo.'
          : isEn
            ? 'Please enter your User ID / Email and Password or PIN.'
            : 'براہ کرم اپنی یوزر آئی ڈی / ای میل اور پاس ورڈ یا پن درج کریں۔'
      );
      return;
    }

    // Brute-force lockout: 5 failures lock this login ID for 5 minutes.
    const lockKey = `df_login_lock_${cleanId.toLowerCase()}`;
    try {
      const lock = JSON.parse(localStorage.getItem(lockKey) || 'null') as { fails: number; until: number } | null;
      if (lock && lock.until > Date.now()) {
        const mins = Math.ceil((lock.until - Date.now()) / 60000);
        setErrorMessage(isRoman ? `Bohat zyada ghalat koshishain — ${mins} minute baad try karo.` : isEn ? `Too many failed attempts. Try again in ${mins} minute(s).` : `بہت زیادہ ناکام کوششیں — ${mins} منٹ بعد کوشش کریں۔`);
        return;
      }
    } catch {}

    setIsLoading(true);

    setTimeout(async () => {
      let user: Employee | null = null;
      let cloudRejected = false;
      // Transient cloud failure (rate limit / server error / offline):
      // never report it as wrong credentials and never count it toward
      // the brute-force lockout.
      let cloudTransient = false;
      let retryAfterSec = 0;
      let cloudNeedsDomain = false;
      let cloudMessage = '';
      try {
        if (mode === 'staff') throw new Error('local-pin');
        // Domain optional in cloud mode (2026-12-28 defect): username+
        // password find the shop server-side, so a wrong/stale domain no
        // longer reads as wrong credentials. Explicit domain (needsDomain
        // retry) and non-cloud logins keep the scoped check.
        const explicitDomain = normalizeTenantDomainInput(loginDomain);
        const scopedDomain = explicitDomain || (isRestaurantCloudSaasMode() ? '' : getRestaurantTenantDomain());
        const r = await fetch('https://api.mbasofthub.com/api/saas/verify-tenant-login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...(scopedDomain ? { domain: scopedDomain } : {}),
            username: cleanId,
            password: cleanPass,
            productCode: 'RES',
          }),
        });
        if (r.status === 429 || r.status >= 500) {
          cloudTransient = true;
          const ra = Number(r.headers.get('Retry-After'));
          if (Number.isFinite(ra) && ra > 0) retryAfterSec = ra;
        }
        const d = await r.json().catch(() => null);
        if (d?.needsDomain) {
          cloudNeedsDomain = true;
          cloudMessage = d.message || '';
        } else if (r.ok && d?.authenticated) {
          // Auto-detected shop may differ from this portal's domain:
          // follow it before storing the tenant token (token key is
          // domain-scoped) so data/sync land on the right shop.
          const detectedDomain = normalizeTenantDomainInput(d.domain);
          if (detectedDomain && detectedDomain !== getRestaurantTenantDomain()) {
            setRestaurantTenantDomain(detectedDomain);
          }
          // Store the tenant session token — cloud sync authenticates with
          // it. Discarding it was the sync HTTP 401 root cause.
          if (d?.tenantToken || d?.token) {
            restaurantSaasService.setTenantToken(d.tenantToken || d.token);
            void restaurantSaasService.syncSaasDomainStatus();
          }
          const shopName = d?.shopName || d?.clientName;
          const phone = d?.phone || d?.tenant?.phone;
          const email = d?.email || d?.tenant?.email;
          const city = d?.city || d?.tenant?.city;
          if (shopName) {
            try { sessionStorage.setItem('mba_restaurant_shop', shopName); } catch {}
          }
          if (phone) {
            try { sessionStorage.setItem('mba_restaurant_phone', phone); } catch {}
          }
          if (email) {
            try { sessionStorage.setItem('mba_restaurant_email', email); } catch {}
          }
          if (city) {
            try { sessionStorage.setItem('mba_restaurant_city', city); } catch {}
          }
          if (shopName || phone || email || city) {
            const curSettings = dataService.getSettings();
            // System merge: tenant-record branding only. Must not spread
            // the pre-pull getSettings() snapshot as owner settings — on a
            // fresh device that pushed default header/phone over the
            // owner's cloud settings.
            dataService.updateSettings({
              ...(shopName ? { businessName: shopName } : {}),
              ...(phone ? { phone } : {}),
              ...(email ? { email } : {}),
              ...(city ? { address: curSettings.address && !/sector f-7|blue area|islamabad/i.test(curSettings.address) ? curSettings.address : city } : {}),
              ...(shopName ? { wifiSsid: `${shopName.replace(/\s+/g, '-')}-Guest` } : {}),
            }, { system: true });
          }
          const cloudUser = (d.adminUser || '').toString();
          const enteredIsAdmin = cleanId.toLowerCase() === 'admin' || (cloudUser && cleanId.toLowerCase() === cloudUser.toLowerCase());
          if (enteredIsAdmin) {
            dataService.resetAdminPassword(cleanPass);
            user = dataService.authenticate(cloudUser || 'admin', cleanPass) || dataService.authenticate('admin', cleanPass);
          } else {
            // Cloud verified this identity — map it to the local staff record
            // by id/username; never silently log staff in as admin.
            user = dataService.authenticate(cleanId, cleanPass);
            if (!user) {
              const match = dataService.getEmployees().find(e => e.isActive && (((e as any).username || '').toLowerCase() === cleanId.toLowerCase() || e.employeeId.toLowerCase() === cleanId.toLowerCase()));
              if (match) {
                dataService.saveEmployee({ ...match, loginPassword: cleanPass } as any);
                user = dataService.authenticate(cleanId, cleanPass);
              }
            }
          }
        } else if (r.status === 401 || r.status === 403 || d?.rejected || (d?.hasCloudAccount && d?.authenticated === false)) {
          cloudRejected = true;
          cloudMessage = d?.message || '';
        }
      } catch {
        if (mode !== 'staff') cloudTransient = true;
      }
      // Staff PIN sign-ins are local-only: a cloud 401 must not block a
      // valid local PIN. Owner password logins respect cloud rejection.
      if (!user && !cloudNeedsDomain && (!cloudRejected || mode === 'staff')) {
        user = dataService.authenticate(cleanId, cleanPass);
      }
      setIsLoading(false);

      if (!user && cloudNeedsDomain && mode !== 'staff') {
        // Same username+password on more than one shop: ask for the
        // domain and retry — not a credential failure, no lockout count.
        setShowLoginDomain(true);
        setErrorMessage(cloudMessage || 'Ye username ek se zyada shop par hai — apni shop ka domain likhein, maslan merishop.mbasofthub.com');
        return;
      }

      if (!user && cloudTransient && mode !== 'staff') {
        const waitMin = retryAfterSec > 0 ? Math.max(1, Math.ceil(retryAfterSec / 60)) : 0;
        setErrorMessage(
          isRoman
            ? (waitMin ? `Server par zyada load hai — ${waitMin} minute baad dobara try karo. Password ghalat nahi hai.` : 'Server abhi jawab nahi de raha — thodi dair baad dobara try karo. Password ghalat nahi hai.')
            : isEn
              ? (waitMin ? `Too many login attempts — please try again in ${waitMin} minute(s). Your password was not rejected.` : 'The server is busy right now — please try again in a little while. Your password was not rejected.')
              : (waitMin ? `سرور مصروف ہے — ${waitMin} منٹ بعد دوبارہ کوشش کریں۔ پاس ورڈ مسترد نہیں ہوا۔` : 'سرور ابھی جواب نہیں دے رہا — تھوڑی دیر بعد دوبارہ کوشش کریں۔ پاس ورڈ مسترد نہیں ہوا۔')
        );
        return;
      }

      if (user) {
        try { localStorage.removeItem(lockKey); } catch {}
        try { localStorage.setItem(LAST_STAFF_KEY, user.employeeId); } catch {}
        onLoginSuccess(user);
      } else {
        try {
          const lock = JSON.parse(localStorage.getItem(lockKey) || '{"fails":0,"until":0}') as { fails: number; until: number };
          lock.fails = (lock.fails || 0) + 1;
          if (lock.fails >= 5) {
            lock.until = Date.now() + 5 * 60 * 1000;
            lock.fails = 0;
          }
          localStorage.setItem(lockKey, JSON.stringify(lock));
        } catch {}
        setPin('');
        setErrorMessage(
          mode === 'staff'
            ? t('Wrong PIN, try again', 'پن غلط ہے — دوبارہ کوشش کریں', 'رقم PIN خاطئ')
            // Server's Roman Urdu reason beats a generic "invalid".
            : cloudMessage
              ? cloudMessage
              : isRoman
                ? 'Login ghalat hai — ID ya password dobara check karo.'
                : isEn
                  ? 'Invalid login credentials! Please check your ID, Email or PIN.'
                  : 'غلط لاگ ان تفصیلات! براہ کرم اپنی آئی ڈی یا پاس ورڈ دوبارہ چیک کریں۔'
        );
      }
    }, 150);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    attemptLogin(loginId.trim(), password.trim());
  };

  const handlePinKey = (key: string) => {
    if (isLoading || lockRemaining > 0 || !selectedStaff) return;
    if (key === 'back') {
      setPin(p => p.slice(0, -1));
      return;
    }
    if (key === 'clear') {
      setPin('');
      return;
    }
    const next = (pin + key).slice(0, 4);
    setPin(next);
    if (next.length === 4) {
      attemptLogin(selectedStaff.employeeId, next);
    }
  };

  const cachedSaas = restaurantSaasService.getSaasCache();
  const domain = getRestaurantTenantDomain();
  const isTrialLink = Boolean(cachedSaas?.isTrial || (domain && domain !== 'restaurant.mbasofthub.com'));

  const initials = (name: string) =>
    name.trim().split(/\s+/).slice(0, 2).map(w => w.charAt(0).toUpperCase()).join('') || '?';

  if (pendingRecoveryKey) {
    return (
      <RecoveryKeyGateOverlay
        recoveryKey={pendingRecoveryKey.key}
        heading="Aap ki Nayi Recovery Key"
        proceedLabel="Login Par Jayein"
        onProceed={() => { const p = pendingRecoveryKey.proceed; setPendingRecoveryKey(null); p(); }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-stone-950 text-stone-100 flex flex-col selection:bg-emerald-500 selection:text-black font-['Outfit',sans-serif] relative overflow-x-hidden">
      {/* Awais art backdrop: cloche/steam artwork, soft side panel behind the glass card */}
      <div className="login-art" aria-hidden="true" />
      {/* Ambient Awais gradient backdrop */}
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <div className="absolute -top-32 -start-32 w-96 h-96 rounded-full bg-emerald-500/15 blur-3xl" />
        <div className="absolute -bottom-40 -end-24 w-[28rem] h-[28rem] rounded-full bg-amber-500/10 blur-3xl" />
      </div>

      <header className="relative p-3 sm:px-8 flex items-center justify-between gap-2 z-10">
        <div className="flex items-center gap-2.5 min-w-0">
          {settings.logoUrl ? (
            <img
              src={settings.logoUrl}
              alt="Logo"
              className="rounded-2xl object-cover border border-emerald-500/40 shadow-lg shadow-emerald-500/20 shrink-0"
              style={{
                width: `${Math.min(64, Math.max(24, logoHeightPx(40, settings.logoScale)))}px`,
                height: `${Math.min(64, Math.max(24, logoHeightPx(40, settings.logoScale)))}px`,
              }}
            />
          ) : (
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-2xl bg-gradient-to-tr from-emerald-600 to-amber-400 flex items-center justify-center text-stone-950 shadow-lg shadow-emerald-500/20 font-black shrink-0">
              <UtensilsCrossed className="w-5 h-5 stroke-[2.5]" />
            </div>
          )}
          <div className="min-w-0">
            <h1 className="text-sm sm:text-lg font-black tracking-tight text-white truncate max-w-[150px] min-[420px]:max-w-[220px] sm:max-w-none">
              {settings.businessName || 'DineFlow & GrandStay'}
            </h1>
            <p className={`hidden sm:block text-[11px] text-stone-400 truncate ${fontCls}`}>
              {settings.tagline || t('Hotel & Restaurant Management System', settings.businessNameUrdu || 'ہوٹل و ریسٹورنٹ مینجمنٹ سسٹم', 'نظام إدارة الفنادق والمطاعم')}
            </p>
            {settings.brandBannerUrl && (
              <img src={settings.brandBannerUrl} alt="" className="hidden sm:block mt-1 h-8 max-w-[220px] rounded-md object-cover" />
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-300 hover:text-amber-400 transition-colors cursor-pointer"
            title={isDark ? t('Switch to Light Mode', 'روشن موڈ آن کریں') : t('Switch to Dark Mode', 'ڈارک موڈ آن کریں')}
            aria-label={isDark ? 'Light Mode' : 'Dark Mode'}
          >
            {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-stone-600" />}
          </button>
          <label className="min-h-[44px] flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 text-xs font-bold text-stone-300 transition-colors cursor-pointer whitespace-nowrap">
            <Languages className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <select
              aria-label={t('Select Language', 'زبان منتخب کریں', 'اختر اللغة')}
              value={language}
              onChange={(e) => setLanguage(e.target.value as Language)}
              className="bg-transparent text-xs font-bold text-stone-200 outline-none cursor-pointer"
            >
              <option value="ru" className="bg-white text-stone-900 dark:bg-stone-900 dark:text-white">Roman Urdu</option>
              <option value="en" className="bg-white text-stone-900 dark:bg-stone-900 dark:text-white">English</option>
              <option value="ur" className="bg-white text-stone-900 dark:bg-stone-900 dark:text-white">اردو</option>
              <option value="ar" className="bg-white text-stone-900 dark:bg-stone-900 dark:text-white">العربية</option>
            </select>
          </label>
        </div>
      </header>

      <main className="relative flex-1 flex items-center justify-center p-3 sm:p-6 z-10">
        <div className="w-full max-w-md rounded-3xl bg-stone-900/80 border border-emerald-500/25 backdrop-blur-md shadow-2xl p-5 sm:p-7 login-glass-card">
          {isTrialLink && (
            <div className="mb-4 px-3.5 py-2.5 rounded-2xl bg-gradient-to-r from-emerald-400/15 to-amber-400/15 border border-emerald-400/35 text-xs flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className={`text-[10px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300 ${fontCls}`}>
                  {t('1-Month Restaurant Trial Workspace', '1 ماہ کا ریسٹورنٹ ٹرائل ورک اسپیس', 'مساحة تجربة المطعم لمدة شهر')}
                </div>
                <div className="font-bold text-stone-900 dark:text-white truncate">{cachedSaas?.clientName || settings.businessName || 'Hospitality Cloud Trial'}</div>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-gradient-to-r from-emerald-400 to-amber-300 text-stone-950 font-black text-[10px] shrink-0">
                {cachedSaas?.daysRemaining !== undefined
                  ? `${cachedSaas.daysRemaining}D ${cachedSaas.daysRemaining > 0 ? 'ACTIVE' : 'EXPIRED'}`
                  : t('TRIAL ACTIVE', 'ٹرائل فعال', 'تجربة نشطة')}
              </span>
            </div>
          )}

          <div className="flex items-center gap-2.5 pb-4 border-b border-stone-800 mb-5">
            <div className="p-2 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-400">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-black text-white">{t('Staff & Admin Sign In', 'اسٹاف و ایڈمن لاگ ان', 'تسجيل دخول الموظفين')}</h3>
              <p className="text-xs text-stone-400">{needsSetup ? (isRoman ? 'Pehle owner password banao.' : t('Create the owner password to get started.', 'شروع کرنے کے لیے مالک کا پاس ورڈ بنائیں۔', 'أنشئ كلمة مرور المالك للبدء.')) : mode === 'staff' ? (isRoman ? 'Apna naam chuno, PIN dalo — bas.' : t('Pick your name, enter your PIN.', 'اپنا نام منتخب کریں اور پن درج کریں۔', 'اختر اسمك وأدخل رقم PIN.')) : (isRoman ? 'Owner ID aur password dalo.' : t('Enter your owner ID and password.', 'اونر آئی ڈی اور پاس ورڈ درج کریں۔', 'أدخل معرف المالك وكلمة المرور.'))}</p>
            </div>
          </div>

          {errorMessage && (
            <div className="mb-4 p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/70 border border-rose-500/50 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2.5" role="alert">
              <AlertCircle className="w-4 h-4 flex-shrink-0 text-rose-500 dark:text-rose-400" />
              <span>{errorMessage}</span>
            </div>
          )}

          {lockRemaining > 0 && (
            <div className="mb-4 p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/60 border border-amber-500/40 text-amber-800 dark:text-amber-200 text-xs font-bold" role="alert">
              {isRoman
                ? `Login band hai — ${Math.floor(lockRemaining / 60)}:${String(lockRemaining % 60).padStart(2, '0')} baad try karo.`
                : isEn
                  ? `Login locked — try again in ${Math.floor(lockRemaining / 60)}:${String(lockRemaining % 60).padStart(2, '0')}.`
                  : `لاگ ان بند ہے — ${Math.ceil(lockRemaining / 60)} منٹ بعد کوشش کریں۔`}
            </div>
          )}

          {!needsSetup && (
            <div className="grid grid-cols-2 gap-2 mb-4" role="tablist" aria-label={t('Login mode', 'لاگ ان موڈ', 'وضع تسجيل الدخول')}>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'staff'}
                onClick={() => { setMode('staff'); setPassword(''); setErrorMessage(''); }}
                className={`py-2.5 rounded-2xl border text-xs font-black cursor-pointer flex items-center justify-center gap-2 transition-colors ${mode === 'staff' ? 'bg-emerald-500/15 border-emerald-500/60 text-emerald-700 dark:text-emerald-300' : 'border-stone-300 dark:border-stone-800 text-stone-500 dark:text-stone-400 hover:bg-emerald-500/10'}`}
              >
                <Users className="h-4 w-4" /> {isRoman ? 'Staff PIN' : t('Staff PIN', 'اسٹاف پن', 'PIN الموظفين')}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'owner'}
                onClick={() => { setMode('owner'); setPin(''); setErrorMessage(''); }}
                className={`py-2.5 rounded-2xl border text-xs font-black cursor-pointer flex items-center justify-center gap-2 transition-colors ${mode === 'owner' ? 'bg-amber-500/15 border-amber-500/60 text-amber-700 dark:text-amber-300' : 'border-stone-300 dark:border-stone-800 text-stone-500 dark:text-stone-400 hover:bg-amber-500/10'}`}
              >
                <Crown className="h-4 w-4" /> {isRoman ? 'Owner Password' : t('Owner Password', 'اونر پاس ورڈ', 'كلمة مرور المالك')}
              </button>
            </div>
          )}

          {needsSetup ? (
            <form onSubmit={handleOwnerSetup} className="space-y-4">
              <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-500/40 text-amber-800 dark:text-amber-200 text-xs">
                {isRoman
                  ? 'Pehla setup: is dukan ke owner (admin) ka password banao. Koi default password nahi hota — staff PIN baad me Staff Management se set honge.'
                  : isEn
                    ? 'First setup: create the owner (admin) password for this shop. There is no default password — staff PINs are set later in Staff Management.'
                    : 'پہلا سیٹ اپ: اس دکان کے مالک (ایڈمن) کا پاس ورڈ بنائیں۔ کوئی ڈیفالٹ پاس ورڈ نہیں ہوتا — اسٹاف پن بعد میں اسٹاف مینجمنٹ سے سیٹ ہوں گے۔'}
              </div>
              <div>
                <label className="block text-xs font-bold text-stone-300 mb-1.5">{isRoman ? 'Naya Owner Password (kam az kam 6)' : isEn ? 'New Owner Password (min 6)' : 'نیا مالک پاس ورڈ'}</label>
                <div className="relative">
                  <input type={showSetupPassword ? 'text' : 'password'} value={setupPassword} onChange={(e) => { setSetupPassword(e.target.value); setSetupMsg(''); }} className="w-full bg-stone-900 border border-stone-700 rounded-xl px-3 pe-11 py-2.5 text-white text-sm" autoComplete="new-password" aria-invalid={setupPassword.length > 0 && setupPassword.trim().length < 6} />
                  <button type="button" onClick={() => setShowSetupPassword(!showSetupPassword)} aria-label={showSetupPassword ? 'Hide password' : 'Show password'} className="absolute inset-y-0 end-0 min-w-[44px] pe-3.5 flex items-center justify-end text-stone-400 hover:text-white transition-colors cursor-pointer">
                    {showSetupPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {setupPassword.length > 0 && setupPassword.trim().length < 6 && (
                  <p className="text-[11px] font-bold text-rose-400 mt-1" role="alert">{isRoman ? 'Password kam az kam 6 haroof ka ho.' : isEn ? 'Password must be at least 6 characters.' : 'پاس ورڈ کم از کم 6 حروف کا ہو۔'}</p>
                )}
              </div>
              <div>
                <label className="block text-xs font-bold text-stone-300 mb-1.5">{isRoman ? 'Password Dobara' : isEn ? 'Confirm Password' : 'پاس ورڈ دوبارہ'}</label>
                <div className="relative">
                  <input type={showSetupConfirm ? 'text' : 'password'} value={setupConfirm} onChange={(e) => setSetupConfirm(e.target.value)} className="w-full bg-stone-900 border border-stone-700 rounded-xl px-3 pe-11 py-2.5 text-white text-sm" autoComplete="new-password" />
                  <button type="button" onClick={() => setShowSetupConfirm(!showSetupConfirm)} aria-label={showSetupConfirm ? 'Hide password' : 'Show password'} className="absolute inset-y-0 end-0 min-w-[44px] pe-3.5 flex items-center justify-end text-stone-400 hover:text-white transition-colors cursor-pointer">
                    {showSetupConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              {setupMsg && <p className="text-xs font-bold text-rose-400">{setupMsg}</p>}
              <button type="submit" disabled={setupPassword.trim().length < 6 || setupPassword.trim() !== setupConfirm.trim()} className="w-full py-3 rounded-2xl bg-gradient-to-r from-emerald-500 to-amber-400 text-stone-950 font-black text-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed">
                {isRoman ? 'Password Set Karo' : isEn ? 'Set Owner Password & Continue' : 'پاس ورڈ سیٹ کریں'}
              </button>
            </form>
          ) : mode === 'staff' ? (
            <div className="space-y-4">
              {staffWithPin.length === 0 ? (
                <div className="p-4 rounded-2xl bg-stone-100 dark:bg-stone-950/70 border border-stone-300 dark:border-stone-800 text-center space-y-1.5">
                  <p className="text-xs font-bold text-stone-600 dark:text-stone-300">{isRoman ? 'Abhi kisi staff ka PIN set nahi hai.' : t('No staff PINs are set up yet.', 'ابھی کسی اسٹاف کا پن سیٹ نہیں ہے۔', 'لا توجد رموز PIN للموظفين بعد.')}</p>
                  <p className="text-[11px] text-stone-500 dark:text-stone-400">{isRoman ? 'Staff PIN Staff Management se set hote hain. Tab tak Owner Password se login karo.' : t('Staff PINs are set in Staff Management. Until then, sign in with the Owner Password.', 'اسٹاف پن اسٹاف مینجمنٹ سے سیٹ ہوتے ہیں۔ تب تک اونر پاس ورڈ سے لاگ ان کریں۔', 'تُعيَّن رموز PIN من إدارة الموظفين. حتى ذلك الحين، سجّل الدخول بكلمة مرور المالك.')}</p>
                </div>
              ) : (
              <>
              {/* Staff tiles */}
              <div className="grid grid-cols-3 gap-2" role="listbox" aria-label={t('Staff Login', 'اسٹاف لاگ ان', 'دخول الموظفين')}>
                {staffWithPin.map(emp => {
                  const selected = selectedStaff?.employeeId === emp.employeeId;
                  return (
                    <button
                      key={emp.employeeId}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => { setSelectedStaff(emp); setPin(''); setErrorMessage(''); }}
                      className={`staff-tile flex flex-col items-center gap-1.5 p-3 rounded-2xl border cursor-pointer ${selected ? 'staff-tile-selected bg-emerald-500/10 border-emerald-500/60' : 'bg-stone-100 dark:bg-stone-950/70 border-stone-300 dark:border-stone-800'}`}
                    >
                      {emp.avatarUrl ? (
                        <img src={emp.avatarUrl} alt="" className="h-11 w-11 rounded-full object-cover border border-emerald-500/40" />
                      ) : (
                        <span className="h-11 w-11 rounded-full bg-gradient-to-tr from-emerald-600 to-amber-500 flex items-center justify-center text-white font-black text-sm" aria-hidden="true">{initials(emp.name)}</span>
                      )}
                      <span className="text-[11px] font-black text-stone-900 dark:text-white leading-tight text-center line-clamp-2">{emp.name}</span>
                      <span className="text-[11px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">{emp.role}</span>
                    </button>
                  );
                })}
              </div>

              {/* PIN dots */}
              <div className="flex flex-col items-center gap-2 pt-1">
                <span className="text-xs font-bold text-stone-300">
                  {selectedStaff ? `${selectedStaff.name} — ${t('Enter PIN', 'پن درج کریں', 'أدخل PIN')}` : (isRoman ? 'Pehle apna naam chuno' : t('Pick your name first', 'پہلے اپنا نام منتخب کریں', 'اختر اسمك أولاً'))}
                </span>
                <div className="flex items-center gap-2.5" aria-label={`${pin.length} of 4`}>
                  {[0, 1, 2, 3].map(i => (
                    <span key={i} className={`h-3.5 w-3.5 rounded-full border ${pin.length > i ? 'bg-emerald-500 dark:bg-emerald-400 border-emerald-600 dark:border-emerald-300 shadow-[0_0_8px_rgba(16,185,129,0.8)]' : 'border-stone-400 dark:border-stone-500 bg-stone-200 dark:bg-stone-900'}`} />
                  ))}
                </div>
                {isLoading && <span className="w-4 h-4 border-2 border-emerald-400 border-t-transparent rounded-full animate-spin" role="status" aria-label="Loading" />}
              </div>

              {/* PIN pad */}
              <div className="grid grid-cols-3 gap-2 max-w-[260px] mx-auto w-full">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clear', '0', 'back'].map(key => (
                  <button
                    key={key}
                    type="button"
                    disabled={!selectedStaff || isLoading || lockRemaining > 0}
                    onClick={() => handlePinKey(key)}
                    aria-label={key === 'back' ? 'Backspace' : key === 'clear' ? t('Clear', 'صاف کریں', 'مسح') : key}
                    className="pinpad-key h-14 rounded-2xl bg-stone-100 dark:bg-stone-950/80 border border-stone-300 dark:border-stone-800 text-xl font-black text-stone-900 dark:text-white cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center"
                  >
                    {key === 'back' ? <Delete className="h-5 w-5" /> : key === 'clear' ? <span className="text-xs font-bold text-stone-500 dark:text-stone-400">{t('Clear', 'صاف', 'مسح')}</span> : key}
                  </button>
                ))}
              </div>

              </>
              )}
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-stone-300 mb-1.5">
                  <span>{isRoman ? 'Email / ID / Username' : isEn ? 'Email / Employee ID / Username' : 'ای میل، یوزر آئی ڈی یا نام'}</span>
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={loginId}
                  onChange={e => setLoginId(e.target.value)}
                  placeholder={isRoman ? 'Email, ID ya Username likho' : isEn ? 'Enter Email, ID or Username' : 'ای میل، یوزر آئی ڈی یا نام درج کریں'}
                  className="w-full px-4 py-3 rounded-2xl bg-stone-950 border border-stone-800 focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 text-sm text-white font-medium transition-all outline-none"
                  autoComplete="username"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-bold text-stone-300">
                    <span>{isRoman ? 'Password' : isEn ? 'Password or 4-Digit PIN' : 'پاس ورڈ یا 4 ہندسوں کا پن'}</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setShowRecovery(true);
                      setShowRecoveryKey(false);
                      setShowRecoveryNewPwd(false);
                      setRecoveryInput('');
                      setRecoveryVerified(false);
                      setRecoveryNewPwd('');
                      setRecoveryMsg(null);
                    }}
                    className="text-[11px] font-bold text-amber-400 hover:underline cursor-pointer"
                  >
                    {t('Forgot ID / Password?', 'آئی ڈی / پاس ورڈ بھول گئے؟', 'نسيت كلمة المرور؟')}
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-4 pe-11 py-3 rounded-2xl bg-stone-950 border border-stone-800 focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 text-sm text-white font-mono transition-all outline-none"
                    autoComplete="current-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 end-0 min-w-[44px] pe-3.5 flex items-center justify-end text-stone-400 hover:text-white transition-colors cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              {showLoginDomain && (
                <div>
                  <label className="block text-xs font-bold text-stone-300 mb-1.5">Shop ka Domain</label>
                  <input
                    type="text"
                    value={loginDomain}
                    onChange={e => setLoginDomain(e.target.value)}
                    placeholder="merishop.mbasofthub.com"
                    className="w-full px-4 py-3 rounded-2xl bg-stone-950 border border-amber-400/60 focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 text-sm text-white font-mono transition-all outline-none"
                    autoComplete="off"
                  />
                  <p className="text-[11px] text-stone-400 mt-1">Apni shop ka domain likhein taake sahi shop khule.</p>
                </div>
              )}
              <button
                type="submit"
                disabled={isLoading || lockRemaining > 0 || (showLoginDomain && !loginDomain.trim())}
                className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-emerald-500 to-amber-400 hover:from-emerald-400 hover:to-amber-300 disabled:opacity-50 text-stone-950 font-black text-sm shadow-lg shadow-emerald-500/20 transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99]"
              >
                {isLoading ? (
                  <span className="flex items-center gap-2">
                    <span className="w-4 h-4 border-2 border-stone-950 border-t-transparent rounded-full animate-spin" />
                    <span>{t('Authenticating...', 'تصدیق ہو رہی ہے...', 'جارٍ التحقق...')}</span>
                  </span>
                ) : (
                  <>
                    <span>{t('Sign In to Workspace', 'سافٹ ویئر میں داخل ہوں', 'تسجيل الدخول')}</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
              {staffWithPin.length === 0 && (
                <p className="text-[11px] text-stone-500 dark:text-stone-400 text-center">
                  {isRoman ? 'Staff PIN Staff Management se set hote hain.' : t('Staff PINs are set in Staff Management.', 'اسٹاف پن اسٹاف مینجمنٹ سے سیٹ ہوتے ہیں۔', 'تُعيَّن رموز PIN للموظفين من إدارة الموظفين.')}
                </p>
              )}
            </form>
          )}

          <div className="mt-5 pt-4 border-t border-stone-800 text-[11px] text-stone-400 leading-relaxed">
            {isRoman
              ? 'System tumhara role (Admin, Captain, Waiter, Chef, Cashier, Rider) khud pehchan kar tumhara dashboard khol deta hai.'
              : isEn
                ? 'System automatically detects your assigned staff role (Admin, Manager, Captain, Waiter, Chef, Cashier, or Rider) and opens your custom dashboard directly.'
                : 'سسٹم آپ کا عملہ کردار ازخود پہچان کر آپ کا مخصوص ڈیش بورڈ کھول دیتا ہے۔'}
          </div>
        </div>
      </main>

      <footer className="relative py-3 px-4 text-center text-xs text-stone-400 flex flex-col sm:flex-row items-center justify-between gap-2 max-w-md mx-auto w-full z-10">
        <span>© 2026 MBA SoftHub • <a href="https://mbasofthub.com" target="_blank" rel="noopener noreferrer" className="text-emerald-400 font-bold hover:underline">mbasofthub.com</a></span>
        <a href="https://wa.me/923037700067" target="_blank" rel="noopener noreferrer" className="text-emerald-400 font-mono font-bold hover:underline">WhatsApp +92 303 7700067</a>
      </footer>

      {/* Password & User ID Recovery Modal */}
      {showRecovery && (
        <div className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-md rounded-2xl bg-stone-900 border border-emerald-500/35 p-5 shadow-2xl space-y-3.5 text-xs text-stone-200 max-h-[92dvh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-stone-800 pb-2.5">
              <h3 className="font-black text-sm text-white flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-emerald-400" />
                <span>{isRoman ? 'Password Wapas Lao' : isEn ? 'Recover User ID & Reset Password' : 'یوزر آئی ڈی اور پاس ورڈ بحالی'}</span>
              </h3>
              <button type="button" onClick={() => setShowRecovery(false)} aria-label="Close" className="px-2 py-1 rounded-lg text-stone-400 hover:text-white hover:bg-stone-800 font-bold cursor-pointer">×</button>
            </div>
            <p className="text-[11px] text-stone-400 leading-relaxed">
              {isRoman
                ? 'Owner: apni Recovery Key (MBA-REC-...) ya Cloud Key (MBA-SAAS-RES-...) dalo aur naya password set karo. Staff apne Manager se kahe.'
                : isEn
                  ? 'Admin / Owner: Enter your Portal Recovery Key (MBA-REC-...) or Cloud SaaS Key (MBA-SAAS-RES-...) to reset your Admin password. Staff/Waiters/Riders can ask their Manager.'
                  : 'ایڈمن / اونر: پورٹل ریکوری کی (MBA-REC-...) یا کلاؤڈ لائسنس کی (MBA-SAAS-RES-...) درج کر کے نیا پاس ورڈ سیٹ کریں۔'}
            </p>
            {!recoveryVerified ? (
              <form onSubmit={handleVerifyRecovery} className="space-y-2.5">
                <div className="relative">
                  <input
                    type={showRecoveryKey ? 'text' : 'password'}
                    required
                    value={recoveryInput}
                    onChange={e => {
                      setRecoveryInput(e.target.value);
                      setRecoveryShop(null);
                      if (classifySaasKey(e.target.value) === 'recovery' && !recoveryDomain) {
                        const cur = getRestaurantTenantDomain();
                        if (cur !== RESTAURANT_GENERIC_DOMAIN) setRecoveryDomain(cur);
                      }
                    }}
                    placeholder="MBA-REC-... or MBA-SAAS-RES-..."
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 pe-11 py-2 text-white font-mono"
                    autoComplete="off"
                    spellCheck={false}
                  />
                  <button type="button" onClick={() => setShowRecoveryKey(!showRecoveryKey)} aria-label={showRecoveryKey ? 'Hide recovery key' : 'Show recovery key'} className="absolute inset-y-0 end-0 min-w-[44px] pe-3.5 flex items-center justify-end text-stone-400 hover:text-white transition-colors cursor-pointer">
                    {showRecoveryKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {classifySaasKey(recoveryInput) === 'license' && !recoveryShop && (
                  <p className="text-[11px] text-stone-400">License Key par domain likhne ki zaroorat nahi — shop key se khud pehchan li jayegi.</p>
                )}
                {classifySaasKey(recoveryInput) === 'recovery' && (
                  <div className="space-y-1.5">
                    <label className="block font-bold text-stone-300">Shop ka Domain (lazmi)</label>
                    <input
                      type="text"
                      required
                      value={recoveryDomain}
                      onChange={e => setRecoveryDomain(e.target.value)}
                      placeholder="merishop.mbasofthub.com"
                      className="w-full bg-stone-950 border border-amber-400/60 rounded-xl px-3 py-2 text-white font-mono"
                      autoComplete="off"
                      spellCheck={false}
                    />
                    <p className="text-[11px] text-stone-400">Recovery Key ke liye apni shop ka domain lazmi hai. License Key (MBA-SAAS-) par domain ki zaroorat nahi hoti.</p>
                  </div>
                )}
                {recoveryShop && (
                  <div className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-500/40 space-y-1" data-testid="recovery-resolved-shop">
                    <p className="font-black text-emerald-300">Shop mil gayi: {recoveryShop.shopName || recoveryShop.domain}</p>
                    <p className="text-[11px] text-stone-400">Domain: <span className="font-mono font-bold">{recoveryShop.domain}</span> — aage barhein?</p>
                  </div>
                )}
                <button type="submit" disabled={recoveryBusy || !recoveryInput.trim() || (classifySaasKey(recoveryInput) === 'recovery' && !recoveryDomain.trim())} className={`w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 font-black cursor-pointer disabled:opacity-50 ${fontCls}`}>
                  {recoveryBusy ? t('Verifying...', 'تصدیق ہو رہی ہے...', 'جارٍ التحقق...') : recoveryShop ? 'Han, Aage Barhein' : t('Verify & Continue', 'تصدیق کریں اور آگے بڑھیں', 'تحقق ومتابعة')}
                </button>
              </form>
            ) : (
              <form onSubmit={handleSaveRecoveredPwd} className="space-y-2.5">
                <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-500/30 flex items-center justify-between">
                  <span className={`text-stone-600 dark:text-stone-300 ${fontCls}`}>{t('Admin Login ID:', 'ایڈمن لاگ ان آئی ڈی:', 'معرف المدير:')}</span>
                  <strong className="font-mono text-emerald-700 dark:text-emerald-300 text-sm">admin</strong>
                </div>
                <div className="relative">
                  <input
                    type={showRecoveryNewPwd ? 'text' : 'password'}
                    required
                    minLength={4}
                    value={recoveryNewPwd}
                    onChange={e => setRecoveryNewPwd(e.target.value)}
                    placeholder={t('New Admin Password (min 4 chars)', 'نیا ایڈمن پاس ورڈ (کم از کم 4 حروف)', 'كلمة مرور جديدة (4 أحرف على الأقل)')}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 pe-11 py-2 text-white font-mono"
                    autoComplete="new-password"
                  />
                  <button type="button" onClick={() => setShowRecoveryNewPwd(!showRecoveryNewPwd)} aria-label={showRecoveryNewPwd ? 'Hide password' : 'Show password'} className="absolute inset-y-0 end-0 min-w-[44px] pe-3.5 flex items-center justify-end text-stone-400 hover:text-white transition-colors cursor-pointer">
                    {showRecoveryNewPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <button type="submit" className={`w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 font-black cursor-pointer ${fontCls}`}>
                  {t('Save New Password & Fill Login', 'نیا پاس ورڈ محفوظ کریں', 'حفظ كلمة المرور الجديدة')}
                </button>
              </form>
            )}
            {recoveryMsg && (
              <div className={`p-2.5 rounded-xl border text-[11px] font-semibold ${recoveryMsg.ok ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-500/40 text-emerald-700 dark:text-emerald-300' : 'bg-rose-50 dark:bg-rose-950/50 border-rose-500/40 text-rose-700 dark:text-rose-300'}`}>
                {recoveryMsg.text}
              </div>
            )}
            <button type="button" onClick={() => setShowRecovery(false)} className="flex items-center gap-1.5 text-stone-400 hover:text-white font-bold cursor-pointer">
              <ArrowLeft className="h-3.5 w-3.5" /> {t('Back', 'واپس', 'عودة')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
