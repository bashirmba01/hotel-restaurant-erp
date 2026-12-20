import React from 'react';
import { KotTicket } from '../../types';
import { Printer, X, ChefHat, Clock } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { dataService } from '../../services/dataService';
import { resolveSlipHeader, brandNameFontPx, headerAlignClass } from '../../utils/slipHeader';
import { useBodyScrollLock } from '../../utils/useBodyScrollLock';

interface KotModalProps {
  kot: KotTicket | null;
  onClose: () => void;
}

export const KotModal: React.FC<KotModalProps> = ({ kot, onClose }) => {
  const { isEn, t } = useLanguage();
  const settings = dataService.getSettings();
  const slipHeader = resolveSlipHeader(settings, { imageBasePx: 36, imageMaxWidthBasePx: 120 });
  useBodyScrollLock(!!kot);

  if (!kot) return null;

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in">
      <div className="w-full max-w-sm bg-stone-900 rounded-3xl border border-amber-500/30 p-4 sm:p-6 shadow-2xl space-y-4 max-h-[92dvh] overflow-y-auto">
        <div className="flex items-center justify-between pb-3 border-b border-stone-800">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-amber-500/10 text-amber-400">
              <ChefHat className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">
                {t('Kitchen Order Ticket (KOT)', 'باورچی خانہ آرڈر ٹکٹ')}
              </h3>
              <p className="text-[10px] text-stone-400 font-mono">
                Kitchen Order Ticket #{kot.kotNumber}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] p-1.5 rounded-xl text-stone-400 hover:text-white hover:bg-stone-800 cursor-pointer inline-flex items-center justify-center shrink-0"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* 80mm Thermal KOT Preview */}
        <div className="print-area bg-white text-black p-4 rounded-2xl font-mono text-xs shadow-inner space-y-3">
          <div className={`${headerAlignClass(slipHeader.align)} border-b border-black pb-2`}>
            {slipHeader.imageUrl && (
              <img
                src={slipHeader.imageUrl}
                alt="Header"
                className={`w-auto object-contain pb-1 ${slipHeader.align === 'center' ? 'mx-auto' : slipHeader.align === 'right' ? 'ml-auto' : ''}`}
                style={{
                  height: `${slipHeader.imageHeightPx}px`,
                  maxWidth: `${slipHeader.imageMaxWidthPx}px`,
                }}
              />
            )}
            {slipHeader.showBrandName && (
              <p
                className={`${slipHeader.brandBold ? 'font-black' : 'font-bold'} uppercase tracking-wider leading-tight`}
                style={{ fontSize: `${brandNameFontPx(14, slipHeader.brandScale)}px` }}
              >
                {settings.businessName}
              </p>
            )}
            <h4 className="font-bold text-sm uppercase tracking-wider">
              *** KITCHEN ORDER TICKET (KOT) ***
            </h4>
            <div className="flex justify-between text-[11px] mt-1 font-bold">
              <span>KOT #: {kot.kotNumber}</span>
              <span>{kot.orderType.toUpperCase()}</span>
            </div>
          </div>

          <div className="text-[11px] space-y-0.5 border-b border-black pb-2">
            {kot.tableNumber && (
              <div className="flex justify-between font-bold text-sm">
                <span>TABLE:</span>
                <span className="text-base">{kot.tableNumber}</span>
              </div>
            )}
            {kot.roomNumber && (
              <div className="flex justify-between font-bold text-sm">
                <span>ROOM #:</span>
                <span className="text-base">{kot.roomNumber}</span>
              </div>
            )}
            {kot.waiterName && (
              <div className="flex justify-between">
                <span>WAITER:</span>
                <span>{kot.waiterName}</span>
              </div>
            )}
            <div className="flex justify-between text-[10px] text-gray-700">
              <span>TIME:</span>
              <span>{new Date(kot.timestamp).toLocaleTimeString()}</span>
            </div>
          </div>

          {/* Items Table */}
          <div className="space-y-1.5 border-b border-black pb-3">
            <div className="flex justify-between font-bold border-b border-dashed border-gray-400 pb-1">
              <span>ITEM & NOTES</span>
              <span className="w-10 text-right">QTY</span>
            </div>
            {kot.items.map((item, idx) => (
              <div key={idx} className="print-row flex justify-between items-start text-xs pt-0.5">
                <div className="flex-1 pe-2">
                  <span className="font-bold block">{item.name}</span>
                  {item.nameUrdu && item.nameUrdu.trim().toLowerCase() !== item.name.trim().toLowerCase() && (
                    <span className="text-[10px] block">{item.nameUrdu}</span>
                  )}
                  {item.variant && <span className="text-[10px] text-gray-600 block">[{item.variant}]</span>}
                  {item.portion && item.portion !== 'single' && <span className="text-[10px] font-black text-red-600 block">PORTION: {String(item.portion).toUpperCase()}</span>}
                  {item.notes && <span className="text-[10px] font-bold text-red-600 block">★ {item.notes}</span>}
                </div>
                <span className="kot-qty-print w-10 text-right font-black text-base">{item.qty}</span>
              </div>
            ))}
          </div>

          <div className="print-keep flex justify-between font-bold text-[11px] pt-1">
            <span>TOTAL ITEMS:</span>
            <span>{kot.items.reduce((sum, i) => sum + i.qty, 0)}</span>
          </div>
          <div className="text-center text-[10px] pt-1">
            <span>--- CHEF COPY ---</span>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex gap-2 pt-2 no-print">
          <button
            onClick={handlePrint}
            className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-black font-bold text-xs shadow-md cursor-pointer transition-all active:scale-95"
          >
            <Printer className="h-4 w-4" />
            {t('Print KOT', 'پرنٹ کریں')}
          </button>
          <button
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 font-bold text-xs cursor-pointer transition-colors"
          >
            {t('Close', 'بند کریں')}
          </button>
        </div>
      </div>
    </div>
  );
};
