import React, { useState, useEffect, useMemo, Suspense, lazy } from 'react';

/** Round 15 (D6): a crashing view must show a retry card, never a blank page. */
class ViewErrorBoundary extends React.Component<{ children: React.ReactNode; resetKey: string }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidUpdate(prev: { resetKey: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.failed) this.setState({ failed: false });
  }
  render() {
    if (this.state.failed) {
      return (
        <div className="p-6 rounded-3xl border border-rose-500/40 bg-rose-500/10 text-center space-y-3" role="alert">
          <p className="font-black text-rose-300">Is screen me masla aa gaya — data mehfooz hai.</p>
          <p className="text-xs text-stone-400">Dobara try karein; masla barqarar rahe to doosri tab khol kar wapas aayein.</p>
          <button type="button" onClick={() => this.setState({ failed: false })} className="px-5 py-2.5 rounded-xl bg-rose-600 text-white font-bold cursor-pointer">Dobara Try Karo</button>
        </div>
      );
    }
    return this.props.children;
  }
}
import { ThemeProvider } from './context/ThemeContext';
import { LanguageProvider } from './context/LanguageContext';
import { Sidebar } from './components/layout/Sidebar';
import { GlobalSearch } from './components/layout/GlobalSearch';
import { RestaurantLoginView } from './components/auth/RestaurantLoginView';
import { SaasSubscriptionLockScreen } from './components/auth/SaasSubscriptionLockScreen';

// Code-split heavy views so the counter terminal loads fast on low-end PCs.
const DashboardView = lazy(() => import('./components/dashboard/DashboardView').then(m => ({ default: m.DashboardView })));
const MenuPosView = lazy(() => import('./components/restaurant/MenuPosView').then(m => ({ default: m.MenuPosView })));
const FloorTableView = lazy(() => import('./components/restaurant/FloorTableView').then(m => ({ default: m.FloorTableView })));
const KitchenKdsView = lazy(() => import('./components/kitchen/KitchenKdsView').then(m => ({ default: m.KitchenKdsView })));
const StaffManagementView = lazy(() => import('./components/staff/StaffManagementView').then(m => ({ default: m.StaffManagementView })));
const HotelRoomsView = lazy(() => import('./components/hotel/HotelRoomsView').then(m => ({ default: m.HotelRoomsView })));
const WaiterMobileView = lazy(() => import('./components/waiter/WaiterMobileView').then(m => ({ default: m.WaiterMobileView })));
const RiderPortalView = lazy(() => import('./components/rider/RiderPortalView').then(m => ({ default: m.RiderPortalView })));
const ExpenseManagementView = lazy(() => import('./components/expenses/ExpenseManagementView').then(m => ({ default: m.ExpenseManagementView })));
const ReportsView = lazy(() => import('./components/reports/ReportsView').then(m => ({ default: m.ReportsView })));
const RestaurantSettingsView = lazy(() => import('./components/settings/RestaurantSettingsView').then(m => ({ default: m.RestaurantSettingsView })));
const RawMaterialInventoryView = lazy(() => import('./components/inventory/RawMaterialInventoryView').then(m => ({ default: m.RawMaterialInventoryView })));
const BanquetBookingView = lazy(() => import('./components/banquet/BanquetBookingView').then(m => ({ default: m.BanquetBookingView })));
const KhataLedgerView = lazy(() => import('./components/khata/KhataLedgerView').then(m => ({ default: m.KhataLedgerView })));
const HotelAIAssistantWidget = lazy(() => import('./components/ai/HotelAIAssistantWidget').then(m => ({ default: m.HotelAIAssistantWidget })));
const QrGuestMenuView = lazy(() => import('./components/restaurant/QrGuestMenuView').then(m => ({ default: m.QrGuestMenuView })));
const AdvancedOpsView = lazy(() => import('./components/advanced/AdvancedOpsView').then(m => ({ default: m.AdvancedOpsView })));

