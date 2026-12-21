// WhatsApp Cloud API (Meta) sending — mirrors the proven Shopigo pattern.
// Config lives in settings (waAlertsEnabled / waPhoneNumberId /
// waAccessToken / waTemplateName / waTemplateLang + per-event template
// fields waTemplateOrderReady / waTemplateReservationConfirm /
// waTemplateKhataReminder / waTemplatePaymentReceived /
// waTemplateSaleReceipt). The access token is a device-local secret:
// stripped from cloud sync + backups, preserved on cloud pull (see
// dataService CREDENTIAL_FIELDS / preserveSettingsSecrets).
//
// Meta delivery rule: free-form text only delivers inside the 24h
// customer-service window; template messages deliver anytime. Template
// sends carry an ordered parameter array matching the approved
// template's {{1}}..{{n}} (pack order per event, see the param
// builders below). hello_world carries no parameters. Legacy callers
// that pass no params keep the old behavior: message body as {{1}}.
// A blank per-event template field falls back to the single legacy
// template field (waTemplateName); blank everywhere = plain text.

import { formatMoney } from './money.ts';
import { resolveUnitPrice } from './billing.ts';
import { paymentBreakdown } from './retestFixes.ts';

export interface WhatsAppConfig {
  enabled: boolean;
  phoneNumberId: string;
  accessToken: string;
  templateName: string;
  templateLang: string;
  configured: boolean;
}

export interface WhatsAppSendResult {
  ok: boolean;
  provider?: string;
  messageId?: string | null;
  to?: string;
  error?: string;
}

/** PK phone normalize: 03XXXXXXXXX -> 92XXXXXXXXXX. Returns null when invalid. */
export function normalizePhone(raw: string): string | null {
  let d = String(raw || '').replace(/[^0-9]/g, '');
  if (!d) return null;
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = '92' + d.slice(1);
  return /^92\d{10}$/.test(d) ? d : null;
}

export type WaEventKind =
  | 'receipt'
  | 'khata_reminder'
  | 'test'
  | 'order_ready'
  | 'reservation_confirm'
  | 'payment_received';

/** Pack defaults (Meta-approved template names; Settings pre-fills these). */
export const WA_EVENT_TEMPLATE_DEFAULTS: Record<string, string> = {
  order_ready: 'order_ready',
  reservation_confirm: 'reservation_confirm',
  khata_reminder: 'khata_reminder',
  payment_received: 'payment_received',
  receipt: 'sale_receipt',
};

const WA_EVENT_TEMPLATE_FIELDS: Record<string, string> = {
  order_ready: 'waTemplateOrderReady',
  reservation_confirm: 'waTemplateReservationConfirm',
  khata_reminder: 'waTemplateKhataReminder',
  payment_received: 'waTemplatePaymentReceived',
  receipt: 'waTemplateSaleReceipt',
};

/**
 * Template name for one event: the per-event field when set, else the
 * legacy single template field, else '' (plain-text send). Test sends
 * always use the legacy field.
 */
export function resolveEventTemplateName(settings: any, kind: string): string {
  const field = WA_EVENT_TEMPLATE_FIELDS[kind];
  const perEvent = field ? String(settings?.[field] ?? '').trim() : '';
  if (perEvent) return perEvent;
  return String(settings?.waTemplateName || '').trim();
}

/** Per-event auto-send toggles (all default OFF). */
export function resolveWaAutoSend(settings: any, kind: string): boolean {
  if (kind === 'order_ready') return !!settings?.waAutoOrderReady;
  if (kind === 'reservation_confirm') return !!settings?.waAutoReservationConfirm;
  if (kind === 'payment_received') return !!settings?.waAutoPaymentReceived;
  return false;
}

/**
 * Meta template parameters cannot carry newlines/tabs or long runs of
 * spaces, and an empty parameter is rejected. Sanitize every param:
 * collapse whitespace, trim, cap at 1024 chars, empty -> '-'.
 */
export function sanitizeTemplateParam(value: unknown): string {
  const capped = String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, 1024).trim();
  return capped || '-';
}

export function sanitizeTemplateParams(params: unknown[]): string[] {
  return (Array.isArray(params) ? params : []).map(sanitizeTemplateParam);
}

