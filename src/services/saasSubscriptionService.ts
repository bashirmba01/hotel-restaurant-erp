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
  ipTrialUsed?: boolean;
  trialClaimedOnDomain?: string;
  lastSyncedAt: number;
}

export function getRestaurantTenantDomain(): string {
  if (typeof window === 'undefined') return 'restaurant.mbasofthub.com';
  try {
    const params = new URLSearchParams(window.location.search);
    const pt = params.get('tenant');
    if (pt && pt.trim()) {
      const clean = pt.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0].split(':')[0];
      try {
        sessionStorage.setItem('mba_restaurant_tenant', clean);
        localStorage.setItem('mba_restaurant_tenant', clean);
      } catch {}
      return clean;
    }
    try {
      const st = sessionStorage.getItem('mba_restaurant_tenant') || localStorage.getItem('mba_restaurant_tenant');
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
    if (params.get('tenant') || sessionStorage.getItem('mba_restaurant_tenant') || localStorage.getItem('mba_restaurant_tenant')) return true;
  } catch {}
  if (params.get('tenant')) return true;
  const host = (window.location.hostname || '').toLowerCase().trim();
  return host !== 'localhost' && host !== '127.0.0.1' && host !== '';
}

export const RESTAURANT_GENERIC_DOMAIN = 'restaurant.mbasofthub.com';

// User-typed domain (login/recovery needsDomain field): strip scheme,
// path and port so "https://merishop.mbasofthub.com/login" still works.
export function normalizeTenantDomainInput(value: unknown): string {
  return String(value || '').trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0].split(':')[0].replace(/\.$/, '');
}

// MBA-SAAS- license keys identify their shop server-side (resolve-key /
// auto-detect) so the domain is optional; MBA-REC- recovery keys are
// hash-only and cannot be looked up, so their domain stays mandatory.
export function classifySaasKey(keyInput: unknown): 'license' | 'recovery' | 'unknown' {
  const k = String(keyInput || '').trim().toUpperCase();
  if (k.startsWith('MBA-SAAS-')) return 'license';
  if (k.startsWith('MBA-REC-')) return 'recovery';
  return 'unknown';
}

