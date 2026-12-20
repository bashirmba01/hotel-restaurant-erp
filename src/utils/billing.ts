import type { CartItem } from '../types';

// Single source of truth for bill maths (POS, QR guest, waiter, receipts, reports).
// Rules (Round-7 fix):
//  - Discount is clamped to [0, subtotal]; typed negatives/over-discounts are rejected by clamping.
//  - GST and service charges are computed on the DISCOUNTED base (subtotal - discount),
//    so a 100% discount yields a Rs 0 bill.
//  - Invariant always holds: subtotal - discount + tax + service + deliveryFee = total.

export interface BillBreakdown {
  subtotal: number;
  discount: number;
  taxableBase: number;
  taxAmount: number;
  serviceCharges: number;
  deliveryFee: number;
  total: number;
}

export function resolveUnitPrice(item: CartItem): number {
  if (item.unitPrice !== undefined && Number.isFinite(item.unitPrice)) return item.unitPrice;
  if (item.selectedVariant) return item.selectedVariant.price;
  const m = item.menuItem;
  switch (item.portionSelected) {
    case 'half': return m.halfPrice ?? Math.round(m.price / 2);
    case 'quarter': return m.quarterPrice ?? Math.round(m.price / 4);
    case 'family': return m.familyPrice ?? m.price * 2;
    case 'full': return m.fullPrice ?? m.price;
    default: return m.price;
  }
}

export function portionMultiplier(item: CartItem): number {
  switch (item.portionSelected) {
    case 'half': return 0.5;
    case 'quarter': return 0.25;
    case 'family': return 2;
    default: break;
  }
  const vname = `${item.selectedVariant?.name || ''} ${item.selectedVariant?.nameUrdu || ''}`.toLowerCase();
  if (/half|نصف/.test(vname)) return 0.5;
  if (/quarter|چوتھائی/.test(vname)) return 0.25;
  if (/family|فیملی/.test(vname)) return 2;
  return 1;
}

export function computeSubtotal(items: CartItem[]): number {
  return items.reduce((sum, item) => {
    const unitPrice = resolveUnitPrice(item);
    const modifiersSum = (item.selectedModifiers || []).reduce((s, m) => s + m.price, 0);
    const qty = Math.max(0, Number(item.qty) || 0);
    return sum + (unitPrice + modifiersSum) * qty;
  }, 0);
}

export function clampDiscount(subtotal: number, discount: number): number {
  const d = Number(discount);
  if (!Number.isFinite(d) || d <= 0) return 0;
  return Math.min(Math.round(d), Math.max(0, Math.round(subtotal)));
}

export function computeBill(params: {
  subtotal: number;
  discount?: number;
  gstRate: number;
  serviceChargeRate: number;
  serviceApplies: boolean;
  deliveryFee?: number;
}): BillBreakdown {
  const subtotal = Math.max(0, Math.round(params.subtotal || 0));
  const discount = clampDiscount(subtotal, params.discount || 0);
  const taxableBase = subtotal - discount;
  const gstRate = Math.min(100, Math.max(0, Number(params.gstRate) || 0));
  const svcRate = Math.min(100, Math.max(0, Number(params.serviceChargeRate) || 0));
  const taxAmount = Math.round((taxableBase * gstRate) / 100);
  const serviceCharges = params.serviceApplies
    ? Math.round((taxableBase * svcRate) / 100)
    : 0;
  const deliveryFee = Math.max(0, Math.round(params.deliveryFee || 0));
  const total = taxableBase + taxAmount + serviceCharges + deliveryFee;
  return { subtotal, discount, taxableBase, taxAmount, serviceCharges, deliveryFee, total };
}

export function computeBillForItems(
  items: CartItem[],
  discount: number,
  gstRate: number,
  serviceChargeRate: number,
  serviceApplies: boolean,
  deliveryFee = 0
): BillBreakdown {
  return computeBill({
    subtotal: computeSubtotal(items),
    discount,
    gstRate,
    serviceChargeRate,
    serviceApplies,
    deliveryFee,
  });
}
