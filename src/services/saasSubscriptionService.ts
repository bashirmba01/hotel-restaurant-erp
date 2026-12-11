const CLOUD_BACKEND_URL = 'https://api.mbasofthub.com';
const SAAS_SALT = 'MBA_SEC_2026_SAAS_CLOUD_9874';

export interface RestaurantSaasCache {
  domain: string;
  clientName: string;
  productCode: string;
  status: string;
  effectiveStatus: string;
  isLocked: boolean;
  isRevoked: boolean;
  isTrial: boolean;
  expiresAt: string;
  daysRemaining: number;
  graceDaysRemaining: number;
  licenseKey: string;
  lastSyncedAt: number;
}

export function getRestaurantTenantDomain(): string {
  if (typeof window === 'undefined') return 'restaurant.mbasofthub.com';
  try {
    const params = new URLSearchParams(window.location.search);
    const ps = params.get('shop');
    if (ps && ps.trim()) {
      try { sessionStorage.setItem('mba_restaurant_shop', ps.trim()); } catch {}
    }
    for (const [qp, sk] of [
      ['owner', 'mba_restaurant_owner'],
      ['phone', 'mba_restaurant_phone'],
      ['email', 'mba_restaurant_email'],
      ['city', 'mba_restaurant_city'],
      ['exp', 'mba_restaurant_exp'],
      ['trial', 'mba_restaurant_trial'],
      ['user', 'mba_restaurant_admin_user'],
      ['pass', 'mba_restaurant_admin_pass'],
    ] as const) {
      const pv = params.get(qp);
      if (pv && pv.trim()) {
        try { sessionStorage.setItem(sk, pv.trim()); } catch {}
      }
    }
    const pt = params.get('tenant');
    if (pt && pt.trim()) {
      const clean = pt.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0].split(':')[0];
      try { sessionStorage.setItem('mba_restaurant_tenant', clean); } catch {}
      return clean;
    }
    try {
      const st = sessionStorage.getItem('mba_restaurant_tenant');
      if (st && st.trim()) return st.trim();
    } catch {}
    const host = (window.location.hostname || '').toLowerCase().trim();
    if (!host || host === 'localhost' || host === '127.0.0.1') {
      return 'restaurant.mbasofthub.com';
    }
    return host;
  } catch {
    return 'restaurant.mbasofthub.com';
  }
}

export function isRestaurantCloudSaasMode(): boolean {
  if (typeof window === 'undefined') return false;
  if ((window as any).electronAPI || window.navigator?.userAgent?.toLowerCase().includes('electron')) {
    return false;
  }
  const params = new URLSearchParams(window.location.search);
  try {
    if (params.get('tenant') || sessionStorage.getItem('mba_restaurant_tenant')) return true;
  } catch {}
  if (params.get('tenant')) return true;
  const host = (window.location.hostname || '').toLowerCase().trim();
  return host !== 'localhost' && host !== '127.0.0.1' && host !== '';
}

try {
  if (typeof window !== 'undefined') getRestaurantTenantDomain();
} catch {}

function getRestaurantFallbackClientName(domain: string): string {
  try {
    const customShop = sessionStorage.getItem('mba_restaurant_shop');
    if (customShop && customShop.trim() && domain !== 'restaurant.mbasofthub.com') {
      return customShop.trim();
    }
  } catch {}
  return `${domain.split('.')[0].toUpperCase()} Hotel & Restaurant`;
}

export function computeDomainHash8(domain: string): string {
  const d = String(domain || '').trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0].split(':')[0];
  let h1 = 0xdeadbeef ^ d.length;
  let h2 = 0x41c6ce57 ^ d.length;
  for (let i = 0; i < d.length; i += 1) {
    const ch = d.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return ((h1 ^ h2) >>> 0).toString(16).toUpperCase().padStart(8, '0');
}

function computeSaasSignature(productCode: string, expHex: string, limitsHex: string, domainHash8: string): string {
  const raw = `${productCode.toUpperCase()}|${expHex.toUpperCase()}|${limitsHex.toUpperCase()}|${domainHash8.toUpperCase()}|${SAAS_SALT}`;
  let h1 = 0xdeadbeef ^ raw.length;
  let h2 = 0x41c6ce57 ^ raw.length;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const combined = 4294967296 * (2097151 & h2) + (h1 >>> 0);
  return (combined % 0xffffff).toString(16).toUpperCase().padStart(6, '0');
}