/** Comma-formatted amount WITHOUT currency symbol (templates add "Rs"). */
export function formatTemplateAmount(amount: number | string | null | undefined): string {
  const n = Number(amount);
  const v = Number.isFinite(n) ? n : 0;
  const decimals = v % 1 !== 0 ? 2 : 0;
  return v.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

const TEMPLATE_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/** '21 December 2026' — parsed from the ISO date part (no TZ shift). */
export function formatTemplateDate(input: unknown): string {
  const s = String(input ?? '').trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) {
    const month = parseInt(m[2], 10);
    if (month >= 1 && month <= 12) return `${parseInt(m[3], 10)} ${TEMPLATE_MONTHS[month - 1]} ${m[1]}`;
  }
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) return `${d.getDate()} ${TEMPLATE_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  return s || '-';
}

/** '8:00 PM' — from the HH:MM part of an ISO datetime / time string. */
export function formatTemplateTime(input: unknown): string {
  const s = String(input ?? '').trim();
  const m = s.match(/T(\d{1,2}):(\d{2})/) || s.match(/^(\d{1,2}):(\d{2})/);
  let hour: number;
  let minute: string;
  if (m) {
    hour = parseInt(m[1], 10);
    minute = m[2];
  } else {
    const d = new Date(s);
    if (Number.isNaN(d.getTime())) return s || '-';
    hour = d.getHours();
    minute = String(d.getMinutes()).padStart(2, '0');
  }
  const ampm = hour >= 12 ? 'PM' : 'AM';
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${hour12}:${minute} ${ampm}`;
}

const bizName = (settings: any): string => String(settings?.businessName || '').trim() || 'Restaurant';

export function resolveWhatsAppConfig(settings: any): WhatsAppConfig {
  const phoneNumberId = String(settings?.waPhoneNumberId || '').trim();
  const accessToken = String(settings?.waAccessToken || '').trim();
  return {
    enabled: !!settings?.waAlertsEnabled,
    phoneNumberId,
    accessToken,
    templateName: String(settings?.waTemplateName || '').trim(),
    templateLang: String(settings?.waTemplateLang || '').trim() || 'en_US',
    configured: !!phoneNumberId && !!accessToken,
  };
}

export function buildWhatsAppPayload(opts: {
  to: string;
  body: string;
  templateName?: string;
  templateLang?: string;
  /** Ordered template parameters ({{1}}..{{n}}). Absent = legacy body-as-{{1}}. */
  templateParams?: unknown[];
}): Record<string, any> {
  const { to, body, templateName, templateLang } = opts;
  const name = String(templateName || '').trim();
  if (name) {
    const template: Record<string, any> = {
      name,
      language: { code: String(templateLang || '').trim() || 'en_US' },
    };
    // hello_world has no variables — params are ignored for it.
    if (name !== 'hello_world') {
      if (opts.templateParams !== undefined) {
        const params = sanitizeTemplateParams(opts.templateParams);
        if (params.length > 0) {
          template.components = [
            { type: 'body', parameters: params.map(text => ({ type: 'text', text })) },
          ];
        }
      } else {
        // Legacy: custom templates take the message body as {{1}}.
        template.components = [
          { type: 'body', parameters: [{ type: 'text', text: String(body || '') }] },
        ];
      }
    }
    return { messaging_product: 'whatsapp', to, type: 'template', template };
  }
  return {
    messaging_product: 'whatsapp',
    to,
    type: 'text',
    text: { body: String(body || '') },
  };
}

