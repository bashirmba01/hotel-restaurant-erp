import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';

/** Real scannable QR code (replaces the decorative fake SVG). */
export const RealQr: React.FC<{ value: string; size?: number; className?: string }> = ({ value, size = 96, className }) => {
  const [src, setSrc] = useState<string>('');
  useEffect(() => {
    let alive = true;
    QRCode.toDataURL(value || ' ', { width: size * 2, margin: 1 })
      .then((url) => { if (alive) setSrc(url); })
      .catch(() => { if (alive) setSrc(''); });
    return () => { alive = false; };
  }, [value, size]);
  if (!src) return <div className={className} style={{ width: size, height: size }} aria-label="QR code" />;
  return <img src={src} width={size} height={size} className={className} alt="QR code" />;
};
