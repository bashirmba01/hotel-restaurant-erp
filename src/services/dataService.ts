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
  ComboDeal,
  TableReservation,
  WastageEntry,
  WaMessageLogEntry,
} from '../types';
import { expandCartItemForKot, reservationConflicts, wastageLineCost } from '../utils/advanced';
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
import { getRestaurantTenantDomain, restaurantSaasService } from './saasSubscriptionService';
import { hashCredential, verifyCredential, isCredentialHash } from '../utils/credentialHash';
import { computeBill, computeSubtotal, portionMultiplier } from '../utils/billing';
import { nextOrderSeq, nextKotSeq } from '../utils/retestFixes';
import { normalizePhone, resolveEventTemplateName, resolveWhatsAppConfig, sanitizeTemplateParams, sendWhatsAppAlert, WhatsAppSendResult } from '../utils/whatsappCloud';

// Credential fields must never leave this device: not in cloud sync payloads, not in backups.
const CREDENTIAL_FIELDS = ['loginPin', 'loginPassword', 'pinHash', 'passwordHash', 'wifiPassword', 'lanSyncPin', 'waAccessToken'];
export function stripCredentials<T>(value: T): T {
  if (Array.isArray(value)) return value.map((v) => stripCredentials(v)) as T;
  if (value && typeof value === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value as Record<string, any>)) {
      if (CREDENTIAL_FIELDS.includes(k)) continue;
      out[k] = stripCredentials(v);
    }
    return out as T;
  }
  return value;
}

const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12h — a shared counter terminal must not stay logged in forever

/**
 * Settings secrets are device-local (stripped before sync/backup), so a
 * cloud pull or backup restore must never wipe them: when the incoming
 * settings copy has a secret missing/blank, this device's value survives.
 */
export function preserveSettingsSecrets(local: any, remote: any): any {
  if (!remote || typeof remote !== 'object') return remote;
  const out: Record<string, any> = { ...remote };
  const secretKeys = ['waAccessToken', 'lanSyncPin'];
  for (const k of secretKeys) {
    if ((!out[k] || String(out[k]).trim() === '') && local && local[k]) out[k] = local[k];
  }
  if (local?.receiptCustom?.wifiPassword) {
    const remoteWifi = out.receiptCustom?.wifiPassword;
    if (!remoteWifi || String(remoteWifi).trim() === '') {
      out.receiptCustom = { ...(out.receiptCustom || {}), wifiPassword: local.receiptCustom.wifiPassword };
    }
  }
  return out;
}

/**
 * Round 15 (D1): merge local + cloud order lists without losing work.
 * Per order id: the copy with MORE items wins (incremental KOTs only ever
 * append items); a settled/completed copy beats an open one; ties keep
 * local. Orders present on only one side are kept.
 */
export function mergeOrdersForPull(local: RestaurantOrder[], remote: RestaurantOrder[]): RestaurantOrder[] {
  const byId = new Map<string, RestaurantOrder>();
  for (const o of remote || []) if (o && o.id) byId.set(o.id, o);
  for (const o of local || []) {
    if (!o || !o.id) continue;
    const r = byId.get(o.id);
    if (!r) { byId.set(o.id, o); continue; }
    const localSettled = !!(o.settledAt || o.status === 'completed');
    const remoteSettled = !!(r.settledAt || r.status === 'completed');
    let winner: RestaurantOrder;
    if (localSettled !== remoteSettled) {
      winner = localSettled ? o : r;
    } else {
      const localItems = (o.items || []).reduce((s, it) => s + (it.qty || 0), 0);
      const remoteItems = (r.items || []).reduce((s, it) => s + (it.qty || 0), 0);
      winner = localItems >= remoteItems ? o : r;
    }
    // Payment legs are append-only facts: union both copies so a pull can
    // never drop a tender leg (a lost cash leg breaks the receipt
    // breakdown and the drawer-cash total). paidAmount never shrinks.
    const seen = new Set<string>();
    const legs: NonNullable<RestaurantOrder['payments']> = [];
    for (const leg of [...(o.payments || []), ...(r.payments || [])]) {
      if (!leg) continue;
      const k = `${leg.method}|${leg.amount}|${leg.at}`;
      if (seen.has(k)) continue;
      seen.add(k);
      legs.push(leg);
    }
    legs.sort((a, b) => String(a.at || '').localeCompare(String(b.at || '')));
    const legSum = legs.reduce((s, l) => s + (Number(l.amount) || 0), 0);
    byId.set(o.id, {
      ...winner,
      payments: legs.length > 0 ? legs : winner.payments,
      paidAmount: Math.max(Number(o.paidAmount || 0), Number(r.paidAmount || 0), legSum),
    });
  }
  return [...byId.values()].sort((a, b) => String(b.timestamp || '').localeCompare(String(a.timestamp || '')));
}

function cloudAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  try {
    const token = restaurantSaasService.getCloudToken();
    if (token) headers['Authorization'] = `Bearer ${token}`;
  } catch {}
  return headers;
}

/**
 * Cloud fetch with tenant-auth recovery: on HTTP 401, refresh the tenant
 * token once (valid token or stored license key exchange) and retry the
 * request once with fresh headers. This is the fix for sync dying with
 * "Server returned error (HTTP 401)" after token expiry/rotation.
 */
async function cloudFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const tenant = getRestaurantTenantDomain();
  const build = (): RequestInit => ({
    ...init,
    headers: { ...cloudAuthHeaders(), 'x-tenant-domain': tenant, ...(init.headers as Record<string, string> || {}) },
  });
  const first = await fetch(url, build());
  if (first.status !== 401) return first;
  const refreshed = await restaurantSaasService.refreshTenantToken().catch(() => false);
  if (!refreshed) return first;
  return fetch(url, build());
}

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
  'settings', 'reservations', 'combos', 'wastage_log', 'wa_message_log',
  'expense_categories', 'banquet_halls',
]);

const PREFIX = getTenantStoragePrefix();

