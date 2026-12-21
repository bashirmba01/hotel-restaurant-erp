import React, { useState, useEffect, useMemo } from 'react';
import { RestaurantOrder, OrderStatus, KotTicket, KitchenStation } from '../../types';
import { dataService } from '../../services/dataService';
import { useLanguage } from '../../context/LanguageContext';
import { KotModal } from '../restaurant/KotModal';
import { buildOrderReadyParams, buildOrderReadyText, resolveWaAutoSend } from '../../utils/whatsappCloud';
import {
  ChefHat,
  Clock,
  CheckCircle2,
  AlertCircle,
  Bell,
  Volume2,
  VolumeX,
  Printer,
  Sparkles,
  UtensilsCrossed,
  Flame,
  ArrowRight,
  RotateCcw,
  Bike,
  ShoppingBag,
  Building2,
  UserCheck,
  MapPin,
  X,
  Check
} from 'lucide-react';

const elapsedStrFor = (now: number, startedAt?: string, fallbackTimestamp?: string) => {
  const ref = startedAt ? new Date(startedAt).getTime() : (fallbackTimestamp ? new Date(fallbackTimestamp).getTime() : now);
  const diffSecs = Math.max(0, Math.floor((now - ref) / 1000));
  const mins = Math.floor(diffSecs / 60);
  const secs = diffSecs % 60;
  if (mins >= 1440) {
      const days = Math.floor(mins / 1440);
      const remHours = Math.floor((mins % 1440) / 60);
      return `${days}d ${remHours}h`;
    }
  if (mins >= 60) {
      const hours = Math.floor(mins / 60);
      const remMins = mins % 60;
      return `${hours}h ${remMins}m`;
    }
  return `${mins}m ${secs < 10 ? '0' : ''}${secs}s`;
  };

const timerColorFor = (now: number, startedAt?: string, fallbackTimestamp?: string) => {
  const ref = startedAt ? new Date(startedAt).getTime() : (fallbackTimestamp ? new Date(fallbackTimestamp).getTime() : now);
  const mins = Math.floor((now - ref) / 60000);
  if (mins < 15) return 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30';
  if (mins < 25) return 'text-amber-400 bg-amber-500/10 border-amber-500/30';
  return 'text-rose-400 bg-rose-500/15 border-rose-500/40 animate-pulse';
  };


/** Self-ticking elapsed chip: only this chip re-renders every 5s, the
 *  ticket card around it stays memoized. */
const ElapsedChip: React.FC<{ startedAt?: string; fallbackTimestamp?: string }> = ({ startedAt, fallbackTimestamp }) => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 5000);
  return () => clearInterval(id);
  }, []);
  return (
    <span className={`elapsed-chip text-[11px] font-mono font-bold px-2 py-0.5 rounded-lg border flex items-center gap-1 ${timerColorFor(now, startedAt, fallbackTimestamp)}`}>
      <Clock className="h-3 w-3" />
      {elapsedStrFor(now, startedAt, fallbackTimestamp)}
    </span>
  );
};

const isOverdue = (startedAt?: string, fallbackTimestamp?: string) => {
  const ref = startedAt ? new Date(startedAt).getTime() : (fallbackTimestamp ? new Date(fallbackTimestamp).getTime() : Date.now());
  return Date.now() - ref >= 25 * 60000;
};
interface KdsOrderCardProps {
  order: RestaurantOrder;
  currentColumn: 'new' | 'preparing' | 'ready' | 'served';
  selectedStation: KitchenStation | 'all';
  checkedItems: Record<string, boolean>;
  isEn: boolean;
  t: (en: string, ur: string) => string;
  onToggleItem: (itemId: string) => void;
  onUpdateStatus: (orderId: string, next: OrderStatus) => void;
  onReprint: (order: RestaurantOrder) => void;
  onSettle: (order: RestaurantOrder) => void;
}

