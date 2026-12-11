import { 
  MenuItem, 
  FloorArea, 
  RestaurantTable, 
  RestaurantOrder, 
  KotTicket, 
  HotelRoom, 
  HotelGuest, 
  RoomFolioItem, 
  HotelRestaurantSettings,
  TableStatus,
  Employee,
  OrderStatus,
  MenuCategory,
  ExpenseItem,
  RawMaterial,
  RecipeBOMItem,
  BanquetBooking,
  KitchenStation,
  CustomerRecord,
  HeldBill,
  VoidAuditRecord,
  CartItem,
  KhataTransaction,
  BatchCookingLog,
} from '../types';
import { 
  INITIAL_MENU_ITEMS, 
  INITIAL_FLOORS, 
  INITIAL_TABLES, 
  INITIAL_HOTEL_ROOMS, 
  INITIAL_GUESTS, 
  INITIAL_ROOM_FOLIOS, 
  INITIAL_SETTINGS,
  INITIAL_EMPLOYEES,
  INITIAL_CATEGORIES,
  INITIAL_EXPENSES,
  INITIAL_RAW_MATERIALS,
  INITIAL_BANQUET_BOOKINGS,
} from './mockData';
import { idb } from './indexedDbService';
import { getRestaurantTenantDomain } from './saasSubscriptionService';

const getTenantStoragePrefix = () => {
  try {
    const slug = getRestaurantTenantDomain().toLowerCase().replace(/[^a-z0-9]/g, '_');
    return `df_erp_${slug}_`;
  } catch {
    return 'df_erp_';
  }
};
const isPrimaryDemoTenant = () => {
  const dom = getRestaurantTenantDomain();
  return dom === 'restaurant.mbasofthub.com' || dom === 'localhost' || dom === '127.0.0.1';
};

// All data table keys stored in IndexedDB & synced to Cloud PostgreSQL per domain tenant
const IDB_KEYS = new Set([
  'menu_items', 'floors', 'tables', 'orders', 'kots', 'kot_tickets',
  'hotel_rooms', 'hotel_guests', 'room_folios', 'employees',
  'categories', 'expenses', 'raw_materials', 'banquet_bookings',
  'customers', 'held_orders', 'void_audits', 'khata_ledger', 'batch_logs',
  'settings',
]);

const PREFIX = getTenantStoragePrefix();

class HotelRestaurantDataService {
  // In-memory cache — instant synchronous reads for all UI calls
  private dataCache: Map<string, any> = new Map();
  private cacheReady = false;
  private isApplyingCloudPull = false;
  private cloudSyncTimers: Map<string, ReturnType<typeof setTimeout>> = new Map();
  private cloudBaseUrl = 'https://api.mbasofthub.com';
  private isCloudConnected = false;
  private lastCloudSyncTime: string | null = null;

  constructor() {
    this.loadAllFromIDB();
  }

