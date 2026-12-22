import React, { useState, useEffect } from 'react';
import { logoHeightPx } from '../../utils/logoImage';
import {
  UtensilsCrossed,
  LayoutGrid,
  Building2,
  Smartphone,
  Settings,
  Moon,
  Sun,
  Clock,
  LayoutDashboard,
  ChefHat,
  Users,
  Wallet,
  BookOpen,
  Boxes,
  Sparkles,
  Bike,
  LogOut,
  MoreHorizontal,
  Menu,
  X,
  ChevronsLeft,
  ChevronsRight,
  BarChart3,
  Rocket,
} from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { useLanguage, Language } from '../../context/LanguageContext';
import { dataService } from '../../services/dataService';
import { resolveSidebarBg, resolveSidebarBrandName } from '../../utils/sidebarBg';
import { SidebarBgArt } from './SidebarBgArt';
import { Employee } from '../../types';

interface SidebarProps {
  activeTab: string;
  onTabChange: (tab: string) => void;
  occupiedTableCount: number;
  totalTableCount: number;
  occupiedRoomCount: number;
  totalRoomCount: number;
  settingsVersion?: number;
  currentUser: Employee | null;
  onLogout: () => void;
}

const LiveClock: React.FC = React.memo(() => {
  const { language } = useLanguage();
  // Round 15 (D8): clock follows the UI language, always 12-hour.
  const locale = language === 'ar' ? 'ar' : language === 'ur' ? 'ur-PK' : 'en-PK';
  const fmt = () => new Date().toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', hour12: true });
  const [timeStr, setTimeStr] = useState<string>(fmt);
  useEffect(() => {
    setTimeStr(fmt());
    const timer = setInterval(() => setTimeStr(fmt()), 15000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locale]);
  return (
    <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs font-mono text-emerald-700 dark:text-emerald-300 whitespace-nowrap shrink-0">
      <Clock className="h-3.5 w-3.5 shrink-0" />
      <span className="font-bold">{timeStr}</span>
    </div>
  );
});

const LANGS: { id: Language; label: string }[] = [
  { id: 'ru', label: 'Roman Urdu' },
  { id: 'en', label: 'English' },
  { id: 'ur', label: 'اردو' },
  { id: 'ar', label: 'العربية' },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onTabChange,
  occupiedTableCount,
  totalTableCount,
  occupiedRoomCount,
  totalRoomCount,
  currentUser,
  onLogout,
}) => {
  const { isDark, toggleTheme } = useTheme();
  const { language, setLanguage, t } = useLanguage();
  const [moreOpen, setMoreOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Mobile drawer / More sheet: Escape closes, body scroll locks while open.
  useEffect(() => {
    if (!drawerOpen && !moreOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setDrawerOpen(false); setMoreOpen(false); }
    };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [drawerOpen, moreOpen]);

  // Close mobile navigation whenever the route (tab) changes.
  useEffect(() => { setDrawerOpen(false); setMoreOpen(false); }, [activeTab]);
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try { return localStorage.getItem('mba_sidebar_collapsed') === '1'; } catch { return false; }
  });
  const toggleCollapsed = () => setCollapsed(prev => {
    const next = !prev;
    try { localStorage.setItem('mba_sidebar_collapsed', next ? '1' : '0'); } catch { /* storage unavailable */ }
    return next;
  });
  const settings = dataService.getSettings();

  const userRole = currentUser?.role || '';
  const isWaiter = userRole === 'waiter' || userRole === 'captain';
  const isRider = userRole === 'rider';

  const allTabs = [
    { id: 'dashboard', label: t('Dashboard', 'ڈیش بورڈ', 'لوحة التحكم'), icon: <LayoutDashboard className="h-4 w-4" />, badge: null as string | null, roles: ['admin', 'manager'] },
    { id: 'pos', label: t('POS Menu', 'مینیو و آرڈر', 'نقطة البيع'), icon: <UtensilsCrossed className="h-4 w-4" />, badge: null, roles: ['admin', 'manager', 'captain', 'waiter', 'cashier'] },
    { id: 'kitchen', label: t('Kitchen KDS', 'باورچی خانہ', 'شاشة المطبخ'), icon: <ChefHat className="h-4 w-4" />, badge: null, roles: ['admin', 'manager', 'chef'] },
    { id: 'tables', label: t('Tables', 'ٹیبلز', 'الطاولات'), icon: <LayoutGrid className="h-4 w-4" />, badge: `${occupiedTableCount}/${totalTableCount}`, roles: ['admin', 'manager', 'captain', 'waiter', 'cashier'] },
    { id: 'inventory', label: t('Raw Stock & BOM', 'را میٹریل و ریسیپی', 'المخزون والوصفات'), icon: <Boxes className="h-4 w-4" />, badge: null, roles: ['admin', 'manager'] },
    { id: 'banquet', label: t('Banquets & Events', 'بینکوئٹ ہال بکنگ', 'الحفلات والفعاليات'), icon: <Sparkles className="h-4 w-4" />, badge: null, roles: ['admin', 'manager'] },
    { id: 'khata', label: t('Khata & Vendors', 'کھاتہ و سپلائرز', 'الحسابات والموردين'), icon: <BookOpen className="h-4 w-4" />, badge: null, roles: ['admin', 'manager'] },
    { id: 'staff', label: t('Staff & Waiters', 'اسٹاف و ویٹرز', 'الموظفون'), icon: <Users className="h-4 w-4" />, badge: null, roles: ['admin', 'manager'] },
    { id: 'expenses', label: t('Expenses', 'اخراجات', 'المصروفات'), icon: <Wallet className="h-4 w-4" />, badge: null, roles: ['admin', 'manager'] },
    { id: 'reports', label: t('Reports', 'رپورٹس', 'التقارير'), icon: <BarChart3 className="h-4 w-4" />, badge: null, roles: ['admin', 'manager'] },
    { id: 'advanced', label: t('Advanced Ops', 'ایڈوانسڈ آپس', 'العمليات المتقدمة'), icon: <Rocket className="h-4 w-4" />, badge: null, roles: ['admin', 'manager'] },
    ...(settings.activeMode === 'hotel_and_restaurant'
      ? [{ id: 'hotel', label: t('Hotel Rooms', 'ہوٹل رومز', 'الغرف'), icon: <Building2 className="h-4 w-4" />, badge: `${occupiedRoomCount}/${totalRoomCount}`, roles: ['admin', 'manager'] }]
      : []),
    { id: 'waiter', label: isWaiter ? t('My Orders & Comm.', 'میرے آرڈرز و کمیشن', 'طلباتي وعمولتي') : t('Waiter App', 'ویٹر ایپ', 'تطبيق النادل'), icon: <Smartphone className="h-4 w-4" />, badge: null, roles: ['admin', 'manager', 'captain', 'waiter'] },
    { id: 'rider', label: isRider ? t('My Deliveries', 'میری ڈیلیوریز', 'توصيلاتي') : t('Rider Portal', 'رائیڈر پورٹل', 'بوابة التوصيل'), icon: <Bike className="h-4 w-4" />, badge: null, roles: ['rider'] },
    { id: 'settings', label: t('Settings', 'سیٹنگز', 'الإعدادات'), icon: <Settings className="h-4 w-4" />, badge: null, roles: ['admin', 'manager'] },
  ];

  const tabs = allTabs.filter(tab => tab.roles.includes(userRole));
  const mobilePrimary = tabs.slice(0, 4);
  const mobileRest = tabs.slice(4);

  const brandLogoPx = Math.min(64, Math.max(24, logoHeightPx(40, settings.logoScale)));
  // Customizable sidebar background (Settings → Sidebar Background).
  const sidebarBg = resolveSidebarBg(settings);
  const sidebarBrandName = resolveSidebarBrandName(settings, language);
  const sidebarBgArt = (
    <SidebarBgArt bg={sidebarBg} logoUrl={settings.logoUrl} brandName={sidebarBrandName} />
  );
  const brand = (
    <div className="flex items-center gap-2.5 min-w-0 flex-1">
      <div
        className="rounded-2xl bg-gradient-to-tr from-emerald-600 via-emerald-500 to-amber-400 p-[2px] shadow-md shadow-emerald-500/25 overflow-hidden shrink-0"
        style={{ height: `${brandLogoPx}px`, width: `${brandLogoPx}px` }}
      >
        {settings.logoUrl ? (
          <img src={settings.logoUrl} alt="Logo" className="h-full w-full rounded-2xl object-cover" />
        ) : (
          <div className="h-full w-full rounded-2xl bg-stone-900 flex items-center justify-center">
            <UtensilsCrossed className="h-5 w-5 text-emerald-400" />
          </div>
        )}
      </div>
      <div className="min-w-0">
        <h1 className="text-[12px] leading-tight font-black tracking-tight text-stone-900 dark:text-white line-clamp-3 break-words">
          {(language === 'ur' || language === 'ar')
            ? (settings.businessNameUrdu || settings.businessName || 'ریسٹورنٹ ای آر پی')
            : (settings.businessName || 'Hospitality Cloud ERP')}
        </h1>
        <p className="hidden min-[420px]:block lg:block text-[10px] leading-snug font-semibold text-emerald-700 dark:text-emerald-400/90 line-clamp-2 break-words">
          {t('Hotel & Restaurant Management', 'ہوٹل و ریسٹورنٹ مینجمنٹ', 'إدارة الفنادق والمطاعم')}
        </p>
      </div>
    </div>
  );

  const tabButton = (tab: typeof tabs[number], mobile = false) => {
    const isActive = activeTab === tab.id;
    const rail = !mobile && collapsed;
    return (
      <button
        key={tab.id}
        type="button"
        aria-current={isActive ? 'page' : undefined}
        aria-label={rail ? tab.label : undefined}
        title={rail ? tab.label : undefined}
        onClick={() => { onTabChange(tab.id); setMoreOpen(false); setDrawerOpen(false); }}
        className={mobile
          ? `flex flex-1 min-w-0 flex-col items-center justify-center gap-0.5 px-1 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer min-h-[52px] ${isActive ? 'text-emerald-600 dark:text-emerald-300 bg-emerald-500/15' : 'text-stone-500 dark:text-stone-400'}`
          : `sidebar-item group relative w-full flex items-center min-h-[42px] ${rail ? 'justify-center px-0 py-2' : 'gap-2.5 px-3 py-2'} rounded-xl text-[13px] font-bold cursor-pointer border border-transparent ${isActive ? 'sidebar-item-active' : 'text-stone-600 dark:text-stone-300 hover:bg-emerald-500/10 hover:text-stone-900 dark:hover:text-white'}`
        }
      >
        <span className={isActive ? 'text-emerald-600 dark:text-emerald-300' : 'text-amber-600 dark:text-amber-400'}>{tab.icon}</span>
        {!rail && <span className={mobile ? 'truncate max-w-[68px]' : 'flex-1 text-start truncate'}>{mobile && tab.id === 'kitchen' ? 'KDS' : tab.label}</span>}
        {tab.badge && !mobile && !rail && (
          <span className="text-[10px] px-1.5 py-0.5 rounded-full font-mono font-black bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">{tab.badge}</span>
        )}
        {tab.badge && rail && (
          <span className="absolute top-1 end-1 text-[9px] px-1 rounded-full font-mono font-black bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">{tab.badge}</span>
        )}
        {rail && (
          <span className="rail-tooltip pointer-events-none absolute start-full ms-3 top-1/2 -translate-y-1/2 z-50 whitespace-nowrap px-2.5 py-1.5 rounded-xl text-xs font-bold bg-stone-900 text-emerald-200 border border-emerald-500/40 shadow-xl opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity">
            {tab.label}{tab.badge ? ` · ${tab.badge}` : ''}
          </span>
        )}
      </button>
    );
  };

  return (
    <>
      {/* Desktop / tablet glass sidebar (collapsible icon-rail) */}
      <aside className={`glass-sidebar sidebar-art dark preserve-dark no-print hidden lg:flex flex-col ${collapsed ? 'w-[76px]' : 'w-60 xl:w-64'} shrink-0 sticky top-0 h-screen z-40 transition-[width] duration-300`}>
        {sidebarBgArt}
        <div className={`border-b border-emerald-500/15 ${collapsed ? 'p-3 flex flex-col items-center gap-2' : 'p-3 flex items-start justify-between gap-2'}`}>
          {collapsed ? (
            <div
              className="rounded-2xl bg-gradient-to-tr from-emerald-600 via-emerald-500 to-amber-400 p-[2px] shadow-md shadow-emerald-500/25 overflow-hidden shrink-0"
              style={{ height: `${brandLogoPx}px`, width: `${brandLogoPx}px` }}
            >
              {settings.logoUrl ? (
                <img src={settings.logoUrl} alt="Logo" className="h-full w-full rounded-2xl object-cover" />
              ) : (
                <div className="h-full w-full rounded-2xl bg-stone-900 flex items-center justify-center">
                  <UtensilsCrossed className="h-5 w-5 text-emerald-400" />
                </div>
              )}
            </div>
          ) : brand}
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label={collapsed ? t('Expand sidebar', 'سائیڈ بار کھولیں', 'توسيع الشريط') : t('Collapse sidebar', 'سائیڈ بار سکیڑیں', 'طي الشريط')}
            title={collapsed ? t('Expand sidebar', 'سائیڈ بار کھولیں', 'توسيع الشريط') : t('Collapse sidebar', 'سائیڈ بار سکیڑیں', 'طي الشريط')}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 hover:text-amber-500 cursor-pointer shrink-0"
          >
            {collapsed ? <ChevronsRight className="h-4 w-4 rtl:rotate-180" /> : <ChevronsLeft className="h-4 w-4 rtl:rotate-180" />}
          </button>
        </div>
        <nav className="flex-1 min-h-0 overflow-y-auto overflow-x-visible p-2.5 space-y-0.5" aria-label="Main">
          {tabs.map(tab => tabButton(tab))}
        </nav>
        <div className="p-2.5 border-t border-emerald-500/15 space-y-2">
          <div className={`flex items-center gap-2 ${collapsed ? 'flex-col' : 'justify-between'}`}>
            {!collapsed && <LiveClock />}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Light Mode' : 'Dark Mode'}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-stone-600 dark:text-stone-300 hover:text-amber-500 cursor-pointer shrink-0"
            >
              {isDark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
          {!collapsed && (
            <label className="block">
              <span className="sr-only">{t('Select Language', 'زبان منتخب کریں', 'اختر اللغة')}</span>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as Language)}
                className="w-full min-h-[44px] px-2.5 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs font-bold text-stone-700 dark:text-stone-200 cursor-pointer outline-none"
              >
                {LANGS.map(l => <option key={l.id} value={l.id} className="bg-white dark:bg-stone-900">{l.label}</option>)}
              </select>
            </label>
          )}
          {currentUser && (
            <div className={`flex items-center gap-2 px-2 py-1.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 ${collapsed ? 'flex-col' : ''}`}>
              <div className="h-9 w-9 rounded-xl bg-gradient-to-tr from-emerald-600 to-amber-500 flex items-center justify-center text-white font-black text-sm shrink-0" title={collapsed ? `${currentUser.name} (${currentUser.role})` : undefined} aria-hidden="true">
                {currentUser.name?.trim()?.charAt(0)?.toUpperCase() || '?'}
              </div>
              {!collapsed && (
                <div className="min-w-0 flex-1 leading-tight">
                  <div className="text-xs font-black text-stone-900 dark:text-white line-clamp-2 break-words">{currentUser.name}</div>
                  <div className="text-[10px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-400 line-clamp-2 break-words">{currentUser.role} · {currentUser.employeeId}</div>
                </div>
              )}
              <button
                type="button"
                onClick={onLogout}
                aria-label={t('Switch', 'اسٹاف بدلیں', 'تبديل')}
                title={t('Switch', 'اسٹاف بدلیں', 'تبديل')}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-rose-500 hover:bg-rose-500/15 cursor-pointer shrink-0"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile top bar: hamburger drawer + brand + compact controls */}
      <header className="glass-sidebar no-print lg:hidden sticky top-0 z-40 border-b border-emerald-500/20 px-2.5 py-2 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          aria-label={t('Open menu', 'مینیو کھولیں', 'فتح القائمة')}
          aria-expanded={drawerOpen}
          className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 cursor-pointer shrink-0"
        >
          <Menu className="h-5 w-5" />
        </button>
        {brand}
        <div className="flex items-center gap-1.5 shrink-0">
          <button type="button" onClick={toggleTheme} aria-label={isDark ? 'Light Mode' : 'Dark Mode'} className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl bg-emerald-500/10 border border-emerald-500/25 cursor-pointer">
            {isDark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
          </button>
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value as Language)}
            aria-label={t('Select Language', 'زبان منتخب کریں', 'اختر اللغة')}
            className="hidden min-[420px]:block px-1.5 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-[11px] font-bold cursor-pointer outline-none max-w-[96px] min-h-[44px]"
          >
            {LANGS.map(l => <option key={l.id} value={l.id}>{l.label}</option>)}
          </select>
          {currentUser && (
            <button type="button" onClick={onLogout} aria-label={t('Switch', 'اسٹاف بدلیں', 'تبديل')} className="hidden min-[420px]:inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-rose-500 hover:bg-rose-500/15 cursor-pointer">
              <LogOut className="h-4 w-4" />
            </button>
          )}
        </div>
      </header>

      {/* Mobile drawer (hamburger): full navigation, backdrop + Escape close */}
      {drawerOpen && (
        <div className="fixed inset-0 z-[60] lg:hidden" role="dialog" aria-modal="true" aria-label={t('Menu', 'مینیو', 'القائمة')}>
          <button
            type="button"
            aria-label={t('Close menu', 'مینیو بند کریں', 'إغلاق القائمة')}
            onClick={() => setDrawerOpen(false)}
            className="absolute inset-0 bg-black/70 cursor-pointer"
          />
          <div className="absolute start-0 top-0 h-full w-[86vw] max-w-xs glass-sidebar sidebar-art dark preserve-dark shadow-2xl flex flex-col overflow-hidden">
            {sidebarBgArt}
            <div className="flex items-center justify-between gap-2 p-3 border-b border-emerald-500/20">
              {brand}
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label={t('Close', 'بند کریں', 'إغلاق')}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl hover:bg-emerald-500/15 cursor-pointer shrink-0"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-1" aria-label="Main">
              {tabs.map(tab => tabButton(tab))}
            </nav>
            <div className="p-3 border-t border-emerald-500/20 space-y-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              <div className="flex items-center justify-between gap-2">
                <LiveClock />
                <button
                  type="button"
                  onClick={toggleTheme}
                  aria-label={isDark ? 'Light Mode' : 'Dark Mode'}
                  className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl bg-emerald-500/10 border border-emerald-500/25 cursor-pointer"
                >
                  {isDark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
                </button>
              </div>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as Language)}
                aria-label={t('Select Language', 'زبان منتخب کریں', 'اختر اللغة')}
                className="w-full px-2.5 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs font-bold cursor-pointer outline-none min-h-[44px]"
              >
                {LANGS.map(l => <option key={l.id} value={l.id}>{l.label}</option>)}
              </select>
              {currentUser && (
                <div className="flex items-center gap-2 px-2 py-2 rounded-2xl bg-emerald-500/10 border border-emerald-500/20">
                  <div className="h-9 w-9 rounded-xl bg-gradient-to-tr from-emerald-600 to-amber-500 flex items-center justify-center text-white font-black text-sm shrink-0" aria-hidden="true">
                    {currentUser.name?.trim()?.charAt(0)?.toUpperCase() || '?'}
                  </div>
                  <div className="min-w-0 flex-1 leading-tight">
                    <div className="text-xs font-black text-stone-900 dark:text-white line-clamp-2 break-words">{currentUser.name}</div>
                    <div className="text-[10px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-400 line-clamp-2 break-words">{currentUser.role} · {currentUser.employeeId}</div>
                  </div>
                  <button
                    type="button"
                    onClick={onLogout}
                    aria-label={t('Switch', 'اسٹاف بدلیں', 'تبديل')}
                    className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-rose-500 hover:bg-rose-500/15 cursor-pointer shrink-0"
                  >
                    <LogOut className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Mobile bottom nav */}
      <nav className="glass-sidebar no-print lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-emerald-500/25 px-2 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] flex items-stretch gap-1" aria-label="Main">
        {mobilePrimary.map(tab => tabButton(tab, true))}
        {mobileRest.length > 0 && (
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            className="flex flex-1 min-w-0 flex-col items-center justify-center gap-0.5 px-1 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer min-h-[52px] text-stone-500 dark:text-stone-400"
          >
            <MoreHorizontal className="h-4 w-4 text-amber-600 dark:text-amber-400" />
            <span>{t('More', 'مزید', 'المزيد')}</span>
          </button>
        )}
      </nav>

      {moreOpen && (
        <div className="fixed inset-0 z-[70] bg-black/70 lg:hidden" role="dialog" aria-modal="true" onClick={() => setMoreOpen(false)}>
          <div
            className="absolute bottom-0 inset-x-0 glass-sidebar rounded-t-3xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))] max-h-[85dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3">
              <span className="font-black text-sm">{t('More', 'مزید', 'المزيد')}</span>
              <button type="button" onClick={() => setMoreOpen(false)} aria-label={t('Close', 'بند کریں', 'إغلاق')} className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl hover:bg-emerald-500/15 cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-1">{mobileRest.map(tab => tabButton(tab))}</div>
          </div>
        </div>
      )}
    </>
  );
};
