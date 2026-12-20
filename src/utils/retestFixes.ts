// Retest-round pure helpers (2026-12-20 live defects). Kept side-effect
// free so the acceptance suite can assert the exact money math.

/** Local calendar-day key (YYYY-MM-DD) — matches DashboardView's localDayKey. */
export function localDayKeyOf(value?: string | Date | null): string {
  if (!value) return '';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export interface PaymentLegLike {
  method: string;
  amount: number;
  at: string;
  advance?: number;
}

export interface OrderCashLike {
  status?: string;
  settledAt?: string;
  paymentMethod?: string;
  paidAmount?: number;
  totalAmount?: number;
  splitPayments?: { cash?: number; card?: number; online?: number; room_folio?: number };
  payments?: PaymentLegLike[];
}

export interface KhataCashLike {
  type?: string;
  payments?: PaymentLegLike[];
}

/**
 * Cash physically received into the drawer on `dayKey`:
 * - every cash tender leg on orders (settled AND partial — a Rs 50 partial
 *   cash payment is in the drawer even while the bill is still open),
 * - the cash part of split tenders,
 * - khata receivable cash receipts (applied + advance overpayment),
 * minus khata payable ADVANCE overpayments (cash out that never becomes an
 * expense row; applied payable amounts already leave via expense rows).
 * Legacy orders without a payments[] ledger fall back to settled-today
 * cash/split totals. Khata/card/online/folio tenders never add cash.
 */
export function cashReceivedToday(orders: OrderCashLike[], khata: KhataCashLike[], dayKey: string): number {
  let total = 0;
  for (const o of orders || []) {
    if (!o || o.status === 'cancelled') continue;
    const legs = o.payments || [];
    if (legs.length > 0) {
      let splitCashCounted = false;
      for (const leg of legs) {
        if (localDayKeyOf(leg.at) !== dayKey) continue;
        if (leg.method === 'cash') total += Number(leg.amount || 0);
        else if (leg.method === 'split' && !splitCashCounted) {
          // A split tender always settles the remaining balance, so the
          // stored splitPayments.cash is that leg's cash part (count once).
          total += Number(o.splitPayments?.cash || 0);
          splitCashCounted = true;
        }
      }
    } else if (o.settledAt && localDayKeyOf(o.settledAt) === dayKey) {
      if (o.paymentMethod === 'cash') total += Number(o.paidAmount ?? o.totalAmount ?? 0);
      else if (o.paymentMethod === 'split') total += Number(o.splitPayments?.cash || 0);
    }
  }
  for (const k of khata || []) {
    for (const p of k.payments || []) {
      if (p.method !== 'cash' || localDayKeyOf(p.at) !== dayKey) continue;
      if (k.type === 'receivable') total += Number(p.amount || 0) + Number(p.advance || 0);
      else if (k.type === 'payable') total -= Number(p.advance || 0);
    }
  }
  return total;
}

export interface BreakdownEntry { method: string; amount: number }

/**
 * Per-method payment breakdown for the printed receipt. Aggregates the
 * payments[] ledger (expanding split tenders into their parts) so a bill
 * paid Rs 50 cash + Rs 82 khata prints both lines instead of only the
 * last tender's method. Single-method bills yield one entry.
 */
export function paymentBreakdown(order: OrderCashLike): BreakdownEntry[] {
  const byMethod = new Map<string, number>();
  const add = (method: string, amount: number) => {
    const amt = Math.round(Number(amount || 0));
    if (amt > 0) byMethod.set(method, (byMethod.get(method) || 0) + amt);
  };
  const legs = order.payments || [];
  if (legs.length > 0) {
    let splitExpanded = false;
    for (const leg of legs) {
      if (leg.method === 'split') {
        if (!splitExpanded) {
          const sp = order.splitPayments || {};
          add('cash', sp.cash || 0);
          add('card', sp.card || 0);
          add('online', sp.online || 0);
          add('room_folio', sp.room_folio || 0);
          splitExpanded = true;
        }
      } else {
        add(leg.method, leg.amount);
      }
    }
    // Remainder-fill: if the recorded legs sum to less than paidAmount
    // (a leg lost on a legacy order or an older cloud copy), attribute
    // the missing remainder to the final tender so the printed
    // breakdown always foots to Paid instead of silently dropping a leg.
    const legSum = [...byMethod.values()].reduce((s, v) => s + v, 0);
    const paid = Math.round(Number(order.paidAmount || 0));
    if (paid > legSum) {
      const remainderMethod = order.paymentMethod && order.paymentMethod !== 'split' ? order.paymentMethod : 'cash';
      add(remainderMethod, paid - legSum);
    }
  } else if (order.paymentMethod === 'split' && order.splitPayments) {
    add('cash', order.splitPayments.cash || 0);
    add('card', order.splitPayments.card || 0);
    add('online', order.splitPayments.online || 0);
    add('room_folio', order.splitPayments.room_folio || 0);
  } else if ((order.paidAmount || 0) > 0 || order.paymentMethod) {
    add(order.paymentMethod || 'cash', order.paidAmount ?? order.totalAmount ?? 0);
  }
  return [...byMethod.entries()].map(([method, amount]) => ({ method, amount }));
}

/**
 * Next daily order sequence: the persisted counter (shared, synchronous
 * localStorage across tabs) and the max sequence visible in stored orders
 * both floor the result, so a stale in-memory order list can never
 * re-issue a number that was already used today.
 */
export function nextOrderSeq(existingNumbers: string[], day: string, persisted: number): number {
  const re = new RegExp(`^(?:ORD|QR)-${day}-(\\d+)`);
  let maxSeen = Math.max(0, Math.floor(Number(persisted) || 0));
  for (const n of existingNumbers || []) {
    const m = String(n || '').match(re);
    if (m) maxSeen = Math.max(maxSeen, Number(m[1]));
  }
  return maxSeen + 1;
}

/** Next KOT sequence from a persisted counter + visible max (floor 100). */
export function nextKotSeq(visibleMax: number, persisted: number): number {
  return Math.max(100, Math.floor(Number(visibleMax) || 0), Math.floor(Number(persisted) || 0)) + 1;
}
