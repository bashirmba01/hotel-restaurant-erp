import React, { useEffect, useMemo, useState } from 'react';
import {
  TrendingUp,
  UtensilsCrossed,
  Building2,
  Users,
  Clock,
  Wallet,
  ShoppingBag,
  Bike,
  CheckCircle2,
  AlertCircle,
  BarChart3,
  Sparkles,
  ArrowUpRight,
  ArrowDownRight,
  ChefHat,
  Award,
  Zap,
  Activity,
  Receipt,
  Flame,
  LayoutGrid,
  ArrowRight,
  Package,
  Truck,
} from 'lucide-react';
import { dataService } from '../../services/dataService';
import { restaurantSaasService } from '../../services/saasSubscriptionService';
import { useLanguage } from '../../context/LanguageContext';
import { formatMoney } from '../../utils/money';
import { cashReceivedToday } from '../../utils/retestFixes';
import { Sparkline, OccupancyDonut, TopItemsBars, HourlyBars } from './AnalyticsCharts';

interface DashboardViewProps {
  onNavigateTab?: (tab: string, subTab?: string) => void;
}

/**
 * Local calendar-day key (YYYY-MM-DD) for a Date or ISO timestamp.
 * Round-11 unified "today": every today-scoped number on this screen
 * (KPI strip, peak hours, channels, weekly trend) derives from this
 * local-day key — never from a UTC `toISOString()` prefix, which put
 * late-night orders on the wrong day.
 */
