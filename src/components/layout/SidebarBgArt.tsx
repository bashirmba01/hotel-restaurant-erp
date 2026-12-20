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
 * Art layer behind the glass sidebar. Paint order matters: cover image
 * (default/custom) first, then the translucent dark shade that keeps nav
 * text AA-readable, then the logo / brand-name watermark ABOVE the shade
 * so it stays visible. Nav content (z-index 1 in `.sidebar-art`) and the
 * glass veil (::after) paint above all of it.
 */
export const SidebarBgArt: React.FC<SidebarBgArtProps> = ({ bg, logoUrl, brandName }) => (
  <div className="sidebar-bg-layer" aria-hidden="true">
    {bg.showArt && bg.imageUrl && (
      <div
        className="sidebar-bg-img"
        style={{ backgroundImage: `url("${bg.imageUrl}")`, opacity: bg.opacity }}
      />
    )}
    <div className="sidebar-bg-shade" />
    {bg.showLogoWatermark && logoUrl && (
      <img
        src={logoUrl}
        alt=""
        className="sidebar-bg-logo"
        style={{ opacity: bg.opacity * 0.8 }}
      />
    )}
    {bg.showBrandWatermark && brandName && (
      <div className="sidebar-bg-brand" style={{ opacity: bg.opacity * 0.5 }}>
        {brandName}
      </div>
    )}
  </div>
);
