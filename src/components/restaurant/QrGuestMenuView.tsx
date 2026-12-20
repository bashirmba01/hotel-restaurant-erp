import React, { useState, useEffect, useMemo } from 'react';
import { MenuItem, MenuCategory, CartItem, MenuItemVariant, MenuItemModifier, HotelRestaurantSettings } from '../../types';
import { dataService } from '../../services/dataService';
import { formatMoney } from '../../utils/money';
import { computeBill, computeSubtotal } from '../../utils/billing';
import {
  UtensilsCrossed,
  Search,
  Plus,
  Minus,
  ShoppingBag,
  CheckCircle2,
  X,
  Sparkles,
  Check,
  ChefHat,
  Phone,
  User,
  Flame,
} from 'lucide-react';

interface QrGuestMenuViewProps {
  tableNumber: string;
  onExitQrMode?: () => void;
}

export const QrGuestMenuView: React.FC<QrGuestMenuViewProps> = ({ tableNumber, onExitQrMode }) => {
  const [settings, setSettings] = useState<HotelRestaurantSettings>(() => dataService.getSettings());
  const [categories, setCategories] = useState<MenuCategory[]>(() => dataService.getCategories());
  const [menuItems, setMenuItems] = useState<MenuItem[]>(() => dataService.getMenuItems().filter(m => m.isAvailable !== false));
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [isUrdu, setIsUrdu] = useState(false);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartDrawerOpen, setCartDrawerOpen] = useState(false);
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [customModalItem, setCustomModalItem] = useState<MenuItem | null>(null);
  const [chosenVariant, setChosenVariant] = useState<MenuItemVariant | undefined>(undefined);
  const [chosenModifiers, setChosenModifiers] = useState<MenuItemModifier[]>([]);
  const [specialNote, setSpecialNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedOrderInfo, setSubmittedOrderInfo] = useState<{ orderNumber: string; kotNumber: number } | null>(null);

  const [submitError, setSubmitError] = useState<string | null>(null);
  const resolveTenant = () => {
    try {
      const qp = new URLSearchParams(window.location.search).get('tenant');
      if (qp) return qp.toLowerCase();
    } catch {}
    return window.location.hostname.toLowerCase();
  };

  useEffect(() => {
    const host = window.location.hostname;
    if (host === 'localhost' || host === '127.0.0.1') return;
    const tenant = resolveTenant();
    fetch(`https://api.mbasofthub.com/api/restaurant/public-menu?tenant=${encodeURIComponent(tenant)}`)
      .then(r => (r.ok ? r.json() : null))
      .then(json => {
        if (!json || !json.ok) return;
        if (Array.isArray(json.menu_items) && json.menu_items.length > 0) {
          setMenuItems(json.menu_items.filter((m: MenuItem) => m.isAvailable !== false));
        }
        if (Array.isArray(json.categories) && json.categories.length > 0) {
          setCategories(json.categories);
        }
        if (json.settings && Object.keys(json.settings).length > 0) {
          setSettings(prev => ({ ...prev, ...json.settings }));
        }
      })
      .catch(() => {});
  }, []);

  const filteredItems = useMemo(() => {
    return menuItems.filter(item => {
      if (activeCategory !== 'all' && item.category !== activeCategory) return false;
      const q = search.trim().toLowerCase();
      if (!q) return true;
      return item.name.toLowerCase().includes(q) || (item.nameUrdu && item.nameUrdu.includes(q));
    });
  }, [menuItems, activeCategory, search]);

  const subtotal = useMemo(() => computeSubtotal(cart), [cart]);

  // Same billing engine as POS (dine-in QR orders carry service charges).
  const bill = computeBill({
    subtotal,
    discount: 0,
    gstRate: settings.gstRate || 0,
    serviceChargeRate: settings.serviceChargeRate || 0,
    serviceApplies: true,
  });
  const taxAmount = bill.taxAmount;
  const serviceCharges = bill.serviceCharges;
  const totalAmount = bill.total;

  const [chosenPortion, setChosenPortion] = useState<'half' | 'full' | undefined>(undefined);
  const handleTapItem = (item: MenuItem) => {
    if (item.portionType === 'half_full' || (item.variants && item.variants.length > 0) || (item.modifiers && item.modifiers.length > 0)) {
      setChosenPortion(item.portionType === 'half_full' ? 'full' : undefined);
      setCustomModalItem(item);
      setChosenVariant(item.variants?.[0]);
      setChosenModifiers([]);
      setSpecialNote('');
    } else {
      setCart(prev => {
        const ex = prev.find(c => c.menuItem.id === item.id && !c.selectedVariant && c.selectedModifiers.length === 0);
        if (ex) return prev.map(c => c === ex ? { ...c, qty: c.qty + 1 } : c);
        return [...prev, { id: `qr_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`, menuItem: item, qty: 1, selectedModifiers: [] }];
      });
    }
  };

  const handleConfirmCustomize = () => {
    if (!customModalItem) return;
    setCart(prev => [
      ...prev,
      {
        id: `qr_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        menuItem: customModalItem,
        qty: 1,
        selectedVariant: chosenVariant,
        portionSelected: chosenPortion,
        selectedModifiers: chosenModifiers,
        specialNotes: specialNote.trim() || undefined,
      },
    ]);
    setCustomModalItem(null);
  };

  const handleSubmitQrOrder = async () => {
    if (cart.length === 0 || submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    const tables = dataService.getTables();
    const matchedTbl = tables.find(t => t.tableNumber.toLowerCase() === tableNumber.toLowerCase() || t.id === tableNumber);

    try {
      // Create locally first so the guest sees the REAL KOT number.
      // Status counter_review: stock/table/KOT only move on counter approval.
      const { order } = dataService.createOrder({
        // 'QR-' marker: createOrder reserves the sequence and prefixes it.
        orderNumber: 'QR-',
        orderType: 'dine_in',
        tableId: matchedTbl?.id,
        tableNumber: matchedTbl?.tableNumber || tableNumber,
        customerName: guestName.trim() || `Table ${tableNumber} Guest`,
        customerPhone: guestPhone.trim() || undefined,
        items: cart,
        subtotal,
        discount: 0,
        taxAmount,
        serviceCharges,
        deliveryFee: 0,
        totalAmount,
        paymentStatus: 'pending',
        status: 'counter_review',
        source: 'qr_guest',
      });
      const orderNumber = order.orderNumber;
      const kotNumber = order.kotNumber;
      const host = window.location.hostname;
      if (host !== 'localhost' && host !== '127.0.0.1') {
        const resp = await fetch(`https://api.mbasofthub.com/api/restaurant/qr-order?tenant=${encodeURIComponent(resolveTenant())}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            orderId: order.id,
            orderNumber,
            kotNumber,
            tableId: matchedTbl?.id,
            tableNumber: matchedTbl?.tableNumber || tableNumber,
            customerName: guestName.trim() || `Table ${tableNumber} Guest`,
            customerPhone: guestPhone.trim() || undefined,
            items: cart,
            subtotal,
            taxAmount,
            serviceCharges,
            totalAmount,
          }),
        });
        const payload = await resp.json().catch(() => null);
        if (!resp.ok || (payload && payload.ok === false)) {
          // Roll the local ghost back — the restaurant never received it.
          dataService.updateOrderStatus(order.id, 'cancelled');
          throw new Error('Order could not reach the restaurant. Please try again or call the waiter.');
        }
      }
      setSubmittedOrderInfo({ orderNumber, kotNumber });
      setCart([]);
      setCartDrawerOpen(false);
    } catch (err: any) {
      setSubmitError(err?.message || 'Order could not be sent. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-stone-950 text-stone-100 pb-28">
      {/* Header */}
      <header className="sticky top-0 z-30 bg-stone-950/90 backdrop-blur-md border-b border-amber-500/30 px-4 py-3">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-10 w-10 rounded-2xl bg-gradient-to-tr from-amber-500 to-orange-600 flex items-center justify-center text-black shadow-lg">
              <UtensilsCrossed className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-black text-sm sm:text-base text-white">
                {isUrdu ? settings.businessNameUrdu : settings.businessName}
              </h1>
              <span className="text-[11px] font-bold text-amber-400">
                📱 Table {tableNumber} • Self-Order QR Menu
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setIsUrdu(u => !u)}
              className="min-h-[44px] px-3 py-1.5 rounded-xl bg-stone-900 border border-stone-700 text-xs font-bold text-amber-300 cursor-pointer"
            >
              {isUrdu ? 'EN' : 'اردو'}
            </button>
            {onExitQrMode && (
              <button
                onClick={onExitQrMode}
                className="min-h-[44px] px-3 py-1.5 rounded-xl bg-stone-800 text-xs font-bold text-stone-300 hover:text-white cursor-pointer"
              >
                Staff Portal
              </button>
            )}
          </div>
        </div>
      </header>

      <div className="max-w-3xl mx-auto px-3 sm:px-4 py-4 space-y-4 pb-28">
        {submittedOrderInfo && (
          <div className="p-4 rounded-3xl bg-emerald-500/15 border border-emerald-500/40 flex items-center gap-3">
            <CheckCircle2 className="h-8 w-8 text-emerald-400 shrink-0" />
            <div className="flex-1">
              <h3 className="font-black text-sm text-emerald-300">
                {isUrdu ? 'آرڈر کاؤنٹر کو بھیج دیا گیا ہے — منظوری کے بعد کچن میں جائے گا۔' : 'Order sent to the counter for approval — it goes to the kitchen once approved.'}
              </h3>
              <p className="text-xs text-stone-300 mt-0.5">
                Order <strong>#{submittedOrderInfo.orderNumber}</strong> • Table <strong>{tableNumber}</strong> — Our team is preparing your meal fresh.
              </p>
            </div>
            <button onClick={() => setSubmittedOrderInfo(null)} className="p-1 text-stone-400 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Search */}
        <div className="relative">
          <Search className="absolute start-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-stone-400" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder={isUrdu ? 'پسندیدہ کھانا تلاش کریں...' : 'Search dishes, karahi, BBQ, drinks...'}
            className="w-full min-h-[48px] bg-stone-900 border border-stone-800 rounded-2xl ps-10 pe-4 py-2.5 text-sm text-white placeholder-stone-500 focus:outline-none focus:border-amber-500"
          />
        </div>

        {/* Category Pills */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          <button
            onClick={() => setActiveCategory('all')}
            className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-black shrink-0 border cursor-pointer ${
              activeCategory === 'all' ? 'bg-amber-500 text-black border-amber-400' : 'bg-stone-900 text-stone-300 border-stone-800'
            }`}
          >
            🍽️ {isUrdu ? 'تمام کھانے' : 'All'} ({menuItems.length})
          </button>
          {categories.map(cat => (
            <button
              key={cat.id}
              onClick={() => setActiveCategory(cat.id)}
              className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold shrink-0 border cursor-pointer ${
                activeCategory === cat.id ? 'bg-amber-500 text-black border-amber-400' : 'bg-stone-900 text-stone-300 border-stone-800'
              }`}
            >
              {cat.icon || '🍲'} {isUrdu ? cat.nameUrdu : cat.name}
            </button>
          ))}
        </div>

        {/* Menu Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {filteredItems.map(item => (
            <div
              key={item.id}
              onClick={() => handleTapItem(item)}
              className="p-3 rounded-2xl bg-stone-900 border border-stone-800 hover:border-amber-500/50 flex items-center gap-3 cursor-pointer transition-all"
            >
              <div className="h-20 w-20 rounded-xl overflow-hidden bg-stone-800 shrink-0">
                {item.image ? (
                  <img src={item.image} alt={item.name} className="h-full w-full object-cover" />
                ) : (
                  <div className="h-full w-full flex items-center justify-center text-stone-600"><UtensilsCrossed className="h-6 w-6" /></div>
                )}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-start justify-between gap-1">
                  <h3 className="font-black text-sm text-white line-clamp-2 break-words">{isUrdu ? item.nameUrdu : item.name}</h3>
                  {item.spicyLevel && item.spicyLevel !== 'none' && <Flame className="h-3.5 w-3.5 text-rose-400 shrink-0" />}
                </div>
                <p className="text-[11px] text-stone-400 line-clamp-2 break-words">{item.description || (isUrdu ? item.name : item.nameUrdu)}</p>
                <div className="flex items-center justify-between mt-2">
                  <span className="money-num font-black text-sm text-amber-400">
                    {item.variants && item.variants.length > 0
                      ? `From ${formatMoney(Math.min(...item.variants.map(v => v.price)), settings)}`
                      : formatMoney(item.price, settings)}
                  </span>
                  <span className="min-h-[40px] inline-flex items-center px-3 py-1 rounded-lg bg-amber-500 text-black font-black text-xs shrink-0">+ Add</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Bottom Floating Cart Bar */}
      {cart.length > 0 && (
        <div className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] inset-x-3 sm:inset-x-4 z-40 max-w-3xl mx-auto">
          <button
            onClick={() => setCartDrawerOpen(true)}
            className="w-full min-h-[56px] py-3.5 px-4 sm:px-5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 text-black font-black shadow-2xl flex items-center justify-between gap-2 cursor-pointer"
          >
            <span className="flex items-center gap-2 text-sm">
              <ShoppingBag className="h-5 w-5" />
              {cart.reduce((s, i) => s + i.qty, 0)} {isUrdu ? 'آئٹمز کارٹ میں' : 'Items in Order'}
            </span>
            <span className="money-num text-base">{formatMoney(totalAmount, settings)} →</span>
          </button>
        </div>
      )}

      {/* Customize Variant / Addon Modal */}
      {customModalItem && (
        <div className="fixed inset-0 z-[70] bg-black/85 flex items-center justify-center p-3 sm:p-4" onClick={() => setCustomModalItem(null)}>
          <div className="w-full max-w-md bg-stone-900 rounded-3xl border border-amber-500/40 p-5 space-y-4 max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-stone-800 pb-3">
              <h3 className="font-black text-base text-white">{isUrdu ? customModalItem.nameUrdu : customModalItem.name}</h3>
              <button onClick={() => setCustomModalItem(null)} className="text-stone-400"><X className="h-5 w-5" /></button>
            </div>
            {customModalItem.portionType === 'half_full' && (
              <div className="space-y-2">
                <p className="text-xs font-bold text-amber-400">Portion:</p>
                <div className="grid grid-cols-2 gap-2">
                  {(['half', 'full'] as const).map(p => (
                    <button key={p} type="button" onClick={() => setChosenPortion(p)}
                      className={`min-h-[44px] rounded-xl border text-xs font-bold cursor-pointer ${chosenPortion === p ? 'bg-amber-500/15 border-amber-500 text-amber-300' : 'bg-stone-950 border-stone-800 text-stone-300'}`}>
                      {p === 'half' ? `Half — ${formatMoney(customModalItem.halfPrice || Math.round(customModalItem.price * 0.55), settings)}` : `Full — ${formatMoney(customModalItem.fullPrice || customModalItem.price, settings)}`}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {customModalItem.variants && customModalItem.variants.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-bold text-amber-400 flex items-center gap-1"><Sparkles className="h-3.5 w-3.5" /> Choose Option:</p>
                {customModalItem.variants.map(v => (
                  <div
                    key={v.id}
                    onClick={() => setChosenVariant(v)}
                    className={`p-2.5 rounded-xl border flex items-center justify-between text-xs font-bold cursor-pointer ${
                      chosenVariant?.id === v.id ? 'bg-amber-500/15 border-amber-500 text-amber-300' : 'bg-stone-950 border-stone-800 text-stone-300'
                    }`}
                  >
                    <span>{v.name}</span>
                    <span className="money-num">{formatMoney(v.price, settings)}</span>
                  </div>
                ))}
              </div>
            )}
            {customModalItem.modifiers && customModalItem.modifiers.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-bold text-cyan-400">+ Add-ons:</p>
                {customModalItem.modifiers.map(m => {
                  const sel = chosenModifiers.some(x => x.id === m.id);
                  return (
                    <div
                      key={m.id}
                      onClick={() => setChosenModifiers(prev => sel ? prev.filter(x => x.id !== m.id) : [...prev, m])}
                      className={`p-2.5 rounded-xl border flex items-center justify-between text-xs font-bold cursor-pointer ${
                        sel ? 'bg-cyan-500/15 border-cyan-500 text-cyan-300' : 'bg-stone-950 border-stone-800 text-stone-300'
                      }`}
                    >
                      <span className="flex items-center gap-2">{sel && <Check className="h-3.5 w-3.5" />} {m.name}</span>
                      <span className="money-num">+{formatMoney(m.price, settings)}</span>
                    </div>
                  );
                })}
              </div>
            )}
            <input
              type="text"
              placeholder={isUrdu ? 'شیف کے لیے نوٹ (مثلاً کم مرچ)...' : 'Cooking note (e.g. less spicy)...'}
              value={specialNote}
              onChange={e => setSpecialNote(e.target.value)}
              className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-xs text-white"
            />
            <button onClick={handleConfirmCustomize} className="w-full min-h-[48px] py-3 rounded-xl bg-amber-500 text-black font-black text-xs cursor-pointer">
              Add to Table Order
            </button>
          </div>
        </div>
      )}

      {/* Checkout Drawer */}
      {cartDrawerOpen && (
        <div className="fixed inset-0 z-[70] bg-black/85 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => setCartDrawerOpen(false)}>
          <div className="w-full max-w-md bg-stone-900 rounded-t-3xl sm:rounded-3xl border border-amber-500/40 p-5 space-y-4 max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-stone-800 pb-3">
              <h3 className="font-black text-base text-white flex items-center gap-2">
                <ChefHat className="h-5 w-5 text-amber-400" />
                Table {tableNumber} Order
              </h3>
              <button onClick={() => setCartDrawerOpen(false)} className="text-stone-400"><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-2 max-h-52 overflow-y-auto">
              {cart.map(c => {
                const p = (c.selectedVariant ? c.selectedVariant.price : c.menuItem.price) + c.selectedModifiers.reduce((s, m) => s + m.price, 0);
                return (
                  <div key={c.id} className="p-2.5 rounded-xl bg-stone-950 border border-stone-800 flex items-center justify-between text-xs">
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-white truncate">{c.menuItem.name} {c.selectedVariant ? `(${c.selectedVariant.name})` : ''}</p>
                      <p className="text-amber-400 money-num">{formatMoney(p * c.qty, settings)}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button onClick={() => setCart(prev => prev.map(x => x.id === c.id ? { ...x, qty: x.qty - 1 } : x).filter(x => x.qty > 0))} className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded bg-stone-800 cursor-pointer"><Minus className="h-3 w-3" /></button>
                      <span className="font-mono font-bold w-5 text-center">{c.qty}</span>
                      <button onClick={() => setCart(prev => prev.map(x => x.id === c.id ? { ...x, qty: x.qty + 1 } : x))} className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded bg-stone-800 cursor-pointer"><Plus className="h-3 w-3" /></button>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-2 text-xs">
              <div className="relative">
                <User className="absolute start-2.5 top-2.5 h-3.5 w-3.5 text-stone-400" />
                <input type="text" placeholder="Your Name (Optional)" value={guestName} onChange={e => setGuestName(e.target.value)} className="w-full bg-stone-950 border border-stone-700 rounded-xl ps-8 pe-2 py-2 text-white" />
              </div>
              <div className="relative">
                <Phone className="absolute start-2.5 top-2.5 h-3.5 w-3.5 text-stone-400" />
                <input type="text" placeholder="WhatsApp Phone" value={guestPhone} onChange={e => setGuestPhone(e.target.value)} className="w-full bg-stone-950 border border-stone-700 rounded-xl ps-8 pe-2 py-2 text-white" />
              </div>
            </div>
            <div className="p-3 rounded-xl bg-stone-950 border border-stone-800 text-xs space-y-1">
              <div className="flex justify-between text-stone-400"><span>Subtotal:</span><span className="money-num">{formatMoney(subtotal, settings)}</span></div>
              <div className="flex justify-between text-stone-400"><span>Tax &amp; Service:</span><span className="money-num">{formatMoney(taxAmount + serviceCharges, settings)}</span></div>
              <div className="flex justify-between text-sm font-black text-white pt-1 border-t border-stone-800"><span>Total:</span><span className="money-num text-amber-400">{formatMoney(totalAmount, settings)}</span></div>
            </div>
            {submitError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/40 text-xs font-bold text-rose-300">{submitError}</div>
            )}
            <button
              onClick={handleSubmitQrOrder}
              disabled={submitting}
              className="w-full min-h-[52px] py-3 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-600 text-white font-black text-sm cursor-pointer disabled:opacity-50"
            >
              {submitting ? 'Sending...' : `Send Order (Table ${tableNumber})`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
