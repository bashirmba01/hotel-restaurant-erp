export type SaasProductType = 'school' | 'pharmigo' | 'restaurant' | 'shopigo';
export type SaasLanguageMode = 'auto' | 'roman_urdu' | 'en' | 'urdu';
export type SaasVoiceEmotion = 'warm' | 'romantic' | 'delighted' | 'soft' | 'clear' | 'excited';

export interface SaasAiProviderStatus {
  configured: boolean;
  masked: string;
  model: string;
}

export interface SaasAiSettingsPayload {
  ok?: boolean;
  tenant: string;
  product: SaasProductType;
  activeProvider: string;
  activeModel: string;
  providers: Record<string, SaasAiProviderStatus>;
  integrations: {
    tavily_api_key?: { configured: boolean; masked: string };
    gnews_api_key?: { configured: boolean; masked: string };
  };
  preferences: {
    voiceEnabled: boolean;
    newsRegion: string;
    personaTone: string;
    agentPersona?: 'female' | 'male';
    languageMode?: SaasLanguageMode;
    voiceEmotion?: SaasVoiceEmotion;
    voiceProfile?: string;
  };
}

export interface SaasNewsItem {
  source: string;
  title: string;
  link: string;
  pubDate: string;
  summary: string;
}

export interface SaasCopilotResponse {
  ok: boolean;
  mode: string;
  provider?: string;
  model?: string;
  persona?: 'female' | 'male';
  voiceProfile?: string;
  languageMode?: SaasLanguageMode;
  mood?: string;
  emotionHint?: string;
  newsItems?: SaasNewsItem[];
  needsKey?: boolean;
  action?: Record<string, any> | null;
  speechText?: string;
  reply: string;
}

const DEFAULT_API_BASE = 'https://api.mbasofthub.com';

export function getSaasAiApiBase(): string {
  try {
    const custom = localStorage.getItem('mba_cloud_api_base');
    if (custom && /^https?:\/\//i.test(custom)) return custom.replace(/\/+$/, '');
  } catch {}
  return DEFAULT_API_BASE;
}

export function resolvePortalTenant(product: SaasProductType): string {
  try {
    if (typeof window !== 'undefined') {
      const qp = new URLSearchParams(window.location.search).get('tenant');
      if (qp && qp.trim()) return qp.trim().toLowerCase();
      const h = (window.location.hostname || '').toLowerCase();
      if (h.endsWith('.mbasofthub.com') && h !== 'api.mbasofthub.com') {
        return h;
      }
      const saved = localStorage.getItem('saas_tenant_domain') || localStorage.getItem('mba_tenant_domain');
      if (saved && saved.trim()) return saved.trim().toLowerCase();
    }
  } catch {}
  return product === 'shopigo' ? 'shopigo.mbasofthub.com' : `${product}.mbasofthub.com`;
}

function tenantAuthHeaders(): Record<string, string> {
  try {
    const tenant = resolvePortalTenant('restaurant');
    const token = localStorage.getItem(`mba_res_tenant_token_${tenant.replace(/[^a-z0-9]/gi, '_')}`) || '';
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch { return {}; }
}

async function fetchWithTimeout(url: string, init: RequestInit = {}, timeoutMs = 10000): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, headers: { ...(init.headers as Record<string, string> || {}), ...tenantAuthHeaders() }, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchSaasAiSettings(product: SaasProductType): Promise<SaasAiSettingsPayload | null> {
  const tenant = resolvePortalTenant(product);
  const url = `${getSaasAiApiBase()}/api/ai/settings?product=${encodeURIComponent(product)}&tenant=${encodeURIComponent(tenant)}`;
  try {
    const res = await fetchWithTimeout(url, {}, 8000);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function saveSaasAiSettings(
  product: SaasProductType,
  body: Record<string, any>
): Promise<{ ok: boolean; settings?: SaasAiSettingsPayload; error?: string }> {
  const tenant = resolvePortalTenant(product);
  const url = `${getSaasAiApiBase()}/api/ai/settings`;
  try {
    const res = await fetchWithTimeout(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, product, tenant }),
    }, 10000);
    const data = await res.json();
    return res.ok ? { ok: true, settings: data.settings } : { ok: false, error: data.error || 'Failed to save' };
  } catch (err: any) {
    return { ok: false, error: err?.name === 'AbortError' ? 'Save timed out — please retry' : (err?.message || 'Network error') };
  }
}

export async function testSaasAiKey(
  product: SaasProductType,
  provider: string,
  apiKey: string,
  model?: string
): Promise<{ ok: boolean; model?: string; latencyMs?: number; error?: string }> {
  const tenant = resolvePortalTenant(product);
  const url = `${getSaasAiApiBase()}/api/ai/test-key`;
  try {
    const res = await fetchWithTimeout(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ product, tenant, provider, apiKey, model }),
    }, 12000);
    const data = await res.json();
    return res.ok && data.ok ? data : { ok: false, error: data.error || 'Test failed' };
  } catch (err: any) {
    return { ok: false, error: err?.name === 'AbortError' ? 'Test timed out' : (err?.message || 'Network error') };
  }
}