const localDayKey = (value?: string | Date): string => {
  if (!value) return '';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Nice axis ceiling (1/2/5/10 × magnitude) of the ACTUAL max — no fixed floor. */
const niceCeil = (v: number): number => {
  if (!Number.isFinite(v) || v <= 0) return 0;
  const mag = 10 ** Math.floor(Math.log10(v));
  const norm = v / mag;
  const step = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10;
  return step * mag;
};

const NeonCard: React.FC<{
  label: string;
  labelUrdu?: string;
  labelArabic?: string;
  value: string | number;
  sub?: string;
  icon: React.ReactNode;
  glowColor: string;
  borderColor: string;
  trend?: string;
  isPositive?: boolean;
}> = ({ label, labelUrdu, labelArabic, value, sub, icon, glowColor, borderColor, trend, isPositive }) => {
  const { t } = useLanguage();
  return (
    <div className={`p-5 rounded-3xl glass-card neon-card border ${borderColor} ${glowColor} flex items-start justify-between gap-4 shadow-xl transition-all duration-300 hover:scale-[1.02] relative overflow-hidden group`}>
      <div className="absolute top-0 end-0 -mt-4 -me-4 w-20 h-20 bg-white/5 rounded-full blur-xl group-hover:scale-150 transition-all duration-500" />
      <div className="relative z-10">
        <p className="text-xs font-bold text-stone-300 mb-0.5">
          {t(label, labelUrdu || label, labelArabic || labelUrdu || label)}
        </p>
        <p dir="ltr" className="text-2xl sm:text-3xl font-black text-white tracking-normal tabular-nums money-num my-1">
          {value}
        </p>
        {sub && <p className="text-[11px] text-stone-400 font-medium">{sub}</p>}
        {trend && (
          <span className={`text-[11px] font-bold flex items-center gap-1 mt-1 font-mono ${isPositive !== false ? 'text-emerald-400' : 'text-rose-400'}`}>
            {isPositive !== false ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}
            {trend}
          </span>
        )}
      </div>
      <div className="p-3.5 rounded-2xl bg-stone-900/90 border border-stone-800 shadow-inner shrink-0 relative z-10">
        {icon}
      </div>
    </div>
  );
};

export const DashboardView: React.FC<DashboardViewProps> = ({ onNavigateTab }) => {
  const { t, isEn, isRoman, language } = useLanguage();
  const isUrdu = language === 'ur';
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    const bump = () => setRefreshTick(v => v + 1);
    window.addEventListener('restaurant_db_ready', bump);
    window.addEventListener('restaurant_data_updated', bump);
    // Rokar/cash figures must never sit stale while payments land in
    // another tab: poll IDB every 5s (refreshFromIdb dispatches
    // restaurant_data_updated on change, which bumps the tick above).
    const iv = setInterval(() => {
      void dataService.refreshFromIdb(['orders', 'khata_ledger', 'expenses']);
    }, 5000);
    return () => {
      window.removeEventListener('restaurant_db_ready', bump);
      window.removeEventListener('restaurant_data_updated', bump);
      clearInterval(iv);
    };
  }, []);

  const settings = dataService.getSettings();
  const tables = dataService.getTables();
  const rooms = dataService.getHotelRooms();
  const orders = useMemo(() => dataService.getOrders(), [refreshTick]);
  const guests = useMemo(() => dataService.getGuests(), [refreshTick]);
  const expenses = useMemo(() => dataService.getExpenses(), [refreshTick]);
  const employees = dataService.getEmployees().filter(e => e.isActive);
  const expenseStats = useMemo(() => dataService.getExpenseStats(), [refreshTick]);

  // Round-11 unified "today": orders CREATED on the local calendar day,
  // regardless of settled status (cancelled excluded). The Today Orders KPI,
  // peak-hours buckets, channels and top items ALL derive from this one array.
  const todayLocalKey = localDayKey(new Date());
  const todayOrders = useMemo(
    () => orders.filter(o => o.status !== 'cancelled' && localDayKey(o.timestamp) === todayLocalKey),
    [orders, todayLocalKey]
  );

  // Revenue definition (single, shared with Reports + expense stats):
  // orders SETTLED on the local calendar day (settledAt), amounts paid.
  const completedToday = useMemo(
    () => orders.filter(o => o.status !== 'cancelled' && o.settledAt && localDayKey(o.settledAt) === todayLocalKey),
    [orders, todayLocalKey]
  );
  const todayRevenue = completedToday.reduce((s, o) => s + (o.paidAmount ?? o.totalAmount ?? 0), 0);
  // Drawer cash-in counts every cash leg received today — settled cash,
  // partial cash tenders on still-open bills, split cash parts and khata
  // cash receipts — not only orders whose final method is cash.
  const khataToday = useMemo(() => dataService.getKhataTransactions(), [refreshTick]);
  const cashCollectedToday = cashReceivedToday(orders, khataToday, todayLocalKey);
  const riderCodHeld = orders
    .filter(o => o.orderType === 'delivery' && o.riderSettled && o.settledAt && localDayKey(o.settledAt) === todayLocalKey)
    .reduce((s, o) => s + (o.paidAmount ?? o.totalAmount ?? 0), 0);
  // Only cash-method expenses leave the drawer (bank/online ones do not).
  const cashExpensesToday = expenses
    .filter(e => localDayKey(e.date) === todayLocalKey && (!e.paymentMethod || e.paymentMethod === 'cash' || e.paymentMethod === 'petty_cash'))
    .reduce((s, e) => s + (e.amount || 0), 0);
  const cashInHand = (settings.openingCashFloat || 0) + cashCollectedToday - riderCodHeld - cashExpensesToday;
  const pendingOrders = orders.filter(o => ['booked', 'kot_printed', 'preparing', 'ready'].includes(o.status));

  // Round-11 unified table occupancy — ONE counts object feeds the KPI card,
  // the donut center, the donut legend, the wallet card and (via App props)
  // the sidebar/topbar badge. Busy = table has an active UNSETTLED order
  // (not cancelled, not counter-review, no settledAt, payment pending) OR its
  // status is occupied/billed. Reserved counts separately (only when not
  // busy). Every table lands in exactly one bucket, so the legend sums to
  // the total: dining + billed + reserved + available === total, and
  // busy === dining + billed.
  const tableCounts = useMemo(() => {
    const activeOrderTableIds = new Set<string>();
    const activeOrderIds = new Set<string>();
    orders.forEach(o => {
      const unsettled = !o.settledAt && o.paymentStatus === 'pending';
      if (o.status !== 'cancelled' && o.status !== 'counter_review' && unsettled) {
        if (o.tableId) activeOrderTableIds.add(o.tableId);
        activeOrderIds.add(o.id);
      }
    });
    let dining = 0;
    let billed = 0;
    let reserved = 0;
    let available = 0;
    tables.forEach(tb => {
      const hasActiveOrder =
        activeOrderTableIds.has(tb.id) || (!!tb.currentOrderId && activeOrderIds.has(tb.currentOrderId));
      const busy = hasActiveOrder || tb.status === 'occupied' || tb.status === 'billed';
      if (tb.status === 'billed') billed += 1;
      else if (busy) dining += 1;
      else if (tb.status === 'reserved') reserved += 1;
      else available += 1;
    });
    return { dining, billed, reserved, available, busy: dining + billed, total: tables.length };
  }, [tables, orders]);

  const occupiedRooms = rooms.filter(r => r.status === 'occupied').length;
  const availableRooms = rooms.filter(r => r.status === 'available').length;
  const activeGuests = guests.filter(g => g.status === 'checked_in').length;

  const ordersByType = useMemo(() => {
    const activeToday = todayOrders.filter(o => o.status !== 'cancelled');
    const dineIn = activeToday.filter(o => o.orderType === 'dine_in').length;
    const takeaway = activeToday.filter(o => o.orderType === 'takeaway').length;
    const delivery = activeToday.filter(o => o.orderType === 'delivery').length;
    const roomService = activeToday.filter(o => o.orderType === 'room_service').length;
    return { dineIn, takeaway, delivery, roomService };
  }, [todayOrders]);

  // Master Khata & Financial Metrics
  const rawMaterials = useMemo(() => dataService.getRawMaterials(), [refreshTick]);
  const banquetBookings = useMemo(() => dataService.getBanquetBookings(), [refreshTick]);

  // Total Raw Kitchen Inventory Asset Value
  const rawStockValuation = useMemo(() => {
    return rawMaterials.reduce((sum, r) => sum + (Number(r.currentStock || 0) * Number(r.costPerUnit || 0)), 0);
  }, [rawMaterials]);

  // Total Customer / Banquet / Checked-in Guest Folio / Khata Receivables (پیسے لینے ہیں)
  const totalReceivables = useMemo(() => {
    const banquetDues = banquetBookings
      .filter(b => b.status === 'confirmed' || b.status === 'tentative')
      .reduce((sum, b) => sum + Math.max(0, Number(b.remainingDue || 0)), 0);
    const guestDues = guests
      .filter(g => g.status === 'checked_in')
      .reduce((sum, g) => {
        const folioTotal = dataService.getGuestFolio(g.id).reduce((fs, f) => fs + (f.amount || 0), 0);
        return sum + Math.max(0, folioTotal - Number(g.advanceDeposit || 0));
      }, 0);
    const khataRec = dataService.getKhataTransactions()
      .filter(k => k.type === 'receivable')
      .reduce((sum, k) => sum + Math.max(0, Number(k.totalAmount || 0) - Number(k.paidAmount || 0)), 0);
    return banquetDues + guestDues + khataRec;
  }, [banquetBookings, guests, refreshTick]);

  // Total Mandi, Meat & Vendor Payables (منڈی و سپلائرز واجبات) — uses shared Ledger query
  const totalPayables = useMemo(() => {
    return dataService.getTotalVendorPayables();
  }, [refreshTick]);

  // Liquid Cash at Counter & Split Cash Handover — same cash-legs total
  // as cashInHand above (float + cash received − rider COD − cash expenses).
  const counterCash = cashInHand;

  const [chartTab, setChartTab] = useState<'rush' | 'trend'>('rush');
  const [chartVisual, setChartVisual] = useState<'capsules' | 'spline'>('capsules');
  const weeklyTrendData = useMemo(() => {
    const result: { label: string; sales: number; expenses: number; profit: number; orders: number; peak?: string }[] = [];
    for (let offset = 6; offset >= 0; offset--) {
      const d = new Date();
      d.setDate(d.getDate() - offset);
      // Same local-day key as todayOrders (was UTC toISOString prefix).
      const dayKey = localDayKey(d);
      const dayLabel = offset === 0 ? (isUrdu ? 'آج' : isRoman ? 'Aaj' : 'Today') : d.toLocaleDateString('en-US', { weekday: 'short' });
      const dayOrders = orders.filter(
        o => o.status !== 'cancelled' && o.settledAt && localDayKey(o.settledAt) === dayKey
      );
      const sales = dayOrders.reduce((s, o) => s + (o.paidAmount ?? o.totalAmount ?? 0), 0);
      const dayExpenses = expenses
        .filter(e => e.date === dayKey)
        .reduce((s, e) => s + (e.amount || 0), 0);
      result.push({
        label: dayLabel,
        sales,
        expenses: dayExpenses,
        profit: sales - dayExpenses,
        orders: dayOrders.length,
        peak: sales > 0 && offset === 0 ? 'Live Today ⚡' : undefined,
      });
    }
    return result;
  }, [orders, expenses, isUrdu, isRoman]);

  // Hourly Peak Rush Data — buckets derive from the SAME todayOrders array
  // as the Today Orders KPI, so bucket counts always sum to the KPI number.
  // Base window 11:00–23:00, extended to include any hour that actually has
  // an order (early/late orders are never silently dropped).
  const [hoveredHourIndex, setHoveredHourIndex] = useState<number | null>(null);
  const hourlyData = useMemo(() => {
    const hourSet = new Set<number>([11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23]);
    todayOrders.forEach(o => {
      if (!o.timestamp) return;
      const h = new Date(o.timestamp).getHours();
      if (!Number.isNaN(h)) hourSet.add(h);
    });
    const hours = Array.from(hourSet).sort((a, b) => a - b);
    const buckets = hours.map(hr => {
      const label = hr === 0 ? '12 AM' : hr === 12 ? '12 PM' : hr > 12 ? `${hr - 12} PM` : `${hr} AM`;
      const matching = todayOrders.filter(o => {
        if (!o.timestamp) return false;
        return new Date(o.timestamp).getHours() === hr;
      });
      return {
        hour: label,
        orders: matching.length,
        delivery: matching.filter(o => o.orderType === 'delivery').length,
        revenue: matching.reduce((s, o) => s + (o.totalAmount || 0), 0),
        peak: undefined as string | undefined,
      };
    });
    const maxCount = Math.max(...buckets.map(b => b.orders), 0);
    if (maxCount > 0) {
      const peakIdx = buckets.findIndex(b => b.orders === maxCount);
      if (peakIdx >= 0) buckets[peakIdx].peak = 'Peak Rush 🔥';
    }
    return buckets;
  }, [todayOrders]);

  // Live KDS Kitchen Station Queue + Category Sales Share for Lower-Left Analytics Panel
  const kdsStationPulse = useMemo(() => {
    const counts: Record<string, { id: string; label: string; icon: string; tickets: number; items: number }> = {
      bbq: { id: 'bbq', label: isUrdu ? 'باربی کیو' : 'BBQ & Grill', icon: '🔥', tickets: 0, items: 0 },
      kitchen: { id: 'kitchen', label: isUrdu ? 'ہاٹ کچن' : 'Hot Kitchen', icon: '🍲', tickets: 0, items: 0 },
      fastfood: { id: 'fastfood', label: isUrdu ? 'فاسٹ فوڈ' : 'Fast Food', icon: '🍔', tickets: 0, items: 0 },
      bar: { id: 'bar', label: isUrdu ? 'کولڈ بار' : 'Cold Bar', icon: '🥤', tickets: 0, items: 0 },
      bakery: { id: 'bakery', label: isUrdu ? 'میٹھے' : 'Desserts', icon: '🍨', tickets: 0, items: 0 },
    };
    pendingOrders.forEach(o => {
      const seenStations = new Set<string>();
      o.items.forEach(it => {
        const st = dataService.getDishStation(it.menuItem);
        if (counts[st]) {
          counts[st].items += it.qty || 1;
          if (!seenStations.has(st)) {
            counts[st].tickets += 1;
            seenStations.add(st);
          }
        }
      });
    });
    return Object.values(counts);
  }, [pendingOrders, isUrdu]);

  const categoryRevenueShare = useMemo(() => {
    const cats = dataService.getCategories();
    const catNames = new Map(cats.map(c => [c.id, isUrdu ? (c.nameUrdu || c.name) : c.name]));
    // Today only — no all-time fallback: an empty today must show the honest
    // empty state, not historical bars under a "today" heading.
    const pool = completedToday;
    const totals = new Map<string, { name: string; revenue: number; qty: number }>();
    let grand = 0;
    pool.forEach(o => {
      o.items.forEach(it => {
        const catId = it.menuItem.category || 'karahi';
        const label = catNames.get(catId) || catId;
        const unit = it.selectedVariant ? it.selectedVariant.price : it.menuItem.price;
        const rev = (unit + (it.selectedModifiers || []).reduce((ms, m) => ms + m.price, 0)) * (it.qty || 1);
        const prev = totals.get(catId) || { name: label, revenue: 0, qty: 0 };
        prev.revenue += rev;
        prev.qty += it.qty || 1;
        totals.set(catId, prev);
        grand += rev;
      });
    });
    return Array.from(totals.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 4)
      .map(c => ({ ...c, pct: grand > 0 ? Math.round((c.revenue / grand) * 100) : 0 }));
  }, [todayOrders, isUrdu]);

  // Top Selling Dishes Leaderboard from Real Orders
  const topDishesData = useMemo(() => {
    const map = new Map<string, { name: string; nameUrdu: string; qty: number; revenue: number }>();
    // Today only (same todayOrders array) — empty today shows the empty state.
    const pool = todayOrders;
    pool.forEach(o => {
      o.items.forEach(item => {
        const key = item.menuItem.id || item.menuItem.name;
        const unit = item.selectedVariant ? item.selectedVariant.price : item.menuItem.price;
        const mods = (item.selectedModifiers || []).reduce((ms, m) => ms + m.price, 0);
        const rev = (unit + mods) * item.qty;
        const prev = map.get(key) || {
          name: item.menuItem.name,
          nameUrdu: item.menuItem.nameUrdu || item.menuItem.name,
          qty: 0,
          revenue: 0,
        };
        prev.qty += item.qty;
        prev.revenue += rev;
        map.set(key, prev);
      });
    });
    const medals = ['🥇', '🥈', '🥉', '⭐', '⭐'];
    return Array.from(map.values())
      .sort((a, b) => b.revenue - a.revenue || b.qty - a.qty)
      .slice(0, 5)
      .map((d, idx) => ({ ...d, medal: medals[idx] || '⭐' }));
  }, [todayOrders]);

  // Dining Channels Share & Breakdown (100% live from real orders)
  const channelData = useMemo(() => {
    const activeToday = todayOrders.filter(o => o.status !== 'cancelled');
    const rawTotal = ordersByType.dineIn + ordersByType.takeaway + ordersByType.delivery + ordersByType.roomService;
    const denom = Math.max(1, rawTotal);
    const revFor = (type: string) =>
      completedToday.filter(o => o.orderType === type).reduce((s, o) => s + (o.paidAmount ?? o.totalAmount ?? 0), 0);
    return [
      { key: 'dine_in', label: t('Dine In Tables', 'ڈائن اِن ٹیبلز', 'طاولات الصالة'), count: ordersByType.dineIn, percent: rawTotal ? Math.round((ordersByType.dineIn / denom) * 100) : 0, color: 'var(--chart-gold)', icon: '🍽️', revenue: revFor('dine_in') },
      { key: 'takeaway', label: t('Takeaway Counter', 'ٹیک اوے کاؤنٹر', 'استلام سفري'), count: ordersByType.takeaway, percent: rawTotal ? Math.round((ordersByType.takeaway / denom) * 100) : 0, color: 'var(--chart-emerald)', icon: '🥡', revenue: revFor('takeaway') },
      { key: 'delivery', label: t('Online Delivery', 'آن لائن ہوم ڈلیوری', 'توصيل منزلي'), count: ordersByType.delivery, percent: rawTotal ? Math.round((ordersByType.delivery / denom) * 100) : 0, color: 'var(--chart-cyan)', icon: '🛵', revenue: revFor('delivery') },
      { key: 'room_service', label: t('Room Service', 'ہوٹل روم سروس', 'خدمة الغرف'), count: ordersByType.roomService, percent: rawTotal ? Math.round((ordersByType.roomService / denom) * 100) : 0, color: 'var(--chart-violet)', icon: '🛎️', revenue: revFor('room_service') },
    ];
  }, [ordersByType, todayOrders, t]);

  // Waiter Shift Sales Performance Leaderboard
  const waiterLeaderboard = useMemo(() => {
    const waiterMap: Record<string, { employee: typeof employees[0]; ordersCount: number; salesTotal: number; commissionTotal: number }> = {};

    employees.filter(e => e.role === 'waiter' || e.role === 'captain').forEach(emp => {
      waiterMap[emp.employeeId] = {
        employee: emp,
        ordersCount: 0,
        salesTotal: 0,
        commissionTotal: 0,
      };
    });

    completedToday.forEach(o => {
      const wId = o.waiterId;
      if (wId && waiterMap[wId]) {
        waiterMap[wId].ordersCount += 1;
        waiterMap[wId].salesTotal += (o.paidAmount ?? o.totalAmount ?? 0);
        waiterMap[wId].commissionTotal += (o.waiterCommission || 0);
      }
    });

    return Object.values(waiterMap).sort((a, b) => b.salesTotal - a.salesTotal);
  }, [employees, completedToday]);

  const recentOrders = [...orders].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()).slice(0, 6);

  const orderTypeLabel = (type: string) => {
    const map: Record<string, [string, string, string]> = {
      dine_in: ['Dine In', 'ڈائن اِن', 'محلي'],
      takeaway: ['Takeaway', 'ٹیک اوے', 'سفري'],
      delivery: ['Delivery', 'ڈلیوری', 'توصيل'],
      room_service: ['Room Service', 'روم سروس', 'خدمة الغرف'],
    };
    const tuple = map[type] || [type, type, type];
    return t(tuple[0], tuple[1], tuple[2]);
  };

  const statusLabel = (s: string) => {
    const map: Record<string, [string, string, string]> = {
      counter_review: ['Counter Review', 'کاؤنٹر جائزہ', 'مراجعة الكاشير'],
      booked: ['Booked', 'بک شدہ', 'محجوز'],
      kot_printed: ['KOT Printed', 'کے او ٹی پرنٹ', 'تم طباعة الطلب'],
      preparing: ['Cooking / Prep', 'تیاری جاری', 'قيد التحضير'],
      ready: ['Ready to Serve', 'تیار برائے پیشکش', 'جاهز للتقديم'],
      served: ['Served', 'پیش کیا گیا', 'تم التقديم'],
      completed: ['Completed', 'مکمل بل', 'مكتمل'],
      cancelled: ['Cancelled', 'منسوخ', 'ملغي'],
    };
    const tuple = map[s] || [s, s, s];
    return t(tuple[0], tuple[1], tuple[2]);
  };

  const statusColor = (s: string) => {
    const map: Record<string, string> = {
      counter_review: 'bg-yellow-500/10 text-yellow-400 border-yellow-500/30 animate-pulse',
      booked: 'bg-blue-500/10 text-blue-400 border-blue-500/30',
      kot_printed: 'bg-amber-500/10 text-amber-400 border-amber-500/30',
      preparing: 'bg-orange-500/10 text-orange-400 border-orange-500/30',
      ready: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30 animate-pulse',
      served: 'bg-cyan-500/10 text-cyan-400 border-cyan-500/30',
      completed: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
      cancelled: 'bg-rose-500/10 text-rose-400 border-rose-500/30',
    };
    return map[s] || 'bg-stone-500/10 text-stone-400';
  };

  const netProfit = expenseStats.netProfitToday;
  const isNetProfitPositive = netProfit >= 0;

  // SVG Area Chart points calculation
  const chartW = 740;
  const chartH = 190;
  const padL = 40;
  const padR = 25;
  const padT = 20;
  const padB = 30;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;
  // Axis scales to the ACTUAL data max via a nice ceiling — no fixed
  // 10-order / Rs 1,000 floor, so small days don't render as tall capsules
  // against a fake axis. All-zero data renders an empty state instead.
  const maxOrdersRaw = Math.max(0, ...hourlyData.map(d => d.orders));
  const maxOrders = Math.max(1, niceCeil(maxOrdersRaw));
  const rushEmpty = todayOrders.length === 0;
  const points = hourlyData.map((d, i) => {
    const x = padL + (i / (hourlyData.length - 1)) * plotW;
    const y = padT + plotH - (d.orders / maxOrders) * plotH;
    return { x, y, ...d };
  });

  // Smooth SVG Path
  const pathD = points.reduce((acc, pt, i, arr) => {
    if (i === 0) return `M ${pt.x},${pt.y}`;
    const prev = arr[i - 1];
    const cx = (prev.x + pt.x) / 2;
    return `${acc} C ${cx},${prev.y} ${cx},${pt.y} ${pt.x},${pt.y}`;
  }, '');

  const areaD = `${pathD} L ${points[points.length - 1].x},${padT + plotH} L ${points[0].x},${padT + plotH} Z`;

  const trendMaxRaw = Math.max(0, ...weeklyTrendData.map(d => d.sales));
  const maxTrendSales = Math.max(1, niceCeil(trendMaxRaw));
  const trendEmpty = trendMaxRaw === 0;
  const trendPoints = weeklyTrendData.map((d, i) => {
    const x = padL + (i / (weeklyTrendData.length - 1)) * plotW;
    const y = padT + plotH - (d.sales / maxTrendSales) * plotH;
    return { x, y, ...d };
  });

  const trendPathD = trendPoints.reduce((acc, pt, i, arr) => {
    if (i === 0) return `M ${pt.x},${pt.y}`;
    const prev = arr[i - 1];
    const cx = (prev.x + pt.x) / 2;
    return `${acc} C ${cx},${prev.y} ${cx},${pt.y} ${pt.x},${pt.y}`;
  }, '');

  const trendAreaD = `${trendPathD} L ${trendPoints[trendPoints.length - 1].x},${padT + plotH} L ${trendPoints[0].x},${padT + plotH} Z`;

  return (
    <div className="space-y-6 w-full max-w-none mx-auto">
      {/* Animated Live Ticker & Operational Status Header */}
      <div className="p-4 rounded-3xl glass-card neon-card border border-amber-500/40 shadow-2xl flex flex-col md:flex-row md:items-center justify-between gap-4 relative overflow-hidden">
        <div className="flex items-center gap-3">
          <div className="h-12 w-12 rounded-2xl bg-gradient-to-tr from-amber-500 via-orange-500 to-amber-300 text-black flex items-center justify-center font-black shadow-lg shadow-amber-500/30 animate-pulse shrink-0">
            <Zap className="h-6 w-6 stroke-[2.5]" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg sm:text-xl font-black text-white tracking-tight font-serif">
                {t('Live Operations & Visual Analytics Dashboard', 'لائیو آپریشنز و گرافیکل اینالیٹکس ڈیش بورڈ', 'لوحة تحكم العمليات المباشرة والرسوم البيانية')}
              </h2>
              <span className="flex h-2.5 w-2.5 relative">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
              </span>
            </div>
            <p className="text-xs text-stone-400">
              {language === 'ar'
                ? `نظرة مباشرة شاملة مع الرسوم البيانية — ${settings.businessNameUrdu || settings.businessName}`
                : language === 'ur'
                ? `لائیو جائزہ مع رش کے اوقات اور مقبول ترین ڈشز کے گراف — ${settings.businessNameUrdu || settings.businessName}`
                : isRoman
                ? `Live jaiza — rush ke auqat aur mashhoor dishes ke graph ke sath — ${settings.businessName}`
                : `Real-time management overview with peak rush graphs — ${settings.businessName}`}
            </p>
          </div>
        </div>

        {/* Live Counters Banner */}
        <div className="flex items-center gap-2 flex-wrap">
          {(() => {
            const sc = restaurantSaasService.getSaasCache();
            if (!sc) return null;
            const expRaw = sc.expiresAt;
            const daysLeft = sc.daysRemaining;
            const isTrialBadge = sc.isTrial;
            const expStr = expRaw && expRaw !== 'Unactivated' && !Number.isNaN(new Date(expRaw).getTime())
              ? new Date(expRaw).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
              : (expRaw && expRaw !== 'Unactivated' ? expRaw : '');
            return (
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs font-mono text-emerald-300 shadow-inner">
                <Clock className="h-3.5 w-3.5 text-emerald-400" />
                <span className="font-bold">
                  {isTrialBadge ? 'Trial Active' : 'Cloud Active'} — {daysLeft}d left{expStr ? ` (exp ${expStr})` : ''}
                </span>
              </div>
            );
          })()}

          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-stone-900 border border-amber-500/30 text-xs font-mono text-amber-400 shadow-inner">
            <Activity className="h-4 w-4 text-amber-400 animate-spin" />
            <span className="font-bold">{pendingOrders.length} {t('Active KDS Orders', 'کچن میں آرڈرز', 'طلبات نشطة')}</span>
          </div>

          <div className="text-xs text-stone-400 font-mono bg-stone-900 border border-stone-800 px-3 py-1.5 rounded-xl">
            {new Date().toLocaleDateString(language === 'ar' ? 'ar-SA' : isEn ? 'en-US' : 'ur-PK', {
              weekday: 'short',
              year: 'numeric',
              month: 'short',
              day: 'numeric',
            })}
          </div>
        </div>
      </div>

      {/* ─── AWAIS KPI STRIP — every number reconciles to its detail list ─── */}
      {(() => {
        // Sale recognition day = settled day (settledAt, falling back to the
        // order timestamp for legacy settled orders) on the SAME local-day
        // key used everywhere else on this screen.
        const settledToday = orders.filter(o => o.status !== 'cancelled' && o.settledAt && localDayKey(o.settledAt) === todayLocalKey);
        const aajKiSale = settledToday.reduce((s, o) => s + (o.paidAmount ?? o.totalAmount ?? 0), 0);
        const dailyCash = weeklyTrendData.map((_, i) => {
          const d = new Date();
          d.setDate(d.getDate() - (6 - i));
          const key = localDayKey(d);
          // Same cash-legs definition as the Rokar card (partial cash and
          // khata cash receipts included), per day.
          return cashReceivedToday(orders, khataToday, key);
        });
        const kpis = [
          { label: t('Aaj ki Sale', 'آج کی سیل', 'مبيعات اليوم'), value: formatMoney(aajKiSale, settings), sub: `${settledToday.length} ${t('settled bills', 'مکمل بل', 'فواتير')}`, icon: <TrendingUp className="h-5 w-5 text-emerald-400" />, tab: 'reports', spark: weeklyTrendData.map(d => d.sales), stroke: 'var(--chart-emerald)' },
          { label: t('Occupied Tables', 'بھرے ٹیبلز', 'الطاولات المشغولة'), value: `${tableCounts.busy}/${tableCounts.total}`, sub: `${tableCounts.available} ${t('Available', 'خالی', 'متاح')}`, icon: <LayoutGrid className="h-5 w-5 text-amber-400" />, tab: 'tables', spark: hourlyData.map(h => h.orders), stroke: 'var(--chart-gold)' },
          { label: t('Pending Orders', 'زیرِ تکمیل آرڈرز', 'طلبات معلقة'), value: pendingOrders.length, sub: t('Kitchen Queue', 'کچن قطار', 'قائمة المطبخ'), icon: <ChefHat className="h-5 w-5 text-rose-400" />, tab: 'kitchen', spark: weeklyTrendData.map(d => d.orders), stroke: 'var(--chart-rose)' },
          { label: t('Cash Rokar', 'کیش روکر', 'النقدية'), value: formatMoney(counterCash, settings), sub: t('Cash received today', 'آج کی نقد وصولی', 'نقد اليوم'), icon: <Wallet className="h-5 w-5 text-emerald-400" />, tab: 'khata', spark: dailyCash, stroke: 'var(--chart-gold)' },
        ];
        return (
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
            {kpis.map(k => (
              <button
                key={k.label}
                type="button"
                onClick={() => onNavigateTab && onNavigateTab(k.tab)}
                className="kpi-card rounded-3xl p-3.5 sm:p-5 text-start cursor-pointer flex items-start justify-between gap-2 sm:gap-3 min-w-0 overflow-hidden"
              >
                <span className="min-w-0">
                  <span className="block text-[11px] font-black uppercase tracking-wide text-emerald-700 dark:text-emerald-400">{k.label}</span>
                  <span dir="ltr" className="block text-[22px] leading-tight sm:text-3xl font-black text-stone-900 dark:text-white money-num tabular-nums tracking-normal my-1 break-words">{k.value}</span>
                  <span className="block text-[11px] text-stone-500 dark:text-stone-400 font-medium">{k.sub}</span>
                  <Sparkline values={k.spark} stroke={k.stroke} fill={`color-mix(in srgb, ${k.stroke} 18%, transparent)`} />
                </span>
                <span className="p-2 sm:p-2.5 rounded-2xl bg-stone-900/90 border border-emerald-500/25 shrink-0">{k.icon}</span>
              </button>
            ))}
          </div>
        );
      })()}

      {/* ─── ANALYTICS ROW: occupancy donut + top items + hourly bars (all real data) ─── */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <section className="kpi-card rounded-3xl p-4 sm:p-5 overflow-hidden min-w-0" aria-label={t('Table Occupancy', 'ٹیبل مصروفیت', 'إشغال الطاولات')}>
          <h3 className="text-sm font-black text-stone-900 dark:text-white mb-3 flex items-center gap-2">
            <LayoutGrid className="h-4 w-4 text-amber-500" />
            {t('Table Occupancy', 'ٹیبل مصروفیت', 'إشغال الطاولات')}
          </h3>
          <OccupancyDonut
            slices={[
              { label: t('Dining', 'کھانا جاری', 'مشغولة'), count: tableCounts.dining, color: 'var(--chart-rose)' },
              { label: t('Billed', 'بل تیار', 'تمت فوترتها'), count: tableCounts.billed, color: 'var(--chart-blue)' },
              { label: t('Reserved', 'بک', 'محجوزة'), count: tableCounts.reserved, color: 'var(--chart-gold)' },
              { label: t('Available', 'خالی', 'متاحة'), count: tableCounts.available, color: 'var(--chart-emerald)' },
            ]}
            centerValue={`${tableCounts.busy}/${tableCounts.total}`}
            centerLabel={t('tables busy now', 'ٹیبل اس وقت مصروف', 'طاولات مشغولة الآن')}
          />
        </section>

        <section className="kpi-card rounded-3xl p-4 sm:p-5 overflow-hidden min-w-0" aria-label={t('Top Selling Items', 'سب سے زیادہ بکنے والے آئٹمز', 'الأصناف الأكثر مبيعا')}>
          <h3 className="text-sm font-black text-stone-900 dark:text-white mb-3 flex items-center gap-2">
            <Flame className="h-4 w-4 text-rose-500" />
            {t('Top Selling Items', 'سب سے زیادہ بکنے والے آئٹمز', 'الأصناف الأكثر مبيعا')}
          </h3>
          <TopItemsBars items={topDishesData} formatMoney={(n) => formatMoney(n, settings)} />
        </section>

        <section className="kpi-card rounded-3xl p-4 sm:p-5 overflow-hidden min-w-0" aria-label={t('Peak Hours — Orders by Hour', 'پیک اوقات — فی گھنٹہ آرڈرز', 'ساعات الذروة')}>
          <h3 className="text-sm font-black text-stone-900 dark:text-white mb-3 flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-emerald-500" />
            {t('Peak Hours — Orders by Hour', 'پیک اوقات — فی گھنٹہ آرڈرز', 'ساعات الذروة — الطلبات بالساعة')}
          </h3>
          <HourlyBars buckets={hourlyData} />
        </section>
      </div>

      {/* Quick Desktop Operations Navigation Bar */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs custom-scrollbar">
        <button
          onClick={() => onNavigateTab && onNavigateTab('kitchen')}
          className="min-h-[44px] flex items-center gap-2 px-3.5 py-2.5 rounded-2xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 font-bold border border-amber-500/30 transition shadow-sm hover:scale-105 active:scale-95 cursor-pointer shrink-0"
        >
          <ChefHat className="h-4 w-4" />
          <span>{isUrdu ? '🍳 کچن KDS اسکرین' : 'Kitchen KDS Screen'}</span>
          <ArrowRight className="h-3 w-3 opacity-60" />
        </button>
        <button
          onClick={() => onNavigateTab && onNavigateTab('tables')}
          className="min-h-[44px] flex items-center gap-2 px-3.5 py-2.5 rounded-2xl bg-blue-500/10 hover:bg-blue-500/20 text-blue-400 font-bold border border-blue-500/30 transition shadow-sm hover:scale-105 active:scale-95 cursor-pointer shrink-0"
        >
          <LayoutGrid className="h-4 w-4" />
          <span>{isUrdu ? '🍽️ ٹیبل فلور پلان' : 'Table Floor Plan'}</span>
          <ArrowRight className="h-3 w-3 opacity-60" />
        </button>
        <button
          onClick={() => onNavigateTab && onNavigateTab('hotel')}
          className="min-h-[44px] flex items-center gap-2 px-3.5 py-2.5 rounded-2xl bg-purple-500/10 hover:bg-purple-500/20 text-purple-400 font-bold border border-purple-500/30 transition shadow-sm hover:scale-105 active:scale-95 cursor-pointer shrink-0"
        >
          <Building2 className="h-4 w-4" />
          <span>{isUrdu ? '🏨 ہوٹل رومز و فولیو' : 'Hotel Rooms & Folios'}</span>
          <ArrowRight className="h-3 w-3 opacity-60" />
        </button>
        <button
          onClick={() => onNavigateTab && onNavigateTab('pos')}
          className="min-h-[44px] flex items-center gap-2 px-3.5 py-2.5 rounded-2xl bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 font-bold border border-emerald-500/30 transition shadow-sm hover:scale-105 active:scale-95 cursor-pointer shrink-0"
        >
          <UtensilsCrossed className="h-4 w-4" />
          <span>{isUrdu ? '⚡ نیا آرڈر بل (POS)' : 'Fast POS Counter'}</span>
          <ArrowRight className="h-3 w-3 opacity-60" />
        </button>
        <button
          onClick={() => onNavigateTab && onNavigateTab('expenses')}
          className="min-h-[44px] flex items-center gap-2 px-3.5 py-2.5 rounded-2xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 font-bold border border-rose-500/30 transition shadow-sm hover:scale-105 active:scale-95 cursor-pointer shrink-0"
        >
          <Receipt className="h-4 w-4" />
          <span>{isUrdu ? '💵 روزانہ اخراجات' : 'Daily Expenses'}</span>
          <ArrowRight className="h-3 w-3 opacity-60" />
        </button>
      </div>

      {/* ─── MASTER RESTAURANT FINANCIAL & KHATA SCORECARD (مکمل کھاتہ و فنانشل سمری) ─── */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-xl">📊</span>
            <div>
              <h3 className="text-sm font-black text-white flex items-center gap-2">
                <span>{isUrdu ? 'مکمل فنانشل کھاتہ و کاروباری حساب کتاب' : 'Master Restaurant Financial & Khata Overview'}</span>
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 font-mono text-[10px] font-bold border border-emerald-500/30">
                  Live Ledger
                </span>
              </h3>
              <p className="text-[11px] text-stone-400">
                {isUrdu ? 'کتنے پیسے لینے ہیں، منڈی و سپلائرز کو دینے ہیں، کچن راشن مالیت، خالص منافع، اور دراز کا کیش' : 'Receivables, Mandi payables, raw food inventory valuation, net profit, and counter cash'}
              </p>
            </div>
          </div>
          <span className="text-[11px] font-mono text-stone-400 hidden sm:inline">
            Auto-Reconciled across counters
          </span>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 sm:gap-3.5">
          {/* 1. Receivables: Banquet / Corporate / Regular Customers */}
          <div
            onClick={() => onNavigateTab && onNavigateTab('khata')}
            className="p-4 rounded-2xl bg-gradient-to-br from-emerald-500/10 via-transparent to-transparent border border-emerald-500/30 hover:border-emerald-500 transition-all shadow-xs hover:shadow-lg group block space-y-2 cursor-pointer relative overflow-hidden"
          >
            <div className="absolute -end-3 -bottom-3 w-16 h-16 bg-emerald-500/10 rounded-full blur-xl group-hover:scale-150 transition-transform" />
            <div className="flex items-center justify-between relative z-10">
              <span className="text-xs font-bold text-stone-200 flex items-center gap-1.5">
                <span className="text-base">📥</span>
                <span>{isUrdu ? 'پیسے لینے ہیں' : 'Receivables'}</span>
              </span>
              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                {isUrdu ? 'پارٹی ادھار' : 'Credit'}
              </span>
            </div>
            <div dir="ltr" className="text-xl sm:text-2xl font-black money-num tabular-nums tracking-normal break-words text-emerald-400 group-hover:scale-[1.02] transition-transform relative z-10">
              {formatMoney(totalReceivables, settings)}
            </div>
            <div className="flex items-center justify-between text-[11px] text-stone-400 pt-1 border-t border-stone-800 relative z-10">
              <span>{isUrdu ? 'ہال بکنگز و ادھار کھاتہ دار' : 'Banquet & credit accounts'}</span>
              <span className="font-bold text-emerald-400 group-hover:underline">{isUrdu ? 'کھاتہ دیکھیں ←' : 'View Khata →'}</span>
            </div>
          </div>

          {/* 2. Payables: Mandi, Meat & Vendor Payables */}
          <div
            onClick={() => onNavigateTab && onNavigateTab('khata', 'payables')}
            className="p-4 rounded-2xl bg-gradient-to-br from-rose-500/10 via-transparent to-transparent border border-rose-500/30 hover:border-rose-500 transition-all shadow-xs hover:shadow-lg group block space-y-2 cursor-pointer relative overflow-hidden"
          >
            <div className="absolute -end-3 -bottom-3 w-16 h-16 bg-rose-500/10 rounded-full blur-xl group-hover:scale-150 transition-transform" />
            <div className="flex items-center justify-between relative z-10">
              <span className="text-xs font-bold text-stone-200 flex items-center gap-1.5">
                <span className="text-base">📤</span>
                <span>{isUrdu ? 'پیسے دینے ہیں' : 'Payables'}</span>
              </span>
              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-400 border border-rose-500/30">
                {isUrdu ? 'منڈی سپلائر' : 'Vendors'}
              </span>
            </div>
            <div dir="ltr" className="text-xl sm:text-2xl font-black money-num tabular-nums tracking-normal break-words text-rose-400 group-hover:scale-[1.02] transition-transform relative z-10">
              {formatMoney(totalPayables, settings)}
            </div>
            <div className="flex items-center justify-between gap-2 text-[11px] text-stone-400 pt-1 border-t border-stone-800 relative z-10">
              <span className="break-words whitespace-normal">{isUrdu ? 'گوشت، چکن و سبزی منڈی' : 'Meat, poultry & veg mandi'}</span>
              <span className="font-bold text-rose-400 group-hover:underline whitespace-nowrap shrink-0">{isUrdu ? 'ادائیگی کریں ←' : 'Pay Vendors →'}</span>
            </div>
          </div>

          {/* 3. Stock Valuation: Raw Food Ration & Store Stock */}
          <div
            onClick={() => onNavigateTab && onNavigateTab('inventory')}
            className="p-4 rounded-2xl bg-gradient-to-br from-amber-500/10 via-transparent to-transparent border border-amber-500/30 hover:border-amber-500 transition-all shadow-xs hover:shadow-lg group block space-y-2 cursor-pointer relative overflow-hidden"
          >
            <div className="absolute -end-3 -bottom-3 w-16 h-16 bg-amber-500/10 rounded-full blur-xl group-hover:scale-150 transition-transform" />
            <div className="flex items-center justify-between relative z-10">
              <span className="text-xs font-bold text-stone-200 flex items-center gap-1.5">
                <span className="text-base">📦</span>
                <span>{isUrdu ? 'کچن راشن مالیت' : 'Stock Value'}</span>
              </span>
              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-400 border border-amber-500/30">
                {rawMaterials.length} {isUrdu ? 'آئٹمز' : 'Items'}
              </span>
            </div>
            <div dir="ltr" className="text-xl sm:text-2xl font-black money-num tabular-nums tracking-normal break-words text-amber-400 group-hover:scale-[1.02] transition-transform relative z-10">
              {formatMoney(rawStockValuation, settings)}
            </div>
            <div className="flex items-center justify-between gap-2 text-[11px] text-stone-400 pt-1 border-t border-stone-800 relative z-10">
              <span className="break-words whitespace-normal">{isUrdu ? 'چاول، گھی، آئل، مصالحہ جات' : 'Rice, oil, spices & packing'}</span>
              <span className="font-bold text-amber-400 group-hover:underline whitespace-nowrap shrink-0">{isUrdu ? 'اسٹاک دیکھیں ←' : 'Inventory →'}</span>
            </div>
          </div>

          {/* 4. Net Restaurant Profit */}
          <div
            onClick={() => onNavigateTab && onNavigateTab('expenses')}
            className="p-4 rounded-2xl bg-gradient-to-br from-cyan-500/10 via-transparent to-transparent border border-cyan-500/30 hover:border-cyan-500 transition-all shadow-xs hover:shadow-lg group block space-y-2 cursor-pointer relative overflow-hidden"
          >
            <div className="absolute -end-3 -bottom-3 w-16 h-16 bg-cyan-500/10 rounded-full blur-xl group-hover:scale-150 transition-transform" />
            <div className="flex items-center justify-between relative z-10">
              <span className="text-xs font-bold text-stone-200 flex items-center gap-1.5">
                <span className="text-base">📈</span>
                <span>{isUrdu ? 'خالص منافع' : 'Net Profit'}</span>
              </span>
              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-cyan-500/15 text-cyan-400 border border-cyan-500/30">
                {isNetProfitPositive ? '+Surplus' : '-Deficit'}
              </span>
            </div>
            <div dir="ltr" className="text-xl sm:text-2xl font-black money-num tabular-nums tracking-normal break-words text-cyan-400 group-hover:scale-[1.02] transition-transform relative z-10">
              {netProfit < 0 ? '-' : ''}{formatMoney(Math.abs(netProfit), settings)}
            </div>
            <div className="flex items-center justify-between gap-2 text-[11px] text-stone-400 pt-1 border-t border-stone-800 relative z-10">
              <span className="break-words whitespace-normal">{isUrdu ? `فوڈ کاسٹ ${formatMoney(expenseStats.todayFoodCost || 0, settings)} منہا` : `After ${formatMoney(expenseStats.todayFoodCost || 0, settings)} Food Cost & Exp`}</span>
              <span className="font-bold text-cyan-400 group-hover:underline whitespace-nowrap shrink-0">{isUrdu ? 'اخراجات دیکھیں ←' : 'Expenses →'}</span>
            </div>
          </div>

          {/* 5. Daily Kitchen & Restaurant Expenses */}
          <div
            onClick={() => onNavigateTab && onNavigateTab('expenses')}
            className="p-4 rounded-2xl bg-gradient-to-br from-orange-500/10 via-transparent to-transparent border border-orange-500/30 hover:border-orange-500 transition-all shadow-xs hover:shadow-lg group block space-y-2 cursor-pointer relative overflow-hidden"
          >
            <div className="absolute -end-3 -bottom-3 w-16 h-16 bg-orange-500/10 rounded-full blur-xl group-hover:scale-150 transition-transform" />
            <div className="flex items-center justify-between relative z-10">
              <span className="text-xs font-bold text-stone-200 flex items-center gap-1.5">
                <span className="text-base">💸</span>
                <span>{isUrdu ? 'کچن اخراجات' : 'Daily Expenses'}</span>
              </span>
              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-orange-500/15 text-orange-400 border border-orange-500/30">
                {expenseStats.totalCount} {isUrdu ? 'واؤچرز' : 'Vouchers'}
              </span>
            </div>
            <div dir="ltr" className="text-xl sm:text-2xl font-black money-num tabular-nums tracking-normal break-words text-orange-400 group-hover:scale-[1.02] transition-transform relative z-10">
              {formatMoney(expenseStats.todayExpenses, settings)}
            </div>
            <div className="flex items-center justify-between gap-2 text-[11px] text-stone-400 pt-1 border-t border-stone-800 relative z-10">
              <span className="break-words whitespace-normal">{isUrdu ? 'گیس، کوئلہ، یوٹیلیٹیز و دیہاڑی' : 'Gas, fuel, staff & utilities'}</span>
              <span className="font-bold text-orange-400 group-hover:underline whitespace-nowrap shrink-0">{isUrdu ? 'خرچہ درج کریں ←' : 'Add Expense →'}</span>
            </div>
          </div>

          {/* 6. Cashier Drawer & Rider Cash Handover */}
          <div
            onClick={() => onNavigateTab && onNavigateTab('pos')}
            className="p-4 rounded-2xl bg-gradient-to-br from-teal-500/10 via-transparent to-transparent border border-teal-500/30 hover:border-teal-500 transition-all shadow-xs hover:shadow-lg group block space-y-2 cursor-pointer relative overflow-hidden"
          >
            <div className="absolute -end-3 -bottom-3 w-16 h-16 bg-teal-500/10 rounded-full blur-xl group-hover:scale-150 transition-transform" />
            <div className="flex items-center justify-between relative z-10">
              <span className="text-xs font-bold text-stone-200 flex items-center gap-1.5">
                <span className="text-base">💵</span>
                <span>{isUrdu ? 'کاؤنٹر دراز کیش' : 'Cash in Hand'}</span>
              </span>
              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-teal-500/15 text-teal-400 border border-teal-500/30">
                {isUrdu ? 'موجود کیش' : 'Liquid'}
              </span>
            </div>
            <div dir="ltr" className="text-xl sm:text-2xl font-black money-num tabular-nums tracking-normal break-words text-teal-400 group-hover:scale-[1.02] transition-transform relative z-10">
              {formatMoney(counterCash, settings)}
            </div>
            <div className="flex items-center justify-between gap-2 text-[11px] text-stone-400 pt-1 border-t border-stone-800 relative z-10">
              <span className="break-words whitespace-normal">{isUrdu ? 'کیشیئر دراز و رائیڈر وصولی' : 'Drawer cash & rider handover'}</span>
              <span className="font-bold text-teal-400 group-hover:underline whitespace-nowrap shrink-0">{isUrdu ? 'کاؤنٹر کھولیں ←' : 'Counter POS →'}</span>
            </div>
          </div>
        </div>
      </div>

      {/* ════════════════════════════════════════════════════════════════════════════════════
          LIVE VISUAL GRAPHS & CHARTS SUITE (Interactive Dynamic Charts)
         ════════════════════════════════════════════════════════════════════════════════════ */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN: Compact Peak Rush Chart + Live KDS Station & Category Analytics */}
        <div className="lg:col-span-8 flex flex-col gap-5">
        <div className="p-4 sm:p-5 rounded-3xl glass-card neon-card border border-amber-500/35 shadow-xl space-y-3 flex flex-col overflow-hidden min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-stone-800 pb-3">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2 font-serif">
                <span className="p-1 rounded-lg bg-amber-500/20 text-amber-400">⚡</span>
                <span>
                  {chartTab === 'rush'
                    ? (isUrdu ? 'رش کے اوقات و آرڈر کثافت گراف (Hourly Peak Rush)' : 'Hourly Peak Rush & Order Density Chart')
                    : (isUrdu ? '7 روزہ سیلز، لاگت و منافع گراف (7-Day Financial Velocity)' : '7-Day Sales, Cost & Profit Trajectory')}
                </span>
              </h3>
              <p className="text-[11px] text-stone-400 mt-0.5">
                {chartTab === 'rush'
                  ? (isUrdu ? 'لنچ رش (1 تا 3 بجے) اور ڈنر رش (8 تا 11 بجے) کا مکمل لائیو تجزیہ' : 'Analysis of Lunch rush (1-3 PM) vs Dinner peak rush (8-11 PM)')
                  : (isUrdu ? 'روزانہ کی کل فروخت، کچن لاگت اور خالص بچت کا گرافیکل موازنہ' : '7-Day comparison of Daily Sales vs Food Cost & Overheads')}
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {/* Visual Mode Switcher: Capsules | Spline */}
              <div className="inline-flex p-0.5 rounded-xl bg-stone-900 border border-stone-800">
                <button
                  type="button"
                  onClick={() => setChartVisual('capsules')}
                  className={`min-h-[40px] px-2.5 py-1 rounded-lg text-[11px] font-black transition cursor-pointer ${
                    chartVisual === 'capsules'
                      ? 'bg-lime-400 text-stone-950 shadow-xs'
                      : 'text-stone-400 hover:text-white'
                  }`}
                >
                  Capsules
                </button>
                <button
                  type="button"
                  onClick={() => setChartVisual('spline')}
                  className={`min-h-[40px] px-2.5 py-1 rounded-lg text-[11px] font-black transition cursor-pointer ${
                    chartVisual === 'spline'
                      ? 'bg-lime-400 text-stone-950 shadow-xs'
                      : 'text-stone-400 hover:text-white'
                  }`}
                >
                  Spline
                </button>
              </div>

              {/* Tab Selector Buttons */}
              <div className="inline-flex p-1 rounded-xl bg-stone-900 border border-stone-800">
                <button
                  type="button"
                  onClick={() => setChartTab('rush')}
                  className={`min-h-[40px] px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    chartTab === 'rush'
                      ? 'bg-amber-500 text-stone-950 shadow-sm'
                      : 'text-stone-400 hover:text-white'
                  }`}
                >
                  ⚡ {isUrdu ? 'رش اوقات' : 'Hourly Rush'}
                </button>
                <button
                  type="button"
                  onClick={() => setChartTab('trend')}
                  className={`min-h-[40px] px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    chartTab === 'trend'
                      ? 'bg-cyan-500 text-stone-950 shadow-sm'
                      : 'text-stone-400 hover:text-white'
                  }`}
                >
                  📈 {isUrdu ? '7 روزہ منافع' : '7-Day Trend'}
                </button>
              </div>
            </div>
          </div>

          {/* Interactive SVG Area Chart (Compact Height — Zero Dead Space).
              Zero-data tabs render an honest empty state: no bars, no fake
              axis, no invented peak hour. */}
          <div className="relative w-full overflow-hidden select-none">
            {(chartTab === 'rush' && rushEmpty) || (chartTab === 'trend' && trendEmpty) ? (
              <div className="h-44 sm:h-48 flex flex-col items-center justify-center gap-2 text-center px-4">
                <BarChart3 className="h-8 w-8 text-stone-600" />
                <p className="text-sm font-bold text-stone-300">
                  {chartTab === 'rush'
                    ? (isUrdu ? 'آج ابھی کوئی آرڈر نہیں' : isRoman ? 'Aaj abhi koi order nahi' : language === 'ar' ? 'لا طلبات بعد اليوم' : 'No orders yet today')
                    : (isUrdu ? 'پچھلے 7 دن میں کوئی سیل نہیں ہوئی' : isRoman ? 'Pichhle 7 din me koi sale nahi hui' : language === 'ar' ? 'لا مبيعات في آخر 7 أيام' : 'No sales in the last 7 days')}
                </p>
                <p className="text-[11px] text-stone-500">
                  {chartTab === 'rush'
                    ? (isUrdu ? 'پہلا آرڈر آتے ہی رش گراف یہاں نظر آئے گا۔' : isRoman ? 'Pehla order aate hi rush graph yahan nazar aayega.' : language === 'ar' ? 'سيظهر الرسم بعد أول طلب.' : 'The rush chart will appear after the first order.')
                    : (isUrdu ? 'سیل ہوتے ہی 7 روزہ ٹرینڈ یہاں نظر آئے گا۔' : isRoman ? 'Sale hote hi 7 din ka trend yahan nazar aayega.' : language === 'ar' ? 'سيظهر الاتجاه بعد أول عملية بيع.' : 'The 7-day trend will appear after the first sale.')}
                </p>
              </div>
            ) : (
            <>
            <svg viewBox={`0 0 ${chartW} ${chartH}`} className="w-full h-44 sm:h-48 block overflow-visible">
              <defs>
                <linearGradient id="rushGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" style={{ stopColor: 'var(--chart-gold)' }} stopOpacity="0.45" />
                  <stop offset="60%" style={{ stopColor: 'var(--chart-gold)' }} stopOpacity="0.12" />
                  <stop offset="100%" style={{ stopColor: 'var(--chart-gold)' }} stopOpacity="0.01" />
                </linearGradient>
                <linearGradient id="trendGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" style={{ stopColor: 'var(--chart-cyan)' }} stopOpacity="0.45" />
                  <stop offset="60%" style={{ stopColor: 'var(--chart-cyan)' }} stopOpacity="0.12" />
                  <stop offset="100%" style={{ stopColor: 'var(--chart-cyan)' }} stopOpacity="0.01" />
                </linearGradient>
              </defs>

              {/* Grid Horizontal Guidelines — unique positive ticks scaled to data */}
              {Array.from(new Set((chartTab === 'rush'
                ? [Math.round(maxOrders * 0.33), Math.round(maxOrders * 0.66), maxOrders]
                : [Math.round(maxTrendSales * 0.33), Math.round(maxTrendSales * 0.66), Math.round(maxTrendSales * 0.95)]
              ).filter(v => v > 0))).map((val, idx) => {
                const maxVal = chartTab === 'rush' ? maxOrders : maxTrendSales;
                const y = padT + plotH - (val / maxVal) * plotH;
                return (
                  <g key={`${val}-${idx}`}>
                    <line x1={padL} y1={y} x2={chartW - padR} y2={y} className="chart-grid-line" strokeDasharray="4 4" />
                    <text x={padL - 8} y={y + 3} className="chart-axis-text" fontSize="11" fontFamily="monospace" textAnchor="end">
                      {chartTab === 'rush' ? val : val >= 1000 ? `${Number((val / 1000).toFixed(1))}k` : val}
                    </text>
                  </g>
                );
              })}

              {chartVisual === 'spline' ? (
                <>
                  {/* Shaded Area Fill */}
                  <path d={chartTab === 'rush' ? areaD : trendAreaD} fill={chartTab === 'rush' ? "url(#rushGradient)" : "url(#trendGradient)"} />

                  {/* Glowing Outline Curve */}
                  <path
                    d={chartTab === 'rush' ? pathD : trendPathD}
                    fill="none"
                    style={{ stroke: chartTab === 'rush' ? 'var(--chart-gold)' : 'var(--chart-cyan)' }}
                    strokeWidth="3"
                    strokeLinecap="round"
                  />
                </>
              ) : (
                <g>
                  <defs>
                    <linearGradient id="restCapAmber" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" style={{ stopColor: 'var(--chart-gold-soft)' }} />
                      <stop offset="100%" style={{ stopColor: 'var(--chart-gold)' }} />
                    </linearGradient>
                    <linearGradient id="restCapCyan" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" style={{ stopColor: 'var(--chart-cyan-soft)' }} />
                      <stop offset="100%" style={{ stopColor: 'var(--chart-cyan)' }} />
                    </linearGradient>
                  </defs>
                  {(chartTab === 'rush' ? points : trendPoints).map((pt, idx, arr) => {
                    const capW = Math.max(12, Math.min(24, (plotW / Math.max(1, arr.length)) * 0.52));
                    const rx = pt.x - capW / 2;
                    const rawH = padT + plotH - pt.y;
                    // Zero value = zero fill. No minimum-height stub bars.
                    const value = chartTab === 'rush' ? (pt as any).orders : (pt as any).sales;
                    const fillH = value > 0 ? Math.max(8, rawH) : 0;
                    return (
                      <g
                        key={`rcap-${idx}`}
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredHourIndex(idx)}
                        onMouseLeave={() => setHoveredHourIndex(null)}
                      >
                        <rect
                          x={rx}
                          y={padT}
                          width={capW}
                          height={plotH}
                          rx={capW / 2}
                          style={{ fill: 'var(--chart-grid)' }}
                        />
                        {fillH > 0 && (
                          <rect
                            x={rx}
                            y={padT + plotH - fillH}
                            width={capW}
                            height={fillH}
                            rx={capW / 2}
                            fill={chartTab === 'rush' ? 'url(#restCapAmber)' : 'url(#restCapCyan)'}
                            className="bento-capsule-bar"
                          />
                        )}
                      </g>
                    );
                  })}
                </g>
              )}

              {/* Interactive Point Markers */}
              {(chartTab === 'rush' ? points : trendPoints).map((pt, idx) => {
                const isHovered = hoveredHourIndex === idx;
                const isPeak = !!(pt as any).peak;
                return (
                  <g
                    key={idx}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredHourIndex(idx)}
                    onMouseLeave={() => setHoveredHourIndex(null)}
                  >
                    {/* Hover vertical scanning bar */}
                    {isHovered && (
                      <line x1={pt.x} y1={padT} x2={pt.x} y2={padT + plotH} style={{ stroke: chartTab === 'rush' ? 'var(--chart-gold)' : 'var(--chart-cyan)' }} strokeWidth="1.5" strokeDasharray="3 3" opacity="0.8" />
                    )}

                    {/* Dot */}
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={isHovered ? 6 : isPeak ? 4.5 : 3.5}
                      style={{ fill: isHovered ? 'var(--chart-axis-strong)' : isPeak ? (chartTab === 'rush' ? 'var(--chart-gold)' : 'var(--chart-cyan)') : 'var(--chart-point)', stroke: chartTab === 'rush' ? 'var(--chart-gold)' : 'var(--chart-cyan)' }}
                      strokeWidth={isHovered ? 3 : 2}
                    />

                    {/* Label at bottom (rush: every other hour so labels
                        never overlap/clip at phone widths) */}
                    {(chartTab !== 'rush' || idx % 2 === 0 || isHovered || isPeak) && (
                    <text
                      x={pt.x}
                      y={chartH - 8}
                      className={isHovered ? 'chart-axis-strong' : 'chart-axis-text'}
                      fontSize={isHovered ? '13' : '11'}
                      fontWeight={isHovered ? 'bold' : 'normal'}
                      fontFamily="monospace"
                      textAnchor="middle"
                    >
                      {chartTab === 'rush' ? (pt as any).hour : (pt as any).label}
                    </text>
                    )}
                  </g>
                );
              })}
            </svg>

            {/* Hover Tooltip Overlay */}
            {hoveredHourIndex !== null && (chartTab === 'rush' ? points[hoveredHourIndex] : trendPoints[hoveredHourIndex]) && (
              <div
                className="absolute z-20 pointer-events-none p-2.5 rounded-xl bg-stone-950/95 border border-amber-500/60 shadow-2xl backdrop-blur-md text-xs font-mono -translate-x-1/2 -translate-y-full"
                style={{
                  left: `clamp(3.75rem, ${((chartTab === 'rush' ? points[hoveredHourIndex].x : trendPoints[hoveredHourIndex].x) / chartW) * 100}%, calc(100% - 3.75rem))`,
                  top: `${((chartTab === 'rush' ? points[hoveredHourIndex].y : trendPoints[hoveredHourIndex].y) / chartH) * 100}%`,
                }}
              >
                <div className="flex items-center gap-1.5 font-bold text-amber-400">
                  <span>⏰ {chartTab === 'rush' ? (points[hoveredHourIndex] as any).hour : (trendPoints[hoveredHourIndex] as any).label}</span>
                  {(chartTab === 'rush' ? points[hoveredHourIndex] : trendPoints[hoveredHourIndex] as any).peak && (
                    <span className="px-1.5 py-0.2 rounded bg-amber-500/20 text-[10px] text-amber-300">
                      {(chartTab === 'rush' ? points[hoveredHourIndex] : trendPoints[hoveredHourIndex] as any).peak}
                    </span>
                  )}
                </div>
                <div className="text-white mt-1">
                  {chartTab === 'rush'
                    ? `${isUrdu ? 'کل آرڈرز:' : 'Orders:'} ${(points[hoveredHourIndex] as any).orders}`
                    : `${isUrdu ? 'فروخت:' : 'Sales:'} ${formatMoney((trendPoints[hoveredHourIndex] as any).sales, settings)}`}
                </div>
                <div className="text-stone-400 text-[10px]">
                  {chartTab === 'rush'
                    ? `${isUrdu ? 'سیل ریونیو:' : 'Est. Revenue:'} ${formatMoney((points[hoveredHourIndex] as any).revenue, settings)}`
                    : `${isUrdu ? 'خالص منافع:' : 'Net Profit:'} ${formatMoney((trendPoints[hoveredHourIndex] as any).profit, settings)}`}
                </div>
              </div>
            )}
            </>
            )}
          </div>

          {/* Chart Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-stone-800/80 text-xs">
            <div className="p-2.5 rounded-xl bg-stone-900/70 border border-stone-800">
              <span className="text-[10px] text-stone-400 block">{isUrdu ? 'مصروف ترین وقت' : 'Peak Hour'}</span>
              <strong className="font-mono text-amber-400">
                {hourlyData.find(h => h.peak)?.hour || '—'}
              </strong>
            </div>
            <div className="p-2.5 rounded-xl bg-stone-900/70 border border-stone-800">
              <span className="text-[10px] text-stone-400 block">{isUrdu ? 'آج کے آرڈرز' : 'Today Orders'}</span>
              {/* Same todayOrders array the peak-hours buckets derive from. */}
              <strong className="font-mono tabular-nums tracking-normal text-white">{todayOrders.length}</strong>
            </div>
            <div className="p-2.5 rounded-xl bg-stone-900/70 border border-stone-800">
              <span className="text-[10px] text-stone-400 block">{isUrdu ? 'اوسط بل' : 'Avg Ticket Size'}</span>
              <strong dir="ltr" className="money-num tabular-nums tracking-normal text-emerald-400 inline-block">
                {formatMoney(completedToday.length > 0 ? Math.round(todayRevenue / completedToday.length) : 0, settings)}
              </strong>
            </div>
            <div className="p-2.5 rounded-xl bg-stone-900/70 border border-stone-800">
              <span className="text-[10px] text-stone-400 block">{isUrdu ? '7 روزہ سیلز' : '7-Day Total Sales'}</span>
              <strong dir="ltr" className="money-num tabular-nums tracking-normal text-cyan-400 inline-block">
                {formatMoney(weeklyTrendData.reduce((s, d) => s + d.sales, 0), settings)}
              </strong>
            </div>
          </div>
        </div>

        {/* CARD B (Under Graph): Live Kitchen Station Pulse & Category Revenue Breakdown */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Sub-Card 1: KDS Kitchen Station Live Pulse */}
          <div className="p-5 rounded-3xl glass-card border border-stone-800 shadow-xl space-y-3">
            <div className="flex items-center justify-between border-b border-stone-800 pb-2.5">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2 font-serif">
                  <span>👨‍🍳</span>
                  <span>{isUrdu ? 'کچن اسٹیشنز کی لائیو صورتحال' : 'Live Kitchen Station Queue'}</span>
                </h3>
                <p className="text-[11px] text-stone-400">
                  {isUrdu ? 'ہر کچن سیکشن میں زیرِ تیاری آرڈرز' : 'Active KDS tickets across preparation stations'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab && onNavigateTab('kitchen')}
                className="text-[11px] font-bold text-amber-400 hover:underline cursor-pointer"
              >
                {isUrdu ? 'KDS کھولیں ←' : 'Open KDS →'}
              </button>
            </div>

            <div className="space-y-2">
              {kdsStationPulse.map(st => (
                <div
                  key={st.id}
                  onClick={() => onNavigateTab && onNavigateTab('kitchen')}
                  className="p-2.5 rounded-xl bg-stone-900/80 border border-stone-800 hover:border-amber-500/40 flex items-center justify-between gap-2 cursor-pointer transition-colors text-xs"
                >
                  <div className="flex items-center gap-2 font-bold text-stone-200">
                    <span>{st.icon}</span>
                    <span>{st.label}</span>
                  </div>
                  <div className="flex items-center gap-2 font-mono">
                    <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${
                      st.tickets > 0
                        ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                        : 'bg-stone-800 text-stone-400'
                    }`}>
                      {st.tickets} {isUrdu ? 'آرڈرز' : 'orders'}
                    </span>
                    <span className="text-[11px] text-stone-400 w-14 text-end">{st.items} items</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Sub-Card 2: Menu Category Sales Mix */}
          <div className="p-5 rounded-3xl glass-card border border-stone-800 shadow-xl space-y-3">
            <div className="flex items-center justify-between border-b border-stone-800 pb-2.5">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2 font-serif">
                  <span>🍽️</span>
                  <span>{isUrdu ? 'کیٹیگری سیلز اور مقبول آئٹمز' : 'Menu Category Sales & Share'}</span>
                </h3>
                <p className="text-[11px] text-stone-400">
                  {isUrdu ? 'مینیو سیکشن کے لحاظ سے کمائی' : 'Live revenue share across cuisine categories'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab && onNavigateTab('pos')}
                className="text-[11px] font-bold text-emerald-400 hover:underline cursor-pointer"
              >
                {isUrdu ? 'POS کھولیں ←' : 'Menu POS →'}
              </button>
            </div>

            {categoryRevenueShare.length === 0 ? (
              <div className="py-10 text-center text-xs text-stone-500">
                {isUrdu ? 'آرڈرز درج ہونے پر کیٹیگری سیلز گراف یہاں ظاہر ہوگا۔' : isRoman ? 'Aaj abhi koi order nahi — pehle order ke baad category sale yahan nazar aayegi.' : 'Category revenue bars will appear automatically once POS orders are placed.'}
              </div>
            ) : (
              <div className="space-y-3 pt-1">
                {categoryRevenueShare.map((cat, idx) => {
                  const barColors = ['bg-amber-500', 'bg-emerald-500', 'bg-cyan-500', 'bg-purple-500'];
                  return (
                    <div key={cat.name} className="space-y-1 text-xs">
                      <div className="flex items-center justify-between font-bold">
                        <span className="text-stone-200 truncate">{cat.name}</span>
                        <span dir="ltr" className="money-num tabular-nums tracking-normal text-stone-300 shrink-0 inline-block">
                          {formatMoney(cat.revenue, settings)} <span className="text-[10px] text-stone-500">({cat.pct}%)</span>
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-stone-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${barColors[idx % barColors.length]} transition-all duration-500`}
                          style={{ width: `${Math.max(8, cat.pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
        </div>

        {/* Right Stack: Radiant Restaurant Wallet + Dining Channels Share Donut */}
        <div className="lg:col-span-4 space-y-5 flex flex-col">
          {/* Signature Tokari Counter & Floor Occupancy Wallet Card */}
          <div className="tokari-wallet-card preserve-dark rounded-3xl p-5 border border-amber-400/35 space-y-3.5 relative overflow-hidden">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-extrabold uppercase tracking-wider opacity-85">
                  {isUrdu ? 'کاؤنٹر کیش و فلور ہب' : 'Counter Till & Floor'}
                </p>
                <p className="text-[11px] opacity-75">
                  {isUrdu ? 'کیش سیل، بک شدہ ٹیبلز و کمرے' : 'Live Cash Drawer & Table Occupancy'}
                </p>
              </div>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-black/20 border border-white/15">
                {pendingOrders.length} KDS
              </span>
            </div>

            <div>
              <div dir="ltr" className="text-3xl font-black tracking-normal tabular-nums money-num">
                {formatMoney(counterCash, settings)}
              </div>
              <p className="text-[11px] opacity-85 mt-0.5 font-mono">
                {`${tableCounts.busy}/${tableCounts.total} Tables · ${occupiedRooms}/${rooms.length} Rooms`}
              </p>
            </div>

            {/* 24-Bar Segmented Occupancy Tick Meter — lit ticks = real busy share, no forced minimum */}
            <div className="grid gap-1 h-5 items-end" style={{ gridTemplateColumns: 'repeat(24, minmax(0, 1fr))' }}>
              {Array.from({ length: 24 }).map((_, i) => {
                const occTotal = tableCounts.total + rooms.length;
                const occPct = occTotal > 0 ? Math.round(((tableCounts.busy + occupiedRooms) / occTotal) * 100) : 0;
                const lit = i < Math.round((occPct / 100) * 24);
                return (
                  <div
                    key={i}
                    className={`h-full rounded-sm transition-all duration-300 ${lit ? 'bg-current opacity-95' : 'bg-current opacity-20'}`}
                  />
                );
              })}
            </div>

            <div className="flex items-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => onNavigateTab && onNavigateTab('pos')}
                className="w-8 h-8 rounded-full bg-stone-950 text-white hover:scale-105 transition grid place-items-center text-xs font-black cursor-pointer"
                title="Fast POS Counter"
              >
                +
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab && onNavigateTab('kitchen')}
                className="w-8 h-8 rounded-full bg-stone-950/85 text-white hover:scale-105 transition grid place-items-center text-xs font-black cursor-pointer"
                title="Kitchen KDS"
              >
                🍳
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab && onNavigateTab('tables')}
                className="w-8 h-8 rounded-full bg-stone-950/85 text-white hover:scale-105 transition grid place-items-center text-xs font-black cursor-pointer"
                title="Table Floor Plan"
              >
                ↗
              </button>
              <span className="ms-auto text-[11px] font-mono font-bold opacity-85">
                {activeGuests} Guests
              </span>
            </div>
          </div>

          {/* GRAPH 2: Dining Channels Breakdown & Revenue Donut Chart */}
          <div className="p-5 rounded-3xl glass-card neon-card border border-stone-800 shadow-xl space-y-4 flex flex-col justify-between flex-1">
          <div className="flex items-center justify-between border-b border-stone-800 pb-3">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2 font-serif">
                <span className="p-1 rounded-lg bg-cyan-500/20 text-cyan-400">🛵</span>
                <span>{isUrdu ? 'ڈائننگ چینلز شیئر (Dining Channels)' : 'Dining Channels Share & Revenue'}</span>
              </h3>
              <p className="text-[11px] text-stone-400 mt-0.5">
                {isUrdu ? 'ڈائن ان، ٹیک اوے، ڈلیوری و روم سروس' : 'Dine-In, Takeaway, Online & Room Service'}
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row xl:flex-col items-center gap-4">
            {/* SVG Donut */}
            {(() => {
              const C = 2 * Math.PI * 38;
              const dineIn = Number(ordersByType.dineIn) || 0;
              const takeaway = Number(ordersByType.takeaway) || 0;
              const delivery = Number(ordersByType.delivery) || 0;
              const roomService = Number(ordersByType.roomService) || 0;
              const totalCh = dineIn + takeaway + delivery + roomService;
              const segs = totalCh > 0 ? [
                { count: dineIn, color: 'var(--chart-gold)' },
                { count: takeaway, color: 'var(--chart-emerald)' },
                { count: delivery, color: 'var(--chart-cyan)' },
                { count: roomService, color: 'var(--chart-violet)' },
              ].reduce<{ offset: number; items: { len: number; offset: number; color: string }[] }>((acc, s) => {
                const len = (s.count / totalCh) * C;
                if (len > 0) acc.items.push({ len, offset: acc.offset, color: s.color });
                acc.offset -= len;
                return acc;
              }, { offset: 0, items: [] }).items : [];
              return (
                <div className="relative w-40 h-40 shrink-0 flex items-center justify-center">
                  <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
                    {/* Zero orders: dashed muted outline only — never a solid ring implying data. */}
                    <circle
                      cx="50"
                      cy="50"
                      r="38"
                      fill="none"
                      className="chart-track"
                      strokeWidth="14"
                      strokeDasharray={totalCh === 0 ? '4 6' : undefined}
                      opacity={totalCh === 0 ? 0.55 : 1}
                    />
                    {segs.map((seg, i) => (
                      <circle
                        key={i}
                        cx="50"
                        cy="50"
                        r="38"
                        fill="none"
                        style={{ stroke: seg.color }}
                        strokeWidth="14"
                        strokeDasharray={`${seg.len.toFixed(2)} ${C.toFixed(2)}`}
                        strokeDashoffset={seg.offset.toFixed(2)}
                      />
                    ))}
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center font-mono pointer-events-none px-4">
                    <span className="text-[10px] text-stone-400 font-bold uppercase tracking-wider">{isUrdu ? 'کل آرڈرز' : 'Orders'}</span>
                    <span className="text-xl font-black text-white tabular-nums">{totalCh}</span>
                    <span className="text-[11px] text-amber-400 font-bold">
                      {totalCh > 0 ? '100% Volume' : (isUrdu ? '0 آرڈرز — آج کوئی آرڈر نہیں' : isRoman ? '0 orders — aaj koi order nahi' : '0 orders — none today')}
                    </span>
                  </div>
                </div>
              );
            })()}

            {/* Channels Legend Grid — zero orders shows the empty state, not zero rows */}
            {ordersByType.dineIn + ordersByType.takeaway + ordersByType.delivery + ordersByType.roomService === 0 ? (
              <div className="flex-1 w-full p-4 rounded-2xl bg-stone-900/60 border border-stone-800 text-center">
                <p className="text-xs font-bold text-stone-300">
                  {isUrdu ? 'آج ابھی کوئی آرڈر نہیں' : isRoman ? 'Aaj abhi koi order nahi' : language === 'ar' ? 'لا طلبات بعد اليوم' : 'No orders yet today'}
                </p>
                <p className="text-[11px] text-stone-500 mt-1">
                  {isUrdu ? 'پہلا آرڈر آتے ہی چینل شیئر یہاں نظر آئے گا۔' : isRoman ? 'Pehla order aate hi channel share yahan nazar aayega.' : language === 'ar' ? 'ستظهر حصة القنوات بعد أول طلب.' : 'Channel share will appear after the first order.'}
                </p>
              </div>
            ) : (
            <div className="flex-1 w-full space-y-2 text-xs">
              {channelData.map(ch => (
                <div key={ch.key} className="flex items-center justify-between p-2 rounded-2xl bg-stone-900/90 border border-stone-800 hover:border-stone-700 transition">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-3 h-3 rounded-md shrink-0 shadow-xs" style={{ backgroundColor: ch.color }} />
                    <span className="font-bold text-stone-200 truncate">{ch.icon} {ch.label}</span>
                  </div>
                  <div className="text-end shrink-0 ps-2 money-num">
                    <span className="font-bold text-white block tabular-nums">{ch.count} ({ch.percent}%)</span>
                    <span dir="ltr" className="text-[10px] text-stone-400 tabular-nums tracking-normal inline-block">{formatMoney(ch.revenue, settings)}</span>
                  </div>
                </div>
              ))}
            </div>
            )}
          </div>
        </div>
        </div>
      </div>

      {/* ════════════════════════════════════════════════════════════════════════════════════
          GRAPH 3 & 4: Top Dishes Ranking & Waiter Shift Performance
         ════════════════════════════════════════════════════════════════════════════════════ */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* GRAPH 3: Top Selling Dishes Leaderboard (Horizontal Bar Chart) */}
        <div className="xl:col-span-6 p-4 sm:p-5 rounded-3xl glass-card neon-card border border-stone-800 shadow-xl space-y-4 overflow-hidden min-w-0">
          <div className="flex items-center justify-between border-b border-stone-800 pb-3">
            <div className="flex items-center gap-2">
              <span className="p-1 rounded-lg bg-emerald-500/20 text-emerald-400">⭐</span>
              <div>
                <h3 className="text-sm font-bold text-white font-serif">
                  {isUrdu ? 'سب سے زیادہ بکنے والے کھانے (Top Selling Dishes)' : 'Top Selling Food Dishes Leaderboard'}
                </h3>
                <p className="text-[11px] text-stone-400">
                  {isUrdu ? 'آج کی مقبول ترین ڈشز مع تعداد اور کل آمدنی' : 'Highest volume dishes & total sales revenue generated'}
                </p>
              </div>
            </div>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 font-mono font-bold">
              Top 5 Dishes
            </span>
          </div>

          <div className="space-y-3.5">
            {topDishesData.length === 0 ? (
              <div className="p-6 text-center rounded-2xl bg-stone-900/60 border border-stone-800 text-xs text-stone-400">
                {isUrdu
                  ? 'ابھی تک کوئی ڈش فروخت نہیں ہوئی — پہلا آرڈر POS مینیو سے بک کریں۔'
                  : isRoman
                  ? 'Aaj abhi koi dish nahi biki — pehla order POS menu se book karein.'
                  : 'No dishes sold yet — place orders in POS Menu to populate live top dishes.'}
              </div>
            ) : (
              topDishesData.map((dish, i) => {
                const maxDishQty = Math.max(1, ...topDishesData.map(d => d.qty));
                const barPercent = Math.min(100, Math.round((dish.qty / maxDishQty) * 100));
              return (
                <div key={dish.name} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-white flex items-center gap-1.5 truncate">
                      <span>{dish.medal}</span>
                      <span>{isUrdu ? dish.nameUrdu : dish.name}</span>
                    </span>
                    <div className="text-end money-num shrink-0 ps-2">
                      <span className="font-bold text-amber-400">{dish.qty} {isUrdu ? 'پلیٹ' : 'sold'}</span>
                      <span dir="ltr" className="text-stone-400 text-[11px] ps-2 tabular-nums tracking-normal inline-block">{formatMoney(dish.revenue, settings)}</span>
                    </div>
                  </div>

                  {/* Horizontal Bar */}
                  <div className="w-full h-3 rounded-full bg-stone-900 overflow-hidden border border-stone-800 p-[1px]">
                    <div
                      className={`h-full rounded-full transition-all duration-700 ${
                        i === 0 ? 'bg-gradient-to-r from-amber-500 to-orange-500 shadow-sm shadow-amber-500/50' :
                        i === 1 ? 'bg-gradient-to-r from-emerald-500 to-teal-400' :
                        i === 2 ? 'bg-gradient-to-r from-cyan-500 to-blue-500' :
                        'bg-gradient-to-r from-purple-500 to-indigo-500'
                      }`}
                      style={{ width: `${barPercent}%` }}
                    />
                  </div>
                </div>
              );
            }))}
          </div>
        </div>

        {/* Left: Waiter Performance & Shift Sales Leaderboard */}
        <div className="xl:col-span-6 p-4 sm:p-5 rounded-3xl glass-card neon-card border border-amber-500/30 shadow-xl space-y-4 overflow-hidden min-w-0">
          <div className="flex items-center justify-between pb-3 border-b border-stone-800">
            <div className="flex items-center gap-2">
              <Award className="h-5 w-5 text-amber-400" />
              <div>
                <h3 className="text-sm font-bold text-white font-serif">
                  {t("Waiters Shift Sales Leaderboard", "ویٹرز شفٹ سیلز و کمیشن کارکردگی", "ترتيب مبيعات وعمولات النوادل")}
                </h3>
                <p className="text-[11px] text-stone-400">
                  {t("Orders booked per waiter & shift commission", "ہر ویٹر کے بک کردہ آرڈرز اور کمیشن", "الطلبات المحجوزة لكل نادل")}
                </p>
              </div>
            </div>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-mono font-bold">
              {waiterLeaderboard.length} {t('Waiters', 'ویٹرز', 'نوادل')}
            </span>
          </div>

          <div className="space-y-2.5 max-h-80 overflow-y-auto pe-1 custom-scrollbar">
            {waiterLeaderboard.map((item, idx) => (
              <div
                key={item.employee.id}
                className="p-3 rounded-2xl bg-stone-900/90 border border-stone-800 flex items-center justify-between gap-3 hover:border-amber-500/40 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="relative shrink-0">
                    <img
                      src={item.employee.avatarUrl || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150'}
                      alt={item.employee.name}
                      className="h-10 w-10 rounded-xl object-cover border border-amber-500/40"
                    />
                    <span className={`absolute -top-1 -start-1 h-4 w-4 rounded-full text-[11px] font-black flex items-center justify-center ${
                      idx === 0 ? 'bg-amber-500 text-black' : idx === 1 ? 'bg-stone-300 text-black' : 'bg-stone-800 text-stone-300'
                    }`}>
                      {idx + 1}
                    </span>
                  </div>

                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-bold text-white truncate">
                        {item.employee.name}
                      </span>
                      <span className="text-[11px] font-mono px-1.5 py-0.2 rounded bg-stone-950 text-stone-400 border border-stone-800">
                        {item.employee.employeeId}
                      </span>
                    </div>
                    {isUrdu && (
                      <span className="text-[10px] text-amber-400 font-serif block truncate">
                        {item.employee.nameUrdu}
                      </span>
                    )}
                    <span className="text-[10px] text-stone-400">
                      {item.ordersCount} {t('orders booked', 'آرڈرز بک کیے', 'طلبات')}
                    </span>
                  </div>
                </div>

                <div className="text-end shrink-0">
                  <span dir="ltr" className="text-xs font-black text-amber-400 money-num tabular-nums tracking-normal block">
                    {formatMoney(item.salesTotal, settings)}
                  </span>
                  <span dir="ltr" className="text-[10px] font-bold text-emerald-400 money-num tabular-nums tracking-normal inline-block">
                    +{formatMoney(item.commissionTotal, settings)} {t('comm.', 'کمیشن', 'عمولة')}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Two Column Layout: Recent Orders Feed + Active Tables Matrix */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Live Recent Orders Table */}
        <div className="lg:col-span-6 p-4 sm:p-5 rounded-3xl glass-card neon-card border border-stone-800 shadow-xl space-y-4 overflow-hidden min-w-0">
          <div className="flex items-center justify-between pb-3 border-b border-stone-800">
            <div className="flex items-center gap-2">
              <Clock className="h-5 w-5 text-amber-400" />
              <div>
                <h3 className="text-sm font-bold text-white font-serif">
                  {t('Live Orders Feed', 'حالیہ آرڈرز فیڈ', 'آخر الطلبات')}
                </h3>
                <p className="text-[11px] text-stone-400">
                  {t('Real-time order statuses across counter & kitchen', 'کاؤنٹر اور کچن کا لائیو فیڈ', 'متابعة الطلبات المباشرة')}
                </p>
              </div>
            </div>
            <button
              onClick={() => onNavigateTab && onNavigateTab('kitchen')}
              className="text-xs font-bold text-amber-400 hover:underline cursor-pointer"
            >
              {isUrdu ? 'کچن KDS →' : 'Open KDS →'}
            </button>
          </div>

          {recentOrders.length === 0 ? (
            <div className="text-center py-12 text-stone-500 text-xs">
              {t('No orders booked yet today. Ready to take orders!', 'آج ابھی تک کوئی آرڈر نہیں ہے۔ نیا آرڈر لیں!', 'لا توجد طلبات اليوم بعد')}
            </div>
          ) : (
            <div className="space-y-2.5 max-h-80 overflow-y-auto pe-1 custom-scrollbar">
              {recentOrders.map(order => (
                <div key={order.id} className="p-3 rounded-2xl bg-stone-900/80 border border-stone-800/90 flex items-center justify-between gap-3 hover:bg-stone-800 transition-colors">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="font-mono text-xs text-amber-400 font-black w-14 shrink-0">
                      #{order.orderNumber}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">
                        {orderTypeLabel(order.orderType)}
                        {order.tableNumber && ` — ${t('Table', 'ٹیبل', 'طاولة')} ${order.tableNumber}`}
                        {order.customerName && ` — ${order.customerName}`}
                      </p>
                      <p className="text-[10px] text-stone-400 truncate">
                        {order.waiterName ? `${order.waiterName} • ` : ''}
                        {order.items.length} {t('items', 'اشیاء', 'أصناف')} • {new Date(order.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                    <span className={`text-[11px] px-2 py-0.5 rounded-full border font-black whitespace-nowrap ${statusColor(order.status)}`}>
                      {statusLabel(order.status)}
                    </span>
                    <span dir="ltr" className="text-xs font-black text-white money-num tabular-nums tracking-normal inline-block">
                      {formatMoney(order.totalAmount, settings)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right: Active Tables Quick Matrix */}
        <div className="lg:col-span-6 p-4 sm:p-5 rounded-3xl glass-card border border-stone-800 shadow-xl space-y-3 overflow-hidden min-w-0">
          <div className="flex items-center justify-between pb-2 border-b border-stone-800">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-cyan-400" />
              <h3 className="text-sm font-bold text-white font-serif">
                {t('Dining Tables Live Floor Status', 'ٹیبلز لائیو اسٹیٹس', 'حالة طاولات الصالة المباشرة')}
              </h3>
            </div>
            <div className="flex items-center gap-2 text-[10px]">
              <span className="flex items-center gap-1 text-emerald-400"><span className="h-2 w-2 rounded-full bg-emerald-500" /> {t('Vacant', 'خالی', 'شاغر')}</span>
              <span className="flex items-center gap-1 text-rose-400"><span className="h-2 w-2 rounded-full bg-rose-500" /> {t('Occupied', 'مصروف', 'مشغول')}</span>
              <span className="flex items-center gap-1 text-amber-400"><span className="h-2 w-2 rounded-full bg-amber-500" /> {t('Reserved', 'محجوز', 'محجوز')}</span>
            </div>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2">
            {tables.map(table => {
              const colors: Record<string, string> = {
                vacant: 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/20',
                occupied: 'bg-rose-500/10 border-rose-500/40 text-rose-400 shadow-sm shadow-rose-500/10 hover:bg-rose-500/20',
                reserved: 'bg-amber-500/10 border-amber-500/30 text-amber-400 hover:bg-amber-500/20',
                billed: 'bg-blue-500/10 border-blue-500/30 text-blue-400 hover:bg-blue-500/20',
              };
              return (
                <div
                  key={table.id}
                  onClick={() => onNavigateTab && onNavigateTab('tables')}
                  className={`p-2.5 rounded-2xl border text-center transition-all cursor-pointer ${colors[table.status] || ''}`}
                >
                  <p className="text-xs font-black font-mono">{table.tableNumber}</p>
                  <p className="text-[11px] mt-0.5 opacity-80 truncate">
                    {table.status === 'occupied' && table.waiterName ? table.waiterName.split(' ')[0] : table.status.toUpperCase()}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
