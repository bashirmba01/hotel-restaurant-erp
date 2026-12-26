import React, { useState, useEffect, useRef } from 'react';
import { HotelRestaurantSettings, ReceiptCustomSettings } from '../../types';
import { dataService } from '../../services/dataService';
import { restaurantSaasService, getRestaurantTenantDomain } from '../../services/saasSubscriptionService';
import { useLanguage } from '../../context/LanguageContext';
import { formatMoney } from '../../utils/money';
import { processLogoFile, clampLogoScale, logoHeightPx, LOGO_SCALE_MIN, LOGO_SCALE_MAX } from '../../utils/logoImage';
import { resolveSlipHeader, brandNameFontPx, clampBrandNameScale, clampHeaderImageScale, headerAlignClass, headerFlexJustifyClass, BRAND_NAME_SCALE_MIN, BRAND_NAME_SCALE_MAX, HEADER_IMAGE_SCALE_MIN, HEADER_IMAGE_SCALE_MAX } from '../../utils/slipHeader';
import { resolveSidebarBg, resolveSidebarBrandName, clampSidebarBgVisibility, normalizeSidebarBgMode, SIDEBAR_BG_VISIBILITY_MIN, SIDEBAR_BG_VISIBILITY_MAX, SidebarBgMode } from '../../utils/sidebarBg';
import { SidebarBgArt } from '../layout/SidebarBgArt';
import { RecoveryKeyGateOverlay, RecoveryKeySettingsCard } from '../auth/RecoveryKeyGate';
import { normalizePhone } from '../../utils/whatsappCloud';
import {
  Settings,
  Save,
  UtensilsCrossed,
  Building2,
  Check,
  Upload,
  X,
  Globe,
  Image,
  Printer,
  Wifi,
  QrCode,
  FileText,
  Eye,
  EyeOff,
  Sliders,
  Cloud,
  Database,
  RefreshCw,
  Download,
  CheckCircle2,
  AlertCircle,
  KeyRound,
  MessageCircle,
  Send
} from 'lucide-react';

interface RestaurantSettingsViewProps {
  onUpdateSettings: () => void;
}

