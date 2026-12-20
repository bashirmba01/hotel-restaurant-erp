import React from 'react';
import type { ResolvedSidebarBg } from '../../utils/sidebarBg';

interface SidebarBgArtProps {
  bg: ResolvedSidebarBg;
  /** Restaurant logo (data URL) for the Logo watermark mode. */
  logoUrl?: string;
  /** Restaurant name for the Brand Name watermark mode. */
  brandName?: string;
}

/**
 * Art layer behind the glass sidebar: cover image (default/custom), logo or
 * brand-name watermark, then the dark shade gradient that keeps nav text
 * AA-readable. Sits at z-index 0 inside `.sidebar-art`; the glass veil
 * (::after) and nav content paint above it.
 */
export const SidebarBgArt: React.FC<SidebarBgArtProps> = ({ bg, logoUrl, brandName }) => (
  <div className="sidebar-bg-layer" aria-hidden="true">
    {bg.showArt && bg.imageUrl && (
      <div
        className="sidebar-bg-img"
        style={{ backgroundImage: `url("${bg.imageUrl}")`, opacity: bg.opacity }}
      />
    )}
    {bg.showLogoWatermark && logoUrl && (
      <img
        src={logoUrl}
        alt=""
        className="sidebar-bg-logo"
        style={{ opacity: bg.opacity * 0.85 }}
      />
    )}
    {bg.showBrandWatermark && brandName && (
      <div className="sidebar-bg-brand" style={{ opacity: bg.opacity * 0.55 }}>
        {brandName}
      </div>
    )}
    <div className="sidebar-bg-shade" />
  </div>
);