const ViewLoading: React.FC = () => (
  <div className="space-y-4 py-2" role="status" aria-label="Loading" aria-busy="true">
    <div className="flex items-center gap-3">
      <div className="skeleton h-10 w-10 rounded-2xl shrink-0" />
      <div className="space-y-2 min-w-0">
        <div className="skeleton h-5 w-40 sm:w-56 max-w-full rounded-xl" />
        <div className="skeleton h-3.5 w-28 max-w-full rounded-lg" />
      </div>
    </div>
    <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
      {[0, 1, 2, 3].map(i => <div key={i} className="skeleton h-28 rounded-3xl" />)}
    </div>
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
      <div className="skeleton h-64 rounded-3xl" />
      <div className="skeleton h-64 rounded-3xl" />
    </div>
    <span className="sr-only">Loading screen…</span>
  </div>
);

/** Idle-prefetch the hot counter routes so the first POS/KDS/Tables tap
 *  after login never waits on a chunk download. */
const prefetchHotRoutes = () => {
  void import('./components/restaurant/MenuPosView');
  void import('./components/kitchen/KitchenKdsView');
  void import('./components/restaurant/FloorTableView');
};
import { isRestaurantCloudSaasMode, restaurantSaasService } from './services/saasSubscriptionService';
import { dataService } from './services/dataService';
import { Employee } from './types';

export type ActiveTab = 
  | 'dashboard' 
  | 'pos' 
  | 'kitchen' 
  | 'tables' 
  | 'inventory' 
  | 'banquet' 
  | 'khata'
  | 'staff' 
  | 'expenses' 
  | 'reports'
  | 'hotel' 
  | 'waiter' 
  | 'rider' 
  | 'advanced'
  | 'settings';

const getInitialTabForRole = (role?: string): ActiveTab => {
  switch (role) {
    case 'chef':
      return 'kitchen';
    case 'rider':
      return 'rider';
    case 'waiter':
    case 'captain':
      return 'waiter';
    case 'cashier':
      return 'pos';
    case 'admin':
    case 'manager':
    default:
      return 'dashboard';
  }
};

const isTabAllowedForRole = (tab: ActiveTab, role?: string): boolean => {
  // Default-deny: a missing/unknown role gets NO tabs, never full access.
  if (!role) return false;
  // restaurant_only mode hides the hotel module everywhere (sidebar, search, AI).
  if (tab === 'hotel') {
    try { if (dataService.getSettings().activeMode === 'restaurant_only') return false; } catch {}
  }
  if (role === 'admin' || role === 'manager') return true;
  if (role === 'captain' || role === 'waiter') {
    // Hotel folios hold guest personal data — not waiter scope.
    return tab === 'waiter' || tab === 'pos' || tab === 'tables';
  }
  if (role === 'chef') {
    return tab === 'kitchen';
  }
  if (role === 'rider') {
    return tab === 'rider';
  }
  if (role === 'cashier') {
    return tab === 'pos' || tab === 'tables';
  }
  return false;
};