const KdsOrderCard = React.memo<KdsOrderCardProps>(({
  order, currentColumn, selectedStation, checkedItems, isEn, t,
  onToggleItem, onUpdateStatus, onReprint, onSettle,
}) => {

  return (
      <div
        className={`cv-auto-kds kot-card-enter p-4 rounded-2xl glass-card neon-card border border-stone-800 shadow-xl space-y-3 relative overflow-hidden transition-all duration-300 hover:border-amber-500/50 hover:-translate-y-0.5 ${currentColumn !== 'served' && isOverdue(order.prepStartedAt, order.timestamp) ? 'kds-overdue' : ''}`}
      >
        {/* Header: Table / Destination & Timer */}
        <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-stone-800">
          <div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs font-mono font-black px-2 py-0.5 rounded-lg bg-stone-800 text-stone-300 border border-stone-700">
                #{order.orderNumber}
              </span>
              <span className="text-xs font-mono font-bold text-amber-400">
                KOT #{order.kotNumber}
              </span>
            </div>

            <div className="flex items-center gap-1 mt-1 text-sm font-black text-white">
              {order.orderType === 'dine_in' && (
                <>
                  <UtensilsCrossed className="h-4 w-4 text-amber-400" />
                  <span>{t('Table', 'ٹیبل')} {order.tableNumber || 'N/A'}</span>
                </>
              )}
              {order.orderType === 'room_service' && (
                <>
                  <Building2 className="h-4 w-4 text-cyan-400" />
                  <span>{t('Room', 'کمرہ')} {order.roomNumber}</span>
                </>
              )}
              {order.orderType === 'takeaway' && (
                <>
                  <ShoppingBag className="h-4 w-4 text-emerald-400" />
                  <span>{t('Takeaway', 'ٹیک اوے')}</span>
                </>
              )}
              {order.orderType === 'delivery' && (
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5 text-purple-400 font-bold text-xs">
                    <Bike className="h-4 w-4" />
                    <span>{t('Home Delivery', 'ہوم ڈلیوری')}</span>
                  </div>
                  {order.customerName && (
                    <div className="text-[11px] text-stone-200 font-bold">
                      {order.customerName} {order.customerPhone ? `(${order.customerPhone})` : ''}
                    </div>
                  )}
                  {order.deliveryAddress && (
                    <div className="text-[10px] text-stone-400 truncate max-w-[200px]" title={order.deliveryAddress}>
                      🏠 {order.deliveryAddress}
                    </div>
                  )}
                  {order.riderName && (
                    <div className="text-[10px] text-amber-400 font-bold">
                      🚴 Rider: {order.riderName}
                    </div>
                  )}
                  {order.deliveryLocationUrl && (
                    <a
                      href={order.deliveryLocationUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-[10px] font-bold hover:bg-emerald-500/30"
                    >
                      <MapPin className="h-3 w-3" />
                      <span>Maps Pin ↗</span>
                    </a>
                  )}
                </div>
              )}
            </div>
            {order.waiterName && order.orderType !== 'delivery' && (
              <p className="text-[11px] text-stone-400 flex items-center gap-1 mt-0.5 whitespace-nowrap truncate max-w-[200px]">
                <UserCheck className="h-3 w-3 text-stone-500 shrink-0" />
                <span className="truncate">{order.waiterName}</span>
              </p>
            )}
          </div>

          <div className="flex flex-col items-end gap-1">
            <ElapsedChip startedAt={order.prepStartedAt} fallbackTimestamp={order.timestamp} />
            <button
              onClick={() => onReprint(order)}
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-400 hover:text-white transition-colors cursor-pointer"
              title={t('Reprint KOT', 'کے او ٹی دوبارہ پرنٹ کریں')}
            >
              <Printer className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Dishes List with Click-to-Done Checklist */}
        <div className="space-y-1.5 max-h-48 overflow-y-auto pe-1 custom-scrollbar">
          {(selectedStation === 'all' ? order.items : order.items.filter(it => dataService.getDishStation(it.menuItem) === selectedStation)).map((item, idx) => {
            const itemKey = `${order.id}_${item.id || idx}`;
            // Round 15 (D13): served orders show every item struck through,
            // consistently — not only items manually ticked earlier.
            const isDone = !!checkedItems[itemKey] || currentColumn === 'served' || order.status === 'served';

            return (
              <div
                key={idx}
                onClick={() => onToggleItem(itemKey)}
                className={`min-h-[48px] p-2.5 rounded-xl border flex items-start justify-between gap-2 cursor-pointer transition-all ${
                  isDone
                    ? 'bg-emerald-950/20 border-emerald-500/30 opacity-60'
                    : 'bg-stone-900/90 border-stone-800/80 hover:border-amber-500/30'
                }`}
                title={isEn ? "Click to mark item prepared" : "آئٹم تیار نشان زد کرنے کے لیے کلک کریں"}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className={`text-xs font-black leading-tight ${isDone ? 'line-through text-stone-400' : 'text-white'}`}>
                      {isEn ? item.menuItem.name : item.menuItem.nameUrdu}
                    </span>
                    {isDone && <Check className="h-3.5 w-3.5 text-emerald-400 shrink-0" />}
                    {item.portionSelected && (
                      <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-400 font-bold uppercase">
                        {item.portionSelected}
                      </span>
                    )}
                  </div>
                  {item.selectedVariant && (
                    <span className="text-[10px] text-stone-400 block font-mono">
                      [{item.selectedVariant.name}]
                    </span>
                  )}
                  {item.selectedModifiers && item.selectedModifiers.length > 0 && (
                    <span className="text-[11px] text-amber-700 dark:text-amber-400 block">
                      + {item.selectedModifiers.map(m => m.name).join(', ')}
                    </span>
                  )}
                  {item.specialNotes && (
                    <span className="text-[11px] text-rose-400 font-bold block">
                      ★ {item.specialNotes}
                    </span>
                  )}
                </div>
                <span className={`h-6 w-6 rounded-lg font-mono font-black text-xs flex items-center justify-center shrink-0 border ${
                  isDone
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                    : 'bg-amber-500/20 text-amber-400 border-amber-500/30'
                }`}>
                  x{item.qty}
                </span>
              </div>
            );
          })}
        </div>

        {/* Workflow Action Buttons */}
        <div className="pt-2 border-t border-stone-800">
          {currentColumn === 'new' && (
            <button
              onClick={() => onUpdateStatus(order.id, 'preparing')}
              className="w-full min-h-[48px] py-2.5 rounded-xl bg-gradient-to-r from-orange-600 to-amber-600 hover:from-orange-500 hover:to-amber-500 text-white font-black text-xs shadow-md transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-1.5"
            >
              <Flame className="h-4 w-4" />
              {t('Start Cooking (شروع کریں)', 'کھانا پکانا شروع کریں')}
            </button>
          )}

          {currentColumn === 'preparing' && (
            <button
              onClick={() => onUpdateStatus(order.id, 'ready')}
              className="w-full min-h-[48px] py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-xs shadow-md shadow-emerald-600/30 transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-1.5"
            >
              <Bell className="h-4 w-4" />
              {t('Food is Ready! (تیار ہے)', 'کھانا تیار ہے — ویٹر کو مطلع کریں')}
            </button>
          )}

          {currentColumn === 'ready' && (
            <button
              onClick={() => onUpdateStatus(order.id, 'served')}
              className="w-full min-h-[48px] py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-black text-xs shadow-md transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-1.5"
            >
              <CheckCircle2 className="h-4 w-4" />
              {order.orderType === 'delivery'
                ? t('Dispatch with Rider (روانہ کریں)', 'ڈلیوری رائڈر کے ساتھ روانہ کریں')
                : t('Mark Served to Table (پیش کیا)', 'ٹیبل پر پیش کر دیا گیا')}
            </button>
          )}

          {currentColumn === 'served' && (
            <div className="flex items-center justify-between text-xs text-stone-400">
              <span className="text-emerald-400 font-bold flex items-center gap-1">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {t('Served', 'پیش شدہ')}
              </span>
              {!order.settledAt && order.paymentStatus === 'pending' && (
                <button
                  onClick={() => onSettle(order)}
                  className="min-h-[40px] px-2.5 rounded-lg bg-emerald-600 text-white text-[11px] font-bold cursor-pointer"
                >
                  {t('Settle', 'وصولی')}
                </button>
              )}
              {!order.settledAt && (
                <button
                  onClick={() => onUpdateStatus(order.id, 'preparing')}
                  className="min-h-[40px] px-2 text-[11px] text-stone-500 dark:text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" /> {t('Reopen', 'دوبارہ کھولیں')}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }, (prev, next) => {
  if (prev.order !== next.order || prev.currentColumn !== next.currentColumn ||
      prev.selectedStation !== next.selectedStation || prev.isEn !== next.isEn) return false;
  // Re-render only when THIS ticket's checklist flags changed.
  return next.order.items.every((item, idx) => {
    const key = `${next.order.id}_${item.id || idx}`;
  return !!prev.checkedItems[key] === !!next.checkedItems[key];
  });
});



export const KitchenKdsView: React.FC = () => {
  const { isEn, t } = useLanguage();
  const [orders, setOrders] = useState<RestaurantOrder[]>(() => dataService.getOrders());
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [activeKot, setActiveKot] = useState<KotTicket | null>(null);
  const [readyToast, setReadyToast] = useState<string | null>(null);

  // Live sync without render churn: only replace state when the order
  // signature actually changed (the old 4s blind setOrders re-rendered
  // every ticket card even when nothing moved). Data events give instant
  // updates; the interval is just a safety net.
  const ordersSigRef = React.useRef('');
  const ordersSignature = (list: RestaurantOrder[]) =>
    list.map(o => {
      const stations = o.stationDone ? Object.keys(o.stationDone).filter(k => o.stationDone?.[k]).sort().join(',') : '';
      return `${o.id}:${o.status}:${o.items.length}:${o.settledAt ?? ''}:${o.paymentStatus ?? ''}:${stations}`;
    }).join('|');
  useEffect(() => {
    const syncOrders = () => {
      const fresh = dataService.getOrders();
      const sig = ordersSignature(fresh);
      if (sig !== ordersSigRef.current) {
        ordersSigRef.current = sig;
        setOrders(fresh);
      }
    };
    ordersSigRef.current = ordersSignature(dataService.getOrders());
    window.addEventListener('restaurant_db_ready', syncOrders);
    window.addEventListener('restaurant_data_updated', syncOrders);
    // Cross-tab: another tab's writes land in shared IndexedDB, not in
    // this tab's in-memory cache — re-read IDB (storage pings make this
    // instant; the 3s poll is the safety net) so a KOT created at POS
    // appears here with chime + toast, no manual reload needed.
    const timer = setInterval(() => {
      void dataService.refreshFromIdb(['orders', 'kots']).then(syncOrders);
    }, 3000);
    return () => {
      window.removeEventListener('restaurant_db_ready', syncOrders);
      window.removeEventListener('restaurant_data_updated', syncOrders);
      clearInterval(timer);
    };
  }, []);

  const playChime = () => {
    if (!soundEnabled) return;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.35);
      osc.start();
      osc.stop(ctx.currentTime + 0.35);
    } catch {}
  };

  const handleUpdateStatus = (orderId: string, nextStatus: OrderStatus) => {
    playChime();
    const order = orders.find(o => o.id === orderId);
    // Station-filtered advance completes only that station's items; the
    // order becomes Ready when every station is done.
    if (nextStatus === 'ready' && selectedStation !== 'all' && order) {
      const stations = [...new Set(order.items.map(it => dataService.getDishStation(it.menuItem)))];
      const done = { ...(order.stationDone || {}), [selectedStation]: true };
      dataService.saveOrder({ ...order, stationDone: done });
      if (!stations.every(st => done[st])) {
        setReadyToast(`${selectedStation.toUpperCase()} done — waiting for other stations`);
        setTimeout(() => setReadyToast(null), 3500);
        setOrders(dataService.getOrders());
        return;
      }
    }
    const res = dataService.updateOrderStatus(orderId, nextStatus);
    if (res && nextStatus === 'ready') {
      setReadyToast(`Order #${res.orderNumber} is READY`);
      setTimeout(() => setReadyToast(null), 4000);
      // Order-ready WhatsApp: only on a real transition INTO ready
      // (station-partial completion returns earlier and never reaches
      // here), only behind the per-event auto toggle (default OFF).
      const waSettings = dataService.getSettings();
      if (order && order.status !== 'ready' && res.customerPhone && resolveWaAutoSend(waSettings, 'order_ready')) {
        void dataService.sendWhatsAppMessage(
          res.customerPhone,
          buildOrderReadyText(res, waSettings),
          'order_ready',
          { templateParams: buildOrderReadyParams(res, waSettings) },
        ).then(waRes => {
          setReadyToast(waRes.ok
            ? `Order #${res.orderNumber} is READY · WhatsApp sent ✓`
            : `Order #${res.orderNumber} is READY · WhatsApp failed: ${waRes.error || ''}`);
          setTimeout(() => setReadyToast(null), 5000);
        });
      }
    }
    setOrders(dataService.getOrders());
  };

  const handleSettleServed = (order: RestaurantOrder) => {
    const method = order.orderType === 'room_service' ? 'room_folio' : 'cash';
    const settled = dataService.settleOrder(order.id, method as any);
    if (settled) {
      setReadyToast(`Order #${order.orderNumber} settled (${method === 'room_folio' ? 'Room Folio' : 'Cash'})`);
    } else {
      setReadyToast(`Order #${order.orderNumber} could not settle — check room guest / status`);
    }
    setTimeout(() => setReadyToast(null), 4000);
    setOrders(dataService.getOrders());
  };

  const handleReprintKot = (order: RestaurantOrder) => {
    const kots = dataService.getKots().filter(k => k.orderId === order.id);
    // Reprint the FULL order (all KOT batches combined), never just the
    // latest incremental batch.
    const existing = kots.length > 0 ? {
      ...kots[0],
      kotNumber: order.kotNumber,
      items: order.items.map(i => ({
        name: i.menuItem.name,
        nameUrdu: i.menuItem.nameUrdu,
        qty: i.qty,
        portion: i.portionSelected,
        variant: i.selectedVariant?.name,
        notes: [
          i.portionSelected ? `Portion: ${i.portionSelected.toUpperCase()}` : '',
          ...(i.selectedModifiers || []).map(m => m.name),
          i.specialNotes || ''
        ].filter(Boolean).join(', ')
      }))
    } : undefined;
    if (existing) {
      setActiveKot(existing);
    } else {
      const tempKot: KotTicket = {
        id: `kot_${Date.now()}`,
        kotNumber: order.kotNumber,
        orderId: order.id,
        orderType: order.orderType,
        tableNumber: order.tableNumber,
        roomNumber: order.roomNumber,
        waiterName: order.waiterName,
        timestamp: order.timestamp,
        items: order.items.map(i => ({
          name: i.menuItem.name,
          nameUrdu: i.menuItem.nameUrdu,
          qty: i.qty,
          portion: i.portionSelected,
          variant: i.selectedVariant?.name,
          notes: i.specialNotes
        }))
      };
      setActiveKot(tempKot);
    }
  };

  // New-KOT alert: chime + toast the moment a fresh ticket lands, so the
  // kitchen never has to stare at the board waiting for work.
  const knownNewIdsRef = React.useRef<Set<string> | null>(null);
  useEffect(() => {
    const fresh = orders.filter(o => o.status === 'booked' || o.status === 'kot_printed');
    if (knownNewIdsRef.current === null) {
      knownNewIdsRef.current = new Set(fresh.map(o => o.id));
      return;
    }
    const arrived = fresh.filter(o => !knownNewIdsRef.current!.has(o.id));
    if (arrived.length > 0) {
      arrived.forEach(o => knownNewIdsRef.current!.add(o.id));
      playChime();
      const first = arrived[0];
      setReadyToast(
        arrived.length === 1
          ? `${t('New KOT', 'نیا KOT')} #${first.kotNumber}${first.tableNumber ? ` · ${t('Table', 'ٹیبل')} ${first.tableNumber}` : ''}`
          : `${arrived.length} ${t('new KOTs arrived', 'نئے KOT آئے ہیں')}`,
      );
      window.setTimeout(() => setReadyToast(null), 6000);
    }
  }, [orders]);

  // Waiter, Order Type & Kitchen Station Filters
  const [selectedFilterWaiter, setSelectedFilterWaiter] = useState<string>('all');
  const [selectedOrderType, setSelectedOrderType] = useState<string>('all');
  const [selectedStation, setSelectedStation] = useState<KitchenStation | 'all'>('all');
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({});

  // Group active orders by waiter / counter
  const waiterCounts = useMemo(() => {
    const active = orders.filter(o => o.status !== 'completed' && o.status !== 'cancelled');
    const map: Record<string, { id: string; name: string; count: number }> = {};
    active.forEach(o => {
      const id = o.waiterId || (o.waiterName ? o.waiterName.replace(/[^a-zA-Z0-9]/g, '_') : 'counter');
      const name = o.waiterName ? o.waiterName.split('(')[0].trim() : 'Counter';
      if (!map[id]) {
        map[id] = { id, name, count: 0 };
      }
      map[id].count++;
    });
    return Object.values(map);
  }, [orders]);

  // Filtered orders list
  const filteredOrders = useMemo(() => {
    return orders.filter(o => {
      if (selectedFilterWaiter !== 'all') {
        const matchesWaiter = 
          o.waiterId === selectedFilterWaiter || 
          (o.waiterName && o.waiterName.includes(selectedFilterWaiter)) ||
          (!o.waiterId && selectedFilterWaiter === 'counter');
        if (!matchesWaiter) return false;
      }
      if (selectedOrderType !== 'all') {
        if (o.orderType !== selectedOrderType) return false;
      }
      if (selectedStation !== 'all') {
        const hasStationItem = o.items.some(it => dataService.getDishStation(it.menuItem) === selectedStation);
        if (!hasStationItem) return false;
      }
      return true;
    });
  }, [orders, selectedFilterWaiter, selectedOrderType, selectedStation]);

  // All-Day Batch Prep Aggregator (Toast / Petpooja standard: total qty per dish across New + Preparing)
  const allDayCounts = useMemo(() => {
    const map: Record<string, { name: string; qty: number; station: KitchenStation }> = {};
    filteredOrders
      .filter(o => o.status === 'booked' || o.status === 'kot_printed' || o.status === 'preparing')
      .forEach(o => {
        o.items.forEach(it => {
          const st = dataService.getDishStation(it.menuItem);
          if (selectedStation !== 'all' && st !== selectedStation) return;
          const label = it.selectedVariant ? `${it.menuItem.name} (${it.selectedVariant.name})` : it.menuItem.name;
          if (!map[label]) map[label] = { name: label, qty: 0, station: st };
          map[label].qty += it.qty;
        });
      });
    return Object.values(map).sort((a, b) => b.qty - a.qty).slice(0, 10);
  }, [filteredOrders, selectedStation]);

  // Pipeline categorization (memoized: columns recompute only when the
  // filtered list changes, not on every chip tick or toast render)
  const { newOrders, preparingOrders, readyOrders, servedOrders } = useMemo(() => {
    // Local calendar day (not UTC): a completed order belongs to the day
    // it was served locally, so late-evening orders don't vanish early.
    const localDay = (iso: string) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
    const todayPrefix = localDay(new Date().toISOString());
    return {
      newOrders: filteredOrders.filter(o => o.status === 'booked' || o.status === 'kot_printed'),
      preparingOrders: filteredOrders.filter(o => o.status === 'preparing'),
      readyOrders: filteredOrders.filter(o => o.status === 'ready'),
      servedOrders: filteredOrders.filter(o => o.status === 'served' || (o.status === 'completed' && localDay(o.servedAt || o.timestamp) === todayPrefix)),
    };
  }, [filteredOrders]);

  const toggleItemChecked = (itemId: string) => {
    setCheckedItems(prev => ({ ...prev, [itemId]: !prev[itemId] }));
  };


  const renderOrderCard = (order: RestaurantOrder, currentColumn: 'new' | 'preparing' | 'ready' | 'served') => (
    <KdsOrderCard
      key={`${order.id}-${currentColumn}`}
      order={order}
      currentColumn={currentColumn}
      selectedStation={selectedStation}
      checkedItems={checkedItems}
      isEn={isEn}
      t={t}
      onToggleItem={toggleItemChecked}
      onUpdateStatus={handleUpdateStatus}
      onReprint={handleReprintKot}
      onSettle={handleSettleServed}
    />
  );

  return (
    <div className="space-y-4 w-full">
      {/* Header & KDS Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-3xl glass-card border border-amber-500/30 shadow-xl">
        <div>
          <h2 className="text-lg sm:text-xl font-black text-white flex items-center gap-2.5">
            <ChefHat className="h-6 w-6 text-amber-500" />
            {t('Live Kitchen Display System (KDS)', 'باورچی خانہ لائیو آرڈر مانیٹر (KDS)')}
          </h2>
          <p className="text-xs text-stone-400 mt-0.5">
            {t('Real-time order pipeline from order booking to cooking, plating & table delivery', 'آرڈر کی بکنگ سے لے کر تیاری، تیار ہونے اور ٹیبل تک پہنچنے کا مکمل لائیو ٹریکر')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setSoundEnabled(!soundEnabled)}
            className={`min-h-[44px] px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer border ${
              soundEnabled
                ? 'bg-amber-500/15 border-amber-500/30 text-amber-400'
                : 'bg-stone-900 border-stone-800 text-stone-400'
            }`}
          >
            {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            <span>{soundEnabled ? t('Chime ON', 'گھنٹی آن') : t('Muted', 'آواز بند')}</span>
          </button>

          <div className="flex items-center gap-2 text-xs font-mono font-bold">
            <span className="px-2.5 py-1 rounded-xl bg-amber-500/15 text-amber-400 border border-amber-500/30">
              {newOrders.length + preparingOrders.length + readyOrders.length} {t('Active Orders', 'فعال آرڈرز')}
            </span>
          </div>
        </div>
      </div>

      {/* Ready Alert Toast */}
      {readyToast && (
        <div role="status" className="fixed top-20 end-4 z-[200] w-[calc(100%-2rem)] max-w-md p-3.5 rounded-2xl bg-emerald-950 border border-emerald-500/50 text-emerald-300 text-xs font-bold flex items-center justify-between gap-2 shadow-2xl animate-in fade-in">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-emerald-400 animate-bounce" />
            <span>{readyToast}</span>
          </div>
          <button onClick={() => setReadyToast(null)} className="text-emerald-400 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Waiter & Order Origin Dispatch Summary Bar */}
      <div className="p-3 rounded-2xl bg-stone-900/90 border border-stone-800 flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-inner">
        {/* Waiter Selector Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 custom-scrollbar">
          <span className="text-[11px] text-stone-400 font-bold shrink-0 flex items-center gap-1 me-1">
            <UserCheck className="h-3.5 w-3.5 text-amber-400" />
            <span>{t('By Staff / Waiter:', 'ویٹر کے لحاظ سے:')}</span>
          </span>

          <button
            onClick={() => setSelectedFilterWaiter('all')}
            className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0 border ${
              selectedFilterWaiter === 'all'
                ? 'bg-gradient-to-r from-amber-400 to-lime-300 text-stone-950 border-transparent font-black shadow-md shadow-amber-500/20'
                : 'bg-stone-800 hover:bg-stone-700 text-stone-300 border-stone-700'
            }`}
          >
            {t('All Staff', 'تمام اسٹاف')} ({orders.filter(o => o.status !== 'completed' && o.status !== 'cancelled').length})
          </button>

          {waiterCounts.map(w => (
            <button
              key={w.id}
              onClick={() => setSelectedFilterWaiter(w.id)}
              className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0 border flex items-center gap-1.5 ${
                selectedFilterWaiter === w.id
                  ? 'bg-gradient-to-r from-amber-400 to-lime-300 text-stone-950 border-transparent font-black shadow-md shadow-amber-500/20'
                  : 'bg-stone-800 hover:bg-stone-700 text-stone-300 border-stone-700'
              }`}
            >
              <span>{w.name}</span>
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono font-black ${
                selectedFilterWaiter === w.id ? 'bg-black text-amber-300' : 'bg-stone-950 text-amber-400'
              }`}>
                {w.count}
              </span>
            </button>
          ))}
        </div>

        {/* Order Type Filter */}
        <div className="flex items-center gap-1.5 max-w-full overflow-x-auto custom-scrollbar self-stretch md:self-auto">
          {(['all', 'dine_in', 'delivery', 'takeaway', 'room_service'] as const).map(type => (
            <button
              key={type}
              onClick={() => setSelectedOrderType(type)}
              className={`min-h-[40px] px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer capitalize shrink-0 ${
                selectedOrderType === type
                  ? 'bg-gradient-to-r from-amber-400 to-lime-300 text-stone-950 font-black shadow-sm'
                  : 'text-stone-400 hover:text-white'
              }`}
            >
              {type === 'all' ? t('All', 'سب') :
               type === 'dine_in' ? t('Dine-In', 'ڈائن ان') :
               type === 'delivery' ? t('Delivery', 'ڈلیوری') :
               type === 'takeaway' ? t('Takeaway', 'ٹیک اوے') : t('Room', 'روم')}
            </button>
          ))}
        </div>
      </div>

      {/* Kitchen Station Routing Bar + All-Day Batch Summary */}
      <div className="flex flex-col lg:flex-row gap-3">
        <div className="p-2.5 rounded-2xl bg-stone-900/90 border border-stone-800 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <span className="text-[11px] text-amber-400 font-black px-1.5 shrink-0">{t('Station:', 'اسٹیشن:')}</span>
          {([
            { id: 'all', label: t('All Stations', 'تمام کچن') },
            { id: 'bbq', label: '🔥 BBQ & Grill' },
            { id: 'kitchen', label: '🍲 Hot Kitchen' },
            { id: 'fastfood', label: '🍔 Fast Food' },
            { id: 'bar', label: '🥤 Cold Bar' },
            { id: 'bakery', label: '🍨 Desserts' },
          ] as const).map(st => (
            <button
              key={st.id}
              onClick={() => setSelectedStation(st.id)}
              className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 cursor-pointer border transition-colors ${
                selectedStation === st.id
                  ? 'bg-gradient-to-r from-amber-400 to-lime-300 text-stone-950 border-transparent font-black shadow-md shadow-amber-500/20'
                  : 'bg-stone-950 text-stone-300 border-stone-800 hover:border-amber-500/40'
              }`}
            >
              {st.label}
            </button>
          ))}
        </div>

        {allDayCounts.length > 0 && (
          <div className="flex-1 p-2.5 rounded-2xl bg-stone-900/90 border border-emerald-500/20 flex items-center gap-2 overflow-x-auto no-scrollbar">
            <span className="text-[11px] font-black text-emerald-400 shrink-0 px-1.5">{t('All-Day Prep:', 'مجموعی تیاری:')}</span>
            {allDayCounts.map((c, idx) => (
              <span key={idx} className="px-2.5 py-1 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs font-bold text-white whitespace-nowrap shrink-0">
                <strong className="text-emerald-300 font-mono me-1">{c.qty}x</strong>{c.name}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* 4-Stage Kanban Pipeline */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
        {/* Column 1: New Orders (Booked / KOT Generated) */}
        <div className="kot-column space-y-3 p-3.5 rounded-3xl bg-stone-900/60 border border-amber-500/30 min-h-0 xl:min-h-[500px] shadow-[inset_0_1px_0_rgba(245,158,11,0.15)]">
          <div className="flex items-center justify-between pb-2 border-b border-stone-800">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-500 animate-ping" />
              <h3 className="font-black text-sm text-white">
                {t('1. New Orders (KOT)', '1. نئے آرڈرز (KOT)')}
              </h3>
            </div>
            <span className="text-xs font-mono font-black px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-400">
              {newOrders.length}
            </span>
          </div>

          <div className="space-y-3">
            {newOrders.length === 0 ? (
              <div className="empty-state text-stone-500 dark:text-stone-300 text-xs font-semibold">
                <ChefHat className="h-8 w-8 mx-auto mb-2 opacity-40" />
                {t('No new orders waiting', 'کوئی نیا آرڈر نہیں')}
              </div>
            ) : (
              newOrders.map(o => renderOrderCard(o, 'new'))
            )}
          </div>
        </div>

        {/* Column 2: In Kitchen / Preparing */}
        <div className="kot-column space-y-3 p-3.5 rounded-3xl bg-stone-900/60 border border-orange-500/30 min-h-0 xl:min-h-[500px] shadow-[inset_0_1px_0_rgba(249,115,22,0.15)]">
          <div className="flex items-center justify-between pb-2 border-b border-stone-800">
            <div className="flex items-center gap-2">
              <Flame className="h-4 w-4 text-orange-400 animate-bounce" />
              <h3 className="font-black text-sm text-white">
                {t('2. Cooking (تیاری جاری)', '2. تیاری جاری (کوکنگ)')}
              </h3>
            </div>
            <span className="text-xs font-mono font-black px-2 py-0.5 rounded-full bg-orange-500/20 text-orange-400">
              {preparingOrders.length}
            </span>
          </div>

          <div className="space-y-3">
            {preparingOrders.length === 0 ? (
              <div className="empty-state text-stone-500 dark:text-stone-300 text-xs font-semibold">
                <Flame className="h-8 w-8 mx-auto mb-2 opacity-40" />
                {t('No food currently cooking', 'کوئی کھانا زیرِ تیاری نہیں')}
              </div>
            ) : (
              preparingOrders.map(o => renderOrderCard(o, 'preparing'))
            )}
          </div>
        </div>

        {/* Column 3: Ready for Serving */}
        <div className="kot-column space-y-3 p-3.5 rounded-3xl bg-stone-900/60 border border-emerald-500/30 min-h-0 xl:min-h-[500px] shadow-[inset_0_1px_0_rgba(16,185,129,0.15)]">
          <div className="flex items-center justify-between pb-2 border-b border-stone-800">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-emerald-400 animate-pulse" />
              <h3 className="font-black text-sm text-white">
                {t('3. Ready to Serve (تیار ہے)', '3. پیش کرنے کے لیے تیار')}
              </h3>
            </div>
            <span className="text-xs font-mono font-black px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400">
              {readyOrders.length}
            </span>
          </div>

          <div className="space-y-3">
            {readyOrders.length === 0 ? (
              <div className="empty-state text-stone-500 dark:text-stone-300 text-xs font-semibold">
                <Bell className="h-8 w-8 mx-auto mb-2 opacity-40" />
                {t('No plated dishes waiting', 'کوئی تیار کھانا منتظر نہیں')}
              </div>
            ) : (
              readyOrders.map(o => renderOrderCard(o, 'ready'))
            )}
          </div>
        </div>

        {/* Column 4: Served / Completed */}
        <div className="kot-column space-y-3 p-3.5 rounded-3xl bg-stone-900/60 border border-blue-500/30 min-h-0 xl:min-h-[500px] shadow-[inset_0_1px_0_rgba(59,130,246,0.15)]">
          <div className="flex items-center justify-between pb-2 border-b border-stone-800">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-blue-400" />
              <h3 className="font-black text-sm text-white">
                {t('4. Served to Table', '4. ٹیبل پر پیش شدہ')}
              </h3>
            </div>
            <span className="text-xs font-mono font-black px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-400">
              {servedOrders.length}
            </span>
          </div>

          <div className="space-y-3">
            {servedOrders.length === 0 ? (
              <div className="empty-state text-stone-500 dark:text-stone-300 text-xs font-semibold">
                <UtensilsCrossed className="h-8 w-8 mx-auto mb-2 opacity-40" />
                {t('No served orders yet', 'ابھی تک کوئی آرڈر پیش نہیں ہوا')}
              </div>
            ) : (
              servedOrders.map(o => renderOrderCard(o, 'served'))
            )}
          </div>
        </div>
      </div>

      {/* KOT Modal if reprint requested */}
      <KotModal kot={activeKot} onClose={() => setActiveKot(null)} />
    </div>
  );
};