class HotelRestaurantDataService {
  // In-memory cache — instant synchronous reads for all UI calls
  private dataCache: Map<string, any> = new Map();
  private cacheReady = false;
  // Cross-tab identity + write tracking: IDB is shared by every tab of this
  // origin, but each tab's dataCache is private — without a refresh path a
  // KDS tab never sees KOTs created in the POS tab.
  private tabId = `tab_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  private lastLocalWriteAt: Map<string, number> = new Map();
  private isRefreshingFromIdb = false;
  private crossTabSyncStarted = false;
  private isApplyingCloudPull = false;
  private cloudSyncTimers: Map<string, ReturnType<typeof setTimeout>> = new Map();
  private cloudBaseUrl = 'https://api.mbasofthub.com';
  private isCloudConnected = false;
  private lastCloudSyncTime: string | null = null;
  // Last-sync honesty: the attempt is tracked separately so a failed sync
  // (e.g. HTTP 401) can never masquerade as a fresh "Last Sync".
  private lastSyncAttempt: { time: string; ok: boolean; error?: string } | null = null;

  private recordSyncAttempt(ok: boolean, error?: string): void {
    const now = new Date().toLocaleTimeString();
    this.lastSyncAttempt = { time: now, ok, error };
    this.isCloudConnected = ok;
    if (ok) this.lastCloudSyncTime = now; // success only — failures keep the last good time
  }

  private dispatchCloudStatus(): void {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new CustomEvent('restaurant_cloud_synced', {
      detail: {
        connected: this.isCloudConnected,
        time: this.lastCloudSyncTime,
        attempt: this.lastSyncAttempt,
        error: this.lastSyncAttempt && !this.lastSyncAttempt.ok ? this.lastSyncAttempt.error : undefined,
      },
    }));
  }

  constructor() {
    this.loadAllFromIDB();
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => this.flushDirtyQueue());
    }
  }

  /** Async startup: load all tables from IDB into memory cache */
  private async loadAllFromIDB(): Promise<void> {
    const hydrationStartedAt = Date.now();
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
      // Real tenants start with a single owner record and NO usable credential:
      // the owner sets their password on first login (setup flow). Demo staff
      // accounts with known PINs must never ship to a paying tenant.
      employees: primary
        ? INITIAL_EMPLOYEES.map((e) => ({ ...e, loginPin: undefined, loginPassword: undefined, mustChangePin: true }))
        : INITIAL_EMPLOYEES.filter((e) => e.role === 'admin').slice(0, 1).map((e) => ({ ...e, loginPin: undefined, loginPassword: undefined, mustChangePin: true })),
      categories: INITIAL_CATEGORIES,
      expenses: primary ? INITIAL_EXPENSES : [],
      raw_materials: INITIAL_RAW_MATERIALS,
      banquet_bookings: primary ? INITIAL_BANQUET_BOOKINGS : [],
      customers: [],
      held_orders: [],
      void_audits: [],
      khata_ledger: [],
      batch_logs: [],
      reservations: [],
      combos: [],
      wastage_log: [],
      settings: primary ? INITIAL_SETTINGS : cleanSettings,
    };

    const promises = Array.from(IDB_KEYS).map(async (key) => {
      try {
        const idbVal = await idb.get<any>(key, undefined);
        // A local write that landed while hydration was in flight is newer
        // than the IDB snapshot just read — keep it and re-persist it
        // instead of letting hydration revert it.
        if ((this.lastLocalWriteAt.get(key) || 0) > hydrationStartedAt && this.dataCache.has(key)) {
          idb.set(key, this.dataCache.get(key)).catch(() => {});
          return;
        }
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
    this.migrateLegacyCredentials();
    // Self-heal the synchronous configured flag from hydrated verifiers so
    // the login screen's setup check is correct from the first paint.
    this.isOwnerConfigured();
    this.cacheReady = true;
    // Notify UI that data is ready
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('restaurant_db_ready'));
      this.initCrossTabSync();
      this.initCloudSync();
    }
  }

  /**
   * One-time migration: any plaintext PIN/password found in stored employee
   * records (older builds, cloud pulls) is converted to a salted hash and the
   * plaintext is dropped. The legacy localStorage admin override is migrated
   * the same way and deleted. After this runs, no plaintext credential exists
   * in storage, and changing a PIN revokes the old one by construction.
   */
  private migrateLegacyCredentials(): void {
    try {
      const employees = this.dataCache.get('employees') as Employee[] | undefined;
      let changed = false;
      const legacyAdminPwd = typeof window !== 'undefined' ? localStorage.getItem(`${PREFIX}admin_custom_pwd`) : null;
      if (Array.isArray(employees)) {
        for (const emp of employees) {
          if (emp.loginPin && !isCredentialHash(emp.pinHash)) {
            emp.pinHash = hashCredential(emp.loginPin);
            changed = true;
          }
          if (emp.loginPassword && !isCredentialHash(emp.passwordHash)) {
            emp.passwordHash = hashCredential(emp.loginPassword);
            changed = true;
          }
          if (emp.loginPin !== undefined || emp.loginPassword !== undefined) {
            emp.loginPin = undefined;
            emp.loginPassword = undefined;
            changed = true;
          }
          if (emp.role === 'admin' && legacyAdminPwd) {
            emp.passwordHash = hashCredential(legacyAdminPwd);
            emp.mustChangePin = false;
            changed = true;
          }
          if (!emp.pinHash && !emp.passwordHash) emp.mustChangePin = true;
        }
      }
      if (legacyAdminPwd && typeof window !== 'undefined') {
        localStorage.removeItem(`${PREFIX}admin_custom_pwd`);
      }
      // Legacy unscoped session key: drop it; sessions are now tenant-scoped + expiring.
      if (typeof window !== 'undefined') localStorage.removeItem('dineflow_current_user');
      if (changed && Array.isArray(employees)) {
        this.dataCache.set('employees', employees);
        idb.set('employees', employees).catch(() => {});
      }
    } catch {}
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

  /** Write: update in-memory cache immediately + persist to IDB & Tenant Cloud async.
   *  sync:false persists device-locally only (no dirty mark, no cloud push) —
   *  for device-local secrets like the LAN PIN, whose seeding must never
   *  look like a user edit or push default settings over the cloud copy. */
  private setStorage<T>(key: string, value: T, opts?: { sync?: boolean }): void {
    try {
      if (IDB_KEYS.has(key)) {
        this.dataCache.set(key, value);
        this.lastLocalWriteAt.set(key, Date.now());
        // Ping other tabs only AFTER the IDB write lands: a ping fired
        // while the write is still in flight makes the receiving tab
        // read the stale value, see "no change", and stay stale until
        // reload (the Rokar/KDS staleness seen live).
        idb.set(key, value).then(
          () => this.pingOtherTabs(key),
          () => this.pingOtherTabs(key),
        );
        if (opts?.sync !== false) this.queueCloudPush(key, value);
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

  private xtabPingKey(): string { return `${PREFIX}xtab_ping`; }

  /** localStorage 'storage' events fire in OTHER tabs only — use a tiny
   *  ping key to tell them which IDB table just changed. */
  private pingOtherTabs(key: string): void {
    try {
      if (typeof window === 'undefined') return;
      localStorage.setItem(this.xtabPingKey(), JSON.stringify({ key, ts: Date.now(), tab: this.tabId }));
    } catch {}
  }

  /**
   * Re-read tables from IndexedDB into this tab's cache (cross-tab sync).
   * Orders merge via mergeOrdersForPull so a refresh can never clobber
   * newer local work; keys this tab wrote within the last 1.5s are skipped
   * because their IDB write may still be in flight. Changed keys dispatch
   * restaurant_data_updated so every listening view (KDS included) updates.
   */
  async refreshFromIdb(keys?: string[]): Promise<void> {
    if (!this.cacheReady || this.isRefreshingFromIdb) return;
    this.isRefreshingFromIdb = true;
    try {
      const targets = (keys && keys.length > 0 ? keys : [...IDB_KEYS]).filter(k => IDB_KEYS.has(k));
      for (const key of targets) {
        const lastWrite = this.lastLocalWriteAt.get(key) || 0;
        if (Date.now() - lastWrite < 1500) continue;
        let fresh: any;
        try { fresh = await idb.get<any>(key, undefined); } catch { continue; }
        if (fresh === undefined) continue;
        const current = this.dataCache.get(key);
        let next = fresh;
        if (key === 'orders') {
          next = mergeOrdersForPull((current || []) as RestaurantOrder[], fresh as RestaurantOrder[]);
        }
        if (JSON.stringify(next) === JSON.stringify(current)) continue;
        this.dataCache.set(key, next);
        if (key === 'orders' && JSON.stringify(next) !== JSON.stringify(fresh)) {
          // Local side held newer work — converge IDB so other tabs agree.
          idb.set(key, next).then(
            () => this.pingOtherTabs(key),
            () => this.pingOtherTabs(key),
          );
        }
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('restaurant_data_updated', { detail: { key, xtab: true } }));
        }
      }
    } finally {
      this.isRefreshingFromIdb = false;
    }
  }

  /** Cross-tab listeners: storage pings (instant) + focus/visibility
   *  refresh as a safety net for missed events. */
  initCrossTabSync(): void {
    if (this.crossTabSyncStarted || typeof window === 'undefined') return;
    this.crossTabSyncStarted = true;
    window.addEventListener('storage', (e: StorageEvent) => {
      if (e.key !== this.xtabPingKey() || !e.newValue) return;
      try {
        const ping = JSON.parse(e.newValue) as { key?: string; tab?: string };
        if (ping.tab === this.tabId || !ping.key) return;
        void this.refreshFromIdb([ping.key]);
      } catch {}
    });
    const refreshLive = () => { void this.refreshFromIdb(['orders', 'kots', 'tables']); };
    window.addEventListener('focus', refreshLive);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') refreshLive();
    });
  }

  private dirtyQueueKey(): string { return `${PREFIX}cloud_dirty_queue`; }
  private isDirty(key: string): boolean {
    try {
      const raw = localStorage.getItem(this.dirtyQueueKey());
      const set = new Set<string>(raw ? JSON.parse(raw) : []);
      return set.has(key);
    } catch { return false; }
  }
  private markDirty(key: string): void {
    try {
      const raw = localStorage.getItem(this.dirtyQueueKey());
      const set = new Set<string>(raw ? JSON.parse(raw) : []);
      set.add(key);
      localStorage.setItem(this.dirtyQueueKey(), JSON.stringify([...set]));
    } catch {}
  }
  private clearDirty(key: string): void {
    try {
      const raw = localStorage.getItem(this.dirtyQueueKey());
      const set = new Set<string>(raw ? JSON.parse(raw) : []);
      set.delete(key);
      localStorage.setItem(this.dirtyQueueKey(), JSON.stringify([...set]));
    } catch {}
  }
  /** Replay persisted offline writes (called on init + on 'online'). */
  flushDirtyQueue(): void {
    try {
      const raw = localStorage.getItem(this.dirtyQueueKey());
      const keys: string[] = raw ? JSON.parse(raw) : [];
      keys.forEach((k) => { if (this.dataCache.has(k)) this.queueCloudPush(k, this.dataCache.get(k)); });
    } catch {}
  }

  private queueCloudPush(key: string, data: any): void {
    if (this.isApplyingCloudPull || typeof window === 'undefined') return;
    const h = window.location.hostname;
    if (h === 'localhost' || h === '127.0.0.1') return;
    // Offline writes are persisted in a dirty queue and replayed on
    // reconnect — never silently dropped.
    this.markDirty(key);
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    const prev = this.cloudSyncTimers.get(key);
    if (prev) clearTimeout(prev);
    const timer = setTimeout(() => {
      this.cloudSyncTimers.delete(key);
      const tenant = this.getTenantDomain();
      // Post the latest cache value, not the snapshot captured when the
      // push was queued: a cloud pull landing in between would otherwise
      // be clobbered by the stale snapshot (fresh device pushing default
      // settings over the owner's cloud settings).
      const latest = this.dataCache.has(key) ? this.dataCache.get(key) : data;
      cloudFetch(`${this.cloudBaseUrl}/api/restaurant/update?tenant=${encodeURIComponent(tenant)}`, {
        method: 'POST',
        body: JSON.stringify({ table: key, data: stripCredentials(latest) }),
      }).then((r) => {
        if (r.ok) {
          this.clearDirty(key);
          this.recordSyncAttempt(true);
        } else {
          this.recordSyncAttempt(false, `HTTP ${r.status}`);
        }
        this.dispatchCloudStatus();
      }).catch(() => {
        this.recordSyncAttempt(false, 'Network error');
        this.dispatchCloudStatus();
      });
    }, 300);
    this.cloudSyncTimers.set(key, timer);
  }

  // Settings
  getSettings(): HotelRestaurantSettings {
    let res = this.getStorage<HotelRestaurantSettings>('settings', INITIAL_SETTINGS);
    // LAN sync PIN is per-device and never the shipped default.
    if (!res.lanSyncPin || res.lanSyncPin === '786920') {
      const pin = String(Math.floor(100000 + Math.random() * 900000));
      if (this.cacheReady) {
        res = { ...res, lanSyncPin: pin };
        // Device-local secret: persist locally only. A synced write here
        // marks settings dirty, and the dirty flush then pushes this
        // device's (possibly default) settings over the cloud copy.
        this.setStorage('settings', res, { sync: false });
      } else {
        // Pre-hydration the cache miss returns INITIAL_SETTINGS: writing
        // that default object to IDB here clobbers the owner's saved
        // settings before hydration reads them (settings reverted to
        // defaults on the second reload). Serve a copy, persist nothing;
        // hydration loads the real settings (with their PIN) moments later.
        res = { ...res, lanSyncPin: pin };
      }
    }
    // Once the owner saves settings, values are theirs verbatim — sample
    // detection below only seeds untouched demo settings, never rewrites
    // a real address/phone/name that happens to match a demo pattern.
    try {
      if (typeof window !== 'undefined' && localStorage.getItem(`${PREFIX}settings_customized`) === '1') return res;
    } catch {}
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

  updateSettings(newSettings: Partial<HotelRestaurantSettings>, opts?: { system?: boolean }): HotelRestaurantSettings {
    if (opts?.system) {
      // System merge (tenant profile at login): brand this device from
      // the tenant record WITHOUT marking settings owner-customized and
      // without a cloud push. Merging the sample-transformed getSettings()
      // snapshot here previously wrote pre-pull defaults as "owner
      // settings" and pushed them over the cloud copy on fresh devices.
      const stored = this.getStorage<HotelRestaurantSettings>('settings', INITIAL_SETTINGS);
      const updated = { ...stored, ...newSettings };
      this.setStorage('settings', updated, { sync: false });
      return updated;
    }
    const curr = this.getSettings();
    const updated = { ...curr, ...newSettings };
    try { if (typeof window !== 'undefined') localStorage.setItem(`${PREFIX}settings_customized`, '1'); } catch {}
    this.setStorage('settings', updated);
    return updated;
  }

  // WhatsApp Cloud API: every send attempt is logged (newest first, capped).
  getWaMessageLog(): WaMessageLogEntry[] {
    const rows = this.getStorage<WaMessageLogEntry[]>('wa_message_log', []);
    return Array.isArray(rows) ? rows : [];
  }

  appendWaMessageLog(entry: WaMessageLogEntry): void {
    const rows = [entry, ...this.getWaMessageLog()].slice(0, 200);
    this.setStorage('wa_message_log', rows);
  }

  /**
   * Send one WhatsApp message via Meta Cloud API using the saved settings.
   * Logs the attempt either way. Returns the provider result (never throws).
   */
  async sendWhatsAppMessage(
    toRaw: string,
    body: string,
    kind: WaMessageLogEntry['kind'],
    opts: { templateParams?: unknown[] } = {},
  ): Promise<WhatsAppSendResult> {
    const settings = this.getSettings();
    const cfg = resolveWhatsAppConfig(settings);
    // Per-event template (blank per-event field -> legacy single field).
    const templateName = resolveEventTemplateName(settings, kind);
    const to = normalizePhone(toRaw);
    const logAndReturn = (res: WhatsAppSendResult): WhatsAppSendResult => {
      this.appendWaMessageLog({
        id: `wa_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        to: to || String(toRaw || ''),
        provider: 'whatsapp-cloud',
        template: templateName || 'text',
        templateParams: templateName && opts.templateParams !== undefined
          ? sanitizeTemplateParams(opts.templateParams)
          : undefined,
        status: res.ok ? 'sent' : 'failed',
        error: res.ok ? undefined : res.error,
        messageId: res.messageId ?? null,
        kind,
        at: new Date().toISOString(),
      });
      return res;
    };
    if (!cfg.enabled) return logAndReturn({ ok: false, error: 'WhatsApp alerts are not enabled in Settings.' });
    if (!cfg.configured) return logAndReturn({ ok: false, error: 'WhatsApp Phone Number ID / access token missing in Settings.' });
    if (!to) return logAndReturn({ ok: false, error: `Invalid recipient phone: ${toRaw || '(empty)'}` });
    const res = await sendWhatsAppAlert(to, body, {
      phoneNumberId: cfg.phoneNumberId,
      accessToken: cfg.accessToken,
      templateName,
      templateLang: cfg.templateLang,
      templateParams: opts.templateParams,
    });
    return logAndReturn(res);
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
    // No force-inserted default accounts: a deleted admin/rider stays deleted,
    // and real tenants never inherit demo staff with known credentials.
    return this.getStorage<Employee[]>('employees', []);
  }

  private sessionKey(): string {
    return `${getTenantStoragePrefix()}session`;
  }

  getCurrentUser(): Employee | null {
    if (typeof window === 'undefined') return null;
    try {
      const raw = localStorage.getItem(this.sessionKey());
      if (!raw) return null;
      const session = JSON.parse(raw) as { employeeId?: string; tenant?: string; expiresAt?: number };
      // Tenant-scoped + expiring: a session from another tenant or past its
      // TTL is dead, and the stored blob is never trusted as the user object.
      if (!session.employeeId || session.tenant !== this.getTenantDomain() || !session.expiresAt || Date.now() > session.expiresAt) {
        localStorage.removeItem(this.sessionKey());
        return null;
      }
      const fresh = this.getEmployeeById(session.employeeId);
      if (!fresh || !fresh.isActive) {
        // Round 15 (D6): employees hydrate async from IndexedDB. Before
        // hydration the list is empty and deleting the session here nuked
        // a valid login on every reload. Only kill the session once the
        // cache is ready and the employee is genuinely gone/inactive.
        if (this.cacheReady) localStorage.removeItem(this.sessionKey());
        return null;
      }
      return fresh;
    } catch {
      return null;
    }
  }

  setCurrentUser(user: Employee | null): void {
    if (typeof window !== 'undefined') {
      if (user) {
        // Store only an opaque session reference — never the editable Employee object.
        localStorage.setItem(this.sessionKey(), JSON.stringify({
          employeeId: user.id,
          tenant: this.getTenantDomain(),
          issuedAt: Date.now(),
          expiresAt: Date.now() + SESSION_TTL_MS,
        }));
        if (user.role === 'waiter' || user.role === 'captain') {
          this.setLoggedWaiter(user.id);
        }
      } else {
        localStorage.removeItem(this.sessionKey());
        this.setLoggedWaiter(null);
      }
      window.dispatchEvent(new CustomEvent('restaurant_user_changed', { detail: user }));
    }
  }

  authenticate(loginId: string, secret: string): Employee | null {
    const cleanId = (loginId || '').trim().toLowerCase();
    const cleanSecret = (secret || '').trim();
    if (!cleanId) return null;

    const all = this.getEmployees().filter(e => e.isActive);
    const match = all.find(e => {
      const idMatches = 
        e.employeeId.toLowerCase() === cleanId ||
        e.id.toLowerCase() === cleanId ||
        (e.email && e.email.toLowerCase() === cleanId) ||
        e.name.toLowerCase() === cleanId ||
        (cleanId === 'admin' && (e.role === 'admin' || e.employeeId === 'EMP-001'));

      if (!idMatches) return false;

      // Hash-only verification. There are NO hardcoded/default credentials:
      // an employee without a stored verifier cannot log in until the owner
      // sets their credential, and changing a PIN revokes the old one.
      return verifyCredential(cleanSecret, e.pinHash) || verifyCredential(cleanSecret, e.passwordHash);
    });

    if (match) {
      this.setCurrentUser(match);
      return match;
    }
    return null;
  }

  resetAdminPassword(newPassword: string): { success: boolean; username: string; message?: string } {
    const cleanPwd = newPassword.trim();
    if (cleanPwd.length < 6) {
      return { success: false, username: 'admin', message: 'Password must be at least 6 characters.' };
    }
    const list = this.getEmployees();
    const adminEmp = list.find(e => e.role === 'admin' || e.employeeId === 'EMP-001');
    if (adminEmp) {
      this.saveEmployee({ ...adminEmp, loginPassword: cleanPwd });
      return { success: true, username: adminEmp.employeeId || 'admin' };
    }
    return { success: false, username: 'admin', message: 'No admin account exists on this tenant yet.' };
  }

  /**
   * ONE authoritative "is an owner credential configured?" check.
   *
   * A synchronous localStorage flag is the primary signal because the
   * employee records live in IndexedDB and hydrate asynchronously: a login
   * screen that reads employees before hydration sees an empty list and
   * wrongly shows first-run setup on a device that is already configured
   * (the setup-loop lockout). The flag is written the moment any credential
   * verifier exists and self-heals from stored hashes, so a configured
   * device can never fall back to the setup screen.
   */
  isOwnerConfigured(): boolean {
    try {
      if (typeof window !== 'undefined' && localStorage.getItem(`${PREFIX}owner_configured`) === '1') return true;
    } catch {}
    const hasVerifier = this.getEmployees().some(e => e.pinHash || e.passwordHash);
    if (hasVerifier) this.markOwnerConfigured();
    return hasVerifier;
  }

  private markOwnerConfigured(): void {
    try {
      if (typeof window !== 'undefined') localStorage.setItem(`${PREFIX}owner_configured`, '1');
    } catch {}
  }

  /** True only when NO owner credential exists anywhere — first-run setup required. */
  needsOwnerSetup(): boolean {
    return !this.isOwnerConfigured();
  }

  /**
   * First-run: owner sets the admin password.
   * If a credential already exists this is NOT an error for the UI: it
   * returns success with alreadyConfigured so the login screen transitions
   * straight to sign-in instead of trapping the owner on the setup form.
   */
  setupOwnerCredential(newPassword: string): { success: boolean; alreadyConfigured?: boolean; message?: string } {
    if (this.isOwnerConfigured()) {
      return { success: true, alreadyConfigured: true, message: 'Credentials already configured.' };
    }
    if (newPassword.trim().length < 6) {
      return { success: false, message: 'Password must be at least 6 characters.' };
    }
    const res = this.resetAdminPassword(newPassword);
    if (res.success) this.markOwnerConfigured();
    return { success: res.success, message: res.message };
  }

  nextEmployeeId(): string {
    const nums = this.getEmployees().map(e => Number(String(e.employeeId || '').replace(/\D/g, '')) || 0);
    return `EMP-${String(Math.max(0, ...nums) + 1).padStart(3, '0')}`;
  }

  saveEmployee(emp: Employee): void {
    const list = this.getEmployees();
    // A new hire must never overwrite an existing employee via a colliding
    // employeeId: edits match by id; creates get a fresh sequential ID.
    const isEdit = list.some(e => e.id === emp.id);
    if (!isEdit && list.some(e => e.employeeId === emp.employeeId)) {
      emp = { ...emp, employeeId: this.nextEmployeeId() };
    }
    const idx = list.findIndex(e => e.id === emp.id || (isEdit && e.employeeId === emp.employeeId));
    const existing = idx >= 0 ? list[idx] : undefined;
    // Any plaintext credential arriving from a form is hashed immediately and
    // never persisted; empty fields keep the existing verifier.
    const sanitized: Employee = {
      ...emp,
      pinHash: emp.loginPin ? hashCredential(emp.loginPin) : (emp.pinHash || existing?.pinHash),
      passwordHash: emp.loginPassword ? hashCredential(emp.loginPassword) : (emp.passwordHash || existing?.passwordHash),
      loginPin: undefined,
      loginPassword: undefined,
    };
    sanitized.mustChangePin = !(sanitized.pinHash || sanitized.passwordHash);
    // Any stored verifier means this device is configured — persist the
    // synchronous flag so the login screen never re-enters first-run setup.
    if (sanitized.pinHash || sanitized.passwordHash) this.markOwnerConfigured();
    if (idx >= 0) {
      list[idx] = sanitized;
    } else {
      list.unshift(sanitized);
    }
    this.setStorage('employees', list);
  }

  deleteEmployee(id: string): { ok: boolean; error?: string } {
    const all = this.getEmployees();
    const target = all.find(e => e.id === id || e.employeeId === id);
    if (!target) return { ok: false, error: 'Employee not found.' };
    const admins = all.filter(e => e.role === 'admin' && e.isActive);
    if (target.role === 'admin' && admins.length <= 1) {
      return { ok: false, error: 'Last admin account cannot be deleted.' };
    }
    const me = this.getCurrentUser();
    if (me && (me.id === target.id || me.employeeId === target.employeeId)) {
      return { ok: false, error: 'You cannot delete your own account.' };
    }
    const list = all.filter(e => e.id !== target.id);
    this.setStorage('employees', list);
    return { ok: true };
  }

  getEmployeeById(id: string): Employee | undefined {
    return this.getEmployees().find(e => e.id === id || e.employeeId === id);
  }

  getEmployeeStats(employeeId: string, monthKey?: string) {
    const emp = this.getEmployeeById(employeeId);
    if (!emp) return null;
    const localDay = (iso: string) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
    const month = monthKey || localDay(new Date().toISOString()).slice(0, 7);

    const allOrders = this.getOrders();
    const empOrders = allOrders.filter(o => {
      // Commission is earned on SETTLED sales only, attributed by ID
      // (name-substring matching double-counted "Ali"/"Alina").
      if (o.status === 'cancelled' || !o.settledAt) return false;
      if (localDay(o.settledAt).slice(0, 7) !== month) return false;
      if (emp.role === 'rider') {
        return o.riderId === emp.id || o.riderId === emp.employeeId;
      }
      return o.waiterId === emp.id || o.waiterId === emp.employeeId;
    });

    const totalOrders = empOrders.length;
    const totalSales = empOrders.reduce((s, o) => s + (o.totalAmount || 0), 0);
    const totalCommission = emp.role === 'rider'
      ? empOrders.filter(o => o.riderSettled).reduce((s, o) => s + (o.deliveryFee || 0), 0)
      : empOrders.reduce((s, o) => s + (o.waiterCommission ?? Math.round((((o.subtotal || 0) - (o.discount || 0)) * emp.commissionRate) / 100)), 0);
    // Cash physically with the rider = COD he collected (riderSettled).
    const unsettledCod = emp.role === 'rider'
      ? empOrders.filter(o => o.orderType === 'delivery' && o.riderSettled).reduce((s, o) => s + (o.paidAmount ?? o.totalAmount ?? 0), 0)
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

  settleRiderOrder(orderId: string, riderId?: string): RestaurantOrder | null {
    const orders = this.getOrders();
    const idx = orders.findIndex(o => o.id === orderId);
    if (idx < 0) return null;
    const cur = orders[idx];
    // Guards: never settle cancelled/unapproved orders, never double-settle.
    if (cur.status === 'cancelled' || cur.status === 'counter_review' || cur.riderSettled) return null;
    const rider = riderId ? this.getEmployeeById(riderId) : undefined;
    const updated: RestaurantOrder = {
      ...cur,
      riderId: rider ? rider.employeeId : cur.riderId,
      riderName: rider ? `${rider.name} (${rider.employeeId})` : cur.riderName,
      riderSettled: true,
      riderSettledAt: new Date().toISOString(),
      settledAt: cur.settledAt || new Date().toISOString(),
      paymentMethod: cur.paymentStatus === 'pending' ? 'cash' : cur.paymentMethod,
      paymentStatus: cur.paymentStatus === 'pending' ? 'paid' : cur.paymentStatus,
      status: cur.status === 'completed' ? cur.status : 'completed',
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

  deleteTable(id: string): { ok: boolean; error?: string } {
    const live = this.getOrders().some(o => o.tableId === id && o.status !== 'completed' && o.status !== 'cancelled');
    if (live) return { ok: false, error: 'Table has a live order — settle or void it first.' };
    const tables = this.getTables().filter(t => t.id !== id);
    this.setStorage('tables', tables);
    return { ok: true };
  }

  // Logged In Waiter Session
  getLoggedWaiter(): Employee | null {
    // Stale/deactivated waiter identities never persist across sessions.
    const curr = this.getCurrentUser();
    if (curr && (curr.role === 'waiter' || curr.role === 'captain')) {
      return curr;
    }
    const id = this.getStorage<string | null>('logged_waiter_id', null);
    if (!id) return null;
    const emp = this.getEmployeeById(id);
    if (!emp || !emp.isActive || (emp.role !== 'waiter' && emp.role !== 'captain')) {
      this.setStorage('logged_waiter_id', null);
      return null;
    }
    return emp;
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
          waiterName: undefined,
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

    // The order itself must move with the guests — settlement frees the table
    // by order.tableId, and KDS/receipts print order.tableNumber.
    if (to.currentOrderId) {
      const orders = this.getOrders();
      const order = orders.find(o => o.id === to.currentOrderId);
      if (order && order.status !== 'completed' && order.status !== 'cancelled') {
        order.tableId = to.id;
        order.tableNumber = to.tableNumber;
        this.setStorage('orders', orders);
        this.pushOrderToCloud(order);
        const kots = this.getKots().map(k => k.orderId === order.id ? { ...k, tableNumber: to.tableNumber } : k);
        this.setStorage('kots', kots);
      }
    }
    return true;
  }

  // Orders
  getOrders(): RestaurantOrder[] {
    return this.getStorage<RestaurantOrder[]>('orders', []);
  }

  /**
   * Claim the next value of a monotonic counter persisted in localStorage.
   * The claim is written with this tab's nonce and re-read: if another tab
   * overwrote it in the same instant, the loser recomputes from the
   * winner's value and claims the following number — two tabs can never
   * walk away with the same sequence. `floor` (max sequence visible in
   * stored records) is re-evaluated on every attempt so pre-counter data
   * and freshly pulled orders always floor the result.
   */
  private claimSeq(counterKey: string, floor: () => number): number {
    let candidate = Math.max(floor(), this.readPersistedSeq(counterKey)) + 1;
    if (typeof window === 'undefined') return candidate;
    for (let attempt = 0; attempt < 8; attempt++) {
      try {
        const claim = `${candidate}|${this.tabId}`;
        localStorage.setItem(counterKey, claim);
        if (localStorage.getItem(counterKey) === claim) return candidate;
        candidate = Math.max(floor(), this.readPersistedSeq(counterKey)) + 1;
      } catch {
        return candidate;
      }
    }
    return candidate;
  }

  private readPersistedSeq(counterKey: string): number {
    try {
      if (typeof window === 'undefined') return 0;
      const raw = String(localStorage.getItem(counterKey) || '');
      return Math.max(0, parseInt(raw.split('|')[0], 10) || 0);
    } catch { return 0; }
  }

  getNextKotNumber(): number {
    const counterKey = `${PREFIX}kot_seq`;
    const visibleFloor = () => Math.max(
      100,
      ...this.getKots().map(k => Number(k.kotNumber || 0)),
      ...this.getOrders().map(o => Number(o.kotNumber || 0))
    );
    return this.claimSeq(counterKey, visibleFloor);
  }

  nextOrderNumber(): string {
    const d = new Date();
    const day = `${d.getFullYear()}${String(d.getMonth()+1).padStart(2,'0')}${String(d.getDate()).padStart(2,'0')}`;
    const counterKey = `${PREFIX}ord_seq_${day}`;
    const floorFromOrders = () => nextOrderSeq(this.getOrders().map(o => String(o.orderNumber || '')), day, 0) - 1;
    let seq = this.claimSeq(counterKey, floorFromOrders);
    // Self-heal: never hand out a number an existing order already
    // carries (e.g. one that landed via cloud pull after the floor read).
    const taken = new Set(this.getOrders().map(o => String(o.orderNumber || '')));
    while (
      taken.has(`ORD-${day}-${String(seq).padStart(3, '0')}`) ||
      taken.has(`QR-${day}-${String(seq).padStart(3, '0')}`)
    ) {
      seq = this.claimSeq(counterKey, () => Math.max(floorFromOrders(), seq));
    }
    return `ORD-${day}-${String(seq).padStart(3, '0')}`;
  }

  private kotItemsOf(order: RestaurantOrder) {
    // Combo lines expand into their component dishes for the kitchen;
    // plain lines map 1:1 — expandCartItemForKot's non-combo output is the
    // same name/portion/variant/notes shape this helper always produced,
    // so every KOT site (create, approve, table-append) stays consistent.
    return order.items.flatMap(item => expandCartItemForKot(item));
  }

  createOrder(order: Omit<RestaurantOrder, 'id' | 'kotNumber' | 'timestamp'>): { order: RestaurantOrder; kot: KotTicket } {
    // Validation: an order with no items / bad quantities / negative prices
    // must never reach the kitchen, stock, or a folio.
    const cleanItems = (order.items || []).filter(i => i && i.menuItem && Number(i.qty) > 0);
    if (cleanItems.length === 0) {
      throw new Error('Order has no valid items.');
    }
    const settings = this.getSettings();
    const awaitingApproval = (order.status || 'kot_printed') === 'counter_review';
    const now = new Date().toISOString();

    // Table append: a second order for a table with a live order merges
    // into that order (new KOT batch) instead of hijacking the table and
    // orphaning the running bill.
    if (!awaitingApproval && order.orderType === 'dine_in' && order.tableId) {
      const open = this.getOrders().find(o => o.tableId === order.tableId && o.status !== 'completed' && o.status !== 'cancelled' && !o.settledAt);
      if (open) {
        return this.appendItemsToOrder(open.id, cleanItems, order);
      }
    }

    // Waiter attribution: only the explicitly assigned waiter earns
    // commission — never auto-assign the first waiter in the list.
    let waiterId = order.waiterId;
    let waiterName = order.waiterName;
    if (!waiterId && order.tableId) {
      const tbl = this.getTables().find(t => t.id === order.tableId);
      if (tbl?.waiterId) { waiterId = tbl.waiterId; waiterName = tbl.waiterName; }
    }
    if (waiterId) {
      const emp = this.getEmployeeById(waiterId);
      if (emp) waiterName = `${emp.name} (${emp.employeeId})`;
    }

    // Totals are recomputed from items — caller figures are never trusted.
    const bill = computeBill({
      subtotal: computeSubtotal(cleanItems),
      discount: order.discount || 0,
      gstRate: order.gstRateSnapshot ?? settings.gstRate,
      serviceChargeRate: order.serviceRateSnapshot ?? settings.serviceChargeRate,
      serviceApplies: order.orderType === 'dine_in',
      deliveryFee: order.deliveryFee || 0,
    });

    const nextKotNumber = this.getNextKotNumber();
    const newOrder: RestaurantOrder = {
      ...order,
      items: cleanItems,
      subtotal: bill.subtotal,
      discount: bill.discount,
      taxAmount: bill.taxAmount,
      serviceCharges: bill.serviceCharges,
      deliveryFee: bill.deliveryFee,
      totalAmount: bill.total,
      // createOrder is the SINGLE reservation point for order numbers:
      // caller-supplied numbers are never trusted (a stale tab could
      // re-issue one). A caller 'QR-' marker only selects the prefix.
      orderNumber: order.orderNumber && order.orderNumber.startsWith('QR-')
        ? this.nextOrderNumber().replace('ORD-', 'QR-')
        : this.nextOrderNumber(),
      id: `ord_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      kotNumber: nextKotNumber,
      timestamp: now,
      waiterId,
      waiterName,
      waiterCommission: 0, // finalized at settle on the discounted base
      status: order.status || 'kot_printed',
      gstRateSnapshot: order.gstRateSnapshot ?? settings.gstRate,
      serviceRateSnapshot: order.serviceRateSnapshot ?? settings.serviceChargeRate,
      stockDeducted: false,
    };

    this.setStorage('orders', [newOrder, ...this.getOrders()]);
    this.pushOrderToCloud(newOrder);

    if (!awaitingApproval) {
      this.deductRecipeInventoryForOrder(newOrder);
      newOrder.stockDeducted = true;
      this.setStorage('orders', this.getOrders().map(o => o.id === newOrder.id ? newOrder : o));
      if (newOrder.orderType === 'dine_in' && newOrder.tableId) {
        this.updateTableStatus(newOrder.tableId, 'occupied', newOrder.id, newOrder.waiterName, undefined, newOrder.waiterId);
      }
    }

    const kotTicket: KotTicket = {
      id: `kot_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      kotNumber: nextKotNumber,
      orderId: newOrder.id,
      orderType: newOrder.orderType,
      tableNumber: newOrder.tableNumber,
      roomNumber: newOrder.roomNumber,
      waiterName: newOrder.waiterName,
      timestamp: now,
      items: this.kotItemsOf(newOrder)
    };

    if (!awaitingApproval) {
      this.setStorage('kots', [kotTicket, ...this.getKots()]);
    }

    // Room-service folio charges post ONLY at settle with room_folio tender
    // (posting at creation double-charged cash-paid orders at checkout).
    return { order: newOrder, kot: kotTicket };
  }

  appendItemsToOrder(orderId: string, items: CartItem[], src?: Partial<RestaurantOrder>): { order: RestaurantOrder; kot: KotTicket } {
    const orders = this.getOrders();
    const order = orders.find(o => o.id === orderId);
    if (!order) throw new Error('Order not found.');
    const now = new Date().toISOString();
    const batchOrder: RestaurantOrder = { ...order, items };
    order.items = [...order.items, ...items];
    if (src?.discount !== undefined) order.discount = src.discount;
    const settings = this.getSettings();
    const bill = computeBill({
      subtotal: computeSubtotal(order.items),
      discount: order.discount || 0,
      gstRate: order.gstRateSnapshot ?? settings.gstRate,
      serviceChargeRate: order.serviceRateSnapshot ?? settings.serviceChargeRate,
      serviceApplies: order.orderType === 'dine_in',
      deliveryFee: order.deliveryFee || 0,
    });
    order.subtotal = bill.subtotal; order.discount = bill.discount;
    order.taxAmount = bill.taxAmount; order.serviceCharges = bill.serviceCharges;
    order.totalAmount = bill.total;
    this.deductRecipeInventoryForOrder(batchOrder);
    order.stockDeducted = true;
    order.stockDeductions = [...(order.stockDeductions || []), ...(batchOrder.stockDeductions || [])];
    const nextKotNumber = this.getNextKotNumber();
    order.kotNumber = nextKotNumber;
    const kotTicket: KotTicket = {
      id: `kot_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      kotNumber: nextKotNumber,
      orderId: order.id,
      orderType: order.orderType,
      tableNumber: order.tableNumber,
      roomNumber: order.roomNumber,
      waiterName: order.waiterName,
      timestamp: now,
      items: this.kotItemsOf(batchOrder)
    };
    this.setStorage('orders', orders);
    this.setStorage('kots', [kotTicket, ...this.getKots()]);
    this.pushOrderToCloud(order);
    return { order, kot: kotTicket };
  }

  updateOrderStatus(orderId: string, status: OrderStatus): RestaurantOrder | null {
    const orders = this.getOrders();
    const order = orders.find(o => o.id === orderId);
    if (!order) return null;

    const prevStatus = order.status;
    // Transition guards: cancelled is terminal; settled/completed orders
    // cannot re-enter the kitchen flow; counter_review moves only via
    // approveWaiterOrder / cancel.
    if (prevStatus === 'cancelled') return null;
    if (prevStatus === 'counter_review' && status !== 'cancelled') return null;
    if (status === 'preparing' && (order.settledAt || prevStatus === 'completed')) return null;
    if (status === 'cancelled' && order.settledAt) return null;
    const now = new Date().toISOString();
    order.status = status;

    if (status === 'preparing') {
      if (!order.prepStartedAt || prevStatus === 'served' || prevStatus === 'ready') order.prepStartedAt = now;
      order.readyAt = undefined; order.servedAt = undefined;
    } else if (status === 'ready') {
      order.readyAt = now;
    } else if (status === 'served') {
      order.servedAt = now;
    } else if (status === 'completed') {
      if (order.tableId && (order.paymentStatus === 'paid' || order.paymentStatus === 'charged_to_room')) {
        const hasOtherOpen = orders.some(o => o.id !== order.id && o.tableId === order.tableId && o.status !== 'completed' && o.status !== 'cancelled' && !o.settledAt);
        if (!hasOtherOpen) this.updateTableStatus(order.tableId, 'vacant');
      }
    } else if (status === 'cancelled') {
      if (order.stockDeducted) {
        this.restoreRecipeInventoryForOrder(order);
        order.stockDeducted = false;
      }
      // Reverse any folio post for this order (food never made, never billed).
      const folios = this.getRoomFolios();
      if (folios.some(f => f.referenceId === order.id)) {
        this.setStorage('room_folios', folios.filter(f => f.referenceId !== order.id));
      }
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
    paymentMethod: 'cash' | 'card' | 'online' | 'room_folio' | 'split' | 'khata',
    splitPayments?: RestaurantOrder['splitPayments'],
    keepKitchenStatus?: boolean,
    opts?: { amount?: number; tendered?: number; khataParty?: string; khataPhone?: string }
  ): RestaurantOrder | null {
    const orders = this.getOrders();
    const order = orders.find(o => o.id === orderId);
    if (!order) return null;

    // Guards: a cancelled or already-settled order can never settle again
    // (no double revenue, no double loyalty, no re-freeing tables).
    if (order.status === 'cancelled' || order.settledAt) return null;
    // Legacy orders settled before settledAt existed: paid + completed = settled.
    if (order.paymentStatus !== 'pending' && order.status === 'completed') return null;

    // Round 14: recompute the bill from the order's items (all KOTs) so the
    // recorded sale always equals what the settle modal showed — a stale
    // stored totalAmount can never under/over-record revenue.
    {
      const settings = this.getSettings();
      const recomputed = computeBill({
        subtotal: computeSubtotal(order.items || []),
        discount: order.discount || 0,
        gstRate: order.gstRateSnapshot ?? settings.gstRate,
        serviceChargeRate: order.serviceRateSnapshot ?? settings.serviceChargeRate,
        serviceApplies: order.orderType === 'dine_in',
        deliveryFee: order.deliveryFee || 0,
      });
      order.subtotal = recomputed.subtotal;
      order.discount = recomputed.discount;
      order.taxAmount = recomputed.taxAmount;
      order.serviceCharges = recomputed.serviceCharges;
      order.totalAmount = recomputed.total;
    }

    // Split tender must equal the remaining balance exactly. Excess is
    // change to hand back, never revenue to record.
    const alreadyPaid = Number(order.paidAmount || 0);
    const remaining = Math.max(0, order.totalAmount - alreadyPaid);
    if (paymentMethod === 'split') {
      const sp = splitPayments || {};
      const parts = [sp.cash || 0, sp.card || 0, sp.online || 0, sp.room_folio || 0];
      if (parts.some(p => p < 0)) return null;
      const splitSum = parts.reduce((s, p) => s + p, 0);
      if (splitSum !== remaining) return null;
      if ((sp.room_folio || 0) > 0 && !this.getGuests().find(g => g.roomNumber === order.roomNumber && g.status === 'checked_in')) return null;
    }

    // Room-folio settlement must land on a real checked-in guest's folio.
    let folioGuest: HotelGuest | undefined;
    if (paymentMethod === 'room_folio' || (paymentMethod === 'split' && (splitPayments?.room_folio || 0) > 0)) {
      folioGuest = this.getGuests().find(g => g.roomNumber === order.roomNumber && g.status === 'checked_in');
      if (!folioGuest) return null;
    }

    // Partial payment: record this tender; the order settles only when the
    // accumulated paid amount reaches the bill total.
    const tenderAmount = paymentMethod === 'split'
      ? remaining
      : Math.min(remaining, Math.max(0, Math.round(opts?.amount ?? remaining)));
    if (tenderAmount <= 0) return null;
    const tendered = opts?.tendered !== undefined ? Math.max(0, Math.round(opts.tendered)) : tenderAmount;
    const change = Math.max(0, tendered - tenderAmount);
    order.payments = [...(order.payments || []), { method: paymentMethod, amount: tenderAmount, at: new Date().toISOString(), tendered, change }];
    order.paidAmount = alreadyPaid + tenderAmount;
    order.changeReturned = (order.changeReturned || 0) + change;

    // Khata tender: the bill becomes a linked receivable; the order is paid.
    if (paymentMethod === 'khata') {
      const party = (opts?.khataParty || order.customerName || '').trim();
      if (!party) return null;
      this.saveKhataTransaction({
        id: `kht_ord_${order.id}`,
        type: 'receivable',
        partyName: party,
        phone: opts?.khataPhone || order.customerPhone || '',
        description: `POS Bill ${order.orderNumber}`,
        totalAmount: tenderAmount,
        paidAmount: 0,
        date: new Date().toISOString().split('T')[0],
        status: 'open',
        orderId: order.id,
      });
    }

    const fullyPaid = order.paidAmount >= order.totalAmount;
    if (!fullyPaid) {
      order.paymentStatus = 'partial';
      order.paymentMethod = paymentMethod;
      this.setStorage('orders', orders);
      this.pushOrderToCloud(order);
      return order;
    }

    // Commission finalized at settle on the discounted base.
    if (order.waiterId) {
      const emp = this.getEmployeeById(order.waiterId);
      if (emp) order.waiterCommission = Math.round(((order.subtotal - order.discount) * (emp.commissionRate || 0)) / 100);
    }

    order.paymentStatus = paymentMethod === 'room_folio' ? 'charged_to_room' : 'paid';
    order.paymentMethod = paymentMethod;
    order.settledAt = new Date().toISOString();
    if (splitPayments) {
      order.splitPayments = splitPayments;
    }
    if (!keepKitchenStatus) {
      order.status = 'completed';
    } else if (!order.status || order.status === 'booked' || order.status === 'counter_review') {
      order.status = 'kot_printed';
    }

    // Post the room-folio charge exactly once, for the folio-tendered part.
    const folioPart = paymentMethod === 'room_folio' ? order.totalAmount : (splitPayments?.room_folio || 0);
    if (folioPart > 0 && folioGuest) {
      const alreadyPosted = this.getRoomFolios().some(f => f.referenceId === order.id);
      if (!alreadyPosted) {
        this.addFolioItem({
          guestId: folioGuest.id,
          roomNumber: folioGuest.roomNumber,
          description: `Restaurant Bill (Order #${order.orderNumber})`,
          amount: folioPart,
          date: order.settledAt.split('T')[0],
          category: 'restaurant',
          referenceId: order.id,
        });
      }
    }
    // A cash/card/online settle must never leave a stale folio charge behind.
    if (folioPart === 0) {
      const folios = this.getRoomFolios();
      if (folios.some(f => f.referenceId === order.id)) {
        this.setStorage('room_folios', folios.filter(f => f.referenceId !== order.id));
      }
    }

    // Record Customer CRM & Loyalty Points (1 pt per 100 units) — once only.
    if (!order.loyaltyAwarded && (order.customerPhone || (order.customerName && order.customerName !== 'Walk-in Guest'))) {
      const cust = this.recordCustomerVisit({
        name: order.customerName || 'Guest',
        phone: order.customerPhone || '',
        address: order.deliveryAddress,
        spentAmount: order.totalAmount,
      });
      if (cust) {
        order.customerId = cust.id;
        order.loyaltyPointsEarned = Math.max(1, Math.floor(order.totalAmount / 100));
        order.loyaltyAwarded = true;
      }
    }

    this.setStorage('orders', orders);
    this.pushOrderToCloud(order);

    // Free the table only when completing AND no other open order uses it.
    if (!keepKitchenStatus && order.tableId) {
      const hasOtherOpen = orders.some(o => o.id !== order.id && o.tableId === order.tableId && o.status !== 'completed' && o.status !== 'cancelled' && !o.settledAt);
      if (!hasOtherOpen) this.updateTableStatus(order.tableId, 'vacant');
    }

    return order;
  }

  verifyManagerPin(pin: string): Employee | null {
    const clean = (pin || '').trim();
    if (!clean) return null;
    // Hash-only: no default manager PIN exists on any tenant, fresh or old.
    const mgrs = this.getEmployees().filter(e => e.isActive && (e.role === 'admin' || e.role === 'manager' || e.role === 'captain'));
    for (const emp of mgrs) {
      if (verifyCredential(clean, emp.pinHash) || verifyCredential(clean, emp.passwordHash)) return emp;
    }
    return null;
  }

  /**
   * An occupied table with no live order is a data-integrity error, not a
   * Rs 0 bill. Only a manager/admin PIN can clear it, and the clearance is
   * written to the void audit trail.
   */
  forceFreeOrphanedTable(tableId: string, managerPin: string): { ok: boolean; error?: string } {
    const approver = this.verifyManagerPin(managerPin);
    if (!approver) return { ok: false, error: 'Invalid Manager / Admin PIN' };
    const table = this.getTables().find(t => t.id === tableId);
    if (!table) return { ok: false, error: 'Table not found' };
    const liveOrder = this.getOrders().find(
      o => o.tableId === tableId && o.status !== 'completed' && o.status !== 'cancelled'
    );
    if (liveOrder) return { ok: false, error: 'Table has a live order — settle it instead.' };
    this.updateTableStatus(tableId, 'vacant');
    const audits = this.getVoidAudits();
    audits.unshift({
      id: `void_${Date.now()}`,
      orderId: table.currentOrderId || `orphan_${tableId}`,
      orderNumber: `TBL-${table.tableNumber}`,
      amount: 0,
      reason: 'Orphaned occupied table cleared by manager (no live order record)',
      approvedBy: `${approver.name} (${approver.employeeId})`,
      timestamp: new Date().toISOString(),
    });
    this.setStorage('void_audits', audits.slice(0, 200));
    return { ok: true };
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

    // Restore Recipe BOM raw ingredients (only if they were ever deducted)
    if (order.stockDeducted) {
      this.restoreRecipeInventoryForOrder(order);
      order.stockDeducted = false;
      this.setStorage('orders', orders);
    }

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

  /** Inline "+ Naya Customer" from POS: save (or reuse by phone) without a visit. */
  addCustomer(name: string, phone: string): CustomerRecord {
    const existing = phone.trim() ? this.findCustomerByPhone(phone) : undefined;
    if (existing) return existing;
    const created: CustomerRecord = {
      id: `cust_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      name: name.trim(),
      phone: phone.trim(),
      loyaltyPoints: 0,
      totalVisits: 0,
      totalSpent: 0,
      lastVisitAt: new Date().toISOString(),
    };
    const list = this.getCustomers();
    list.unshift(created);
    this.setStorage('customers', list);
    return created;
  }

  /** Owner-added expense categories (inline add from the expense form). */
  getCustomExpenseCategories(): { id: string; label: string }[] {
    return this.getStorage<{ id: string; label: string }[]>('expense_categories', []);
  }

  addCustomExpenseCategory(label: string): { id: string; label: string } {
    const clean = label.trim();
    const list = this.getCustomExpenseCategories();
    const found = list.find(c => c.label.toLowerCase() === clean.toLowerCase());
    if (found) return found;
    const created = { id: `custom_${clean.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${Date.now().toString(36)}`, label: clean };
    list.push(created);
    this.setStorage('expense_categories', list);
    return created;
  }

  /** Owner-added banquet halls (inline add from the booking form). */
  getCustomBanquetHalls(): string[] {
    return this.getStorage<string[]>('banquet_halls', []);
  }

  addCustomBanquetHall(name: string): string {
    const clean = name.trim();
    const list = this.getCustomBanquetHalls();
    if (!list.some(h => h.toLowerCase() === clean.toLowerCase())) {
      list.push(clean);
      this.setStorage('banquet_halls', list);
    }
    return clean;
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

  saveHotelRoom(room: HotelRoom): { ok: boolean; error?: string } {
    const rooms = this.getHotelRooms();
    const idx = rooms.findIndex(r => r.id === room.id);
    // Adding a room whose number already exists must never overwrite the
    // live room (an occupied room would silently reset to available).
    if (idx < 0 && rooms.some(r => r.roomNumber === room.roomNumber)) {
      return { ok: false, error: `Room ${room.roomNumber} already exists.` };
    }
    if (idx >= 0 && rooms.some(r => r.id !== room.id && r.roomNumber === room.roomNumber)) {
      return { ok: false, error: `Room number ${room.roomNumber} is already in use.` };
    }
    const next = idx >= 0 ? rooms.map((r, i) => (i === idx ? { ...room, currentGuestId: r.currentGuestId, status: r.currentGuestId ? r.status : room.status } : r)) : [...rooms, room];
    this.setStorage('hotel_rooms', next);
    return { ok: true };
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
    const rooms = this.getHotelRooms();
    const room = rooms.find(r => r.roomNumber === guestData.roomNumber);
    if (!room) throw new Error(`Room ${guestData.roomNumber} not found.`);
    if (room.status === 'occupied' || room.currentGuestId) throw new Error(`Room ${room.roomNumber} is already occupied.`);
    if (room.status === 'maintenance') throw new Error(`Room ${room.roomNumber} is under maintenance.`);
    if (!guestData.fullName || !guestData.fullName.trim()) throw new Error('Guest name is required.');
    if ((guestData.totalGuests || 1) > (room.capacity || 2)) throw new Error(`Room capacity is ${room.capacity || 2} guests.`);
    if ((guestData.advanceDeposit || 0) < 0) throw new Error('Advance cannot be negative.');
    const expectedDays = Math.max(1, Math.round((new Date(guestData.expectedCheckOutDate).getTime() - new Date(guestData.checkInDate).getTime()) / 86400000) || 1);

    const guests = this.getGuests();
    const newGuest: HotelGuest = {
      ...guestData,
      fullName: guestData.fullName.trim(),
      advanceDeposit: Math.max(0, Math.round(guestData.advanceDeposit || 0)),

      id: `gst_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      status: 'checked_in',
    };

    this.setStorage('hotel_guests', [newGuest, ...guests]);

    room.status = 'occupied';
    room.currentGuestId = newGuest.id;
    this.setStorage('hotel_rooms', rooms);

    const localDay = (dt: Date) => `${dt.getFullYear()}-${String(dt.getMonth()+1).padStart(2,'0')}-${String(dt.getDate()).padStart(2,'0')}`;
    this.addFolioItem({
      guestId: newGuest.id,
      roomNumber: room.roomNumber,
      description: `Room Rent (${room.type.toUpperCase()}) - Night 1`,
      amount: room.basePricePerNight,
      date: localDay(new Date()),
      category: 'room_rent'
    });

    return newGuest;
  }

  checkOutGuest(guestId: string, settlement?: { amount: number; method: string }): { ok: boolean; balance: number; refundDue: number; nights: number; error?: string } {
    const guests = this.getGuests();
    const guest = guests.find(g => g.id === guestId);
    if (!guest) return { ok: false, balance: 0, refundDue: 0, nights: 0, error: 'Guest not found.' };
    if (guest.status !== 'checked_in') return { ok: false, balance: 0, refundDue: 0, nights: 0, error: 'Guest is not checked in.' };

    const rooms = this.getHotelRooms();
    const room = rooms.find(r => r.roomNumber === guest.roomNumber);
    const localDay = (dt: Date) => `${dt.getFullYear()}-${String(dt.getMonth()+1).padStart(2,'0')}-${String(dt.getDate()).padStart(2,'0')}`;

    // Bill every night stayed: nights = elapsed calendar nights (min 1).
    const inDate = new Date(guest.checkInDate);
    const nights = Math.max(1, Math.round((new Date(localDay(new Date())).getTime() - new Date(localDay(inDate)).getTime()) / 86400000) || 1);
    const billedRent = this.getGuestFolio(guestId).filter(f => f.category === 'room_rent').reduce((s, f) => s + f.amount, 0);
    const rate = room?.basePricePerNight || 0;
    const rentDue = nights * rate;
    if (room && rentDue > billedRent) {
      this.addFolioItem({
        guestId,
        roomNumber: guest.roomNumber,
        description: `Room Rent (${room.type.toUpperCase()}) - ${nights - 1} additional night(s)`,
        amount: rentDue - billedRent,
        date: localDay(new Date()),
        category: 'room_rent'
      });
    }

    const folioTotal = this.getGuestFolio(guestId).reduce((s, f) => s + f.amount, 0);
    const balance = folioTotal - (guest.advanceDeposit || 0);
    const refundDue = balance < 0 ? -balance : 0;

    // Settlement is recorded with its real amount/method — never a Rs 0 stub.
    const collected = Math.max(0, Math.round(settlement?.amount ?? Math.max(0, balance)));
    if (balance > 0 && collected < balance) {
      return { ok: false, balance, refundDue, nights, error: `Balance Rs ${balance.toLocaleString()} must be collected (or charged) before checkout.` };
    }
    if (collected > 0) {
      this.addFolioItem({
        guestId,
        roomNumber: guest.roomNumber,
        description: `Final Settlement (${settlement?.method || 'cash'})`,
        amount: -collected,
        date: localDay(new Date()),
        category: 'settlement'
      });
    }
    if (refundDue > 0) {
      this.addFolioItem({
        guestId,
        roomNumber: guest.roomNumber,
        description: 'Advance Refund Due to Guest',
        amount: refundDue,
        date: localDay(new Date()),
        category: 'settlement'
      });
    }

    guest.status = 'checked_out';
    guest.actualCheckOutDate = new Date().toISOString().replace('T', ' ').slice(0, 16);
    guest.settlementAmount = collected;
    guest.settlementMethod = settlement?.method || 'cash';
    guest.refundDue = refundDue;
    guest.nightsStayed = nights;
    this.setStorage('hotel_guests', guests);

    if (room) {
      room.status = 'cleaning';
      room.currentGuestId = undefined;
      this.setStorage('hotel_rooms', rooms);
    }

    return { ok: true, balance: Math.max(0, balance - collected), refundDue, nights };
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
    if (!expense.title || !expense.title.trim()) return;
    if (!Number.isFinite(expense.amount) || expense.amount <= 0) return;
    expense = { ...expense, title: expense.title.trim(), amount: Math.round(expense.amount) };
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
    // Local calendar day (matches DashboardView localDayKey) — UTC
    // toISOString() shifted "today" near midnight in PKT.
    const localDayKey = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const today = localDayKey(new Date());
    const currentMonth = today.slice(0, 7);

    const todayExpenses = expenses
      .filter(e => e.date === today)
      .reduce((s, e) => s + (e.amount || 0), 0);

    const thisMonthExpenses = expenses
      .filter(e => e.date?.startsWith(currentMonth))
      .reduce((s, e) => s + (e.amount || 0), 0);

    // Category breakdown is scoped to the current month, not all-time.
    const categoryBreakdown: Record<string, number> = {};
    expenses.filter(e => e.date?.startsWith(currentMonth)).forEach(e => {
      categoryBreakdown[e.category] = (categoryBreakdown[e.category] || 0) + (e.amount || 0);
    });

    const orders = this.getOrders();
    // ONE sales definition everywhere: settled-day revenue (settledAt day,
    // falling back to timestamp for legacy settled orders).
    const paidTodayOrders = orders.filter(o => {
      if (o.status === 'cancelled') return false;
      const settled = Boolean(o.settledAt) || o.paymentStatus === 'paid' || o.paymentStatus === 'charged_to_room';
      if (!settled) return false;
      return localDayKey(new Date(o.settledAt || o.timestamp)) === today;
    });
    const todaySales = paidTodayOrders.reduce((s, o) => s + (o.totalAmount || 0), 0);
    // COGS: real recipe cost when a BOM exists, else stored costPrice.
    // Missing cost counts as 0 and is reported — never a fabricated 45%.
    const rawList = this.getRawMaterials();
    let missingCostItems = 0;
    const todayFoodCost = paidTodayOrders.reduce((sum, o) => {
      const orderCogs = (o.items || []).reduce((itSum, it) => {
        const boms = this.resolveCartItemBoms(it, rawList);
        if (boms && boms.length > 0) {
          const bomCost = boms.reduce((bs, bom) => {
            const raw = rawList.find(r => r.id === bom.rawMaterialId);
            return bs + bom.qtyRequired * (raw?.costPerUnit || 0);
          }, 0);
          return itSum + bomCost * portionMultiplier(it) * (it.qty || 1);
        }
        const unitCost = Number(it.menuItem?.costPrice) || 0;
        if (!unitCost) missingCostItems++;
        return itSum + unitCost * portionMultiplier(it) * (it.qty || 1);
      }, 0);
      return sum + orderCogs;
    }, 0);

    // Raw-material PURCHASES are inventory, not a daily cost: COGS already
    // charges food when sold, so purchase expenses are excluded from the
    // profit subtraction (no double-count on restock days).
    const PURCHASE_CATS = new Set(['raw_meat', 'vegetables', 'dairy_milk', 'groceries_spices']);
    const todayOperatingExpenses = expenses
      .filter(e => e.date === today && !PURCHASE_CATS.has(e.category))
      .reduce((s, e) => s + (e.amount || 0), 0);
    const netProfitToday = todaySales - Math.round(todayFoodCost) - todayOperatingExpenses;

    return {
      todayExpenses,
      thisMonthExpenses,
      categoryBreakdown,
      todaySales,
      todayFoodCost,
      netProfitToday,
      todayOperatingExpenses,
      missingCostItems,
      totalCount: expenses.filter(e => e.date === today).length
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

    if (order.status !== 'counter_review' && order.status !== 'booked') return null;
    // Reprice from the live menu — client-embedded prices never survive approval.
    const menu = this.getMenuItems();
    order.items = order.items.map(i => {
      const live = menu.find(m => m.id === i.menuItem.id);
      if (!live) return i;
      const variant = i.selectedVariant ? live.variants?.find(v => v.id === i.selectedVariant!.id) : undefined;
      return { ...i, menuItem: live, selectedVariant: variant || i.selectedVariant, unitPrice: undefined };
    });
    const settings0 = this.getSettings();
    const rebill = computeBill({
      subtotal: computeSubtotal(order.items),
      discount: order.discount || 0,
      gstRate: order.gstRateSnapshot ?? settings0.gstRate,
      serviceChargeRate: order.serviceRateSnapshot ?? settings0.serviceChargeRate,
      serviceApplies: order.orderType === 'dine_in',
      deliveryFee: order.deliveryFee || 0,
    });
    order.subtotal = rebill.subtotal; order.discount = rebill.discount;
    order.taxAmount = rebill.taxAmount; order.serviceCharges = rebill.serviceCharges;
    order.totalAmount = rebill.total;

    // Append to the table's live order instead of hijacking the table.
    if (order.tableId) {
      const open = orders.find(o => o.id !== order.id && o.tableId === order.tableId && o.status !== 'completed' && o.status !== 'cancelled' && !o.settledAt);
      if (open) {
        const merged = this.appendItemsToOrder(open.id, order.items);
        order.status = 'cancelled';
        order.voidReason = `Merged into ${open.orderNumber} on approval`;
        this.setStorage('orders', orders);
        return merged;
      }
    }

    order.status = 'kot_printed';
    order.prepStartedAt = new Date().toISOString();
    // Approval is the moment stock is consumed and the table is taken —
    // exactly once, however many times approval is tapped.
    if (!order.stockDeducted) {
      this.deductRecipeInventoryForOrder(order);
      order.stockDeducted = true;
    }
    this.setStorage('orders', orders);
    this.pushOrderToCloud(order);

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
        items: this.kotItemsOf(order)
      };
      this.setStorage('kots', [existingKot, ...kots]);
    }

    // Update table status if dine-in (preserve the real guest count)
    if (order.tableId) {
      const tbl = this.getTables().find(t => t.id === order.tableId);
      this.updateTableStatus(
        order.tableId,
        'occupied',
        order.id,
        order.waiterName,
        tbl?.guestCount,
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

  deleteRawMaterial(id: string): { ok: boolean; error?: string } {
    const usedBy = this.getMenuItems().filter(m => (m.recipeBOM || []).some(b => b.rawMaterialId === id));
    if (usedBy.length > 0) {
      return { ok: false, error: `Used in recipes: ${usedBy.map(m => m.name).join(', ')}. Remove it from those recipes first.` };
    }
    const list = this.getRawMaterials().filter(r => r.id !== id);
    this.setStorage('raw_materials', list);
    return { ok: true };
  }

  restockRawMaterial(id: string, qtyToAdd: number, costPerUnit?: number, opts?: { onCredit?: boolean; supplier?: string }): void {
    if (!qtyToAdd || qtyToAdd <= 0) return;
    const list = this.getRawMaterials();
    const item = list.find(r => r.id === id);
    if (item) {
      const oldStock = item.currentStock || 0;
      const oldCost = item.costPerUnit || 0;
      const newCost = costPerUnit !== undefined && costPerUnit >= 0 ? costPerUnit : oldCost;
      // Weighted-average cost: old stock is never silently revalued.
      const totalQty = oldStock + qtyToAdd;
      item.costPerUnit = totalQty > 0 ? Math.round(((oldStock * oldCost + qtyToAdd * newCost) / totalQty) * 100) / 100 : newCost;
      item.currentStock = Math.round(totalQty * 100) / 100;
      const ld = new Date();
      const todayStr = `${ld.getFullYear()}-${String(ld.getMonth()+1).padStart(2,'0')}-${String(ld.getDate()).padStart(2,'0')}`;
      item.lastRestockedAt = todayStr;
      this.setStorage('raw_materials', list);

      const totalPurchase = Math.round(qtyToAdd * newCost);
      const expCat: ExpenseItem['category'] =
        item.category === 'poultry_meat' ? 'raw_meat'
        : item.category === 'vegetables' ? 'vegetables'
        : item.category === 'dairy' ? 'dairy_milk'
        : 'groceries_spices';
      if (opts?.onCredit) {
        // Credit purchase: a payable is created; the expense is recorded
        // ONCE, when the payable is actually paid (khata payment path).
        if (totalPurchase > 0) {
          this.saveKhataTransaction({
            id: `kht_restock_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
            type: 'payable',
            partyName: item.supplier || 'Mandi / Wholesale Supplier',
            description: `Stock Purchase (Credit): ${item.name} (+${qtyToAdd} ${item.unit})`,
            totalAmount: totalPurchase,
            paidAmount: 0,
            date: todayStr,
            status: 'open',
          });
        }
      } else if (totalPurchase > 0) {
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

  adjustRawStock(id: string, delta: number, reason: string): { ok: boolean; error?: string } {
    const list = this.getRawMaterials();
    const item = list.find(r => r.id === id);
    if (!item) return { ok: false, error: 'Material not found.' };
    if (!delta || !Number.isFinite(delta)) return { ok: false, error: 'Enter a non-zero adjustment.' };
    if (!reason || !reason.trim()) return { ok: false, error: 'A reason is required for stock adjustments.' };
    const next = Math.round((item.currentStock + delta) * 100) / 100;
    if (next < 0) return { ok: false, error: 'Adjustment would make stock negative.' };
    item.currentStock = next;
    this.setStorage('raw_materials', list);
    if (delta < 0) {
      const loss = Math.round(Math.abs(delta) * (item.costPerUnit || 0));
      if (loss > 0) {
        const ld = new Date();
        this.saveExpense({
          id: `exp_writeoff_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          title: `Stock Write-off: ${item.name} (${delta} ${item.unit})`,
          category: 'groceries_spices',
          amount: loss,
          paymentMethod: 'cash',
          paidTo: 'Inventory',
          date: `${ld.getFullYear()}-${String(ld.getMonth()+1).padStart(2,'0')}-${String(ld.getDate()).padStart(2,'0')}`,
          time: new Date().toTimeString().slice(0, 5),
          notes: `Write-off: ${reason.trim()}`,
        });
      }
    }
    return { ok: true };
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

  private convertUnitQty(qty: number, fromUnit: string, toUnit: string): number {
    const f = (fromUnit || '').toLowerCase().trim();
    const t = (toUnit || '').toLowerCase().trim();
    if (!f || !t || f === t) return qty;
    const table: Record<string, Record<string, number>> = {
      g: { kg: 0.001 }, kg: { g: 1000 },
      ml: { l: 0.001, liter: 0.001, litre: 0.001 }, l: { ml: 1000 }, liter: { ml: 1000 }, litre: { ml: 1000 },
      pcs: { dozen: 1 / 12 }, dozen: { pcs: 12 },
    };
    const factor = table[f]?.[t];
    return factor !== undefined ? qty * factor : qty;
  }

  deductRecipeInventoryForOrder(order: RestaurantOrder): { shortfalls: { name: string; needed: number; available: number }[] } {
    const rawList = this.getRawMaterials();
    let changed = false;
    const actual: { rawMaterialId: string; qty: number }[] = [];
    const shortfalls: { name: string; needed: number; available: number }[] = [];

    order.items.forEach(cartItem => {
      const boms = this.resolveCartItemBoms(cartItem, rawList);
      if (boms && boms.length > 0) {
        const portionMult = portionMultiplier(cartItem);
        boms.forEach(bom => {
          const raw = rawList.find(r => r.id === bom.rawMaterialId);
          if (raw) {
            const needed = this.convertUnitQty(bom.qtyRequired, bom.unit, raw.unit) * portionMult * cartItem.qty;
            const deducted = Math.min(raw.currentStock, needed);
            if (deducted < needed) shortfalls.push({ name: raw.name, needed: Math.round(needed * 100) / 100, available: raw.currentStock });
            raw.currentStock = Math.round((raw.currentStock - deducted) * 100) / 100;
            if (deducted > 0) actual.push({ rawMaterialId: raw.id, qty: Math.round(deducted * 100) / 100 });
            changed = true;
          }
        });
      }
    });

    // Record ACTUAL deductions so a cancel/void restores exactly what was
    // taken — never inventing stock that was never there.
    order.stockDeductions = [...(order.stockDeductions || []), ...actual];
    if (changed) {
      this.setStorage('raw_materials', rawList);
    }
    return { shortfalls };
  }

  restoreRecipeInventoryForOrder(order: RestaurantOrder): void {
    const rawList = this.getRawMaterials();
    let changed = false;
    const actual = order.stockDeductions || [];
    if (actual.length > 0) {
      actual.forEach(ded => {
        const raw = rawList.find(r => r.id === ded.rawMaterialId);
        if (raw) {
          raw.currentStock = Math.round((raw.currentStock + ded.qty) * 100) / 100;
          changed = true;
        }
      });
      order.stockDeductions = [];
    } else {
      // Legacy orders without recorded deductions: restore by BOM, capped
      // at what the BOM asks (same as before, only for old records).
      order.items.forEach(cartItem => {
        const boms = this.resolveCartItemBoms(cartItem, rawList);
        if (boms && boms.length > 0) {
          const portionMult = portionMultiplier(cartItem);
          boms.forEach(bom => {
            const raw = rawList.find(r => r.id === bom.rawMaterialId);
            if (raw) {
              raw.currentStock = Math.round((raw.currentStock + this.convertUnitQty(bom.qtyRequired, bom.unit, raw.unit) * portionMult * cartItem.qty) * 100) / 100;
              changed = true;
            }
          });
        }
      });
    }
    if (changed) {
      this.setStorage('raw_materials', rawList);
    }
  }

  // --- Banquet & Event Bookings ---
  getBanquetBookings(): BanquetBooking[] {
    return this.getStorage<BanquetBooking[]>('banquet_bookings', INITIAL_BANQUET_BOOKINGS);
  }

  nextBanquetNumber(): string {
    const nums = this.getBanquetBookings().map(b => Number(String(b.bookingNumber || '').replace(/\D/g, '')) || 0);
    return `BQ-${1000 + Math.max(0, ...nums.map(n => n - 1000)) + 1}`;
  }

  saveBanquetBooking(booking: BanquetBooking): { ok: boolean; error?: string } {
    const list = this.getBanquetBookings();
    const guests = Math.round(Number(booking.guestCount) || 0);
    const rate = Math.round(Number(booking.perHeadRate) || 0);
    if (guests < 1) return { ok: false, error: 'Guest count must be at least 1.' };
    if (rate < 0) return { ok: false, error: 'Per-head rate cannot be negative.' };
    const total = guests * rate;
    const advance = Math.round(Number(booking.advancePaid) || 0);
    if (advance < 0) return { ok: false, error: 'Advance cannot be negative.' };
    if (advance > total) return { ok: false, error: 'Advance cannot exceed the total amount.' };
    if (!booking.eventDate) return { ok: false, error: 'Event date is required.' };

    const isEdit = list.some(b => b.id === booking.id);
    // Double-booking guard: same hall + date with overlapping slot
    // (full_day overlaps lunch and dinner) is rejected.
    const overlaps = (a: string, b: string) => a === 'full_day' || b === 'full_day' || a === b;
    const conflict = list.find(b =>
      b.id !== booking.id &&
      b.status !== 'cancelled' &&
      b.hallName === booking.hallName &&
      b.eventDate === booking.eventDate &&
      overlaps(b.timeSlot, booking.timeSlot)
    );
    if (conflict && booking.status !== 'cancelled') {
      return { ok: false, error: `${booking.hallName} is already booked on ${booking.eventDate} (${conflict.timeSlot}, ${conflict.bookingNumber}).` };
    }

    const normalized: BanquetBooking = {
      ...booking,
      guestCount: guests,
      perHeadRate: rate,
      totalAmount: total,
      advancePaid: advance,
      remainingDue: Math.max(0, total - advance),
      bookingNumber: isEdit ? booking.bookingNumber : (list.some(b => b.bookingNumber === booking.bookingNumber) ? this.nextBanquetNumber() : booking.bookingNumber),
    };
    const idx = list.findIndex(b => b.id === normalized.id);
    const next = idx >= 0 ? list.map((b, i) => (i === idx ? normalized : b)) : [normalized, ...list];
    this.setStorage('banquet_bookings', next);
    return { ok: true };
  }

  cancelBanquetBooking(id: string, refundAmount: number): { ok: boolean; error?: string } {
    const list = this.getBanquetBookings();
    const b = list.find(x => x.id === id);
    if (!b) return { ok: false, error: 'Booking not found.' };
    if (b.status === 'cancelled') return { ok: false, error: 'Booking is already cancelled.' };
    const refund = Math.max(0, Math.min(Math.round(refundAmount || 0), b.advancePaid || 0));
    b.status = 'cancelled';
    b.refundAmount = refund;
    b.forfeitedAmount = Math.max(0, (b.advancePaid || 0) - refund);
    b.cancelledAt = new Date().toISOString();
    b.remainingDue = 0;
    this.setStorage('banquet_bookings', list);
    return { ok: true };
  }

  recordBanquetPayment(id: string, amount: number, method: string): { ok: boolean; error?: string } {
    const list = this.getBanquetBookings();
    const b = list.find(x => x.id === id);
    if (!b) return { ok: false, error: 'Booking not found.' };
    if (b.status === 'cancelled') return { ok: false, error: 'Cancelled booking cannot take payments.' };
    const amt = Math.round(Number(amount) || 0);
    if (amt <= 0) return { ok: false, error: 'Enter a valid amount.' };
    if ((b.advancePaid || 0) + amt > b.totalAmount) return { ok: false, error: 'Payment exceeds the remaining due.' };
    b.advancePaid = (b.advancePaid || 0) + amt;
    b.remainingDue = Math.max(0, b.totalAmount - b.advancePaid);
    b.payments = [...(b.payments || []), { id: `bp_${Date.now()}`, amount: amt, method, at: new Date().toISOString() }];
    this.setStorage('banquet_bookings', list);
    return { ok: true };
  }

  deleteBanquetBooking(id: string): void {
    const list = this.getBanquetBookings().filter(b => b.id !== id);
    this.setStorage('banquet_bookings', list);
  }

  // --- Khata / Ledger Accounts (Receivables & Mandi Vendors Payables) ---
  // --- Advanced Ops: Reservations / Waitlist ---
  getReservations(): TableReservation[] {
    return this.getStorage<TableReservation[]>('reservations', []);
  }

  saveReservation(res: TableReservation): { ok: boolean; conflicts: TableReservation[] } {
    const list = this.getReservations();
    const conflicts = reservationConflicts(res, list);
    if (conflicts.length > 0 && (res.status === 'confirmed' || res.status === 'seated')) {
      return { ok: false, conflicts };
    }
    const idx = list.findIndex(r => r.id === res.id);
    const next = idx >= 0 ? list.map((r, i) => (i === idx ? res : r)) : [res, ...list];
    this.setStorage('reservations', next);
    return { ok: true, conflicts: [] };
  }

  deleteReservation(id: string): void {
    this.setStorage('reservations', this.getReservations().filter(r => r.id !== id));
  }

  /** Seat a reservation: mark seated and occupy its table (POS opens next). */
  seatReservation(id: string, tableId: string): TableReservation | null {
    const list = this.getReservations();
    const res = list.find(r => r.id === id);
    if (!res) return null;
    const table = this.getTables().find(t => t.id === tableId);
    if (!table) return null;
    const seated: TableReservation = {
      ...res, status: 'seated', tableId, tableNumber: table.tableNumber,
      seatedAt: new Date().toISOString(),
    };
    const saved = this.saveReservation(seated);
    if (!saved.ok) return null;
    this.updateTableStatus(tableId, 'occupied', undefined, undefined, seated.partySize, undefined);
    return seated;
  }

  // --- Advanced Ops: Combo / Deal builder ---
  getCombos(): ComboDeal[] {
    return this.getStorage<ComboDeal[]>('combos', []);
  }

  saveCombo(combo: ComboDeal): void {
    const list = this.getCombos();
    const idx = list.findIndex(c => c.id === combo.id);
    const next = idx >= 0 ? list.map((c, i) => (i === idx ? combo : c)) : [combo, ...list];
    this.setStorage('combos', next);
  }

  deleteCombo(id: string): void {
    this.setStorage('combos', this.getCombos().filter(c => c.id !== id));
  }

  // --- Advanced Ops: Wastage log ---
  getWastageLog(): WastageEntry[] {
    return this.getStorage<WastageEntry[]>('wastage_log', []);
  }

  /** Log wastage; raw-material entries deduct stock immediately. */
  addWastage(entry: Omit<WastageEntry, 'id' | 'totalCost' | 'createdAt' | 'stockDeducted' | 'stockDeductedQty'>): WastageEntry {
    const full: WastageEntry = {
      ...entry,
      id: `wst_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      totalCost: wastageLineCost(entry.qty, entry.unitCost),
      createdAt: new Date().toISOString(),
      stockDeducted: false,
    };
    if (full.rawMaterialId && full.qty > 0) {
      const mats = this.getRawMaterials();
      const idx = mats.findIndex(m => m.id === full.rawMaterialId);
      if (idx >= 0) {
        // Record the ACTUAL qty taken (stock may cover only part of the
        // wastage) so a delete restores exactly that — never invents stock.
        const deducted = Math.min(Math.max(0, mats[idx].currentStock), full.qty);
        mats[idx] = { ...mats[idx], currentStock: Math.round((mats[idx].currentStock - deducted) * 100) / 100 };
        this.setStorage('raw_materials', mats);
        full.stockDeducted = deducted > 0;
        full.stockDeductedQty = Math.round(deducted * 100) / 100;
      }
    }
    this.setStorage('wastage_log', [full, ...this.getWastageLog()]);
    return full;
  }

  /** Delete a wastage entry; stock deducted for it is restored. */
  deleteWastage(id: string): void {
    const entry = this.getWastageLog().find(w => w.id === id);
    if (entry?.stockDeducted && entry.rawMaterialId) {
      const mats = this.getRawMaterials();
      const idx = mats.findIndex(m => m.id === entry.rawMaterialId);
      if (idx >= 0) {
        // Legacy entries (pre stockDeductedQty) deducted the full qty.
        const restoreQty = entry.stockDeductedQty ?? entry.qty;
        mats[idx] = { ...mats[idx], currentStock: Math.round((mats[idx].currentStock + restoreQty) * 100) / 100 };
        this.setStorage('raw_materials', mats);
      }
    }
    this.setStorage('wastage_log', this.getWastageLog().filter(w => w.id !== id));
  }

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

  recordBatchCooking(log: BatchCookingLog, opts?: { allowShortfall?: boolean }): BatchCookingLog {
    // Merge duplicate ingredient rows; waste is deducted and costed;
    // negative actuals are rejected; insufficient stock blocks the post
    // unless explicitly overridden.
    const merged = new Map<string, { rawMaterialId: string; plannedQty: number; actualQty: number }>();
    for (const u of log.ingredientsUsed || []) {
      if (u.actualQty < 0) throw new Error('Actual quantity cannot be negative.');
      const prev = merged.get(u.rawMaterialId);
      if (prev) { prev.plannedQty += u.plannedQty || 0; prev.actualQty += u.actualQty || 0; }
      else merged.set(u.rawMaterialId, { ...u });
    }
    const ingredients = [...merged.values()];
    const waste = Math.max(0, Number((log as any).wasteQty) || 0);
    const mats = this.getRawMaterials();
    for (const u of ingredients) {
      const m = mats.find(x => x.id === u.rawMaterialId);
      if (m && u.actualQty > m.currentStock && !opts?.allowShortfall && !(log as any).allowShortfall) {
        throw new Error(`Insufficient stock for ${m.name}: need ${u.actualQty}, have ${m.currentStock}.`);
      }
    }
    const updatedMats = mats.map(m => {
      const used = ingredients.find(u => u.rawMaterialId === m.id);
      if (!used || used.actualQty <= 0) return m;
      return { ...m, currentStock: Math.max(0, Number((m.currentStock - used.actualQty).toFixed(3))) };
    });
    const totalCost = ingredients.reduce((s, u) => {
      const m = mats.find(x => x.id === u.rawMaterialId);
      return s + u.actualQty * (m?.costPerUnit || 0);
    }, 0);
    const goodQty = Math.max(1, (log.batchQty || 1) - waste);
    const finalLog: BatchCookingLog = {
      ...log,
      ingredientsUsed: ingredients as any,
      actualCost: Math.round(totalCost),
      costPerPortion: Math.round((totalCost / goodQty) * 100) / 100,
    } as BatchCookingLog;
    this.setStorage('raw_materials', updatedMats);
    const logs = this.getBatchLogs();
    this.setStorage('batch_logs', [finalLog, ...logs]);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('restaurant_data_updated'));
    }
    return finalLog;
  }

  reverseBatchCooking(logId: string): { ok: boolean; error?: string } {
    const logs = this.getBatchLogs();
    const log = logs.find(l => l.id === logId);
    if (!log) return { ok: false, error: 'Batch log not found.' };
    const mats = this.getRawMaterials();
    const updated = mats.map(m => {
      const used = (log.ingredientsUsed || []).find(u => u.rawMaterialId === m.id);
      if (!used || used.actualQty <= 0) return m;
      return { ...m, currentStock: Number((m.currentStock + used.actualQty).toFixed(3)) };
    });
    this.setStorage('raw_materials', updated);
    this.setStorage('batch_logs', logs.filter(l => l.id !== logId));
    return { ok: true };
  }

  saveKhataTransaction(entry: KhataTransaction): { ok: boolean; error?: string } {
    if (!entry.partyName || !entry.partyName.trim()) return { ok: false, error: 'Party name is required.' };
    if (!Number.isFinite(entry.totalAmount) || entry.totalAmount <= 0) return { ok: false, error: 'Total amount must be greater than 0.' };
    const paid = Math.min(Math.max(0, Math.round(entry.paidAmount || 0)), Math.round(entry.totalAmount));
    const normalized: KhataTransaction = {
      ...entry,
      partyName: entry.partyName.trim(),
      totalAmount: Math.round(entry.totalAmount),
      paidAmount: paid,
      status: paid >= Math.round(entry.totalAmount) ? 'settled' : 'open',
    };
    const list = this.getKhataTransactions();
    const idx = list.findIndex(k => k.id === normalized.id);
    const next = idx >= 0 ? list.map((k, i) => (i === idx ? normalized : k)) : [normalized, ...list];
    this.setStorage('khata_ledger', next);
    return { ok: true };
  }

  deleteKhataTransaction(id: string): { ok: boolean; error?: string } {
    const list = this.getKhataTransactions();
    if (!list.some(k => k.id === id)) return { ok: false, error: 'Entry not found.' };
    this.setStorage('khata_ledger', list.filter(k => k.id !== id));
    return { ok: true };
  }

  reverseKhataPayment(id: string, paymentId: string): { ok: boolean; error?: string } {
    const list = this.getKhataTransactions();
    const k = list.find(x => x.id === id);
    if (!k) return { ok: false, error: 'Entry not found.' };
    const pay = (k.payments || []).find(p => p.id === paymentId);
    if (!pay) return { ok: false, error: 'Payment not found.' };
    k.payments = (k.payments || []).filter(p => p.id !== paymentId);
    k.paidAmount = Math.max(0, (k.paidAmount || 0) - pay.amount);
    k.advanceBalance = Math.max(0, (k.advanceBalance || 0) - Number((pay as { advance?: number }).advance || 0));
    k.status = k.paidAmount >= k.totalAmount ? 'settled' : 'open';
    this.setStorage('khata_ledger', list);
    return { ok: true };
  }

  recordKhataPayment(
    id: string,
    payAmount: number,
    method: 'cash' | 'card' | 'online' = 'cash',
    proof?: { name: string; dataUrl: string }
  ): { ok: boolean; applied: number; advance: number; error?: string } {
    if (!payAmount || payAmount <= 0) return { ok: false, applied: 0, advance: 0, error: 'Enter a valid amount.' };
    const list = this.getKhataTransactions();
    const target = list.find(k => k.id === id);
    if (!target) return { ok: false, applied: 0, advance: 0, error: 'Khata entry not found.' };
    const remaining = Math.max(0, target.totalAmount - Number(target.paidAmount || 0));
    const applied = Math.min(remaining, Math.round(payAmount));
    const advance = Math.max(0, Math.round(payAmount) - applied);
    const paymentId = `kp_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
    const next = list.map((k) => {
      if (k.id !== id) return k;
      const newPaid = Number(k.paidAmount || 0) + applied;
      const proofs = proof && proof.dataUrl
        ? [...(k.proofs || []), { id: `prf_${Date.now()}`, name: proof.name || 'proof.jpg', dataUrl: proof.dataUrl, at: new Date().toISOString(), amount: applied }]
        : k.proofs;
      return {
        ...k,
        paidAmount: newPaid,
        advanceBalance: (k.advanceBalance || 0) + advance,
        // `advance` records the overpayment part of this tender so drawer
        // cash (Rokar) can count cash actually received, and reversal can
        // unwind the advance balance too.
        payments: [...(k.payments || []), { id: paymentId, amount: applied, method, at: new Date().toISOString(), advance }],
        status: (newPaid >= k.totalAmount ? 'settled' : 'open') as 'settled' | 'open',
        paymentMethod: method,
        proofs,
      };
    });
    this.setStorage('khata_ledger', next);
    return { ok: true, applied, advance };
  }

  // --- Table Bill Splitting & Table Merging ---
  splitBillEqual(orderId: string, splitWays: number): { parts: number[]; splitAmount: number; receiptNumbers: string[] } | null {
    const orders = this.getOrders();
    const order = orders.find(o => o.id === orderId);
    if (!order || splitWays <= 1) return null;
    const settings = this.getSettings();
    const bill = computeBill({
      subtotal: computeSubtotal(order.items || []),
      discount: order.discount || 0,
      gstRate: order.gstRateSnapshot ?? settings.gstRate,
      serviceChargeRate: order.serviceRateSnapshot ?? settings.serviceChargeRate,
      serviceApplies: order.orderType === 'dine_in',
      deliveryFee: order.deliveryFee || 0,
    });
    const remaining = Math.max(0, bill.total - Number(order.paidAmount || 0));
    // Exact split: floor parts, remainder lands on the last part — the
    // parts always sum to the bill, never over-collect.
    const base = Math.floor(remaining / splitWays);
    const parts = Array.from({ length: splitWays }, (_, i) => (i === splitWays - 1 ? remaining - base * (splitWays - 1) : base));
    const receiptNumbers = parts.map((_, i) => `${order.orderNumber}-SPLIT-${i + 1}/${splitWays}`);
    return { parts, splitAmount: parts[0], receiptNumbers };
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
    // Recompute from the merged items + combined discount so the receipt
    // invariant (subtotal - discount + tax + service = total) survives the merge.
    const settings = this.getSettings();
    const mergedBill = computeBill({
      subtotal: computeSubtotal(tgtOrder.items),
      discount: (tgtOrder.discount || 0) + (srcOrder.discount || 0),
      gstRate: tgtOrder.gstRateSnapshot ?? settings.gstRate,
      serviceChargeRate: tgtOrder.serviceRateSnapshot ?? settings.serviceChargeRate,
      serviceApplies: tgtOrder.orderType === 'dine_in',
      deliveryFee: (tgtOrder.deliveryFee || 0) + (srcOrder.deliveryFee || 0),
    });
    tgtOrder.subtotal = mergedBill.subtotal;
    tgtOrder.discount = mergedBill.discount;
    tgtOrder.taxAmount = mergedBill.taxAmount;
    tgtOrder.serviceCharges = mergedBill.serviceCharges;
    tgtOrder.deliveryFee = mergedBill.deliveryFee;
    tgtOrder.totalAmount = mergedBill.total;

    srcOrder.status = 'cancelled';
    srcOrder.voidReason = `Merged into ${tgtOrder.orderNumber}`;
    // Commission follows the merged items to the target order's waiter.
    if (tgtOrder.waiterId) {
      const emp = this.getEmployeeById(tgtOrder.waiterId);
      if (emp) tgtOrder.waiterCommission = Math.round(((tgtOrder.subtotal - tgtOrder.discount) * (emp.commissionRate || 0)) / 100);
    }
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
      // Make sure a usable tenant credential exists before pulling
      // (refreshes an expired token via the license-key exchange).
      await restaurantSaasService.ensureCloudToken().catch(() => '');
      const res = await cloudFetch(`${this.cloudBaseUrl}/api/restaurant/sync?tenant_id=${encodeURIComponent(tenant)}`);
      if (res.ok) {
        const json = await res.json();
        this.recordSyncAttempt(true);

        // Sync full tenant store tables (menu_items, categories, tables, hotel_rooms, raw_materials, etc.)
        if (json.data && typeof json.data === 'object') {
          const entries = Object.entries(json.data);
          if (entries.length > 0) {
            this.isApplyingCloudPull = true;
            let pulledMenu = false;
            for (const [k, v] of entries) {
              if (IDB_KEYS.has(k) && v !== undefined && v !== null) {
                let value = v;
                if (k === 'settings' && v && typeof v === 'object') {
                  let customized = false;
                  try { customized = typeof window !== 'undefined' && localStorage.getItem(`${PREFIX}settings_customized`) === '1'; } catch {}
                  if (this.isDirty('settings') && customized) {
                    // Unsynced local settings edits (e.g. made offline, or
                    // saved just before a reload) are newer than the cloud
                    // copy — keep them; flushDirtyQueue below pushes them.
                    // A dirty flag without a user save (legacy PIN seeding)
                    // must not block the cloud copy on a fresh device.
                    value = this.dataCache.get('settings');
                  } else {
                    // Cloud settings carry no secrets by design — keep this
                    // device's WhatsApp token / Wi-Fi password / LAN PIN.
                    value = preserveSettingsSecrets(this.dataCache.get('settings'), v);
                  }
                }
                if (k === 'orders' && Array.isArray(v)) {
                  // Round 15 (D1): never let a cloud snapshot overwrite a
                  // newer local order (own incremental KOTs vanished from
                  // POS when a pull landed mid-session). Merge per order:
                  // union of items wins, settled state wins.
                  value = mergeOrdersForPull((this.dataCache.get('orders') || []) as RestaurantOrder[], v as RestaurantOrder[]);
                }
                if (k === 'tables' && Array.isArray(v)) {
                  const localTables = (this.dataCache.get('tables') || []) as RestaurantTable[];
                  const openOrderIds = new Set(((this.dataCache.get('orders') || []) as RestaurantOrder[])
                    .filter(o => !o.settledAt && o.status !== 'cancelled' && o.status !== 'completed')
                    .map(o => o.id));
                  value = (v as RestaurantTable[]).map((remote) => {
                    const mine = localTables.find(t => t.id === remote.id);
                    if (mine && mine.currentOrderId && openOrderIds.has(mine.currentOrderId) && !remote.currentOrderId) return mine;
                    return remote;
                  });
                }
                if (k === 'employees' && Array.isArray(v)) {
                  // Cloud copies carry no credentials by design — keep this
                  // device's verifiers instead of wiping them on pull.
                  // Union by id: staff created offline on this device survive
                  // the pull and are queued for push.
                  const local = (this.dataCache.get('employees') || []) as Employee[];
                  const merged = (v as Employee[]).map((remote) => {
                    const mine = local.find((e) => e.id === remote.id || e.employeeId === remote.employeeId);
                    return {
                      ...remote,
                      loginPin: undefined,
                      loginPassword: undefined,
                      pinHash: mine?.pinHash,
                      passwordHash: mine?.passwordHash,
                      mustChangePin: !(mine?.pinHash || mine?.passwordHash),
                    };
                  });
                  const remoteIds = new Set(merged.map(e => e.id));
                  const localOnly = local.filter(e => !remoteIds.has(e.id));
                  if (localOnly.length > 0) this.markDirty('employees');
                  value = [...merged, ...localOnly];
                }
                if ((k === 'menu_items' || k === 'categories' || k === 'raw_materials' || k === 'hotel_rooms' || k === 'combos' || k === 'reservations' || k === 'wastage_log') && Array.isArray(v)) {
                  const local = (this.dataCache.get(k) || []) as any[];
                  const remoteIds = new Set((v as any[]).map((r: any) => r.id));
                  const localOnly = local.filter((r: any) => r && r.id && !remoteIds.has(r.id));
                  if (localOnly.length > 0) {
                    this.markDirty(k);
                    value = [...(v as any[]), ...localOnly];
                  }
                }
                this.dataCache.set(k, value);
                idb.set(k, value).catch(() => {});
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
        this.dispatchCloudStatus();
        this.flushDirtyQueue();
      } else {
        this.recordSyncAttempt(false, `HTTP ${res.status}`);
        this.dispatchCloudStatus();
      }
    } catch {
      this.recordSyncAttempt(false, 'Network error');
      this.dispatchCloudStatus();
    }
  }

  async pushOrderToCloud(order: RestaurantOrder): Promise<void> {
    if (typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) return;
    try {
      const tenant = this.getTenantDomain();
      cloudFetch(`${this.cloudBaseUrl}/api/restaurant/orders?tenant_id=${encodeURIComponent(tenant)}`, {
        method: 'POST',
        body: JSON.stringify(stripCredentials(order))
      }).then(r => {
        if (r.ok) {
          this.recordSyncAttempt(true);
        } else {
          this.recordSyncAttempt(false, `HTTP ${r.status}`);
        }
        this.dispatchCloudStatus();
      }).catch(() => {
        this.recordSyncAttempt(false, 'Network error');
        this.dispatchCloudStatus();
      });
    } catch {}
  }

  async syncAllToCloud(): Promise<{ success: boolean; count: number; error?: string }> {
    // Round 15 (D2): report the REAL outcome everywhere — footer/settings
    // listen to restaurant_cloud_synced, and a failed sync must flip the
    // status to offline instead of leaving "All Systems Operational".
    const report = (connected: boolean, error?: string) => {
      this.recordSyncAttempt(connected, error);
      this.dispatchCloudStatus();
    };
    const attempt = async (): Promise<{ ok: boolean; status: number }> => {
      const tenant = this.getTenantDomain();
      const orders = this.getOrders();
      const tablesSnapshot: Record<string, any> = {};
      for (const k of IDB_KEYS) {
        if (this.dataCache.has(k)) {
          tablesSnapshot[k] = this.dataCache.get(k);
        }
      }
      const [batchRes, storeRes] = await Promise.all([
        cloudFetch(`${this.cloudBaseUrl}/api/restaurant/sync-batch?tenant_id=${encodeURIComponent(tenant)}`, {
          method: 'POST',
          body: JSON.stringify({ orders: stripCredentials(orders) })
        }),
        cloudFetch(`${this.cloudBaseUrl}/api/restaurant/update?tenant=${encodeURIComponent(tenant)}`, {
          method: 'POST',
          body: JSON.stringify({ tables: stripCredentials(tablesSnapshot) })
        }),
      ]);
      return { ok: batchRes.ok && storeRes.ok, status: batchRes.ok ? storeRes.status : batchRes.status };
    };
    try {
      let res = await attempt();
      if (!res.ok) {
        // One retry with fresh tenant auth headers (token may have rotated).
        await new Promise(r => setTimeout(r, 800));
        res = await attempt();
      }
      if (res.ok) {
        report(true);
        return { success: true, count: this.getOrders().length };
      }
      const error = `Server returned error (HTTP ${res.status})`;
      report(false, error);
      return { success: false, count: 0, error };
    } catch (err: any) {
      report(false, err.message);
      return { success: false, count: 0, error: err.message };
    }
  }

  getCloudStatus(): { connected: boolean; lastSyncTime: string | null; lastAttempt: { time: string; ok: boolean; error?: string } | null } {
    return {
      connected: this.isCloudConnected,
      lastSyncTime: this.lastCloudSyncTime,
      lastAttempt: this.lastSyncAttempt
    };
  }

  exportFullBackup(): string {
    const backup: Record<string, any> = {};
    for (const key of IDB_KEYS) {
      // Backups are files people copy around — credentials never ride along.
      backup[key] = stripCredentials(this.dataCache.get(key));
    }
    return JSON.stringify(backup, null, 2);
  }

  async importFullBackup(jsonString: string): Promise<boolean> {
    try {
      const data = JSON.parse(jsonString);
      if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
      const keys = Object.keys(data).filter(k => IDB_KEYS.has(k));
      if (keys.length === 0) return false;
      // Validate shapes before applying anything (no partial restores).
      for (const k of keys) {
        const v = data[k];
        if (k !== 'settings' && v !== null && !Array.isArray(v) && typeof v !== 'object') return false;
      }
      // Backups strip credentials by design — importing must never wipe
      // this device's PIN/password verifiers (lockout prevention).
      const localEmployees = this.getEmployees();
      const localSettings = this.dataCache.get('settings');
      for (const k of keys) {
        let v = data[k];
        if (k === 'settings' && v && typeof v === 'object') {
          // Backups strip secrets — restoring must not wipe this device's
          // WhatsApp token / Wi-Fi password / LAN PIN.
          v = preserveSettingsSecrets(localSettings, v);
        }
        if (k === 'employees' && Array.isArray(v)) {
          v = v.map((remote: Employee) => {
            const mine = localEmployees.find(e => e.id === remote.id || e.employeeId === remote.employeeId);
            return {
              ...remote,
              pinHash: mine?.pinHash,
              passwordHash: mine?.passwordHash,
              loginPin: undefined,
              loginPassword: undefined,
              mustChangePin: !(mine?.pinHash || mine?.passwordHash),
            };
          });
          // Keep local-only employees (e.g. owner created on this device).
          const remoteIds = new Set(v.map((e: Employee) => e.id));
          const localOnly = localEmployees.filter(e => !remoteIds.has(e.id));
          v = [...v, ...localOnly];
        }
        this.setStorage(k, v);
      }
      if (this.getEmployees().some(e => e.pinHash || e.passwordHash)) this.markOwnerConfigured();
      return true;
    } catch {
      return false;
    }
  }

  // Currency & Internationalization Helper
  formatCurrency(amount: number): string {
    const s = this.getSettings();
    const raw = s.currencySymbol || s.defaultCurrency || 'Rs.';
    // Round 14: "Rs 1,078" standard — no trailing dot on the rupee symbol.
    const sym = /^rs\.?$/i.test(raw.trim()) ? 'Rs' : raw;
    return `${sym} ${amount.toLocaleString()}`;
  }
}

export const dataService = new HotelRestaurantDataService();

