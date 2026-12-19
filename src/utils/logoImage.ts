// Logo image helpers: validation, downscale for large uploads, scale math.
// Pure helpers are unit-testable; processLogoFile uses browser canvas APIs.

export const LOGO_MAX_DIMENSION = 1024;
export const LOGO_MAX_INPUT_BYTES = 15 * 1024 * 1024; // 15 MB raw upload cap
export const LOGO_SCALE_MIN = 50;
export const LOGO_SCALE_MAX = 200;
export const LOGO_SCALE_DEFAULT = 100;

const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

export interface LogoFileLike {
  type: string;
  size: number;
  name?: string;
}

/** Returns an error message, or null when the file is an acceptable logo. */
export function validateLogoFile(file: LogoFileLike): string | null {
  if (!ALLOWED_TYPES.includes(file.type)) {
    return 'Sirf PNG, JPG ya WebP image upload karen.';
  }
  if (file.size <= 0) return 'File khali hai.';
  if (file.size > LOGO_MAX_INPUT_BYTES) {
    return 'Image bohat bari hai (max 15 MB). Choti image try karen.';
  }
  return null;
}

/** Downscale dimensions so neither side exceeds max; aspect preserved. */
export function computeDownscale(
  width: number,
  height: number,
  max: number = LOGO_MAX_DIMENSION,
): { width: number; height: number; scaled: boolean } {
  if (width <= 0 || height <= 0) return { width, height, scaled: false };
  const longest = Math.max(width, height);
  if (longest <= max) return { width, height, scaled: false };
  const ratio = max / longest;
  return {
    width: Math.max(1, Math.round(width * ratio)),
    height: Math.max(1, Math.round(height * ratio)),
    scaled: true,
  };
}

export function clampLogoScale(scale: number | undefined | null): number {
  if (typeof scale !== 'number' || !Number.isFinite(scale)) return LOGO_SCALE_DEFAULT;
  return Math.min(LOGO_SCALE_MAX, Math.max(LOGO_SCALE_MIN, Math.round(scale)));
}

/** Pixel height for a logo whose base height is basePx at 100% scale. */
export function logoHeightPx(basePx: number, scale: number | undefined | null): number {
  return Math.round((basePx * clampLogoScale(scale)) / 100);
}

/** Pixel width cap paired with logoHeightPx (base cap at 100%). */
export function logoMaxWidthPx(basePx: number, scale: number | undefined | null): number {
  return Math.round((basePx * clampLogoScale(scale)) / 100);
}

export interface ProcessedLogo {
  dataUrl: string;
  width: number;
  height: number;
  downscaled: boolean;
}

/**
 * Validate + downscale a logo file to at most 1024px on the long side and
 * return a PNG data URL (transparency preserved for thermal receipts).
 */
export async function processLogoFile(file: File): Promise<ProcessedLogo> {
  const error = validateLogoFile(file);
  if (error) throw new Error(error);

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image parhi nahi ja saki. Doosri image try karen.'));
      el.src = objectUrl;
    });
    const target = computeDownscale(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = target.width;
    canvas.height = target.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Image process nahi ho saki.');
    ctx.drawImage(img, 0, 0, target.width, target.height);
    return {
      dataUrl: canvas.toDataURL('image/png'),
      width: target.width,
      height: target.height,
      downscaled: target.scaled,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