export const RestaurantSettingsView: React.FC<RestaurantSettingsViewProps> = ({ onUpdateSettings }) => {
  const { language, setLanguage, isEn, t } = useLanguage();
  const [formData, setFormData] = useState<HotelRestaurantSettings>(() => {
    const s = dataService.getSettings();
    if (!s.receiptCustom) {
      s.receiptCustom = {
        paperWidth: '80mm',
        showLogo: true,
        showUrduName: true,
        showNtn: true,
        showAddress: true,
        showPhone: true,
        showWaiter: true,
        showTableRoom: true,
        showOrderType: true,
        showWifiPin: true,
        wifiSsid: `${(s.businessName || 'Guest').replace(/[^a-zA-Z0-9]/g, '')}-WiFi`,
        wifiPassword: '',
        customHeaderLine1: '*** BISMILLAH AR-RAHMAN AR-RAHEEM ***',
        customHeaderLine2: `WELCOME TO ${(s.businessName || 'OUR RESTAURANT').toUpperCase()}`,
        customFooterLine1: 'Thank you for dining with us! Come again soon.',
        customFooterLine2: 'کھانا پسند آنے کا شکریہ۔ برائے مہربانی اپنا فیڈ بیک ضرور دیں۔',
        showQrCode: true,
        showItemUrdu: true,
      };
    }
    return s;
  });

  const [savedSuccess, setSavedSuccess] = useState(false);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const bannerInputRef = useRef<HTMLInputElement>(null);
  const backupFileInputRef = useRef<HTMLInputElement>(null);

  // Cloud Sync & Backup State
  const [cloudStatus, setCloudStatus] = useState(() => dataService.getCloudStatus());
  const [syncingCloud, setSyncingCloud] = useState(false);
  const [syncMsg, setSyncMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [newAdminPwd, setNewAdminPwd] = useState('');
  const [showWifiPwd, setShowWifiPwd] = useState(false);
  const [showNewAdminPwd, setShowNewAdminPwd] = useState(false);
  const [showConfirmAdminPwd, setShowConfirmAdminPwd] = useState(false);
  const [confirmAdminPwd, setConfirmAdminPwd] = useState('');
  const [currentAdminPwd, setCurrentAdminPwd] = useState('');
  const [pwdUpdateMsg, setPwdUpdateMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [rotatedRecoveryKey, setRotatedRecoveryKey] = useState('');

  // WhatsApp Cloud API alerts (admin/owner only). The token lives in its
  // own state and is never rendered back: blank input = keep saved token.
  const isWaAdmin = dataService.getCurrentUser()?.role === 'admin';
  const [waEnabled, setWaEnabled] = useState(() => !!dataService.getSettings().waAlertsEnabled);
  const [waPhoneNumberId, setWaPhoneNumberId] = useState(() => dataService.getSettings().waPhoneNumberId || '');
  const [waTemplateName, setWaTemplateName] = useState(() => dataService.getSettings().waTemplateName || '');
  const [waTemplateLang, setWaTemplateLang] = useState(() => dataService.getSettings().waTemplateLang || 'en_US');
  // Per-event templates: pre-filled with the pack defaults until saved;
  // a saved blank falls back to the single Template name above.
  const [waTplOrderReady, setWaTplOrderReady] = useState(() => { const v = dataService.getSettings().waTemplateOrderReady; return v !== undefined ? v : 'order_ready'; });
  const [waTplReservationConfirm, setWaTplReservationConfirm] = useState(() => { const v = dataService.getSettings().waTemplateReservationConfirm; return v !== undefined ? v : 'reservation_confirm'; });
  const [waTplKhataReminder, setWaTplKhataReminder] = useState(() => { const v = dataService.getSettings().waTemplateKhataReminder; return v !== undefined ? v : 'khata_reminder'; });
  const [waTplPaymentReceived, setWaTplPaymentReceived] = useState(() => { const v = dataService.getSettings().waTemplatePaymentReceived; return v !== undefined ? v : 'payment_received'; });
  const [waTplSaleReceipt, setWaTplSaleReceipt] = useState(() => { const v = dataService.getSettings().waTemplateSaleReceipt; return v !== undefined ? v : 'sale_receipt'; });
  const [waAutoOrderReady, setWaAutoOrderReady] = useState(() => !!dataService.getSettings().waAutoOrderReady);
  const [waAutoReservationConfirm, setWaAutoReservationConfirm] = useState(() => !!dataService.getSettings().waAutoReservationConfirm);
  const [waAutoPaymentReceived, setWaAutoPaymentReceived] = useState(() => !!dataService.getSettings().waAutoPaymentReceived);
  const [waTokenInput, setWaTokenInput] = useState('');
  const [waHasToken, setWaHasToken] = useState(() => !!dataService.getSettings().waAccessToken);
  const [waShowToken, setWaShowToken] = useState(false);
  const [waSaveMsg, setWaSaveMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [waTestPhone, setWaTestPhone] = useState('');
  const [waTestBusy, setWaTestBusy] = useState(false);
  const [waTestResult, setWaTestResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [waLog, setWaLog] = useState(() => dataService.getWaMessageLog());

  useEffect(() => {
    const refreshWa = () => setWaLog(dataService.getWaMessageLog());
    window.addEventListener('restaurant_data_updated', refreshWa);
    return () => window.removeEventListener('restaurant_data_updated', refreshWa);
  }, []);

  const handleSaveWhatsApp = () => {
    const token = waTokenInput.trim();
    dataService.updateSettings({
      waAlertsEnabled: waEnabled,
      waPhoneNumberId: waPhoneNumberId.trim(),
      waTemplateName: waTemplateName.trim(),
      waTemplateLang: waTemplateLang.trim() || 'en_US',
      waTemplateOrderReady: waTplOrderReady.trim(),
      waTemplateReservationConfirm: waTplReservationConfirm.trim(),
      waTemplateKhataReminder: waTplKhataReminder.trim(),
      waTemplatePaymentReceived: waTplPaymentReceived.trim(),
      waTemplateSaleReceipt: waTplSaleReceipt.trim(),
      waAutoOrderReady,
      waAutoReservationConfirm,
      waAutoPaymentReceived,
      ...(token ? { waAccessToken: token } : {}),
    });
    setWaTokenInput('');
    setWaHasToken(!!dataService.getSettings().waAccessToken);
    setWaSaveMsg({ ok: true, text: t('WhatsApp settings saved.', 'واٹس ایپ سیٹنگز محفوظ ہو گئیں۔') });
    onUpdateSettings();
    setTimeout(() => setWaSaveMsg(null), 4000);
  };

  const handleRemoveWaToken = () => {
    dataService.updateSettings({ waAccessToken: '' });
    setWaTokenInput('');
    setWaHasToken(false);
    setWaSaveMsg({ ok: true, text: t('WhatsApp token removed from this device.', 'اس ڈیوائس سے واٹس ایپ ٹوکن ہٹا دیا گیا۔') });
    setTimeout(() => setWaSaveMsg(null), 4000);
  };

  const handleWaTestSend = async () => {
    if (waTestBusy) return;
    const to = normalizePhone(waTestPhone);
    if (!to) {
      setWaTestResult({ ok: false, text: t('Enter a valid mobile number (03xx-xxxxxxx).', 'درست موبائل نمبر درج کریں (03xx-xxxxxxx)۔') });
      return;
    }
    setWaTestBusy(true);
    setWaTestResult(null);
    const res = await dataService.sendWhatsAppMessage(waTestPhone, t('Test message from Restaurant ERP WhatsApp alerts.', 'ریسٹورنٹ ERP واٹس ایپ الرٹس سے ٹیسٹ پیغام۔'), 'test');
    setWaTestBusy(false);
    setWaLog(dataService.getWaMessageLog());
    setWaTestResult(res.ok
      ? { ok: true, text: `status: sent · provider: ${res.provider} · to: ${res.to}${res.messageId ? ` · id: ${res.messageId}` : ''}` }
      : { ok: false, text: res.error || t('Test send failed.', 'ٹیسٹ پیغام ناکام ہوا۔') });
  };

  const handleChangeAdminPassword = async () => {
    const pwd = newAdminPwd.trim();
    const cur = currentAdminPwd.trim();
    if (pwd.length < 8) {
      setPwdUpdateMsg({ ok: false, text: isEn ? 'Password must be at least 8 characters.' : 'پاس ورڈ کم از کم 8 حروف کا ہونا چاہیے۔' });
      return;
    }
    if (pwd !== confirmAdminPwd.trim()) {
      setPwdUpdateMsg({ ok: false, text: isEn ? 'Passwords do not match.' : 'دونوں پاس ورڈ آپس میں نہیں ملتے۔' });
      return;
    }
    if (!cur) {
      setPwdUpdateMsg({ ok: false, text: isEn ? 'Enter your current password to change it.' : 'موجودہ پاس ورڈ درج کریں۔' });
      return;
    }
    const owner = dataService.getEmployees().find(e => e.role === 'admin');
    const username = (owner as any)?.username || 'admin';
    const isCloudTenant = typeof window !== 'undefined' && window.location.hostname.endsWith('.mbasofthub.com');
    if (isCloudTenant) {
      try {
        const r = await fetch('https://api.mbasofthub.com/api/saas/update-tenant-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ domain: getRestaurantTenantDomain(), username, currentPassword: cur, newPassword: pwd }),
        });
        const d = await r.json().catch(() => null);
        if (!r.ok || !d?.ok) {
          setPwdUpdateMsg({ ok: false, text: d?.error || (isEn ? 'Cloud password change failed — nothing was changed.' : 'کلاؤڈ پاس ورڈ تبدیلی ناکام — کچھ تبدیل نہیں ہوا۔') });
          return;
        }
        if (d?.recoveryKey) setRotatedRecoveryKey(d.recoveryKey);
      } catch {
        setPwdUpdateMsg({ ok: false, text: isEn ? 'Server unreachable — password NOT changed. Try again when online.' : 'سرور دستیاب نہیں — پاس ورڈ تبدیل نہیں ہوا۔' });
        return;
      }
    } else {
      // Local-only install: verify the current password locally first.
      if (!dataService.authenticate(username, cur) && !dataService.authenticate('admin', cur)) {
        setPwdUpdateMsg({ ok: false, text: isEn ? 'Current password does not match.' : 'موجودہ پاس ورڈ درست نہیں۔' });
        return;
      }
    }
    const res = dataService.resetAdminPassword(pwd);
    if (!res.success) {
      setPwdUpdateMsg({ ok: false, text: res.message || 'Could not update password.' });
      return;
    }
    setCurrentAdminPwd('');
    setNewAdminPwd('');
    setConfirmAdminPwd('');
    setPwdUpdateMsg({ ok: true, text: isEn ? 'Admin password updated! Use your new password on next sign-in.' : 'ایڈمن پاس ورڈ تبدیل ہو گیا! اگلی بار نئے پاس ورڈ سے لاگ ان کریں۔' });
    setTimeout(() => setPwdUpdateMsg(null), 5000);
  };

  useEffect(() => {
    const handleSynced = (e: any) => {
      // Last-sync honesty: never invent "now" — time is the last SUCCESSFUL
      // sync (null until one succeeds); failures ride in `attempt`.
      setCloudStatus({
        connected: e.detail?.connected ?? false,
        lastSyncTime: e.detail?.time ?? null,
        lastAttempt: e.detail?.attempt ?? null,
      });
    };
    window.addEventListener('restaurant_cloud_synced', handleSynced);
    return () => window.removeEventListener('restaurant_cloud_synced', handleSynced);
  }, []);

  const handleManualSync = async () => {
    setSyncingCloud(true);
    setSyncMsg(null);
    const res = await dataService.syncAllToCloud();
    setSyncingCloud(false);
    if (res.success) {
      setCloudStatus(dataService.getCloudStatus());
      setSyncMsg({ text: isEn ? `Synced ${res.count} orders to Cloud PostgreSQL!` : `${res.count} آرڈرز کلاؤڈ پوسٹگریس کیول پر سنک ہو گئے!`, ok: true });
    } else {
      setCloudStatus(dataService.getCloudStatus());
      setSyncMsg({ text: isEn ? `Sync offline: ${res.error || 'Server reconnecting'}` : `کلاؤڈ ابھی کنیکٹ نہیں ہو سکا (لوکل اسٹوریج میں ڈیٹا محفوظ ہے)`, ok: false });
    }
    setTimeout(() => setSyncMsg(null), 4000);
  };

  const handleExportBackup = () => {
    const jsonStr = dataService.exportFullBackup();
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `restaurant_erp_backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setSyncMsg({ text: isEn ? 'Database backup downloaded successfully!' : 'ڈیٹا بیس بیک اپ فائل ڈاؤنلوڈ ہو گئی!', ok: true });
    setTimeout(() => setSyncMsg(null), 3000);
  };

  const handleImportBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow re-picking the same file later
    if (!file) return;
    setSyncMsg({ text: isEn ? `Restoring ${file.name}...` : `${file.name} بحال ہو رہی ہے...`, ok: true });
    const reader = new FileReader();
    reader.onload = async (ev) => {
      const content = ev.target?.result as string;
      const success = await dataService.importFullBackup(content);
      if (success) {
        setSyncMsg({ text: isEn ? 'Database restored successfully! Reloading...' : 'ڈیٹا بیس کامیابی سے بحال ہو گیا! ریفریش ہو رہا ہے...', ok: true });
        setTimeout(() => window.location.reload(), 1500);
      } else {
        setSyncMsg({ text: isEn ? 'Failed to restore: Invalid backup file' : 'بیک اپ فائل درست نہیں ہے', ok: false });
      }
    };
    reader.readAsText(file);
  };

  const receipt = formData.receiptCustom || {
    paperWidth: '80mm',
    showLogo: true,
    showUrduName: true,
    showNtn: true,
    showAddress: true,
    showPhone: true,
    showWaiter: true,
    showTableRoom: true,
    showOrderType: true,
    showWifiPin: true,
    wifiSsid: `${(formData.businessName || 'Guest').replace(/[^a-zA-Z0-9]/g, '')}-WiFi`,
    wifiPassword: '',
    customHeaderLine1: '*** BISMILLAH AR-RAHMAN AR-RAHEEM ***',
    customHeaderLine2: `WELCOME TO ${(formData.businessName || 'OUR RESTAURANT').toUpperCase()}`,
    customFooterLine1: 'Thank you for dining with us! Come again soon.',
    customFooterLine2: 'کھانا پسند آنے کا شکریہ۔',
    showQrCode: true,
    showItemUrdu: true,
  };

  const lastSavedRef = React.useRef<string>('');
  const persistInstantSettings = (updater: (prev: HotelRestaurantSettings) => HotelRestaurantSettings) => {
    setFormData(prev => {
      const next = updater(prev);
      // Persist ONLY the keys this control changed, merged onto the freshest
      // stored settings — never the whole possibly-stale form snapshot.
      const stored = dataService.getSettings();
      const merged: Record<string, any> = { ...stored };
      (Object.keys(next) as (keyof HotelRestaurantSettings)[]).forEach(k => {
        if (JSON.stringify((next as any)[k]) !== JSON.stringify((prev as any)[k])) merged[k as string] = (next as any)[k];
      });
      dataService.updateSettings(merged as HotelRestaurantSettings);
      lastSavedRef.current = JSON.stringify(merged);
      onUpdateSettings();
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 2000);
      return next;
    });
  };

  // Refresh the form from storage when data changes elsewhere — but never
  // clobber unsaved edits.
  useEffect(() => {
    const refresh = () => {
      setFormData(prev => {
        if (lastSavedRef.current && JSON.stringify(prev) !== lastSavedRef.current) return prev;
        const fresh = dataService.getSettings();
        lastSavedRef.current = JSON.stringify(fresh);
        return fresh;
      });
    };
    window.addEventListener('restaurant_data_updated', refresh);
    window.addEventListener('restaurant_db_ready', refresh);
    return () => {
      window.removeEventListener('restaurant_data_updated', refresh);
      window.removeEventListener('restaurant_db_ready', refresh);
    };
  }, []);

  const updateReceiptSetting = <K extends keyof ReceiptCustomSettings>(key: K, value: ReceiptCustomSettings[K]) => {
    persistInstantSettings(prev => ({
      ...prev,
      receiptCustom: {
        ...(prev.receiptCustom || receipt),
        [key]: value
      }
    }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    dataService.updateSettings(formData);
    lastSavedRef.current = JSON.stringify(formData);
    setSavedSuccess(true);
    onUpdateSettings();
    setTimeout(() => setSavedSuccess(false), 3000);
  };

  const [logoError, setLogoError] = useState('');
  const [logoBusy, setLogoBusy] = useState(false);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLogoError('');
    setLogoBusy(true);
    try {
      // Validates PNG/JPG/WebP and downscales large images to max 1024px.
      const processed = await processLogoFile(file);
      persistInstantSettings(prev => ({ ...prev, logoUrl: processed.dataUrl }));
    } catch (err) {
      setLogoError(err instanceof Error ? err.message : 'Logo upload nahi ho saka.');
    } finally {
      setLogoBusy(false);
      if (logoInputRef.current) logoInputRef.current.value = '';
    }
  };

  const handleLogoScale = (value: number) => {
    persistInstantSettings(prev => ({ ...prev, logoScale: clampLogoScale(value) }));
  };

  const [headerImageError, setHeaderImageError] = useState('');
  const [headerImageBusy, setHeaderImageBusy] = useState(false);
  const headerImageInputRef = React.useRef<HTMLInputElement>(null);

  const handleHeaderImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setHeaderImageError('');
    setHeaderImageBusy(true);
    try {
      // Same pipeline as logo: validates PNG/JPG/WebP, downscales to 1024px.
      const processed = await processLogoFile(file);
      updateReceiptSetting('headerImageUrl', processed.dataUrl);
      updateReceiptSetting('headerMode', 'custom_image');
    } catch (err) {
      setHeaderImageError(err instanceof Error ? err.message : 'Header image upload nahi ho saka.');
    } finally {
      setHeaderImageBusy(false);
      if (headerImageInputRef.current) headerImageInputRef.current.value = '';
    }
  };

  const handleRemoveLogo = () => {
    persistInstantSettings(prev => ({ ...prev, logoUrl: '' }));
    if (logoInputRef.current) logoInputRef.current.value = '';
  };

  // Sidebar background (glass panel art): Default Art | Custom Image |
  // Logo | Brand Name | None + visibility slider. Instant-persisted like
  // the other branding controls, so it syncs and rides backups with settings.
  const [sidebarBgError, setSidebarBgError] = useState('');
  const [sidebarBgBusy, setSidebarBgBusy] = useState(false);
  const sidebarBgInputRef = useRef<HTMLInputElement>(null);

  const handleSidebarBgUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSidebarBgError('');
    setSidebarBgBusy(true);
    try {
      // Same pipeline as logo: PNG/JPG/WebP ≤15MB, downscaled to 1024px.
      const processed = await processLogoFile(file);
      persistInstantSettings(prev => ({ ...prev, sidebarBgImageUrl: processed.dataUrl, sidebarBgMode: 'custom' as SidebarBgMode }));
    } catch (err) {
      setSidebarBgError(err instanceof Error ? err.message : 'Sidebar tasveer upload nahi ho saki.');
    } finally {
      setSidebarBgBusy(false);
      if (sidebarBgInputRef.current) sidebarBgInputRef.current.value = '';
    }
  };

  const setSidebarBgMode = (mode: SidebarBgMode) => {
    persistInstantSettings(prev => ({ ...prev, sidebarBgMode: mode }));
  };

  const setSidebarBgVisibility = (value: number) => {
    persistInstantSettings(prev => ({ ...prev, sidebarBgVisibility: clampSidebarBgVisibility(value) }));
  };

  const handleBannerUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = ev.target?.result as string;
      persistInstantSettings(prev => ({ ...prev, brandBannerUrl: dataUrl }));
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveBanner = () => {
    persistInstantSettings(prev => ({ ...prev, brandBannerUrl: '' }));
    setBannerUrlDraft('');
    setBannerUrlError('');
    setBannerBroken(false);
    if (bannerInputRef.current) bannerInputRef.current.value = '';
  };

  // Round 15 (D7): banner URL must be an https image (or an uploaded data
  // URL); anything else is rejected inline instead of breaking the login
  // cover silently.
  const [bannerUrlDraft, setBannerUrlDraft] = useState('');
  const [bannerUrlError, setBannerUrlError] = useState('');
  const [bannerBroken, setBannerBroken] = useState(false);
  const validateBannerUrl = (url: string): { ok: boolean; error: string } => {
    if (/^data:image\//i.test(url)) return { ok: true, error: '' };
    let parsed: URL;
    try { parsed = new URL(url); } catch { return { ok: false, error: isEn ? 'Ye sahi URL nahi hai — https:// se shuru honay wala image link likhein.' : 'یہ درست URL نہیں ہے۔' }; }
    if (parsed.protocol !== 'https:') return { ok: false, error: isEn ? 'Sirf https:// image URL chalega (http block hota hai).' : 'صرف https:// لنک چلے گا۔' };
    if (!/\.(png|jpe?g|webp|gif|avif)(\?|#|$)/i.test(parsed.pathname + parsed.search)) return { ok: false, error: isEn ? 'URL kisi image par khatam hona chahiye (.jpg/.png/.webp).' : 'URL تصویر پر ختم ہونا چاہیے۔' };
    return { ok: true, error: '' };
  };

  const BANNER_PRESETS = [
    {
      id: 'fine_dining',
      name: 'Fine Dining Grand Hall',
      nameUrdu: 'شاہانہ ڈائننگ ہال',
      url: 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=1200&auto=format&fit=crop&q=80'
    },
    {
      id: 'luxury_hotel',
      name: '5-Star Hotel & Lounge',
      nameUrdu: 'فائیو اسٹار ہوٹل لاؤنج',
      url: 'https://images.unsplash.com/photo-1542314831-068cd1dbfeeb?w=1200&auto=format&fit=crop&q=80'
    },
    {
      id: 'bbq_steak',
      name: 'Gourmet Grill & Karahi',
      nameUrdu: 'روایتی باربی کیو و کڑاہی',
      url: 'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?w=1200&auto=format&fit=crop&q=80'
    },
    {
      id: 'bistro_cafe',
      name: 'Modern Cafe & Bistro',
      nameUrdu: 'ماڈرن کیفے و بیکری',
      url: 'https://images.unsplash.com/photo-1554118811-1e0d58224f24?w=1200&auto=format&fit=crop&q=80'
    }
  ];

  const handleCountryPresetChange = (preset: string) => {
    switch (preset) {
      case 'US':
        setFormData(prev => ({
          ...prev,
          countryPreset: 'US',
          defaultCurrency: '$',
          currencySymbol: '$',
          currencyCode: 'USD',
          taxName: 'Sales Tax',
          gstRate: 8.5,
          countryPhoneCode: '+1',
        }));
        break;
      case 'UK':
        setFormData(prev => ({
          ...prev,
          countryPreset: 'UK',
          defaultCurrency: '£',
          currencySymbol: '£',
          currencyCode: 'GBP',
          taxName: 'VAT',
          gstRate: 20,
          countryPhoneCode: '+44',
        }));
        break;
      case 'AE':
        setFormData(prev => ({
          ...prev,
          countryPreset: 'AE',
          defaultCurrency: 'AED',
          currencySymbol: 'AED',
          currencyCode: 'AED',
          taxName: 'VAT (ضريبة القيمة المضافة)',
          gstRate: 5,
          countryPhoneCode: '+971',
        }));
        break;
      case 'SA':
        setFormData(prev => ({
          ...prev,
          countryPreset: 'SA',
          defaultCurrency: 'SAR',
          currencySymbol: 'SAR',
          currencyCode: 'SAR',
          taxName: 'VAT (ضريبة القيمة المضافة)',
          gstRate: 15,
          countryPhoneCode: '+966',
        }));
        break;
      case 'EU':
        setFormData(prev => ({
          ...prev,
          countryPreset: 'EU',
          defaultCurrency: '€',
          currencySymbol: '€',
          currencyCode: 'EUR',
          taxName: 'VAT',
          gstRate: 19,
          countryPhoneCode: '+49',
        }));
        break;
      case 'CA':
        setFormData(prev => ({
          ...prev,
          countryPreset: 'CA',
          defaultCurrency: 'C$',
          currencySymbol: 'C$',
          currencyCode: 'CAD',
          taxName: 'GST/HST',
          gstRate: 13,
          countryPhoneCode: '+1',
        }));
        break;
      case 'custom':
        // Custom keeps the owner's current currency/tax values untouched.
        setFormData(prev => ({ ...prev, countryPreset: 'custom' }));
        break;
      case 'PK':
      default:
        setFormData(prev => ({
          ...prev,
          countryPreset: 'PK',
          defaultCurrency: 'Rs.',
          currencySymbol: 'Rs.',
          currencyCode: 'PKR',
          taxName: 'GST / PRA',
          gstRate: 5,
          countryPhoneCode: '+92',
        }));
        break;
    }
  };

  const field = (label: string, labelUr: string, children: React.ReactNode) => (
    <div className="space-y-1">
      <label className="block text-xs font-bold text-stone-300">
        {isEn ? label : labelUr}
      </label>
      {children}
    </div>
  );

  const inputCls = "w-full bg-stone-900 border border-stone-700/80 rounded-xl px-3 py-2 text-xs text-white placeholder-stone-500 focus:ring-2 focus:ring-amber-500 focus:border-amber-500 outline-none transition-all shadow-inner";

  return (
    <div className="max-w-5xl mx-auto space-y-4 w-full">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-lg sm:text-xl font-black text-white flex items-center gap-2">
            <Settings className="h-5 w-5 text-amber-500" />
            {t('Settings & Thermal Bill Customization', 'تنظیمات و رسید کسٹمائزر')}
          </h2>
          <p className="text-xs text-stone-400 mt-0.5">
            {t('Restaurant profile, tax rates, live thermal receipt designer, and operating mode', 'ریسٹورنٹ و ہوٹل کی معلومات، ٹیکس، لائیو تھرمل بل ڈیزائنر اور آپریٹنگ موڈ')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-mono font-bold px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-400 border border-amber-500/30">
            ERP Suite v1.0
          </span>
        </div>
      </div>

      {(() => {
        const sc = restaurantSaasService.getSaasCache();
        if (!sc) return null;
        const expRaw = sc.expiresAt;
        const daysLeft = sc.daysRemaining;
        const isTrialBadge = sc.isTrial;
        const expStr = expRaw && expRaw !== 'Unactivated' && !Number.isNaN(new Date(expRaw).getTime())
          ? new Date(expRaw).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
          : (expRaw || 'Active');
        return (
          <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-emerald-300 font-bold">
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
              <span>
                {isTrialBadge ? 'Trial Active' : 'License Active'} — {daysLeft} days remaining (expires {expStr})
              </span>
            </div>
            {sc?.domain && <span className="font-mono text-[11px] text-stone-400">Tenant: {sc.domain}</span>}
          </div>
        );
      })()}

      {savedSuccess && (
        <div className="p-3 rounded-xl bg-emerald-500/20 border border-emerald-500/50 text-emerald-300 text-xs font-bold flex items-center gap-2 shadow-lg animate-in fade-in">
          <Check className="h-4 w-4 text-emerald-400 shrink-0" />
          {t('Settings saved successfully!', 'تنظیمات کامیابی سے محفوظ ہو گئی ہیں۔')}
        </div>
      )}

      {/* Sync/backup feedback — fixed toast so it is visible wherever the
          user is scrolled (Round 15 D2) */}
      {syncMsg && (
        <div className={`fixed top-20 end-4 z-[200] max-w-sm p-3.5 rounded-2xl border text-xs font-bold flex items-center gap-2 shadow-2xl animate-in fade-in ${
          syncMsg.ok 
            ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300' 
            : 'bg-amber-500/20 border-amber-500/50 text-amber-300'
        }`}>
          {syncMsg.ok ? <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" /> : <AlertCircle className="h-4 w-4 text-amber-400 shrink-0" />}
          <span>{syncMsg.text}</span>
        </div>
      )}

      {/* Hybrid Cloud & PostgreSQL Auto-Backup Console */}
      <div className="p-4 sm:p-5 rounded-3xl glass-card border border-amber-500/40 shadow-2xl space-y-4 bg-gradient-to-br from-stone-900 via-stone-900/90 to-amber-950/20">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-stone-800">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-amber-500/15 text-amber-400 border border-amber-500/30">
              <Cloud className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-black text-sm sm:text-base text-white">
                  {t('Hybrid Cloud & PostgreSQL Database Backup', 'ہائبرڈ کلاؤڈ و پوسٹگریس کیول ڈیٹا بیک اپ')}
                </h3>
                <span className={`text-[10px] font-mono font-black px-2.5 py-0.5 rounded-full border flex items-center gap-1.5 ${
                  cloudStatus.connected
                    ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/40 animate-pulse'
                    : 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                }`}>
                  <span className={`h-2 w-2 rounded-full ${cloudStatus.connected ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                  {cloudStatus.connected ? 'CLOUD ONLINE' : 'LOCAL-FIRST READY'}
                </span>
              </div>
              <p className="text-xs text-stone-400 mt-0.5">
                {t(
                  '100% Offline-First (IndexedDB device disk). Automatically syncs with Neon PostgreSQL & Render backend when connected.',
                  '100 فیصد آف لائن (انٹرنیٹ کے بغیر بھی چلے گا) اور انٹرنیٹ آنے پر کلاؤڈ ڈیٹا بیس سے لائیو ہم آہنگ ہوتا ہے۔'
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-col items-start sm:items-end gap-1 self-start sm:self-auto">
            {cloudStatus.lastSyncTime && (
              <span className="text-[11px] text-stone-400 font-mono">
                Last Sync: {cloudStatus.lastSyncTime}
              </span>
            )}
            {cloudStatus.lastAttempt && !cloudStatus.lastAttempt.ok && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full border bg-rose-500/15 text-rose-400 border-rose-500/40">
                Last attempt failed {cloudStatus.lastAttempt.time}{cloudStatus.lastAttempt.error ? ` (${cloudStatus.lastAttempt.error})` : ''}
              </span>
            )}
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={handleManualSync}
            disabled={syncingCloud}
            className="px-4 py-2.5 rounded-2xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-black font-black text-xs transition-all flex items-center gap-2 cursor-pointer shadow-lg shadow-amber-500/20 active:scale-95 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${syncingCloud ? 'animate-spin' : ''}`} />
            <span>{syncingCloud ? t('Syncing...', 'سنک ہو رہا ہے...') : t('Sync All to PostgreSQL Cloud', 'تمام آرڈرز کلاؤڈ پر سنک کریں')}</span>
          </button>

          <button
            type="button"
            onClick={handleExportBackup}
            className="px-4 py-2.5 rounded-2xl bg-stone-800 hover:bg-stone-700 border border-stone-700 text-white font-bold text-xs transition-all flex items-center gap-2 cursor-pointer shadow-md"
          >
            <Download className="h-4 w-4 text-emerald-400" />
            <span>{t('Download .JSON Database Backup', 'مکمل ڈیٹا بیس فائل ڈاؤنلوڈ کریں')}</span>
          </button>

          <button
            type="button"
            onClick={() => backupFileInputRef.current?.click()}
            className="px-4 py-2.5 rounded-2xl bg-stone-800 hover:bg-stone-700 border border-stone-700 text-stone-300 hover:text-white font-bold text-xs transition-all flex items-center gap-2 cursor-pointer shadow-md"
          >
            <Upload className="h-4 w-4 text-blue-400" />
            <span>{t('Restore from Backup File', 'بیک اپ فائل سے بحال کریں')}</span>
          </button>
          <input
            ref={backupFileInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={handleImportBackup}
          />
        </div>
      </div>

      {/* 1. Operating Mode */}
      <div className="p-4 sm:p-5 rounded-2xl glass-card border border-amber-500/30 shadow-xl space-y-3.5">
        <div className="flex items-center justify-between pb-2.5 border-b border-stone-800">
          <div>
            <h3 className="font-bold text-sm text-white flex items-center gap-2">
              {t('System Operating Mode', 'سسٹم آپریٹنگ موڈ')}
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-mono font-bold border border-amber-500/30">
                ACTIVE: {formData.activeMode.toUpperCase()}
              </span>
            </h3>
            <p className="text-[11px] text-stone-400 mt-0.5">
              {t('Choose whether you run restaurant only or hotel + restaurant together', 'صرف ریسٹورنٹ یا ہوٹل کے ساتھ مشترکہ سسٹم')}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {/* Restaurant Only */}
          <div
            onClick={() => persistInstantSettings(prev => ({ ...prev, activeMode: 'restaurant_only' }))}
            className={`p-4 rounded-2xl border-2 transition-all cursor-pointer relative min-h-[110px] flex flex-col justify-between ${
              formData.activeMode === 'restaurant_only'
                ? 'bg-amber-500/15 border-amber-500 text-white shadow-md ring-2 ring-amber-500/40'
                : 'bg-stone-900 border-stone-800 text-stone-400 hover:border-stone-700 hover:bg-stone-800'
            }`}
          >
            {formData.activeMode === 'restaurant_only' && (
              <span className="absolute top-3 end-3 p-1 rounded-full bg-amber-500 text-black shadow-md">
                <Check className="h-3 w-3 stroke-[3]" />
              </span>
            )}
            <div className="p-2 w-fit rounded-xl bg-amber-500/20 text-amber-400 mb-2">
              <UtensilsCrossed className="h-5 w-5" />
            </div>
            <div>
              <h4 className="font-bold text-sm text-white mb-0.5">
                {t('Restaurant & Cafe Only', 'صرف ریسٹورنٹ و کیفے')}
              </h4>
              <p className="text-[11px] text-stone-300 leading-normal">
                {t('Floor plan, tables, menu catalog, KOT printing, takeaway & delivery. Hotel tab hidden.', 'فلور پلان، ٹیبلز، مینیو کیٹلاگ، کے او ٹی، ٹیک اوے اور ڈلیوری۔ ہوٹل ٹیب مخفی۔')}
              </p>
            </div>
          </div>

          {/* Hotel & Restaurant */}
          <div
            onClick={() => persistInstantSettings(prev => ({ ...prev, activeMode: 'hotel_and_restaurant' }))}
            className={`p-4 rounded-2xl border-2 transition-all cursor-pointer relative min-h-[110px] flex flex-col justify-between ${
              formData.activeMode === 'hotel_and_restaurant'
                ? 'bg-cyan-500/15 border-cyan-500 text-white shadow-md ring-2 ring-cyan-500/40'
                : 'bg-stone-900 border-stone-800 text-stone-400 hover:border-stone-700 hover:bg-stone-800'
            }`}
          >
            {formData.activeMode === 'hotel_and_restaurant' && (
              <span className="absolute top-3 end-3 p-1 rounded-full bg-cyan-500 text-black shadow-md">
                <Check className="h-3 w-3 stroke-[3]" />
              </span>
            )}
            <div className="p-2 w-fit rounded-xl bg-cyan-500/20 text-cyan-400 mb-2">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <h4 className="font-bold text-sm text-white mb-0.5">
                {t('Hotel & Restaurant All-in-One', 'ہوٹل و ریسٹورنٹ آل ان ون')}
              </h4>
              <p className="text-[11px] text-stone-300 leading-normal">
                {t('Restaurant + hotel rooms, guest check-in, room service billed directly to room folio.', 'ریسٹورنٹ کے ساتھ ہوٹل رومز، گیسٹ چیک ان، روم سروس سیدھا روم فولیو بل میں۔')}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Bill & Thermal Receipt Customizer + Live Preview */}
      <div className="p-4 sm:p-5 rounded-2xl glass-card border border-amber-500/30 shadow-xl space-y-4">
        <div className="flex items-center justify-between pb-2.5 border-b border-stone-800">
          <div className="flex items-center gap-2">
            <Printer className="h-5 w-5 text-amber-400" />
            <div>
              <h3 className="font-bold text-sm text-white">
                {t('Bill & Thermal Receipt Customizer (رسید پرنٹ کی مکمل سیٹنگز)', 'رسید کسٹمائزر')}
              </h3>
              <p className="text-[11px] text-stone-400">
                {t('Customize paper width, headers, footers, Wi-Fi credentials and QR code on receipts', 'پرنٹر سائز، وائی فائی پاسورڈ، ہیڈر، اور کیو آر کوڈ کی مکمل سیٹنگز')}
              </p>
            </div>
          </div>
          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-stone-800 text-amber-400 border border-stone-700">
            {receipt.paperWidth.toUpperCase()}
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Column: Toggles & Inputs */}
          <div className="lg:col-span-7 space-y-3.5">
            {/* Paper Width Selector */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-stone-300">
                {t('Thermal Paper Width / Size', 'تھرمل پیپر کی چوڑائی')}
              </label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: '80mm', label: '80mm (Standard POS)', sub: 'عام تھرمل پرنٹر' },
                  { id: '58mm', label: '58mm (Mini POS)', sub: 'چھوٹا پرنٹر' },
                  { id: 'a4', label: 'A4 Page', sub: 'کمپیوٹر شیٹ' },
                ].map(p => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => updateReceiptSetting('paperWidth', p.id as any)}
                    className={`min-h-[52px] p-2 rounded-xl border text-xs font-bold text-start transition-all cursor-pointer ${
                      receipt.paperWidth === p.id
                        ? 'bg-amber-500 text-black border-amber-400 shadow-md'
                        : 'bg-stone-900 border-stone-800 text-stone-300 hover:border-amber-500/40'
                    }`}
                  >
                    <span className="block">{p.label}</span>
                    <span className="text-[10px] opacity-75 font-normal">{p.sub}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Bill Header (slip top): Logo / Brand Name / Logo + Name / Custom Image */}
            <div className="space-y-2 rounded-2xl border border-amber-500/25 bg-amber-500/5 p-3">
              <label className="block text-xs font-bold text-stone-200">
                {t('Bill Header (Slip Top)', 'بل ہیڈر (سلپ کے اوپر)')}
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                {[
                  { id: 'logo', label: 'Logo Only', labelUr: 'صرف لوگو' },
                  { id: 'brand', label: 'Brand Name', labelUr: 'برانڈ نام' },
                  { id: 'logo_brand', label: 'Logo + Name', labelUr: 'لوگو + نام' },
                  { id: 'custom_image', label: 'Custom Image', labelUr: 'اپنی تصویر' },
                ].map(m => {
                  const activeMode = receipt.headerMode ?? (receipt.showLogo === false ? 'brand' : 'logo_brand');
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => updateReceiptSetting('headerMode', m.id as any)}
                      className={`min-h-[44px] p-2 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                        activeMode === m.id
                          ? 'bg-amber-500 text-black border-amber-400 shadow-md'
                          : 'bg-stone-900 border-stone-800 text-stone-300 hover:border-amber-500/40'
                      }`}
                    >
                      {isEn ? m.label : m.labelUr}
                    </button>
                  );
                })}
              </div>

              {(receipt.headerMode ?? 'logo_brand') === 'custom_image' && (
                <div className="space-y-1.5">
                  <input ref={headerImageInputRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handleHeaderImageUpload} />
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" disabled={headerImageBusy} onClick={() => headerImageInputRef.current?.click()} className="px-3 py-2 rounded-xl bg-amber-500 text-black text-xs font-bold cursor-pointer disabled:opacity-50">
                      {headerImageBusy ? t('Uploading…', 'اپلوڈ ہو رہا ہے…') : t('Upload Header Image', 'ہیڈر تصویر اپلوڈ کریں')}
                    </button>
                    {receipt.headerImageUrl && (
                      <button type="button" onClick={() => updateReceiptSetting('headerImageUrl', '')} className="px-3 py-2 rounded-xl bg-stone-800 text-stone-200 text-xs font-bold cursor-pointer">
                        {t('Remove Image', 'تصویر ہٹائیں')}
                      </button>
                    )}
                  </div>
                  <p className="text-[10px] text-stone-400">{t('PNG, JPG ya WebP — bari image khud 1024px tak choti ho jati hai.', 'PNG، JPG یا WebP — بڑی تصویر خود 1024px تک چھوٹی ہو جاتی ہے۔')}</p>
                  {headerImageError && <p className="text-[11px] font-bold text-rose-400">{headerImageError}</p>}
                  <div>
                    <div className="flex items-center justify-between text-[11px] font-bold text-stone-300">
                      <span>{t('Header Image Size', 'ہیڈر تصویر کا سائز')}</span>
                      <span className="text-amber-300">{clampHeaderImageScale(receipt.headerImageScale)}%</span>
                    </div>
                    <input type="range" min={HEADER_IMAGE_SCALE_MIN} max={HEADER_IMAGE_SCALE_MAX} step={5} value={clampHeaderImageScale(receipt.headerImageScale)} onChange={e => updateReceiptSetting('headerImageScale', clampHeaderImageScale(Number(e.target.value)))} className="w-full accent-amber-500" />
                  </div>
                </div>
              )}

              {((receipt.headerMode ?? 'logo_brand') === 'brand' || (receipt.headerMode ?? 'logo_brand') === 'logo_brand') && (
                <div className="space-y-1.5">
                  <div>
                    <div className="flex items-center justify-between text-[11px] font-bold text-stone-300">
                      <span>{t('Brand Name Size', 'برانڈ نام کا سائز')}</span>
                      <span className="text-amber-300">{clampBrandNameScale(receipt.brandNameScale)}%</span>
                    </div>
                    <input type="range" min={BRAND_NAME_SCALE_MIN} max={BRAND_NAME_SCALE_MAX} step={10} value={clampBrandNameScale(receipt.brandNameScale)} onChange={e => updateReceiptSetting('brandNameScale', clampBrandNameScale(Number(e.target.value)))} className="w-full accent-amber-500" />
                  </div>
                  <button
                    type="button"
                    onClick={() => updateReceiptSetting('brandNameBold', receipt.brandNameBold === false ? true : false)}
                    className={`min-h-[40px] px-3 rounded-xl border text-xs font-bold cursor-pointer ${receipt.brandNameBold !== false ? 'bg-amber-500/15 border-amber-500/50 text-white' : 'bg-stone-900 border-stone-800 text-stone-400'}`}
                  >
                    {t('Extra Bold Name', 'نام زیادہ موٹا')}: {receipt.brandNameBold !== false ? 'ON' : 'OFF'}
                  </button>
                </div>
              )}

              <div>
                <span className="block text-[11px] font-bold text-stone-300 mb-1">{t('Header Alignment', 'ہیڈر کی سمت')}</span>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  {[
                    { id: 'left', label: 'Left' },
                    { id: 'center', label: 'Center' },
                    { id: 'right', label: 'Right' },
                  ].map(a => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => updateReceiptSetting('headerAlign', a.id as any)}
                      className={`min-h-[40px] p-2 rounded-xl border text-xs font-bold cursor-pointer ${(receipt.headerAlign ?? 'center') === a.id ? 'bg-amber-500 text-black border-amber-400' : 'bg-stone-900 border-stone-800 text-stone-300'}`}
                    >
                      {a.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Print Elements Toggles */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-stone-300">
                {t('Elements to Show on Receipt', 'رسید پر ظاہر ہونے والے عناصر')}
              </label>
              <div className="grid grid-cols-2 gap-2 text-xs">
                {[
                  { key: 'showLogo', label: 'Print Logo', labelUr: 'لوگو پرنٹ کریں' },
                  { key: 'showUrduName', label: 'Urdu Title', labelUr: 'اردو نام' },
                  { key: 'showNtn', label: 'NTN / STRN', labelUr: 'ٹیکس رجسٹریشن' },
                  { key: 'showAddress', label: 'Address', labelUr: 'مکمل پتہ' },
                  { key: 'showPhone', label: 'Phone Numbers', labelUr: 'فون نمبر' },
                  { key: 'showWaiter', label: 'Waiter & Staff ID', labelUr: 'ویٹر نام و آئی ڈی' },
                  { key: 'showTableRoom', label: 'Table / Room #', labelUr: 'ٹیبل یا روم نمبر' },
                  { key: 'showWifiPin', label: 'Guest Wi-Fi Details', labelUr: 'وائی فائی پاسورڈ' },
                  { key: 'showQrCode', label: 'Digital QR Code', labelUr: 'ڈیجیٹل کیو آر کوڈ' },
                  { key: 'showItemUrdu', label: 'Item Urdu Names', labelUr: 'کھانوں کے اردو نام' },
                ].map(item => {
                  const val = !!(receipt as any)[item.key];
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => updateReceiptSetting(item.key as any, !val)}
                      className={`min-h-[44px] p-2 rounded-xl border flex items-center justify-between gap-2 text-start transition-all cursor-pointer ${
                        val
                          ? 'bg-amber-500/15 border-amber-500/50 text-white'
                          : 'bg-stone-900 border-stone-800 text-stone-400'
                      }`}
                    >
                      <span>{isEn ? item.label : item.labelUr}</span>
                      <span className={`h-4 w-4 rounded-md border flex items-center justify-center ${val ? 'bg-amber-500 border-amber-400 text-black' : 'border-stone-700'}`}>
                        {val && <Check className="h-3 w-3 stroke-[3]" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Custom Header & Wi-Fi Fields */}
            <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-stone-300 mb-1">
                  {t('Custom Header Line 1', 'ہیڈر لائن 1')}
                </label>
                <input
                  type="text"
                  value={receipt.customHeaderLine1 || ''}
                  onChange={e => updateReceiptSetting('customHeaderLine1', e.target.value)}
                  className={inputCls}
                  placeholder="*** BISMILLAH ***"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-stone-300 mb-1">
                  {t('Custom Header Line 2', 'ہیڈر لائن 2')}
                </label>
                <input
                  type="text"
                  value={receipt.customHeaderLine2 || ''}
                  onChange={e => updateReceiptSetting('customHeaderLine2', e.target.value)}
                  className={inputCls}
                  placeholder="WELCOME TO RESTAURANT"
                />
              </div>
            </div>

            {/* Wi-Fi Details */}
            {receipt.showWifiPin && (
              <div className="p-3 rounded-xl bg-stone-900 border border-stone-800 space-y-2">
                <span className="text-[11px] font-bold text-amber-400 flex items-center gap-1.5">
                  <Wifi className="h-3.5 w-3.5" />
                  {t('Guest Wi-Fi Details Printed on Bill', 'رسید پر پرنٹ ہونے والا کسٹمر وائی فائی')}
                </span>
                <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={receipt.wifiSsid || ''}
                    onChange={e => updateReceiptSetting('wifiSsid', e.target.value)}
                    placeholder="Wi-Fi Name (SSID)"
                    className={inputCls}
                  />
                  <div className="relative">
                    <input
                      type={showWifiPwd ? 'text' : 'password'}
                      value={receipt.wifiPassword || ''}
                      onChange={e => updateReceiptSetting('wifiPassword', e.target.value)}
                      placeholder="Wi-Fi Password"
                      className={`${inputCls} pe-9`}
                      autoComplete="off"
                    />
                    <button type="button" onClick={() => setShowWifiPwd(!showWifiPwd)} aria-label={showWifiPwd ? 'Hide Wi-Fi password' : 'Show Wi-Fi password'} className="absolute inset-y-0 end-0 pe-2.5 flex items-center text-stone-400 hover:text-white transition-colors cursor-pointer">
                      {showWifiPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Custom Footers */}
            <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-stone-300 mb-1">
                  {t('Custom Footer (English)', 'رسید کے اختتام کا پیغام (انگریزی)')}
                </label>
                <input
                  type="text"
                  value={receipt.customFooterLine1 || ''}
                  onChange={e => updateReceiptSetting('customFooterLine1', e.target.value)}
                  className={inputCls}
                  placeholder="Thank you! Come again soon."
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-stone-300 mb-1">
                  {t('Custom Footer (Urdu)', 'رسید کے اختتام کا پیغام (اردو)')}
                </label>
                <input
                  type="text"
                  value={receipt.customFooterLine2 || ''}
                  onChange={e => updateReceiptSetting('customFooterLine2', e.target.value)}
                  className={`${inputCls} font-serif`}
                  placeholder="کھانا پسند آنے کا شکریہ۔"
                />
              </div>
            </div>
          </div>

          {/* Right Column: Live Interactive Thermal Receipt Preview */}
          <div className="lg:col-span-5 p-3 rounded-2xl bg-stone-950 border border-stone-800 space-y-2">
            <div className="flex items-center justify-between pb-1 border-b border-stone-800">
              <span className="text-[11px] font-bold text-stone-400 flex items-center gap-1.5">
                <Eye className="h-3.5 w-3.5 text-amber-400" />
                {t('Live Thermal Print Preview', 'لائیو تھرمل بل پیش منظر')}
              </span>
              <span className="text-[10px] font-mono text-stone-500">{receipt.paperWidth}</span>
            </div>

            {/* Thermal Slip Simulation */}
            <div className={`mx-auto bg-white text-black p-4 rounded-xl font-mono text-xs shadow-2xl space-y-2 border border-gray-300 transition-[max-width] ${
              receipt.paperWidth === '58mm' ? 'max-w-[240px] text-[10px]' : 'max-w-[300px]'
            }`}>
              {/* Header */}
              <div className={`${headerAlignClass(resolveSlipHeader(formData, { imageBasePx: 48, imageMaxWidthBasePx: 180 }).align)} border-b border-black pb-2`}>
                {/* Slip header: preview mirrors print (logo/brand/custom image) */}
                {(() => { const sh = resolveSlipHeader(formData, { imageBasePx: 48, imageMaxWidthBasePx: 180 }); return sh.imageUrl ? (
                  <div className={`flex ${headerFlexJustifyClass(sh.align)}`}>
                    <img src={sh.imageUrl} alt="Header" className="object-contain" style={{ height: `${sh.imageHeightPx}px`, maxWidth: `${sh.imageMaxWidthPx}px` }} />
                  </div>
                ) : null; })()}
                {receipt.customHeaderLine1 && (
                  <p className="text-[9px] font-bold text-gray-700">{receipt.customHeaderLine1}</p>
                )}
                {receipt.customHeaderLine2 && (
                  <p className="text-[9px] font-bold text-gray-700">{receipt.customHeaderLine2}</p>
                )}
                {resolveSlipHeader(formData).showBrandName && (
                  <h4 className={`${resolveSlipHeader(formData).brandBold ? 'font-black' : 'font-bold'} uppercase leading-tight`} style={{ fontSize: `${brandNameFontPx(14, resolveSlipHeader(formData).brandScale)}px` }}>{formData.businessName}</h4>
                )}
                {receipt.showUrduName && (
                  <p className="text-xs font-serif font-bold text-gray-800">{formData.businessNameUrdu}</p>
                )}
                {receipt.showAddress && (
                  <p className="text-[9px] text-gray-600 mt-0.5">{formData.address}</p>
                )}
                {receipt.showPhone && (
                  <p className="text-[9px] font-bold">Tel: {formData.phone}</p>
                )}
                {receipt.showNtn && formData.ntnNumber && (
                  <p className="text-[8px] text-gray-600">NTN: {formData.ntnNumber}</p>
                )}
                <div className="mt-1 text-[10px] font-bold border-t border-dashed border-gray-400 pt-1 flex justify-between">
                  <span>INV #ORD-8492</span>
                  {receipt.showOrderType && <span>DINE-IN</span>}
                </div>
              </div>

              {/* Order Meta */}
              <div className="text-[10px] space-y-0.5 border-b border-black pb-1.5">
                {receipt.showTableRoom && (
                  <div className="flex justify-between font-bold">
                    <span>TABLE:</span>
                    <span>T-4 (Family Hall)</span>
                  </div>
                )}
                {receipt.showWaiter && (
                  <div className="flex justify-between">
                    <span>WAITER / SERVER:</span>
                    <span>Tariq (EMP-101)</span>
                  </div>
                )}
                <div className="flex justify-between text-gray-600 text-[9px]">
                  <span>TIME:</span>
                  <span>{new Date().toLocaleTimeString()}</span>
                </div>
              </div>

              {/* Sample Items */}
              <div className="space-y-1 border-b border-black pb-1.5 text-[10px]">
                <div className="flex justify-between font-bold border-b border-dashed border-gray-400 pb-0.5">
                  <span>ITEM</span>
                  <span className="w-8 text-center">QTY</span>
                  <span className="w-12 text-right">TOTAL</span>
                </div>
                <div className="flex justify-between">
                  <div>
                    <span className="font-bold block">Shinwari Karahi (Half)</span>
                    {receipt.showItemUrdu && <span className="text-[9px] text-gray-600 block">چکن شنواری کڑاہی</span>}
                  </div>
                  <span className="w-8 text-center">1</span>
                  <span className="w-12 text-right font-bold">980</span>
                </div>
                <div className="flex justify-between">
                  <div>
                    <span className="font-bold block">Roghni Naan</span>
                  </div>
                  <span className="w-8 text-center">4</span>
                  <span className="w-12 text-right font-bold">240</span>
                </div>
              </div>

              {/* Calculations */}
              <div className="space-y-0.5 text-[10px] border-b border-black pb-1.5">
                <div className="flex justify-between">
                  <span>SUBTOTAL:</span>
                  <span>{formatMoney(1220, formData)}</span>
                </div>
                <div className="flex justify-between">
                  <span>{formData.taxName || 'GST'} ({formData.gstRate}%):</span>
                  <span>{formatMoney(Math.round((1220 * formData.gstRate) / 100), formData)}</span>
                </div>
                {(formData.serviceChargeRate || 0) > 0 && (
                  <div className="flex justify-between">
                    <span>SERVICE CHARGES ({formData.serviceChargeRate}%):</span>
                    <span>{formatMoney(Math.round((1220 * (formData.serviceChargeRate || 0)) / 100), formData)}</span>
                  </div>
                )}
                <div className="flex justify-between font-black text-xs pt-1 border-t border-dashed border-black">
                  <span>NET PAYABLE:</span>
                  <span>{formatMoney(1220 + Math.round((1220 * formData.gstRate) / 100) + Math.round((1220 * (formData.serviceChargeRate || 0)) / 100), formData)}</span>
                </div>
              </div>

              {/* Wi-Fi Credentials on Slip */}
              {receipt.showWifiPin && (
                <div className="p-1.5 rounded bg-gray-100 border border-gray-300 text-center text-[9px] space-y-0.5">
                  <span className="font-bold block">📶 Free Guest Wi-Fi:</span>
                  <span className="block font-mono">SSID: {receipt.wifiSsid || 'Guest'}</span>
                  {receipt.wifiPassword && <span className="block font-mono font-bold">Pass: {receipt.wifiPassword}</span>}
                </div>
              )}

              {/* QR (same block the printed receipt renders) */}
              {receipt.showQrCode && (
                <div className="flex flex-col items-center justify-center pt-1 text-center">
                  <div className="p-2 bg-white border border-black rounded inline-block">
                    <svg className="w-16 h-16" viewBox="0 0 100 100" fill="none" aria-label="QR code">
                      <rect width="100" height="100" fill="white" />
                      <rect x="5" y="5" width="28" height="28" fill="black" /><rect x="9" y="9" width="20" height="20" fill="white" /><rect x="13" y="13" width="12" height="12" fill="black" />
                      <rect x="67" y="5" width="28" height="28" fill="black" /><rect x="71" y="9" width="20" height="20" fill="white" /><rect x="75" y="13" width="12" height="12" fill="black" />
                      <rect x="5" y="67" width="28" height="28" fill="black" /><rect x="9" y="71" width="20" height="20" fill="white" /><rect x="13" y="75" width="12" height="12" fill="black" />
                      <rect x="40" y="8" width="6" height="6" fill="black" /><rect x="50" y="14" width="6" height="6" fill="black" /><rect x="42" y="44" width="14" height="14" fill="black" /><rect x="65" y="70" width="10" height="6" fill="black" /><rect x="80" y="80" width="8" height="8" fill="black" />
                    </svg>
                  </div>
                  <p className="text-[8px] text-gray-600 mt-1">Scan for digital receipt</p>
                </div>
              )}

              {/* Footer messages */}
              <div className="text-center text-[9px] text-gray-700 space-y-0.5 pt-1">
                {receipt.customFooterLine1 && <p>{receipt.customFooterLine1}</p>}
                {receipt.customFooterLine2 && <p className="font-serif">{receipt.customFooterLine2}</p>}
                <p className="text-[8px] text-gray-500 mt-1">Software by MBA Hub: +92 303 7700067</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Logo & Custom Hotel Branding Suite */}
      <div className="p-4 sm:p-5 rounded-2xl glass-card border border-amber-500/40 shadow-xl space-y-4">
        <div className="flex items-center justify-between pb-2.5 border-b border-stone-800">
          <div className="flex items-center gap-2">
            <Image className="h-5 w-5 text-amber-400" />
            <div>
              <h3 className="font-bold text-sm text-white">
                {t('Hotel & Restaurant Brand Identity & Login Cover', 'ہوٹل برانڈنگ، لوگو و لاگ ان کور پکچر')}
              </h3>
              <p className="text-[11px] text-stone-400">
                {t('Customize your official logo, login screen showcase picture, and hospitality slogans', 'اپنا آفیشل لوگو، لاگ ان اسکرین کی تصویر اور ہوٹل کا سلوگن ترتیب دیں')}
              </p>
            </div>
          </div>
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-400 font-mono">
            {t('Login & Receipts Branding', 'لاگ ان و رسید برانڈنگ')}
          </span>
        </div>

        {/* Brand Logo Upload & Preview */}
        <div className="p-4 rounded-xl bg-stone-900/80 border border-stone-800 space-y-3">
          <h4 className="text-xs font-bold text-amber-300">
            {t('1. Official Brand Logo', '1. آفیشل برانڈ لوگو')}
          </h4>
          <div className="flex items-center gap-4">
            <div className="h-16 w-16 rounded-2xl bg-stone-950 border-2 border-dashed border-amber-500/40 flex items-center justify-center overflow-hidden shrink-0 shadow-md">
              {formData.logoUrl ? (
                <img src={formData.logoUrl} alt="Logo" className="h-full w-full object-cover" />
              ) : (
                <UtensilsCrossed className="h-7 w-7 text-amber-500/60" />
              )}
            </div>

            <div className="flex-1 space-y-1.5">
              <p className="text-xs text-stone-300">
                {t('Logo appears in the top navigation bar, login screen badge, and 80mm/58mm thermal receipts.', 'یہ لوگو ٹاپ نیوی گیشن بار، لاگ ان اسکرین اور تمام کسٹمر رسیدوں پر ظاہر ہوگا۔')}
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => logoInputRef.current?.click()}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-400 text-xs font-bold hover:bg-amber-500/25 transition-all cursor-pointer shadow-xs active:scale-95"
                >
                  <Upload className="h-3.5 w-3.5" />
                  {t('Upload Logo Image', 'لوگو تصویر اپلوڈ کریں')}
                </button>
                {formData.logoUrl && (
                  <button
                    type="button"
                    onClick={handleRemoveLogo}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs font-bold hover:bg-rose-500/20 transition-all cursor-pointer active:scale-95"
                  >
                    <X className="h-3.5 w-3.5" />
                    {t('Remove Logo', 'لوگو ہٹائیں')}
                  </button>
                )}
              </div>
              <input
                ref={logoInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={handleLogoUpload}
              />
              <p className="text-[11px] text-stone-400">
                {t('PNG, JPG ya WebP — bari image khud 1024px tak choti ho jati hai.', 'PNG، JPG یا WebP — بڑی تصویر خود 1024px تک چھوٹی ہو جاتی ہے۔')}
              </p>
              {logoBusy && <p className="text-[11px] text-amber-300">{t('Logo process ho raha hai…', 'لوگو پروسیس ہو رہا ہے…')}</p>}
              {logoError && <p className="text-[11px] font-bold text-rose-400">{logoError}</p>}
            </div>
          </div>

          {/* Logo scale + bill preview */}
          <div className="pt-2 border-t border-stone-800 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="logo-scale" className="text-xs font-bold text-stone-200">
                {t('Logo Size (Bill / KOT / Sidebar)', 'لوگو سائز (بل / KOT / سائڈ بار)')}
              </label>
              <span className="text-xs font-black text-amber-300">{clampLogoScale(formData.logoScale)}%</span>
            </div>
            <input
              id="logo-scale"
              type="range"
              min={LOGO_SCALE_MIN}
              max={LOGO_SCALE_MAX}
              step={5}
              value={clampLogoScale(formData.logoScale)}
              onChange={(e) => handleLogoScale(Number(e.target.value))}
              className="w-full accent-amber-500 cursor-pointer"
              aria-label={t('Logo size percent', 'لوگو سائز فیصد')}
            />
            <div className="flex justify-between text-[10px] text-stone-400">
              <span>{LOGO_SCALE_MIN}%</span>
              <button type="button" onClick={() => handleLogoScale(100)} className="min-h-[36px] px-2 -my-1 font-bold text-amber-400 hover:text-amber-300 cursor-pointer">
                {t('Reset 100%', '100% پر واپس')}
              </button>
              <span>{LOGO_SCALE_MAX}%</span>
            </div>
            {/* Receipt-style preview at chosen scale */}
            <div className="bg-white text-black rounded-xl p-3 text-center space-y-1">
              {formData.logoUrl ? (
                <img
                  src={formData.logoUrl}
                  alt="Logo preview"
                  className="mx-auto w-auto object-contain"
                  style={{ height: `${logoHeightPx(48, formData.logoScale)}px`, maxWidth: '220px' }}
                />
              ) : (
                <p className="text-[11px] text-stone-500">{t('Logo nahi hai — bill par sirf naam ayega.', 'لوگو نہیں ہے — بل پر صرف نام آئے گا۔')}</p>
              )}
              <p className="font-black text-sm uppercase tracking-wide">{formData.businessName || 'Restaurant'}</p>
              <p className="text-[10px] text-stone-500">{t('Bill preview — size yahi print hoga', 'بل پیش منظر — سائز یہی پرنٹ ہوگا')}</p>
            </div>
          </div>
        </div>

        {/* Hotel Login Cover Picture / Ambience Banner */}
        <div className="p-4 rounded-xl bg-stone-900/80 border border-stone-800 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold text-amber-300">
              {t('2. Login Screen Ambience Picture & Banner', '2. لاگ ان اسکرین کور پکچر و ہوٹل بینر')}
            </h4>
            <span className="text-[10px] text-stone-400">
              {t('Custom Hotel Photography', 'ہوٹل / ریسٹورنٹ کی تصویر')}
            </span>
          </div>

          {/* Live Banner Preview Card */}
          <div className="relative w-full h-44 sm:h-52 rounded-2xl overflow-hidden border border-amber-500/40 shadow-xl group">
            <img
              src={bannerBroken ? 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=1200&auto=format&fit=crop&q=80' : (formData.brandBannerUrl || 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=1200&auto=format&fit=crop&q=80')}
              alt="Login Cover Banner"
              onError={() => setBannerBroken(true)}
              onLoad={() => setBannerBroken(false)}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-stone-950 via-stone-950/40 to-transparent" />
            
            <div className="absolute top-3 start-3 px-2.5 py-1 rounded-full bg-black/70 backdrop-blur-md border border-emerald-500/40 flex items-center gap-1.5 text-[10px] font-bold text-emerald-400">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              <span>{isEn ? 'Live Login Display Preview' : 'لاگ ان اسکرین پر لائیو پیش منظر'}</span>
            </div>

            <div className="absolute bottom-3 start-3 end-3 flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500 text-stone-950 flex items-center justify-center font-black shadow-lg flex-shrink-0">
                {formData.logoUrl ? (
                  <img src={formData.logoUrl} alt="Logo" className="w-full h-full object-cover rounded-xl" />
                ) : (
                  <UtensilsCrossed className="w-5 h-5 stroke-[2.5]" />
                )}
              </div>
              <div className="min-w-0">
                <h4 className="text-sm sm:text-base font-black text-white truncate drop-shadow-md">
                  {formData.businessName || 'Restaurant Name'}
                </h4>
                <p className="text-[11px] text-amber-300 font-urdu truncate drop-shadow-xs">
                  {formData.taglineUrdu || formData.businessNameUrdu || 'عمدہ ذائقہ اور شاندار میزبانی'}
                </p>
              </div>
            </div>
          </div>

          {/* Banner Upload & Presets Controls */}
          <div className="space-y-3 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => bannerInputRef.current?.click()}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-black text-xs font-bold transition-all cursor-pointer shadow-md active:scale-95"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>{t('Upload Custom Picture from Computer / Mobile', 'کمپیوٹر یا موبائل سے اپنی تصویر اپلوڈ کریں')}</span>
              </button>

              {formData.brandBannerUrl && (
                <button
                  type="button"
                  onClick={handleRemoveBanner}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-stone-800 hover:bg-rose-950/40 text-stone-300 hover:text-rose-400 border border-stone-700 text-xs font-bold transition-all cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>{t('Reset to Default', 'طے شدہ پر ری سیٹ کریں')}</span>
                </button>
              )}

              <input
                ref={bannerInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleBannerUpload}
              />
            </div>

            {/* Quick 1-Click Luxury Theme Presets */}
            <div>
              <label className="block text-[11px] font-bold text-stone-400 mb-1.5">
                {t('Or Select from Luxury Hospitality Ambience Presets:', 'یا نیچے دی گئی لگژری ہوٹل تھیمز میں سے 1-کلک سے چنیں:')}
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {BANNER_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => persistInstantSettings(prev => ({ ...prev, brandBannerUrl: preset.url }))}
                    className={`p-2 rounded-xl border text-start transition-all cursor-pointer ${
                      formData.brandBannerUrl === preset.url
                        ? 'bg-amber-500/20 border-amber-500 text-white shadow-md'
                        : 'bg-stone-950 border-stone-800 text-stone-400 hover:border-amber-500/40 hover:text-stone-200'
                    }`}
                  >
                    <span className="text-xs font-bold block truncate">{preset.name}</span>
                    <span className="text-[10px] text-amber-400 block font-urdu truncate">{preset.nameUrdu}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Direct Image URL input — validated (Round 15 D7) */}
            <div>
              <label className="block text-[11px] font-bold text-stone-400 mb-1">
                {t('Or Paste Custom Image URL directly:', 'یا تصویر کا ڈائریکٹ انٹرنیٹ لنک (URL) یہاں درج کریں:')}
              </label>
              <input
                type="text"
                value={bannerUrlDraft}
                onChange={e => { setBannerUrlDraft(e.target.value); setBannerUrlError(''); }}
                onBlur={() => {
                  const url = bannerUrlDraft.trim();
                  if (!url) { setBannerUrlError(''); return; }
                  const v = validateBannerUrl(url);
                  if (!v.ok) { setBannerUrlError(v.error); return; }
                  setBannerUrlError('');
                  persistInstantSettings(prev => ({ ...prev, brandBannerUrl: url }));
                }}
                placeholder="https://example.com/my-hotel-banner.jpg"
                className={inputCls}
                aria-invalid={!!bannerUrlError}
              />
              {bannerUrlError && <p className="text-[11px] font-bold text-rose-400 mt-1">{bannerUrlError}</p>}
              {bannerBroken && !bannerUrlError && (
                <p className="text-[11px] font-bold text-amber-400 mt-1">{t('Ye image load nahi hui — default banner dikhaya ja raha hai. URL check karein.', 'یہ تصویر لوڈ نہیں ہوئی — طے شدہ بینر دکھایا جا رہا ہے۔')}</p>
              )}
            </div>
          </div>
        </div>

        {/* Sidebar Background (glass panel art) */}
        <div className="p-4 rounded-xl bg-stone-900/80 border border-stone-800 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold text-amber-300">
              {t('3. Sidebar Background', '3. سائڈ بار بیک گراؤنڈ')}
            </h4>
            <span className="text-[10px] text-stone-400">
              {t('Glass Panel Art', 'گلاس پینل آرٹ')}
            </span>
          </div>
          <p className="text-[11px] text-stone-400">
            {t('Sidebar ke peeche glass ke neeche dikhne wali tasveer chunein — default art, apni tasveer, logo ya brand naam.', 'سائڈ بار کے پیچھے گلاس کے نیچے دکھنے والی تصویر چنیں — طے شدہ آرٹ، اپنی تصویر، لوگو یا برانڈ نام۔')}
          </p>

          <div className="flex flex-col sm:flex-row gap-4">
            <div className="flex-1 space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                {([
                  { id: 'default', label: 'Default Art', labelUr: 'طے شدہ آرٹ' },
                  { id: 'custom', label: 'Custom Image', labelUr: 'اپنی تصویر' },
                  { id: 'logo', label: 'Logo', labelUr: 'لوگو' },
                  { id: 'brand', label: 'Brand Name', labelUr: 'برانڈ نام' },
                  { id: 'none', label: 'None (Plain Glass)', labelUr: 'کوئی نہیں (سادہ گلاس)' },
                ] as { id: SidebarBgMode; label: string; labelUr: string }[]).map(m => {
                  const active = normalizeSidebarBgMode(formData.sidebarBgMode) === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSidebarBgMode(m.id)}
                      className={`min-h-[44px] p-2 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                        active
                          ? 'bg-amber-500 text-black border-amber-400 shadow-md'
                          : 'bg-stone-950 border-stone-800 text-stone-300 hover:border-amber-500/40'
                      }`}
                    >
                      {t(m.label, m.labelUr)}
                    </button>
                  );
                })}
              </div>

              {normalizeSidebarBgMode(formData.sidebarBgMode) === 'custom' && (
                <div className="space-y-1.5">
                  <input ref={sidebarBgInputRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handleSidebarBgUpload} />
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" disabled={sidebarBgBusy} onClick={() => sidebarBgInputRef.current?.click()} className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500 text-black text-xs font-bold cursor-pointer disabled:opacity-50">
                      <Upload className="h-3.5 w-3.5" />
                      {sidebarBgBusy ? t('Uploading…', 'اپلوڈ ہو رہا ہے…') : t('Upload Sidebar Image', 'سائڈ بار تصویر اپلوڈ کریں')}
                    </button>
                    {formData.sidebarBgImageUrl && (
                      <button type="button" onClick={() => persistInstantSettings(prev => ({ ...prev, sidebarBgImageUrl: '' }))} className="px-3 py-2 rounded-xl bg-stone-800 text-stone-200 text-xs font-bold cursor-pointer">
                        {t('Remove Image', 'تصویر ہٹائیں')}
                      </button>
                    )}
                  </div>
                  <p className="text-[10px] text-stone-400">{t('PNG, JPG ya WebP — bari image khud 1024px tak choti ho jati hai.', 'PNG، JPG یا WebP — بڑی تصویر خود 1024px تک چھوٹی ہو جاتی ہے۔')}</p>
                  {!formData.sidebarBgImageUrl && (
                    <p className="text-[11px] font-bold text-amber-400">{t('Tasveer upload nahi hui — tab tak default art dikhega.', 'تصویر اپلوڈ نہیں ہوئی — تب تک طے شدہ آرٹ دکھے گا۔')}</p>
                  )}
                  {sidebarBgError && <p className="text-[11px] font-bold text-rose-400">{sidebarBgError}</p>}
                </div>
              )}

              {normalizeSidebarBgMode(formData.sidebarBgMode) === 'logo' && !formData.logoUrl && (
                <p className="text-[11px] font-bold text-amber-400">{t('Logo nahi hai — pehle oopar logo upload karein; tab tak default art dikhega.', 'لوگو نہیں ہے — پہلے اوپر لوگو اپلوڈ کریں؛ تب تک طے شدہ آرٹ دکھے گا۔')}</p>
              )}

              {normalizeSidebarBgMode(formData.sidebarBgMode) !== 'none' && (
                <div>
                  <div className="flex items-center justify-between text-[11px] font-bold text-stone-300">
                    <span>{t('Art Visibility', 'آرٹ کی نمائش')}</span>
                    <span className="text-amber-300">{clampSidebarBgVisibility(formData.sidebarBgVisibility)}%</span>
                  </div>
                  <input
                    type="range"
                    min={SIDEBAR_BG_VISIBILITY_MIN}
                    max={SIDEBAR_BG_VISIBILITY_MAX}
                    step={5}
                    value={clampSidebarBgVisibility(formData.sidebarBgVisibility)}
                    onChange={e => setSidebarBgVisibility(Number(e.target.value))}
                    className="w-full accent-amber-500 cursor-pointer"
                    aria-label={t('Art Visibility', 'آرٹ کی نمائش')}
                  />
                  <div className="flex justify-between text-[10px] text-stone-400">
                    <span>{SIDEBAR_BG_VISIBILITY_MIN}%</span>
                    <span>{SIDEBAR_BG_VISIBILITY_MAX}%</span>
                  </div>
                </div>
              )}
            </div>

            {/* Live mini-sidebar preview */}
            <div className="shrink-0 mx-auto sm:mx-0">
              <p className="text-[10px] font-bold text-stone-400 mb-1.5 text-center">{t('Sidebar Preview', 'سائڈ بار پیش منظر')}</p>
              <div className="sidebar-art dark preserve-dark relative w-44 h-72 rounded-2xl overflow-hidden border border-amber-500/30 shadow-xl">
                <SidebarBgArt
                  bg={resolveSidebarBg(formData)}
                  logoUrl={formData.logoUrl}
                  brandName={resolveSidebarBrandName(formData, language)}
                />
                <div className="relative z-[1] p-3 space-y-2">
                  <div className="flex items-center gap-2 pb-2 border-b border-emerald-500/20">
                    <div className="h-8 w-8 rounded-xl bg-gradient-to-tr from-emerald-600 to-amber-500 flex items-center justify-center shrink-0 overflow-hidden">
                      {formData.logoUrl ? <img src={formData.logoUrl} alt="" className="h-full w-full object-cover" /> : <UtensilsCrossed className="h-4 w-4 text-white" />}
                    </div>
                    <span className="text-[11px] font-black text-white leading-tight line-clamp-2">{formData.businessName || 'Restaurant'}</span>
                  </div>
                  {[t('Dashboard', 'ڈیش بورڈ'), t('POS Menu', 'مینیو و آرڈر'), t('Tables', 'ٹیبلز'), t('Reports', 'رپورٹس')].map((label, i) => (
                    <div key={label} className={`px-2.5 py-2 rounded-xl text-[11px] font-bold ${i === 0 ? 'sidebar-item-active' : 'text-stone-200'}`}>{label}</div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Taglines & Brand Slogans */}
        <div className="p-4 rounded-xl bg-stone-900/80 border border-stone-800 space-y-3">
          <h4 className="text-xs font-bold text-amber-300">
            {t('4. Hospitality Slogans & Taglines', '4. ہوٹل سلوگن و تعارفی جملے')}
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-stone-300 mb-1">
                {t('Tagline / Slogan (English)', 'سلوگن / ٹیگ لائن (انگریزی)')}
              </label>
              <input
                type="text"
                value={formData.tagline || ''}
                onChange={e => setFormData(prev => ({ ...prev, tagline: e.target.value }))}
                placeholder="e.g. Luxury Dining, Gourmet Flavors & Grand Hospitality"
                className={inputCls}
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-stone-300 mb-1">
                {t('Tagline / Slogan (Urdu)', 'سلوگن / ٹیگ لائن (اردو)')}
              </label>
              <input
                type="text"
                value={formData.taglineUrdu || ''}
                onChange={e => setFormData(prev => ({ ...prev, taglineUrdu: e.target.value }))}
                placeholder="مثلاً: عمدہ ذائقہ، شاہانہ ماحول اور شاندار میزبانی"
                className={`${inputCls} font-serif`}
              />
            </div>
          </div>
        </div>
      </div>

      {/* 4. Language */}
      <div className="p-3.5 rounded-2xl glass-card border border-stone-800 flex items-center justify-between">
        <div>
          <span className="text-xs font-bold text-white flex items-center gap-1.5">
            <Globe className="h-3.5 w-3.5 text-amber-400" />
            {t('Interface Language', 'انٹرفیس کی زبان', 'لغة الواجهة')}
          </span>
          <span className="text-[11px] text-stone-400">
            {t('Switch between English, Urdu, and Arabic.', 'انگلش، اردو اور عربی کے درمیان تبدیلی۔', 'التبديل بين الإنجليزية والأردية والعربية.')}
          </span>
        </div>
        <div className="flex gap-1.5">
          {(['ru', 'en', 'ur', 'ar'] as const).map(lang => (
            <button
              key={lang}
              type="button"
              onClick={() => {
                persistInstantSettings(prev => ({ ...prev, language: lang }));
                setLanguage(lang);
              }}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                (formData.language || language) === lang
                  ? 'bg-amber-500 text-black shadow-xs'
                  : 'bg-stone-800 text-stone-400 hover:bg-stone-700'
              }`}
            >
              {lang === 'ru' ? 'Roman Urdu' : lang === 'en' ? 'English' : lang === 'ur' ? 'اردو' : 'العربية'}
            </button>
          ))}
        </div>
      </div>

      {/* WhatsApp Cloud API Alerts (admin/owner only) */}
      {isWaAdmin && (
        <div className="p-4 sm:p-5 rounded-2xl glass-card border border-emerald-500/30 shadow-xl space-y-4">
          <div className="flex items-center justify-between pb-2.5 border-b border-stone-800">
            <div className="flex items-center gap-2">
              <MessageCircle className="h-5 w-5 text-emerald-400" />
              <div>
                <h3 className="font-bold text-sm text-white">
                  {t('WhatsApp Alerts', 'واٹس ایپ الرٹس')}
                </h3>
                <p className="text-[11px] text-stone-400">
                  {t('Send receipts and khata reminders from your own WhatsApp Business number (Meta Cloud API).', 'اپنے واٹس ایپ بزنس نمبر سے رسیدیں اور کھاتہ یاد دہانیاں بھیجیں (Meta Cloud API)۔')}
                </p>
              </div>
            </div>
            <label className="inline-flex items-center gap-2 cursor-pointer shrink-0">
              <span className="text-[11px] font-bold text-stone-300">{t('Enable WhatsApp sending', 'واٹس ایپ بھیجنا آن کریں')}</span>
              <input
                type="checkbox"
                checked={waEnabled}
                onChange={e => setWaEnabled(e.target.checked)}
                className="h-5 w-5 accent-emerald-500 cursor-pointer"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-stone-300 mb-1">
                {t('Phone Number ID', 'فون نمبر ID')}
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={waPhoneNumberId}
                onChange={e => setWaPhoneNumberId(e.target.value)}
                placeholder="1556184207572600"
                className={`${inputCls} font-mono`}
              />
              <p className="text-[10px] text-stone-500 mt-1">{t('From Meta app → WhatsApp → API Setup.', 'Meta ایپ → WhatsApp → API Setup سے لیں۔')}</p>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-stone-300 mb-1">
                {t('Access Token', 'ایکسیس ٹوکن')}
              </label>
              <div className="flex gap-1.5">
                <input
                  type={waShowToken ? 'text' : 'password'}
                  value={waTokenInput}
                  onChange={e => setWaTokenInput(e.target.value)}
                  placeholder={waHasToken ? t('Token saved ✓ — leave blank to keep saved', 'ٹوکن محفوظ ہے ✓ — خالی چھوڑیں تو وہی رہے گا') : t('Paste system-user token', 'سسٹم یوزر ٹوکن پیسٹ کریں')}
                  autoComplete="off"
                  className={`${inputCls} font-mono`}
                />
                <button
                  type="button"
                  onClick={() => setWaShowToken(v => !v)}
                  aria-label={t('Show or hide token', 'ٹوکن دکھائیں یا چھپائیں')}
                  className="min-h-[40px] min-w-[40px] px-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 inline-flex items-center justify-center cursor-pointer shrink-0"
                >
                  {waShowToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <p className="text-[10px] text-stone-500 mt-1">{t('Stored only on this device — never synced or included in backups.', 'صرف اس ڈیوائس پر محفوظ — سنک یا بیک اپ میں شامل نہیں ہوتا۔')}</p>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-stone-300 mb-1">
                {t('Template name', 'ٹیمپلیٹ کا نام')}
              </label>
              <input
                type="text"
                value={waTemplateName}
                onChange={e => setWaTemplateName(e.target.value)}
                placeholder="hello_world"
                className={`${inputCls} font-mono`}
              />
              <p className="text-[10px] text-stone-500 mt-1">{t('Approved Meta template. Blank = plain text (24h window only).', 'Meta سے منظور شدہ ٹیمپلیٹ۔ خالی = سادہ متن (صرف 24 گھنٹے ونڈو)۔')}</p>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-stone-300 mb-1">
                {t('Template language', 'ٹیمپلیٹ زبان')}
              </label>
              <input
                type="text"
                value={waTemplateLang}
                onChange={e => setWaTemplateLang(e.target.value)}
                placeholder="en_US"
                className={`${inputCls} font-mono`}
              />
            </div>
          </div>

          {/* Per-event templates (blank = single Template name above) */}
          <div className="space-y-3">
            <div>
              <span className="text-xs font-bold text-stone-200">{t('Per-event templates', 'ہر ایونٹ کے ٹیمپلیٹس')}</span>
              <p className="text-[10px] text-stone-500 mt-0.5">{t('Approved Meta template name per event. Blank uses the Template name above.', 'ہر ایونٹ کے لیے منظور شدہ Meta ٹیمپلیٹ کا نام۔ خالی ہو تو اوپر والا ٹیمپلیٹ استعمال ہوگا۔')}</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="wa-template-order-ready" className="block text-[11px] font-bold text-stone-300 mb-1">
                  {t('Order Ready template', 'آرڈر تیار ٹیمپلیٹ')}
                </label>
                <input
                  id="wa-template-order-ready"
                  type="text"
                  value={waTplOrderReady}
                  onChange={e => setWaTplOrderReady(e.target.value)}
                  placeholder="order_ready"
                  className={`${inputCls} font-mono`}
                />
                <label className="inline-flex items-center gap-2 cursor-pointer mt-1.5">
                  <input
                    id="wa-auto-order-ready"
                    type="checkbox"
                    checked={waAutoOrderReady}
                    onChange={e => setWaAutoOrderReady(e.target.checked)}
                    className="h-4 w-4 accent-emerald-500 cursor-pointer"
                  />
                  <span className="text-[11px] font-bold text-stone-300">{t('Auto-send when order is ready', 'آرڈر تیار ہونے پر خود بھیجیں')}</span>
                </label>
              </div>
              <div>
                <label htmlFor="wa-template-reservation-confirm" className="block text-[11px] font-bold text-stone-300 mb-1">
                  {t('Reservation Confirm template', 'ریزرویشن کنفرم ٹیمپلیٹ')}
                </label>
                <input
                  id="wa-template-reservation-confirm"
                  type="text"
                  value={waTplReservationConfirm}
                  onChange={e => setWaTplReservationConfirm(e.target.value)}
                  placeholder="reservation_confirm"
                  className={`${inputCls} font-mono`}
                />
                <label className="inline-flex items-center gap-2 cursor-pointer mt-1.5">
                  <input
                    id="wa-auto-reservation-confirm"
                    type="checkbox"
                    checked={waAutoReservationConfirm}
                    onChange={e => setWaAutoReservationConfirm(e.target.checked)}
                    className="h-4 w-4 accent-emerald-500 cursor-pointer"
                  />
                  <span className="text-[11px] font-bold text-stone-300">{t('Auto-send on reservation save', 'ریزرویشن محفوظ ہونے پر خود بھیجیں')}</span>
                </label>
              </div>
              <div>
                <label htmlFor="wa-template-khata-reminder" className="block text-[11px] font-bold text-stone-300 mb-1">
                  {t('Khata Reminder template', 'کھاتہ یاد دہانی ٹیمپلیٹ')}
                </label>
                <input
                  id="wa-template-khata-reminder"
                  type="text"
                  value={waTplKhataReminder}
                  onChange={e => setWaTplKhataReminder(e.target.value)}
                  placeholder="khata_reminder"
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div>
                <label htmlFor="wa-template-payment-received" className="block text-[11px] font-bold text-stone-300 mb-1">
                  {t('Payment Received template', 'ادائیگی موصول ٹیمپلیٹ')}
                </label>
                <input
                  id="wa-template-payment-received"
                  type="text"
                  value={waTplPaymentReceived}
                  onChange={e => setWaTplPaymentReceived(e.target.value)}
                  placeholder="payment_received"
                  className={`${inputCls} font-mono`}
                />
                <label className="inline-flex items-center gap-2 cursor-pointer mt-1.5">
                  <input
                    id="wa-auto-payment-received"
                    type="checkbox"
                    checked={waAutoPaymentReceived}
                    onChange={e => setWaAutoPaymentReceived(e.target.checked)}
                    className="h-4 w-4 accent-emerald-500 cursor-pointer"
                  />
                  <span className="text-[11px] font-bold text-stone-300">{t('Auto-send on khata payment', 'کھاتہ ادائیگی پر خود بھیجیں')}</span>
                </label>
              </div>
              <div>
                <label htmlFor="wa-template-sale-receipt" className="block text-[11px] font-bold text-stone-300 mb-1">
                  {t('Sale Receipt template', 'رسید ٹیمپلیٹ')}
                </label>
                <input
                  id="wa-template-sale-receipt"
                  type="text"
                  value={waTplSaleReceipt}
                  onChange={e => setWaTplSaleReceipt(e.target.value)}
                  placeholder="sale_receipt"
                  className={`${inputCls} font-mono`}
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSaveWhatsApp}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-black font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer transition-all active:scale-95"
            >
              <Save className="h-4 w-4" />
              {t('Save WhatsApp settings', 'واٹس ایپ سیٹنگز محفوظ کریں')}
            </button>
            {waHasToken && (
              <button
                type="button"
                onClick={handleRemoveWaToken}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 font-bold text-xs cursor-pointer transition-all active:scale-95"
              >
                {t('Remove token', 'ٹوکن ہٹائیں')}
              </button>
            )}
            {waSaveMsg && (
              <span className={`text-[11px] font-bold ${waSaveMsg.ok ? 'text-emerald-400' : 'text-rose-400'}`}>{waSaveMsg.text}</span>
            )}
          </div>

          {/* Test send */}
          <div className="p-3.5 rounded-xl bg-stone-900/80 border border-stone-800 space-y-2.5">
            <span className="text-xs font-bold text-emerald-300">{t('Send test message', 'ٹیسٹ پیغام بھیجیں')}</span>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="tel"
                value={waTestPhone}
                onChange={e => setWaTestPhone(e.target.value)}
                placeholder="03xx-xxxxxxx"
                className={`${inputCls} font-mono sm:max-w-[240px]`}
              />
              <button
                type="button"
                onClick={handleWaTestSend}
                disabled={waTestBusy}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all active:scale-95"
              >
                <Send className="h-3.5 w-3.5" />
                {waTestBusy ? t('Sending…', 'بھیج رہے ہیں…') : t('Send test', 'ٹیسٹ بھیجیں')}
              </button>
            </div>
            {waTestResult && (
              <p dir="ltr" className={`text-[11px] font-mono break-words ${waTestResult.ok ? 'text-emerald-400' : 'text-rose-400'}`}>{waTestResult.text}</p>
            )}
          </div>

          {/* Message log */}
          <div className="space-y-2">
            <span className="text-xs font-bold text-stone-200">{t('WhatsApp message log', 'واٹس ایپ پیغام لاگ')}</span>
            {waLog.length === 0 ? (
              <p className="text-[11px] text-stone-500">{t('No WhatsApp messages sent yet.', 'ابھی کوئی واٹس ایپ پیغام نہیں بھیجا گیا۔')}</p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-stone-800">
                <table className="w-full text-[11px]">
                  <thead>
                    <tr className="bg-stone-900 text-stone-400 text-start">
                      <th className="py-2 px-2.5 text-start font-bold">{t('Time', 'وقت')}</th>
                      <th className="py-2 px-2.5 text-start font-bold">{t('To', 'نمبر')}</th>
                      <th className="py-2 px-2.5 text-start font-bold">{t('Type', 'قسم')}</th>
                      <th className="py-2 px-2.5 text-start font-bold">{t('Status', 'حالت')}</th>
                      <th className="py-2 px-2.5 text-start font-bold">{t('Detail', 'تفصیل')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {waLog.slice(0, 20).map(row => (
                      <tr key={row.id} className="border-t border-stone-800/70">
                        <td className="py-2 px-2.5 text-stone-400 whitespace-nowrap">{new Date(row.at).toLocaleString()}</td>
                        <td dir="ltr" className="py-2 px-2.5 font-mono text-stone-200">{row.to}</td>
                        <td className="py-2 px-2.5 text-stone-300">{row.kind} · {row.template}</td>
                        <td className={`py-2 px-2.5 font-bold ${row.status === 'sent' ? 'text-emerald-400' : 'text-rose-400'}`}>{row.status}</td>
                        <td dir="ltr" className="py-2 px-2.5 font-mono text-stone-400 break-all">{row.status === 'sent' ? (row.messageId || row.provider) : (row.error || '')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 5. Main Settings Form */}
      <form onSubmit={handleSubmit} className="p-5 rounded-2xl glass-card border border-stone-800 space-y-4 shadow-xl">
        <div className="pb-2.5 border-b border-stone-800 flex items-center justify-between">
          <h3 className="font-bold text-sm text-white">
            {t('Profile, Tax Rates & Legal Identifiers', 'بنیادی معلومات، ٹیکس کی شرح و رجسٹریشن')}
          </h3>
          <span className="text-[10px] text-stone-400 font-mono">Auto-synced with KOT &amp; Receipts</span>
        </div>

        {/* Global Market, Currency & Regional Settings */}
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-amber-500/20">
            <span className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
              <Globe className="h-4 w-4 text-amber-400" />
              {t('Worldwide Regional & Currency Preset', 'بین الاقوامی مارکیٹ و کرنسی سیٹنگز')}
            </span>
            <span className="text-[10px] text-amber-300 font-mono font-bold bg-amber-500/20 px-2 py-0.5 rounded-full border border-amber-500/40">
              Active: {formData.currencyCode || 'PKR'} ({formData.currencySymbol || formData.defaultCurrency || 'Rs.'})
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-stone-300 mb-1">
                {t('Select Country / Region', 'ملک و ریجن منتخب کریں')}
              </label>
              <select
                value={formData.countryPreset || 'PK'}
                onChange={(e) => handleCountryPresetChange(e.target.value)}
                className="w-full bg-stone-900 border border-amber-500/40 rounded-xl px-3 py-2 text-xs text-amber-300 font-bold outline-none cursor-pointer"
              >
                <option value="PK">🇵🇰 Pakistan (PKR - Rs.)</option>
                <option value="US">🇺🇸 United States (USD - $)</option>
                <option value="UK">🇬🇧 United Kingdom (GBP - £)</option>
                <option value="AE">🇦🇪 United Arab Emirates (AED)</option>
                <option value="SA">🇸🇦 Saudi Arabia (SAR - ر.س)</option>
                <option value="EU">🇪🇺 European Union (EUR - €)</option>
                <option value="CA">🇨🇦 Canada (CAD - C$)</option>
                <option value="custom">🌐 Custom / Other</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-stone-300 mb-1">
                {t('Currency Symbol', 'کرنسی سمبل')}
              </label>
              <input
                type="text"
                value={formData.currencySymbol || formData.defaultCurrency || 'Rs.'}
                onChange={(e) => setFormData({ ...formData, currencySymbol: e.target.value, defaultCurrency: e.target.value })}
                className={`${inputCls} font-bold text-amber-400 font-mono`}
                placeholder="$, £, AED, Rs."
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-stone-300 mb-1">
                {t('Tax Label / Type', 'ٹیکس کی نوعیت / نام')}
              </label>
              <input
                type="text"
                value={formData.taxName || 'GST / Sales Tax'}
                onChange={(e) => setFormData({ ...formData, taxName: e.target.value })}
                className={inputCls}
                placeholder="VAT, Sales Tax, GST"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-stone-300 mb-1">
                {t('Country Dialing Code', 'ملکی فون کوڈ')}
              </label>
              <input
                type="text"
                value={formData.countryPhoneCode || '+92'}
                onChange={(e) => setFormData({ ...formData, countryPhoneCode: e.target.value })}
                className={`${inputCls} font-mono`}
                placeholder="+1, +44, +971, +92"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {field('Restaurant Name (English)', 'ریسٹورنٹ کا نام (انگریزی)',
            <input type="text" required value={formData.businessName}
              onChange={(e) => setFormData({ ...formData, businessName: e.target.value })}
              className={inputCls} />
          )}
          {field('Restaurant Name (Urdu)', 'ریسٹورنٹ کا نام (اردو)',
            <input type="text" required value={formData.businessNameUrdu}
              onChange={(e) => setFormData({ ...formData, businessNameUrdu: e.target.value })}
              className={`${inputCls} font-serif`} />
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          {field(`${formData.taxName || 'GST / Sales Tax'} Rate (%)`, `${formData.taxName || 'سیلز ٹیکس'} شرح (%)`,
            <input type="number" min={0} max={100} value={formData.gstRate}
              onChange={(e) => setFormData({ ...formData, gstRate: Number(e.target.value) || 0 })}
              className={`${inputCls} font-mono font-bold`} />
          )}
          {field('Dine-In Service Charge (%)', 'ڈائن اِن سروس چارجز (%)',
            <input type="number" min={0} max={100} value={formData.serviceChargeRate}
              onChange={(e) => setFormData({ ...formData, serviceChargeRate: Number(e.target.value) || 0 })}
              className={`${inputCls} font-mono font-bold`} />
          )}
          {field(`Default Delivery Fee (${formData.currencySymbol || formData.defaultCurrency || 'Rs.'})`, `طے شدہ ڈلیوری فیس (${formData.currencySymbol || formData.defaultCurrency || 'Rs.'})`,
            <input type="number" min={0} value={formData.deliveryFeeDefault}
              onChange={(e) => setFormData({ ...formData, deliveryFeeDefault: Number(e.target.value) || 0 })}
              className={`${inputCls} font-mono font-bold`} />
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {field('Cashier Discount Cap (%) — above needs Manager PIN', 'کیشیئر ڈسکاؤنٹ حد (%) — زیادہ پر مینیجر پن',
            <input type="number" min={0} max={100} value={formData.discountCapPercent ?? 30}
              onChange={(e) => setFormData({ ...formData, discountCapPercent: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })}
              className={`${inputCls} font-mono font-bold`} />
          )}
          {field('Opening Cash Float (drawer starting cash)', 'افتتاحی کیش فلوٹ (دراز کی ابتدائی نقدی)',
            <input type="number" min={0} value={formData.openingCashFloat ?? 0}
              onChange={(e) => setFormData({ ...formData, openingCashFloat: Math.max(0, Number(e.target.value) || 0) })}
              className={`${inputCls} font-mono font-bold`} />
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          {field('Contact Phone Numbers', 'رابطہ فون نمبرز',
            <input type="text" value={formData.phone}
              onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
              className={inputCls} />
          )}
          {field('Official Contact Email', 'آفیشل ای میل پتہ',
            <input type="email" value={formData.email || ''}
              onChange={(e) => setFormData({ ...formData, email: e.target.value })}
              placeholder="contact@yourrestaurant.com"
              className={inputCls} />
          )}
          {field('NTN / STRN Registration', 'NTN / STRN رجسٹریشن نمبر',
            <input type="text" value={formData.ntnNumber}
              onChange={(e) => setFormData({ ...formData, ntnNumber: e.target.value })}
              className={`${inputCls} font-mono`} />
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {field('Address (English)', 'پتہ (انگریزی)',
            <input type="text" value={formData.address}
              onChange={(e) => setFormData({ ...formData, address: e.target.value })}
              className={inputCls} />
          )}
          {field('Address (Urdu)', 'پتہ (اردو)',
            <input type="text" value={formData.addressUrdu}
              onChange={(e) => setFormData({ ...formData, addressUrdu: e.target.value })}
              className={`${inputCls} font-serif`} />
          )}
        </div>

        <div className="pt-2 border-t border-stone-800">
          <button
            type="submit"
            className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-black font-bold text-xs shadow-md shadow-amber-500/20 transition-all active:scale-95 cursor-pointer"
          >
            <Save className="h-4 w-4" />
            {t('Save All Settings & Receipt Customization', 'تمام ترتیبات و رسید کسٹمائزیشن محفوظ کریں')}
          </button>
        </div>
      </form>

      {/* 6. Admin Login Password & Account Security */}
      <div className="p-5 rounded-2xl glass-card border border-amber-500/30 space-y-3 shadow-xl">
        <div className="pb-2.5 border-b border-stone-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-amber-400" />
            <div>
              <h3 className="font-bold text-sm text-white">
                {t('Admin Login Password & Account Security', 'ایڈمن لاگ ان پاس ورڈ اور سیکیورٹی')}
              </h3>
              <p className="text-[11px] text-stone-400">
                {t('Change your trial/default Admin password anytime (Username: admin).', 'آپ کسی بھی وقت اپنا ٹرائل یا ڈیفالٹ ایڈمن پاس ورڈ تبدیل کر سکتے ہیں۔')}
              </p>
            </div>
          </div>
          <span className="px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 font-mono text-[10px]">User: admin</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-[11px] font-bold text-stone-300 mb-1">
              {t('Current Password', 'موجودہ پاس ورڈ')}
            </label>
            <input
              type="password"
              value={currentAdminPwd}
              onChange={(e) => setCurrentAdminPwd(e.target.value)}
              placeholder="Current password"
              className={`${inputCls} font-mono`}
              autoComplete="current-password"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-stone-300 mb-1">
              {t('New Admin Password', 'نیا ایڈمن پاس ورڈ')}
            </label>
            <div className="relative">
              <input
                type={showNewAdminPwd ? 'text' : 'password'}
                value={newAdminPwd}
                onChange={(e) => setNewAdminPwd(e.target.value)}
                placeholder="Min 8 characters"
                className={`${inputCls} font-mono pe-9`}
                autoComplete="new-password"
              />
              <button type="button" onClick={() => setShowNewAdminPwd(!showNewAdminPwd)} aria-label={showNewAdminPwd ? 'Hide password' : 'Show password'} className="absolute inset-y-0 end-0 pe-2.5 flex items-center text-stone-400 hover:text-white transition-colors cursor-pointer">
                {showNewAdminPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-stone-300 mb-1">
              {t('Confirm Password', 'پاس ورڈ کی تصدیق')}
            </label>
            <div className="relative">
              <input
                type={showConfirmAdminPwd ? 'text' : 'password'}
                value={confirmAdminPwd}
                onChange={(e) => setConfirmAdminPwd(e.target.value)}
                placeholder="Repeat password"
                className={`${inputCls} font-mono pe-9`}
                autoComplete="new-password"
              />
              <button type="button" onClick={() => setShowConfirmAdminPwd(!showConfirmAdminPwd)} aria-label={showConfirmAdminPwd ? 'Hide password' : 'Show password'} className="absolute inset-y-0 end-0 pe-2.5 flex items-center text-stone-400 hover:text-white transition-colors cursor-pointer">
                {showConfirmAdminPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={handleChangeAdminPassword}
            className="py-2 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-black text-xs cursor-pointer transition-colors"
          >
            {t('Update Admin Password', 'پاس ورڈ تبدیل کریں')}
          </button>
        </div>

        {pwdUpdateMsg && (
          <div className={`p-2.5 rounded-xl text-xs font-bold ${pwdUpdateMsg.ok ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30' : 'bg-rose-500/15 text-rose-300 border border-rose-500/30'}`}>
            {pwdUpdateMsg.text}
          </div>
        )}
      </div>

      {/* Recovery Key card (admin only): hash-only on server, rotate with re-entry */}
      <RecoveryKeySettingsCard
        isAdmin={dataService.getCurrentUser()?.role === 'admin'}
        defaultUsername={(dataService.getEmployees().find(e => e.role === 'admin') as any)?.username || 'admin'}
        onRotate={(u, p) => restaurantSaasService.rotateRecoveryKey(u, p)}
      />
      {rotatedRecoveryKey && (
        <RecoveryKeyGateOverlay
          recoveryKey={rotatedRecoveryKey}
          heading="Aap ki Nayi Recovery Key"
          proceedLabel="Band Karein"
          onProceed={() => setRotatedRecoveryKey('')}
        />
      )}
    </div>
  );
};