export async function sendWhatsAppAlert(
  to: string,
  body: string,
  cfg: {
    phoneNumberId?: string;
    accessToken?: string;
    templateName?: string;
    templateLang?: string;
    templateParams?: unknown[];
    fetchImpl?: typeof fetch;
  } = {},
): Promise<WhatsAppSendResult> {
  const fetchFn = cfg.fetchImpl || globalThis.fetch;
  if (!fetchFn) return { ok: false, error: 'fetch is not available in this runtime' };
  if (!cfg.phoneNumberId) return { ok: false, error: 'Missing WhatsApp Phone Number ID' };
  if (!cfg.accessToken) return { ok: false, error: 'Missing WhatsApp access token' };
  if (!to || !/^92\d{10}$/.test(to)) return { ok: false, error: `Invalid recipient phone: ${to || '(empty)'}` };

  const url = `https://graph.facebook.com/v21.0/${cfg.phoneNumberId}/messages`;
  let res: Response;
  try {
    res = await fetchFn(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(buildWhatsAppPayload({
        to,
        body,
        templateName: cfg.templateName,
        templateLang: cfg.templateLang,
        templateParams: cfg.templateParams,
      })),
    });
  } catch (err: any) {
    return { ok: false, error: `network: ${err && err.message ? err.message : err}` };
  }

  let payload: any = null;
  try { payload = await res.json(); } catch { /* non-JSON error body */ }
  if (!res.ok) {
    const code = payload?.error?.code;
    const message = payload?.error?.message || `HTTP ${res.status}`;
    return { ok: false, error: `WhatsApp API error: ${code ? `${code} ` : ''}${message}` };
  }
  const messageId = payload?.messages?.[0]?.id || null;
  return { ok: true, provider: 'whatsapp-cloud', messageId, to };
}

const METHOD_LABELS: Record<string, string> = {
  cash: 'Cash',
  card: 'Card',
  online: 'Online',
  khata: 'Khata',
  room_folio: 'Room Folio',
};

/** Receipt summary text (same content as the wa.me share, incl. payment breakdown). */
export function buildReceiptWhatsAppText(order: any, settings: any): string {
  const breakdown = paymentBreakdown(order);
  let msg = `*${settings.businessName} - Digital Receipt / بل رسید*\n`;
  msg += `Order #: ${order.orderNumber}\n`;
  msg += `Type: ${String(order.orderType || '').toUpperCase()}\n`;
  if (order.tableNumber) msg += `Table: ${order.tableNumber}\n`;
  if (order.roomNumber) msg += `Room: ${order.roomNumber}\n`;
  if (order.customerName) msg += `Guest: ${order.customerName}\n`;
  if (order.deliveryAddress) msg += `Delivery Address: ${order.deliveryAddress}\n`;
  if (order.riderName) msg += `Rider: ${order.riderName}\n`;
  if (order.deliveryLocationUrl) msg += `📍 Live Location: ${order.deliveryLocationUrl}\n`;
  msg += `--------------------------\n`;
  (order.items || []).forEach((i: any) => {
    const unit = resolveUnitPrice(i);
    const mods = (i.selectedModifiers || []).reduce((s: number, m: any) => s + m.price, 0);
    const variantLabel = i.selectedVariant ? ` [${i.selectedVariant.name}]` : '';
    const portionLabel = i.portionSelected && i.portionSelected !== 'single' ? ` (${String(i.portionSelected).toUpperCase()})` : '';
    const modLabel = i.selectedModifiers && i.selectedModifiers.length > 0 ? ` + ${i.selectedModifiers.map((m: any) => m.name).join(', ')}` : '';
    msg += `${i.qty}x ${i.menuItem.name}${variantLabel}${portionLabel}${modLabel} - ${formatMoney((unit + mods) * i.qty, settings)}\n`;
  });
  msg += `--------------------------\n`;
  msg += `Subtotal: ${formatMoney(order.subtotal, settings)}\n`;
  if (order.discount > 0) msg += `Discount: -${formatMoney(order.discount, settings)}\n`;
  if (order.taxAmount > 0) msg += `${settings.taxName || 'GST'}: ${formatMoney(order.taxAmount, settings)}\n`;
  if (order.serviceCharges > 0) msg += `Service: ${formatMoney(order.serviceCharges, settings)}\n`;
  if (order.deliveryFee > 0) msg += `Delivery: ${formatMoney(order.deliveryFee, settings)}\n`;
  msg += `Total Amount: ${formatMoney(order.totalAmount, settings)}\n`;
  if ((order.paidAmount || 0) > 0 && order.paymentStatus === 'partial') msg += `Paid: ${formatMoney(order.paidAmount || 0, settings)} · Remaining: ${formatMoney(order.totalAmount - (order.paidAmount || 0), settings)}\n`;
  if (breakdown.length > 1) msg += `Payment: ${breakdown.map((b: any) => `${METHOD_LABELS[b.method] || b.method}: ${formatMoney(b.amount, settings)}`).join(' • ')}\n`;
  msg += `Thank you for choosing ${settings.businessName}!`;
  return msg;
}

