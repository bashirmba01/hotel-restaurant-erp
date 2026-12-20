import React, { useState } from 'react';
import { RestaurantOrder } from '../../types';
import { dataService } from '../../services/dataService';
import { Printer, X, Receipt, Wifi, QrCode, Send } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { formatMoney } from '../../utils/money';
import { createWhatsAppLink } from '../../utils/whatsapp';
import { resolveSlipHeader, brandNameFontPx, headerAlignClass, headerFlexJustifyClass } from '../../utils/slipHeader';
import { RealQr } from '../common/RealQr';
import { resolveUnitPrice } from '../../utils/billing';
import { paymentBreakdown } from '../../utils/retestFixes';
import { useBodyScrollLock } from '../../utils/useBodyScrollLock';

const METHOD_LABELS: Record<string, string> = {
  cash: 'Cash',
  card: 'Card',
  online: 'Online',
  khata: 'Khata',
  room_folio: 'Room Folio',
};

interface ReceiptModalProps {
  order: RestaurantOrder | null;
  onClose: () => void;
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({ order, onClose }) => {
  const { isEn, t } = useLanguage();
  const settings = dataService.getSettings();
  // Mixed tenders (e.g. partial cash + khata remainder) print every leg —
  // never just the last tender's method.
  const breakdown = order ? paymentBreakdown(order) : [];

  const custom = settings.receiptCustom || {
    paperWidth: '80mm',
    showLogo: true,
    showUrduName: true,
    showNtn: true,
    showAddress: true,
    showPhone: true,
    showWaiter: true,
    showTableRoom: true,
    showOrderType: true,
    showWifiPin: true,
    wifiSsid: settings.businessName ? `${settings.businessName.replace(/\s+/g, '')}-Guest` : 'Guest-WiFi',
    wifiPassword: '',
    customHeaderLine1: '*** BISMILLAH AR-RAHMAN AR-RAHEEM ***',
    customHeaderLine2: `WELCOME TO ${(settings.businessName || 'OUR RESTAURANT').toUpperCase()}`,
    customFooterLine1: 'Thank you for dining with us! Come again soon.',
    customFooterLine2: 'کھانا پسند آنے کا شکریہ۔ دوبارہ تشریف لائیں۔',
    showQrCode: true,
    showItemUrdu: true,
  };

  const [activeWidth, setActiveWidth] = useState<'58mm' | '80mm' | 'a4'>(custom.paperWidth || '80mm');
  useBodyScrollLock(!!order);
  const slipHeader = resolveSlipHeader(settings, { imageBasePx: activeWidth === 'a4' ? 64 : 48, imageMaxWidthBasePx: activeWidth === 'a4' ? 220 : 140 });

  if (!order) return null;

  const handlePrint = () => {
    window.print();
  };

  const handleWhatsAppShare = () => {
    if (!order.customerPhone) {
      alert(isEn ? 'No customer phone number recorded for this order.' : 'اس آرڈر میں کسٹمر کا فون نمبر موجود نہیں ہے۔');
      return;
    }
    let msg = `*${settings.businessName} - Digital Receipt / بل رسید*\n`;
    msg += `Order #: ${order.orderNumber}\n`;
    msg += `Type: ${order.orderType.toUpperCase()}\n`;
    if (order.tableNumber) msg += `Table: ${order.tableNumber}\n`;
    if (order.roomNumber) msg += `Room: ${order.roomNumber}\n`;
    if (order.customerName) msg += `Guest: ${order.customerName}\n`;
    if (order.deliveryAddress) msg += `Delivery Address: ${order.deliveryAddress}\n`;
    if (order.riderName) msg += `Rider: ${order.riderName}\n`;
    if (order.deliveryLocationUrl) msg += `📍 Live Location: ${order.deliveryLocationUrl}\n`;
    msg += `--------------------------\n`;
    order.items.forEach(i => {
      const unit = resolveUnitPrice(i);
      const mods = (i.selectedModifiers || []).reduce((s, m) => s + m.price, 0);
      const variantLabel = i.selectedVariant ? ` [${i.selectedVariant.name}]` : '';
      const portionLabel = i.portionSelected && i.portionSelected !== 'single' ? ` (${i.portionSelected.toUpperCase()})` : '';
      const modLabel = i.selectedModifiers && i.selectedModifiers.length > 0 ? ` + ${i.selectedModifiers.map(m => m.name).join(', ')}` : '';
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
    if (breakdown.length > 1) msg += `Payment: ${breakdown.map(b => `${METHOD_LABELS[b.method] || b.method}: ${formatMoney(b.amount, settings)}`).join(' • ')}\n`;
    msg += `Thank you for choosing ${settings.businessName}!`;

    const link = createWhatsAppLink(order.customerPhone, msg);
    if (link) {
      window.open(link, '_blank');
    }
  };

  // Resolve Waiter details if any
  let waiterDisplay = order.waiterName || '';
  if (order.waiterId) {
    const emp = dataService.getEmployeeById(order.waiterId);
    if (emp) {
      waiterDisplay = `${emp.name} (${emp.employeeId})`;
    }
  }

  // Width formatting classes
  const modalMaxWidth = activeWidth === 'a4' ? 'max-w-2xl' : activeWidth === '58mm' ? 'max-w-xs' : 'max-w-sm';
  const printWidthClass = activeWidth === 'a4' ? 'width-a4' : activeWidth === '58mm' ? 'width-58mm' : 'width-80mm';

  return (
    <div className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in print-reset">
      <div className={`w-full ${modalMaxWidth} bg-stone-900 rounded-3xl border border-amber-500/30 p-3 sm:p-5 shadow-2xl space-y-3 sm:space-y-4 max-h-[92dvh] overflow-y-auto print-reset`}>
        {/* Modal Top Bar */}
        <div className="flex items-center justify-between pb-3 border-b border-stone-800 no-print">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-400">
              <Receipt className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">
                {t('Customer Bill Receipt', 'کسٹمر حتمی بل رسید')}
              </h3>
              <p className="text-[10px] text-stone-400 font-mono">
                Order #{order.orderNumber}
              </p>
            </div>
          </div>

          {/* Quick Paper Width Selector */}
          <div className="flex items-center gap-1 bg-stone-950 p-1 rounded-xl border border-stone-800">
            {(['58mm', '80mm', 'a4'] as const).map(w => (
              <button
                key={w}
                type="button"
                onClick={() => setActiveWidth(w)}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase transition-all cursor-pointer ${
                  activeWidth === w
                    ? 'bg-amber-500 text-black shadow-xs'
                    : 'text-stone-400 hover:text-white'
                }`}
              >
                {w}
              </button>
            ))}
          </div>

          <button
            onClick={onClose}
            aria-label="Close"
            className="min-h-[40px] min-w-[40px] p-1.5 rounded-xl text-stone-400 hover:text-white hover:bg-stone-800 cursor-pointer inline-flex items-center justify-center shrink-0"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Dynamic Thermal / A4 Printable Receipt Card */}
        <div className={`print-area ${printWidthClass} bg-white text-black p-3.5 sm:p-5 rounded-2xl font-mono text-xs shadow-inner space-y-3 mx-auto`}>
          {/* Slip header top: Logo | Brand Name | Logo + Name | Custom Image */}
          {slipHeader.imageUrl && (
            <div className={`flex ${headerFlexJustifyClass(slipHeader.align)} pb-1`}>
              <img
                src={slipHeader.imageUrl}
                alt="Header"
                className="w-auto object-contain"
                style={{
                  height: `${slipHeader.imageHeightPx}px`,
                  maxWidth: `${slipHeader.imageMaxWidthPx}px`,
                }}
              />
            </div>
          )}

          {/* Header Texts */}
          <div className={`${headerAlignClass(slipHeader.align)} border-b border-black pb-2 space-y-0.5`}>
            {custom.customHeaderLine1 && (
              <p className="text-[10px] font-semibold text-gray-700 tracking-wider">
                {custom.customHeaderLine1}
              </p>
            )}

            {slipHeader.showBrandName && (
              <h3
                className={`${slipHeader.brandBold ? 'font-black' : 'font-bold'} uppercase tracking-wider leading-tight`}
                style={{ fontSize: `${brandNameFontPx(activeWidth === 'a4' ? 22 : 18, slipHeader.brandScale)}px` }}
              >
                {settings.businessName}
              </h3>
            )}

            {custom.showUrduName && settings.businessNameUrdu && (
              <h4 className="font-bold text-sm sm:text-base font-serif text-gray-900">
                {settings.businessNameUrdu}
              </h4>
            )}

            {custom.customHeaderLine2 && (
              <p className="text-[10px] font-bold text-gray-800 uppercase tracking-wide">
                {custom.customHeaderLine2}
              </p>
            )}

            {custom.showAddress && (
              <p className="text-[10px] text-gray-700 leading-tight pt-0.5">
                {settings.address}
                {custom.showUrduName && settings.addressUrdu && ` | ${settings.addressUrdu}`}
              </p>
            )}

            {custom.showPhone && settings.phone && (
              <p className="text-[10px] font-bold">Tel / WhatsApp: {settings.phone}</p>
            )}

            {custom.showNtn && settings.ntnNumber && (
              <p className="text-[9px] text-gray-600 font-mono">NTN / STRN: {settings.ntnNumber}</p>
            )}

            <div className="mt-1.5 text-[11px] font-bold border-t border-dashed border-gray-400 pt-1 flex justify-between">
              <span>INV #: {order.orderNumber}</span>
              {custom.showOrderType && (
                <span className="uppercase px-1.5 py-0.2 bg-black text-white rounded text-[10px]">
                  {order.orderType.replace('_', ' ')}
                </span>
              )}
            </div>
          </div>

          {/* Order Meta Info */}
          <div className="text-[11px] space-y-0.5 border-b border-black pb-2">
            {custom.showTableRoom && order.tableNumber && (
              <div className="flex justify-between font-bold">
                <span>TABLE / SEAT:</span>
                <span className="text-sm">Table #{order.tableNumber}</span>
              </div>
            )}
            {custom.showTableRoom && order.roomNumber && (
              <div className="flex justify-between font-bold">
                <span>ROOM FOLIO:</span>
                <span className="text-sm">Room #{order.roomNumber}</span>
              </div>
            )}
            {custom.showWaiter && waiterDisplay && (
              <div className="flex justify-between">
                <span>ORDERED BY / WAITER:</span>
                <span className="font-bold">{waiterDisplay}</span>
              </div>
            )}
            {order.customerName && (
              <div className="flex justify-between">
                <span>GUEST NAME:</span>
                <span>{order.customerName} {order.customerPhone ? `(${order.customerPhone})` : ''}</span>
              </div>
            )}
            {order.deliveryAddress && (
              <div className="flex justify-between text-[10px]">
                <span>DELIVERY ADDR:</span>
                <span className="text-right max-w-[65%] truncate">{order.deliveryAddress}</span>
              </div>
            )}
            {order.riderName && (
              <div className="flex justify-between text-[10px]">
                <span>RIDER ASSIGNED:</span>
                <span className="font-bold">{order.riderName}</span>
              </div>
            )}
            {order.deliveryLocationUrl && (
              <div className="flex justify-between text-[10px]">
                <span>LIVE MAP PIN:</span>
                <span className="font-bold text-gray-800">Google Maps Attached ✓</span>
              </div>
            )}
            <div className="flex justify-between text-[10px] text-gray-700 pt-0.5">
              <span>DATE & TIME:</span>
              <span>{new Date(order.timestamp).toLocaleString()}</span>
            </div>
          </div>

          {/* Items Table */}
          <div className="space-y-1 border-b border-black pb-2">
            <div className="flex justify-between font-bold border-b border-dashed border-gray-400 pb-1 text-[11px]">
              <span className="flex-1">ITEM</span>
              <span className="w-8 text-center">QTY</span>
              <span className="w-16 text-right">TOTAL</span>
            </div>
            {order.items.map((item, idx) => {
              const unitPrice = resolveUnitPrice(item);
              const modifiersTotal = item.selectedModifiers.reduce((s, m) => s + m.price, 0);
              const lineTotal = (unitPrice + modifiersTotal) * item.qty;

              return (
                <div key={idx} className="print-row flex justify-between text-[11px] pt-1 items-start">
                  <div className="flex-1 pe-1">
                    <div className="flex items-center gap-1 flex-wrap">
                      <span className="font-bold">{item.menuItem.name}</span>
                      {item.portionSelected && item.portionSelected !== 'single' && (
                        <span className="px-1 py-0.2 rounded text-[9px] bg-amber-100 text-amber-900 border border-amber-300 font-bold uppercase">
                          {item.portionSelected === 'half' ? (isEn ? 'Half' : 'Half / نصف')
                            : item.portionSelected === 'full' ? (isEn ? 'Full' : 'Full / مکمل')
                            : item.portionSelected === 'quarter' ? (isEn ? 'Quarter' : 'Quarter / چوتھائی')
                            : (isEn ? 'Family' : 'Family / فیملی')}
                        </span>
                      )}
                    </div>
                    {!isEn && custom.showItemUrdu && item.menuItem.nameUrdu && (
                      <span className="text-[10px] font-serif block text-gray-700">
                        {item.menuItem.nameUrdu}
                      </span>
                    )}
                    {item.selectedVariant && (
                      <span className="text-[9px] block text-gray-600">[{item.selectedVariant.name}]</span>
                    )}
                    {item.selectedModifiers.length > 0 && (
                      <span className="text-[9px] text-gray-600 block">
                        +{item.selectedModifiers.map(m => m.name).join(', ')}
                      </span>
                    )}
                  </div>
                  <span className="w-8 text-center font-bold">{item.qty}</span>
                  <span dir="ltr" className="w-16 text-right font-bold tracking-normal tabular-nums">{formatMoney(lineTotal, settings)}</span>
                </div>
              );
            })}
          </div>

          {/* Calculations Summary */}
          <div className="print-keep space-y-1 text-xs border-b border-black pb-2">
            <div className="flex justify-between">
              <span>SUBTOTAL:</span>
              <span dir="ltr" className="tracking-normal tabular-nums">{formatMoney(order.subtotal, settings)}</span>
            </div>
            {order.discount > 0 && (
              <div className="flex justify-between text-red-600 font-bold">
                <span>DISCOUNT:</span>
                <span dir="ltr" className="tracking-normal tabular-nums">-{formatMoney(order.discount, settings)}</span>
              </div>
            )}
            {order.taxAmount > 0 && (
              <div className="flex justify-between">
                <span>{(settings.taxName || 'GST / SALES TAX').toUpperCase()} ({order.gstRateSnapshot ?? settings.gstRate}%):</span>
                <span dir="ltr" className="tracking-normal tabular-nums">{formatMoney(order.taxAmount, settings)}</span>
              </div>
            )}
            {order.serviceCharges > 0 && (
              <div className="flex justify-between">
                <span>SERVICE CHARGES ({order.serviceRateSnapshot ?? settings.serviceChargeRate}%):</span>
                <span dir="ltr" className="tracking-normal tabular-nums">{formatMoney(order.serviceCharges, settings)}</span>
              </div>
            )}
            {order.deliveryFee > 0 && (
              <div className="flex justify-between">
                <span>DELIVERY CHARGES:</span>
                <span dir="ltr" className="tracking-normal tabular-nums">{formatMoney(order.deliveryFee, settings)}</span>
              </div>
            )}
            <div className="flex justify-between text-sm font-black pt-1.5 border-t border-dashed border-black">
              <span>NET PAYABLE:</span>
              <span dir="ltr" className="text-base tracking-normal tabular-nums">{formatMoney(order.totalAmount, settings)}</span>
            </div>
          </div>

          {/* Payment Status & Details */}
          <div className="text-center text-[10px] space-y-0.5">
            <div className="font-bold uppercase">
              {order.paymentStatus === 'pending'
                ? 'UNPAID — PAYMENT PENDING'
                : breakdown.length > 1
                ? `PAYMENT: ${breakdown.map(b => (METHOD_LABELS[b.method] || b.method).toUpperCase()).join(' + ')}`
                : `PAYMENT METHOD: ${(order.paymentMethod || 'cash').toUpperCase()}`}
            </div>
            {(order.paidAmount || 0) > 0 && (
              <div dir="ltr" className="text-[9px] text-gray-700 font-mono tracking-normal tabular-nums">
                Paid: {formatMoney(order.paidAmount || 0, settings)}{order.paymentStatus === 'partial' ? ` · Remaining: ${formatMoney(order.totalAmount - (order.paidAmount || 0), settings)}` : ''}{(order.changeReturned || 0) > 0 ? ` · Change: ${formatMoney(order.changeReturned || 0, settings)}` : ''}
              </div>
            )}
            {breakdown.length > 1 && (
              <div dir="ltr" className="text-[9px] text-gray-700 font-mono tracking-normal tabular-nums">
                {breakdown.map(b => `${METHOD_LABELS[b.method] || b.method}: ${formatMoney(b.amount, settings)}`).join(' • ')}
              </div>
            )}
            {order.loyaltyPointsEarned ? (
              <div className="text-[9px] font-bold text-gray-800">
                ★ Loyalty Earned: +{order.loyaltyPointsEarned} pts
              </div>
            ) : null}
            <div className="font-semibold text-gray-700">
              {order.paymentStatus === 'charged_to_room'
                ? '★ CHARGED TO GUEST ROOM FOLIO ★'
                : order.paymentStatus === 'paid'
                ? '★ PAID IN FULL ★'
                : order.paymentStatus === 'partial'
                ? '★ PARTIALLY PAID ★'
                : 'PENDING PAYMENT'}
            </div>
          </div>

          {/* Free Guest Wi-Fi Box */}
          {custom.showWifiPin && (custom.wifiSsid || custom.wifiPassword) && (
            <div className="p-2 rounded bg-gray-100 border border-gray-300 text-center text-[9px] space-y-0.5">
              <div className="flex items-center justify-center gap-1 font-bold text-gray-900">
                <Wifi className="h-3 w-3" />
                <span>Complimentary Guest Wi-Fi</span>
              </div>
              <span className="block font-mono">Network: {custom.wifiSsid || 'Guest-WiFi'}</span>
              {custom.wifiPassword ? <span className="block font-mono font-bold">Password: {custom.wifiPassword}</span> : null}
            </div>
          )}

          {/* QR Code / Digital Receipt */}
          {custom.showQrCode && (
            <div className="flex flex-col items-center justify-center pt-1 text-center">
              <div className="p-2 bg-white border border-black rounded inline-block">
                <RealQr value={`${settings.businessName} | Bill ${order.orderNumber} | ${formatMoney(order.totalAmount, settings)} | ${new Date(order.timestamp).toLocaleString()}`} size={64} />
              </div>
              <p className="text-[8px] text-gray-600 mt-1">Scan for E-Bill &amp; Feedback</p>
            </div>
          )}

          {/* Footer Note Lines */}
          <div className="text-center text-[9px] text-gray-700 space-y-0.5 pt-1 border-t border-dashed border-gray-400">
            {custom.customFooterLine1 && <p className="font-semibold">{custom.customFooterLine1}</p>}
            {custom.customFooterLine2 && (!isEn || !/[\u0600-\u06FF]/.test(custom.customFooterLine2)) && <p className="font-serif font-bold text-black">{custom.customFooterLine2}</p>}
            {settings.receiptFooterNote && <p className="italic">{settings.receiptFooterNote}</p>}
            <p className="text-[8px] text-gray-500 pt-1">
              DineFlow ERP • MBA Software Hub: +92 303 7700067
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="sticky -bottom-5 z-20 -mx-5 px-5 py-3.5 bg-stone-900/95 backdrop-blur-md border-t border-stone-800 rounded-b-3xl flex flex-col gap-2 no-print">
          <button
            onClick={handlePrint}
            className="w-full min-h-[44px] flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-black font-bold text-xs shadow-md cursor-pointer transition-all active:scale-95 whitespace-normal"
          >
            <Printer className="h-4 w-4 shrink-0" />
            <span className="whitespace-normal">{t('Print Receipt', 'پرنٹ رسید')} ({activeWidth.toUpperCase()})</span>
          </button>
          <div className="flex gap-2 w-full">
          {order.customerPhone && (
            <button
              onClick={handleWhatsAppShare}
              className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-md cursor-pointer transition-all active:scale-95 whitespace-normal"
              title={t('Send Receipt via WhatsApp', 'رسید واٹس ایپ پر بھیجیں')}
            >
              <Send className="h-3.5 w-3.5 shrink-0" />
              <span className="whitespace-normal">WhatsApp</span>
            </button>
          )}
          <button
            onClick={onClose}
            className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 font-bold text-xs cursor-pointer transition-colors whitespace-normal"
          >
            {t('Close', 'بند کریں')}
          </button>
          </div>
        </div>
      </div>
    </div>
  );
};
