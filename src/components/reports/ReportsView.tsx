import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Printer,
  TrendingUp,
  Receipt,
  BookOpen,
  Wallet,
  ShoppingBag,
  CalendarDays,
  Users,
} from 'lucide-react';
import { dataService } from '../../services/dataService';
import { useLanguage } from '../../context/LanguageContext';
import { formatMoney } from '../../utils/money';
import { computeSubtotal } from '../../utils/billing';
import { paymentBreakdown } from '../../utils/retestFixes';
import type { ExpenseCategory } from '../../types';

/**
 * Reports (Round-11) — every number below is computed from real
 * dataService records; nothing is seeded or estimated.
 *
 * Definitions (kept identical to DashboardView so screens reconcile):
 * - Local calendar-day keys (YYYY-MM-DD) for all date bucketing.
 * - Settled order = not cancelled AND paymentStatus paid/charged_to_room;
 *   its sale day is settledAt (legacy settled orders fall back to timestamp).
 * - Item revenue uses computeSubtotal([item]) — the same billing source of
 *   truth as POS/receipts — so item-wise revenue sums to the subtotal total.
 * - Khata outstanding/ageing is CURRENT state (all open balances), not
 *   range-filtered: old dues must never disappear because of a date filter.
 */

const localDayKey = (value?: string | Date): string => {
  if (!value) return '';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const addDaysKey = (base: Date, delta: number): string => {
  const d = new Date(base);
  d.setDate(d.getDate() + delta);
  return localDayKey(d);
};

const dayKeyToTime = (key: string): number => {
  const [y, m, d] = key.split('-').map(Number);
  if (!y || !m || !d) return NaN;
  return new Date(y, m - 1, d).getTime();
};

type RangePreset = 'today' | '7d' | '30d' | 'custom';

const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, { roman: string; en: string; ur: string; ar: string }> = {
  raw_meat: { roman: 'Gosht / Chicken', en: 'Raw Meat & Chicken', ur: 'مرغی و گوشت', ar: 'اللحوم والدجاج' },
  vegetables: { roman: 'Sabziyan', en: 'Fresh Vegetables', ur: 'سبزیاں و سلاد', ar: 'الخضروات' },
  dairy_milk: { roman: 'Doodh / Dairy', en: 'Dairy & Pure Milk', ur: 'دودھ و دیسی گھی', ar: 'الألبان' },
  groceries_spices: { roman: 'Kiryana / Masalay', en: 'Groceries & Spices', ur: 'کریانہ و مصالحہ جات', ar: 'البقالة والبهارات' },
  utilities_gas_electricity: { roman: 'Gas / Bijli Bills', en: 'Gas / Power Utilities', ur: 'گیس و بجلی بلز', ar: 'الغاز والكهرباء' },
  staff_welfare_tea: { roman: 'Staff Chai / Welfare', en: 'Staff Tea & Welfare', ur: 'اسٹاف چائے و ویلفیئر', ar: 'رفاهية الموظفين' },
  maintenance_repairs: { roman: 'Marammat', en: 'Repairs & Hardware', ur: 'مرمت و مینٹیننس', ar: 'الصيانة' },
  packaging_disposables: { roman: 'Packing / Dabbay', en: 'Packaging & Boxes', ur: 'ڈبے و پیکنگ', ar: 'التغليف' },
  rent: { roman: 'Kiraya', en: 'Building Rent', ur: 'عمارت کا کرایہ', ar: 'الإيجار' },
  miscellaneous: { roman: 'Mutafarriq', en: 'Miscellaneous', ur: 'متفرق اخراجات', ar: 'متفرقات' },
};

export const ReportsView: React.FC = () => {
  const { language, isRoman } = useLanguage();
  const [refreshTick, setRefreshTick] = useState(0);
  const [preset, setPreset] = useState<RangePreset>('today');
  const todayKey = localDayKey(new Date());
  const [customFrom, setCustomFrom] = useState(todayKey);
  const [customTo, setCustomTo] = useState(todayKey);

  useEffect(() => {
    const bump = () => setRefreshTick(v => v + 1);
    window.addEventListener('restaurant_db_ready', bump);
    window.addEventListener('restaurant_data_updated', bump);
    return () => {
      window.removeEventListener('restaurant_db_ready', bump);
      window.removeEventListener('restaurant_data_updated', bump);
    };
  }, []);

  const settings = dataService.getSettings();
  const orders = useMemo(() => dataService.getOrders(), [refreshTick]);
  const expenses = useMemo(() => dataService.getExpenses(), [refreshTick]);
  const khata = useMemo(() => dataService.getKhataTransactions(), [refreshTick]);

  // Roman-Urdu-first label helper (LanguageContext ROMAN_URDU has no Reports
  // entries yet, so headings use isRoman ternaries like DashboardView does).
  const L = (roman: string, en: string, ur: string, ar: string): string =>
    isRoman ? roman : language === 'ur' ? ur : language === 'ar' ? ar : en;

  // Round 15 (D12): correct singular/plural ("1 entry", "1 open entry").
  const entriesLabel = (n: number) => n === 1 ? L('entry', 'entry', 'اندراج', 'قيد') : L('entries', 'entries', 'اندراجات', 'قيود');
  const openEntriesLabel = (n: number) => n === 1 ? L('open entry', 'open entry', 'کھلا اندراج', 'قيد مفتوح') : L('open entries', 'open entries', 'کھلے اندراجات', 'قيود مفتوحة');

  const Money: React.FC<{ v: number; className?: string }> = ({ v, className = '' }) => (
    <span dir="ltr" className={`money-num tabular-nums tracking-normal inline-block ${className}`}>
      {formatMoney(v, settings)}
    </span>
  );

  const range = useMemo(() => {
    const now = new Date();
    if (preset === '7d') return { from: addDaysKey(now, -6), to: todayKey };
    if (preset === '30d') return { from: addDaysKey(now, -29), to: todayKey };
    if (preset === 'custom') {
      const from = customFrom || todayKey;
      const to = customTo || todayKey;
      return from <= to ? { from, to } : { from: to, to: from };
    }
    return { from: todayKey, to: todayKey };
  }, [preset, customFrom, customTo, todayKey]);

  const inRange = (dayKey: string) => !!dayKey && dayKey >= range.from && dayKey <= range.to;

  const rangeLabel =
    range.from === range.to
      ? range.from
      : `${range.from} → ${range.to}`;

  // ─── Sale summary (settled orders whose sale day is in range) ───
  const settledInRange = useMemo(
    () =>
      orders.filter(
        o =>
          o.status !== 'cancelled' &&
          (o.paymentStatus === 'paid' || o.paymentStatus === 'charged_to_room') &&
          inRange(localDayKey(o.settledAt || o.timestamp))
      ),
    // inRange closes over range; range identity changes with preset/custom edits
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [orders, range]
  );

  const sale = useMemo(() => {
    const total = settledInRange.reduce((s, o) => s + (o.totalAmount || 0), 0);
    const split = { cash: 0, card: 0, online: 0, roomFolio: 0, unspecified: 0 };
    settledInRange.forEach(o => {
      // Per-leg breakdown so mixed tenders (partial cash + khata remainder)
      // attribute each part to its real method, not only the last one.
      const legs = paymentBreakdown(o);
      if (legs.length === 0) { split.unspecified += o.totalAmount || 0; return; }
      legs.forEach(leg => {
        if (leg.method === 'cash') split.cash += leg.amount;
        else if (leg.method === 'card') split.card += leg.amount;
        else if (leg.method === 'online') split.online += leg.amount;
        else if (leg.method === 'room_folio') split.roomFolio += leg.amount;
        else split.unspecified += leg.amount;
      });
    });
    return {
      total,
      bills: settledInRange.length,
      avgBill: settledInRange.length > 0 ? total / settledInRange.length : 0,
      subtotal: settledInRange.reduce((s, o) => s + (o.subtotal || 0), 0),
      discount: settledInRange.reduce((s, o) => s + (o.discount || 0), 0),
      tax: settledInRange.reduce((s, o) => s + (o.taxAmount || 0), 0),
      service: settledInRange.reduce((s, o) => s + (o.serviceCharges || 0), 0),
      deliveryFees: settledInRange.reduce((s, o) => s + (o.deliveryFee || 0), 0),
      split,
    };
  }, [settledInRange]);

  // ─── Item-wise sales (same settled set; revenue = billing subtotal basis) ───
  const itemRows = useMemo(() => {
    const map = new Map<string, { name: string; qty: number; revenue: number }>();
    settledInRange.forEach(o => {
      (o.items || []).forEach(item => {
        const variantKey = item.selectedVariant?.id || item.selectedVariant?.name || '';
        const key = `${item.menuItem.id || item.menuItem.name}::${variantKey}`;
        const baseName =
          language === 'ur' || language === 'ar'
            ? item.menuItem.nameUrdu || item.menuItem.name
            : item.menuItem.name;
        const name = item.selectedVariant ? `${baseName} (${item.selectedVariant.name})` : baseName;
        const prev = map.get(key) || { name, qty: 0, revenue: 0 };
        prev.qty += item.qty || 0;
        prev.revenue += computeSubtotal([item]);
        map.set(key, prev);
      });
    });
    return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue || b.qty - a.qty);
  }, [settledInRange, language]);

  const itemRevenueTotal = itemRows.reduce((s, r) => s + r.revenue, 0);

  // ─── Khata (current outstanding — deliberately NOT range-filtered) ───
  const khataSummary = useMemo(() => {
    const open = khata
      .map(k => ({ ...k, balance: Math.max(0, Number(k.totalAmount || 0) - Number(k.paidAmount || 0)) }))
      .filter(k => k.balance > 0);
    const receivables = open.filter(k => k.type === 'receivable');
    const payables = open.filter(k => k.type === 'payable');
    const sum = (rows: typeof open) => rows.reduce((s, k) => s + k.balance, 0);

    const todayMs = dayKeyToTime(todayKey);
    const bucketOf = (dateStr: string): number => {
      const t = dayKeyToTime(localDayKey(dateStr) || (dateStr || '').slice(0, 10));
      // Unknown/invalid dates must not masquerade as 60+ day debt.
      if (Number.isNaN(t) || Number.isNaN(todayMs)) return 0;
      const days = Math.floor((todayMs - t) / 86400000);
      if (days <= 7) return 0;
      if (days <= 30) return 1;
      if (days <= 60) return 2;
      return 3;
    };
    const buckets = [0, 1, 2, 3].map(i => ({
      idx: i,
      recCount: 0,
      recAmount: 0,
      payCount: 0,
      payAmount: 0,
    }));
    open.forEach(k => {
      const b = buckets[bucketOf(k.date)];
      if (k.type === 'receivable') {
        b.recCount += 1;
        b.recAmount += k.balance;
      } else {
        b.payCount += 1;
        b.payAmount += k.balance;
      }
    });

    const debtorMap = new Map<string, { party: string; phone: string; outstanding: number; entries: number; oldest: string }>();
    receivables.forEach(k => {
      const key = (k.partyName || '').trim().toLowerCase() || '—';
      const prev = debtorMap.get(key) || {
        party: k.partyName || '—',
        phone: k.phone || '',
        outstanding: 0,
        entries: 0,
        oldest: k.date || '',
      };
      prev.outstanding += k.balance;
      prev.entries += 1;
      if (k.phone && !prev.phone) prev.phone = k.phone;
      if (k.date && (!prev.oldest || k.date < prev.oldest)) prev.oldest = k.date;
      debtorMap.set(key, prev);
    });
    const topDebtors = Array.from(debtorMap.values())
      .sort((a, b) => b.outstanding - a.outstanding)
      .slice(0, 5);

    const advanceTotal = khata.reduce((s, k) => s + (k.advanceBalance || 0), 0);
    return {
      advanceTotal,
      receivablesTotal: sum(receivables),
      payablesTotal: sum(payables),
      receivablesCount: receivables.length,
      payablesCount: payables.length,
      buckets,
      topDebtors,
      hasOpen: open.length > 0,
    };
  }, [khata, todayKey]);

  const bucketLabels = ['0–7', '8–30', '31–60', '60+'];

  // ─── Expenses in range, by category ───
  const expenseSummary = useMemo(() => {
    const inRangeExpenses = expenses.filter(e => inRange(localDayKey(e.date) || (e.date || '').slice(0, 10)));
    const byCat = new Map<ExpenseCategory, { amount: number; count: number }>();
    inRangeExpenses.forEach(e => {
      const prev = byCat.get(e.category) || { amount: 0, count: 0 };
      prev.amount += e.amount || 0;
      prev.count += 1;
      byCat.set(e.category, prev);
    });
    const rows = Array.from(byCat.entries())
      .map(([category, v]) => ({ category, ...v }))
      .sort((a, b) => b.amount - a.amount);
    return {
      total: inRangeExpenses.reduce((s, e) => s + (e.amount || 0), 0),
      count: inRangeExpenses.length,
      rows,
      max: Math.max(0, ...rows.map(r => r.amount)),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expenses, range]);

  const catLabel = (c: ExpenseCategory): string => {
    const entry = EXPENSE_CATEGORY_LABELS[c];
    if (!entry) return c;
    return isRoman ? entry.roman : language === 'ur' ? entry.ur : language === 'ar' ? entry.ar : entry.en;
  };

  const presetButtons: { id: RangePreset; label: string }[] = [
    { id: 'today', label: L('Aaj', 'Today', 'آج', 'اليوم') },
    { id: '7d', label: L('Pichhle 7 Din', 'Last 7 Days', 'پچھلے 7 دن', 'آخر 7 أيام') },
    { id: '30d', label: L('Pichhle 30 Din', 'Last 30 Days', 'پچھلے 30 دن', 'آخر 30 يوما') },
    { id: 'custom', label: L('Custom', 'Custom', 'حسبِ ضرورت', 'مخصص') },
  ];

  const emptyBox = (text: string) => (
    <p className="text-xs text-stone-500 dark:text-stone-400 py-6 text-center">{text}</p>
  );

  const sectionCard = 'p-4 sm:p-5 rounded-3xl glass-card border border-stone-800 shadow-xl space-y-4 overflow-hidden min-w-0';
  const sectionTitle = 'text-sm font-black text-stone-900 dark:text-white flex items-center gap-2';
  const thCls = 'text-[11px] font-black uppercase tracking-wide text-stone-500 dark:text-stone-400 text-start px-2 py-2 whitespace-nowrap';
  const tdCls = 'text-xs px-2 py-2 border-t border-stone-200 dark:border-stone-800 text-stone-700 dark:text-stone-200';

  return (
    <div className="space-y-5 w-full max-w-none mx-auto print-area width-a4">
      {/* Header + range filter (controls hidden in print) */}
      <div className="no-print p-5 rounded-3xl glass-card border border-emerald-500/30 shadow-xl space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg sm:text-xl font-black text-stone-900 dark:text-white tracking-tight flex items-center gap-2">
              <BarChart3 className="h-6 w-6 text-emerald-500" />
              {L('Reports — Sale, Khata aur Kharchay', 'Reports — Sales, Khata & Expenses', 'رپورٹس — سیل، کھاتہ و اخراجات', 'التقارير — المبيعات والحسابات والمصروفات')}
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-1 flex items-center gap-1.5">
              <CalendarDays className="h-3.5 w-3.5" />
              <span dir="ltr" className="font-mono tabular-nums tracking-normal">{rangeLabel}</span>
              <span>· {settings.businessName}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 font-bold text-xs border border-emerald-500/35 transition cursor-pointer shrink-0"
          >
            <Printer className="h-4 w-4" />
            {L('Print Report', 'Print Report', 'رپورٹ پرنٹ کریں', 'طباعة التقرير')}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {presetButtons.map(p => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPreset(p.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-black transition cursor-pointer border ${
                preset === p.id
                  ? 'bg-emerald-500 text-white border-emerald-500 shadow-sm'
                  : 'bg-stone-100 dark:bg-stone-900/60 text-stone-700 dark:text-stone-300 border-stone-300 dark:border-stone-700 hover:border-emerald-500/50'
              }`}
            >
              {p.label}
            </button>
          ))}
          {preset === 'custom' && (
            <span className="inline-flex flex-wrap items-center gap-2 ms-1">
              <label className="inline-flex items-center gap-1.5 text-xs font-bold text-stone-500 dark:text-stone-400">
                {L('Se', 'From', 'سے', 'من')}
                <input
                  type="date"
                  value={customFrom}
                  max={customTo || undefined}
                  onChange={e => setCustomFrom(e.target.value)}
                  className="px-2.5 py-2 rounded-xl bg-stone-100 dark:bg-stone-900/60 border border-stone-300 dark:border-stone-700 text-xs font-bold text-stone-800 dark:text-stone-200 outline-none focus:border-emerald-500/60"
                />
              </label>
              <label className="inline-flex items-center gap-1.5 text-xs font-bold text-stone-500 dark:text-stone-400">
                {L('Tak', 'To', 'تک', 'إلى')}
                <input
                  type="date"
                  value={customTo}
                  min={customFrom || undefined}
                  onChange={e => setCustomTo(e.target.value)}
                  className="px-2.5 py-2 rounded-xl bg-stone-100 dark:bg-stone-900/60 border border-stone-300 dark:border-stone-700 text-xs font-bold text-stone-800 dark:text-stone-200 outline-none focus:border-emerald-500/60"
                />
              </label>
            </span>
          )}
        </div>
        <p className="text-[11px] text-stone-500 dark:text-stone-400">
          {L(
            'Note: Khata section hamesha current outstanding dikhata hai — purane dues date range se bahar bhi shamil hain.',
            'Note: the Khata section always shows current outstanding balances, including dues older than the selected range.',
            'نوٹ: کھاتہ سیکشن ہمیشہ موجودہ واجبات دکھاتا ہے، منتخب مدت سے پرانے بقایا جات بھی شامل ہیں۔',
            'ملاحظة: يعرض قسم الحسابات الأرصدة المستحقة الحالية دائما، بما فيها الأقدم من النطاق المحدد.'
          )}
        </p>
      </div>

      {/* KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
        {[
          { label: L('Total Sale', 'Total Sales', 'کل سیل', 'إجمالي المبيعات'), value: <Money v={sale.total} />, sub: `${sale.bills} ${L('bills', 'bills', 'بل', 'فواتير')}`, icon: <TrendingUp className="h-5 w-5 text-emerald-500" /> },
          { label: L('Average Bill', 'Average Bill', 'اوسط بل', 'متوسط الفاتورة'), value: <Money v={Math.round(sale.avgBill)} />, sub: L('per settled bill', 'per settled bill', 'فی مکمل بل', 'لكل فاتورة'), icon: <Receipt className="h-5 w-5 text-amber-500" /> },
          { label: L('Kharchay', 'Expenses', 'اخراجات', 'المصروفات'), value: <Money v={expenseSummary.total} />, sub: `${expenseSummary.count} ${entriesLabel(expenseSummary.count)}`, icon: <Wallet className="h-5 w-5 text-rose-500" /> },
          { label: L('Sale − Kharchay', 'Sales − Expenses', 'سیل − اخراجات', 'المبيعات − المصروفات'), value: <Money v={sale.total - expenseSummary.total} />, sub: L('food cost alag hai', 'before food cost', 'فوڈ کاسٹ سے پہلے', 'قبل تكلفة الطعام'), icon: <BarChart3 className="h-5 w-5 text-cyan-500" /> },
          { label: L('Lena Hai', 'Receivables', 'پیسے لینے ہیں', 'المستحقات'), value: <Money v={khataSummary.receivablesTotal} />, sub: `${khataSummary.receivablesCount} ${openEntriesLabel(khataSummary.receivablesCount)}`, icon: <BookOpen className="h-5 w-5 text-emerald-500" /> },
          { label: L('Dena Hai', 'Payables', 'پیسے دینے ہیں', 'المدفوعات المستحقة'), value: <Money v={khataSummary.payablesTotal} />, sub: `${khataSummary.payablesCount} ${openEntriesLabel(khataSummary.payablesCount)}`, icon: <Users className="h-5 w-5 text-rose-500" /> },
        ].map(card => (
          <div key={card.label} className="kpi-card rounded-3xl p-3.5 sm:p-4 flex items-start justify-between gap-2 sm:gap-3 min-w-0 overflow-hidden">
            <span className="min-w-0">
              <span className="block text-[11px] font-black uppercase tracking-wide text-emerald-700 dark:text-emerald-400">{card.label}</span>
              <span className="block text-xl sm:text-2xl font-black text-stone-900 dark:text-white my-1">{card.value}</span>
              <span className="block text-[11px] text-stone-500 dark:text-stone-400 font-medium">{card.sub}</span>
            </span>
            <span className="p-2 sm:p-2.5 rounded-2xl bg-stone-900/90 border border-emerald-500/25 shrink-0">{card.icon}</span>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-start">
        {/* a. Sale Summary */}
        <section className={sectionCard} aria-label={L('Sale Summary', 'Sale Summary', 'سیل سمری', 'ملخص المبيعات')}>
          <h3 className={sectionTitle}>
            <TrendingUp className="h-4 w-4 text-emerald-500" />
            {L('Sale Summary', 'Sale Summary', 'سیل سمری', 'ملخص المبيعات')}
          </h3>
          {sale.bills === 0 ? (
            emptyBox(
              L(
                'Is range me koi settled sale nahi hui.',
                'No settled sales in this range.',
                'اس مدت میں کوئی مکمل سیل نہیں ہوئی۔',
                'لا مبيعات مكتملة في هذا النطاق.'
              )
            )
          ) : (
            <div className="space-y-2 text-xs">
              {[
                { label: L('Total Sale (settled)', 'Total Sales (settled)', 'کل سیل (مکمل)', 'إجمالي المبيعات'), v: sale.total, strong: true },
                { label: L('Bills ki Tadaad', 'Bill Count', 'بلوں کی تعداد', 'عدد الفواتير'), v: null as number | null, text: String(sale.bills) },
                { label: L('Average Bill', 'Average Bill', 'اوسط بل', 'متوسط الفاتورة'), v: Math.round(sale.avgBill) },
                { label: L('Subtotal', 'Subtotal', 'سب ٹوٹل', 'المجموع الفرعي'), v: sale.subtotal },
                { label: L('Discount', 'Discount', 'رعایت', 'الخصم'), v: sale.discount },
                { label: L('Tax (GST)', 'Tax (GST)', 'ٹیکس', 'الضريبة'), v: sale.tax },
                { label: L('Service Charges', 'Service Charges', 'سروس چارجز', 'رسوم الخدمة'), v: sale.service },
                { label: L('Delivery Fees', 'Delivery Fees', 'ڈلیوری فیس', 'رسوم التوصيل'), v: sale.deliveryFees },
              ].map(row => (
                <div key={row.label} className="flex items-center justify-between gap-3 py-1.5 border-b border-stone-200/70 dark:border-stone-800">
                  <span className="font-bold text-stone-600 dark:text-stone-300">{row.label}</span>
                  {row.v === null ? (
                    <span dir="ltr" className="money-num tabular-nums tracking-normal font-black text-stone-900 dark:text-white">{row.text}</span>
                  ) : (
                    <Money v={row.v} className={row.strong ? 'font-black text-emerald-600 dark:text-emerald-400 text-sm' : 'font-bold text-stone-800 dark:text-stone-100'} />
                  )}
                </div>
              ))}

              <p className="text-[11px] font-black uppercase tracking-wide text-stone-500 dark:text-stone-400 pt-2">
                {L('Payment Split', 'Payment Split', 'ادائیگی کی تقسیم', 'تقسيم الدفع')}
              </p>
              {[
                { label: L('Cash', 'Cash', 'نقد', 'نقدا'), v: sale.split.cash, color: 'var(--chart-emerald)' },
                { label: L('Card', 'Card', 'کارڈ', 'بطاقة'), v: sale.split.card, color: 'var(--chart-blue)' },
                { label: L('Online', 'Online', 'آن لائن', 'عبر الإنترنت'), v: sale.split.online, color: 'var(--chart-cyan)' },
                { label: L('Room Folio / Credit', 'Room Folio / Credit', 'روم فولیو / ادھار', 'حساب الغرفة'), v: sale.split.roomFolio, color: 'var(--chart-violet)' },
                ...(sale.split.unspecified > 0
                  ? [{ label: L('Method Darj Nahi (purane bills)', 'Method Not Recorded (legacy bills)', 'طریقہ درج نہیں', 'طريقة غير مسجلة'), v: sale.split.unspecified, color: 'var(--chart-gold)' }]
                  : []),
              ].map(p => (
                <div key={p.label} className="space-y-1">
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-bold text-stone-600 dark:text-stone-300 flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: p.color }} />
                      {p.label}
                    </span>
                    <span className="flex items-center gap-2">
                      <Money v={p.v} className="font-bold text-stone-800 dark:text-stone-100" />
                      <span className="font-mono tabular-nums text-[10px] text-stone-400 w-10 text-end">
                        {sale.total > 0 ? `${Math.round((p.v / sale.total) * 100)}%` : '0%'}
                      </span>
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-stone-200/70 dark:bg-stone-800 overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${sale.total > 0 ? Math.max(0, Math.min(100, (p.v / sale.total) * 100)) : 0}%`, background: p.color }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* d. Kharchay Summary */}
        <section className={sectionCard} aria-label={L('Kharchay Summary', 'Expenses Summary', 'اخراجات سمری', 'ملخص المصروفات')}>
          <h3 className={sectionTitle}>
            <Wallet className="h-4 w-4 text-rose-500" />
            {L('Kharchay Summary', 'Expenses Summary', 'اخراجات سمری', 'ملخص المصروفات')}
            <span className="ms-auto"><Money v={expenseSummary.total} className="text-rose-500 font-black" /></span>
          </h3>
          {expenseSummary.count === 0 ? (
            emptyBox(
              L(
                'Is range me koi kharcha darj nahi.',
                'No expenses recorded in this range.',
                'اس مدت میں کوئی خرچہ درج نہیں۔',
                'لا مصروفات مسجلة في هذا النطاق.'
              )
            )
          ) : (
            <div className="space-y-2.5 text-xs">
              {expenseSummary.rows.map(row => (
                <div key={row.category} className="space-y-1">
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-bold text-stone-700 dark:text-stone-200 truncate">{catLabel(row.category)}</span>
                    <span className="flex items-center gap-2 shrink-0">
                      <span className="font-mono tabular-nums text-[10px] text-stone-400">
                        {row.count} {entriesLabel(row.count)} · {expenseSummary.total > 0 ? Math.round((row.amount / expenseSummary.total) * 100) : 0}%
                      </span>
                      <Money v={row.amount} className="font-bold text-stone-800 dark:text-stone-100" />
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-stone-200/70 dark:bg-stone-800 overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${expenseSummary.max > 0 ? Math.max(2, (row.amount / expenseSummary.max) * 100) : 0}%`,
                        background: 'linear-gradient(90deg,var(--chart-rose),var(--chart-gold))',
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* b. Item-wise Sales */}
        <section className={sectionCard} aria-label={L('Item-wise Sale', 'Item-wise Sales', 'آئٹم وار سیل', 'المبيعات حسب الصنف')}>
          <h3 className={sectionTitle}>
            <ShoppingBag className="h-4 w-4 text-amber-500" />
            {L('Item-wise Sale', 'Item-wise Sales', 'آئٹم وار سیل', 'المبيعات حسب الصنف')}
          </h3>
          {itemRows.length === 0 ? (
            emptyBox(
              L(
                'Is range me koi item nahi bika.',
                'No items sold in this range.',
                'اس مدت میں کوئی آئٹم نہیں بکا۔',
                'لم تبع أصناف في هذا النطاق.'
              )
            )
          ) : (
            <>
              <div className="overflow-x-auto max-w-full max-h-96 overflow-y-auto">
                <table className="w-full min-w-[420px] border-collapse">
                  <thead>
                    <tr>
                      <th className={thCls}>{L('Item', 'Item', 'آئٹم', 'الصنف')}</th>
                      <th className={`${thCls} text-end`}>{L('Qty Biki', 'Qty Sold', 'مقدار', 'الكمية')}</th>
                      <th className={`${thCls} text-end`}>{L('Revenue', 'Revenue', 'آمدنی', 'الإيرادات')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {itemRows.map((row, i) => (
                      <tr key={`${row.name}-${i}`}>
                        <td className={`${tdCls} font-bold`}>
                          <span className="font-mono text-amber-600 dark:text-amber-400 me-1.5">{i + 1}.</span>
                          {row.name}
                        </td>
                        <td className={`${tdCls} text-end font-mono tabular-nums`}>{row.qty}</td>
                        <td className={`${tdCls} text-end`}><Money v={row.revenue} className="font-bold" /></td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td className={`${tdCls} font-black`}>{L('Total (Subtotal Basis)', 'Total (subtotal basis)', 'کل (سب ٹوٹل بنیاد)', 'المجموع')}</td>
                      <td className={`${tdCls} text-end font-mono tabular-nums font-black`}>{itemRows.reduce((s, r) => s + r.qty, 0)}</td>
                      <td className={`${tdCls} text-end`}><Money v={itemRevenueTotal} className="font-black text-emerald-600 dark:text-emerald-400" /></td>
                    </tr>
                  </tfoot>
                </table>
              </div>
              <p className="text-[11px] text-stone-500 dark:text-stone-400">
                {L(
                  'Item revenue subtotal basis par hai (discount/tax Sale Summary me alag dikhaye gaye hain) — total Sale Summary ke subtotal se milta hai.',
                  'Item revenue is on a subtotal basis (discount/tax are shown separately in Sale Summary) — the total reconciles with the Sale Summary subtotal.',
                  'آئٹم آمدنی سب ٹوٹل بنیاد پر ہے — کل سیل سمری کے سب ٹوٹل سے ملتا ہے۔',
                  'إيرادات الأصناف على أساس المجموع الفرعي — وتتطابق مع مجموع ملخص المبيعات.'
                )}
              </p>
            </>
          )}
        </section>

        {/* c. Khata Summary */}
        <section className={sectionCard} aria-label={L('Khata Summary', 'Khata Summary', 'کھاتہ سمری', 'ملخص الحسابات')}>
          <h3 className={sectionTitle}>
            <BookOpen className="h-4 w-4 text-emerald-500" />
            {L('Khata Summary (Current Outstanding)', 'Khata Summary (current outstanding)', 'کھاتہ سمری (موجودہ واجبات)', 'ملخص الحسابات (المستحق الحالي)')}
          </h3>
          {!khataSummary.hasOpen ? (
            emptyBox(
              L(
                'Khata saaf hai — koi open lena/dena baqi nahi.',
                'Khata is clear — no open receivables or payables.',
                'کھاتہ صاف ہے — کوئی بقایا لین دین باقی نہیں۔',
                'الحسابات صافية — لا مستحقات مفتوحة.'
              )
            )
          ) : (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/30">
                  <span className="block text-[11px] font-black uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                    {L('Lena Hai', 'Receivables', 'پیسے لینے ہیں', 'المستحقات')}
                  </span>
                  <Money v={khataSummary.receivablesTotal} className="text-lg font-black text-emerald-600 dark:text-emerald-400" />
                  <span className="block text-[11px] text-stone-500 dark:text-stone-400">{khataSummary.receivablesCount} {openEntriesLabel(khataSummary.receivablesCount)}</span>
                </div>
                <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/30">
                  <span className="block text-[11px] font-black uppercase tracking-wide text-rose-600 dark:text-rose-400">
                    {L('Dena Hai', 'Payables', 'پیسے دینے ہیں', 'المدفوعات المستحقة')}
                  </span>
                  <Money v={khataSummary.payablesTotal} className="text-lg font-black text-rose-500" />
                  <span className="block text-[11px] text-stone-500 dark:text-stone-400">{khataSummary.payablesCount} {openEntriesLabel(khataSummary.payablesCount)}</span>
                </div>
              </div>
              {khataSummary.advanceTotal > 0 && (
                <p className="text-[11px] font-bold text-teal-500">
                  {L('Customer Advance (overpaid, held as credit):', 'Customer advance held as credit:', 'کسٹمر ایڈوانس (کریڈٹ):', 'دفعات مقدمة:')} <Money v={khataSummary.advanceTotal} />
                </p>
              )}

              <div>
                <p className="text-[11px] font-black uppercase tracking-wide text-stone-500 dark:text-stone-400 mb-1.5">
                  {L('Ageing — Kitna Purana (din)', 'Ageing (days)', 'عمر — کتنا پرانا (دن)', 'الأقدمية (أيام)')}
                </p>
                <div className="overflow-x-auto max-w-full">
                  <table className="w-full min-w-[420px] border-collapse">
                    <thead>
                      <tr>
                        <th className={thCls}>{L('Bucket (din)', 'Bucket (days)', 'مدت (دن)', 'الفترة')}</th>
                        <th className={`${thCls} text-end`}>{L('Lena Hai', 'Receivables', 'لینا ہے', 'المستحقات')}</th>
                        <th className={`${thCls} text-end`}>{L('Dena Hai', 'Payables', 'دینا ہے', 'المدفوعات')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {khataSummary.buckets.map(b => (
                        <tr key={b.idx}>
                          <td className={`${tdCls} font-bold font-mono tabular-nums`}>{bucketLabels[b.idx]}</td>
                          <td className={`${tdCls} text-end`}>
                            <Money v={b.recAmount} className="font-bold" />
                            <span className="block text-[10px] text-stone-400 font-mono tabular-nums">{b.recCount} {entriesLabel(b.recCount)}</span>
                          </td>
                          <td className={`${tdCls} text-end`}>
                            <Money v={b.payAmount} className="font-bold" />
                            <span className="block text-[10px] text-stone-400 font-mono tabular-nums">{b.payCount} {entriesLabel(b.payCount)}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div>
                <p className="text-[11px] font-black uppercase tracking-wide text-stone-500 dark:text-stone-400 mb-1.5">
                  {L('Top 5 Qarzdar (Lena Hai)', 'Top 5 Debtors', 'ٹاپ 5 قرض دار', 'أكبر 5 مدينين')}
                </p>
                {khataSummary.topDebtors.length === 0 ? (
                  emptyBox(L('Koi qarzdar nahi — lena hai zero hai.', 'No debtors — receivables are zero.', 'کوئی قرض دار نہیں۔', 'لا مدينين.'))
                ) : (
                  <div className="overflow-x-auto max-w-full">
                    <table className="w-full min-w-[460px] border-collapse">
                      <thead>
                        <tr>
                          <th className={thCls}>{L('Party', 'Party', 'پارٹی', 'الطرف')}</th>
                          <th className={`${thCls} text-end`}>{L('Baqi Lena', 'Outstanding', 'باقی لینا', 'المستحق')}</th>
                          <th className={`${thCls} text-end`}>{L('Sab se Purani Entry', 'Oldest Entry', 'سب سے پرانی اندراج', 'أقدم قيد')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {khataSummary.topDebtors.map((d, i) => (
                          <tr key={`${d.party}-${i}`}>
                            <td className={`${tdCls} font-bold`}>
                              {d.party}
                              {d.phone && <span dir="ltr" className="block text-[10px] text-stone-400 font-mono tabular-nums tracking-normal">{d.phone}</span>}
                              <span className="block text-[10px] text-stone-400">{d.entries} {entriesLabel(d.entries)}</span>
                            </td>
                            <td className={`${tdCls} text-end`}><Money v={d.outstanding} className="font-black text-emerald-600 dark:text-emerald-400" /></td>
                            <td className={`${tdCls} text-end font-mono tabular-nums`}>{(d.oldest || '').slice(0, 10) || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