function verifySaasKeyLocally(keyInput: string, domain: string): { valid: boolean; expiresAt?: string; daysRemaining?: number; message: string } {
  const cleanKey = String(keyInput || '').trim().toUpperCase();
  const parts = cleanKey.split('-');
  if (parts.length !== 7 || parts[0] !== 'MBA' || parts[1] !== 'SAAS') {
    return { valid: false, message: 'Invalid SaaS Key Format. Expected MBA-SAAS-RES-... or MBA-SAAS-ALL-...' };
  }
  const [, , productCode, expHex, limitsHex, keyDomainHash, keySig] = parts;
  if (!['RES', 'HOS', 'HOT', 'RESTAURANT', 'HOSPITALITY', 'ALL'].includes(productCode)) {
    return { valid: false, message: `Product Mismatch: Key is for ${productCode}, not Restaurant/Hotel (RES).` };
  }
  const expectedHash = computeDomainHash8(domain);
  if (keyDomainHash !== expectedHash && keyDomainHash !== 'ANYCLOUD') {
    return { valid: false, message: `Domain Mismatch: Key is bound to (${keyDomainHash}), not "${domain}" (${expectedHash}).` };
  }
  if (keySig !== computeSaasSignature(productCode, expHex, limitsHex, keyDomainHash)) {
    return { valid: false, message: 'Invalid SaaS License Signature.' };
  }
  if (expHex === 'FFFF') {
    return { valid: true, expiresAt: 'lifetime', daysRemaining: 36500, message: `Lifetime Portal activated for ${domain}!` };
  }
  const expEpoch = parseInt(expHex, 16);
  const expDate = new Date(expEpoch * 86400 * 1000);
  const daysRemaining = Math.ceil((expDate.getTime() - Date.now()) / (86400 * 1000));
  if (daysRemaining < 0) {
    return { valid: false, message: `License Key expired on ${expDate.toISOString().split('T')[0]}.` };
  }
  return {
    valid: true,
    expiresAt: expDate.toISOString().split('T')[0],
    daysRemaining,
    message: `Cloud Portal "${domain}" activated until ${expDate.toISOString().split('T')[0]}!`,
  };
}

