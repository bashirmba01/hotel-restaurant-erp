import type {
  CartItem,
  ComboDeal,
  Employee,
  MenuItem,
  RawMaterial,
  RecipeBOMItem,
  RestaurantOrder,
  RestaurantTable,
  TableReservation,
  WastageEntry,
} from '../types';

// Advanced operations maths — recipe costing, table/peak analytics, waiter
// performance, combos, reservations, wastage. Pure functions only: the UI and
// the acceptance suite both consume these, so numbers can never drift apart.

const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

// ---------------------------------------------------------------------------
// 1. Recipe costing + food-cost %
// ---------------------------------------------------------------------------

/** Convert a quantity between compatible kitchen units (g↔kg, ml↔liter, piece↔dozen). */
export function convertQty(qty: number, fromUnit: string, toUnit: string): number {
  const q = Number(qty) || 0;
  const from = String(fromUnit || '').toLowerCase();
  const to = String(toUnit || '').toLowerCase();
  if (from === to) return q;
  const factors: Record<string, number> = {
    'g>kg': 0.001, 'kg>g': 1000,
    'ml>liter': 0.001, 'liter>ml': 1000,
    'piece>dozen': 1 / 12, 'dozen>piece': 12,
  };
  const f = factors[`${from}>${to}`];
  return f ? q * f : q;
}

export interface DishCostLine {
  rawMaterialId: string;
  name: string;
  qtyRequired: number;
  unit: string;
  qtyInStockUnit: number;
  stockUnit: string;
  unitCost: number;
  lineCost: number;
  missing: boolean;
}

export interface DishCost {
  menuItemId: string;
  name: string;
  price: number;
  recipeCost: number;
  /** costPrice stored on the dish (manual estimate) for comparison */
  storedCostPrice: number;
  foodCostPct: number;
  grossMargin: number;
  marginPct: number;
  hasRecipe: boolean;
  lines: DishCostLine[];
}

export function computeDishCost(item: MenuItem, rawMaterials: RawMaterial[]): DishCost {
  const bom: RecipeBOMItem[] = item.recipeBOM || [];
  const lines: DishCostLine[] = bom.map(b => {
    const raw = rawMaterials.find(r => r.id === b.rawMaterialId);
    if (!raw) {
      return {
        rawMaterialId: b.rawMaterialId, name: b.rawMaterialName || 'Unknown',
        qtyRequired: b.qtyRequired, unit: b.unit, qtyInStockUnit: 0,
        stockUnit: b.unit, unitCost: 0, lineCost: 0, missing: true,
      };
    }
    const qtyInStockUnit = convertQty(b.qtyRequired, b.unit, raw.unit);
    return {
      rawMaterialId: raw.id, name: raw.name,
      qtyRequired: b.qtyRequired, unit: b.unit,
      qtyInStockUnit: round2(qtyInStockUnit), stockUnit: raw.unit,
      unitCost: raw.costPerUnit, lineCost: round2(qtyInStockUnit * raw.costPerUnit),
      missing: false,
    };
  });
  const recipeCost = round2(lines.reduce((s, l) => s + l.lineCost, 0));
  const price = Number(item.price) || 0;
  const foodCostPct = price > 0 ? round2((recipeCost / price) * 100) : 0;
  return {
    menuItemId: item.id, name: item.name, price,
    recipeCost, storedCostPrice: Number(item.costPrice) || 0,
    foodCostPct,
    grossMargin: round2(price - recipeCost),
    marginPct: price > 0 ? round2(((price - recipeCost) / price) * 100) : 0,
    hasRecipe: bom.length > 0,
    lines,
  };
}

/** Price needed to hit a target food-cost % (e.g. 30%): cost / 0.30, rounded up to Rs 10. */
export function suggestedPrice(recipeCost: number, targetFoodCostPct: number): number {
  const pct = Math.min(95, Math.max(1, Number(targetFoodCostPct) || 30));
  if (!(recipeCost > 0)) return 0;
  return Math.ceil((recipeCost / (pct / 100)) / 10) * 10;
}

export type FoodCostBand = 'excellent' | 'healthy' | 'watch' | 'danger' | 'no_recipe';

