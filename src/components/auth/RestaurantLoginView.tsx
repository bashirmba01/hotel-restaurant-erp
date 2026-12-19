import React, { useState } from 'react';
import { 
  UtensilsCrossed, 
  Lock, 
  User as UserIcon, 
  Eye, 
  EyeOff, 
  ShieldCheck, 
  ArrowRight, 
  Sparkles, 
  ChefHat, 
  Bike, 
  Building2, 
  MapPin, 
  Phone, 
  Mail, 
  AlertCircle,
  KeyRound,
  Languages,
  CheckCircle2,
  Award,
  Clock,
  Sun,
  Moon
} from 'lucide-react';
import { Employee } from '../../types';
import { dataService } from '../../services/dataService';
import { restaurantSaasService, getRestaurantTenantDomain } from '../../services/saasSubscriptionService';
import { useLanguage, Language } from '../../context/LanguageContext';
import { useTheme } from '../../context/ThemeContext';

interface RestaurantLoginViewProps {
  onLoginSuccess: (user: Employee) => void;
}

export const RestaurantLoginView: React.FC<RestaurantLoginViewProps> = ({ onLoginSuccess }) => {
  const { language, isEn, setLanguage, t } = useLanguage();
  const fontCls = isEn ? '' : 'font-urdu';
  const { isDark, toggleTheme } = useTheme();
  const settings = dataService.getSettings();

  const [loginId, setLoginId] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [showRecovery, setShowRecovery] = useState<boolean>(false);
  const [recoveryInput, setRecoveryInput] = useState<string>('');
  const [recoveryVerified, setRecoveryVerified] = useState<boolean>(false);
  const [recoveryToken, setRecoveryToken] = useState<string>('');
  const [recoveryNewPwd, setRecoveryNewPwd] = useState<string>('');
  const [recoveryMsg, setRecoveryMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [recoveryBusy, setRecoveryBusy] = useState<boolean>(false);

  const handleVerifyRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = recoveryInput.trim();
    if (!val) return;
    setRecoveryBusy(true);
    setRecoveryMsg(null);
    const res = await restaurantSaasService.verifyRecoveryKey(val);
    setRecoveryBusy(false);
    setRecoveryVerified(res.verified);
    setRecoveryToken(res.recoveryToken || '');
    setRecoveryMsg({ ok: res.verified, text: res.message });
  };

  const handleSaveRecoveredPwd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recoveryVerified) return;
    const np = recoveryNewPwd.trim();
    if (np.length < 4) {
      setRecoveryMsg({ ok: false, text: 'Password must be at least 4 characters.' });
      return;
    }
    setRecoveryBusy(true);
    const up = await restaurantSaasService.updatePasswordWithRecovery({
      username: 'admin',
      newPassword: np,
      recoveryToken,
    });
    setRecoveryBusy(false);
    if (!up.ok) {
      setRecoveryMsg({ ok: false, text: up.message || 'Password update failed.' });
      return;
    }
    const res = dataService.resetAdminPassword(np);
    if (!res.success) {
      setRecoveryMsg({ ok: false, text: res.message || 'Password too short.' });
      return;
    }
    setLoginId(res.username || 'admin');
    setPassword(np);
    setRecoveryToken('');
    setShowRecovery(false);
    setErrorMessage('');
  };

  // Fallback high-resolution fine-dining & luxury hotel ambient banner
  const bannerImage = settings.brandBannerUrl || 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=1200&auto=format&fit=crop&q=80';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    const cleanId = loginId.trim();
    const cleanPass = password.trim();

    if (!cleanId || !cleanPass) {
      setErrorMessage(
        isEn 
          ? 'Please enter your User ID / Email and Password or PIN.' 
          : 'براہ کرم اپنی یوزر آئی ڈی / ای میل اور پاس ورڈ یا پن درج کریں۔'
      );
      return;
    }

    setIsLoading(true);

    setTimeout(async () => {
      let user: Employee | null = null;
      let cloudRejected = false;
      try {
        const r = await fetch('https://api.mbasofthub.com/api/saas/verify-tenant-login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ domain: getRestaurantTenantDomain(), username: cleanId, password: cleanPass }),
        });
        const d = await r.json().catch(() => null);
        if (r.ok && d?.authenticated) {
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
            dataService.updateSettings({
              ...curSettings,
              ...(shopName ? { businessName: shopName } : {}),
              ...(phone ? { phone } : {}),
              ...(email ? { email } : {}),
              ...(city ? { address: curSettings.address && !/sector f-7|blue area|islamabad/i.test(curSettings.address) ? curSettings.address : city } : {}),
              ...(shopName ? { wifiSsid: `${shopName.replace(/\s+/g, '-')}-Guest` } : {}),
            });
          }
          dataService.resetAdminPassword(cleanPass);
          user = dataService.authenticate(d.adminUser || 'admin', cleanPass) || dataService.authenticate('admin', cleanPass);
        } else if (r.status === 401 || r.status === 403 || d?.rejected || (d?.hasCloudAccount && d?.authenticated === false)) {
          cloudRejected = true;
        }
      } catch {}
      if (!user && !cloudRejected) {
        user = dataService.authenticate(cleanId, cleanPass);
      }
      setIsLoading(false);

      if (user) {
        onLoginSuccess(user);
      } else {
        setErrorMessage(
          isEn 
            ? 'Invalid login credentials! Please check your ID, Email or PIN.' 
            : 'غلط لاگ ان تفصیلات! براہ کرم اپنی آئی ڈی یا پاس ورڈ دوبارہ چیک کریں۔'
        );
      }
    }, 150);
  };

  return (
    <div className="min-h-screen bg-stone-950 text-stone-100 flex flex-col justify-between selection:bg-amber-500 selection:text-black font-['Outfit',sans-serif] relative overflow-x-hidden">
      {/* Top Header Bar */}
      <header className="p-3 sm:px-8 border-b border-stone-900 bg-stone-950/90 flex items-center justify-between gap-2 z-10">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          {settings.logoUrl ? (
            <img 
              src={settings.logoUrl} 
              alt="Logo" 
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-2xl object-cover border border-amber-500/40 shadow-lg shadow-amber-500/20 shrink-0"
            />
          ) : (
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-2xl bg-gradient-to-tr from-amber-500 to-amber-300 flex items-center justify-center text-stone-950 shadow-lg shadow-amber-500/20 font-black shrink-0">
              <UtensilsCrossed className="w-5 h-5 stroke-[2.5]" />
            </div>
          )}
          <div className="min-w-0">
            <h1 className="text-sm sm:text-lg font-black tracking-tight text-white flex items-center gap-2 flex-wrap">
              <span className="truncate max-w-[200px] sm:max-w-none">{settings.businessName || 'DineFlow & GrandStay'}</span>
              <span className="hidden sm:inline-block px-2 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/30 text-[10px] font-bold text-amber-400 shrink-0">
                ERP Suite v1.0
              </span>
            </h1>
            <p className={`hidden sm:block text-[11px] text-stone-400 truncate ${fontCls}`}>
              {t('Hotel & Restaurant Management System', settings.businessNameUrdu || 'ہوٹل و ریسٹورنٹ مینجمنٹ سسٹم', 'نظام إدارة الفنادق والمطاعم')}
            </p>
          </div>
        </div>

        {/* Controls: Theme & Language */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            className="p-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-300 hover:text-amber-400 transition-colors cursor-pointer"
            title={isDark ? t('Switch to Light Mode', 'روشن موڈ آن کریں') : t('Switch to Dark Mode', 'ڈارک موڈ آن کریں')}
          >
            {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-stone-600" />}
          </button>

          <label className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 text-xs font-bold text-stone-300 transition-colors cursor-pointer whitespace-nowrap">
            <Languages className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <select
              aria-label={t('Select Language', 'زبان منتخب کریں', 'اختر اللغة')}
              value={language}
              onChange={(e) => setLanguage(e.target.value as Language)}
              className="bg-transparent text-xs font-bold text-stone-200 outline-none cursor-pointer"
            >
              <option value="en" className="bg-stone-900 text-white">English</option>
              <option value="ur" className="bg-stone-900 text-white">اردو</option>
              <option value="ar" className="bg-stone-900 text-white">العربية</option>
            </select>
          </label>
        </div>
      </header>

      {/* Main Login Canvas */}
      <main className="flex-1 flex items-center justify-center p-3 sm:p-6 lg:p-8 z-10">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-stretch">
          
          {/* LEFT COLUMN: Hotel / Restaurant Custom Branding Showcase */}
          <div className="preserve-dark lg:col-span-6 bg-gradient-to-b from-stone-900/95 via-stone-900/90 to-stone-950/95 border border-amber-500/30 rounded-3xl p-4 sm:p-7 flex flex-col justify-between shadow-2xl relative overflow-hidden group">

            <div className="space-y-3 sm:space-y-4">
              {/* Hotel Showcase Cover Picture Banner (always preserve-dark over cover photo) */}
              <div className="relative w-full h-32 sm:h-52 rounded-2xl overflow-hidden border border-amber-500/40 shadow-xl bg-gradient-to-br from-amber-950 via-stone-900 to-stone-950 group-hover:border-amber-400/60 transition-all">
                <img 
                  src={bannerImage} 
                  alt={settings.businessName}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                  onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                />
                <div className="absolute inset-0 bg-gradient-to-t from-stone-950 via-stone-950/55 to-transparent" />
                
                {/* Live Status Badge */}
                <div className="absolute top-2.5 start-2.5 px-2.5 py-0.5 rounded-full bg-black/75 border border-emerald-500/40 flex items-center gap-1.5 text-[10px] sm:text-[11px] font-bold text-emerald-300">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  <span>{isEn ? 'Open & Ready to Serve' : 'فعال و برسرِ خدمت'}</span>
                </div>

                {/* Hotel Logo & Title Overlay */}
                <div className="absolute bottom-2.5 start-2.5 end-2.5 flex items-center gap-2.5 sm:gap-3">
                  {settings.logoUrl ? (
                    <img 
                      src={settings.logoUrl} 
                      alt="Brand Logo" 
                      className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl object-cover border-2 border-amber-400 shadow-lg bg-black/60 flex-shrink-0"
                    />
                  ) : (
                    <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl bg-amber-500 text-stone-950 flex items-center justify-center font-black shadow-lg flex-shrink-0">
                      <UtensilsCrossed className="w-5 h-5 sm:w-6 sm:h-6 stroke-[2.5]" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <h2 className="text-sm sm:text-lg font-black text-white leading-snug line-clamp-2 drop-shadow-md">
                      {isEn ? (settings.businessName || 'DineFlow & GrandStay') : (settings.businessNameUrdu || settings.businessName || 'ڈائن فلو و گرینڈ اسٹے')}
                    </h2>
                    <p className={`text-[11px] sm:text-xs text-amber-300 truncate drop-shadow-xs ${fontCls}`}>
                      {t('Hospitality & Culinary Suite', 'ہوٹل و ریسٹورنٹ مینجمنٹ سسٹم', 'إدارة الفنادق والمطاعم')}
                    </p>
                  </div>
                </div>
              </div>

              {/* Taglines & About */}
              <div className="space-y-1 pt-0.5">
                <h3 className={`text-xs sm:text-sm font-bold text-amber-400 ${fontCls}`}>
                  {isEn
                    ? (settings.tagline || 'Luxury Dining, Gourmet Flavors & Grand Hospitality')
                    : (settings.taglineUrdu || t('Luxury Dining, Gourmet Flavors & Grand Hospitality', 'عمدہ ذائقہ، شاہانہ ماحول اور شاندار میزبانی', 'ضيافة فاخرة ومذاق رفيع'))}
                </h3>
              </div>

              {/* ERP Operations Capabilities Badges (Desktop) */}
              <div className="hidden lg:grid grid-cols-2 gap-2 pt-2">
                <div className="p-2.5 rounded-xl bg-stone-950/60 border border-stone-800 flex items-center gap-2">
                  <div className="p-1.5 rounded-lg bg-amber-500/10 text-amber-400">
                    <UtensilsCrossed className="w-4 h-4" />
                  </div>
                  <div>
                    <h5 className="text-[11px] font-bold text-white">{isEn ? 'Fine Dining & POS' : 'ڈائن اِن و ٹیبلز'}</h5>
                    <p className="text-[9px] text-stone-400">{isEn ? 'Table floor billing' : 'کاؤنٹر بلنگ سسٹم'}</p>
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-stone-950/60 border border-stone-800 flex items-center gap-2">
                  <div className="p-1.5 rounded-lg bg-rose-500/10 text-rose-400">
                    <ChefHat className="w-4 h-4" />
                  </div>
                  <div>
                    <h5 className="text-[11px] font-bold text-white">{isEn ? 'Kitchen KDS Display' : 'کچن اسکرین (KDS)'}</h5>
                    <p className="text-[9px] text-stone-400">{isEn ? 'Live cooking queue' : 'لائیو آرڈر پرچی'}</p>
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-stone-950/60 border border-stone-800 flex items-center gap-2">
                  <div className="p-1.5 rounded-lg bg-cyan-500/10 text-cyan-400">
                    <Building2 className="w-4 h-4" />
                  </div>
                  <div>
                    <h5 className="text-[11px] font-bold text-white">{isEn ? 'Rooms & Guest Folio' : 'ہوٹل روم سروس'}</h5>
                    <p className="text-[9px] text-stone-400">{isEn ? 'Room billing & check-in' : 'گیسٹ فولیو کھاتہ'}</p>
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-stone-950/60 border border-stone-800 flex items-center gap-2">
                  <div className="p-1.5 rounded-lg bg-purple-500/10 text-purple-400">
                    <Bike className="w-4 h-4" />
                  </div>
                  <div>
                    <h5 className="text-[11px] font-bold text-white">{isEn ? 'Delivery Dispatch' : 'ہوم ڈلیوری رائڈر'}</h5>
                    <p className="text-[9px] text-stone-400">{isEn ? 'Rider app & tracking' : 'رائڈر آرڈر روانگی'}</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Hotel Contact & Location Info Footer */}
            <div className="mt-5 pt-3 border-t border-stone-800 space-y-1.5 text-[11px] text-stone-400">
              {settings.address && (
                <div className="flex items-center gap-2 truncate">
                  <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span className="truncate">{settings.address}</span>
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2">
                {settings.phone && (
                  <div className="flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>{settings.phone}</span>
                  </div>
                )}
                {settings.email && (
                  <div className="flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                    <span>{settings.email}</span>
                  </div>
                )}
              </div>
            </div>

          </div>

          {/* RIGHT COLUMN: Clean, Secure Unified Login Interface */}
          <div className="lg:col-span-6 bg-stone-900/90 border border-stone-800 rounded-3xl p-6 sm:p-8 flex flex-col justify-between backdrop-blur-md shadow-2xl relative">
            <div>
              {(() => {
                const cachedSaas = restaurantSaasService.getSaasCache();
                const domain = getRestaurantTenantDomain();
                const isTrialLink = Boolean(cachedSaas?.isTrial || (domain && domain !== 'restaurant.mbasofthub.com'));
                if (!isTrialLink) return null;
                return (
                  <div className="mb-4 px-3.5 py-2.5 rounded-2xl bg-gradient-to-r from-amber-400/15 to-lime-400/15 border border-amber-400/35 text-xs flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className={`text-[10px] font-black uppercase tracking-wider text-amber-300 ${fontCls}`}>
                        ⚡ {t('1-Month Restaurant Trial Workspace', '1 ماہ کا ریسٹورنٹ ٹرائل ورک اسپیس', 'مساحة تجربة المطعم لمدة شهر')}
                      </div>
                      <div className="font-bold text-white truncate">
                        {cachedSaas?.clientName || settings.businessName || 'Hospitality Cloud Trial'}
                      </div>
                      <div className="text-[10px] font-mono text-amber-200/90 mt-0.5">
                        {t('Sign in with the Admin credentials created during trial setup', 'ٹرائل سیٹ اپ کے وقت بنائی گئی ایڈمن تفصیلات سے لاگ ان کریں', 'سجل الدخول ببيانات المدير المنشأة عند التسجيل')}
                      </div>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full bg-gradient-to-r from-amber-400 to-lime-300 text-stone-950 font-black text-[10px] shrink-0 ${fontCls}`}>
                      {cachedSaas?.daysRemaining !== undefined
                        ? `${cachedSaas.daysRemaining}D ${cachedSaas.daysRemaining > 0 ? 'ACTIVE' : 'EXPIRED'}`
                        : t('TRIAL ACTIVE', 'ٹرائل فعال', 'تجربة نشطة')}
                    </span>
                  </div>
                );
              })()}
              {/* Form Title & Subtitle */}
              <div className="pb-5 border-b border-stone-800 mb-6">
                <div className="flex items-center gap-2.5 mb-2">
                  <div className="p-2 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-lg sm:text-xl font-black text-white">
                      {isEn ? 'Staff & Admin Sign In' : 'اسٹاف و ایڈمن لاگ ان'}
                    </h3>
                    <p className="text-xs text-stone-400">
                      {isEn ? 'Access your workspace with your credentials' : 'اپنے تفویض کردہ یوزر آئی ڈی اور پاس ورڈ سے لاگ ان کریں'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Error Message Alert */}
              {errorMessage && (
                <div className="mb-4 p-3 rounded-2xl bg-rose-950/70 border border-rose-500/50 text-rose-300 text-xs flex items-center gap-2.5 animate-in fade-in">
                  <AlertCircle className="w-4 h-4 flex-shrink-0 text-rose-400" />
                  <span>{errorMessage}</span>
                </div>
              )}

              {/* Login Form */}
              <form onSubmit={handleSubmit} className="space-y-4">
                {/* User ID / Email Input */}
                <div>
                  <label className="block text-xs font-bold text-stone-300 mb-1.5">
                    <span>{isEn ? 'Email / Employee ID / Username' : 'ای میل، یوزر آئی ڈی یا نام'}</span>
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 start-0 ps-3.5 flex items-center pointer-events-none text-stone-400">
                      <UserIcon className="w-4 h-4" />
                    </div>
                    <input
                      type="text"
                      required
                      autoFocus
                      value={loginId}
                      onChange={e => setLoginId(e.target.value)}
                      placeholder={isEn ? "Enter Email, ID or Username" : "ای میل، یوزر آئی ڈی یا نام درج کریں"}
                      className="w-full ps-10 pe-4 py-3 rounded-2xl bg-stone-950 border border-stone-800 focus:border-amber-500 focus:ring-1 focus:ring-amber-500 text-sm text-white font-medium transition-all outline-none"
                    />
                  </div>
                </div>

                {/* Password / PIN Input */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-bold text-stone-300">
                      <span>{isEn ? 'Password or 4-Digit PIN' : 'پاس ورڈ یا 4 ہندسوں کا پن'}</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setShowRecovery(true);
                        setRecoveryInput('');
                        setRecoveryVerified(false);
                        setRecoveryNewPwd('');
                        setRecoveryMsg(null);
                      }}
                      className="text-[11px] font-bold text-amber-400 hover:underline cursor-pointer"
                    >
                      {isEn ? 'Forgot ID / Password?' : 'آئی ڈی / پاس ورڈ بھول گئے؟'}
                    </button>
                  </div>
                  <div className="relative">
                    <div className="absolute inset-y-0 start-0 ps-3.5 flex items-center pointer-events-none text-stone-400">
                      <KeyRound className="w-4 h-4" />
                    </div>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={e => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full ps-10 pe-11 py-3 rounded-2xl bg-stone-950 border border-stone-800 focus:border-amber-500 focus:ring-1 focus:ring-amber-500 text-sm text-white font-mono transition-all outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute inset-y-0 end-0 pe-3.5 flex items-center text-stone-400 hover:text-white transition-colors cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* Submit Login Button */}
                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-amber-500 to-amber-400 hover:from-amber-400 hover:to-amber-300 disabled:opacity-50 text-stone-950 font-black text-sm shadow-lg shadow-amber-500/20 transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99] mt-3"
                >
                  {isLoading ? (
                    <span className="flex items-center gap-2">
                      <span className="w-4 h-4 border-2 border-stone-950 border-t-transparent rounded-full animate-spin" />
                      <span>{isEn ? 'Authenticating...' : 'تصدیق ہو رہی ہے...'}</span>
                    </span>
                  ) : (
                    <>
                      <span>{isEn ? 'Sign In to Workspace' : 'سافٹ ویئر میں داخل ہوں'}</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </form>
            </div>

            {/* Smart Role-Based Security Footnote */}
            <div className="mt-6 pt-4 border-t border-stone-800 space-y-2 text-xs text-stone-400">
              <div className="flex items-center gap-2 text-stone-300">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span className="font-bold">
                  {isEn ? 'Universal Staff Authentication' : 'تمام عملے کا مشترکہ محفوظ پورٹل'}
                </span>
              </div>
              <p className="text-[11px] text-stone-400 leading-relaxed">
                {isEn 
                  ? 'System automatically detects your assigned staff role (Admin, Manager, Captain, Waiter, Chef, Cashier, or Rider) and opens your custom dashboard directly.' 
                  : 'سسٹم آپ کا عملہ کردار (ایڈمن، کیپٹن، ویٹر، شیف، کیشئر یا رائڈر) ازخود پہچان کر آپ کا مخصوص ڈیش بورڈ کھول دیتا ہے۔'}
              </p>
            </div>

          </div>

        </div>
      </main>

      {/* Footer */}
      <footer className="py-3 px-4 border-t border-stone-900 bg-stone-950 text-center text-xs text-stone-400 flex flex-col sm:flex-row items-center justify-between gap-2 max-w-5xl mx-auto w-full z-10">
        <span>© 2026 MBA SoftHub • <a href="https://mbasofthub.com" target="_blank" rel="noopener noreferrer" className="text-amber-400 font-bold hover:underline">mbasofthub.com</a></span>
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px]" dir="ltr">
          <a href="mailto:support@mbasofthub.com" className="text-cyan-400 hover:underline">support@mbasofthub.com</a>
          <span>•</span>
          <a href="https://wa.me/923037700067" target="_blank" rel="noopener noreferrer" className="text-emerald-400 font-mono font-bold hover:underline">WhatsApp +92 303 7700067</a>
        </div>
      </footer>

      {/* Password & User ID Recovery Modal */}
      {showRecovery && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="preserve-dark w-full max-w-md rounded-2xl bg-stone-900 border border-amber-500/35 p-5 shadow-2xl space-y-3.5 text-xs text-stone-200">
            <div className="flex items-center justify-between border-b border-stone-800 pb-2.5">
              <h3 className="font-black text-sm text-white flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-amber-400" />
                <span>{isEn ? 'Recover User ID & Reset Password' : 'یوزر آئی ڈی اور پاس ورڈ بحالی'}</span>
              </h3>
              <button type="button" onClick={() => setShowRecovery(false)} className="px-2 py-1 rounded-lg text-stone-400 hover:text-white hover:bg-stone-800 font-bold cursor-pointer">×</button>
            </div>
            <p className="text-[11px] text-stone-400 leading-relaxed">
              {isEn
                ? 'Admin / Owner: Enter your Portal Recovery Key (MBA-REC-...) or Cloud SaaS Key (MBA-SAAS-RES-...) to reset your Admin password. Staff/Waiters/Riders can ask their Manager.'
                : 'ایڈمن / اونر: پورٹل ریکوری کی (MBA-REC-...) یا کلاؤڈ لائسنس کی (MBA-SAAS-RES-...) درج کر کے نیا پاس ورڈ سیٹ کریں۔'}
            </p>
            {!recoveryVerified ? (
              <form onSubmit={handleVerifyRecovery} className="space-y-2.5">
                <input
                  type="text"
                  required
                  value={recoveryInput}
                  onChange={e => setRecoveryInput(e.target.value)}
                  placeholder="MBA-REC-... or MBA-SAAS-RES-..."
                  className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-white font-mono"
                />
                <button type="submit" disabled={recoveryBusy || !recoveryInput.trim()} className={`w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-black cursor-pointer disabled:opacity-50 ${fontCls}`}>
                  {recoveryBusy ? t('Verifying...', 'تصدیق ہو رہی ہے...', 'جارٍ التحقق...') : t('Verify & Continue', 'تصدیق کریں اور آگے بڑھیں', 'تحقق ومتابعة')}
                </button>
              </form>
            ) : (
              <form onSubmit={handleSaveRecoveredPwd} className="space-y-2.5">
                <div className="p-2.5 rounded-xl bg-amber-950/40 border border-amber-500/30 flex items-center justify-between">
                  <span className={`text-stone-300 ${fontCls}`}>{t('Admin Login ID:', 'ایڈمن لاگ ان آئی ڈی:', 'معرف المدير:')}</span>
                  <strong className="font-mono text-amber-300 text-sm">admin</strong>
                </div>
                <input
                  type="password"
                  required
                  minLength={4}
                  value={recoveryNewPwd}
                  onChange={e => setRecoveryNewPwd(e.target.value)}
                  placeholder={t('New Admin Password (min 4 chars)', 'نیا ایڈمن پاس ورڈ (کم از کم 4 حروف)', 'كلمة مرور جديدة (4 أحرف على الأقل)')}
                  className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-white font-mono"
                />
                <button type="submit" className={`w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-black cursor-pointer ${fontCls}`}>
                  {t('Save New Password & Fill Login', 'نیا پاس ورڈ محفوظ کریں', 'حفظ كلمة المرور الجديدة')}
                </button>
              </form>
            )}
            {recoveryMsg && (
              <div className={`p-2.5 rounded-xl border text-[11px] font-semibold ${recoveryMsg.ok ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-300' : 'bg-rose-950/50 border-rose-500/40 text-rose-300'}`}>
                {recoveryMsg.text}
              </div>
            )}
            <div className="pt-2 border-t border-stone-800 flex flex-wrap items-center justify-between gap-2 text-[10px] text-stone-400">
              <span className={fontCls}>{t('MBA SoftHub Support:', 'ایم بی اے سافٹ ہب سپورٹ:', 'دعم MBA SoftHub:')}</span>
              <div className="flex items-center gap-2 font-bold">
                <a href="https://wa.me/923037700067" target="_blank" rel="noopener noreferrer" className="text-emerald-400 hover:underline">+92 303 7700067</a>
                <a href="mailto:support@mbasofthub.com" className="text-cyan-400 hover:underline">support@mbasofthub.com</a>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
