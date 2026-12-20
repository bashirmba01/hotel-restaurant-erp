// POS cart persistence across tab switches.
//
// MenuPosView is conditionally rendered by App (activeTab === 'pos'), so
// switching to Tables/KDS unmounts it and its local cart state dies with
// it. This store keeps one working cart per order context (per dine-in
// table, one takeaway cart, one delivery cart, per hotel room) so the
// cart survives tab switches and reloads within the browser session.
// Durable parking across sessions stays with Held Bills (dataService).
//
// Pure + storage-injectable so the acceptance suite can exercise the
// context separation without a browser.

import type { CartItem, OrderType } from '../types';

export interface PosCartContext {
  orderType: OrderType;
  tableId?: string;
  roomNumber?: string;
}

export interface PosCartState {
  items: CartItem[];
  discount: number;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  deliveryLocationUrl: string;
  riderId: string;
  waiterId: string;
  updatedAt: number;
}

export const EMPTY_POS_CART: PosCartState = {
  items: [],
  discount: 0,
  customerName: '',
  customerPhone: '',
  deliveryAddress: '',
  deliveryLocationUrl: '',
  riderId: '',
  waiterId: '',
  updatedAt: 0,
};

/** One cart per context: dine-in tables and hotel rooms never share a cart. */
export function posCartContextKey(ctx: PosCartContext): string {
  switch (ctx.orderType) {
    case 'dine_in':
      return `dine_in:${ctx.tableId || 'none'}`;
    case 'room_service':
      return `room_service:${ctx.roomNumber || 'none'}`;
    case 'delivery':
      return 'delivery';
    case 'takeaway':
    default:
      return 'takeaway';
  }
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '');

/** Defensive parse of a stored cart: junk in, empty cart out. */
export function normalizePosCart(raw: unknown): PosCartState {
  if (!raw || typeof raw !== 'object') return { ...EMPTY_POS_CART };
  const r = raw as Record<string, unknown>;
  const items = Array.isArray(r.items)
    ? (r.items as unknown[]).filter(
        (it): it is CartItem =>
          !!it &&
          typeof it === 'object' &&
          typeof (it as CartItem).id === 'string' &&
          !!(it as CartItem).menuItem &&
          typeof (it as CartItem).menuItem === 'object' &&
          typeof (it as CartItem).menuItem.id === 'string' &&
          Number.isFinite((it as CartItem).qty) &&
          (it as CartItem).qty > 0
      )
    : [];
  const discount = Number(r.discount);
  return {
    items,
    discount: Number.isFinite(discount) && discount > 0 ? discount : 0,
    customerName: str(r.customerName),
    customerPhone: str(r.customerPhone),
    deliveryAddress: str(r.deliveryAddress),
    deliveryLocationUrl: str(r.deliveryLocationUrl),
    riderId: str(r.riderId),
    waiterId: str(r.waiterId),
    updatedAt: Number.isFinite(Number(r.updatedAt)) ? Number(r.updatedAt) : 0,
  };
}

/** True when a cart carries nothing worth restoring. */
export function isEmptyPosCart(state: PosCartState): boolean {
  return (
    state.items.length === 0 &&
    state.discount === 0 &&
    !state.customerName &&
    !state.customerPhone &&
    !state.deliveryAddress &&
    !state.riderId
  );
}

export interface PosCartStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

interface PersistedShape {
  carts: Record<string, PosCartState>;
  lastContext: PosCartContext | null;
}

const VALID_ORDER_TYPES: OrderType[] = ['dine_in', 'takeaway', 'delivery', 'room_service'];

function normalizeContext(raw: unknown): PosCartContext | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!VALID_ORDER_TYPES.includes(r.orderType as OrderType)) return null;
  return {
    orderType: r.orderType as OrderType,
    tableId: str(r.tableId) || undefined,
    roomNumber: str(r.roomNumber) || undefined,
  };
}

export class PosCartStore {
  private storage: PosCartStorage | null;
  private storageKey: string;
  private memory: PersistedShape = { carts: {}, lastContext: null };
  private loaded = false;

  constructor(storage?: PosCartStorage | null, storageKey = 'df_erp_pos_carts_v1') {
    this.storage = storage === undefined ? defaultSessionStorage() : storage;
    this.storageKey = storageKey;
  }

  private load(): PersistedShape {
    if (this.loaded) return this.memory;
    this.loaded = true;
    try {
      const raw = this.storage?.getItem(this.storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        const carts: Record<string, PosCartState> = {};
        if (parsed.carts && typeof parsed.carts === 'object') {
          for (const [k, v] of Object.entries(parsed.carts as Record<string, unknown>)) {
            const cart = normalizePosCart(v);
            if (!isEmptyPosCart(cart)) carts[k] = cart;
          }
        }
        this.memory = { carts, lastContext: normalizeContext(parsed.lastContext) };
      }
    } catch {
      this.memory = { carts: {}, lastContext: null };
    }
    return this.memory;
  }

  private persist(): void {
    try {
      this.storage?.setItem(this.storageKey, JSON.stringify(this.memory));
    } catch {
      // Storage full/blocked: in-memory copy still survives tab switches.
    }
  }

  get(contextKey: string): PosCartState {
    return this.load().carts[contextKey] ?? { ...EMPTY_POS_CART };
  }

  set(contextKey: string, state: PosCartState): void {
    const shape = this.load();
    const normalized = normalizePosCart({ ...state, updatedAt: Date.now() });
    if (isEmptyPosCart(normalized)) {
      delete shape.carts[contextKey];
    } else {
      shape.carts[contextKey] = normalized;
    }
    this.persist();
  }

  clear(contextKey: string): void {
    const shape = this.load();
    if (contextKey in shape.carts) {
      delete shape.carts[contextKey];
      this.persist();
    }
  }

  getLastContext(): PosCartContext | null {
    return this.load().lastContext;
  }

  setLastContext(ctx: PosCartContext): void {
    const shape = this.load();
    shape.lastContext = normalizeContext(ctx);
    this.persist();
  }

  /** Test/debug helper: keys that currently hold a non-empty cart. */
  keys(): string[] {
    return Object.keys(this.load().carts);
  }
}

function defaultSessionStorage(): PosCartStorage | null {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) return window.sessionStorage;
  } catch {
    // sessionStorage can throw in hardened contexts.
  }
  return null;
}

/**
 * Tenant-scoped storage key, mirroring dataService's df_erp_<slug>_ prefix
 * so one tenant's carts never surface under another tenant on this origin.
 */
export function posCartStorageKey(): string {
  let slug = 'restaurant_mbasofthub_com';
  try {
    if (typeof window !== 'undefined') {
      const pt = new URLSearchParams(window.location.search).get('tenant');
      const clean = (pt || window.sessionStorage?.getItem('mba_restaurant_tenant') || window.location.hostname || '')
        .trim()
        .toLowerCase()
        .replace(/^https?:\/\//, '')
        .split('/')[0]
        .split(':')[0];
      if (clean && clean !== 'localhost' && clean !== '127.0.0.1') slug = clean.replace(/[^a-z0-9]/g, '_');
    }
  } catch {
    // keep default slug
  }
  return `df_erp_${slug}_pos_carts_v1`;
}

/** Shared singleton used by MenuPosView. */
export const posCartStore = new PosCartStore(undefined, posCartStorageKey());