export async function fetchSaasLiveNews(
  product: SaasProductType,
  domain = 'pakistan',
  q = '',
  limit = 6
): Promise<SaasNewsItem[]> {
  const tenant = resolvePortalTenant(product);
  const url = `${getSaasAiApiBase()}/api/ai/news?product=${encodeURIComponent(product)}&tenant=${encodeURIComponent(tenant)}&domain=${encodeURIComponent(domain)}&q=${encodeURIComponent(q)}&limit=${limit}`;
  try {
    const res = await fetch(url);
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data.items) ? data.items : [];
  } catch {
    return [];
  }
}

export function isNewsOrResearchPrompt(prompt: string): boolean {
  const low = String(prompt || '').toLowerCase();
  return (
    /(news|khabar|khabrain|headline|headlines|aaj\s+k[ai]|aj\s+k[ai]|taza|gold rate|dollar rate|petrol price|weather|mausam|psx|cricket|research|why |how can i |suggest |strategy|marketing plan)/.test(low) ||
    /(خبریں|تازہ|سونا|ڈالر|موسم|مشورہ)/.test(prompt || '')
  );
}

export async function askSaasCloudCopilot(params: {
  product: SaasProductType;
  prompt: string;
  history?: { role: string; text: string }[];
  liveContext?: Record<string, any>;
  userRole?: string;
  agentPersona?: 'female' | 'male';
  languageMode?: SaasLanguageMode;
  voiceEmotion?: SaasVoiceEmotion;
  voiceProfile?: string;
}): Promise<SaasCopilotResponse> {
  const tenant = resolvePortalTenant(params.product);
  const url = `${getSaasAiApiBase()}/api/ai/copilot`;
  const now = new Date();
  const enrichedContext = {
    ...(params.liveContext || {}),
    clientTime: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true }),
    clientDate: now.toLocaleDateString([], { weekday: 'long', year: 'numeric', month: 'short', day: 'numeric' }),
    clientTimezone: (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return 'PKT'; } })(),
  };
  try {
    const res = await fetchWithTimeout(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        product: params.product,
        tenant,
        prompt: params.prompt,
        history: (params.history || []).slice(-6),
        liveContext: enrichedContext,
        userRole: params.userRole || 'admin',
        agentPersona: params.agentPersona || getSavedAgentPersona(params.product),
        languageMode: params.languageMode || getSavedLanguageMode(params.product),
        voiceEmotion: params.voiceEmotion || getSavedVoiceEmotion(params.product),
        voiceProfile: params.voiceProfile || getSavedVoiceProfile(params.product),
      }),
    }, 30000);
    const data = await res.json();
    return data;
  } catch (err: any) {
    return {
      ok: false,
      mode: 'offline',
      mood: 'careful',
      reply: `⚠️ Cloud AI backend se rabta nahi ho saka (${err?.message || 'offline'}). Offline ERP commands abhi bhi kaam kar rahe hain.`,
    };
  }
}

