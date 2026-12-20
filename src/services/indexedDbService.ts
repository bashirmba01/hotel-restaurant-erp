/**
 * Simple key-value IndexedDB wrapper for Hotel/Restaurant ERP.
 * Uses device disk space (theoretically unlimited) instead of localStorage 5MB cap.
 */
import { openDB, IDBPDatabase } from 'idb';
import { getRestaurantTenantDomain } from './saasSubscriptionService';

const TENANT_SLUG = (typeof window !== 'undefined' ? getRestaurantTenantDomain() : 'default')
  .toLowerCase()
  .replace(/[^a-z0-9]/g, '_');
const DB_NAME = `RestaurantErpDB_${TENANT_SLUG}`;
const STORE_NAME = 'app_keyval_store';
const DB_VERSION = 1;

class IndexedDbService {
  private dbPromise: Promise<IDBPDatabase> | null;
  // In-memory fallback when IndexedDB is unavailable (private-mode
  // browsers, embedded webviews, test harnesses): the app keeps working
  // for the session instead of crashing at import time.
  private memory = new Map<string, unknown>();

  constructor() {
    try {
      this.dbPromise = openDB(DB_NAME, DB_VERSION, {
        upgrade(db) {
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME);
          }
        },
      });
      this.dbPromise.catch(() => { this.dbPromise = null; });
    } catch {
      this.dbPromise = null;
    }
  }

  async get<T>(key: string, defaultVal: T): Promise<T> {
    if (!this.dbPromise) {
      return this.memory.has(key) ? (this.memory.get(key) as T) : defaultVal;
    }
    try {
      const db = await this.dbPromise;
      const val = await db.get(STORE_NAME, key);
      return val !== undefined ? (val as T) : defaultVal;
    } catch {
      return defaultVal;
    }
  }

  async set<T>(key: string, val: T): Promise<void> {
    if (!this.dbPromise) {
      this.memory.set(key, val);
      return;
    }
    try {
      const db = await this.dbPromise;
      await db.put(STORE_NAME, val, key);
    } catch (e) {
      console.warn('IDB set failed:', e);
    }
  }

  async delete(key: string): Promise<void> {
    if (!this.dbPromise) {
      this.memory.delete(key);
      return;
    }
    try {
      const db = await this.dbPromise;
      await db.delete(STORE_NAME, key);
    } catch {}
  }

  async clear(): Promise<void> {
    if (!this.dbPromise) {
      this.memory.clear();
      return;
    }
    try {
      const db = await this.dbPromise;
      await db.clear(STORE_NAME);
    } catch {}
  }
}

export const idb = new IndexedDbService();