export function foodCostBand(d: DishCost): FoodCostBand {
  if (!d.hasRecipe) return 'no_recipe';
  if (d.foodCostPct <= 25) return 'excellent';
  if (d.foodCostPct <= 32) return 'healthy';
  if (d.foodCostPct <= 40) return 'watch';
  return 'danger';
}

export interface FoodCostSummary {
  dishesWithRecipe: number;
  dishesWithoutRecipe: number;
  avgFoodCostPct: number;
  dangerCount: number;
  /** weighted food cost from actual sales: Σ(qty×recipeCost) / Σ(qty×price) */
  salesWeightedFoodCostPct: number;
  totalFoodCostOfSales: number;
}

export function foodCostSummary(
  menuItems: MenuItem[],
  rawMaterials: RawMaterial[],
  orders: RestaurantOrder[],
): FoodCostSummary {
  const costs = menuItems.map(m => computeDishCost(m, rawMaterials));
  const withRecipe = costs.filter(c => c.hasRecipe);
  const avg = withRecipe.length
    ? round2(withRecipe.reduce((s, c) => s + c.foodCostPct, 0) / withRecipe.length)
    : 0;
  const costById = new Map(costs.map(c => [c.menuItemId, c]));
  let costOfSales = 0;
  let salesValue = 0;
  orders.filter(o => o.status !== 'cancelled').forEach(o => {
    (o.items || []).forEach(ci => {
      const c = costById.get(ci.menuItem.id);
      const portionMult = ci.portionSelected === 'half' ? 0.5 : 1;
      if (c && c.hasRecipe) costOfSales += c.recipeCost * portionMult * ci.qty;
      salesValue += (ci.selectedVariant ? ci.selectedVariant.price : ci.menuItem.price) * ci.qty;
    });
  });
  return {
    dishesWithRecipe: withRecipe.length,
    dishesWithoutRecipe: costs.length - withRecipe.length,
    avgFoodCostPct: avg,
    dangerCount: withRecipe.filter(c => foodCostBand(c) === 'danger').length,
    salesWeightedFoodCostPct: salesValue > 0 ? round2((costOfSales / salesValue) * 100) : 0,
    totalFoodCostOfSales: round2(costOfSales),
  };
}

// ---------------------------------------------------------------------------
// 2. Table turnover + peak analytics
// ---------------------------------------------------------------------------

export interface TableTurnoverRow {
  tableId: string;
  tableNumber: string;
  sessions: number;
  revenue: number;
  avgBill: number;
  avgDwellMins: number;
  turnsPerDay: number;
}

export interface PeakHourRow {
  hour: number;
  orders: number;
  revenue: number;
}

export interface TableAnalytics {
  rows: TableTurnoverRow[];
  peakHours: PeakHourRow[];
  peakHour: PeakHourRow | null;
  totalSessions: number;
  avgDwellMins: number;
  avgTurnsPerTablePerDay: number;
  daysCovered: number;
}

const orderDay = (iso: string) => String(iso || '').slice(0, 10);

export function tableAnalytics(orders: RestaurantOrder[], tables: RestaurantTable[]): TableAnalytics {
  const dineIn = orders.filter(o => o.orderType === 'dine_in' && o.status !== 'cancelled' && o.tableId);
  const days = new Set(dineIn.map(o => orderDay(o.timestamp)).filter(Boolean));
  const daysCovered = Math.max(1, days.size);

  const rows: TableTurnoverRow[] = tables.map(t => {
    const mine = dineIn.filter(o => o.tableId === t.id);
    const dwells = mine
      .filter(o => o.settledAt)
      .map(o => (new Date(o.settledAt as string).getTime() - new Date(o.timestamp).getTime()) / 60000)
      .filter(m => Number.isFinite(m) && m > 0 && m < 24 * 60);
    const revenue = mine.reduce((s, o) => s + (o.totalAmount || 0), 0);
    return {
      tableId: t.id,
      tableNumber: t.tableNumber,
      sessions: mine.length,
      revenue: Math.round(revenue),
      avgBill: mine.length ? Math.round(revenue / mine.length) : 0,
      avgDwellMins: dwells.length ? Math.round(dwells.reduce((a, b) => a + b, 0) / dwells.length) : 0,
      turnsPerDay: round2(mine.length / daysCovered),
    };
  }).sort((a, b) => b.revenue - a.revenue);

  const hourMap = new Map<number, PeakHourRow>();
  orders.filter(o => o.status !== 'cancelled').forEach(o => {
    const d = new Date(o.timestamp);
    if (Number.isNaN(d.getTime())) return;
    const h = d.getHours();
    const row = hourMap.get(h) || { hour: h, orders: 0, revenue: 0 };
    row.orders += 1;
    row.revenue += o.totalAmount || 0;
    hourMap.set(h, row);
  });
  const peakHours = Array.from({ length: 24 }, (_, h) => {
    const r = hourMap.get(h) || { hour: h, orders: 0, revenue: 0 };
    return { ...r, revenue: Math.round(r.revenue) };
  });
  const peakHour = peakHours.reduce<PeakHourRow | null>(
    (best, r) => (r.orders > 0 && (!best || r.orders > best.orders) ? r : best), null);

  const allDwells = rows.filter(r => r.avgDwellMins > 0);
  return {
    rows,
    peakHours,
    peakHour,
    totalSessions: dineIn.length,
    avgDwellMins: allDwells.length ? Math.round(allDwells.reduce((s, r) => s + r.avgDwellMins, 0) / allDwells.length) : 0,
    avgTurnsPerTablePerDay: tables.length ? round2(dineIn.length / tables.length / daysCovered) : 0,
    daysCovered,
  };
}

