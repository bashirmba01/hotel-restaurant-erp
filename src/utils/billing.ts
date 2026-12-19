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

export function computeSubtotal(items: CartItem[]): number {
  return items.reduce((sum, item) => {
    const unitPrice = item.selectedVariant ? item.selectedVariant.price : item.menuItem.price;
    const modifiersSum = (item.selectedModifiers || []).reduce((s, m) => s + m.price, 0);
    return sum + (unitPrice + modifiersSum) * item.qty;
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
  const taxAmount = Math.round((taxableBase * (params.gstRate || 0)) / 100);
  const serviceCharges = params.serviceApplies
    ? Math.round((taxableBase * (params.serviceChargeRate || 0)) / 100)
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