let sharedAudioEl: HTMLAudioElement | null = null;
let sharedAudioUrl: string | null = null;
let sharedAudioCtx: AudioContext | null = null;
let activeBufferSource: AudioBufferSourceNode | null = null;
let neuralSpeakSeq = 0;

// Tiny 44-byte silent WAV used synchronously inside user gesture to unlock HTMLAudioElement across async fetches
const SILENT_WAV_DATA_URL = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=';

function getSharedAudio(): HTMLAudioElement | null {
  if (typeof Audio === 'undefined') return null;
  if (!sharedAudioEl) {
    sharedAudioEl = new Audio();
  }
  return sharedAudioEl;
}

function getSharedAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = (window as any).AudioContext || (window as any).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    try {
      sharedAudioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  return sharedAudioCtx;
}

export function unlockSaasAudio(): void {
  const seqSnap = neuralSpeakSeq;
  try {
    const ctx = getSharedAudioContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    const el = getSharedAudio();
    if (!el || sharedAudioUrl) return;
    el.onerror = null;
    el.onended = null;
    el.muted = true;
    el.src = SILENT_WAV_DATA_URL;
    const p = el.play();
    if (p && typeof p.then === 'function') {
      p.then(() => {
        if (seqSnap === neuralSpeakSeq && !sharedAudioUrl) {
          el.pause();
        }
        el.muted = false;
      }).catch(() => {
        el.muted = false;
      });
    } else {
      el.muted = false;
    }
  } catch {}
}

function base64ToUint8Array(b64: string): Uint8Array {
  const binStr = atob(b64);
  const len = binStr.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return bytes;
}

function base64ToBlobUrl(b64: string, mime = 'audio/mp3'): string {
  const bytes = base64ToUint8Array(b64);
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: mime || 'audio/mp3' });
  return URL.createObjectURL(blob);
}

async function playViaWebAudioFallback(b64: string, rate: number, seq: number): Promise<boolean> {
  try {
    const ctx = getSharedAudioContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') await ctx.resume();
    if (seq !== neuralSpeakSeq) return false;
    const bytes = base64ToUint8Array(b64);
    const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    const decoded = await ctx.decodeAudioData(ab);
    if (seq !== neuralSpeakSeq) return false;
    const src = ctx.createBufferSource();
    src.buffer = decoded;
    src.playbackRate.value = rate;
    src.connect(ctx.destination);
    activeBufferSource = src;
    src.onended = () => {
      if (activeBufferSource === src) activeBufferSource = null;
    };
    src.start(0);
    return true;
  } catch {
    return false;
  }
}