export function formatHourLabel(hour: number): string {
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}${hour < 12 ? ' AM' : ' PM'}`;
}

// ---------------------------------------------------------------------------
// 3. Waiter performance
// ---------------------------------------------------------------------------

export interface WaiterPerformanceRow {
  waiterId: string;
  waiterName: string;
  orders: number;
  sales: number;
  avgBill: number;
  tablesServed: number;
  commissionEarned: number;
  avgServeMins: number;
  cancelledOrders: number;
  itemsSold: number;
}

export function waiterPerformance(orders: RestaurantOrder[], employees: Employee[]): WaiterPerformanceRow[] {
  const byKey = new Map<string, WaiterPerformanceRow & { serveMins: number[]; tableIds: Set<string> }>();
  const ensure = (id: string, name: string) => {
    const key = id || name || 'unassigned';
    if (!byKey.has(key)) {
      byKey.set(key, {
        waiterId: id, waiterName: name || 'Unassigned', orders: 0, sales: 0, avgBill: 0,
        tablesServed: 0, commissionEarned: 0, avgServeMins: 0, cancelledOrders: 0,
        itemsSold: 0, serveMins: [], tableIds: new Set<string>(),
      });
    }
    return byKey.get(key)!;
  };
  employees.filter(e => e.role === 'waiter' || e.role === 'captain').forEach(e => ensure(e.id, e.name));

  orders.forEach(o => {
    const row = ensure(o.waiterId || '', o.waiterName || '');
    if (o.status === 'cancelled') { row.cancelledOrders += 1; return; }
    row.orders += 1;
    row.sales += o.totalAmount || 0;
    row.commissionEarned += o.waiterCommission || 0;
    row.itemsSold += (o.items || []).reduce((s, i) => s + i.qty, 0);
    if (o.tableId) row.tableIds.add(o.tableId);
    if (o.servedAt) {
      const mins = (new Date(o.servedAt).getTime() - new Date(o.timestamp).getTime()) / 60000;
      if (Number.isFinite(mins) && mins > 0 && mins < 12 * 60) row.serveMins.push(mins);
    }
  });

  return Array.from(byKey.values()).map(r => ({
    waiterId: r.waiterId,
    waiterName: r.waiterName,
    orders: r.orders,
    sales: Math.round(r.sales),
    avgBill: r.orders ? Math.round(r.sales / r.orders) : 0,
    tablesServed: r.tableIds.size,
    commissionEarned: Math.round(r.commissionEarned),
    avgServeMins: r.serveMins.length ? Math.round(r.serveMins.reduce((a, b) => a + b, 0) / r.serveMins.length) : 0,
    cancelledOrders: r.cancelledOrders,
    itemsSold: r.itemsSold,
  })).sort((a, b) => b.sales - a.sales);
}

// ---------------------------------------------------------------------------
// 4. Reservations / waitlist
// ---------------------------------------------------------------------------

/** A reservation conflicts when the same table has a confirmed/seated booking within ±90 minutes. */
export function reservationConflicts(
  candidate: Pick<TableReservation, 'id' | 'tableId' | 'reservedFor'>,
  existing: TableReservation[],
): TableReservation[] {
  if (!candidate.tableId) return [];
  const t = new Date(candidate.reservedFor).getTime();
  if (Number.isNaN(t)) return [];
  return existing.filter(r =>
    r.id !== candidate.id &&
    r.tableId === candidate.tableId &&
    (r.status === 'confirmed' || r.status === 'seated') &&
    Math.abs(new Date(r.reservedFor).getTime() - t) < 90 * 60000,
  );
}

/** Waiting parties sorted by booking time; estimated wait from average dwell × queue position. */
export function waitlistQueue(reservations: TableReservation[]): TableReservation[] {
  return reservations
    .filter(r => r.status === 'waiting')
    .sort((a, b) => new Date(a.reservedFor).getTime() - new Date(b.reservedFor).getTime());
}

export function estimatedWaitMins(queuePosition: number, avgDwellMins: number, vacantTables: number): number {
  if (vacantTables > 0 && queuePosition === 0) return 0;
  const dwell = avgDwellMins > 0 ? avgDwellMins : 45;
  const ahead = Math.max(0, queuePosition - vacantTables + 1);
  return Math.round(ahead * Math.max(10, dwell / 2));
}

export function reservationSummary(reservations: TableReservation[], dayIso: string) {
  const day = reservations.filter(r => orderDay(r.reservedFor) === dayIso);
  return {
    total: day.length,
    waiting: day.filter(r => r.status === 'waiting').length,
    confirmed: day.filter(r => r.status === 'confirmed').length,
    seated: day.filter(r => r.status === 'seated').length,
    cancelled: day.filter(r => r.status === 'cancelled').length,
    noShow: day.filter(r => r.status === 'no_show').length,
    covers: day.filter(r => r.status !== 'cancelled' && r.status !== 'no_show')
      .reduce((s, r) => s + (r.partySize || 0), 0),
  };
}

// ---------------------------------------------------------------------------
// 5. Combo / deal builder
// ---------------------------------------------------------------------------

export function comboRegularPrice(combo: ComboDeal, menuItems: MenuItem[]): number {
  return combo.items.reduce((sum, ci) => {
    const item = menuItems.find(m => m.id === ci.menuItemId);
    if (!item) return sum;
    const variant = ci.variantId ? item.variants?.find(v => v.id === ci.variantId) : undefined;
    return sum + (variant ? variant.price : item.price) * ci.qty;
  }, 0);
}

export function comboSavings(combo: ComboDeal, menuItems: MenuItem[]): number {
  return Math.max(0, comboRegularPrice(combo, menuItems) - combo.comboPrice);
}

export function comboFoodCost(combo: ComboDeal, menuItems: MenuItem[], rawMaterials: RawMaterial[]): number {
  return round2(combo.items.reduce((sum, ci) => {
    const item = menuItems.find(m => m.id === ci.menuItemId);
    if (!item) return sum;
    return sum + computeDishCost(item, rawMaterials).recipeCost * ci.qty;
  }, 0));
}

export function comboActiveOn(combo: ComboDeal, date: Date): boolean {
  if (!combo.isActive) return false;
  const day = date.toISOString().slice(0, 10);
  if (combo.validFrom && day < combo.validFrom) return false;
  if (combo.validTo && day > combo.validTo) return false;
  if (combo.daysOfWeek && combo.daysOfWeek.length > 0 && !combo.daysOfWeek.includes(date.getDay())) return false;
  return combo.items.length > 0 && combo.comboPrice > 0;
}

/** Aggregate component BOMs (× component qty) so stock deduction works for combos. */
export function aggregateComboBom(combo: ComboDeal, menuItems: MenuItem[]): RecipeBOMItem[] {
  const merged = new Map<string, RecipeBOMItem>();
  combo.items.forEach(ci => {
    const item = menuItems.find(m => m.id === ci.menuItemId);
    (item?.recipeBOM || []).forEach(b => {
      const key = `${b.rawMaterialId}|${b.unit}`;
      const prev = merged.get(key);
      if (prev) prev.qtyRequired = round2(prev.qtyRequired + b.qtyRequired * ci.qty);
      else merged.set(key, { ...b, qtyRequired: round2(b.qtyRequired * ci.qty) });
    });
  });
  return Array.from(merged.values());
}

/** Build the POS cart line for a combo: synthetic menu item priced at comboPrice. */
export function buildComboCartItem(combo: ComboDeal, menuItems: MenuItem[], rawMaterials: RawMaterial[]): CartItem {
  const components = combo.items.map(ci => {
    const item = menuItems.find(m => m.id === ci.menuItemId);
    const variant = ci.variantId ? item?.variants?.find(v => v.id === ci.variantId) : undefined;
    return {
      menuItemId: ci.menuItemId,
      name: item?.name || 'Item',
      nameUrdu: item?.nameUrdu,
      qty: ci.qty,
      variantName: variant?.name,
    };
  });
  const synthetic: MenuItem = {
    id: combo.id,
    name: combo.name,
    nameUrdu: combo.nameUrdu || combo.name,
    category: 'combos',
    price: combo.comboPrice,
    costPrice: comboFoodCost(combo, menuItems, rawMaterials),
    isAvailable: true,
    description: components.map(c => `${c.qty}× ${c.name}`).join(' + '),
    recipeBOM: aggregateComboBom(combo, menuItems),
  };
  return {
    id: `cart_combo_${combo.id}_${Date.now()}`,
    menuItem: synthetic,
    qty: 1,
    selectedModifiers: [],
    comboId: combo.id,
    comboComponents: components,
  };
}

/** Expand a cart line into KOT lines: combos become their component dishes. */
export function expandCartItemForKot(item: CartItem): { name: string; nameUrdu?: string; qty: number; portion?: string; variant?: string; notes?: string }[] {
  if (item.comboId && item.comboComponents && item.comboComponents.length > 0) {
    return item.comboComponents.map(c => ({
      name: c.name,
      nameUrdu: c.nameUrdu,
      qty: c.qty * item.qty,
      variant: c.variantName,
      notes: `Combo: ${item.menuItem.name}`,
    }));
  }
  return [{
    name: item.menuItem.name,
    nameUrdu: item.menuItem.nameUrdu,
    qty: item.qty,
    portion: item.portionSelected,
    variant: item.selectedVariant?.name,
    notes: [
      item.portionSelected ? `Portion: ${item.portionSelected.toUpperCase()}` : '',
      ...(item.selectedModifiers || []).map(m => m.name),
      item.specialNotes || '',
    ].filter(Boolean).join(', '),
  }];
}

// ---------------------------------------------------------------------------
// 6. Wastage log
// ---------------------------------------------------------------------------

export function wastageLineCost(qty: number, unitCost: number): number {
  return round2(Math.max(0, Number(qty) || 0) * Math.max(0, Number(unitCost) || 0));
}

export interface WastageSummary {
  totalCost: number;
  entries: number;
  byType: { type: string; cost: number; entries: number }[];
  topItems: { name: string; cost: number; qty: number }[];
  /** wastage cost as % of sales in the same set of orders */
  wastagePctOfSales: number;
}

export function wastageSummary(entries: WastageEntry[], orders: RestaurantOrder[]): WastageSummary {
  const totalCost = round2(entries.reduce((s, e) => s + (e.totalCost || 0), 0));
  const typeMap = new Map<string, { type: string; cost: number; entries: number }>();
  const itemMap = new Map<string, { name: string; cost: number; qty: number }>();
  entries.forEach(e => {
    const t = typeMap.get(e.type) || { type: e.type, cost: 0, entries: 0 };
    t.cost = round2(t.cost + (e.totalCost || 0)); t.entries += 1; typeMap.set(e.type, t);
    const i = itemMap.get(e.name) || { name: e.name, cost: 0, qty: 0 };
    i.cost = round2(i.cost + (e.totalCost || 0)); i.qty = round2(i.qty + (e.qty || 0)); itemMap.set(e.name, i);
  });
  const sales = orders.filter(o => o.status !== 'cancelled').reduce((s, o) => s + (o.totalAmount || 0), 0);
  return {
    totalCost,
    entries: entries.length,
    byType: Array.from(typeMap.values()).sort((a, b) => b.cost - a.cost),
    topItems: Array.from(itemMap.values()).sort((a, b) => b.cost - a.cost).slice(0, 5),
    wastagePctOfSales: sales > 0 ? round2((totalCost / sales) * 100) : 0,
  };
}
