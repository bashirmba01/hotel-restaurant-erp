import React, { useEffect, useMemo, useState } from 'react';
import {
  Calculator, LayoutGrid, Users, CalendarClock, PackagePlus, Trash2,
  Plus, Save, X, AlertTriangle, CheckCircle2, Clock3, TrendingUp,
} from 'lucide-react';
import { dataService } from '../../services/dataService';
import { useLanguage } from '../../context/LanguageContext';
import { formatMoney } from '../../utils/money';
import { InlineAdd, createTableInline, createDishInline, createRawInline } from '../common/InlineAdd';
import { buildReservationConfirmParams, buildReservationConfirmText, resolveWaAutoSend } from '../../utils/whatsappCloud';
import {
  computeDishCost, foodCostBand, foodCostSummary, suggestedPrice,
  tableAnalytics, formatHourLabel, waiterPerformance,
  waitlistQueue, estimatedWaitMins, reservationSummary,
  comboRegularPrice, comboSavings, comboFoodCost, comboActiveOn,
  wastageSummary,
} from '../../utils/advanced';
import type {
  ComboDeal, MenuItem, RecipeBOMItem, ReservationStatus, TableReservation, WastageType,
} from '../../types';

/**
 * Advanced Ops — recipe costing & food-cost %, table turnover + peak
 * analytics, waiter performance, reservations/waitlist, combo builder and
 * wastage log. Every number comes from src/utils/advanced.ts (shared with
 * the acceptance suite) over real dataService records.
 */

type AdvTab = 'costing' | 'tables' | 'waiters' | 'reservations' | 'combos' | 'wastage';

const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const BAND_STYLE: Record<string, string> = {
  excellent: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30',
  healthy: 'bg-teal-500/15 text-teal-600 dark:text-teal-300 border-teal-500/30',
  watch: 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/30',
  danger: 'bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/30',
  no_recipe: 'bg-stone-500/15 text-stone-500 dark:text-stone-400 border-stone-500/30',
};

const inputCls = 'w-full min-h-[44px] px-3 py-2 rounded-xl bg-white dark:bg-stone-950 border border-stone-300 dark:border-stone-700 text-sm text-stone-900 dark:text-stone-100';
const labelCls = 'block text-[11px] font-black uppercase tracking-wide text-stone-500 dark:text-stone-400 mb-1';