const AppContent: React.FC = () => {
  const [qrTableParam, setQrTableParam] = useState<string | null>(() => {
    try {
      if (typeof window === 'undefined') return null;
      return new URLSearchParams(window.location.search).get('qr_table');
    } catch {
      return null;
    }
  });
  const [currentUser, setCurrentUser] = useState<Employee | null>(() => dataService.getCurrentUser());
  const [activeTab, setActiveTab] = useState<ActiveTab>(() => getInitialTabForRole(currentUser?.role));
  const [selectedTableId, setSelectedTableId] = useState<string | undefined>(undefined);
  const [khataSubTab, setKhataSubTab] = useState<'receivables' | 'payables' | 'riders'>('receivables');
  const [settingsVersion, setSettingsVersion] = useState(0);
  const [cloudOk, setCloudOk] = useState<boolean>(() => dataService.getCloudStatus().connected);
  const [saasLocked, setSaasLocked] = useState<boolean>(() => restaurantSaasService.isPortalLocked());
  const [saasCache, setSaasCache] = useState(() => restaurantSaasService.getSaasCache());

  useEffect(() => {
    if (!isRestaurantCloudSaasMode()) return;
    const refreshSaas = () => {
      setSaasCache(restaurantSaasService.getSaasCache());
      setSaasLocked(restaurantSaasService.isPortalLocked());
    };
    void restaurantSaasService.syncSaasDomainStatus().then(refreshSaas);
    window.addEventListener('restaurant_subscription_changed', refreshSaas);
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void restaurantSaasService.syncSaasDomainStatus().then(refreshSaas);
        void dataService.initCloudSync();
      }
    }, 300000);
    return () => {
      window.removeEventListener('restaurant_subscription_changed', refreshSaas);
      window.clearInterval(timer);
    };
  }, []);

  // Sync user & data badges on global auth / DB / order changes
  useEffect(() => {
    const handleUserChanged = (e: any) => {
      const user = e.detail !== undefined ? e.detail : dataService.getCurrentUser();
      setCurrentUser(user);
      if (user) {
        setActiveTab(getInitialTabForRole(user.role));
      }
    };
    const refreshCounts = () => setSettingsVersion(v => v + 1);
    // Round 15 (D6): session restore — the first getCurrentUser() can run
    // before IndexedDB hydration; re-check once the DB is ready so a
    // reload keeps the user signed in.
    const restoreSession = () => {
      refreshCounts();
      setCurrentUser(prev => prev ?? dataService.getCurrentUser());
    };
    const handleCloud = (e: any) => setCloudOk(e.detail?.connected ?? dataService.getCloudStatus().connected);
    window.addEventListener('restaurant_user_changed', handleUserChanged);
    window.addEventListener('restaurant_db_ready', restoreSession);
    window.addEventListener('restaurant_data_updated', refreshCounts);
    window.addEventListener('restaurant_cloud_synced', handleCloud);
    // Test-A defect: hydration can finish and fire db_ready BEFORE this
    // effect registers its listener (measured: db_ready 161ms after
    // DOMContentLoaded, ahead of first-paint effects), so the restore
    // re-check never ran and every hard reload landed on the login
    // screen despite a valid stored session. Re-check immediately on
    // mount, then poll briefly until restored — getCurrentUser() is
    // side-effect-safe pre-hydration (it keeps the session blob until
    // the cache is ready), so polling can only restore, never nuke.
    restoreSession();
    let restoreTries = 0;
    const restoreTimer = window.setInterval(() => {
      restoreTries += 1;
      const restored = dataService.getCurrentUser();
      if (restored) {
        setCurrentUser(prev => prev ?? restored);
        window.clearInterval(restoreTimer);
      } else if (restoreTries >= 25) {
        window.clearInterval(restoreTimer);
      }
    }, 400);
    return () => {
      window.clearInterval(restoreTimer);
      window.removeEventListener('restaurant_user_changed', handleUserChanged);
      window.removeEventListener('restaurant_db_ready', restoreSession);
      window.removeEventListener('restaurant_data_updated', refreshCounts);
      window.removeEventListener('restaurant_cloud_synced', handleCloud);
    };
  }, []);

  const handleLogout = () => {
    dataService.setCurrentUser(null);
    setCurrentUser(null);
  };

  const handleTabChange = (tab: string, subTab?: string) => {
    const target = tab as ActiveTab;
    if (currentUser && !isTabAllowedForRole(target, currentUser.role)) {
      return;
    }
    setActiveTab(target);
    // Mobile: a new view must open at the top. Without this the browser
    // keeps the previous view's scroll offset, so POS/Tables open
    // mid-page and content appears to jump in late.
    window.scrollTo(0, 0);
    if (target === 'khata' && (subTab === 'receivables' || subTab === 'payables' || subTab === 'riders')) {
      setKhataSubTab(subTab);
    }
    if (tab !== 'pos') setSelectedTableId(undefined);
  };

  // Header counts recompute only when data actually changed
  // (settingsVersion bumps on restaurant_data_updated), not on every
  // unrelated re-render of the shell.
  const { tables, rooms, occupiedTableCount, occupiedRoomCount } = useMemo(() => {
    const tables = dataService.getTables();
    const rooms = dataService.getHotelRooms();
    // Round-11 unified busy-table count — same definition as DashboardView's
    // tableCounts: busy = active unsettled order (not cancelled, not
    // counter-review, no settledAt, payment pending) OR status occupied/billed.
    // Reserved is not busy. This feeds the sidebar badge + topbar chip so all
    // three surfaces (badge, KPI, donut) always agree.
    const activeOrderTableIds = new Set<string>();
    const activeOrderIds = new Set<string>();
    dataService.getOrders().forEach(o => {
      const unsettled = !o.settledAt && o.paymentStatus === 'pending';
      if (o.status !== 'cancelled' && o.status !== 'counter_review' && unsettled) {
        if (o.tableId) activeOrderTableIds.add(o.tableId);
        activeOrderIds.add(o.id);
      }
    });
    const occupiedTableCount = tables.filter(tb =>
      tb.status === 'occupied' ||
      tb.status === 'billed' ||
      activeOrderTableIds.has(tb.id) ||
      (!!tb.currentOrderId && activeOrderIds.has(tb.currentOrderId))
    ).length;
    const occupiedRoomCount = rooms.filter(r => r.status === 'occupied').length;
    return { tables, rooms, occupiedTableCount, occupiedRoomCount };
  }, [settingsVersion]);

  // Warm the POS/KDS/Tables chunks during idle time after login.
  useEffect(() => {
    if (!currentUser) return;
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void) => number }).requestIdleCallback;
    if (ric) {
      const id = ric(prefetchHotRoutes);
      return () => (window as unknown as { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback?.(id);
    }
    const t = window.setTimeout(prefetchHotRoutes, 1200);
    return () => window.clearTimeout(t);
  }, [currentUser]);

  const handleSelectTableForOrder = (tableId: string) => {
    setSelectedTableId(tableId);
    setActiveTab('pos');
    window.scrollTo(0, 0);
  };

  if (saasLocked) {
    return (
      <SaasSubscriptionLockScreen
        cache={saasCache}
        onUnlocked={() => {
          setSaasCache(restaurantSaasService.getSaasCache());
          setSaasLocked(restaurantSaasService.isPortalLocked());
        }}
      />
    );
  }

  // Public Guest Table QR Self-Ordering Mode (e.g., ?qr_table=T-2)
  if (qrTableParam) {
    return (
      <Suspense fallback={<ViewLoading />}>
        <QrGuestMenuView
          tableNumber={qrTableParam}
          onExitQrMode={() => {
            const url = new URL(window.location.href);
            url.searchParams.delete('qr_table');
            window.history.replaceState({}, '', url.toString());
            setQrTableParam(null);
          }}
        />
      </Suspense>
    );
  }

  // If no user is logged in, show the comprehensive Login Screen
  if (!currentUser) {
    return (
      <RestaurantLoginView
        onLoginSuccess={(user) => {
          dataService.setCurrentUser(user);
          setCurrentUser(user);
          setActiveTab(getInitialTabForRole(user.role));
          // Owner cloud login just stored a tenant token — sync now instead
          // of waiting for the 5-minute interval.
          void dataService.initCloudSync();
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-stone-950 text-stone-900 dark:text-stone-100 flex flex-col lg:flex-row font-['Outfit',sans-serif] transition-colors">
      {/* Glass sidebar shell (mobile: top bar + bottom nav inside Sidebar) */}
      <Sidebar
        activeTab={activeTab}
        onTabChange={handleTabChange}
        occupiedTableCount={occupiedTableCount}
        totalTableCount={tables.length}
        occupiedRoomCount={occupiedRoomCount}
        totalRoomCount={rooms.length}
        settingsVersion={settingsVersion}
        currentUser={currentUser}
        onLogout={handleLogout}
      />

      <div className="flex-1 min-w-0 flex flex-col">
      {/* Topbar: global search (Ctrl+K) */}
      <div className="no-print sticky top-0 z-40 px-2 sm:px-6 2xl:px-10 pt-2 sm:pt-3 pb-2 bg-stone-100/95 dark:bg-stone-950/95 backdrop-blur-md">
        <div className="glass-topbar rounded-3xl px-2 sm:px-3 py-2 flex items-center gap-2 sm:gap-3 min-w-0">
          <GlobalSearch
            canOpen={(tab) => isTabAllowedForRole(tab as ActiveTab, currentUser.role)}
            onNavigateTab={handleTabChange}
            onSelectTableForOrder={handleSelectTableForOrder}
            refreshKey={settingsVersion}
          />
          <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs font-bold text-emerald-700 dark:text-emerald-300 whitespace-nowrap">
            {occupiedTableCount}/{tables.length} {occupiedTableCount === 1 ? 'Table' : 'Tables'}
          </span>
        </div>
      </div>
      {/* Main Viewport - Large Full Desktop ERP (overflow-x-clip keeps sticky cart drawer working) */}
      <main className="flex-1 w-full max-w-[1920px] 2xl:max-w-none mx-auto px-3 sm:px-6 2xl:px-10 py-3 sm:py-5 pb-40 lg:pb-28 overflow-x-clip">
      <div key={activeTab} className="page-enter">
      <ViewErrorBoundary resetKey={activeTab}>
      <Suspense fallback={<ViewLoading />}>
        {activeTab === 'dashboard' && isTabAllowedForRole('dashboard', currentUser.role) && (
          <DashboardView onNavigateTab={handleTabChange} />
        )}

        {activeTab === 'pos' && isTabAllowedForRole('pos', currentUser.role) && (
          <MenuPosView
            selectedTableId={selectedTableId}
            onOrderCompleted={() => setSelectedTableId(undefined)}
          />
        )}

        {activeTab === 'kitchen' && isTabAllowedForRole('kitchen', currentUser.role) && (
          <KitchenKdsView />
        )}

        {activeTab === 'tables' && isTabAllowedForRole('tables', currentUser.role) && (
          <FloorTableView onSelectTableForOrder={handleSelectTableForOrder} />
        )}

        {activeTab === 'inventory' && isTabAllowedForRole('inventory', currentUser.role) && (
          <RawMaterialInventoryView />
        )}
        
        {activeTab === 'banquet' && isTabAllowedForRole('banquet', currentUser.role) && (
          <BanquetBookingView />
        )}

        {activeTab === 'khata' && isTabAllowedForRole('khata', currentUser.role) && (
          <KhataLedgerView initialSubTab={khataSubTab} />
        )}

        {activeTab === 'staff' && isTabAllowedForRole('staff', currentUser.role) && (
          <StaffManagementView />
        )}
        
        {activeTab === 'expenses' && isTabAllowedForRole('expenses', currentUser.role) && (
          <ExpenseManagementView />
        )}

        {activeTab === 'reports' && isTabAllowedForRole('reports', currentUser.role) && (
          <ReportsView />
        )}
        
        {activeTab === 'hotel' && isTabAllowedForRole('hotel', currentUser.role) && (
          <HotelRoomsView />
        )}

        {activeTab === 'waiter' && isTabAllowedForRole('waiter', currentUser.role) && (
          <WaiterMobileView />
        )}

        {activeTab === 'rider' && isTabAllowedForRole('rider', currentUser.role) && (
          <RiderPortalView currentUser={currentUser} />
        )}

        {activeTab === 'advanced' && isTabAllowedForRole('advanced', currentUser.role) && (
          <AdvancedOpsView onSeatTable={handleSelectTableForOrder} />
        )}

        {activeTab === 'settings' && isTabAllowedForRole('settings', currentUser.role) && (
          <RestaurantSettingsView onUpdateSettings={() => setSettingsVersion(v => v + 1)} />
        )}
      </Suspense>
      </ViewErrorBoundary>
      </div>
      </main>

      {/* Global Hotel & Restaurant AI Copilot Widget */}
      <Suspense fallback={null}>
        <HotelAIAssistantWidget onNavigateTab={handleTabChange} userRole={currentUser?.role} />
      </Suspense>

      {/* Footer - Full Width Desktop */}
      <footer className="no-print py-3 border-t border-stone-900 text-center text-xs text-stone-600 flex flex-col sm:flex-row items-center justify-between gap-1 px-4 sm:px-6 2xl:px-10 w-full max-w-[1920px] 2xl:max-w-none mx-auto pb-20 lg:pb-3">
        <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 min-w-0">
          <span className="break-words">{dataService.getSettings().businessName || 'Hospitality ERP Suite'} • {cloudOk ? 'Cloud Connected' : 'Cloud Offline — data is device par mehfooz hai'}</span>
          <span className={`h-2 w-2 rounded-full shrink-0 ${cloudOk ? 'bg-emerald-500' : 'bg-rose-500'}`} aria-hidden="true" />
          <span className="text-stone-700 hidden sm:inline">•</span>
          <span className="text-amber-700 dark:text-amber-400 font-bold capitalize break-words">
            {currentUser.name} ({currentUser.role})
          </span>
        </div>
        <span className="mt-1 sm:mt-0">Restaurant &amp; Hotel Management System</span>
      </footer>
      </div>
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <ThemeProvider>
      <LanguageProvider>
        <AppContent />
      </LanguageProvider>
    </ThemeProvider>
  );
};

export default App;
