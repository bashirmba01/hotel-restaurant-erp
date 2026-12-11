import React, { useState, useEffect } from 'react';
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
  Globe,
  Maximize2,
  Minimize2,
  Monitor,
  ChefHat,
  Users,
  Wallet,
  BookOpen,
  Bot,
  Boxes,
  Sparkles,
  Bike,
  LogOut,
  UserCheck,
  ChevronDown
} from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { useLanguage } from '../../context/LanguageContext';
import { dataService } from '../../services/dataService';
import { Employee } from '../../types';

interface NavbarProps {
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
  const [timeStr, setTimeStr] = useState<string>(() =>
    new Date().toLocaleTimeString('en-PK', { hour: '2-digit', minute: '2-digit' })
  );
  useEffect(() => {
    const updateTime = () => {
      setTimeStr(new Date().toLocaleTimeString('en-PK', { hour: '2-digit', minute: '2-digit' }));
    };
    const timer = setInterval(updateTime, 15000);
    return () => clearInterval(timer);
  }, []);
  return (
    <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-stone-100 dark:bg-stone-900 border border-stone-200 dark:border-stone-800 text-xs font-mono text-amber-700 dark:text-amber-400 shadow-inner whitespace-nowrap shrink-0">
      <Clock className="h-3.5 w-3.5 text-stone-500 shrink-0" />
      <span className="font-bold">{timeStr}</span>
    </div>
  );
});

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  onTabChange,
  occupiedTableCount,
  totalTableCount,
  occupiedRoomCount,
  totalRoomCount,
  settingsVersion,
  currentUser,
  onLogout,
}) => {
  const { isDark, toggleTheme } = useTheme();
  const { language, isEn, setLanguage, toggleLanguage, t } = useLanguage();
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [langDropdownOpen, setLangDropdownOpen] = useState<boolean>(false);
  const settings = dataService.getSettings();

  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else if (document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
  };

  const userRole = currentUser?.role || 'admin';
  const isWaiter = userRole === 'waiter' || userRole === 'captain';
  const isRider = userRole === 'rider';

  const allTabs = [
    { id: 'dashboard', label: t('Dashboard', 'ڈیش بورڈ', 'لوحة التحكم'), icon: <LayoutDashboard className="h-4 w-4" />, badge: null, roles: ['admin', 'manager'] },
    { id: 'pos', label: t('POS Menu', 'مینیو و آرڈر', 'نقطة البيع'), icon: <UtensilsCrossed className="h-4 w-4" />, badge: null, roles: ['admin', 'manager', 'captain', 'waiter', 'cashier'] },
    { id: 'kitchen', label: t('Kitchen KDS', 'باورچی خانہ', 'شاشة المطبخ'), icon: <ChefHat className="h-4 w-4" />, badge: null, roles: ['admin', 'manager', 'chef'] },
    { id: 'tables', label: t('Tables', 'ٹیبلز', 'الطاولات'), icon: <LayoutGrid className="h-4 w-4" />, badge: `${occupiedTableCount}/${totalTableCount}`, roles: ['admin', 'manager', 'captain', 'waiter', 'cashier'] },
    { id: 'inventory', label: t('Raw Stock & BOM', 'را میٹریل و ریسیپی', 'المخزون والوصفات'), icon: <Boxes className="h-4 w-4" />, badge: null, roles: ['admin', 'manager'] },
    { id: 'banquet', label: t('Banquets & Events', 'بینکوئٹ ہال بکنگ', 'الحفلات والفعاليات'), icon: <Sparkles className="h-4 w-4" />, badge: null, roles: ['admin', 'manager'] },
    { id: 'khata', label: t('Khata & Vendors', 'کھاتہ و سپلائرز', 'الحسابات والموردين'), icon: <BookOpen className="h-4 w-4" />, badge: null, roles: ['admin', 'manager'] },
    { id: 'staff', label: t('Staff & Waiters', 'اسٹاف و ویٹرز', 'الموظفون'), icon: <Users className="h-4 w-4" />, badge: null, roles: ['admin', 'manager'] },
    { id: 'expenses', label: t('Expenses', 'اخراجات', 'المصروفات'), icon: <Wallet className="h-4 w-4" />, badge: null, roles: ['admin', 'manager'] },
    ...(settings.activeMode === 'hotel_and_restaurant'
      ? [{ id: 'hotel', label: t('Hotel Rooms', 'ہوٹل رومز', 'الغرف'), icon: <Building2 className="h-4 w-4" />, badge: `${occupiedRoomCount}/${totalRoomCount}`, roles: ['admin', 'manager', 'captain', 'waiter'] }]
      : []),
    { id: 'waiter', label: isWaiter ? t('My Orders & Comm.', 'میرے آرڈرز و کمیشن', 'طلباتي وعمولتي') : t('Waiter App', 'ویٹر ایپ', 'تطبيق النادل'), icon: <Smartphone className="h-4 w-4" />, badge: null, roles: ['admin', 'manager', 'captain', 'waiter'] },
    { id: 'rider', label: isRider ? t('My Deliveries', 'میری ڈیلیوریز', 'توصيلاتي') : t('Rider Portal', 'رائیڈر پورٹل', 'بوابة التوصيل'), icon: <Bike className="h-4 w-4" />, badge: null, roles: ['rider'] },
    { id: 'settings', label: t('Settings', 'سیٹنگز', 'الإعدادات'), icon: <Settings className="h-4 w-4" />, badge: null, roles: ['admin', 'manager'] },
  ];

  const tabs = allTabs.filter(tab => tab.roles.includes(userRole));

  return (
    <header className="sticky top-0 z-40 w-full glass-card border-b border-amber-500/25 px-3 sm:px-4 lg:px-6 py-2 transition-colors no-print shadow-md">
      <div className="w-full flex flex-col xl:flex-row xl:items-center justify-between gap-2">
        {/* Brand Logo & Title */}
        <div className="flex items-center justify-between gap-2 min-w-0 xl:shrink-0">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="h-9 w-9 sm:h-11 sm:w-11 rounded-xl sm:rounded-2xl bg-gradient-to-tr from-amber-600 via-orange-500 to-amber-400 p-[2px] shadow-md shadow-amber-500/25 overflow-hidden shrink-0">
              {settings.logoUrl ? (
                <img
                  src={settings.logoUrl}
                  alt="Logo"
                  className="h-full w-full rounded-xl sm:rounded-2xl object-cover"
                />
              ) : (
                <div className="h-full w-full rounded-xl sm:rounded-2xl bg-stone-900 flex items-center justify-center">
                  <UtensilsCrossed className="h-5 w-5 text-amber-400" />
                </div>
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <h1 className="text-sm sm:text-base lg:text-lg font-black tracking-tight text-white font-serif truncate max-w-[170px] sm:max-w-[260px] xl:max-w-[195px]">
                  {isEn ? (settings.businessName || 'Hospitality Cloud ERP') : (settings.businessNameUrdu || settings.businessName || 'ریسٹورنٹ ای آر پی')}
                </h1>
                <span className="hidden 2xl:inline-flex items-center gap-1 text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-400 border border-amber-500/30 whitespace-nowrap shrink-0">
                  <Monitor className="h-2.5 w-2.5" /> Desktop
                </span>
              </div>
              <p className="hidden sm:block text-[11px] font-medium text-stone-400 truncate max-w-[260px] xl:max-w-[195px]">
                {isEn ? 'Hotel & Restaurant Management' : 'ہوٹل و ریسٹورنٹ مینجمنٹ ای آر پی'}
              </p>
            </div>
          </div>

          {/* Mobile & Tablet controls (< xl) */}
          <div className="xl:hidden flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              className="p-2 rounded-xl bg-stone-100 dark:bg-stone-900 border border-stone-200 dark:border-stone-800 text-stone-700 dark:text-stone-300 hover:text-amber-500 cursor-pointer"
              title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            >
              {isDark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-stone-600" />}
            </button>

            <div className="flex items-center bg-stone-100 dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-0.5">
              {(['en', 'ur', 'ar'] as const).map(l => (
                <button
                  key={l}
                  onClick={() => setLanguage(l)}
                  className={`px-1.5 sm:px-2 py-1 rounded-lg text-[10px] font-black cursor-pointer transition-all whitespace-nowrap ${
                    language === l ? 'bg-amber-500 text-black shadow-xs' : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                  }`}
                >
                  {l === 'en' ? 'EN' : l === 'ur' ? 'اردو' : 'عربي'}
                </button>
              ))}
            </div>

            {currentUser && (
              <button
                onClick={onLogout}
                className="p-1.5 pe-2 rounded-xl bg-stone-100 dark:bg-stone-900 border border-stone-200 dark:border-stone-800 text-stone-700 dark:text-stone-300 hover:text-rose-500 cursor-pointer flex items-center gap-1 shrink-0"
                title={isEn ? "Switch / Logout Staff" : "لاگ آؤٹ یا اسٹاف تبدیل کریں"}
              >
                <img
                  src={currentUser.avatarUrl || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150'}
                  alt={currentUser.name}
                  className="h-6 w-6 rounded-lg object-cover border border-amber-500/50 shrink-0"
                />
                <LogOut className="h-3.5 w-3.5 text-rose-500" />
              </button>
            )}

            <button onClick={toggleFullscreen} className="hidden sm:flex p-2 rounded-xl bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 hover:text-amber-500 cursor-pointer">
              {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Navigation Tabs - Clean, High-Contrast Horizontal Strip */}
        <nav className="flex-1 flex flex-wrap items-center gap-1 p-1 rounded-2xl bg-stone-100 dark:bg-stone-900 border border-stone-200 dark:border-stone-800 shadow-sm min-w-0">
          {tabs.map(tab => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => onTabChange(tab.id)}
                className={`px-3 sm:px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap border ${
                  isActive
                    ? 'bg-gradient-to-r from-amber-400 to-lime-300 text-stone-950 font-black shadow-lg shadow-amber-500/25 border-amber-300 scale-[1.02]'
                    : 'text-stone-700 dark:text-stone-300 hover:text-stone-950 dark:hover:text-white hover:bg-white dark:hover:bg-stone-800 border-transparent hover:border-stone-300 dark:hover:border-stone-700'
                }`}
              >
                <span className={isActive ? 'text-stone-950' : 'text-amber-600 dark:text-amber-400'}>{tab.icon}</span>
                <span>{tab.label}</span>
                {tab.badge && (
                  <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-mono font-black border ${
                    isActive 
                      ? 'bg-black/20 text-stone-950 border-black/20' 
                      : 'bg-stone-200 dark:bg-black/50 text-stone-800 dark:text-amber-300 border-stone-300 dark:border-amber-500/30'
                  }`}>
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Right Controls: Live Time, Language, Theme, Logout */}
        <div className="hidden xl:flex items-center gap-1.5 shrink-0">
          <LiveClock />

          <button
            onClick={toggleFullscreen}
            className="p-2.5 rounded-xl bg-stone-100 dark:bg-stone-900 border border-stone-200 dark:border-stone-800 text-stone-700 dark:text-stone-300 hover:text-amber-600 dark:hover:text-amber-400 transition-all cursor-pointer shadow-xs"
            title={isFullscreen ? 'Exit Fullscreen' : 'Enter Desktop Fullscreen (F11)'}
          >
            {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>

          {/* Compact Globe Dropdown for Language */}
          <div className="relative">
            <button
              onClick={() => setLangDropdownOpen(!langDropdownOpen)}
              className="px-2.5 py-2 rounded-xl bg-stone-100 dark:bg-stone-900 border border-stone-200 dark:border-stone-800 text-stone-700 dark:text-stone-300 hover:text-amber-600 dark:hover:text-amber-400 transition-all cursor-pointer shadow-xs flex items-center gap-1.5"
              title={isEn ? "Select Language" : "زبان منتخب کریں"}
            >
              <Globe className="h-4 w-4 text-amber-500 dark:text-amber-400" />
              <span className="text-xs font-bold text-stone-800 dark:text-white uppercase">
                {language === 'en' ? 'EN' : language === 'ur' ? 'اردو' : 'عربي'}
              </span>
              <ChevronDown className="h-3 w-3 text-stone-400" />
            </button>

            {langDropdownOpen && (
              <>
                <div 
                  className="fixed inset-0 z-40" 
                  onClick={() => setLangDropdownOpen(false)} 
                />
                <div className="absolute end-0 mt-2 w-36 py-1.5 rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-amber-500/40 shadow-2xl z-50 animate-in fade-in zoom-in-95">
                  {(['en', 'ur', 'ar'] as const).map(l => (
                    <button
                      key={l}
                      onClick={() => {
                        setLanguage(l);
                        setLangDropdownOpen(false);
                      }}
                      className={`w-full px-3 py-2 text-start text-xs font-bold transition-all flex items-center justify-between cursor-pointer ${
                        language === l
                          ? 'bg-amber-500/20 text-amber-600 dark:text-amber-300'
                          : 'text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 hover:text-stone-950 dark:hover:text-white'
                      }`}
                    >
                      <span>{l === 'en' ? 'English' : l === 'ur' ? 'اردو (Urdu)' : 'العربية (Arabic)'}</span>
                      {language === l && <span className="text-amber-500 dark:text-amber-400 font-bold">✓</span>}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>

          <button
            onClick={toggleTheme}
            className="p-2.5 rounded-xl bg-stone-100 dark:bg-stone-900 border border-stone-200 dark:border-stone-800 text-stone-700 dark:text-stone-300 hover:text-amber-600 dark:hover:text-amber-400 transition-all cursor-pointer shadow-xs"
            title={isDark ? 'Light Mode' : 'Dark Mode'}
          >
            {isDark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-stone-600" />}
          </button>

          {/* Current User Profile & Switch / Logout Button */}
          {currentUser && (
            <div className="flex items-center gap-2 ps-2 border-s border-stone-200 dark:border-stone-800">
              <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-2xl bg-stone-100 dark:bg-stone-900 border border-stone-200 dark:border-stone-800 shadow-inner">
                <img
                  src={currentUser.avatarUrl || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150'}
                  alt={currentUser.name}
                  className="h-8 w-8 rounded-xl object-cover border border-amber-500/50 shrink-0"
                />
                <div className="text-left hidden 2xl:block leading-tight">
                  <div className="text-xs font-black text-stone-900 dark:text-white truncate max-w-[120px]">
                    {currentUser.name}
                  </div>
                  <div className="flex items-center gap-1 mt-0.5">
                    <span className={`text-[9px] font-mono font-black uppercase px-1.5 py-0.2 rounded border ${
                      currentUser.role === 'admin' ? 'bg-amber-500/20 text-amber-600 dark:text-amber-300 border-amber-500/40' :
                      currentUser.role === 'captain' ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 border-emerald-500/40' :
                      currentUser.role === 'waiter' ? 'bg-blue-500/20 text-blue-600 dark:text-blue-300 border-blue-500/40' :
                      currentUser.role === 'chef' ? 'bg-rose-500/20 text-rose-600 dark:text-rose-300 border-rose-500/40' :
                      currentUser.role === 'rider' ? 'bg-purple-500/20 text-purple-600 dark:text-purple-300 border-purple-500/40' :
                      currentUser.role === 'cashier' ? 'bg-cyan-500/20 text-cyan-600 dark:text-cyan-300 border-cyan-500/40' :
                      'bg-stone-200 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-300 dark:border-stone-700'
                    }`}>
                      {currentUser.role}
                    </span>
                    <span className="text-[10px] text-stone-500 dark:text-stone-400 font-mono">
                      {currentUser.employeeId}
                    </span>
                  </div>
                </div>
              </div>

              <button
                onClick={onLogout}
                className="px-3 py-2 rounded-xl bg-stone-100 dark:bg-stone-900 hover:bg-rose-500/20 border border-stone-200 dark:border-stone-800 hover:border-rose-500/40 text-stone-700 dark:text-stone-300 hover:text-rose-500 text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 shrink-0 shadow-xs"
                title={isEn ? "Switch / Logout Staff" : "لاگ آؤٹ یا اسٹاف تبدیل کریں"}
              >
                <LogOut className="h-4 w-4 text-rose-500" />
                <span className="hidden sm:inline">{t('Switch', 'اسٹاف بدلیں')}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