export const AdvancedOpsView: React.FC<{ onSeatTable?: (tableId: string) => void }> = ({ onSeatTable }) => {
  const { t, language } = useLanguage();
  const isEn = language === 'en' || language === 'ru';
  const [tab, setTab] = useState<AdvTab>('costing');
  const [version, setVersion] = useState(0);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    const refresh = () => setVersion(v => v + 1);
    window.addEventListener('restaurant_data_updated', refresh);
    window.addEventListener('restaurant_db_ready', refresh);
    return () => {
      window.removeEventListener('restaurant_data_updated', refresh);
      window.removeEventListener('restaurant_db_ready', refresh);
    };
  }, []);

  const settings = dataService.getSettings();
  const menuItems = useMemo(() => dataService.getMenuItems(), [version]);
  const rawMaterials = useMemo(() => dataService.getRawMaterials(), [version]);
  const orders = useMemo(() => dataService.getOrders(), [version]);
  const tables = useMemo(() => dataService.getTables(), [version]);
  const employees = useMemo(() => dataService.getEmployees(), [version]);
  const reservations = useMemo(() => dataService.getReservations(), [version]);
  const combos = useMemo(() => dataService.getCombos(), [version]);
  const wastage = useMemo(() => dataService.getWastageLog(), [version]);

  const showToast = (msg: string) => { setToast(msg); setTimeout(() => setToast(null), 2600); };
  const money = (n: number) => formatMoney(n, settings);

  const tabs: { id: AdvTab; label: string; icon: React.ReactNode }[] = [
    { id: 'costing', label: t('Recipe Costing', 'ریسیپی لاگت', 'تكلفة الوصفات'), icon: <Calculator className="h-4 w-4" /> },
    { id: 'tables', label: t('Table Analytics', 'ٹیبل تجزیہ', 'تحليل الطاولات'), icon: <LayoutGrid className="h-4 w-4" /> },
    { id: 'waiters', label: t('Waiter Report', 'ویٹر رپورٹ', 'تقرير النادلين'), icon: <Users className="h-4 w-4" /> },
    { id: 'reservations', label: t('Reservations', 'ریزرویشن', 'الحجوزات'), icon: <CalendarClock className="h-4 w-4" /> },
    { id: 'combos', label: t('Combos & Deals', 'کومبو ڈیلز', 'العروض'), icon: <PackagePlus className="h-4 w-4" /> },
    { id: 'wastage', label: t('Wastage Log', 'ضیاع لاگ', 'سجل الهدر'), icon: <Trash2 className="h-4 w-4" /> },
  ];

  return (
    <div className="space-y-4">
      {toast && (
        <div className="fixed top-20 end-4 z-[200] px-4 py-3 rounded-2xl bg-stone-900 text-white text-sm font-bold shadow-xl" role="status">{toast}</div>
      )}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Advanced operations">
        {tabs.map(tb => (
          <button
            key={tb.id}
            type="button"
            role="tab"
            aria-selected={tab === tb.id}
            onClick={() => setTab(tb.id)}
            className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-sm font-black inline-flex items-center gap-2 cursor-pointer transition-colors ${
              tab === tb.id
                ? 'bg-amber-500 text-stone-950 border-amber-600'
                : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-800 text-stone-700 dark:text-stone-300 hover:border-amber-500/50'
            }`}
          >
            {tb.icon}{tb.label}
          </button>
        ))}
      </div>

      {tab === 'costing' && (
        <CostingTab menuItems={menuItems} rawMaterials={rawMaterials} orders={orders} money={money} isEn={isEn} t={t} onSaved={showToast} />
      )}
      {tab === 'tables' && <TablesTab orders={orders} tables={tables} money={money} isEn={isEn} t={t} />}
      {tab === 'waiters' && <WaitersTab orders={orders} employees={employees} money={money} isEn={isEn} t={t} />}
      {tab === 'reservations' && (
        <ReservationsTab reservations={reservations} tables={tables} orders={orders} isEn={isEn} t={t} onSaved={showToast} onSeatTable={onSeatTable} />
      )}
      {tab === 'combos' && (
        <CombosTab combos={combos} menuItems={menuItems} rawMaterials={rawMaterials} money={money} isEn={isEn} t={t} onSaved={showToast} />
      )}
      {tab === 'wastage' && (
        <WastageTab wastage={wastage} rawMaterials={rawMaterials} menuItems={menuItems} orders={orders} money={money} isEn={isEn} t={t} onSaved={showToast} />
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
const CostingTab: React.FC<any> = ({ menuItems, rawMaterials, orders, money, isEn, t, onSaved }) => {
  const [targetPct, setTargetPct] = useState(30);
  const [editDishId, setEditDishId] = useState<string>('');
  const [bomDraft, setBomDraft] = useState<RecipeBOMItem[]>([]);

  const costs = useMemo(
    () => menuItems.map((m: MenuItem) => computeDishCost(m, rawMaterials)).sort((a: any, b: any) => b.foodCostPct - a.foodCostPct),
    [menuItems, rawMaterials],
  );
  const summary = useMemo(() => foodCostSummary(menuItems, rawMaterials, orders), [menuItems, rawMaterials, orders]);
  const editDish = menuItems.find((m: MenuItem) => m.id === editDishId);

  const openEditor = (dish: MenuItem) => {
    setEditDishId(dish.id);
    setBomDraft((dish.recipeBOM || []).map(b => ({ ...b })));
  };

  const saveRecipe = () => {
    if (!editDish) return;
    const clean = bomDraft.filter(b => b.rawMaterialId && b.qtyRequired > 0);
    const cost = computeDishCost({ ...editDish, recipeBOM: clean }, rawMaterials);
    dataService.saveMenuItem({ ...editDish, recipeBOM: clean, costPrice: Math.round(cost.recipeCost) });
    onSaved(isEn ? `Recipe saved — cost ${money(cost.recipeCost)} (${cost.foodCostPct}%)` : 'ریسیپی محفوظ ہو گئی');
    setEditDishId('');
  };

  const applySuggestedPrice = (dishId: string, price: number) => {
    const dish = menuItems.find((m: MenuItem) => m.id === dishId);
    if (!dish || price <= 0) return;
    dataService.saveMenuItem({ ...dish, price });
    onSaved(isEn ? `${dish.name} price set to ${money(price)}` : 'قیمت مقرر ہو گئی');
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        {[
          { label: t('Avg Food Cost %', 'اوسط فوڈ کاسٹ', 'متوسط تكلفة الطعام'), value: `${summary.avgFoodCostPct}%` },
          { label: t('Sales-weighted Food Cost', 'فروخت پر فوڈ کاسٹ', 'التكلفة المرجحة'), value: `${summary.salesWeightedFoodCostPct}%` },
          { label: t('Dishes in Danger (>40%)', 'خطرے والی ڈشز', 'أطباق خطرة'), value: String(summary.dangerCount) },
          { label: t('Dishes without Recipe', 'بغیر ریسیپی ڈشز', 'بدون وصفة'), value: String(summary.dishesWithoutRecipe) },
        ].map(card => (
          <div key={card.label} className="p-4 rounded-3xl bg-white dark:bg-stone-900/90 border border-stone-200 dark:border-stone-800">
            <p className="text-[11px] font-black uppercase tracking-wide text-stone-500 dark:text-stone-400">{card.label}</p>
            <p className="text-2xl font-black mt-1 money-num">{card.value}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-end gap-3 p-4 rounded-3xl bg-white dark:bg-stone-900/90 border border-stone-200 dark:border-stone-800">
        <div>
          <label className={labelCls} htmlFor="adv-target-pct">{t('Target Food Cost %', 'ہدف فوڈ کاسٹ %', 'نسبة التكلفة المستهدفة')}</label>
          <input id="adv-target-pct" type="number" min={5} max={80} value={targetPct}
            onChange={e => setTargetPct(Math.max(5, Math.min(80, Number(e.target.value) || 30)))} className={inputCls + ' w-28'} />
        </div>
        <p className="text-xs text-stone-500 dark:text-stone-400 max-w-md">
          {t('Suggested price = recipe cost ÷ target %. Bands: ≤25% excellent, ≤32% healthy, ≤40% watch, above = danger.',
            'تجویز کردہ قیمت = ریسیپی لاگت ÷ ہدف فیصد۔ 40% سے اوپر خطرہ ہے۔',
            'السعر المقترح = التكلفة ÷ النسبة المستهدفة.')}
        </p>
      </div>

      <div className="rounded-3xl bg-white dark:bg-stone-900/90 border border-stone-200 dark:border-stone-800 overflow-x-auto max-w-full">
        <table className="w-full min-w-[760px] text-sm">
          <thead>
            <tr className="text-start text-[11px] uppercase tracking-wide text-stone-500 dark:text-stone-400 border-b border-stone-200 dark:border-stone-800">
              <th className="py-3 px-3 text-start">{t('Dish', 'ڈش', 'الطبق')}</th>
              <th className="py-3 px-3 text-end">{t('Price', 'قیمت', 'السعر')}</th>
              <th className="py-3 px-3 text-end">{t('Recipe Cost', 'ریسیپی لاگت', 'التكلفة')}</th>
              <th className="py-3 px-3 text-end">{t('Food Cost %', 'فوڈ کاسٹ %', 'النسبة')}</th>
              <th className="py-3 px-3 text-end">{t('Margin', 'منافع', 'الهامش')}</th>
              <th className="py-3 px-3 text-end">{t('Suggested Price', 'تجویز قیمت', 'السعر المقترح')}</th>
              <th className="py-3 px-3 text-end">{t('Actions', 'اعمال', 'إجراءات')}</th>
            </tr>
          </thead>
          <tbody>
            {costs.map((c: any) => {
              const band = foodCostBand(c);
              const sugg = suggestedPrice(c.recipeCost, targetPct);
              return (
                <tr key={c.menuItemId} className="border-b border-stone-100 dark:border-stone-800/60">
                  <td className="py-2.5 px-3 font-bold">
                    {c.name}
                    <span className={`ms-2 px-2 py-0.5 rounded-full border text-[10px] font-black ${BAND_STYLE[band]}`}>{band.replace('_', ' ')}</span>
                  </td>
                  <td className="py-2.5 px-3 text-end money-num">{money(c.price)}</td>
                  <td className="py-2.5 px-3 text-end money-num">{c.hasRecipe ? money(c.recipeCost) : '—'}</td>
                  <td className="py-2.5 px-3 text-end money-num font-black">{c.hasRecipe ? `${c.foodCostPct}%` : '—'}</td>
                  <td className="py-2.5 px-3 text-end money-num">{c.hasRecipe ? `${money(c.grossMargin)} (${c.marginPct}%)` : '—'}</td>
                  <td className="py-2.5 px-3 text-end money-num">{c.hasRecipe ? money(sugg) : '—'}</td>
                  <td className="py-2.5 px-3 text-end whitespace-nowrap">
                    <button type="button" onClick={() => openEditor(menuItems.find((m: MenuItem) => m.id === c.menuItemId))}
                      className="min-h-[40px] px-3 py-1.5 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 text-xs font-black cursor-pointer">
                      {t('Recipe', 'ریسیپی', 'الوصفة')}
                    </button>
                    {c.hasRecipe && sugg !== c.price && (
                      <button type="button" onClick={() => applySuggestedPrice(c.menuItemId, sugg)}
                        className="min-h-[40px] ms-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-xs font-black cursor-pointer">
                        {t('Apply Price', 'قیمت لگائیں', 'تطبيق السعر')}
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {editDish && (
        <div className="fixed inset-0 z-[70] bg-black/60 flex items-end sm:items-center justify-center p-3" role="dialog" aria-modal="true" aria-label="Recipe editor">
          <div className="w-full max-w-2xl max-h-[92dvh] overflow-y-auto rounded-3xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-black text-lg">{t('Recipe', 'ریسیپی', 'الوصفة')}: {editDish.name}</h3>
              <button type="button" onClick={() => setEditDishId('')} className="min-h-[40px] min-w-[40px] p-2 rounded-lg border border-stone-300 dark:border-stone-700 cursor-pointer" aria-label="Close"><X className="h-4 w-4" /></button>
            </div>
            {bomDraft.map((b, i) => (
              <div key={i} className="grid grid-cols-[1fr_110px_110px_44px] gap-2 items-end">
                <div>
                  <label className={labelCls}>{t('Ingredient', 'اجزاء', 'المكون')}</label>
                  <select value={b.rawMaterialId} className={inputCls}
                    onChange={e => {
                      const raw = rawMaterials.find((r: any) => r.id === e.target.value);
                      setBomDraft(prev => prev.map((x, j) => j === i ? { ...x, rawMaterialId: e.target.value, rawMaterialName: raw?.name || '', unit: raw?.unit || x.unit } : x));
                    }}>
                    <option value="">—</option>
                    {rawMaterials.map((r: any) => <option key={r.id} value={r.id}>{r.name} ({r.unit})</option>)}
                  </select>
                </div>
                <div>
                  <label className={labelCls}>{t('Qty', 'مقدار', 'الكمية')}</label>
                  <input type="number" min={0} step="0.01" value={b.qtyRequired} className={inputCls}
                    onChange={e => setBomDraft(prev => prev.map((x, j) => j === i ? { ...x, qtyRequired: Number(e.target.value) || 0 } : x))} />
                </div>
                <div>
                  <label className={labelCls}>{t('Unit', 'یونٹ', 'الوحدة')}</label>
                  <select value={b.unit} className={inputCls}
                    onChange={e => setBomDraft(prev => prev.map((x, j) => j === i ? { ...x, unit: e.target.value } : x))}>
                    {['kg', 'g', 'liter', 'ml', 'piece', 'dozen', 'packet'].map(u => <option key={u} value={u}>{u}</option>)}
                  </select>
                </div>
                <button type="button" aria-label="Remove ingredient"
                  onClick={() => setBomDraft(prev => prev.filter((_, j) => j !== i))}
                  className="min-h-[44px] min-w-[44px] p-2 rounded-xl bg-rose-500/10 text-rose-500 border border-rose-500/30 cursor-pointer inline-flex items-center justify-center">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setBomDraft(prev => [...prev, { rawMaterialId: '', rawMaterialName: '', qtyRequired: 0, unit: 'kg' }])}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-dashed border-stone-400 dark:border-stone-600 text-sm font-black cursor-pointer inline-flex items-center gap-2">
                <Plus className="h-4 w-4" />{t('Add Ingredient', 'جز شامل کریں', 'إضافة مكون')}
              </button>
              <InlineAdd
                label={t('Naya Ingredient Add Karein', 'نیا اجزاء شامل کریں')}
                title={t('Naya Ingredient Add Karein', 'نیا اجزاء شامل کریں')}
                saveLabel={t('Save & Select', 'محفوظ کر کے منتخب کریں')}
                cancelLabel={t('Cancel', 'منسوخ')}
                fields={[
                  { key: 'name', label: t('Ingredient Name', 'اجزاء کا نام'), required: true },
                  { key: 'unit', label: t('Unit', 'یونٹ'), type: 'select', options: ['kg','g','liter','ml','piece','packet'].map(u => ({ value: u, label: u })) },
                ]}
                onSave={(v) => {
                  const raw = createRawInline(v.name, v.unit as any);
                  onSaved?.();
                  setBomDraft(prev => [...prev, { rawMaterialId: raw.id, rawMaterialName: raw.name, qtyRequired: 0.1, unit: raw.unit }]);
                }}
              />
            </div>
            {(() => {
              const draftCost = computeDishCost({ ...editDish, recipeBOM: bomDraft.filter(b => b.rawMaterialId) }, rawMaterials);
              return (
                <p className="text-sm font-bold">
                  {t('Recipe cost', 'ریسیپی لاگت', 'التكلفة')}: <span className="money-num">{money(draftCost.recipeCost)}</span>
                  {' · '}{t('Food cost', 'فوڈ کاسٹ', 'النسبة')}: <span className="money-num">{draftCost.foodCostPct}%</span>
                  {' · '}{t('Suggested', 'تجویز', 'المقترح')}: <span className="money-num">{money(suggestedPrice(draftCost.recipeCost, targetPct))}</span>
                </p>
              );
            })()}
            <div className="flex gap-2 justify-end">
              <button type="button" onClick={() => setEditDishId('')} className="min-h-[44px] px-4 py-2 rounded-xl border border-stone-300 dark:border-stone-700 font-black cursor-pointer">{t('Cancel', 'منسوخ', 'إلغاء')}</button>
              <button type="button" onClick={saveRecipe} className="min-h-[44px] px-5 py-2 rounded-xl bg-emerald-600 text-white font-black cursor-pointer inline-flex items-center gap-2">
                <Save className="h-4 w-4" />{t('Save Recipe', 'ریسیپی محفوظ', 'حفظ')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
const TablesTab: React.FC<any> = ({ orders, tables, money, isEn, t }) => {
  const a = useMemo(() => tableAnalytics(orders, tables), [orders, tables]);
  const maxPeak = Math.max(1, ...a.peakHours.map(p => p.orders));
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        {[
          { label: t('Total Table Sessions', 'کل ٹیبل سیشنز', 'إجمالي الجلسات'), value: String(a.totalSessions) },
          { label: t('Avg Dwell (mins)', 'اوسط قیام (منٹ)', 'متوسط البقاء'), value: String(a.avgDwellMins) },
          { label: t('Turns / Table / Day', 'روزانہ ٹرنز', 'الدوران اليومي'), value: String(a.avgTurnsPerTablePerDay) },
          { label: t('Peak Hour', 'مصروف ترین گھنٹہ', 'ساعة الذروة'), value: a.peakHour ? `${formatHourLabel(a.peakHour.hour)} (${a.peakHour.orders})` : '—' },
        ].map(card => (
          <div key={card.label} className="p-4 rounded-3xl bg-white dark:bg-stone-900/90 border border-stone-200 dark:border-stone-800">
            <p className="text-[11px] font-black uppercase tracking-wide text-stone-500 dark:text-stone-400">{card.label}</p>
            <p className="text-2xl font-black mt-1 money-num">{card.value}</p>
          </div>
        ))}
      </div>

      <div className="p-4 rounded-3xl bg-white dark:bg-stone-900/90 border border-stone-200 dark:border-stone-800">
        <h3 className="font-black mb-3 inline-flex items-center gap-2"><TrendingUp className="h-4 w-4" />{t('Peak Hours (orders by hour)', 'مصروف اوقات', 'ساعات الذروة')}</h3>
        <div className="flex items-end gap-1 h-32" role="img" aria-label="Peak hours chart">
          {a.peakHours.map(p => (
            <div key={p.hour} className="flex-1 flex flex-col items-center gap-1 min-w-0" title={`${formatHourLabel(p.hour)}: ${p.orders} orders, ${money(p.revenue)}`}>
              <div className={`w-full rounded-t-md ${a.peakHour && p.hour === a.peakHour.hour ? 'bg-amber-500' : 'bg-emerald-500/60'}`}
                style={{ height: `${Math.max(3, (p.orders / maxPeak) * 100)}%` }} />
              <span className="text-[9px] text-stone-500 hidden min-[520px]:block">{p.hour}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-3xl bg-white dark:bg-stone-900/90 border border-stone-200 dark:border-stone-800 overflow-x-auto max-w-full">
        <table className="w-full min-w-[680px] text-sm">
          <thead>
            <tr className="text-[11px] uppercase tracking-wide text-stone-500 dark:text-stone-400 border-b border-stone-200 dark:border-stone-800">
              <th className="py-3 px-3 text-start">{t('Table', 'ٹیبل', 'الطاولة')}</th>
              <th className="py-3 px-3 text-end">{t('Sessions', 'سیشنز', 'الجلسات')}</th>
              <th className="py-3 px-3 text-end">{t('Revenue', 'آمدن', 'الإيرادات')}</th>
              <th className="py-3 px-3 text-end">{t('Avg Bill', 'اوسط بل', 'متوسط الفاتورة')}</th>
              <th className="py-3 px-3 text-end">{t('Avg Dwell', 'اوسط قیام', 'متوسط البقاء')}</th>
              <th className="py-3 px-3 text-end">{t('Turns/Day', 'ٹرنز/دن', 'الدوران')}</th>
            </tr>
          </thead>
          <tbody>
            {a.rows.map(r => (
              <tr key={r.tableId} className="border-b border-stone-100 dark:border-stone-800/60">
                <td className="py-2.5 px-3 font-bold">{r.tableNumber}</td>
                <td className="py-2.5 px-3 text-end money-num">{r.sessions}</td>
                <td className="py-2.5 px-3 text-end money-num">{money(r.revenue)}</td>
                <td className="py-2.5 px-3 text-end money-num">{money(r.avgBill)}</td>
                <td className="py-2.5 px-3 text-end money-num">{r.avgDwellMins ? `${r.avgDwellMins}m` : '—'}</td>
                <td className="py-2.5 px-3 text-end money-num">{r.turnsPerDay}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-stone-500 dark:text-stone-400">{isEn ? `Based on ${a.daysCovered} day(s) of dine-in orders. Dwell = order time → settle time.` : `قیام = آرڈر سے بل ادائیگی تک کا وقت (${a.daysCovered} دن کا ڈیٹا)۔`}</p>
    </div>
  );
};

// ---------------------------------------------------------------------------
const WaitersTab: React.FC<any> = ({ orders, employees, money, t }) => {
  const rows = useMemo(() => waiterPerformance(orders, employees), [orders, employees]);
  const top = rows[0];
  return (
    <div className="space-y-4">
      {top && top.orders > 0 && (
        <div className="p-4 rounded-3xl bg-amber-500/10 border border-amber-500/30 flex items-center gap-3">
          <TrendingUp className="h-6 w-6 text-amber-500" />
          <p className="font-black">{t('Top performer', 'بہترین ویٹر', 'الأفضل')}: {top.waiterName} — {money(top.sales)} · {top.orders} {t('orders', 'آرڈرز', 'طلبات')}</p>
        </div>
      )}
      <div className="rounded-3xl bg-white dark:bg-stone-900/90 border border-stone-200 dark:border-stone-800 overflow-x-auto max-w-full">
        <table className="w-full min-w-[760px] text-sm">
          <thead>
            <tr className="text-[11px] uppercase tracking-wide text-stone-500 dark:text-stone-400 border-b border-stone-200 dark:border-stone-800">
              <th className="py-3 px-3 text-start">{t('Waiter', 'ویٹر', 'النادل')}</th>
              <th className="py-3 px-3 text-end">{t('Orders', 'آرڈرز', 'الطلبات')}</th>
              <th className="py-3 px-3 text-end">{t('Sales', 'فروخت', 'المبيعات')}</th>
              <th className="py-3 px-3 text-end">{t('Avg Bill', 'اوسط بل', 'متوسط الفاتورة')}</th>
              <th className="py-3 px-3 text-end">{t('Tables', 'ٹیبلز', 'الطاولات')}</th>
              <th className="py-3 px-3 text-end">{t('Items', 'اشیاء', 'الأصناف')}</th>
              <th className="py-3 px-3 text-end">{t('Avg Serve', 'اوسط سروس', 'متوسط الخدمة')}</th>
              <th className="py-3 px-3 text-end">{t('Commission', 'کمیشن', 'العمولة')}</th>
              <th className="py-3 px-3 text-end">{t('Cancelled', 'منسوخ', 'الملغاة')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.waiterId || r.waiterName} className="border-b border-stone-100 dark:border-stone-800/60">
                <td className="py-2.5 px-3 font-bold">{r.waiterName}</td>
                <td className="py-2.5 px-3 text-end money-num">{r.orders}</td>
                <td className="py-2.5 px-3 text-end money-num">{money(r.sales)}</td>
                <td className="py-2.5 px-3 text-end money-num">{money(r.avgBill)}</td>
                <td className="py-2.5 px-3 text-end money-num">{r.tablesServed}</td>
                <td className="py-2.5 px-3 text-end money-num">{r.itemsSold}</td>
                <td className="py-2.5 px-3 text-end money-num">{r.avgServeMins ? `${r.avgServeMins}m` : '—'}</td>
                <td className="py-2.5 px-3 text-end money-num">{money(r.commissionEarned)}</td>
                <td className="py-2.5 px-3 text-end money-num">{r.cancelledOrders}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
const ReservationsTab: React.FC<any> = ({ reservations, tables, orders, isEn, t, onSaved, onSeatTable }) => {
  const [day, setDay] = useState(todayKey());
  const [form, setForm] = useState({ customerName: '', customerPhone: '', partySize: 2, tableId: '', date: todayKey(), time: '19:00', status: 'confirmed' as ReservationStatus, notes: '' });
  const [conflictMsg, setConflictMsg] = useState('');

  const dayList = useMemo(
    () => reservations.filter((r: TableReservation) => r.reservedFor.slice(0, 10) === day)
      .sort((a: TableReservation, b: TableReservation) => a.reservedFor.localeCompare(b.reservedFor)),
    [reservations, day],
  );
  const summary = useMemo(() => reservationSummary(reservations, day), [reservations, day]);
  const queue = useMemo(() => waitlistQueue(reservations.filter((r: TableReservation) => r.reservedFor.slice(0, 10) === day)), [reservations, day]);
  const analytics = useMemo(() => tableAnalytics(orders, tables), [orders, tables]);
  const vacantCount = tables.filter((tb: any) => tb.status === 'vacant').length;

  // Reservation-confirm WhatsApp: only after a successful save of a
  // CONFIRMED reservation, only behind the per-event auto toggle
  // (default OFF). Waitlist saves never send the confirm template.
  const maybeSendReservationConfirm = (r: TableReservation) => {
    if (r.status !== 'confirmed' || !r.customerPhone) return;
    const waSettings = dataService.getSettings();
    if (!resolveWaAutoSend(waSettings, 'reservation_confirm')) return;
    void dataService.sendWhatsAppMessage(
      r.customerPhone,
      buildReservationConfirmText(r, waSettings),
      'reservation_confirm',
      { templateParams: buildReservationConfirmParams(r, waSettings) },
    ).then(waRes => {
      onSaved(waRes.ok
        ? (isEn ? 'Reservation saved · WhatsApp confirmation sent ✓' : 'ریزرویشن محفوظ · واٹس ایپ کنفرمیشن بھیج دی گئی ✓')
        : (isEn ? `Reservation saved · WhatsApp confirmation failed: ${waRes.error || ''}` : 'ریزرویشن محفوظ · واٹس ایپ کنفرمیشن ناکام ہوئی'));
    });
  };

  const submit = () => {
    if (!form.customerName.trim() || !form.customerPhone.trim()) { setConflictMsg(isEn ? 'Name and phone are required.' : 'نام اور فون ضروری ہیں۔'); return; }
    const table = tables.find((tb: any) => tb.id === form.tableId);
    const res: TableReservation = {
      id: `res_${Date.now()}`,
      customerName: form.customerName.trim(),
      customerPhone: form.customerPhone.trim(),
      partySize: Math.max(1, form.partySize || 1),
      tableId: form.tableId || undefined,
      tableNumber: table?.tableNumber,
      reservedFor: `${form.date}T${form.time}:00`,
      status: form.status,
      notes: form.notes.trim() || undefined,
      createdAt: new Date().toISOString(),
    };
    const result = dataService.saveReservation(res);
    if (!result.ok) {
      setConflictMsg(isEn
        ? `Table ${table?.tableNumber} already booked near that time (${result.conflicts[0]?.customerName}). Pick another table/time or add to waitlist.`
        : 'یہ ٹیبل اس وقت پہلے سے بک ہے۔');
      return;
    }
    setConflictMsg('');
    setForm(f => ({ ...f, customerName: '', customerPhone: '', notes: '' }));
    onSaved(isEn ? 'Reservation saved' : 'ریزرویشن محفوظ ہو گئی');
    maybeSendReservationConfirm(res);
  };

  const setStatus = (r: TableReservation, status: ReservationStatus) => {
    const result = dataService.saveReservation({ ...r, status });
    if (!result.ok) { setConflictMsg(isEn ? 'Table conflict — cannot confirm.' : 'ٹیبل تنازعہ ہے۔'); return; }
    onSaved(isEn ? `Reservation ${status}` : 'حالت تبدیل ہو گئی');
    if (status === 'confirmed') maybeSendReservationConfirm({ ...r, status });
  };

  const seat = (r: TableReservation) => {
    const tableId = r.tableId || tables.find((tb: any) => tb.status === 'vacant' && tb.capacity >= r.partySize)?.id || tables.find((tb: any) => tb.status === 'vacant')?.id;
    if (!tableId) { setConflictMsg(isEn ? 'No vacant table right now.' : 'ابھی کوئی ٹیبل خالی نہیں۔'); return; }
    const seated = dataService.seatReservation(r.id, tableId);
    if (!seated) { setConflictMsg(isEn ? 'Could not seat — table conflict.' : 'بٹھایا نہیں جا سکا۔'); return; }
    onSaved(isEn ? `${r.customerName} seated at ${seated.tableNumber}` : 'مہمان بٹھا دیے گئے');
    if (onSeatTable) onSeatTable(tableId);
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        {[
          { label: t('Today Total', 'آج کل', 'إجمالي اليوم'), value: String(summary.total) },
          { label: t('Waiting', 'انتظار میں', 'في الانتظار'), value: String(summary.waiting) },
          { label: t('Seated', 'بٹھائے گئے', 'تم إجلاسهم'), value: String(summary.seated) },
          { label: t('Covers (guests)', 'مہمان', 'الضيوف'), value: String(summary.covers) },
        ].map(card => (
          <div key={card.label} className="p-4 rounded-3xl bg-white dark:bg-stone-900/90 border border-stone-200 dark:border-stone-800">
            <p className="text-[11px] font-black uppercase tracking-wide text-stone-500 dark:text-stone-400">{card.label}</p>
            <p className="text-2xl font-black mt-1 money-num">{card.value}</p>
          </div>
        ))}
      </div>

      <div className="p-4 rounded-3xl bg-white dark:bg-stone-900/90 border border-stone-200 dark:border-stone-800 space-y-3">
        <h3 className="font-black">{t('New Reservation / Waitlist', 'نئی ریزرویشن', 'حجز جديد')}</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          <div><label className={labelCls}>{t('Customer Name', 'نام', 'الاسم')}</label>
            <input value={form.customerName} list="adv-known-customers" onChange={e => setForm({ ...form, customerName: e.target.value })} className={inputCls} />
            <datalist id="adv-known-customers">{dataService.getCustomers().map(c => <option key={c.id} value={c.name}>{c.phone}</option>)}</datalist>
            <div className="mt-1.5">
              <InlineAdd
                label={t('Naya Customer Add Karein', 'نیا کسٹمر شامل کریں')}
                title={t('Naya Customer Add Karein', 'نیا کسٹمر شامل کریں')}
                saveLabel={t('Save & Select', 'محفوظ کر کے منتخب کریں')}
                cancelLabel={t('Cancel', 'منسوخ')}
                fields={[
                  { key: 'name', label: t('Customer Name', 'کسٹمر کا نام'), required: true },
                  { key: 'phone', label: t('Phone / WhatsApp', 'فون / واٹس ایپ'), type: 'tel', required: true },
                ]}
                onSave={(v) => { const c = dataService.addCustomer(v.name, v.phone); setForm(prev => ({ ...prev, customerName: c.name, customerPhone: c.phone })); }}
              />
            </div>
          </div>
          <div><label className={labelCls}>{t('Phone', 'فون', 'الهاتف')}</label>
            <input value={form.customerPhone} onChange={e => setForm({ ...form, customerPhone: e.target.value })} className={inputCls} inputMode="tel" /></div>
          <div><label className={labelCls}>{t('Party Size', 'افراد', 'عدد الضيوف')}</label>
            <input type="number" min={1} max={50} value={form.partySize} onChange={e => setForm({ ...form, partySize: Number(e.target.value) || 1 })} className={inputCls} /></div>
          <div><label className={labelCls}>{t('Table (optional)', 'ٹیبل', 'الطاولة')}</label>
            <select value={form.tableId} onChange={e => setForm({ ...form, tableId: e.target.value })} className={inputCls}>
              <option value="">{t('Any / assign later', 'بعد میں', 'لاحقًا')}</option>
              {tables.map((tb: any) => <option key={tb.id} value={tb.id}>{tb.tableNumber} ({tb.capacity}) — {tb.status}</option>)}
            </select>
            <div className="mt-1.5">
              <InlineAdd
                label={t('Nayi Table Add Karein', 'نئی ٹیبل شامل کریں')}
                title={t('Nayi Table Add Karein', 'نئی ٹیبل شامل کریں')}
                saveLabel={t('Save & Select', 'محفوظ کر کے منتخب کریں')}
                cancelLabel={t('Cancel', 'منسوخ')}
                fields={[
                  { key: 'label', label: t('Table Number / Label', 'ٹیبل نمبر'), required: true, placeholder: 'e.g. T-13' },
                  { key: 'capacity', label: t('Capacity (Persons)', 'گنجائش'), type: 'number', defaultValue: '4' },
                ]}
                onSave={(v) => { const tbl = createTableInline(v.label, Number(v.capacity) || 4); onSaved?.(); setForm(prev => ({ ...prev, tableId: tbl.id })); }}
              />
            </div>
          </div>
          <div><label className={labelCls}>{t('Date', 'تاریخ', 'التاريخ')}</label>
            <input type="date" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} className={inputCls} /></div>
          <div><label className={labelCls}>{t('Time', 'وقت', 'الوقت')}</label>
            <input type="time" value={form.time} onChange={e => setForm({ ...form, time: e.target.value })} className={inputCls} /></div>
          <div><label className={labelCls}>{t('Type', 'قسم', 'النوع')}</label>
            <select value={form.status} onChange={e => setForm({ ...form, status: e.target.value as ReservationStatus })} className={inputCls}>
              <option value="confirmed">{t('Confirmed booking', 'کنفرم بکنگ', 'حجز مؤكد')}</option>
              <option value="waiting">{t('Waitlist', 'ویٹ لسٹ', 'قائمة الانتظار')}</option>
            </select></div>
          <div><label className={labelCls}>{t('Notes', 'نوٹس', 'ملاحظات')}</label>
            <input value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} className={inputCls} /></div>
        </div>
        {conflictMsg && <p className="text-sm font-bold text-rose-500 inline-flex items-center gap-2" role="alert"><AlertTriangle className="h-4 w-4" />{conflictMsg}</p>}
        <button type="button" onClick={submit} className="min-h-[44px] px-5 py-2 rounded-xl bg-emerald-600 text-white font-black cursor-pointer inline-flex items-center gap-2">
          <Plus className="h-4 w-4" />{t('Save Reservation', 'محفوظ کریں', 'حفظ الحجز')}
        </button>
      </div>

      <div className="flex items-center gap-3">
        <label className={labelCls + ' mb-0'} htmlFor="adv-res-day">{t('Day', 'دن', 'اليوم')}</label>
        <input id="adv-res-day" type="date" value={day} onChange={e => setDay(e.target.value)} className={inputCls + ' w-44'} />
        <span className="text-xs text-stone-500 dark:text-stone-400">{t('Vacant tables now', 'خالی ٹیبلز', 'طاولات شاغرة')}: {vacantCount}</span>
      </div>

      <div className="rounded-3xl bg-white dark:bg-stone-900/90 border border-stone-200 dark:border-stone-800 overflow-x-auto max-w-full">
        <table className="w-full min-w-[820px] text-sm">
          <thead>
            <tr className="text-[11px] uppercase tracking-wide text-stone-500 dark:text-stone-400 border-b border-stone-200 dark:border-stone-800">
              <th className="py-3 px-3 text-start">{t('Time', 'وقت', 'الوقت')}</th>
              <th className="py-3 px-3 text-start">{t('Customer', 'گاہک', 'العميل')}</th>
              <th className="py-3 px-3 text-end">{t('Party', 'افراد', 'الضيوف')}</th>
              <th className="py-3 px-3 text-start">{t('Table', 'ٹیبل', 'الطاولة')}</th>
              <th className="py-3 px-3 text-start">{t('Status', 'حالت', 'الحالة')}</th>
              <th className="py-3 px-3 text-end">{t('Est. Wait', 'متوقع انتظار', 'الانتظار')}</th>
              <th className="py-3 px-3 text-end">{t('Actions', 'اعمال', 'إجراءات')}</th>
            </tr>
          </thead>
          <tbody>
            {dayList.map((r: TableReservation) => {
              const qIdx = queue.findIndex(q => q.id === r.id);
              return (
                <tr key={r.id} className="border-b border-stone-100 dark:border-stone-800/60">
                  <td className="py-2.5 px-3 money-num">{r.reservedFor.slice(11, 16)}</td>
                  <td className="py-2.5 px-3 font-bold">{r.customerName}<span className="block text-xs font-semibold text-stone-500">{r.customerPhone}{r.notes ? ` · ${r.notes}` : ''}</span></td>
                  <td className="py-2.5 px-3 text-end money-num">{r.partySize}</td>
                  <td className="py-2.5 px-3">{r.tableNumber || '—'}</td>
                  <td className="py-2.5 px-3"><span className="px-2 py-0.5 rounded-full border text-[11px] font-black bg-stone-500/10 border-stone-500/30">{r.status}</span></td>
                  <td className="py-2.5 px-3 text-end money-num">{qIdx >= 0 ? `${estimatedWaitMins(qIdx, analytics.avgDwellMins, vacantCount)}m` : '—'}</td>
                  <td className="py-2.5 px-3 text-end whitespace-nowrap">
                    {(r.status === 'waiting' || r.status === 'confirmed') && (
                      <>
                        <button type="button" onClick={() => seat(r)} className="min-h-[40px] px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-black cursor-pointer">{t('Seat', 'بٹھائیں', 'إجلاس')}</button>
                        {r.status === 'waiting' && (
                          <button type="button" onClick={() => setStatus(r, 'confirmed')} className="min-h-[40px] ms-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 text-xs font-black cursor-pointer">{t('Confirm', 'کنفرم', 'تأكيد')}</button>
                        )}
                        <button type="button" onClick={() => setStatus(r, 'cancelled')} className="min-h-[40px] ms-1.5 px-3 py-1.5 rounded-lg bg-rose-500/10 text-rose-500 border border-rose-500/30 text-xs font-black cursor-pointer">{t('Cancel', 'منسوخ', 'إلغاء')}</button>
                        <button type="button" onClick={() => setStatus(r, 'no_show')} className="min-h-[40px] ms-1.5 px-3 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 text-xs font-black cursor-pointer">{t('No-show', 'نہیں آئے', 'لم يحضر')}</button>
                      </>
                    )}
                    <button type="button" aria-label="Delete reservation" onClick={() => { dataService.deleteReservation(r.id); onSaved(isEn ? 'Reservation deleted' : 'حذف ہو گئی'); }}
                      className="min-h-[40px] min-w-[40px] ms-1.5 p-2 rounded-lg text-stone-500 hover:text-rose-500 cursor-pointer inline-flex items-center justify-center"><Trash2 className="h-4 w-4" /></button>
                  </td>
                </tr>
              );
            })}
            {dayList.length === 0 && (
              <tr><td colSpan={7} className="py-6 px-3 text-center text-stone-500">{t('No reservations for this day.', 'اس دن کوئی ریزرویشن نہیں۔', 'لا حجوزات اليوم.')}</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
const CombosTab: React.FC<any> = ({ combos, menuItems, rawMaterials, money, isEn, t, onSaved }) => {
  const [editing, setEditing] = useState<ComboDeal | null>(null);
  const blank = (): ComboDeal => ({
    id: `combo_${Date.now()}`, name: '', nameUrdu: '', items: [], comboPrice: 0,
    isActive: true, daysOfWeek: [], createdAt: new Date().toISOString(),
  });
  const draft = editing;
  const setDraft = (patch: Partial<ComboDeal>) => setEditing(prev => (prev ? { ...prev, ...patch } : prev));

  const save = () => {
    if (!draft) return;
    if (!draft.name.trim() || draft.items.length === 0 || draft.comboPrice <= 0) {
      onSaved(isEn ? 'Combo needs a name, at least one item and a price.' : 'نام، آئٹم اور قیمت ضروری ہیں۔');
      return;
    }
    dataService.saveCombo({ ...draft, name: draft.name.trim() });
    onSaved(isEn ? 'Combo saved — it now appears in POS' : 'کومبو محفوظ — POS میں نظر آئے گا');
    setEditing(null);
  };

  return (
    <div className="space-y-4">
      <button type="button" onClick={() => setEditing(blank())}
        className="min-h-[44px] px-5 py-2 rounded-xl bg-emerald-600 text-white font-black cursor-pointer inline-flex items-center gap-2">
        <Plus className="h-4 w-4" />{t('New Combo / Deal', 'نیا کومبو', 'عرض جديد')}
      </button>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {combos.map((c: ComboDeal) => {
          const regular = comboRegularPrice(c, menuItems);
          const saveAmt = comboSavings(c, menuItems);
          const cost = comboFoodCost(c, menuItems, rawMaterials);
          const fcPct = c.comboPrice > 0 ? Math.round((cost / c.comboPrice) * 1000) / 10 : 0;
          const live = comboActiveOn(c, new Date());
          return (
            <div key={c.id} className="p-4 rounded-3xl bg-white dark:bg-stone-900/90 border border-stone-200 dark:border-stone-800 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <h4 className="font-black">{isEn ? c.name : (c.nameUrdu || c.name)}</h4>
                <span className={`px-2 py-0.5 rounded-full border text-[10px] font-black ${live ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30' : 'bg-stone-500/15 text-stone-500 border-stone-500/30'}`}>
                  {live ? t('Live in POS', 'POS میں فعال', 'نشط') : t('Inactive', 'غیر فعال', 'غير نشط')}
                </span>
              </div>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                {c.items.map(ci => {
                  const item = menuItems.find((m: MenuItem) => m.id === ci.menuItemId);
                  return `${ci.qty}× ${item?.name || '?'}`;
                }).join(' + ')}
              </p>
              <p className="text-sm">
                <span className="money-num font-black text-lg">{money(c.comboPrice)}</span>{' '}
                <span className="money-num line-through text-stone-500">{money(regular)}</span>{' '}
                <span className="money-num font-bold text-emerald-600 dark:text-emerald-400">−{money(saveAmt)}</span>
              </p>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                {t('Food cost', 'فوڈ کاسٹ', 'التكلفة')}: <span className="money-num">{money(cost)} ({fcPct}%)</span>
                {c.validFrom || c.validTo ? ` · ${c.validFrom || '…'} → ${c.validTo || '…'}` : ''}
              </p>
              <div className="flex gap-2 pt-1">
                <button type="button" onClick={() => setEditing({ ...c, items: c.items.map(i => ({ ...i })) })}
                  className="min-h-[40px] px-3 py-1.5 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 text-xs font-black cursor-pointer">{t('Edit', 'ترمیم', 'تحرير')}</button>
                <button type="button" onClick={() => { dataService.saveCombo({ ...c, isActive: !c.isActive }); onSaved(isEn ? 'Combo updated' : 'اپڈیٹ ہو گیا'); }}
                  className="min-h-[40px] px-3 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 text-xs font-black cursor-pointer">{c.isActive ? t('Deactivate', 'بند کریں', 'إيقاف') : t('Activate', 'فعال کریں', 'تفعيل')}</button>
                <button type="button" aria-label="Delete combo" onClick={() => { dataService.deleteCombo(c.id); onSaved(isEn ? 'Combo deleted' : 'حذف ہو گیا'); }}
                  className="min-h-[40px] min-w-[40px] p-2 rounded-lg bg-rose-500/10 text-rose-500 border border-rose-500/30 cursor-pointer inline-flex items-center justify-center"><Trash2 className="h-4 w-4" /></button>
              </div>
            </div>
          );
        })}
        {combos.length === 0 && (
          <p className="text-stone-500 dark:text-stone-400">{t('No combos yet. Create your first deal — it appears in POS instantly.', 'ابھی کوئی کومبو نہیں۔ پہلا بنائیں، POS میں فوراً آئے گا۔', 'لا عروض بعد.')}</p>
        )}
      </div>

      {draft && (
        <div className="fixed inset-0 z-[70] bg-black/60 flex items-end sm:items-center justify-center p-3" role="dialog" aria-modal="true" aria-label="Combo builder">
          <div className="w-full max-w-2xl max-h-[92dvh] overflow-y-auto rounded-3xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-black text-lg">{t('Combo Builder', 'کومبو بنائیں', 'منشئ العروض')}</h3>
              <button type="button" onClick={() => setEditing(null)} className="min-h-[40px] min-w-[40px] p-2 rounded-lg border border-stone-300 dark:border-stone-700 cursor-pointer" aria-label="Close"><X className="h-4 w-4" /></button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div><label className={labelCls}>{t('Deal Name', 'ڈیل کا نام', 'اسم العرض')}</label>
                <input value={draft.name} onChange={e => setDraft({ name: e.target.value })} className={inputCls} placeholder="Family Feast" /></div>
              <div><label className={labelCls}>{t('Urdu Name', 'اردو نام', 'الاسم بالأردية')}</label>
                <input value={draft.nameUrdu || ''} onChange={e => setDraft({ nameUrdu: e.target.value })} className={inputCls} /></div>
              <div><label className={labelCls}>{t('Combo Price', 'کومبو قیمت', 'سعر العرض')}</label>
                <input type="number" min={0} value={draft.comboPrice} onChange={e => setDraft({ comboPrice: Number(e.target.value) || 0 })} className={inputCls} /></div>
              <div className="flex items-end gap-2">
                <button type="button" onClick={() => setDraft({ comboPrice: Math.max(0, comboRegularPrice(draft, menuItems) - Math.round(comboRegularPrice(draft, menuItems) * 0.15)) })}
                  className="min-h-[44px] px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 text-xs font-black cursor-pointer">
                  {t('Set 15% off regular', '15% رعایت', 'خصم 15%')}
                </button>
              </div>
              <div><label className={labelCls}>{t('Valid From', 'شروع', 'من')}</label>
                <input type="date" value={draft.validFrom || ''} onChange={e => setDraft({ validFrom: e.target.value || undefined })} className={inputCls} /></div>
              <div><label className={labelCls}>{t('Valid To', 'اختتام', 'إلى')}</label>
                <input type="date" value={draft.validTo || ''} onChange={e => setDraft({ validTo: e.target.value || undefined })} className={inputCls} /></div>
            </div>
            <div>
              <p className={labelCls}>{t('Days (none = every day)', 'دن', 'الأيام')}</p>
              <div className="flex flex-wrap gap-1.5">
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d, i) => {
                  const active = (draft.daysOfWeek || []).includes(i);
                  return (
                    <button key={d} type="button"
                      onClick={() => setDraft({ daysOfWeek: active ? (draft.daysOfWeek || []).filter(x => x !== i) : [...(draft.daysOfWeek || []), i] })}
                      className={`min-h-[40px] px-3 py-1.5 rounded-lg border text-xs font-black cursor-pointer ${active ? 'bg-amber-500 text-stone-950 border-amber-600' : 'border-stone-300 dark:border-stone-700'}`}>{d}</button>
                  );
                })}
              </div>
            </div>
            <div className="space-y-2">
              <p className={labelCls}>{t('Combo Items', 'کومبو اشیاء', 'أصناف العرض')}</p>
              {draft.items.map((ci, i) => (
                <div key={i} className="grid grid-cols-[1fr_90px_44px] gap-2 items-end">
                  <select value={ci.menuItemId} className={inputCls}
                    onChange={e => setDraft({ items: draft.items.map((x, j) => j === i ? { ...x, menuItemId: e.target.value } : x) })}>
                    <option value="">—</option>
                    {menuItems.map((m: MenuItem) => <option key={m.id} value={m.id}>{m.name} ({money(m.price)})</option>)}
                  </select>
                  <input type="number" min={1} max={20} value={ci.qty} className={inputCls} aria-label="Quantity"
                    onChange={e => setDraft({ items: draft.items.map((x, j) => j === i ? { ...x, qty: Math.max(1, Number(e.target.value) || 1) } : x) })} />
                  <button type="button" aria-label="Remove item" onClick={() => setDraft({ items: draft.items.filter((_, j) => j !== i) })}
                    className="min-h-[44px] min-w-[44px] p-2 rounded-xl bg-rose-500/10 text-rose-500 border border-rose-500/30 cursor-pointer inline-flex items-center justify-center"><Trash2 className="h-4 w-4" /></button>
                </div>
              ))}
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => setDraft({ items: [...draft.items, { menuItemId: '', qty: 1 }] })}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-dashed border-stone-400 dark:border-stone-600 text-sm font-black cursor-pointer inline-flex items-center gap-2">
                  <Plus className="h-4 w-4" />{t('Add Item', 'آئٹم شامل کریں', 'إضافة صنف')}
                </button>
                <InlineAdd
                  label={t('Nayi Dish Add Karein', 'نئی ڈش شامل کریں')}
                  title={t('Nayi Dish Add Karein', 'نئی ڈش شامل کریں')}
                  saveLabel={t('Save & Select', 'محفوظ کر کے منتخب کریں')}
                  cancelLabel={t('Cancel', 'منسوخ')}
                  fields={[
                    { key: 'name', label: t('Dish Name', 'ڈش کا نام'), required: true },
                    { key: 'price', label: t('Price (Rs)', 'قیمت (روپے)'), type: 'number', required: true },
                  ]}
                  onSave={(v) => {
                    const dish = createDishInline(v.name, Number(v.price) || 0);
                    onSaved?.();
                    setDraft({ items: [...draft.items, { menuItemId: dish.id, qty: 1 }] });
                  }}
                />
              </div>
            </div>
            <p className="text-sm font-bold">
              {t('Regular total', 'عام کل', 'المجموع')}: <span className="money-num">{money(comboRegularPrice(draft, menuItems))}</span>
              {' · '}{t('Customer saves', 'بچت', 'التوفير')}: <span className="money-num">{money(comboSavings(draft, menuItems))}</span>
              {' · '}{t('Food cost', 'فوڈ کاسٹ', 'التكلفة')}: <span className="money-num">{money(comboFoodCost(draft, menuItems, rawMaterials))}</span>
            </p>
            <div className="flex gap-2 justify-end">
              <button type="button" onClick={() => setEditing(null)} className="min-h-[44px] px-4 py-2 rounded-xl border border-stone-300 dark:border-stone-700 font-black cursor-pointer">{t('Cancel', 'منسوخ', 'إلغاء')}</button>
              <button type="button" onClick={save} className="min-h-[44px] px-5 py-2 rounded-xl bg-emerald-600 text-white font-black cursor-pointer inline-flex items-center gap-2">
                <Save className="h-4 w-4" />{t('Save Combo', 'محفوظ کریں', 'حفظ')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
const WastageTab: React.FC<any> = ({ wastage, rawMaterials, menuItems, orders, money, isEn, t, onSaved }) => {
  const [form, setForm] = useState({ type: 'raw_spoilage' as WastageType, rawMaterialId: '', menuItemId: '', qty: 1, reason: '', notes: '' });
  const summary = useMemo(() => wastageSummary(wastage, orders), [wastage, orders]);

  const selectedRaw = rawMaterials.find((r: any) => r.id === form.rawMaterialId);
  const selectedDish = menuItems.find((m: MenuItem) => m.id === form.menuItemId);
  const unitCost = form.type === 'dish_waste'
    ? (selectedDish ? computeDishCost(selectedDish, rawMaterials).recipeCost || selectedDish.costPrice || 0 : 0)
    : (selectedRaw ? selectedRaw.costPerUnit : 0);
  const unit = form.type === 'dish_waste' ? 'piece' : (selectedRaw?.unit || 'kg');

  const submit = () => {
    const name = form.type === 'dish_waste' ? selectedDish?.name : selectedRaw?.name;
    if (!name || form.qty <= 0 || !form.reason.trim()) {
      onSaved(isEn ? 'Pick an item, quantity and reason.' : 'آئٹم، مقدار اور وجہ ضروری ہیں۔');
      return;
    }
    dataService.addWastage({
      date: todayKey(),
      type: form.type,
      rawMaterialId: form.type === 'dish_waste' ? undefined : form.rawMaterialId,
      menuItemId: form.type === 'dish_waste' ? form.menuItemId : undefined,
      name,
      qty: form.qty,
      unit,
      unitCost,
      reason: form.reason.trim(),
      notes: form.notes.trim() || undefined,
      recordedBy: dataService.getCurrentUser()?.name,
    });
    setForm(f => ({ ...f, qty: 1, reason: '', notes: '' }));
    onSaved(isEn ? 'Wastage logged (stock deducted)' : 'ضیاع درج ہو گیا');
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        {[
          { label: t('Total Wastage Cost', 'کل ضیاع لاگت', 'إجمالي الهدر'), value: money(summary.totalCost) },
          { label: t('Wastage % of Sales', 'فروخت کا %', 'نسبة الهدر'), value: `${summary.wastagePctOfSales}%` },
          { label: t('Entries', 'اندراجات', 'الإدخالات'), value: String(summary.entries) },
          { label: t('Top Wasted Item', 'سب سے زیادہ ضیاع', 'الأكثر هدرًا'), value: summary.topItems[0] ? `${summary.topItems[0].name}` : '—' },
        ].map(card => (
          <div key={card.label} className="p-4 rounded-3xl bg-white dark:bg-stone-900/90 border border-stone-200 dark:border-stone-800">
            <p className="text-[11px] font-black uppercase tracking-wide text-stone-500 dark:text-stone-400">{card.label}</p>
            <p className="text-2xl font-black mt-1 money-num">{card.value}</p>
          </div>
        ))}
      </div>

      <div className="p-4 rounded-3xl bg-white dark:bg-stone-900/90 border border-stone-200 dark:border-stone-800 space-y-3">
        <h3 className="font-black">{t('Log Wastage', 'ضیاع درج کریں', 'تسجيل هدر')}</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          <div><label className={labelCls}>{t('Type', 'قسم', 'النوع')}</label>
            <select value={form.type} onChange={e => setForm({ ...form, type: e.target.value as WastageType })} className={inputCls}>
              <option value="raw_spoilage">{t('Raw spoilage', 'خام خرابی', 'تلف خام')}</option>
              <option value="expired">{t('Expired', 'میعاد ختم', 'منتهي الصلاحية')}</option>
              <option value="dish_waste">{t('Prepared dish waste', 'تیار ڈش ضیاع', 'هدر أطباق')}</option>
              <option value="breakage">{t('Breakage / spill', 'ٹوٹ پھوٹ', 'كسر')}</option>
              <option value="other">{t('Other', 'دیگر', 'أخرى')}</option>
            </select></div>
          {form.type === 'dish_waste' ? (
            <div><label className={labelCls}>{t('Dish', 'ڈش', 'الطبق')}</label>
              <select value={form.menuItemId} onChange={e => setForm({ ...form, menuItemId: e.target.value })} className={inputCls}>
                <option value="">—</option>
                {menuItems.map((m: MenuItem) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
              <div className="mt-1.5">
                <InlineAdd
                  label={t('Nayi Dish Add Karein', 'نئی ڈش شامل کریں')}
                  title={t('Nayi Dish Add Karein', 'نئی ڈش شامل کریں')}
                  saveLabel={t('Save & Select', 'محفوظ کر کے منتخب کریں')}
                  cancelLabel={t('Cancel', 'منسوخ')}
                  fields={[
                    { key: 'name', label: t('Dish Name', 'ڈش کا نام'), required: true },
                    { key: 'price', label: t('Price (Rs)', 'قیمت (روپے)'), type: 'number', required: true },
                  ]}
                  onSave={(v) => { const dish = createDishInline(v.name, Number(v.price) || 0); onSaved?.(); setForm(prev => ({ ...prev, menuItemId: dish.id })); }}
                />
              </div>
            </div>
          ) : (
            <div><label className={labelCls}>{t('Raw Material', 'خام مال', 'المادة الخام')}</label>
              <select value={form.rawMaterialId} onChange={e => setForm({ ...form, rawMaterialId: e.target.value })} className={inputCls}>
                <option value="">—</option>
                {rawMaterials.map((r: any) => <option key={r.id} value={r.id}>{r.name} ({r.currentStock} {r.unit})</option>)}
              </select>
              <div className="mt-1.5">
                <InlineAdd
                  label={t('Naya Ingredient Add Karein', 'نیا اجزاء شامل کریں')}
                  title={t('Naya Ingredient Add Karein', 'نیا اجزاء شامل کریں')}
                  saveLabel={t('Save & Select', 'محفوظ کر کے منتخب کریں')}
                  cancelLabel={t('Cancel', 'منسوخ')}
                  fields={[
                    { key: 'name', label: t('Ingredient Name', 'اجزاء کا نام'), required: true },
                    { key: 'unit', label: t('Unit', 'یونٹ'), type: 'select', options: ['kg','g','liter','ml','piece','packet'].map(u => ({ value: u, label: u })) },
                  ]}
                  onSave={(v) => { const raw = createRawInline(v.name, v.unit as any); onSaved?.(); setForm(prev => ({ ...prev, rawMaterialId: raw.id })); }}
                />
              </div>
            </div>
          )}
          <div><label className={labelCls}>{t('Quantity', 'مقدار', 'الكمية')} ({unit})</label>
            <input type="number" min={0} step="0.01" value={form.qty} onChange={e => setForm({ ...form, qty: Number(e.target.value) || 0 })} className={inputCls} /></div>
          <div><label className={labelCls}>{t('Reason', 'وجہ', 'السبب')}</label>
            <input value={form.reason} onChange={e => setForm({ ...form, reason: e.target.value })} className={inputCls} placeholder={isEn ? 'e.g. fridge failure' : 'مثلاً فریج خرابی'} /></div>
        </div>
        <p className="text-sm font-bold">
          {t('Cost', 'لاگت', 'التكلفة')}: <span className="money-num">{money(form.qty * unitCost)}</span>
          <span className="text-stone-500 font-semibold"> ({money(unitCost)} / {unit})</span>
          {form.type !== 'dish_waste' && <span className="text-stone-500 font-semibold"> · {t('stock will be deducted', 'اسٹاک کم ہوگا', 'سيتم خصم المخزون')}</span>}
        </p>
        <button type="button" onClick={submit} className="min-h-[44px] px-5 py-2 rounded-xl bg-emerald-600 text-white font-black cursor-pointer inline-flex items-center gap-2">
          <Plus className="h-4 w-4" />{t('Log Wastage', 'درج کریں', 'تسجيل')}
        </button>
      </div>

      {summary.byType.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {summary.byType.map(bt => (
            <span key={bt.type} className="px-3 py-1.5 rounded-full border border-stone-300 dark:border-stone-700 text-xs font-black">
              {bt.type.replace('_', ' ')}: <span className="money-num">{money(bt.cost)}</span> ({bt.entries})
            </span>
          ))}
        </div>
      )}

      <div className="rounded-3xl bg-white dark:bg-stone-900/90 border border-stone-200 dark:border-stone-800 overflow-x-auto max-w-full">
        <table className="w-full min-w-[760px] text-sm">
          <thead>
            <tr className="text-[11px] uppercase tracking-wide text-stone-500 dark:text-stone-400 border-b border-stone-200 dark:border-stone-800">
              <th className="py-3 px-3 text-start">{t('Date', 'تاریخ', 'التاريخ')}</th>
              <th className="py-3 px-3 text-start">{t('Item', 'آئٹم', 'الصنف')}</th>
              <th className="py-3 px-3 text-start">{t('Type', 'قسم', 'النوع')}</th>
              <th className="py-3 px-3 text-end">{t('Qty', 'مقدار', 'الكمية')}</th>
              <th className="py-3 px-3 text-end">{t('Cost', 'لاگت', 'التكلفة')}</th>
              <th className="py-3 px-3 text-start">{t('Reason', 'وجہ', 'السبب')}</th>
              <th className="py-3 px-3 text-end">{t('By', 'درج کنندہ', 'بواسطة')}</th>
              <th className="py-3 px-3 text-end"></th>
            </tr>
          </thead>
          <tbody>
            {wastage.map((w: any) => (
              <tr key={w.id} className="border-b border-stone-100 dark:border-stone-800/60">
                <td className="py-2.5 px-3 money-num">{w.date}</td>
                <td className="py-2.5 px-3 font-bold">{w.name}</td>
                <td className="py-2.5 px-3">{String(w.type).replace('_', ' ')}</td>
                <td className="py-2.5 px-3 text-end money-num">{w.qty} {w.unit}</td>
                <td className="py-2.5 px-3 text-end money-num">{money(w.totalCost)}</td>
                <td className="py-2.5 px-3">{w.reason}</td>
                <td className="py-2.5 px-3 text-end">{w.recordedBy || '—'}</td>
                <td className="py-2.5 px-3 text-end">
                  <button type="button" aria-label="Delete wastage entry" onClick={() => { dataService.deleteWastage(w.id); onSaved(isEn ? 'Entry deleted (stock restored)' : 'حذف ہو گیا'); }}
                    className="min-h-[40px] min-w-[40px] p-2 rounded-lg text-stone-500 hover:text-rose-500 cursor-pointer inline-flex items-center justify-center"><Trash2 className="h-4 w-4" /></button>
                </td>
              </tr>
            ))}
            {wastage.length === 0 && (
              <tr><td colSpan={8} className="py-6 px-3 text-center text-stone-500">
                <CheckCircle2 className="h-5 w-5 inline me-2 text-emerald-500" />{t('No wastage logged yet.', 'ابھی کوئی ضیاع درج نہیں۔', 'لا هدر مسجل بعد.')}
              </td></tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-stone-500 dark:text-stone-400 inline-flex items-center gap-1.5">
        <Clock3 className="h-3.5 w-3.5" />{t('Deleting an entry restores its deducted stock.', 'حذف کرنے سے اسٹاک واپس آ جاتا ہے۔', 'الحذف يستعيد المخزون.')}
      </p>
    </div>
  );
};
