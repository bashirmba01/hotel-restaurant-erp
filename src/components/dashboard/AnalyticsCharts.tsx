import React from 'react';
import { useLanguage } from '../../context/LanguageContext';

/** Inline-SVG sparkline from a real numeric series. Flat line when all values are 0. */
export const Sparkline: React.FC<{ values: number[]; stroke?: string; fill?: string; height?: number }> = ({
  values,
  stroke = 'var(--chart-emerald)',
  fill = 'color-mix(in srgb, var(--chart-emerald) 18%, transparent)',
  height = 28,
}) => {
  const w = 96;
  const h = height;
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const span = Math.max(1, max - min);
  const pts = values.map((v, i) => {
    const x = values.length > 1 ? (i / (values.length - 1)) * (w - 4) + 2 : w / 2;
    const y = h - 3 - ((v - min) / span) * (h - 6);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const area = `2,${h - 1} ${pts.join(' ')} ${w - 2},${h - 1}`;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full max-w-[96px] block" style={{ height }} role="img" aria-hidden="true">
      <polygon points={area} style={{ fill }} />
      <polyline points={pts.join(' ')} fill="none" style={{ stroke }} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      {values.length > 0 && (
        <circle cx={pts[pts.length - 1].split(',')[0]} cy={pts[pts.length - 1].split(',')[1]} r="2.4" style={{ fill: stroke }} />
      )}
    </svg>
  );
};

interface OccupancySlice { label: string; count: number; color: string }

/** Table occupancy donut (SVG stroke segments) with legend. Empty state when no tables. */
export const OccupancyDonut: React.FC<{ slices: OccupancySlice[]; centerLabel: string; centerValue: string }> = ({
  slices,
  centerLabel,
  centerValue,
}) => {
  const { t } = useLanguage();
  const total = slices.reduce((s, x) => s + x.count, 0);
  const r = 52;
  const c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <div className="flex flex-col items-start gap-3 min-[480px]:flex-row min-[480px]:items-center min-[480px]:gap-4 min-w-0">
      <svg viewBox="0 0 128 128" className="w-28 h-28 sm:w-32 sm:h-32 shrink-0 -rotate-90" role="img" aria-label={centerLabel}>
        <circle cx="64" cy="64" r={r} fill="none" className="chart-track" strokeWidth="14" />
        {total > 0 &&
          slices.map(s => {
            const frac = s.count / total;
            const dash = frac * c;
            const el = (
              <circle
                key={s.label}
                cx="64"
                cy="64"
                r={r}
                fill="none"
                style={{ stroke: s.color }}
                strokeWidth="14"
                strokeDasharray={`${Math.max(0, dash - 2)} ${c - dash + 2}`}
                strokeDashoffset={-offset}
                className="donut-seg"
              />
            );
            offset += dash;
            return el;
          })}
      </svg>
      <div className="min-w-0">
        <div dir="ltr" className="text-2xl font-black money-num tabular-nums tracking-normal text-stone-900 dark:text-white inline-block">{total > 0 ? centerValue : '—'}</div>
        <div className="text-[11px] font-bold text-stone-500 dark:text-stone-400 mb-2">{centerLabel}</div>
        {total === 0 ? (
          <p className="text-xs text-stone-400">{t('No tables yet — add tables from the Tables screen.', 'ابھی کوئی ٹیبل نہیں — ٹیبلز اسکرین سے شامل کریں۔', 'لا توجد طاولات بعد.')}</p>
        ) : (
          <ul className="space-y-1">
            {slices.map(s => (
              <li key={s.label} className="flex items-center gap-2 text-xs font-bold text-stone-600 dark:text-stone-300">
                <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: s.color }} />
                <span className="truncate">{s.label}</span>
                <span className="ms-auto font-mono tabular-nums">{s.count}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};

interface TopItem { name: string; nameUrdu?: string; qty: number; revenue: number }

/** Top-selling items as animated horizontal bars (revenue-scaled). */
export const TopItemsBars: React.FC<{ items: TopItem[]; formatMoney: (n: number) => string }> = ({ items, formatMoney }) => {
  const { t, language, isRoman } = useLanguage();
  const max = Math.max(...items.map(i => i.revenue), 1);
  if (items.length === 0) {
    return (
      <p className="text-xs text-stone-400 py-6 text-center">
        {isRoman
          ? 'Aaj abhi koi sale nahi — pehle orders ke baad top items yahan nazar aayenge.'
          : t('No sales yet today — top items will appear after the first orders.', 'آج ابھی کوئی سیل نہیں — پہلے آرڈرز کے بعد ٹاپ آئٹمز نظر آئیں گے۔', 'لا مبيعات بعد اليوم.')}
      </p>
    );
  }
  return (
    <ul className="space-y-2.5">
      {items.map((it, idx) => (
        <li key={`${it.name}-${idx}`}>
          <div className="flex items-baseline justify-between gap-2 text-xs">
            <span className="font-bold text-stone-700 dark:text-stone-200 truncate min-w-0 flex-1">
              <span className="font-mono text-amber-700 dark:text-amber-400 me-1.5">{idx + 1}.</span>
              {language === 'ur' || language === 'ar' ? it.nameUrdu || it.name : it.name}
            </span>
            <span dir="ltr" className="money-num tabular-nums tracking-normal text-stone-500 dark:text-stone-400 shrink-0 inline-block">
              {it.qty} × · {formatMoney(it.revenue)}
            </span>
          </div>
          <div className="h-2 mt-1 rounded-full bg-stone-200/70 dark:bg-stone-800 overflow-hidden">
            <div
              className="chart-bar-grow h-full rounded-full"
              style={{
                width: `${Math.max(4, (it.revenue / max) * 100)}%`,
                background: idx === 0 ? 'linear-gradient(90deg,var(--chart-emerald),var(--chart-gold))' : 'linear-gradient(90deg,var(--chart-emerald),var(--chart-emerald-soft))',
                animationDelay: `${idx * 70}ms`,
              }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
};

/** Hourly orders mini bar chart (peak hour highlighted). Zero orders = empty state, no bars, no peak label. */
export const HourlyBars: React.FC<{ buckets: { hour: string; orders: number; peak?: string }[] }> = ({ buckets }) => {
  const { t, isRoman } = useLanguage();
  const max = Math.max(...buckets.map(b => b.orders), 0);
  if (max === 0) {
    return (
      <p className="text-xs text-stone-400 py-6 text-center">
        {isRoman
          ? 'Aaj abhi koi order nahi — pehla order aate hi peak hours yahan nazar aayenge.'
          : t('No orders yet today — peak hours will chart here.', 'آج ابھی آرڈرز نہیں — پیک اوقات یہاں نظر آئیں گے۔', 'لا طلبات بعد اليوم.')}
      </p>
    );
  }
  return (
    <div className="flex items-end gap-1 sm:gap-1.5 h-28 overflow-hidden" role="img" aria-label={t('Hourly orders', 'فی گھنٹہ آرڈرز', 'الطلبات بالساعة')}>
      {buckets.map((b, i) => (
        <div key={b.hour} className="flex-1 flex flex-col items-center gap-1 min-w-0" title={`${b.hour}: ${b.orders}`}>
          <span className="text-[11px] font-mono font-bold text-stone-500 dark:text-stone-400">{b.orders > 0 ? b.orders : ''}</span>
          <div
            className="chart-bar-grow w-full rounded-t-lg"
            style={{
              // Zero-order hours get zero height — no stub bar implying an order.
              height: `${b.orders > 0 ? Math.max(8, (b.orders / max) * 72) : 0}px`,
              background: b.peak ? 'linear-gradient(180deg,var(--chart-gold),var(--chart-gold-soft))' : 'linear-gradient(180deg,var(--chart-emerald-soft),var(--chart-emerald))',
              animationDelay: `${i * 40}ms`,
            }}
          />
          <span className={`text-[11px] font-bold text-stone-400 whitespace-nowrap ${i % 2 === 1 ? 'hidden min-[520px]:block' : ''}`}>{b.hour.replace(' ', '\u00a0')}</span>
        </div>
      ))}
    </div>
  );
};
