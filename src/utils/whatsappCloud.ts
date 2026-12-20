// WhatsApp Cloud API (Meta) sending — mirrors the proven Shopigo pattern.
// Config lives in settings (waAlertsEnabled / waPhoneNumberId /
// waAccessToken / waTemplateName / waTemplateLang). The access token is a
// device-local secret: stripped from cloud sync + backups, preserved on
// cloud pull (see dataService CREDENTIAL_FIELDS / preserveSettingsSecrets).
//
// Meta delivery rule: free-form text only delivers inside the 24h
// customer-service window; template messages deliver anytime. When a
// template is configured we send a template (hello_world carries no
// parameters; any other template gets the message body as {{1}}).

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
}): Record<string, any> {
  const { to, body, templateName, templateLang } = opts;
  const name = String(templateName || '').trim();
  if (name) {
    const template: Record<string, any> = {
      name,
      language: { code: String(templateLang || '').trim() || 'en_US' },
    };
    // hello_world has no variables; custom templates take the body as {{1}}.
    if (name !== 'hello_world') {
      template.components = [
        { type: 'body', parameters: [{ type: 'text', text: String(body || '') }] },
      ];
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