class RestaurantSaasSubscriptionService {
  private notify() {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('restaurant_subscription_changed'));
    }
  }

  private getCacheKey(): string {
    return `mba_res_saas_cache_${getRestaurantTenantDomain().replace(/[^a-z0-9]/gi, '_')}`;
  }

  public getSaasCache(): RestaurantSaasCache | null {
    try {
      if (typeof window === 'undefined') return null;
      const raw = localStorage.getItem(this.getCacheKey());
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && parsed.domain === getRestaurantTenantDomain() ? parsed : null;
    } catch {
      return null;
    }
  }

  private saveSaasCache(cache: RestaurantSaasCache) {
    try {
      localStorage.setItem(this.getCacheKey(), JSON.stringify(cache));
    } catch {}
  }

  public isPortalLocked(): boolean {
    if (!isRestaurantCloudSaasMode()) return false;
    const c = this.getSaasCache();
    if (!c) return false;
    return Boolean(c.isRevoked || c.status === 'revoked' || c.status === 'unactivated' || c.isLocked);
  }

  public async syncSaasDomainStatus(): Promise<{ online: boolean; updated?: boolean }> {
    if (!isRestaurantCloudSaasMode() || typeof navigator === 'undefined' || !navigator.onLine) {
      return { online: false };
    }
    const domain = getRestaurantTenantDomain();
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      const res = await fetch(`${CLOUD_BACKEND_URL}/api/saas/status?domain=${encodeURIComponent(domain)}&product=RES&app=DineFlow`, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      }).catch(() => null);
      clearTimeout(timer);
      if (!res || !res.ok) return { online: false };
      const data = await res.json();
      if (!data || !data.ok) return { online: true };

      const prev = this.getSaasCache();
      try {
        const profRes = await fetch(`${CLOUD_BACKEND_URL}/api/saas/tenant-profile?domain=${encodeURIComponent(domain)}`, {
          headers: { Accept: 'application/json' },
        }).catch(() => null);
        if (profRes && profRes.ok) {
          const prof = await profRes.json().catch(() => null);
          if (prof?.ok) {
            if (prof.clientName && !sessionStorage.getItem('mba_restaurant_shop')) sessionStorage.setItem('mba_restaurant_shop', prof.clientName);
            if (prof.phone && !sessionStorage.getItem('mba_restaurant_phone')) sessionStorage.setItem('mba_restaurant_phone', prof.phone);
            if (prof.email && !sessionStorage.getItem('mba_restaurant_email')) sessionStorage.setItem('mba_restaurant_email', prof.email);
            if (prof.city && !sessionStorage.getItem('mba_restaurant_city')) sessionStorage.setItem('mba_restaurant_city', prof.city);
            if (prof.expiresAt && !sessionStorage.getItem('mba_restaurant_exp')) sessionStorage.setItem('mba_restaurant_exp', prof.expiresAt);
          }
        }
      } catch {}
      if (prev && !prev.isRevoked && prev.licenseKey && !prev.isLocked && data.status === 'unactivated') {
        if (verifySaasKeyLocally(prev.licenseKey, domain).valid) {
          return { online: true, updated: false };
        }
      }

      const fallbackName = getRestaurantFallbackClientName(domain);
      const serverNameLooksAuto = !data.clientName || data.clientName.toUpperCase() === `${domain.split('.')[0].toUpperCase()} HOTEL & RESTAURANT`;
      const next: RestaurantSaasCache = {
        domain,
        clientName: (serverNameLooksAuto ? fallbackName : data.clientName) || fallbackName,
        productCode: data.productCode || 'RES',
        status: data.status || 'unactivated',
        effectiveStatus: data.effectiveStatus || 'suspended',
        isLocked: Boolean(data.isLocked),
        isRevoked: data.status === 'revoked',
        isTrial: Boolean(data.isTrial),
        expiresAt: data.expiresAt || 'Unactivated',
        daysRemaining: Number(data.daysRemaining ?? 0),
        graceDaysRemaining: Number(data.graceDaysRemaining ?? 0),
        licenseKey: data.licenseKey || '',
        lastSyncedAt: Date.now(),
      };
      this.saveSaasCache(next);
      const changed = !prev || prev.isLocked !== next.isLocked || prev.status !== next.status || prev.expiresAt !== next.expiresAt;
      if (changed) this.notify();
      return { online: true, updated: changed };
    } catch {
      return { online: false };
    }
  }

  public async startTrial(clientName?: string): Promise<{ success: boolean; message: string }> {
    const domain = getRestaurantTenantDomain();
    try {
      const res = await fetch(`${CLOUD_BACKEND_URL}/api/saas/start-trial`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          domain,
          productCode: 'RES',
          clientName: clientName || getRestaurantFallbackClientName(domain),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        return { success: false, message: data.message || 'Trial cannot be started for this domain.' };
      }
      await this.syncSaasDomainStatus();
      return { success: true, message: data.message || '1-Month (30-Day) Free Trial activated!' };
    } catch {
      return { success: false, message: 'Server unreachable. Please try again.' };
    }
  }

  public async activateKey(keyInput: string, clientName?: string): Promise<{ success: boolean; message: string }> {
    const domain = getRestaurantTenantDomain();
    const cleanKey = keyInput.trim().toUpperCase();
    const resolvedName = clientName || getRestaurantFallbackClientName(domain);
    try {
      const res = await fetch(`${CLOUD_BACKEND_URL}/api/saas/activate-key`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain, key: cleanKey, productCode: 'RES', clientName: resolvedName }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        await this.syncSaasDomainStatus();
        return { success: true, message: data.message || `Activated ${domain}!` };
      }
      if (res.status === 403 || /revoked/i.test(data?.message || '')) {
        return { success: false, message: data?.message || 'Domain is revoked.' };
      }
      const local = verifySaasKeyLocally(cleanKey, domain);
      if (local.valid) {
        this.saveSaasCache({
          domain,
          clientName: resolvedName,
          productCode: 'RES',
          status: 'active',
          effectiveStatus: 'active',
          isLocked: false,
          isRevoked: false,
          isTrial: false,
          expiresAt: local.expiresAt || 'Active',
          daysRemaining: local.daysRemaining ?? 365,
          graceDaysRemaining: 7,
          licenseKey: cleanKey,
          lastSyncedAt: Date.now(),
        });
        this.notify();
        return { success: true, message: local.message };
      }
      return { success: false, message: data?.message || local.message };
    } catch {
      const local = verifySaasKeyLocally(cleanKey, domain);
      if (local.valid) {
        this.saveSaasCache({
          domain,
          clientName: resolvedName,
          productCode: 'RES',
          status: 'active',
          effectiveStatus: 'active',
          isLocked: false,
          isRevoked: false,
          isTrial: false,
          expiresAt: local.expiresAt || 'Active',
          daysRemaining: local.daysRemaining ?? 365,
          graceDaysRemaining: 7,
          licenseKey: cleanKey,
          lastSyncedAt: Date.now(),
        });
        this.notify();
        return { success: true, message: local.message };
      }
      return { success: false, message: local.message };
    }
  }

  public async verifyRecoveryKey(keyInput: string): Promise<{ verified: boolean; message: string }> {
    const domain = getRestaurantTenantDomain();
    const raw = keyInput.trim();
    const cleanKey = raw.toUpperCase();
    if (!cleanKey) return { verified: false, message: 'Please enter your Registered Phone, Email, or Cloud License Key.' };

    try {
      const res = await fetch(`${CLOUD_BACKEND_URL}/api/saas/verify-recovery`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain, licenseKey: cleanKey, contact: raw, productCode: 'RES' }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.verified) {
        return { verified: true, message: data.message || 'Portal ownership verified! Set your new Admin password below.' };
      }
      if (res.status === 403 && /revoked/i.test(data?.message || '')) {
        return { verified: false, message: data.message };
      }
      const local = verifySaasKeyLocally(cleanKey, domain);
      return {
        verified: local.valid,
        message: local.valid ? 'License key verified offline! Set a new Admin password below.' : (data?.message || local.message),
      };
    } catch {
      const local = verifySaasKeyLocally(cleanKey, domain);
      return {
        verified: local.valid,
        message: local.valid ? 'License key verified! Set a new Admin password below.' : local.message,
      };
    }
  }
}

export const restaurantSaasService = new RestaurantSaasSubscriptionService();