  /** Async startup: load all tables from IDB into memory cache */
  private async loadAllFromIDB(): Promise<void> {
    const primary = isPrimaryDemoTenant();
    const demoShop = typeof window !== 'undefined' ? (sessionStorage.getItem('mba_restaurant_shop') || '').trim() : '';
    const demoPhone = typeof window !== 'undefined' ? (sessionStorage.getItem('mba_restaurant_phone') || '').trim() : '';
    const demoEmail = typeof window !== 'undefined' ? (sessionStorage.getItem('mba_restaurant_email') || '').trim() : '';
    const demoCity = typeof window !== 'undefined' ? (sessionStorage.getItem('mba_restaurant_city') || '').trim() : '';

    const cleanTables = INITIAL_TABLES.map(t => ({
      ...t,
      status: 'vacant' as TableStatus,
      currentOrderId: undefined,
      occupiedSince: undefined,
      waiterId: undefined,
      waiterName: undefined,
      guestCount: undefined,
    }));
    const cleanRooms = INITIAL_HOTEL_ROOMS.map(r => ({
      ...r,
      status: 'available' as HotelRoom['status'],
      currentGuestId: undefined,
    }));
    const trialTitle = demoShop || (primary ? INITIAL_SETTINGS.businessName : getRestaurantTenantDomain().split('.')[0].toUpperCase() + ' Hospitality');
    const cleanSettings: HotelRestaurantSettings = {
      ...INITIAL_SETTINGS,
      businessName: trialTitle,
      businessNameUrdu: demoShop || '',
      phone: demoPhone || (primary ? INITIAL_SETTINGS.phone : ''),
      email: demoEmail || (primary ? INITIAL_SETTINGS.email : ''),
      address: demoCity || (primary ? INITIAL_SETTINGS.address : ''),
      addressUrdu: demoCity || (primary ? INITIAL_SETTINGS.addressUrdu : ''),
      ntnNumber: primary ? INITIAL_SETTINGS.ntnNumber : '',
      receiptCustom: {
        ...INITIAL_SETTINGS.receiptCustom!,
        wifiSsid: primary ? INITIAL_SETTINGS.receiptCustom?.wifiSsid : `${trialTitle.replace(/[^a-zA-Z0-9]/g, '') || 'Guest'}-WiFi`,
        wifiPassword: primary ? INITIAL_SETTINGS.receiptCustom?.wifiPassword : '',
        customHeaderLine2: `WELCOME TO ${trialTitle.toUpperCase()}`,
      },
    };

    const defaults: Record<string, any> = {
      menu_items: INITIAL_MENU_ITEMS,
      floors: INITIAL_FLOORS,
      tables: primary ? INITIAL_TABLES : cleanTables,
      orders: [],
      kots: [],
      kot_tickets: [],
      hotel_rooms: primary ? INITIAL_HOTEL_ROOMS : cleanRooms,
      hotel_guests: primary ? INITIAL_GUESTS : [],
      room_folios: primary ? INITIAL_ROOM_FOLIOS : [],
      employees: INITIAL_EMPLOYEES,
      categories: INITIAL_CATEGORIES,
      expenses: primary ? INITIAL_EXPENSES : [],
      raw_materials: INITIAL_RAW_MATERIALS,
      banquet_bookings: primary ? INITIAL_BANQUET_BOOKINGS : [],
      customers: [],
      held_orders: [],
      void_audits: [],
      khata_ledger: [],
      batch_logs: [],
      settings: primary ? INITIAL_SETTINGS : cleanSettings,
    };

    const promises = Array.from(IDB_KEYS).map(async (key) => {
      try {
        const idbVal = await idb.get<any>(key, undefined);
        if (idbVal !== undefined) {
          this.dataCache.set(key, idbVal);
        } else {
          // Migrate from localStorage one-time
          const lsRaw = localStorage.getItem(`${PREFIX}${key}`);
          if (lsRaw) {
            try {
              const parsed = JSON.parse(lsRaw);
              this.dataCache.set(key, parsed);
              idb.set(key, parsed).catch(() => {});
              localStorage.removeItem(`${PREFIX}${key}`);
            } catch {
              this.dataCache.set(key, defaults[key] ?? []);
            }
          } else {
            this.dataCache.set(key, defaults[key] ?? []);
          }
        }
      } catch {
        this.dataCache.set(key, defaults[key] ?? []);
      }
    });

    await Promise.all(promises);
    this.cacheReady = true;
    // Notify UI that data is ready
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('restaurant_db_ready'));
      this.initCloudSync();
    }
  }

  /** Synchronous read — from in-memory cache (IDB-backed) */
  private getStorage<T>(key: string, defaultValue: T): T {
    if (IDB_KEYS.has(key)) {
      if (this.dataCache.has(key)) {
        return this.dataCache.get(key) as T;
      }
      return defaultValue;
    }
    // Fallback for any non-IDB key
    try {
      const data = localStorage.getItem(`${PREFIX}${key}`);
      return data ? JSON.parse(data) : defaultValue;
    } catch {
      return defaultValue;
    }
  }

  /** Write: update in-memory cache immediately + persist to IDB & Tenant Cloud async */
  private setStorage<T>(key: string, value: T): void {
    try {
      if (IDB_KEYS.has(key)) {
        this.dataCache.set(key, value);
        idb.set(key, value).catch(() => {});
        this.queueCloudPush(key, value);
      } else {
        localStorage.setItem(`${PREFIX}${key}`, JSON.stringify(value));
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('restaurant_data_updated', { detail: { key } }));
      }
    } catch (e) {
      console.error('Storage write failed:', e);
    }
  }

  private queueCloudPush(key: string, data: any): void {
    if (this.isApplyingCloudPull || typeof window === 'undefined') return;
    const h = window.location.hostname;
    if (h === 'localhost' || h === '127.0.0.1' || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
    const prev = this.cloudSyncTimers.get(key);
    if (prev) clearTimeout(prev);
    const timer = setTimeout(() => {
      this.cloudSyncTimers.delete(key);
      const tenant = this.getTenantDomain();
      fetch(`${this.cloudBaseUrl}/api/restaurant/update?tenant=${encodeURIComponent(tenant)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-tenant-domain': tenant },
        body: JSON.stringify({ table: key, data }),
      }).then((r) => {
        if (r.ok) {
          this.isCloudConnected = true;
          this.lastCloudSyncTime = new Date().toLocaleTimeString();
        }
      }).catch(() => {});
    }, 300);
    this.cloudSyncTimers.set(key, timer);
  }

  // Settings
  getSettings(): HotelRestaurantSettings {
    const res = this.getStorage<HotelRestaurantSettings>('settings', INITIAL_SETTINGS);
    try {
      const activeTenant = getRestaurantTenantDomain();
      const demoShop = sessionStorage.getItem('mba_restaurant_shop')?.trim();
      const demoPhone = sessionStorage.getItem('mba_restaurant_phone')?.trim();
      const demoEmail = sessionStorage.getItem('mba_restaurant_email')?.trim();
      const demoCity = sessionStorage.getItem('mba_restaurant_city')?.trim();
      if (!isPrimaryDemoTenant() || demoShop) {
        const nextName = demoShop || ((!res.businessName || /dineflow/i.test(res.businessName)) ? activeTenant.split('.')[0].toUpperCase() + ' Hospitality' : res.businessName);
        const isSampleHdr = !res.receiptCustom?.customHeaderLine2 || /dineflow/i.test(res.receiptCustom.customHeaderLine2);
        const nextHdr = isSampleHdr ? `WELCOME TO ${nextName.toUpperCase()}` : res.receiptCustom?.customHeaderLine2;
        const isSampleAddr = !res.address || /islamabad|f-7\/2|blue area|main road/i.test(res.address);
        const isSampleUrduAddr = !res.addressUrdu || /اسلام آباد|ایف سیون/i.test(res.addressUrdu);
        const isSampleUrduName = !res.businessNameUrdu || /ڈائن فلو|dineflow/i.test(res.businessNameUrdu);
        const isSamplePhone = !res.phone || res.phone === INITIAL_SETTINGS.phone || /051-111/i.test(res.phone);
        const isSampleEmail = !res.email || res.email === INITIAL_SETTINGS.email || /dineflow/i.test(res.email);
        const isSampleWifi = !res.receiptCustom?.wifiSsid || /dineflow/i.test(res.receiptCustom.wifiSsid);
        const isSampleWifiPwd = !res.receiptCustom?.wifiPassword || /dineflow/i.test(res.receiptCustom.wifiPassword);
        return {
          ...res,
          businessName: (!res.businessName || /dineflow/i.test(res.businessName)) ? nextName : res.businessName,
          businessNameUrdu: isSampleUrduName ? nextName : res.businessNameUrdu,
          phone: isSamplePhone ? (demoPhone || '') : res.phone,
          email: isSampleEmail ? (demoEmail || '') : res.email,
          address: isSampleAddr ? (demoCity || '') : res.address,
          addressUrdu: isSampleUrduAddr ? (demoCity || '') : res.addressUrdu,
          ntnNumber: res.ntnNumber === INITIAL_SETTINGS.ntnNumber ? '' : (res.ntnNumber || ''),
          receiptCustom: res.receiptCustom ? {
            ...res.receiptCustom,
            customHeaderLine2: nextHdr,
            wifiSsid: isSampleWifi ? `${nextName.replace(/[^a-zA-Z0-9]/g, '') || 'Guest'}-WiFi` : res.receiptCustom.wifiSsid,
            wifiPassword: isSampleWifiPwd ? '' : res.receiptCustom.wifiPassword,
          } : res.receiptCustom,
        };
      }
    } catch {}
    return res;
  }

  updateSettings(newSettings: Partial<HotelRestaurantSettings>): HotelRestaurantSettings {
    const curr = this.getSettings();
    const updated = { ...curr, ...newSettings };
    this.setStorage('settings', updated);
    return updated;
  }

  // Resolve any human/AI category string to valid MenuCategory ID (auto-creating if truly custom)
  resolveCategoryId(rawCategory?: string, dishHint = ''): string {
    const cats = this.getCategories();
    const raw = (rawCategory || '').trim();
    const low = raw.toLowerCase();
    const hintLow = (dishHint || '').toLowerCase();

    const exact = cats.find(
      (c) => c.id.toLowerCase() === low || c.name.toLowerCase() === low || (c.nameUrdu && c.nameUrdu === raw)
    );
    if (exact) return exact.id;

    const aliasChecks: [RegExp, string][] = [
      [/bbq|grill|tikka|kabab|boti|seekh|barbeque|باربی|تکہ|کباب/i, 'bbq'],
      [/karahi|handi|desi|main course|curry|nihari|paya|haleem|korma|mutton|chicken curry|کڑاہی|ہانڈی/i, 'karahi'],
      [/fast\s*food|burger|pizza|fries|sandwich|wrap|broast|zinger|shawarma|roll|برگر|پیزا/i, 'fastfood'],
      [/drink|beverage|shake|tea|chai|coffee|juice|lassi|soda|bar|cola|mojito|مشروبات|شیک/i, 'beverages'],
      [/chinese|rice|biryani|pulao|noodle|chowmein|manchurian|fried rice|چائنیز|رائس|بریانی/i, 'chinese'],
      [/dessert|sweet|ice\s*cream|kheer|halwa|gulab|cake|pastry|bakery|میٹھے/i, 'desserts'],
      [/deal|platter|combo|thali|buffet|package|ڈیل/i, 'deals'],
    ];

    for (const [rx, targetId] of aliasChecks) {
      if ((raw && rx.test(low)) || (hintLow && rx.test(hintLow))) {
        if (cats.some((c) => c.id === targetId)) return targetId;
      }
    }

    if (raw && !['special', 'general', 'main course', 'other', 'misc'].includes(low)) {
      const slug = low.replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || `cat_${Date.now()}`;
      const existingBySlug = cats.find((c) => c.id === slug);
      if (existingBySlug) return existingBySlug.id;
      this.saveCategory({ id: slug, name: raw, nameUrdu: raw, icon: '🍽️' });
      return slug;
    }

    return cats[0]?.id || 'karahi';
  }

  // Classify Kitchen Display Station automatically from station field or category/name
  getDishStation(item: Pick<MenuItem, 'station' | 'category' | 'name'>): KitchenStation {
    if (!item) return 'kitchen';
    const rawStation = String(item.station || '').trim().toLowerCase();
    if (rawStation) {
      if (rawStation === 'bbq' || /bbq|grill|tandoor|seekh|tikka|kabab|chargha/i.test(rawStation)) return 'bbq';
      if (rawStation === 'fastfood' || /fast\s*food|burger|fryer|pizza/i.test(rawStation)) return 'fastfood';
      if (rawStation === 'bar' || /drink|beverage|cold\s*bar|shake|juice/i.test(rawStation)) return 'bar';
      if (rawStation === 'bakery' || /dessert|sweet|bakery|cake/i.test(rawStation)) return 'bakery';
      if (rawStation === 'kitchen' || /hot\s*kitchen|karahi|main/i.test(rawStation)) return 'kitchen';
    }
    const catLow = String(item.category || '').toLowerCase();
    const nameLow = String(item.name || '').toLowerCase();
    if (catLow === 'bbq' || /bbq|grill|tandoor|tikka|kabab/i.test(catLow) || /tikka|kabab|kebab|grill|boti|malai|chargha|bbq|seekh/i.test(nameLow)) return 'bbq';
    if (catLow === 'fastfood' || /fast/i.test(catLow) || /burger|pizza|fries|zinger|broast|club sandwich|wrap|roll/i.test(nameLow)) return 'fastfood';
    if (catLow === 'beverages' || /drink|bev/i.test(catLow) || /shake|juice|chai|tea|coffee|drink|mojito|soda|lassi/i.test(nameLow)) return 'bar';
    if (catLow === 'desserts' || /dessert|sweet/i.test(catLow) || /ice cream|kheer|cake|halwa|gulab|falooda|brownie/i.test(nameLow)) return 'bakery';
    return 'kitchen';
  }

  // Menu Items
  getMenuItems(): MenuItem[] {
    const stored = this.getStorage<MenuItem[]>('menu_items', INITIAL_MENU_ITEMS);
    const cats = this.getCategories();
    const validCatIds = new Set(cats.map(c => c.id));
    const initialMap = new Map(INITIAL_MENU_ITEMS.map(i => [i.id, i]));
    let updated = false;
    
    const merged = stored.map(item => {
      const init = initialMap.get(item.id);
      let next = item;
      if (item.category && !validCatIds.has(item.category)) {
        const resolvedCat = this.resolveCategoryId(item.category, item.name);
        if (resolvedCat !== item.category) {
          next = { ...next, category: resolvedCat };
          updated = true;
        }
      }
      if (init && init.variants && (!next.variants || next.variants.length < init.variants.length)) {
        updated = true;
        next = { 
          ...next, 
          name: init.name,
          nameUrdu: init.nameUrdu,
          variants: init.variants, 
          modifiers: init.modifiers || next.modifiers,
          portionType: init.portionType || next.portionType 
        };
      }
      return next;
    });

    const deletedIds = new Set(this.getStorage<string[]>('deleted_menu_ids', []));
    const existingIds = new Set(merged.map(i => i.id));
    for (const initItem of INITIAL_MENU_ITEMS) {
      if (!existingIds.has(initItem.id) && !deletedIds.has(initItem.id)) {
        merged.push(initItem);
        updated = true;
      }
    }

    if (updated) {
      this.setStorage('menu_items', merged);
    }
    return merged;
  }

  saveMenuItem(item: MenuItem): void {
    const normalized: MenuItem = {
      ...item,
      category: this.resolveCategoryId(item.category, item.name),
      station: item.station || this.getDishStation(item),
    };
    const list = this.getMenuItems();
    const idx = list.findIndex(m => m.id === normalized.id);
    if (idx >= 0) {
      list[idx] = normalized;
    } else {
      list.unshift(normalized);
    }
    this.setStorage('menu_items', list);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('restaurant_menu_updated'));
    }
  }

  toggleMenuItemAvailability(id: string): MenuItem | null {
    const list = this.getMenuItems();
    const idx = list.findIndex(m => m.id === id);
    if (idx < 0) return null;
    list[idx] = { ...list[idx], isAvailable: !list[idx].isAvailable };
    this.setStorage('menu_items', list);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('restaurant_menu_updated'));
    }
    return list[idx];
  }

  deleteMenuItem(id: string): void {
    const list = this.getMenuItems().filter(m => m.id !== id);
    this.setStorage('menu_items', list);
    if (INITIAL_MENU_ITEMS.some(i => i.id === id)) {
      const deleted = this.getStorage<string[]>('deleted_menu_ids', []);
      if (!deleted.includes(id)) {
        this.setStorage('deleted_menu_ids', [...deleted, id]);
      }
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('restaurant_menu_updated'));
    }
  }

  // Employees & Staff
  getEmployees(): Employee[] {
    const list = this.getStorage<Employee[]>('employees', INITIAL_EMPLOYEES);
    // Ensure default admin exists if list is from older cache
    if (!list.some(e => e.role === 'admin' || e.employeeId === 'EMP-001' || e.email === 'admin@dineflow.com')) {
      const admin = INITIAL_EMPLOYEES.find(e => e.id === 'emp_admin');
      if (admin) list.unshift(admin);
    }
    // Ensure rider exists if list is from older cache
    if (!list.some(e => e.role === 'rider' || e.employeeId === 'EMP-106')) {
      const rider = INITIAL_EMPLOYEES.find(e => e.id === 'emp_rider');
      if (rider) list.push(rider);
    }
    return list;
  }

  getCurrentUser(): Employee | null {
    const raw = typeof window !== 'undefined' ? localStorage.getItem('dineflow_current_user') : null;
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      const fresh = this.getEmployeeById(parsed.id || parsed.employeeId);
      return fresh || parsed;
    } catch {
      return null;
    }
  }

  setCurrentUser(user: Employee | null): void {
    if (typeof window !== 'undefined') {
      if (user) {
        localStorage.setItem('dineflow_current_user', JSON.stringify(user));
        if (user.role === 'waiter' || user.role === 'captain') {
          this.setLoggedWaiter(user.id);
        }
      } else {
        localStorage.removeItem('dineflow_current_user');
        this.setLoggedWaiter(null);
      }
      window.dispatchEvent(new CustomEvent('restaurant_user_changed', { detail: user }));
    }
  }

  authenticate(loginId: string, secret: string): Employee | null {
    const cleanId = (loginId || '').trim().toLowerCase();
    const cleanSecret = (secret || '').trim();
    if (!cleanId) return null;

    const trialCustomUser = typeof window !== 'undefined' ? (sessionStorage.getItem('mba_restaurant_admin_user') || localStorage.getItem(`${PREFIX}admin_custom_user`) || '').trim().toLowerCase() : '';
    const trialCustomPass = typeof window !== 'undefined' ? (sessionStorage.getItem('mba_restaurant_admin_pass') || '').trim() : '';

    const all = this.getEmployees().filter(e => e.isActive);
    const match = all.find(e => {
      const idMatches = 
        e.employeeId.toLowerCase() === cleanId ||
        e.id.toLowerCase() === cleanId ||
        (e.email && e.email.toLowerCase() === cleanId) ||
        e.name.toLowerCase() === cleanId ||
        ((cleanId === 'admin' || (trialCustomUser && cleanId === trialCustomUser)) && (e.role === 'admin' || e.employeeId === 'EMP-001')) ||
        (cleanId === 'tariq' && (e.employeeId === 'EMP-101' || e.name.toLowerCase().includes('tariq'))) ||
        (cleanId === 'kamran' && (e.employeeId === 'EMP-102' || e.name.toLowerCase().includes('kamran'))) ||
        (cleanId === 'asad' && (e.employeeId === 'EMP-103' || e.name.toLowerCase().includes('asad'))) ||
        (cleanId === 'chef' && e.role === 'chef') ||
        (cleanId === 'rider' && e.role === 'rider') ||
        (cleanId === 'cashier' && e.role === 'cashier');

      if (!idMatches) return false;

      const customAdminOverride = e.role === 'admin' ? localStorage.getItem(`${PREFIX}admin_custom_pwd`) : null;
      if (customAdminOverride) {
        return cleanSecret === customAdminOverride || (!!e.loginPin && e.loginPin === cleanSecret);
      }

      if (e.role === 'admin' && trialCustomPass && cleanSecret === trialCustomPass) {
        return true;
      }

      const pinOk = !!e.loginPin && e.loginPin === cleanSecret;
      const passOk = !!e.loginPassword && e.loginPassword === cleanSecret;
      const defaultAdminPass = (e.role === 'admin' || cleanId === 'admin') && cleanSecret === 'admin123';
      const staffDefaultPins: Record<string, string> = {
        'EMP-001': 'admin123',
        'EMP-101': '1001',
        'EMP-102': '1002',
        'EMP-103': '1003',
        'EMP-104': '1004',
        'EMP-105': '1005',
        'EMP-106': '1006'
      };
      const matchesStaffDefault = staffDefaultPins[e.employeeId] === cleanSecret;

      return pinOk || passOk || defaultAdminPass || matchesStaffDefault;
    });

    if (match) {
      this.setCurrentUser(match);
      return match;
    }
    return null;
  }

  resetAdminPassword(newPassword: string): { success: boolean; username: string; message?: string } {
    const cleanPwd = newPassword.trim();
    if (cleanPwd.length < 4) {
      return { success: false, username: 'admin', message: 'Password must be at least 4 characters.' };
    }
    localStorage.setItem(`${PREFIX}admin_custom_pwd`, cleanPwd);
    const list = this.getEmployees();
    const adminEmp = list.find(e => e.role === 'admin' || e.employeeId === 'EMP-001');
    if (adminEmp) {
      this.saveEmployee({ ...adminEmp, loginPassword: cleanPwd });
      return { success: true, username: adminEmp.employeeId || 'admin' };
    }
    return { success: true, username: 'admin' };
  }

  saveEmployee(emp: Employee): void {
    const list = this.getEmployees();
    const idx = list.findIndex(e => e.id === emp.id || e.employeeId === emp.employeeId);
    if (idx >= 0) {
      list[idx] = emp;
    } else {
      list.unshift(emp);
    }
    this.setStorage('employees', list);
  }

  deleteEmployee(id: string): void {
    const list = this.getEmployees().filter(e => e.id !== id && e.employeeId !== id);
    this.setStorage('employees', list);
  }

  getEmployeeById(id: string): Employee | undefined {
    return this.getEmployees().find(e => e.id === id || e.employeeId === id);
  }

  getEmployeeStats(employeeId: string) {
    const emp = this.getEmployeeById(employeeId);
    if (!emp) return null;

    const allOrders = this.getOrders();
    const empOrders = allOrders.filter(o => {
      if (o.status === 'cancelled') return false;
      if (emp.role === 'rider') {
        return o.riderId === emp.id || o.riderId === emp.employeeId || Boolean(o.riderName && o.riderName.includes(emp.name));
      }
      return o.waiterId === emp.id || o.waiterId === emp.employeeId || Boolean(o.waiterName && o.waiterName.includes(emp.name));
    });

    const totalOrders = empOrders.length;
    const totalSales = empOrders.reduce((s, o) => s + (o.totalAmount || 0), 0);
    const totalCommission = emp.role === 'rider'
      ? empOrders.reduce((s, o) => s + (o.deliveryFee || 0), 0)
      : empOrders.reduce((s, o) => s + (o.waiterCommission || Math.round(((o.subtotal || 0) * emp.commissionRate) / 100)), 0);
    const unsettledCod = emp.role === 'rider'
      ? empOrders.filter(o => o.orderType === 'delivery' && !o.riderSettled).reduce((s, o) => s + (o.totalAmount || 0), 0)
      : 0;
    const baseSalary = emp.baseSalary || 0;
    const netPayout = baseSalary + totalCommission;

    return {
      employee: emp,
      totalOrders,
      totalSales,
      totalCommission,
      unsettledCod,
      baseSalary,
      netPayout,
      orders: empOrders
    };
  }

  settleRiderOrder(orderId: string): RestaurantOrder | null {
    const orders = this.getOrders();
    const idx = orders.findIndex(o => o.id === orderId);
    if (idx < 0) return null;
    const updated: RestaurantOrder = {
      ...orders[idx],
      riderSettled: true,
      riderSettledAt: new Date().toISOString(),
      paymentStatus: orders[idx].paymentStatus === 'pending' ? 'paid' : orders[idx].paymentStatus,
    };
    const nextOrders = orders.map((o, i) => (i === idx ? updated : o));
    this.setStorage('orders', nextOrders);
    this.pushOrderToCloud(updated);
    return updated;
  }

  // Categories Management (Add / Edit / Delete)
  getCategories(): MenuCategory[] {
    const cats = this.getStorage<MenuCategory[]>('categories', INITIAL_CATEGORIES);
    if (cats && cats.length > 0) return cats;
    return this.getStorage<MenuCategory[]>('menu_categories', INITIAL_CATEGORIES);
  }

  saveCategory(cat: MenuCategory): void {
    const list = this.getCategories();
    const idx = list.findIndex(c => c.id === cat.id);
    if (idx >= 0) {
      list[idx] = cat;
    } else {
      list.push(cat);
    }
    this.setStorage('categories', list);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('restaurant_menu_updated'));
    }
  }

  deleteCategory(id: string): void {
    const list = this.getCategories().filter(c => c.id !== id);
    this.setStorage('categories', list);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('restaurant_menu_updated'));
    }
  }

  // Floors & Dining Halls (Add / Edit / Delete)
  getFloors(): FloorArea[] {
    return this.getStorage<FloorArea[]>('floors', INITIAL_FLOORS);
  }

  saveFloor(floor: FloorArea): void {
    const list = this.getFloors();
    const idx = list.findIndex(f => f.id === floor.id);
    if (idx >= 0) {
      list[idx] = floor;
    } else {
      list.push(floor);
    }
    this.setStorage('floors', list);
  }

  deleteFloor(id: string): void {
    const list = this.getFloors().filter(f => f.id !== id);
    this.setStorage('floors', list);
    // Delete tables on that floor
    const tables = this.getTables().filter(t => t.floorId !== id);
    this.setStorage('tables', tables);
  }

  // Restaurant Tables (Add / Edit / Delete)
  getTables(): RestaurantTable[] {
    return this.getStorage<RestaurantTable[]>('tables', INITIAL_TABLES);
  }

  saveTable(table: RestaurantTable): void {
    const tables = this.getTables();
    const idx = tables.findIndex(t => t.id === table.id);
    if (idx >= 0) {
      tables[idx] = table;
    } else {
      tables.push(table);
    }
    this.setStorage('tables', tables);
  }

  deleteTable(id: string): void {
    const tables = this.getTables().filter(t => t.id !== id);
    this.setStorage('tables', tables);
  }

  // Logged In Waiter Session
  getLoggedWaiter(): Employee | null {
    const curr = this.getCurrentUser();
    if (curr && (curr.role === 'waiter' || curr.role === 'captain')) {
      return curr;
    }
    const id = this.getStorage<string | null>('logged_waiter_id', null);
    if (!id) {
      return null;
    }
    return this.getEmployeeById(id) || null;
  }

  setLoggedWaiter(waiterId: string | null): void {
    this.setStorage('logged_waiter_id', waiterId);
  }

  updateTableStatus(
    tableId: string,
    status: TableStatus,
    currentOrderId?: string,
    waiterName?: string,
    guestCount?: number,
    waiterId?: string
  ): void {
    const tables = this.getTables();
    const updatedTables = tables.map((table) => {
      if (table.id !== tableId) return table;
      if (status === 'occupied') {
        return {
          ...table,
          status,
          currentOrderId,
          occupiedSince: 'Just now',
          waiterName: waiterName || table.waiterName || 'Staff',
          waiterId: waiterId || table.waiterId,
          guestCount: guestCount || table.guestCount || 2,
        };
      }
      if (status === 'vacant') {
        return {
          ...table,
          status,
          occupiedSince: undefined,
          currentOrderId: undefined,
          guestCount: undefined,
          waiterId: undefined,
        };
      }
      return {
        ...table,
        status,
        currentOrderId: currentOrderId ?? table.currentOrderId,
      };
    });
    this.setStorage('tables', updatedTables);
  }

  shiftTable(fromTableId: string, toTableId: string): boolean {
    const tables = this.getTables();
    const from = tables.find(t => t.id === fromTableId);
    const to = tables.find(t => t.id === toTableId);
    if (!from || !to || to.status !== 'vacant') return false;

    to.status = from.status;
    to.currentOrderId = from.currentOrderId;
    to.occupiedSince = from.occupiedSince;
    to.waiterName = from.waiterName;
    to.waiterId = from.waiterId;
    to.guestCount = from.guestCount;

    from.status = 'vacant';
    from.currentOrderId = undefined;
    from.occupiedSince = undefined;
    from.guestCount = undefined;
    from.waiterId = undefined;

    this.setStorage('tables', tables);
    return true;
  }

  // Orders
  getOrders(): RestaurantOrder[] {
    return this.getStorage<RestaurantOrder[]>('orders', []);
  }

  getNextKotNumber(): number {
    const orders = this.getOrders();
    const kots = this.getKots();
    const maxNum = Math.max(
      100,
      ...kots.map(k => Number(k.kotNumber || 0)),
      ...orders.map(o => Number(o.kotNumber || 0))
    );
    return maxNum + 1;
  }

  createOrder(order: Omit<RestaurantOrder, 'id' | 'kotNumber' | 'timestamp'>): { order: RestaurantOrder; kot: KotTicket } {
    const orders = this.getOrders();
    const nextKotNumber = this.getNextKotNumber();
    const now = new Date().toISOString();
    
    // Look up staff to calculate commission accurately (skip default waiter assignment on delivery orders assigned to a rider)
    let waiterId = order.waiterId;
    let waiterName = order.waiterName;
    let waiterCommission = 0;

    if (waiterId) {
      const emp = this.getEmployeeById(waiterId);
      if (emp) {
        waiterName = `${emp.name} (${emp.employeeId})`;
        waiterCommission = Math.round((order.subtotal * (emp.commissionRate || 0)) / 100);
      }
    } else if (order.orderType !== 'delivery') {
      const defaultEmp = this.getEmployees().find(e => e.role === 'waiter' || e.role === 'captain');
      if (defaultEmp) {
        waiterId = defaultEmp.employeeId;
        waiterName = `${defaultEmp.name} (${defaultEmp.employeeId})`;
        waiterCommission = Math.round((order.subtotal * (defaultEmp.commissionRate || 0)) / 100);
      }
    }

    const newOrder: RestaurantOrder = {
      ...order,
      id: `ord_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      kotNumber: nextKotNumber,
      timestamp: now,
      waiterId,
      waiterName,
      waiterCommission: order.waiterCommission !== undefined ? order.waiterCommission : waiterCommission,
      status: order.status || 'kot_printed',
    };

    this.setStorage('orders', [newOrder, ...orders]);
    this.pushOrderToCloud(newOrder);

    // Auto-deplete raw ingredients from Recipe BOM inventory
    this.deductRecipeInventoryForOrder(newOrder);

    // If dine-in, update table to occupied
    if (newOrder.orderType === 'dine_in' && newOrder.tableId) {
      this.updateTableStatus(newOrder.tableId, 'occupied', newOrder.id, newOrder.waiterName, undefined, newOrder.waiterId);
    }

    // Generate KOT Ticket
    const kotTicket: KotTicket = {
      id: `kot_${Date.now()}`,
      kotNumber: nextKotNumber,
      orderId: newOrder.id,
      orderType: newOrder.orderType,
      tableNumber: newOrder.tableNumber,
      roomNumber: newOrder.roomNumber,
      waiterName: newOrder.waiterName,
      timestamp: now,
      items: newOrder.items.map(item => ({
        name: item.menuItem.name,
        nameUrdu: item.menuItem.nameUrdu,
        qty: item.qty,
        portion: item.portionSelected,
        variant: item.selectedVariant?.name,
        notes: [
          item.portionSelected ? `Portion: ${item.portionSelected.toUpperCase()}` : '',
          ...item.selectedModifiers.map(m => m.name),
          item.specialNotes || ''
        ].filter(Boolean).join(', ')
      }))
    };

    this.setStorage('kots', [kotTicket, ...this.getKots()]);

    // If room service, auto-post to room folio
    if (newOrder.orderType === 'room_service' && newOrder.roomNumber) {
      const activeGuest = this.getGuests().find(g => g.roomNumber === newOrder.roomNumber && g.status === 'checked_in');
      if (activeGuest) {
        this.addFolioItem({
          guestId: activeGuest.id,
          roomNumber: newOrder.roomNumber,
          description: `Room Service (Order #${newOrder.orderNumber})`,
          amount: newOrder.totalAmount,
          date: now.split('T')[0],
          category: 'restaurant',
          referenceId: newOrder.id
        });
      }
    }

    return { order: newOrder, kot: kotTicket };
  }

  updateOrderStatus(orderId: string, status: OrderStatus): RestaurantOrder | null {
    const orders = this.getOrders();
    const order = orders.find(o => o.id === orderId);
    if (!order) return null;

    const prevStatus = order.status;
    const now = new Date().toISOString();
    order.status = status;

    if (status === 'preparing' && !order.prepStartedAt) {
      order.prepStartedAt = now;
    } else if (status === 'ready' && !order.readyAt) {
      order.readyAt = now;
    } else if (status === 'served' && !order.servedAt) {
      order.servedAt = now;
    } else if (status === 'completed') {
      if (order.tableId) {
        this.updateTableStatus(order.tableId, 'vacant');
      }
    } else if (status === 'cancelled' && prevStatus !== 'cancelled') {
      this.restoreRecipeInventoryForOrder(order);
      if (order.tableId) {
        const hasOtherOpenOrder = orders.some(
          o => o.id !== order.id && o.tableId === order.tableId && o.status !== 'completed' && o.status !== 'cancelled'
        );
        if (!hasOtherOpenOrder) {
          this.updateTableStatus(order.tableId, 'vacant');
        }
      }
    }

    this.setStorage('orders', orders);
    return order;
  }

  settleOrder(
    orderId: string,
    paymentMethod: 'cash' | 'card' | 'online' | 'room_folio' | 'split',
    splitPayments?: RestaurantOrder['splitPayments'],
    keepKitchenStatus?: boolean
  ): RestaurantOrder | null {
    const orders = this.getOrders();
    const order = orders.find(o => o.id === orderId);
    if (!order) return null;

    order.paymentStatus = paymentMethod === 'room_folio' ? 'charged_to_room' : 'paid';
    order.paymentMethod = paymentMethod;
    if (splitPayments) {
      order.splitPayments = splitPayments;
    }
    if (!keepKitchenStatus) {
      order.status = 'completed';
    } else if (!order.status || order.status === 'booked' || order.status === 'counter_review') {
      order.status = 'kot_printed';
    }

    // Record Customer CRM & Loyalty Points (1 pt per 100 units)
    if (order.customerPhone || (order.customerName && order.customerName !== 'Walk-in Guest')) {
      const cust = this.recordCustomerVisit({
        name: order.customerName || 'Guest',
        phone: order.customerPhone || '',
        address: order.deliveryAddress,
        spentAmount: order.totalAmount,
      });
      if (cust) {
        order.customerId = cust.id;
        order.loyaltyPointsEarned = Math.max(1, Math.floor(order.totalAmount / 100));
      }
    }

    this.setStorage('orders', orders);
    this.pushOrderToCloud(order);

    // If dine-in, free the table when completing
    if (!keepKitchenStatus && order.tableId) {
      this.updateTableStatus(order.tableId, 'vacant');
    }

    return order;
  }

  verifyManagerPin(pin: string): Employee | null {
    const clean = (pin || '').trim();
    if (!clean) return null;
    const customAdmin = typeof window !== 'undefined' ? localStorage.getItem(`${PREFIX}admin_custom_pwd`) : null;
    const mgrs = this.getEmployees().filter(e => e.isActive && (e.role === 'admin' || e.role === 'manager' || e.role === 'captain'));
    for (const emp of mgrs) {
      if (emp.loginPin === clean || emp.loginPassword === clean) return emp;
      if (emp.role === 'admin' && ((customAdmin && clean === customAdmin) || (!customAdmin && clean === 'admin123'))) {
        return emp;
      }
    }
    return null;
  }

  getVoidAudits(): VoidAuditRecord[] {
    return this.getStorage<VoidAuditRecord[]>('void_audits', []);
  }

  voidOrderWithAudit(orderId: string, managerPin: string, reason: string): { ok: boolean; error?: string; order?: RestaurantOrder } {
    const approver = this.verifyManagerPin(managerPin);
    if (!approver) {
      return { ok: false, error: 'Invalid Manager / Admin PIN' };
    }
    const orders = this.getOrders();
    const order = orders.find(o => o.id === orderId);
    if (!order) return { ok: false, error: 'Order not found' };
    if (order.status === 'cancelled') return { ok: false, error: 'Order already voided/cancelled' };

    order.status = 'cancelled';
    order.paymentStatus = 'pending';
    order.voidReason = reason.trim() || 'Cancelled by Manager';
    order.voidedBy = `${approver.name} (${approver.employeeId})`;
    this.setStorage('orders', orders);
    this.pushOrderToCloud(order);

    // Restore Recipe BOM raw ingredients
    this.restoreRecipeInventoryForOrder(order);

    // Reverse any linked room folio entries
    const folios = this.getRoomFolios();
    const filteredFolios = folios.filter(f => f.referenceId !== order.id);
    if (filteredFolios.length !== folios.length) {
      this.setStorage('room_folios', filteredFolios);
    }

    // Reverse customer loyalty/spent stats if awarded
    if (order.customerId) {
      const customers = this.getCustomers();
      const cIdx = customers.findIndex(c => c.id === order.customerId);
      if (cIdx >= 0) {
        const cust = customers[cIdx];
        customers[cIdx] = {
          ...cust,
          loyaltyPoints: Math.max(0, (cust.loyaltyPoints || 0) - (order.loyaltyPointsEarned || 0)),
          totalVisits: Math.max(0, (cust.totalVisits || 1) - 1),
          totalSpent: Math.max(0, (cust.totalSpent || 0) - (order.totalAmount || 0)),
        };
        this.setStorage('customers', customers);
      }
    }

    if (order.tableId) {
      this.updateTableStatus(order.tableId, 'vacant');
    }

    const audits = this.getVoidAudits();
    audits.unshift({
      id: `void_${Date.now()}`,
      orderId: order.id,
      orderNumber: order.orderNumber,
      amount: order.totalAmount,
      reason: order.voidReason,
      approvedBy: order.voidedBy,
      timestamp: new Date().toISOString(),
    });
    this.setStorage('void_audits', audits.slice(0, 200));

    return { ok: true, order };
  }

  // Customer CRM & Loyalty Points
  getCustomers(): CustomerRecord[] {
    return this.getStorage<CustomerRecord[]>('customers', []);
  }

  findCustomerByPhone(phone: string): CustomerRecord | undefined {
    const norm = (phone || '').replace(/[^0-9]/g, '');
    if (norm.length < 5) return undefined;
    return this.getCustomers().find(c => (c.phone || '').replace(/[^0-9]/g, '').includes(norm));
  }

  recordCustomerVisit(params: { name: string; phone: string; address?: string; spentAmount: number }): CustomerRecord | null {
    const normPhone = (params.phone || '').replace(/[^0-9]/g, '');
    if (!normPhone && (!params.name || params.name.trim().length < 2)) return null;
    const list = this.getCustomers();
    const idx = normPhone
      ? list.findIndex(c => (c.phone || '').replace(/[^0-9]/g, '') === normPhone)
      : list.findIndex(c => c.name.toLowerCase() === params.name.trim().toLowerCase());
    const pts = Math.max(1, Math.floor((params.spentAmount || 0) / 100));
    const now = new Date().toISOString();

    if (idx >= 0) {
      const existing = list[idx];
      const updated: CustomerRecord = {
        ...existing,
        name: params.name.trim() || existing.name,
        phone: params.phone.trim() || existing.phone,
        address: params.address?.trim() || existing.address,
        loyaltyPoints: (existing.loyaltyPoints || 0) + pts,
        totalVisits: (existing.totalVisits || 0) + 1,
        totalSpent: (existing.totalSpent || 0) + (params.spentAmount || 0),
        lastVisitAt: now,
      };
      list[idx] = updated;
      this.setStorage('customers', list);
      return updated;
    }

    const created: CustomerRecord = {
      id: `cust_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      name: params.name.trim() || 'Guest',
      phone: params.phone.trim(),
      address: params.address?.trim(),
      loyaltyPoints: pts,
      totalVisits: 1,
      totalSpent: params.spentAmount || 0,
      lastVisitAt: now,
    };
    list.unshift(created);
    this.setStorage('customers', list);
    return created;
  }

  // Hold / Park Bills
  getHeldOrders(): HeldBill[] {
    return this.getStorage<HeldBill[]>('held_orders', []);
  }

  holdOrder(bill: Omit<HeldBill, 'id' | 'savedAt'>): HeldBill {
    const list = this.getHeldOrders();
    const created: HeldBill = {
      ...bill,
      id: `hold_${Date.now()}`,
      savedAt: new Date().toISOString(),
    };
    list.unshift(created);
    this.setStorage('held_orders', list);
    return created;
  }

  deleteHeldOrder(id: string): void {
    const list = this.getHeldOrders().filter(h => h.id !== id);
    this.setStorage('held_orders', list);
  }

  saveOrder(order: RestaurantOrder): void {
    const list = this.getOrders();
    const idx = list.findIndex(o => o.id === order.id);
    if (idx >= 0) {
      list[idx] = order;
    } else {
      list.unshift(order);
    }
    this.setStorage('orders', list);
    this.pushOrderToCloud(order);
  }

  // KOT
  getKots(): KotTicket[] {
    return this.getStorage<KotTicket[]>('kots', []);
  }

  saveKot(kot: KotTicket): void {
    const list = this.getKots();
    this.setStorage('kots', [kot, ...list]);
  }

  // Hotel Rooms & Guests
  getHotelRooms(): HotelRoom[] {
    return this.getStorage<HotelRoom[]>('hotel_rooms', INITIAL_HOTEL_ROOMS);
  }

  saveHotelRoom(room: HotelRoom): void {
    const rooms = this.getHotelRooms();
    const idx = rooms.findIndex(r => r.id === room.id || r.roomNumber === room.roomNumber);
    const next = idx >= 0 ? rooms.map((r, i) => (i === idx ? room : r)) : [...rooms, room];
    this.setStorage('hotel_rooms', next);
  }

  updateRoomStatus(roomId: string, status: HotelRoom['status']): void {
    const rooms = this.getHotelRooms();
    const room = rooms.find(r => r.id === roomId);
    if (room) {
      room.status = status;
      this.setStorage('hotel_rooms', rooms);
    }
  }

  getGuests(): HotelGuest[] {
    return this.getStorage<HotelGuest[]>('hotel_guests', INITIAL_GUESTS);
  }

  checkInGuest(guestData: Omit<HotelGuest, 'id' | 'status'>): HotelGuest {
    const guests = this.getGuests();
    const newGuest: HotelGuest = {
      ...guestData,
      id: `gst_${Date.now()}`,
      status: 'checked_in',
    };

    this.setStorage('hotel_guests', [newGuest, ...guests]);

    // Set room to occupied
    const rooms = this.getHotelRooms();
    const room = rooms.find(r => r.roomNumber === guestData.roomNumber);
    if (room) {
      room.status = 'occupied';
      room.currentGuestId = newGuest.id;
      this.setStorage('hotel_rooms', rooms);
    }

    // Add first night room rent to folio
    if (room) {
      this.addFolioItem({
        guestId: newGuest.id,
        roomNumber: room.roomNumber,
        description: `Room Rent (${room.type.toUpperCase()}) - Check-In`,
        amount: room.basePricePerNight,
        date: new Date().toISOString().split('T')[0],
        category: 'room_rent'
      });
    }

    return newGuest;
  }

  checkOutGuest(guestId: string): boolean {
    const guests = this.getGuests();
    const guest = guests.find(g => g.id === guestId);
    if (!guest) return false;

    guest.status = 'checked_out';
    guest.actualCheckOutDate = new Date().toISOString().replace('T', ' ').slice(0, 16);
    this.setStorage('hotel_guests', guests);

    // Set room to cleaning
    const rooms = this.getHotelRooms();
    const room = rooms.find(r => r.roomNumber === guest.roomNumber);
    if (room) {
      room.status = 'cleaning';
      room.currentGuestId = undefined;
      this.setStorage('hotel_rooms', rooms);
    }

    return true;
  }

  // Room Folio
  getRoomFolios(): RoomFolioItem[] {
    return this.getStorage<RoomFolioItem[]>('room_folios', INITIAL_ROOM_FOLIOS);
  }

  getGuestFolio(guestId: string): RoomFolioItem[] {
    return this.getRoomFolios().filter(f => f.guestId === guestId);
  }

  addFolioItem(item: Omit<RoomFolioItem, 'id'>): RoomFolioItem {
    const folios = this.getRoomFolios();
    const newItem: RoomFolioItem = {
      ...item,
      id: `fol_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    };
    this.setStorage('room_folios', [...folios, newItem]);
    return newItem;
  }

  // Expenses Management
  getExpenses(): ExpenseItem[] {
    return this.getStorage<ExpenseItem[]>('expenses', INITIAL_EXPENSES);
  }

  saveExpense(expense: ExpenseItem): void {
    const list = this.getExpenses();
    const idx = list.findIndex(e => e.id === expense.id);
    if (idx >= 0) {
      list[idx] = expense;
    } else {
      list.unshift(expense);
    }
    this.setStorage('expenses', list);
  }

  deleteExpense(id: string): void {
    const list = this.getExpenses().filter(e => e.id !== id);
    this.setStorage('expenses', list);
  }

  getExpenseStats() {
    const expenses = this.getExpenses();
    const today = new Date().toISOString().split('T')[0];
    const currentMonth = today.slice(0, 7);

    const todayExpenses = expenses
      .filter(e => e.date === today)
      .reduce((s, e) => s + (e.amount || 0), 0);

    const thisMonthExpenses = expenses
      .filter(e => e.date?.startsWith(currentMonth))
      .reduce((s, e) => s + (e.amount || 0), 0);

    const categoryBreakdown: Record<string, number> = {};
    expenses.forEach(e => {
      categoryBreakdown[e.category] = (categoryBreakdown[e.category] || 0) + (e.amount || 0);
    });

    const orders = this.getOrders();
    const paidTodayOrders = orders.filter(
      o => o.timestamp?.startsWith(today) && o.status !== 'cancelled' && (o.status === 'completed' || o.paymentStatus === 'paid' || o.paymentStatus === 'charged_to_room')
    );
    const todaySales = paidTodayOrders.reduce((s, o) => s + (o.totalAmount || 0), 0);
    const todayFoodCost = paidTodayOrders.reduce((sum, o) => {
      const orderCogs = (o.items || []).reduce((itSum, it) => {
        const unitCost = Number(it.menuItem?.costPrice) || Math.round((Number(it.menuItem?.price) || 0) * 0.45);
        return itSum + unitCost * (it.qty || 1);
      }, 0);
      return sum + orderCogs;
    }, 0);

    const netProfitToday = todaySales - todayFoodCost - todayExpenses;

    return {
      todayExpenses,
      thisMonthExpenses,
      categoryBreakdown,
      todaySales,
      todayFoodCost,
      netProfitToday,
      totalCount: expenses.length
    };
  }

  // Pending Waiter Orders Workflow (Waiter -> Counter Review -> Kitchen KOT)
  getPendingWaiterOrders(): RestaurantOrder[] {
    const orders = this.getOrders();
    return orders.filter(o => o.status === 'counter_review' || o.status === 'booked');
  }

  approveWaiterOrder(orderId: string): { order: RestaurantOrder; kot: KotTicket } | null {
    const orders = this.getOrders();
    const order = orders.find(o => o.id === orderId);
    if (!order) return null;

    order.status = 'kot_printed';
    order.prepStartedAt = new Date().toISOString();
    this.setStorage('orders', orders);

    // Ensure KOT ticket is created
    const kots = this.getKots();
    let existingKot = kots.find(k => k.orderId === order.id);
    if (!existingKot) {
      const nextKotNum = this.getNextKotNumber();
      existingKot = {
        id: `kot_${Date.now()}`,
        kotNumber: order.kotNumber || nextKotNum,
        orderId: order.id,
        orderType: order.orderType,
        tableNumber: order.tableNumber,
        roomNumber: order.roomNumber,
        waiterName: order.waiterName,
        timestamp: new Date().toISOString(),
        items: order.items.map(i => ({
          name: i.menuItem.name,
          nameUrdu: i.menuItem.nameUrdu,
          qty: i.qty,
          portion: i.portionSelected,
          variant: i.selectedVariant?.name,
          notes: i.specialNotes
        }))
      };
      this.setStorage('kots', [existingKot, ...kots]);
    }

    // Update table status if dine-in
    if (order.tableId) {
      this.updateTableStatus(
        order.tableId,
        'occupied',
        order.id,
        order.waiterName,
        2,
        order.waiterId
      );
    }

    return { order, kot: existingKot };
  }

  // --- Raw Materials Inventory & BOM Recipe Engine ---
  getRawMaterials(): RawMaterial[] {
    return this.getStorage<RawMaterial[]>('raw_materials', INITIAL_RAW_MATERIALS);
  }

  saveRawMaterial(raw: RawMaterial): void {
    const list = this.getRawMaterials();
    const idx = list.findIndex(r => r.id === raw.id);
    if (idx >= 0) {
      list[idx] = raw;
    } else {
      list.unshift(raw);
    }
    this.setStorage('raw_materials', list);
  }

  deleteRawMaterial(id: string): void {
    const list = this.getRawMaterials().filter(r => r.id !== id);
    this.setStorage('raw_materials', list);
  }

  restockRawMaterial(id: string, qtyToAdd: number, costPerUnit?: number): void {
    if (!qtyToAdd || qtyToAdd <= 0) return;
    const list = this.getRawMaterials();
    const item = list.find(r => r.id === id);
    if (item) {
      item.currentStock = Math.round((item.currentStock + qtyToAdd) * 100) / 100;
      if (costPerUnit && costPerUnit > 0) item.costPerUnit = costPerUnit;
      const todayStr = new Date().toISOString().split('T')[0];
      item.lastRestockedAt = todayStr;
      this.setStorage('raw_materials', list);

      const effectiveCost = costPerUnit && costPerUnit > 0 ? costPerUnit : (item.costPerUnit || 0);
      const totalPurchase = Math.round(qtyToAdd * effectiveCost);
      if (totalPurchase > 0) {
        const expCat: ExpenseItem['category'] =
          item.category === 'poultry_meat'
            ? 'raw_meat'
            : item.category === 'vegetables'
            ? 'vegetables'
            : item.category === 'dairy'
            ? 'dairy_milk'
            : 'groceries_spices';
        this.saveExpense({
          id: `exp_restock_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          title: `Stock Purchase: ${item.name} (+${qtyToAdd} ${item.unit})`,
          category: expCat,
          amount: totalPurchase,
          paymentMethod: 'cash',
          paidTo: item.supplier || 'Mandi / Wholesale Supplier',
          date: todayStr,
          time: new Date().toTimeString().slice(0, 5),
          notes: 'Auto-logged from Raw Material Restock',
        });
      }
    }
  }

  private resolveCartItemBoms(cartItem: CartItem, rawList: RawMaterial[]): RecipeBOMItem[] | null {
    if (cartItem.menuItem.recipeBOM && cartItem.menuItem.recipeBOM.length > 0) {
      return cartItem.menuItem.recipeBOM;
    }
    const fallbackRecipes: Record<string, { rawId: string; qty: number }[]> = {
      'm_1': [
        { rawId: 'raw_chicken', qty: 1.0 },
        { rawId: 'raw_tomatoes', qty: 0.3 },
        { rawId: 'raw_oil', qty: 0.15 },
        { rawId: 'raw_spices', qty: 0.5 },
      ],
      'm_2': [
        { rawId: 'raw_mutton', qty: 1.0 },
        { rawId: 'raw_tomatoes', qty: 0.35 },
        { rawId: 'raw_oil', qty: 0.15 },
      ],
      'm_3': [
        { rawId: 'raw_chicken', qty: 0.25 },
        { rawId: 'raw_rice', qty: 0.3 },
        { rawId: 'raw_oil', qty: 0.08 },
      ],
    };
    const fb = fallbackRecipes[cartItem.menuItem.id];
    if (!fb) return null;
    return fb.map(f => ({
      rawMaterialId: f.rawId,
      rawMaterialName: rawList.find(r => r.id === f.rawId)?.name || 'Material',
      qtyRequired: f.qty,
      unit: rawList.find(r => r.id === f.rawId)?.unit || 'kg',
    }));
  }

  deductRecipeInventoryForOrder(order: RestaurantOrder): void {
    const rawList = this.getRawMaterials();
    let changed = false;

    order.items.forEach(cartItem => {
      const boms = this.resolveCartItemBoms(cartItem, rawList);
      if (boms && boms.length > 0) {
        const portionMult = cartItem.portionSelected === 'half' ? 0.5 : 1;
        boms.forEach(bom => {
          const raw = rawList.find(r => r.id === bom.rawMaterialId);
          if (raw) {
            const deduction = bom.qtyRequired * portionMult * cartItem.qty;
            raw.currentStock = Math.max(0, Math.round((raw.currentStock - deduction) * 100) / 100);
            changed = true;
          }
        });
      }
    });

    if (changed) {
      this.setStorage('raw_materials', rawList);
    }
  }

  restoreRecipeInventoryForOrder(order: RestaurantOrder): void {
    const rawList = this.getRawMaterials();
    let changed = false;
    order.items.forEach(cartItem => {
      const boms = this.resolveCartItemBoms(cartItem, rawList);
      if (boms && boms.length > 0) {
        const portionMult = cartItem.portionSelected === 'half' ? 0.5 : 1;
        boms.forEach(bom => {
          const raw = rawList.find(r => r.id === bom.rawMaterialId);
          if (raw) {
            raw.currentStock = Math.round((raw.currentStock + bom.qtyRequired * portionMult * cartItem.qty) * 100) / 100;
            changed = true;
          }
        });
      }
    });
    if (changed) {
      this.setStorage('raw_materials', rawList);
    }
  }

  // --- Banquet & Event Bookings ---
  getBanquetBookings(): BanquetBooking[] {
    return this.getStorage<BanquetBooking[]>('banquet_bookings', INITIAL_BANQUET_BOOKINGS);
  }

  saveBanquetBooking(booking: BanquetBooking): void {
    const list = this.getBanquetBookings();
    const idx = list.findIndex(b => b.id === booking.id || b.bookingNumber === booking.bookingNumber);
    if (idx >= 0) {
      list[idx] = booking;
    } else {
      list.unshift(booking);
    }
    this.setStorage('banquet_bookings', list);
  }

  deleteBanquetBooking(id: string): void {
    const list = this.getBanquetBookings().filter(b => b.id !== id);
    this.setStorage('banquet_bookings', list);
  }

  // --- Khata / Ledger Accounts (Receivables & Mandi Vendors Payables) ---
  getKhataTransactions(): KhataTransaction[] {
    return this.getStorage<KhataTransaction[]>('khata_ledger', []);
  }

  getTotalVendorPayables(): number {
    return this.getKhataTransactions()
      .filter(k => k.type === 'payable')
      .reduce((sum, k) => sum + Math.max(0, Number(k.totalAmount || 0) - Number(k.paidAmount || 0)), 0);
  }

  getBatchLogs(): BatchCookingLog[] {
    return this.getStorage<BatchCookingLog[]>('batch_logs', []);
  }

  recordBatchCooking(log: BatchCookingLog): BatchCookingLog {
    const mats = this.getRawMaterials();
    const updatedMats = mats.map(m => {
      const used = log.ingredientsUsed.find(u => u.rawMaterialId === m.id);
      if (!used || used.actualQty <= 0) return m;
      return { ...m, currentStock: Math.max(0, Number((m.currentStock - used.actualQty).toFixed(3))) };
    });
    this.setStorage('raw_materials', updatedMats);
    const logs = this.getBatchLogs();
    this.setStorage('batch_logs', [log, ...logs]);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('restaurant_data_updated'));
    }
    return log;
  }

  saveKhataTransaction(entry: KhataTransaction): void {
    const list = this.getKhataTransactions();
    const idx = list.findIndex(k => k.id === entry.id);
    const next = idx >= 0 ? list.map((k, i) => (i === idx ? entry : k)) : [entry, ...list];
    this.setStorage('khata_ledger', next);
  }

  recordKhataPayment(id: string, payAmount: number, method: 'cash' | 'card' | 'online' = 'cash'): void {
    if (!payAmount || payAmount <= 0) return;
    const list = this.getKhataTransactions();
    const next = list.map((k) => {
      if (k.id !== id) return k;
      const newPaid = Math.min(k.totalAmount, Number(k.paidAmount || 0) + Number(payAmount));
      return {
        ...k,
        paidAmount: newPaid,
        status: (newPaid >= k.totalAmount ? 'settled' : 'open') as 'settled' | 'open',
        paymentMethod: method,
      };
    });
    this.setStorage('khata_ledger', next);
  }

  // --- Table Bill Splitting & Table Merging ---
  splitBillEqual(orderId: string, splitWays: number): { splitAmount: number; receiptNumbers: string[] } | null {
    const orders = this.getOrders();
    const order = orders.find(o => o.id === orderId);
    if (!order || splitWays <= 1) return null;

    const splitAmount = Math.ceil(order.totalAmount / splitWays);
    const receiptNumbers: string[] = [];
    for (let i = 1; i <= splitWays; i++) {
      receiptNumbers.push(`${order.orderNumber}-SPLIT-${i}/${splitWays}`);
    }
    return { splitAmount, receiptNumbers };
  }

  mergeTables(sourceTableId: string, targetTableId: string): boolean {
    const tables = this.getTables();
    const orders = this.getOrders();

    const srcTable = tables.find(t => t.id === sourceTableId);
    const tgtTable = tables.find(t => t.id === targetTableId);
    if (!srcTable || !tgtTable || !srcTable.currentOrderId || !tgtTable.currentOrderId) {
      return false;
    }

    const srcOrder = orders.find(o => o.id === srcTable.currentOrderId);
    const tgtOrder = orders.find(o => o.id === tgtTable.currentOrderId);
    if (!srcOrder || !tgtOrder) return false;

    tgtOrder.items = [...tgtOrder.items, ...srcOrder.items];
    tgtOrder.subtotal += srcOrder.subtotal;
    tgtOrder.taxAmount += srcOrder.taxAmount;
    tgtOrder.serviceCharges += srcOrder.serviceCharges;
    tgtOrder.totalAmount += srcOrder.totalAmount;

    srcOrder.status = 'cancelled';
    srcTable.status = 'vacant';
    srcTable.currentOrderId = undefined;
    srcTable.occupiedSince = undefined;
    srcTable.waiterId = undefined;
    srcTable.waiterName = undefined;

    this.setStorage('orders', orders);
    this.setStorage('tables', tables);
    return true;
  }

  private getTenantDomain(): string {
    return getRestaurantTenantDomain();
  }

  // ─── HYBRID CLOUD & POSTGRESQL SYNC METHODS (FULL MULTI-TABLE) ───
  async initCloudSync(): Promise<void> {
    if (typeof window === 'undefined') return;
    // Skip external cloud sync on localhost preview/dev so offline/preview runs stay isolated and error-free
    const h = window.location.hostname;
    if (h === 'localhost' || h === '127.0.0.1') return;
    try {
      const tenant = this.getTenantDomain();
      const res = await fetch(`${this.cloudBaseUrl}/api/restaurant/sync?tenant_id=${encodeURIComponent(tenant)}`, {
        headers: { 'x-tenant-domain': tenant }
      });
      if (res.ok) {
        const json = await res.json();
        this.isCloudConnected = true;
        this.lastCloudSyncTime = new Date().toLocaleTimeString();

        // Sync full tenant store tables (menu_items, categories, tables, hotel_rooms, raw_materials, etc.)
        if (json.data && typeof json.data === 'object') {
          const entries = Object.entries(json.data);
          if (entries.length > 0) {
            this.isApplyingCloudPull = true;
            let pulledMenu = false;
            for (const [k, v] of entries) {
              if (IDB_KEYS.has(k) && v !== undefined && v !== null) {
                this.dataCache.set(k, v);
                idb.set(k, v).catch(() => {});
                if (k === 'menu_items' || k === 'categories') pulledMenu = true;
              }
            }
            this.isApplyingCloudPull = false;
            if (pulledMenu) {
              window.dispatchEvent(new CustomEvent('restaurant_menu_updated'));
            }
          } else {
            // First cloud sync for tenant: seed full store snapshot cleanly
            void this.syncAllToCloud();
          }
        }

        // Merge legacy/QR orders into local orders table
        if (json.orders && Array.isArray(json.orders) && json.orders.length > 0) {
          const localOrders = this.getOrders();
          const localMap = new Map(localOrders.map(o => [o.id, o]));
          let updated = false;

          for (const co of json.orders) {
            if (!localMap.has(co.id)) {
              localOrders.unshift(co);
              updated = true;
            }
          }

          if (updated) {
            this.setStorage('orders', localOrders);
          }
        }

        window.dispatchEvent(new CustomEvent('restaurant_db_ready'));
        window.dispatchEvent(new CustomEvent('restaurant_cloud_synced', {
          detail: { connected: true, time: this.lastCloudSyncTime }
        }));
      } else {
        this.isCloudConnected = false;
      }
    } catch {
      this.isCloudConnected = false;
    }
  }

  async pushOrderToCloud(order: RestaurantOrder): Promise<void> {
    if (typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) return;
    try {
      const tenant = this.getTenantDomain();
      fetch(`${this.cloudBaseUrl}/api/restaurant/orders?tenant_id=${encodeURIComponent(tenant)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-tenant-domain': tenant },
        body: JSON.stringify(order)
      }).then(r => {
        if (r.ok) {
          this.isCloudConnected = true;
          this.lastCloudSyncTime = new Date().toLocaleTimeString();
        }
      }).catch(() => {
        this.isCloudConnected = false;
      });
    } catch {}
  }

  async syncAllToCloud(): Promise<{ success: boolean; count: number; error?: string }> {
    try {
      const tenant = this.getTenantDomain();
      const orders = this.getOrders();
      const tablesSnapshot: Record<string, any> = {};
      for (const k of IDB_KEYS) {
        if (this.dataCache.has(k)) {
          tablesSnapshot[k] = this.dataCache.get(k);
        }
      }
      const [batchRes, storeRes] = await Promise.all([
        fetch(`${this.cloudBaseUrl}/api/restaurant/sync-batch?tenant_id=${encodeURIComponent(tenant)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-tenant-domain': tenant },
          body: JSON.stringify({ orders })
        }),
        fetch(`${this.cloudBaseUrl}/api/restaurant/update?tenant=${encodeURIComponent(tenant)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-tenant-domain': tenant },
          body: JSON.stringify({ tables: tablesSnapshot })
        }),
      ]);
      if (batchRes.ok || storeRes.ok) {
        this.isCloudConnected = true;
        this.lastCloudSyncTime = new Date().toLocaleTimeString();
        return { success: true, count: orders.length };
      }
      return { success: false, count: 0, error: 'Server returned error' };
    } catch (err: any) {
      this.isCloudConnected = false;
      return { success: false, count: 0, error: err.message };
    }
  }

  getCloudStatus(): { connected: boolean; lastSyncTime: string | null } {
    return {
      connected: this.isCloudConnected,
      lastSyncTime: this.lastCloudSyncTime
    };
  }

  exportFullBackup(): string {
    const backup: Record<string, any> = {};
    for (const key of IDB_KEYS) {
      backup[key] = this.dataCache.get(key);
    }
    return JSON.stringify(backup, null, 2);
  }

  async importFullBackup(jsonString: string): Promise<boolean> {
    try {
      const data = JSON.parse(jsonString);
      for (const [k, v] of Object.entries(data)) {
        if (IDB_KEYS.has(k)) {
          this.setStorage(k, v);
        }
      }
      return true;
    } catch {
      return false;
    }
  }

  // Currency & Internationalization Helper
  formatCurrency(amount: number): string {
    const s = this.getSettings();
    const sym = s.currencySymbol || s.defaultCurrency || 'Rs.';
    return `${sym} ${amount.toLocaleString()}`;
  }
}

export const dataService = new HotelRestaurantDataService();

