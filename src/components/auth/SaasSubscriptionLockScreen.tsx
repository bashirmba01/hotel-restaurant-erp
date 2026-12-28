import React, { useState } from 'react';
import { Lock, KeyRound, RefreshCw, Rocket, CheckCircle2, AlertCircle, Globe, MessageCircle, Eye, EyeOff } from 'lucide-react';
import { classifySaasKey, getRestaurantTenantDomain, restaurantSaasService, RestaurantSaasCache } from '../../services/saasSubscriptionService';
import { useLanguage } from '../../context/LanguageContext';
import { RecoveryKeyGateOverlay } from './RecoveryKeyGate';

interface Props {
  cache: RestaurantSaasCache | null;
  onUnlocked: () => void;
}

export const SaasSubscriptionLockScreen: React.FC<Props> = ({ cache, onUnlocked }) => {
  const { isEn, isRoman, t } = useLanguage();
  const fontCls = isEn ? '' : 'font-urdu';
  const domain = getRestaurantTenantDomain();
  const [keyInput, setKeyInput] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [pendingRecoveryKey, setPendingRecoveryKey] = useState('');
  const [resolvedShop, setResolvedShop] = useState<{ domain?: string; shopName?: string; expiresAt?: string } | null>(null);

  const isRevoked = Boolean(cache?.isRevoked || cache?.status === 'revoked');
  const ipTrialUsed = Boolean(cache?.ipTrialUsed);
  const canStartTrial = !isRevoked && (!cache || (cache.status === 'unactivated' && !ipTrialUsed));

  const handleCopyDomain = () => {
    navigator.clipboard?.writeText(domain).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleCheckStatus = async () => {
    setLoading(true);
    setStatusMsg(null);
    const res = await restaurantSaasService.syncSaasDomainStatus();
    setLoading(false);
    if (!restaurantSaasService.isPortalLocked()) {
      onUnlocked();
    } else if (!res.online) {
      setStatusMsg({ type: 'err', text: t('Cloud server unreachable. Check internet connection.', 'کلاؤڈ سرور سے رابطہ نہیں ہو سکا، انٹرنیٹ چیک کریں۔', 'تعذر الاتصال بالخادم السحابي.') });
    } else {
      setStatusMsg({ type: 'err', text: t('Portal is still awaiting activation from MBA SoftHub Admin.', 'پورٹل ایم بی اے سافٹ ہب ایڈمن سے منظوری کا منتظر ہے۔', 'البوابة بانتظار التفعيل من إدارة MBA SoftHub.') });
    }
  };

  const handleStartTrial = async () => {
    setLoading(true);
    setStatusMsg(null);
    const res = await restaurantSaasService.startTrial(cache?.clientName);
    setLoading(false);
    if (res.success && res.recoveryKey) {
      setStatusMsg({ type: 'ok', text: res.message });
      setPendingRecoveryKey(res.recoveryKey);
    } else if (res.success) {
      setStatusMsg({ type: 'ok', text: res.message });
      onUnlocked();
    } else {
      setStatusMsg({ type: 'err', text: res.message });
    }
  };

  const doActivate = async (resolvedDomain?: string) => {
    setLoading(true);
    setStatusMsg(null);
    const res = await restaurantSaasService.activateKey(keyInput.trim(), cache?.clientName, { domain: resolvedDomain });
    setLoading(false);
    if (res.success) {
      setResolvedShop(null);
      setStatusMsg({ type: 'ok', text: res.message });
      onUnlocked();
    } else {
      setStatusMsg({ type: 'err', text: res.message });
    }
  };

  // License key first identifies its shop (resolve-key): a correct key on
  // the wrong domain must read "Shop mil gayi", never "key ghalat hai".
  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyInput.trim()) return;
    if (classifySaasKey(keyInput) !== 'license') {
      await doActivate(undefined);
      return;
    }
    setLoading(true);
    setStatusMsg(null);
    const found = await restaurantSaasService.resolveKey(keyInput.trim());
    setLoading(false);
    if (found.found) {
      setResolvedShop(found);
    } else if (found.offline) {
      // No server: keep the offline local-key path working.
      await doActivate(undefined);
    } else {
      setStatusMsg({ type: 'err', text: found.message });
    }
  };

  if (pendingRecoveryKey) {
    return (
      <RecoveryKeyGateOverlay
        recoveryKey={pendingRecoveryKey}
        heading="Aap ki Recovery Key"
        proceedLabel="Portal Mein Jayein"
        onProceed={async () => {
          setPendingRecoveryKey('');
          restaurantSaasService.clearRecoveryGate();
          await restaurantSaasService.syncSaasDomainStatus();
          onUnlocked();
        }}
      />
    );
  }

  return (
    <div className="preserve-dark min-h-screen bg-stone-950 text-stone-100 flex items-center justify-center p-4 font-['Outfit',sans-serif]">
      <div className="w-full max-w-lg rounded-3xl bg-stone-900 border border-amber-500/35 p-6 shadow-2xl space-y-5">
        <div className="flex items-start gap-3">
          <div className="h-12 w-12 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-400 flex items-center justify-center shrink-0">
            <Lock className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <span className={`inline-block text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/30 mb-1 ${fontCls}`}>
              {isRevoked ? t('PORTAL REVOKED', 'پورٹل منسوخ', 'تم إلغاء البوابة') : t('SUBSCRIPTION REQUIRED', 'سبسکرپشن درکار ہے', 'الاشتراك مطلوب')}
            </span>
            <h1 className="text-lg font-black text-white truncate">
              {cache?.clientName || 'DineFlow & GrandStay Cloud'}
            </h1>
            <p className={`text-xs text-stone-400 truncate ${fontCls}`}>
              {domain} • {t('MBA SoftHub Restaurant & Hotel SaaS', 'ایم بی اے سافٹ ہب ریسٹورنٹ و ہوٹل ساس', 'نظام سحابي للمطاعم والفنادق')}
            </p>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-stone-950/90 border border-stone-800 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className={`text-[11px] text-stone-400 ${fontCls}`}>{t('Portal Domain', 'پورٹل ڈومین', 'نطاق البوابة')}</div>
            <div className="text-xs font-mono font-bold text-amber-300 flex items-center gap-1.5 truncate">
              <Globe className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{domain}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={handleCopyDomain}
            className={`px-3 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-xs font-bold text-stone-200 border border-stone-700 cursor-pointer shrink-0 ${fontCls}`}
          >
            {copied ? t('Copied!', 'کاپی ہو گیا!', 'تم النسخ!') : t('Copy Domain', 'لنک کاپی کریں', 'نسخ النطاق')}
          </button>
        </div>

        {canStartTrial && (
          <div className="p-4 rounded-2xl bg-emerald-950/30 border border-emerald-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className={fontCls}>
              <div className="text-xs font-black text-emerald-300">
                {t('1-Month (30-Day) Free Web Trial · 1 Trial / IP', '1 ماہ (30 دن) کا مفت ویب ٹرائل · 1 فی آئی پی', 'تجربة ويب مجانية لمدة شهر (30 يوماً)')}
              </div>
              <div className="text-[11px] text-stone-300">
                {t('Try complete POS, Kitchen KDS, Tables & Hotel Rooms free for 30 days.', 'مکمل پی او ایس، کچن KDS، ٹیبلز اور ہوٹل رومز 30 دن کے لیے مفت آزمائیں۔', 'جرب نظام نقاط البيع والمطبخ والغرف مجاناً لمدة 30 يوماً.')}
              </div>
            </div>
            <button
              type="button"
              onClick={handleStartTrial}
              disabled={loading}
              className={`px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-emerald-500 text-stone-950 font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer shrink-0 ${fontCls}`}
            >
              <Rocket className="w-3.5 h-3.5" /> {t('Start 1-Month Trial', 'مفت ٹرائل شروع کریں', 'ابدأ التجربة المجانية')}
            </button>
          </div>
        )}

        <div className={`grid grid-cols-2 gap-2.5 ${fontCls}`}>
          <div className="p-3 rounded-2xl bg-stone-950/80 border border-amber-500/30 text-center">
            <div className="text-[10px] font-black uppercase text-amber-300">{t('Monthly Cloud SaaS', 'ماہانہ کلاؤڈ پلان', 'الاشتراك الشهري')}</div>
            <div className="text-lg font-black text-white mt-0.5">$5 <span className="text-xs font-normal text-slate-400">/ {t('month', 'ماہ', 'شهر')}</span></div>
            <div className="text-[10px] text-stone-400">POS + KDS + Tables + Rooms</div>
          </div>
          <div className="p-3 rounded-2xl bg-stone-950/80 border border-emerald-500/40 text-center">
            <div className="text-[10px] font-black uppercase text-emerald-300">{t('One-Time Lifetime', 'لائف ٹائم لائسنس', 'ترخيص مدى الحياة')}</div>
            <div className="text-lg font-black text-white mt-0.5">$120 <span className="text-xs font-normal text-stone-400">{t('one-time', 'ایک بار', 'مرة واحدة')}</span></div>
            <div className="text-[10px] text-stone-400">{t('Permanent License · No Monthly Fee', 'مستقل لائسنس · کوئی ماہانہ فیس نہیں', 'ترخيص دائم بدون رسوم شهرية')}</div>
          </div>
        </div>

        <form onSubmit={handleActivate} className="space-y-2.5">
          <label className={`block text-xs font-bold text-stone-300 flex items-center gap-1.5 ${fontCls}`}>
            <KeyRound className="w-3.5 h-3.5 text-amber-400" /> {t('Enter Cloud SaaS Key', 'کلاؤڈ لائسنس کی درج کریں', 'أدخل مفتاح الاشتراك السحابي')}
          </label>
          <div className="flex gap-2">
            <div className="relative flex-1 min-w-0">
              <input
                type={showKey ? 'text' : 'password'}
                value={keyInput}
                onChange={(e) => { setKeyInput(e.target.value); setResolvedShop(null); }}
                placeholder="MBA-SAAS-RES-..."
                className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 pe-11 py-2.5 text-xs font-mono text-white outline-none focus:border-amber-500"
                autoComplete="off"
                spellCheck={false}
              />
              <button type="button" onClick={() => setShowKey(!showKey)} aria-label={showKey ? 'Hide license key' : 'Show license key'} className="absolute inset-y-0 end-0 pe-3.5 flex items-center text-stone-400 hover:text-white transition-colors cursor-pointer">
                {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <button
              type="submit"
              disabled={loading || !keyInput.trim()}
              aria-disabled={loading || !keyInput.trim()}
              className={`px-4 py-2.5 rounded-xl bg-amber-500 text-stone-950 font-black text-xs shrink-0 ${loading || !keyInput.trim() ? 'opacity-50 cursor-not-allowed' : 'hover:bg-amber-400 cursor-pointer'} ${fontCls}`}
            >
              {t('Activate', 'فعال کریں', 'تفعيل')}
            </button>
          </div>
          <p className="text-[11px] text-stone-400" role="note">
            {!keyInput.trim()
              ? (isRoman ? 'Pehle license key likho — phir Activate dabao.' : t('Enter your license key first, then press Activate.', 'پہلے لائسنس کی درج کریں، پھر فعال کریں دبائیں۔', 'أدخل مفتاح الترخيص أولاً ثم اضغط تفعيل.'))
              : loading
                ? (isRoman ? 'Key check ho rahi hai…' : t('Checking your key…', 'کی چیک ہو رہی ہے…', 'جارٍ التحقق من المفتاح…'))
                : statusMsg?.type === 'err'
                  ? (isRoman ? 'Key ghalat lag rahi hai — dobara check kar ke likho.' : t('That key did not work — check it and try again.', 'یہ کی کام نہیں کر رہی — دوبارہ چیک کریں۔', 'المفتاح غير صحيح — تحقق وحاول مجدداً.'))
                  : (isRoman ? 'Key tayyar hai — Activate dabao.' : t('Key ready — press Activate.', 'کی تیار ہے — فعال کریں دبائیں۔', 'المفتاح جاهز — اضغط تفعيل.'))}
          </p>
          <p className="text-[11px] text-stone-400">License Key par domain likhne ki zaroorat nahi — shop key se khud pehchan li jayegi.</p>
        </form>

        {resolvedShop && (
          <div className="p-3.5 rounded-2xl bg-emerald-950/40 border border-emerald-500/40 space-y-2.5" data-testid="resolved-shop-confirm">
            <p className="text-sm font-black text-emerald-200">
              Shop mil gayi: {resolvedShop.shopName || resolvedShop.domain}
            </p>
            <p className="text-[11px] text-stone-300">
              Domain: <span className="font-mono font-bold text-emerald-300">{resolvedShop.domain}</span>
              {resolvedShop.expiresAt ? ` • Muddat: ${resolvedShop.expiresAt}` : ''}
            </p>
            {resolvedShop.domain !== domain && (
              <p className="text-[11px] text-amber-300">
                Aap is waqt {domain} par hain, ye key {resolvedShop.domain} ki hai — activate karne par portal usi shop ka khul jayega.
              </p>
            )}
            <p className="text-xs font-bold text-stone-200">Aage barhein?</p>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={loading}
                onClick={() => doActivate(resolvedShop.domain)}
                className="flex-1 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-stone-950 font-black text-xs cursor-pointer"
              >
                {loading ? 'Activate ho raha hai…' : 'Han, Activate Karein'}
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => setResolvedShop(null)}
                className="px-4 py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 font-bold text-xs border border-stone-700 cursor-pointer"
              >
                Nahi, Key Badlein
              </button>
            </div>
          </div>
        )}

        {statusMsg && (
          <div
            className={`p-3 rounded-xl border text-xs font-semibold flex items-start gap-2 ${
              statusMsg.type === 'ok'
                ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-300'
                : 'bg-rose-950/50 border-rose-500/40 text-rose-300'
            }`}
          >
            {statusMsg.type === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
            <span>{statusMsg.text}</span>
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-2 pt-1">
          <a
            href={`https://wa.me/923037700067?text=${encodeURIComponent(`Assalam-o-Alaikum, please activate Restaurant SaaS Portal: ${domain}`)}`}
            target="_blank"
            rel="noreferrer"
            className={`flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-2 ${fontCls}`}
          >
            <MessageCircle className="w-4 h-4" /> {t('Activate via WhatsApp', 'واٹس ایپ کے ذریعے فعال کریں', 'تفعيل عبر واتساب')}
          </a>
          <button
            type="button"
            onClick={handleCheckStatus}
            disabled={loading}
            className={`py-2.5 px-4 rounded-xl bg-stone-800 hover:bg-stone-700 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-stone-800 text-stone-200 font-bold text-xs flex items-center justify-center gap-1.5 border border-stone-700 cursor-pointer ${fontCls}`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> {t('Check Status', 'اسٹیٹس چیک کریں', 'فحص الحالة')}
          </button>
        </div>
      </div>
    </div>
  );
};