const khataRemaining = (entry: any): number =>
  Math.max(0, Number(entry?.totalAmount || 0) - Number(entry?.paidAmount || 0));

/** khata_reminder params: {{1}} party, {{2}} restaurant, {{3}} balance. */
export function buildKhataReminderParams(entry: any, settings: any): string[] {
  return [String(entry?.partyName || ''), bizName(settings), formatTemplateAmount(khataRemaining(entry))];
}

/** order_ready params: {{1}} customer, {{2}} order number, {{3}} restaurant. */
export function buildOrderReadyParams(order: any, settings: any): string[] {
  return [String(order?.customerName || '').trim() || 'Guest', String(order?.orderNumber || ''), bizName(settings)];
}

/** Order-ready plain text (24h window / no-template fallback). */
export function buildOrderReadyText(order: any, settings: any): string {
  const name = String(order?.customerName || '').trim() || 'Guest';
  return [
    `${bizName(settings)} — Order Ready`,
    `Assalam-o-Alaikum ${name}, aapka order number ${order?.orderNumber || ''} tayyar hai.`,
    `Barah-e-karam aa kar le jayein. Shukriya!`,
  ].join('\n');
}

/** reservation_confirm params: {{1}} customer, {{2}} restaurant, {{3}} date, {{4}} time, {{5}} guests. */
export function buildReservationConfirmParams(reservation: any, settings: any): string[] {
  return [
    String(reservation?.customerName || ''),
    bizName(settings),
    formatTemplateDate(reservation?.reservedFor),
    formatTemplateTime(reservation?.reservedFor),
    reservation?.partySize === undefined || reservation?.partySize === null ? '' : String(reservation.partySize),
  ];
}

/** Reservation-confirm plain text (24h window / no-template fallback). */
export function buildReservationConfirmText(reservation: any, settings: any): string {
  return [
    `${bizName(settings)} — Reservation Confirm`,
    `Assalam-o-Alaikum ${reservation?.customerName || ''}, aapki table reservation confirm ho gayi hai.`,
    `Tareekh: ${formatTemplateDate(reservation?.reservedFor)} · Waqt: ${formatTemplateTime(reservation?.reservedFor)} · Afraad: ${reservation?.partySize ?? ''}`,
    `Shukriya, aapka intezar rahega!`,
  ].join('\n');
}

/** payment_received params: {{1}} party, {{2}} amount paid, {{3}} restaurant, {{4}} remaining balance. */
export function buildPaymentReceivedParams(entry: any, amountPaid: number, settings: any): string[] {
  return [
    String(entry?.partyName || ''),
    formatTemplateAmount(amountPaid),
    bizName(settings),
    formatTemplateAmount(khataRemaining(entry)),
  ];
}

/** Payment-received plain text (24h window / no-template fallback). */
export function buildPaymentReceivedText(entry: any, amountPaid: number, settings: any): string {
  return [
    `${bizName(settings)} — Payment Mil Gayi`,
    `Assalam-o-Alaikum ${entry?.partyName || ''}, aapki ${formatMoney(amountPaid, settings)} ki payment mil gayi hai.`,
    `Aapka baqi balance ab ${formatMoney(khataRemaining(entry), settings)} hai. Shukriya!`,
  ].join('\n');
}

/** sale_receipt params: {{1}} customer, {{2}} restaurant, {{3}} order/invoice no, {{4}} total. */
export function buildSaleReceiptParams(order: any, settings: any): string[] {
  return [
    String(order?.customerName || '').trim() || 'Guest',
    bizName(settings),
    String(order?.orderNumber || ''),
    formatTemplateAmount(order?.totalAmount),
  ];
}

/** Khata balance reminder text. */
export function buildKhataReminderText(entry: any, settings: any): string {
  const remaining = Math.max(0, Number(entry.totalAmount || 0) - Number(entry.paidAmount || 0));
  return [
    `${settings.businessName || 'Restaurant'} — Khata Reminder`,
    `${entry.partyName}`,
    `Total: ${formatMoney(entry.totalAmount, settings)}`,
    `Paid: ${formatMoney(entry.paidAmount, settings)}`,
    `Remaining: ${formatMoney(remaining, settings)}`,
    `Date: ${entry.date}`,
    `Meherbani karke baqaya raqam ada kar dein. Shukriya!`,
  ].join('\n');
}
