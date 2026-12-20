// Slip header (bill top) resolution: Logo | Brand Name | Logo + Name | Custom Image.
// One resolver drives the thermal bill, A4 bill, KOT header and the Settings
// Live Thermal Print Preview so every surface shows the same header.
import type { HotelRestaurantSettings } from '../types';
import { clampLogoScale, logoHeightPx, logoMaxWidthPx } from './logoImage';

export type SlipHeaderMode = 'logo' | 'brand' | 'logo_brand' | 'custom_image';
export type SlipHeaderAlign = 'left' | 'center' | 'right';

export const BRAND_NAME_SCALE_MIN = 100;
export const BRAND_NAME_SCALE_MAX = 300;
export const HEADER_IMAGE_SCALE_MIN = 50;
export const HEADER_IMAGE_SCALE_MAX = 200;

export function clampBrandNameScale(scale: number | undefined | null): number {
  const n = typeof scale === 'number' && Number.isFinite(scale) ? scale : 100;
  return Math.min(BRAND_NAME_SCALE_MAX, Math.max(BRAND_NAME_SCALE_MIN, Math.round(n)));
}

export function clampHeaderImageScale(scale: number | undefined | null): number {
  const n = typeof scale === 'number' && Number.isFinite(scale) ? scale : 100;
  return Math.min(HEADER_IMAGE_SCALE_MAX, Math.max(HEADER_IMAGE_SCALE_MIN, Math.round(n)));
}

export function brandNameFontPx(basePx: number, scale: number | undefined | null): number {
  return Math.round((basePx * clampBrandNameScale(scale)) / 100);
}

export interface ResolvedSlipHeader {
  mode: SlipHeaderMode;
  align: SlipHeaderAlign;
  /** Image to render at the top (logo or custom image), '' when none. */
  imageUrl: string;
  imageHeightPx: number;
  imageMaxWidthPx: number;
  showBrandName: boolean;
  brandBold: boolean;
  brandScale: number;
}

export function resolveSlipHeader(
  settings: Pick<HotelRestaurantSettings, 'logoUrl' | 'logoScale' | 'receiptCustom'>,
  opts: { imageBasePx?: number; imageMaxWidthBasePx?: number } = {},
): ResolvedSlipHeader {
  const custom = settings.receiptCustom;
  const imageBasePx = opts.imageBasePx ?? 48;
  const imageMaxWidthBasePx = opts.imageMaxWidthBasePx ?? 140;
  // Legacy default: showLogo on -> logo + name; off -> brand name only.
  const mode: SlipHeaderMode = custom?.headerMode ?? (custom?.showLogo === false ? 'brand' : 'logo_brand');
  const align: SlipHeaderAlign = custom?.headerAlign ?? 'center';

  let imageUrl = '';
  let imageScale = clampLogoScale(settings.logoScale);
  if (mode === 'logo' || mode === 'logo_brand') {
    imageUrl = settings.logoUrl || '';
  } else if (mode === 'custom_image') {
    imageUrl = custom?.headerImageUrl || '';
    imageScale = clampHeaderImageScale(custom?.headerImageScale);
  }

  return {
    mode,
    align,
    imageUrl,
    imageHeightPx: logoHeightPx(imageBasePx, imageScale),
    imageMaxWidthPx: logoMaxWidthPx(imageMaxWidthBasePx, imageScale),
    showBrandName: mode !== 'logo' && mode !== 'custom_image',
    brandBold: custom?.brandNameBold !== false,
    brandScale: clampBrandNameScale(custom?.brandNameScale),
  };
}

/** Tailwind alignment classes for the header block. */
export function headerAlignClass(align: SlipHeaderAlign): string {
  return align === 'left' ? 'text-left' : align === 'right' ? 'text-right' : 'text-center';
}

export function headerFlexJustifyClass(align: SlipHeaderAlign): string {
  return align === 'left' ? 'justify-start' : align === 'right' ? 'justify-end' : 'justify-center';
}