export function formatTextForSpeech(text: string): string {
  let clean = String(text || '')
    .replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, ' ')
    .replace(/<action>[\s\S]*?(?:<\/action>|$)/gi, ' ')
    .replace(/<\/?(?:speech|speak|action|think)\b[^>]*>/gi, ' ')
    .replace(/\[[^\]]{1,60}\]\s*/g, ' ')
    .replace(/<[a-z\- ]{2,20}>\s*/gi, ' ')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[\u{1F300}-\u{1F9FF}\u{2600}-\u{27BF}]/gu, ' ')
    .replace(/\((?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[^)]*\)/gi, ' ')
    .replace(/\((?:Verified Sources?|Live [^)]*|GMT|UTC[^)]*)\)/gi, ' ')
    .replace(/(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun),?\s+\d{1,2}\s+[A-Za-z]{3,9}\s+\d{2,4}(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?(?:\s*(?:GMT|UTC|PKT|[+-]\d{4}))?/gi, ' ')
    .replace(/\b\d{4}-\d{2}-\d{2}(?:[T\s]\d{2}:\d{2}(?::\d{2})?Z?)?\b/g, ' ')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/(?:^|\s)_([^_]+)_(?=\s|$|[.,!])/g, ' $1 ')
    .replace(/(?:^|\n)\s*\d+[.)]\s+/g, '\n')
    .replace(/(?:^|\n)\s*[-•*+]+\s+/g, '\n')
    .replace(/(?:^|\n)\s*(?:ماخذ|Source|Sources|Makhaz)\s*:\s*/gi, ' ')
    .replace(/(?:Admission No|Roll No|ID|SKU|INV|PO|GRN|KOT)\s*[:\-]\s*[A-Z0-9\-]+/gi, ' ')
    .replace(/\b(?:ADM|ID|SKU|INV|PO|GRN|KOT)-[A-Z0-9-]+\b/gi, ' ')
    .replace(/\bRs\.?\s*/gi, 'rupees ')
    .replace(/\bPKR\s*/gi, 'rupees ')
    .replace(/[*#_~`>•◆✓▶|]+/g, ' ')
    .replace(/\s*[—–]+\s*/g, ', ')
    .replace(/[:;]+/g, ', ')
    .replace(/\u061f/g, '?')
    .replace(/؟/g, '?')
    .replace(/\u06d4/g, '.')
    .replace(/۔/g, '.')
    .replace(/\n+/g, '. ')
    .replace(/([.,!?])\s*(?:[.,!?\-–—]+\s*)+/g, '$1 ')
    .replace(/\s+([.,!?])/g, '$1')
    .replace(/^\s*[.,!?;:\-–—]+\s*/g, '')
    .replace(/[,;:\s]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (clean.length > 800) {
    const sub = clean.slice(0, 800);
    const cut = Math.max(sub.lastIndexOf('. '), sub.lastIndexOf('? '), sub.lastIndexOf('! '));
    clean = cut > 160 ? sub.slice(0, cut + 1).trim() : sub.replace(/\s+\S*$/, '').trim();
  }
  return clean;
}

export function getSavedAgentPersona(product: SaasProductType): 'female' | 'male' {
  try {
    const v = localStorage.getItem(`mba_agent_persona_${product}`) || localStorage.getItem('mba_agent_persona') || 'female';
    return v === 'male' ? 'male' : 'female';
  } catch {
    return 'female';
  }
}

export function saveAgentPersonaLocal(product: SaasProductType, persona: 'female' | 'male'): void {
  try {
    localStorage.setItem(`mba_agent_persona_${product}`, persona);
    localStorage.setItem('mba_agent_persona', persona);
  } catch {}
}

export function getSavedLanguageMode(product: SaasProductType): SaasLanguageMode {
  try {
    const v = localStorage.getItem(`mba_lang_mode_${product}`) || localStorage.getItem('mba_lang_mode') || 'auto';
    if (v === 'roman_urdu' || v === 'en' || v === 'urdu') return v;
    return 'auto';
  } catch {
    return 'auto';
  }
}

export function saveLanguageModeLocal(product: SaasProductType, mode: SaasLanguageMode): void {
  try {
    localStorage.setItem(`mba_lang_mode_${product}`, mode);
    localStorage.setItem('mba_lang_mode', mode);
  } catch {}
}

export function getSavedVoiceEmotion(product: SaasProductType): SaasVoiceEmotion {
  try {
    const v = localStorage.getItem(`mba_voice_emotion_${product}`) || localStorage.getItem('mba_voice_emotion') || 'warm';
    if (v === 'romantic' || v === 'delighted' || v === 'soft' || v === 'clear' || v === 'excited') return v;
    return 'warm';
  } catch {
    return 'warm';
  }
}

export function saveVoiceEmotionLocal(product: SaasProductType, emotion: SaasVoiceEmotion): void {
  try {
    localStorage.setItem(`mba_voice_emotion_${product}`, emotion);
    localStorage.setItem('mba_voice_emotion', emotion);
  } catch {}
}

export function getSavedVoiceProfile(product: SaasProductType): string {
  try {
    return localStorage.getItem(`mba_voice_profile_${product}`) || localStorage.getItem('mba_voice_profile') || '';
  } catch {
    return '';
  }
}

export function saveVoiceProfileLocal(product: SaasProductType, profile: string): void {
  try {
    localStorage.setItem(`mba_voice_profile_${product}`, profile);
    localStorage.setItem('mba_voice_profile', profile);
  } catch {}
}

export function stopSaasNeuralVoice(): void {
  neuralSpeakSeq++;
  if (activeBufferSource) {
    try {
      activeBufferSource.onended = null;
      activeBufferSource.stop();
    } catch {}
    activeBufferSource = null;
  }
  if (sharedAudioEl) {
    try {
      sharedAudioEl.onended = null;
      sharedAudioEl.onerror = null;
      sharedAudioEl.pause();
      sharedAudioEl.currentTime = 0;
    } catch {}
  }
  if (sharedAudioUrl) {
    try {
      URL.revokeObjectURL(sharedAudioUrl);
    } catch {}
    sharedAudioUrl = null;
  }
  if (typeof window !== 'undefined' && window.speechSynthesis) {
    try {
      window.speechSynthesis.cancel();
    } catch {}
  }
}

export async function speakSaasNeuralVoice(params: {
  product: SaasProductType;
  text: string;
  persona?: 'female' | 'male';
  emotion?: string;
  voiceProfile?: string;
  languageMode?: SaasLanguageMode;
  rate?: number;
  fallbackFn?: () => void;
}): Promise<boolean> {
  const cleanedSpeech = formatTextForSpeech(params.text);
  if (!cleanedSpeech) return false;
  stopSaasNeuralVoice();
  const seq = neuralSpeakSeq;
  const tenant = resolvePortalTenant(params.product);
  const persona = params.persona || getSavedAgentPersona(params.product);
  const emotion = params.emotion || getSavedVoiceEmotion(params.product) || 'warm';
  const voiceProfile = params.voiceProfile ?? getSavedVoiceProfile(params.product);
  const languageMode = params.languageMode || getSavedLanguageMode(params.product);
  const rate = params.rate && params.rate >= 0.7 && params.rate <= 1.6 ? params.rate : 1.0;

  const requestNeural = async (preferEngine = '', timeoutMs = 26000) => {
    const res = await fetchWithTimeout(`${getSaasAiApiBase()}/api/ai/tts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        product: params.product,
        tenant,
        text: cleanedSpeech,
        persona,
        emotion,
        voiceProfile,
        languageMode,
        ...(preferEngine ? { preferEngine } : {}),
      }),
    }, timeoutMs);
    if (!res.ok) return null;
    const data = await res.json();
    return data && data.ok && data.audio ? data : null;
  };

  try {
    let data = await requestNeural('', 26000).catch(() => null);
    if (seq !== neuralSpeakSeq) return false;
    if (!data) {
      data = await requestNeural('edge', 12000).catch(() => null);
    }
    if (seq !== neuralSpeakSeq) return false;
    if (data && data.audio) {
      const audio = getSharedAudio() || new Audio();
      const blobUrl = base64ToBlobUrl(data.audio, data.format || 'audio/mp3');
      audio.onended = null;
      audio.onerror = null;
      sharedAudioUrl = blobUrl;
      audio.muted = false;
      audio.src = blobUrl;
      audio.playbackRate = rate;
      audio.onended = () => {
        if (sharedAudioUrl === blobUrl) {
          URL.revokeObjectURL(blobUrl);
          sharedAudioUrl = null;
        }
      };
      audio.onerror = () => {
        if (sharedAudioUrl === blobUrl) {
          URL.revokeObjectURL(blobUrl);
          sharedAudioUrl = null;
        }
      };
      try {
        await audio.play();
        return true;
      } catch {
        if (seq !== neuralSpeakSeq) return false;
        const playedWebAudio = await playViaWebAudioFallback(data.audio, rate, seq);
        if (playedWebAudio) return true;
      }
    }
  } catch {
    /* network/offline -> fallback below */
  }
  if (seq === neuralSpeakSeq && (typeof navigator === 'undefined' || !navigator.onLine)) {
    params.fallbackFn?.();
  }
  return false;
}
