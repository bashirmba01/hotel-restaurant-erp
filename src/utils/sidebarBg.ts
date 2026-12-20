// Sidebar background resolution: Default Art | Custom Image | Logo |
// Brand Name | None (plain glass). One resolver drives the desktop sidebar,
// the mobile drawer and the Settings live preview so every surface shows
// the same background. The dark shade gradient above the art keeps nav
// text AA-readable in every mode.
import type { HotelRestaurantSettings } from '../types';

export type SidebarBgMode = 'default' | 'custom' | 'logo' | 'brand' | 'none';

export const SIDEBAR_BG_MODES: SidebarBgMode[] = ['default', 'custom', 'logo', 'brand', 'none'];

/** Built-in Awais cloche/steam artwork shipped in public/. */
export const DEFAULT_SIDEBAR_ART_URL = '/sidebar-art.webp';

export const SIDEBAR_BG_VISIBILITY_MIN = 0;
export const SIDEBAR_BG_VISIBILITY_MAX = 100;
export const SIDEBAR_BG_VISIBILITY_DEFAULT = 100;

export function clampSidebarBgVisibility(value: number | undefined | null): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return SIDEBAR_BG_VISIBILITY_DEFAULT;
  return Math.min(SIDEBAR_BG_VISIBILITY_MAX, Math.max(SIDEBAR_BG_VISIBILITY_MIN, Math.round(value)));
}

export function normalizeSidebarBgMode(mode: string | undefined | null): SidebarBgMode {
  return (SIDEBAR_BG_MODES as string[]).includes(mode || '') ? (mode as SidebarBgMode) : 'default';
}

/** Shown as the Brand Name watermark when no business name is set yet. */
export const SIDEBAR_BRAND_NAME_FALLBACK = 'Hospitality Cloud ERP';

/**
 * Restaurant name for the Brand Name watermark. Urdu/Arabic UI prefers the
 * Urdu name; whitespace-only names count as unset so Brand Name mode never
 * renders an empty watermark.
 */
export function resolveSidebarBrandName(
  settings: Pick<HotelRestaurantSettings, 'businessName' | 'businessNameUrdu'>,
  language?: string,
): string {
  const urduName = (settings.businessNameUrdu || '').trim();
  const name = (settings.businessName || '').trim();
  if (language === 'ur' || language === 'ar') return urduName || name || SIDEBAR_BRAND_NAME_FALLBACK;
  return name || SIDEBAR_BRAND_NAME_FALLBACK;
}

export interface ResolvedSidebarBg {
  /** Mode the owner picked in Settings. */
  requestedMode: SidebarBgMode;
  /** Effective mode after fallbacks (missing custom image / missing logo). */
  mode: SidebarBgMode;
  /** Cover image for default/custom modes; '' otherwise. */
  imageUrl: string;
  /** 0–100 visibility from Settings. */
  visibility: number;
  /** 0–1 opacity for the art layer. */
  opacity: number;
  showArt: boolean;
  showLogoWatermark: boolean;
  showBrandWatermark: boolean;
  /** Why the effective mode differs from the requested one, if it does. */
  fallback: 'custom_missing' | 'logo_missing' | null;
}

export function resolveSidebarBg(
  settings: Pick<HotelRestaurantSettings, 'sidebarBgMode' | 'sidebarBgImageUrl' | 'sidebarBgVisibility' | 'logoUrl'>,
): ResolvedSidebarBg {
  const requestedMode = normalizeSidebarBgMode(settings.sidebarBgMode);
  const visibility = clampSidebarBgVisibility(settings.sidebarBgVisibility);
  const base = {
    requestedMode,
    visibility,
    opacity: visibility / 100,
    showArt: false,
    showLogoWatermark: false,
    showBrandWatermark: false,
    fallback: null as ResolvedSidebarBg['fallback'],
  };

  switch (requestedMode) {
    case 'custom': {
      const url = (settings.sidebarBgImageUrl || '').trim();
      if (url) return { ...base, mode: 'custom', imageUrl: url, showArt: true };
      return { ...base, mode: 'default', imageUrl: DEFAULT_SIDEBAR_ART_URL, showArt: true, fallback: 'custom_missing' };
    }
    case 'logo': {
      if ((settings.logoUrl || '').trim()) {
        return { ...base, mode: 'logo', imageUrl: '', showLogoWatermark: true };
      }
      return { ...base, mode: 'default', imageUrl: DEFAULT_SIDEBAR_ART_URL, showArt: true, fallback: 'logo_missing' };
    }
    case 'brand':
      return { ...base, mode: 'brand', imageUrl: '', showBrandWatermark: true };
    case 'none':
      return { ...base, mode: 'none', imageUrl: '' };
    default:
      return { ...base, mode: 'default', imageUrl: DEFAULT_SIDEBAR_ART_URL, showArt: true };
  }
}