// Switch this device/portal to the shop a key or login actually belongs
// to (2026-12-28 defect: correct key on the wrong domain read as
// "key ghalat hai"). Also rewrites a stale ?tenant= param, which would
// otherwise win over storage on the next read.
export function setRestaurantTenantDomain(domain: unknown): string {
  const clean = normalizeTenantDomainInput(domain);
  if (!clean || typeof window === 'undefined') return clean;
  try {
    sessionStorage.setItem('mba_restaurant_tenant', clean);
    localStorage.setItem('mba_restaurant_tenant', clean);
  } catch {}
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has('tenant') && url.searchParams.get('tenant') !== clean) {
      url.searchParams.set('tenant', clean);
      window.history.replaceState(null, '', url.toString());
    }
  } catch {}
  return clean;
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
    return { valid: false, message: 'Key ka format sahi nahi hai — key MBA-SAAS-RES-... se shuru honi chahiye. Key dobara copy karke dalen.' };
  }
  const [, , productCode, expHex, limitsHex, keyDomainHash, keySig] = parts;
  if (!['RES', 'HOS', 'HOT', 'RESTAURANT', 'HOSPITALITY', 'ALL'].includes(productCode)) {
    return { valid: false, message: `Ye key ${productCode} ki hai, Restaurant/Hotel (RES) ki nahi — sahi software ki key dalen.` };
  }
  const expectedHash = computeDomainHash8(domain);
  if (keyDomainHash !== expectedHash && keyDomainHash !== 'ANYCLOUD') {
    return { valid: false, message: `Ye key is domain (${domain}) ke liye nahi hai — key sahi ho sakti hai, bas shop ka domain mukhtalif hai. Apni shop ke sahi link se kholen, ya internet on karke dobara try karein taake shop key se khud pehchan li jaye.` };
  }
  if (keySig !== computeSaasSignature(productCode, expHex, limitsHex, keyDomainHash)) {
    return { valid: false, message: 'Key sahi nahi lag rahi — poori key dobara copy karke dalen, koi hissa reh na jaye.' };
  }
  if (expHex === 'FFFF') {
    return { valid: true, expiresAt: 'lifetime', daysRemaining: 36500, message: `${domain} ka Lifetime Portal activate ho gaya hai!` };
  }
  const expEpoch = parseInt(expHex, 16);
  const expDate = new Date(expEpoch * 86400 * 1000);
  const daysRemaining = Math.ceil((expDate.getTime() - Date.now()) / (86400 * 1000));
  if (daysRemaining < 0) {
    return { valid: false, message: `Is key ki muddat ${expDate.toISOString().split('T')[0]} ko khatam ho chuki hai — renewal ke liye MBA SoftHub se rabta karein.` };
  }
  return {
    valid: true,
    expiresAt: expDate.toISOString().split('T')[0],
    daysRemaining,
    message: `Cloud Portal "${domain}" ${expDate.toISOString().split('T')[0]} tak activate ho gaya hai!`,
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

  // ── Tenant session token (cloud sync auth) ─────────────────────────────
  // Backend sync endpoints require tenant auth. The credential is the
  // tenant_session JWT issued by /api/saas/verify-tenant-login at owner
  // login. Sync-auth fix: that token was previously discarded, and the
  // status endpoint only reveals the license key to already-authenticated
  // requests — so sync sent no credential and died with HTTP 401 forever.
  private getTokenKey(): string {
    return `mba_res_tenant_token_${getRestaurantTenantDomain().replace(/[^a-z0-9]/gi, '_')}`;
  }

  public setTenantToken(token: string): void {
    try {
      const t = String(token || '').trim();
      if (t) localStorage.setItem(this.getTokenKey(), t);
    } catch {}
  }

  public clearTenantToken(): void {
    try { localStorage.removeItem(this.getTokenKey()); } catch {}
  }

  private tokenExpiryMs(token: string): number {
    try {
      const payload = token.split('.')[1];
      if (!payload) return 0;
      const json = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')));
      return Number(json?.exp || 0) * 1000;
    } catch {
      return 0;
    }
  }

  public getTenantToken(): string {
    try {
      if (typeof window === 'undefined') return '';
      const t = (localStorage.getItem(this.getTokenKey()) || '').trim();
      if (!t) return '';
      const exp = this.tokenExpiryMs(t);
      // Treat tokens expiring within 5 minutes as already expired.
      if (exp && exp < Date.now() + 5 * 60 * 1000) return '';
      return t;
    } catch {
      return '';
    }
  }

  /**
   * Exchange the current credential (valid tenant token, else the stored
   * license key) for a fresh tenant token. Returns true when a usable
   * token is stored afterwards.
   */
  private getRawTenantToken(): string {
    try { return (localStorage.getItem(this.getTokenKey()) || '').trim(); } catch { return ''; }
  }

  public async refreshTenantToken(): Promise<boolean> {
    if (!isRestaurantCloudSaasMode() || typeof navigator === 'undefined' || !navigator.onLine) return false;
    const domain = getRestaurantTenantDomain();
    // Include the RAW token even when near expiry — the backend accepts a
    // still-valid JWT for refresh; hiding it made refresh impossible.
    const candidates = [this.getRawTenantToken(), this.getTenantToken(), this.getSaasCache()?.licenseKey?.trim() || ''].filter(Boolean);
    for (const cred of candidates) {
      try {
        const res = await fetch(`${CLOUD_BACKEND_URL}/api/saas/tenant-token/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cred}` },
          body: JSON.stringify({ domain }),
        });
        const data = await res.json().catch(() => null);
        if (res.ok && data?.tenantToken) {
          this.setTenantToken(data.tenantToken);
          return true;
        }
      } catch {}
    }
    return false;
  }

  /** Ensure a usable cloud credential exists (refresh if missing/expired). */
  public async ensureCloudToken(): Promise<string> {
    const current = this.getCloudToken();
    if (current) return current;
    await this.refreshTenantToken();
    return this.getCloudToken();
  }

  /**
   * Tenant-scoped credential for cloud API calls: tenant session token
   * first, stored license key as fallback (backend accepts both). Returns
   * '' only when the device has neither — i.e. the owner has never
   * completed a cloud password login on this device; sync then stays
   * honestly offline until they do.
   */
  public getCloudToken(): string {
    const t = this.getTenantToken();
    if (t) return t;
    const c = this.getSaasCache();
    return c?.licenseKey?.trim() || '';
  }

  public isPortalLocked(): boolean {
    if (!isRestaurantCloudSaasMode()) return false;
    const c = this.getSaasCache();
    if (!c) return false;
    if (c.isRevoked || c.status === 'revoked' || c.status === 'unactivated') return true;
    // Date-aware offline lock: a cached 'locked' whose expiry is still in
    // the future (clock skew / stale cache) must not lock; an expired
    // cache locks after the grace window even if the flag was never set.
    const expMs = c.expiresAt && c.expiresAt !== 'lifetime' ? new Date(c.expiresAt).getTime() : NaN;
    const graceMs = (c.graceDaysRemaining ?? 7) * 86400000;
    if (!Number.isNaN(expMs)) {
      if (expMs > Date.now()) return false;
      if (Date.now() > expMs + graceMs) return true;
      return Boolean(c.isLocked);
    }
    return Boolean(c.isLocked);
  }

  public async syncSaasDomainStatus(): Promise<{ online: boolean; updated?: boolean }> {
    // Recovery-key gate open: background/interval sync must not unlock
    // (and unmount the key screen) before the user saves the key.
    if (this.recoveryGatePending) return { online: true, updated: false };
    if (!isRestaurantCloudSaasMode() || typeof navigator === 'undefined' || !navigator.onLine) {
      return { online: false };
    }
    const domain = getRestaurantTenantDomain();
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      // Present our credential: the backend only includes the license key
      // in status responses for authenticated tenant requests, and caching
      // it here is what lets sync recover after token expiry.
      const cred = this.getCloudToken();
      const res = await fetch(`${CLOUD_BACKEND_URL}/api/saas/status?domain=${encodeURIComponent(domain)}&product=RES&app=DineFlow`, {
        signal: controller.signal,
        headers: { Accept: 'application/json', ...(cred ? { Authorization: `Bearer ${cred}` } : {}) },
      }).catch(() => null);
      clearTimeout(timer);
      if (!res || !res.ok) return { online: false };
      const data = await res.json();
      if (!data || !data.ok) return { online: true };

      const prev = this.getSaasCache();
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
        // Never wipe a cached license key when an unauthenticated status
        // response omits it — sync refresh depends on it.
        licenseKey: data.licenseKey || prev?.licenseKey || '',
        ipTrialUsed: Boolean(data.ipTrialUsed),
        trialClaimedOnDomain: data.trialClaimedOnDomain || '',
        lastSyncedAt: Date.now(),
      };
      // Protect active trial session from transient mid-shift 'unactivated' glitches (e.g. Wi-Fi/CGNAT IP switch)
      if (prev && prev.status === 'trial' && !prev.isLocked && prev.daysRemaining > 0 && next.status === 'unactivated' && !next.isRevoked) {
        return { online: true, updated: false };
      }
      this.saveSaasCache(next);
      const changed = !prev || prev.isLocked !== next.isLocked || prev.status !== next.status || prev.expiresAt !== next.expiresAt;
      if (changed) this.notify();
      return { online: true, updated: changed };
    } catch {
      return { online: false };
    }
  }

  public async startTrial(clientName?: string): Promise<{ success: boolean; message: string; recoveryKey?: string }> {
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
        return { success: false, message: data.message || 'Trial shuru nahi ho saka — dobara koshish karein.' };
      }
      // Recovery-key gate: with a one-time key in the response, defer
      // sync/unlock until the gated key screen is confirmed, else this
      // screen unmounts before the key can be read.
      if (data.recoveryKey) this.recoveryGatePending = true;
      else await this.syncSaasDomainStatus();
      return { success: true, message: data.message || '1 Mahina (30 Din) ka Free Trial activate ho gaya hai!', recoveryKey: data.recoveryKey || undefined };
    } catch {
      return { success: false, message: 'Server se rabta nahi ho saka — internet check karke dobara koshish karein.' };
    }
  }

  // Which shop was this license key issued to? Only answers for keys the
  // server really issued; anything else is a generic Roman Urdu refusal
  // (no info leak). Lets the UI confirm "Shop mil gayi: X" before
  // activating, instead of blaming the key for a wrong domain.
  public async resolveKey(keyInput: string): Promise<{ found: boolean; offline?: boolean; domain?: string; shopName?: string; status?: string; expiresAt?: string; message: string }> {
    const cleanKey = String(keyInput || '').trim().toUpperCase();
    try {
      const res = await fetch(`${CLOUD_BACKEND_URL}/api/saas/resolve-key`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: cleanKey, productCode: 'RES' }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.found && data?.domain) {
        return {
          found: true,
          domain: normalizeTenantDomainInput(data.domain),
          shopName: data.shopName || '',
          status: data.status || '',
          expiresAt: data.expiresAt || '',
          message: data.message || '',
        };
      }
      return { found: false, message: data?.message || 'Ye key kisi shop par nahi mili — key dobara check karke dalen.' };
    } catch {
      return { found: false, offline: true, message: 'Server se rabta nahi ho saka — internet check karke dobara koshish karein.' };
    }
  }

  // Domain is optional for MBA-SAAS- keys: pass the resolve-key domain
  // when the user confirmed it; even a wrong/absent domain is corrected
  // server-side (autoDetected) and this portal switches to that shop.
  public async activateKey(keyInput: string, clientName?: string, opts: { domain?: string } = {}): Promise<{ success: boolean; message: string; domain?: string; shopName?: string; autoDetected?: boolean }> {
    const cleanKey = keyInput.trim().toUpperCase();
    const domain = normalizeTenantDomainInput(opts.domain) || getRestaurantTenantDomain();
    const resolvedName = clientName || getRestaurantFallbackClientName(domain);
    const saveLocal = (local: { expiresAt?: string; daysRemaining?: number; message: string }) => {
      setRestaurantTenantDomain(domain);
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
      return { success: true, message: local.message, domain };
    };
    try {
      const res = await fetch(`${CLOUD_BACKEND_URL}/api/saas/activate-key`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain, key: cleanKey, productCode: 'RES', clientName: resolvedName }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) {
        const activatedDomain = normalizeTenantDomainInput(data.domain) || domain;
        // Key belonged to another shop: follow it, so status/login/data
        // all land on the shop the client actually paid for.
        if (activatedDomain !== getRestaurantTenantDomain()) setRestaurantTenantDomain(activatedDomain);
        await this.syncSaasDomainStatus();
        return {
          success: true,
          domain: activatedDomain,
          shopName: data.shopName || '',
          autoDetected: Boolean(data.autoDetected),
          message: data.message || `${activatedDomain} activate ho gaya hai!`,
        };
      }
      if (res.status === 403 || /revoked/i.test(data?.message || '')) {
        return { success: false, message: data?.message || 'Ye portal band (revoked) hai — MBA SoftHub se rabta karein.' };
      }
      // A definitive server rejection (invalid/expired key) must not be
      // bypassed by the local fallback; local verification is offline-only.
      if (res.status >= 400 && res.status < 500) {
        return { success: false, message: data?.message || 'Key server par qabool nahi hui — key dobara check karke dalen.' };
      }
      const local = verifySaasKeyLocally(cleanKey, domain);
      if (local.valid) return saveLocal(local);
      return { success: false, message: data?.message || local.message };
    } catch {
      const local = verifySaasKeyLocally(cleanKey, domain);
      if (local.valid) return saveLocal(local);
      return { success: false, message: local.message };
    }
  }

  // License key (MBA-SAAS-): domain optional — omitted domain is
  // auto-detected server-side; pass opts.domain after a resolve-key
  // confirmation. Recovery key (MBA-REC-): domain mandatory (hash-only,
  // cannot be looked up) — needsDomain tells the UI to ask for it.
  public async verifyRecoveryKey(keyInput: string, opts: { domain?: string } = {}): Promise<{ verified: boolean; recoveryToken?: string; domain?: string; shopName?: string; autoDetected?: boolean; needsDomain?: boolean; message: string }> {
    const cleanKey = keyInput.trim().toUpperCase();
    if (!cleanKey) return { verified: false, message: 'Apni Recovery Key (MBA-REC-...) ya License Key (MBA-SAAS-...) dalen.' };
    const kind = classifySaasKey(cleanKey);
    const current = getRestaurantTenantDomain();
    let domain = normalizeTenantDomainInput(opts.domain);
    if (!domain && kind !== 'license' && current !== RESTAURANT_GENERIC_DOMAIN) domain = current;
    if (kind !== 'license' && !domain) {
      return {
        verified: false,
        needsDomain: true,
        message: 'Recovery Key ke liye apni shop ka domain lazmi likhein — maslan merishop.mbasofthub.com. (License Key MBA-SAAS- par domain ki zaroorat nahi hoti.)',
      };
    }
    try {
      const res = await fetch(`${CLOUD_BACKEND_URL}/api/saas/verify-recovery`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(domain ? { domain } : {}),
          recoveryKey: cleanKey,
          licenseKey: cleanKey,
          productCode: 'RES',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.verified) {
        const verifiedDomain = normalizeTenantDomainInput(data.domain) || domain || current;
        if (verifiedDomain && verifiedDomain !== current) setRestaurantTenantDomain(verifiedDomain);
        return {
          verified: true,
          recoveryToken: data.recoveryToken || '',
          domain: verifiedDomain,
          shopName: data.shopName || '',
          autoDetected: Boolean(data.autoDetected),
          message: data.message || 'Shop ki pehchan ho gayi hai! Ab neeche naya Admin password set karein.',
        };
      }
      return {
        verified: false,
        needsDomain: Boolean(data?.needsDomain),
        message: data?.message || 'Key sahi nahi lagi — key aur domain dobara check karke dalen.',
      };
    } catch {
      return { verified: false, message: 'Server se rabta nahi ho saka — internet check karke dobara koshish karein.' };
    }
  }

  public async updatePasswordWithRecovery(params: {
    username?: string;
    newPassword: string;
    recoveryToken?: string;
    domain?: string;
  }): Promise<{ ok: boolean; message: string; recoveryKey?: string }> {
    const domain = normalizeTenantDomainInput(params.domain) || getRestaurantTenantDomain();
    try {
      const res = await fetch(`${CLOUD_BACKEND_URL}/api/saas/update-tenant-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          domain,
          username: params.username || 'admin',
          newPassword: params.newPassword,
          recoveryToken: params.recoveryToken || '',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.ok) {
        // Backend rotates the recovery key here, returned once — the
        // caller MUST show it on the gated screen before login.
        return { ok: true, message: data.message || 'Password tabdeel ho gaya hai!', recoveryKey: data.recoveryKey || undefined };
      }
      return { ok: false, message: data?.message || 'Password tabdeel nahi ho saka — key dobara verify karke koshish karein.' };
    } catch {
      return { ok: false, message: 'Server se rabta nahi ho saka — internet check karke dobara koshish karein.' };
    }
  }

  /**
   * Self-service recovery-key rotation (Settings, admin only). Server
   * stores only the hash, so the existing key can never be re-shown;
   * username+password re-entry mints a NEW key, old one dies.
   */
  private recoveryGatePending = false;

  /** Called by the gated key screen's proceed button before sync/unlock. */
  public clearRecoveryGate(): void {
    this.recoveryGatePending = false;
  }

  public async rotateRecoveryKey(username: string, password: string): Promise<{ success: boolean; message: string; recoveryKey?: string }> {
    try {
      const res = await fetch(`${CLOUD_BACKEND_URL}/api/saas/rotate-recovery-key`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain: getRestaurantTenantDomain(), username: username.trim().toLowerCase(), password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.recoveryKey) {
        return { success: false, message: data?.message || data?.error || 'Recovery Key nahi ban saki — username/password check karein' };
      }
      return { success: true, message: data.message || 'Nayi Recovery Key ban gayi hai', recoveryKey: data.recoveryKey };
    } catch {
      return { success: false, message: 'Server se rabta nahi ho saka — dobara koshish karein' };
    }
  }
}

export const restaurantSaasService = new RestaurantSaasSubscriptionService();
