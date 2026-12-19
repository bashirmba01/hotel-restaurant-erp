import React, { useState, useEffect } from 'react';
import { ThemeProvider } from './context/ThemeContext';
import { LanguageProvider } from './context/LanguageContext';
import { Navbar } from './components/layout/Navbar';
import { DashboardView } from './components/dashboard/DashboardView';
import { MenuPosView } from './components/restaurant/MenuPosView';
import { FloorTableView } from './components/restaurant/FloorTableView';
import { KitchenKdsView } from './components/kitchen/KitchenKdsView';
import { StaffManagementView } from './components/staff/StaffManagementView';
import { HotelRoomsView } from './components/hotel/HotelRoomsView';
import { WaiterMobileView } from './components/waiter/WaiterMobileView';
import { RiderPortalView } from './components/rider/RiderPortalView';
import { ExpenseManagementView } from './components/expenses/ExpenseManagementView';
import { RestaurantSettingsView } from './components/settings/RestaurantSettingsView';
import { RawMaterialInventoryView } from './components/inventory/RawMaterialInventoryView';
import { BanquetBookingView } from './components/banquet/BanquetBookingView';
import { KhataLedgerView } from './components/khata/KhataLedgerView';
import { HotelAIAssistantWidget } from './components/ai/HotelAIAssistantWidget';
import { RestaurantLoginView } from './components/auth/RestaurantLoginView';
import { SaasSubscriptionLockScreen } from './components/auth/SaasSubscriptionLockScreen';
import { QrGuestMenuView } from './components/restaurant/QrGuestMenuView';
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
  | 'hotel' 
  | 'waiter' 
  | 'rider' 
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
  if (!role || role === 'admin' || role === 'manager') return true;
  if (role === 'captain' || role === 'waiter') {
    return tab === 'waiter' || tab === 'pos' || tab === 'tables' || tab === 'hotel';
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
    window.addEventListener('restaurant_user_changed', handleUserChanged);
    window.addEventListener('restaurant_db_ready', refreshCounts);
    window.addEventListener('restaurant_data_updated', refreshCounts);
    return () => {
      window.removeEventListener('restaurant_user_changed', handleUserChanged);
      window.removeEventListener('restaurant_db_ready', refreshCounts);
      window.removeEventListener('restaurant_data_updated', refreshCounts);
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
    if (target === 'khata' && (subTab === 'receivables' || subTab === 'payables' || subTab === 'riders')) {
      setKhataSubTab(subTab);
    }
    if (tab !== 'pos') setSelectedTableId(undefined);
  };

  const tables = dataService.getTables();
  const rooms = dataService.getHotelRooms();

  const occupiedTableCount = tables.filter(t => t.status === 'occupied').length;
  const occupiedRoomCount = rooms.filter(r => r.status === 'occupied').length;

  const handleSelectTableForOrder = (tableId: string) => {
    setSelectedTableId(tableId);
    setActiveTab('pos');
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
      <QrGuestMenuView
        tableNumber={qrTableParam}
        onExitQrMode={() => {
          const url = new URL(window.location.href);
          url.searchParams.delete('qr_table');
          window.history.replaceState({}, '', url.toString());
          setQrTableParam(null);
        }}
      />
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
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-stone-950 text-stone-900 dark:text-stone-100 flex flex-col font-['Outfit',sans-serif] transition-colors">
      {/* Top Navbar */}
      <Navbar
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

      {/* Main Viewport - Large Full Desktop ERP (overflow-x-clip keeps sticky cart drawer working) */}
      <main className="flex-1 w-full max-w-[1920px] 2xl:max-w-none mx-auto px-3 sm:px-6 2xl:px-10 py-3 sm:py-5 pb-24 overflow-x-clip">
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
        
        {activeTab === 'hotel' && isTabAllowedForRole('hotel', currentUser.role) && (
          <HotelRoomsView />
        )}

        {activeTab === 'waiter' && isTabAllowedForRole('waiter', currentUser.role) && (
          <WaiterMobileView />
        )}

        {activeTab === 'rider' && isTabAllowedForRole('rider', currentUser.role) && (
          <RiderPortalView currentUser={currentUser} />
        )}

        {activeTab === 'settings' && isTabAllowedForRole('settings', currentUser.role) && (
          <RestaurantSettingsView onUpdateSettings={() => setSettingsVersion(v => v + 1)} />
        )}
      </main>

      {/* Global Hotel & Restaurant AI Copilot Widget */}
      <HotelAIAssistantWidget onNavigateTab={handleTabChange} />

      {/* Footer - Full Width Desktop */}
      <footer className="no-print py-3 border-t border-stone-900 text-center text-xs text-stone-600 flex flex-col sm:flex-row items-center justify-between px-4 sm:px-6 2xl:px-10 w-full max-w-[1920px] 2xl:max-w-none mx-auto">
        <div className="flex items-center gap-2">
          <span>{dataService.getSettings().businessName || 'Hospitality ERP Suite'} • All Systems Operational</span>
          <span className="text-stone-700">•</span>
          <span className="text-amber-500/80 font-bold capitalize">
            {currentUser.name} ({currentUser.role})
          </span>
        </div>
        <span className="mt-1 sm:mt-0">Restaurant &amp; Hotel Management System</span>
      </footer>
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
