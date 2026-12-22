import React, { useState, useEffect, useMemo } from 'react';
import { 
  MenuItem, 
  RestaurantTable, 
  CartItem, 
  Employee, 
  RestaurantOrder, 
  KotTicket, 
  MenuItemCategory, 
  MenuCategory, 
  MenuItemVariant, 
  MenuItemModifier 
} from '../../types';
import { dataService } from '../../services/dataService';
import { useLanguage } from '../../context/LanguageContext';
import { formatMoney } from '../../utils/money';
import { computeBill, computeSubtotal, resolveUnitPrice } from '../../utils/billing';
import { KotModal } from '../restaurant/KotModal';
import { InlineAdd, createTableInline, createRoomInline } from '../common/InlineAdd';
import { 
  Smartphone, 
  Wifi, 
  ChefHat, 
  Plus, 
  Minus, 
  Trash2, 
  CheckCircle2, 
  QrCode, 
  Clock, 
  UtensilsCrossed, 
  LogOut, 
  User, 
  Mail, 
  Phone, 
  DollarSign, 
  TrendingUp, 
  Sparkles, 
  Layers, 
  Search, 
  Receipt, 
  Eye, 
  Lock, 
  Check, 
  X, 
  ShoppingBag, 
  Building2, 
  ShieldCheck, 
  RefreshCw,
  Send,
  Bell,
  AlertCircle 
} from 'lucide-react';
import QRCode from 'qrcode';

export const WaiterMobileView: React.FC = () => {
  const { isEn, t } = useLanguage();
  const settings = dataService.getSettings();
  const tables = dataService.getTables();
  const hotelRooms = dataService.getHotelRooms().filter(r => r.status === 'occupied');
  const allEmployees = dataService.getEmployees().filter(e => e.isActive);
  const waiters = allEmployees.filter(e => e.role === 'waiter' || e.role === 'captain');

  // Waiter Authentication & Session
  const [loggedWaiter, setLoggedWaiter] = useState<Employee | null>(() => dataService.getLoggedWaiter());
  const [loginMode, setLoginMode] = useState<'id_password' | 'quick_pick'>('id_password');
  const [appIdInput, setAppIdInput] = useState<string>('');
  const [passwordInput, setPasswordInput] = useState<string>('');
  const [loginError, setLoginError] = useState<string>('');
  const [selectedLoginWaiter, setSelectedLoginWaiter] = useState<Employee | null>(null);
  const [pinInput, setPinInput] = useState<string>('');
  const [pinError, setPinError] = useState<string>('');

  useEffect(() => {
    const handleUserChanged = (e: any) => {
      const u = e.detail !== undefined ? e.detail : dataService.getCurrentUser();
      if (u && (u.role === 'waiter' || u.role === 'captain')) {
        setLoggedWaiter(u);
      } else if (!u) {
        setLoggedWaiter(null);
      }
    };
    window.addEventListener('restaurant_user_changed', handleUserChanged);
    return () => window.removeEventListener('restaurant_user_changed', handleUserChanged);
  }, []);

  // Active Tab: 'menu' | 'orders' | 'commission' | 'wifi'
  const [activeTab, setActiveTab] = useState<'menu' | 'orders' | 'commission' | 'wifi'>('menu');

  // Menu, Categories & Orders
  const [menuItems, setMenuItems] = useState<MenuItem[]>(() => dataService.getMenuItems());
  const [categories, setCategories] = useState<MenuCategory[]>(() => dataService.getCategories());
  const [orders, setOrders] = useState<RestaurantOrder[]>(() => dataService.getOrders());
  const [activeCategory, setActiveCategory] = useState<MenuItemCategory | 'all'>('all');
  const [search, setSearch] = useState<string>('');

  useEffect(() => {
    const refreshMenu = () => {
      setMenuItems(dataService.getMenuItems());
      setCategories(dataService.getCategories());
      setOrders(dataService.getOrders());
    };
    window.addEventListener('restaurant_menu_updated', refreshMenu);
    window.addEventListener('restaurant_db_ready', refreshMenu);
    window.addEventListener('restaurant_data_updated', refreshMenu);
    return () => {
      window.removeEventListener('restaurant_menu_updated', refreshMenu);
      window.removeEventListener('restaurant_db_ready', refreshMenu);
      window.removeEventListener('restaurant_data_updated', refreshMenu);
    };
  }, []);

  // Order Booking State
  const [selectedTableId, setSelectedTableId] = useState<string>(tables[0]?.id || '');
  useEffect(() => {
    if (tables.length > 0 && !tables.some(t => t.id === selectedTableId)) setSelectedTableId(tables[0].id);
  }, [tables]);
  const [roomNumberInput, setRoomNumberInput] = useState<string>(hotelRooms[0]?.roomNumber || '');
  const [isRoomService, setIsRoomService] = useState<boolean>(false);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState<boolean>(false);
  const [orderSentToast, setOrderSentToast] = useState<string | null>(null);

  // Variant/Modifier Modal
  const [selectedItemForModal, setSelectedItemForModal] = useState<MenuItem | null>(null);
  const [activeVariant, setActiveVariant] = useState<MenuItemVariant | undefined>(undefined);
  const [activeModifiers, setActiveModifiers] = useState<MenuItemModifier[]>([]);
  const [specialNotesInput, setSpecialNotesInput] = useState<string>('');

  // KOT Ticket Modal
  const [activeKot, setActiveKot] = useState<KotTicket | null>(null);

  // LAN QR Code
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const lanUrl = typeof window !== 'undefined' 
    ? `${window.location.protocol}//${window.location.hostname || '192.168.1.25'}:${window.location.port || '5175'}` 
    : 'http://192.168.1.25:5175';

  useEffect(() => {
    QRCode.toDataURL(lanUrl, { width: 180, margin: 1 })
      .then(url => setQrDataUrl(url))
      .catch(() => {});
  }, [lanUrl]);

  // Audio Chime on Actions
  const playChime = () => {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.18);
      osc.start();
      osc.stop(ctx.currentTime + 0.18);
    } catch {
      // Audio not supported or blocked by policy
    }
  };

  // Waiter Credential Login (App ID & Password / PIN)
  const handleCredentialLogin = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanId = appIdInput.trim().toLowerCase();
    const cleanPass = passwordInput.trim();

    if (!cleanId || !cleanPass) {
      setLoginError(t('Please enter both Waiter ID and Password', 'برائے مہربانی ویٹر آئی ڈی اور پاس ورڈ دونوں درج کریں', 'الرجاء إدخال رقم النادل وكلمة المرور'));
      return;
    }

    // PINs/passwords are stored hashed — verify through dataService.
    const matched = dataService.authenticate(cleanId, cleanPass)
      || allEmployees.find(emp => (emp.employeeId.toLowerCase() === cleanId || emp.id.toLowerCase() === cleanId) && emp.isActive && dataService.authenticate(emp.employeeId, cleanPass));

    if (!matched) {
      setLoginError(t('Incorrect Waiter ID or password / PIN code', 'ویٹر آئی ڈی یا پاس ورڈ غلط ہے', 'رقم النادل أو كلمة المرور غير صحيحة'));
      return;
    }

    dataService.setLoggedWaiter(matched.id);
    const curr = dataService.getCurrentUser();
    if (!curr || curr.role === 'waiter' || curr.role === 'captain') {
      dataService.setCurrentUser(matched);
    }
    setLoggedWaiter(matched);
    setLoginError('');
    setAppIdInput('');
    setPasswordInput('');
    playChime();
  };

  // Waiter Auth Handlers (Card Pick)
  const handleSelectWaiterForLogin = (w: Employee) => {
    setSelectedLoginWaiter(w);
    setPinInput('');
    setPinError('');
  };

  const handleLoginWithPin = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!selectedLoginWaiter) return;

    const authed = dataService.authenticate(selectedLoginWaiter.employeeId, pinInput.trim());
    if (!authed || authed.id !== selectedLoginWaiter.id) {
      setPinError(isEn ? 'Please enter valid 4-digit PIN' : 'درست پن کوڈ درج کریں');
      return;
    }

    dataService.setLoggedWaiter(selectedLoginWaiter.id);
    const curr = dataService.getCurrentUser();
    if (!curr || curr.role === 'waiter' || curr.role === 'captain') {
      dataService.setCurrentUser(selectedLoginWaiter);
    }
    setLoggedWaiter(selectedLoginWaiter);
    setSelectedLoginWaiter(null);
    setPinInput('');
    setPinError('');
    playChime();
  };

  const handleQuickLogin = (w: Employee) => {
    // No PIN-less login: quick tap opens the PIN pad for that waiter.
    if (w.pinHash || w.passwordHash) { handleSelectWaiterForLogin(w); return; }
    dataService.setLoggedWaiter(w.id);
    const curr = dataService.getCurrentUser();
    if (!curr || curr.role === 'waiter' || curr.role === 'captain') {
      dataService.setCurrentUser(w);
    }
    setLoggedWaiter(w);
    setSelectedLoginWaiter(null);
    playChime();
  };

  const handleLogout = () => {
    const curr = dataService.getCurrentUser();
    if (curr && (curr.role === 'waiter' || curr.role === 'captain')) {
      dataService.setCurrentUser(null);
    } else {
      dataService.setLoggedWaiter(null);
    }
    setLoggedWaiter(null);
    setCart([]);
  };

  // Filtered Menu Items
  const filteredItems = useMemo(() => {
    return menuItems.filter(item => item.isAvailable !== false).filter(item => {
      const matchCategory = activeCategory === 'all' || item.category === activeCategory;
      const q = search.toLowerCase().trim();
      const matchSearch = !q || 
        item.name.toLowerCase().includes(q) || 
        item.nameUrdu.includes(q) ||
        (item.barcode && item.barcode.toLowerCase().includes(q));
      return matchCategory && matchSearch;
    });
  }, [menuItems, activeCategory, search]);

  // Cart Management
  const handleOpenItem = (item: MenuItem) => {
    if ((item.variants && item.variants.length > 0) || (item.modifiers && item.modifiers.length > 0)) {
      setSelectedItemForModal(item);
      setActiveVariant(item.variants ? item.variants[0] : undefined);
      setActiveModifiers([]);
      setSpecialNotesInput('');
    } else {
      addToCartDirect(item);
    }
  };

  const addToCartDirect = (item: MenuItem) => {
    playChime();
    setCart(prev => {
      const existing = prev.find(c => c.menuItem.id === item.id && !c.selectedVariant && c.selectedModifiers.length === 0 && !c.portionSelected);
      if (existing) {
        return prev.map(c => c === existing ? { ...c, qty: c.qty + 1 } : c);
      }
      return [...prev, {
        id: `waiter_cart_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        menuItem: item,
        qty: 1,
        selectedModifiers: []
      }];
    });
  };

  const handleAddPortionToCart = (item: MenuItem, portion: 'half' | 'full') => {
    playChime();
    setCart(prev => {
      const existing = prev.find(c => c.menuItem.id === item.id && c.portionSelected === portion && c.selectedModifiers.length === 0);
      if (existing) {
        return prev.map(c => c === existing ? { ...c, qty: c.qty + 1 } : c);
      }
      return [...prev, {
        id: `waiter_cart_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        menuItem: item,
        qty: 1,
        portionSelected: portion,
        selectedModifiers: []
      }];
    });
  };

  const handleConfirmCustomItem = () => {
    if (!selectedItemForModal) return;
    playChime();
    setCart(prev => [
      ...prev,
      {
        id: `waiter_cart_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        menuItem: selectedItemForModal,
        qty: 1,
        selectedVariant: activeVariant,
        selectedModifiers: activeModifiers,
        specialNotes: specialNotesInput || undefined
      }
    ]);

    setSelectedItemForModal(null);
  };

  const updateCartQty = (id: string, delta: number) => {
    setCart(prev => prev.map(item => {
      if (item.id === id) {
        const newQty = item.qty + delta;
        return newQty > 0 ? { ...item, qty: newQty } : null;
      }
      return item;
    }).filter(Boolean) as CartItem[]);
  };

  const removeCartItem = (id: string) => {
    setCart(prev => prev.filter(item => item.id !== id));
  };

  // Cart Calculations
  const cartSubtotal = useMemo(() => computeSubtotal(cart), [cart]);

  const waiterBill = computeBill({
    subtotal: cartSubtotal,
    discount: 0,
    gstRate: settings.gstRate,
    serviceChargeRate: settings.serviceChargeRate,
    serviceApplies: !isRoomService,
  });
  const serviceCharges = waiterBill.serviceCharges;
  const taxAmount = waiterBill.taxAmount;
  const cartGrandTotal = waiterBill.total;
  const waiterCommissionEarned = loggedWaiter ? Math.round((cartSubtotal * (loggedWaiter.commissionRate || 0)) / 100) : 0;

  const selectedTable = tables.find(t => t.id === selectedTableId);

  // Send KOT to Kitchen
  // Send KOT to Kitchen or Admin Counter
  const handleSendKot = (route: 'counter' | 'direct' = 'counter') => {
    if (cart.length === 0 || !loggedWaiter) return;

    const initialStatus = route === 'counter' ? 'counter_review' : 'kot_printed';

    let kot: any;
    let orderNumber = '';
    try {
      const created = dataService.createOrder({
      orderNumber: '',
      orderType: isRoomService ? 'room_service' : 'dine_in',
      tableId: !isRoomService ? selectedTable?.id : undefined,
      tableNumber: !isRoomService ? selectedTable?.tableNumber : undefined,
      roomNumber: isRoomService ? roomNumberInput : undefined,
      customerName: isRoomService ? `Room ${roomNumberInput} Guest` : `Table ${selectedTable?.tableNumber || '1'} Dine-in`,
      waiterId: loggedWaiter.employeeId,
      waiterName: `${loggedWaiter.name} (${loggedWaiter.employeeId})`,
      waiterCommission: waiterCommissionEarned,
      items: cart,
      subtotal: cartSubtotal,
      discount: 0,
      taxAmount,
      serviceCharges,
      deliveryFee: 0,
      totalAmount: cartGrandTotal,
      paymentStatus: 'pending',
      status: initialStatus
    });
      kot = created.kot;
      orderNumber = created.order.orderNumber;
    } catch (err: any) {
      setOrderSentToast(err?.message || 'Order could not be sent');
      setTimeout(() => setOrderSentToast(null), 4000);
      return;
    }

    if (route === 'direct') {
      setActiveKot(kot);
    }
    setCart([]);
    setCartOpen(false);
    setOrders(dataService.getOrders());
    setOrderSentToast(
      route === 'counter'
        ? (isEn 
            ? `Order ${orderNumber} submitted to Admin Counter for Review & KOT Purchi!` 
            : `آرڈر ${orderNumber} کاؤنٹر جائزہ اور پرچی کے لیے روانہ ہو گیا!`)
        : (isEn 
            ? `Order ${orderNumber} sent directly to Kitchen KDS! Table: ${selectedTable?.tableNumber || roomNumberInput}` 
            : `آرڈر کچن روانہ ہو گیا! KOT تیار ہے۔ ٹیبل: ${selectedTable?.tableNumber || roomNumberInput}`)
    );
    setTimeout(() => setOrderSentToast(null), 4500);
    playChime();
  };

  // Waiter's Stats & Orders
  const waiterStats = useMemo(() => {
    if (!loggedWaiter) return null;
    return dataService.getEmployeeStats(loggedWaiter.employeeId);
  }, [loggedWaiter, orders]);

  const myOrders = useMemo(() => {
    if (!loggedWaiter) return [];
    return orders.filter(o => 
      o.waiterId === loggedWaiter.employeeId || 
      o.waiterId === loggedWaiter.id || 
      o.waiterName?.includes(loggedWaiter.name)
    );
  }, [orders, loggedWaiter]);

  const handleMarkServed = (orderId: string) => {
    dataService.updateOrderStatus(orderId, 'served');
    setOrders(dataService.getOrders());
    playChime();
  };

  // Category Tabs List
  const categoryTabs = useMemo(() => {
    const list: { id: MenuItemCategory | 'all'; label: string; labelUrdu: string; icon?: string }[] = [
      { id: 'all', label: 'All Items', labelUrdu: 'تمام کھانے', icon: '🍽️' }
    ];
    categories.forEach(c => {
      list.push({
        id: c.id,
        label: c.name,
        labelUrdu: c.nameUrdu,
        icon: c.icon
      });
    });
    return list;
  }, [categories]);

  // RENDER LOGIN SCREEN IF NO WAITER LOGGED IN
  if (!loggedWaiter) {
    return (
      <div className="w-full max-w-2xl mx-auto py-6 px-4 space-y-6">
        {/* Waiter Portal Header */}
        <div className="text-center space-y-2">
          <div className="h-16 w-16 rounded-3xl bg-gradient-to-tr from-amber-500 to-amber-600 text-black flex items-center justify-center mx-auto shadow-xl shadow-amber-500/20">
            <ChefHat className="h-9 w-9 stroke-[2.5]" />
          </div>
          <h2 className="text-2xl font-black text-white">
            {t('Waiter Mobile POS Portal', 'ویٹر موبائل لاگ ان پورٹل', 'بوابة النادل للموبايل')}
          </h2>
          <p className="text-xs text-stone-400 max-w-md mx-auto">
            {t(
              'Sign in with your personalized Waiter App ID & Password to take table orders and print your name on KOT receipts.',
              'اپنے مخصوص ویٹر ایپ آئی ڈی اور پاس ورڈ کے ساتھ لاگ ان کریں تاکہ تمام پرچیوں پر آپ کا نام و کمیشن درج ہو۔',
              'قم بتسجيل الدخول برقم النادل وكلمة المرور لربط الطلبات والفواتير باسمك.'
            )}
          </p>
        </div>

        {/* Login Method Toggle Pills */}
        <div className="flex items-center gap-2 p-1 rounded-2xl bg-stone-900 border border-stone-800">
          <button
            type="button"
            onClick={() => setLoginMode('id_password')}
            className={`flex-1 min-w-0 min-h-[48px] px-2 py-2 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
              loginMode === 'id_password'
                ? 'bg-amber-500 text-black shadow-md'
                : 'text-stone-400 hover:text-white'
            }`}
          >
            <Lock className="h-3.5 w-3.5 shrink-0" />
            <span>{t('App ID & Password Login', 'آئی ڈی و پاس ورڈ لاگ ان', 'تسجيل برقم المعرف')}</span>
          </button>
          <button
            type="button"
            onClick={() => setLoginMode('quick_pick')}
            className={`flex-1 min-w-0 min-h-[48px] px-2 py-2 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
              loginMode === 'quick_pick'
                ? 'bg-amber-500 text-black shadow-md'
                : 'text-stone-400 hover:text-white'
            }`}
          >
            <User className="h-3.5 w-3.5 shrink-0" />
            <span>{t('Quick Staff Cards', 'ویٹر کارڈز فہرست', 'بطاقات النوادل')}</span>
          </button>
        </div>

        {/* Option 1: App ID & Password / PIN Form */}
        {loginMode === 'id_password' && (
          <div className="p-6 rounded-3xl glass-card neon-card border border-amber-500/40 bg-stone-900 shadow-2xl space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b border-stone-800">
              <ShieldCheck className="h-5 w-5 text-amber-400" />
              <div>
                <h3 className="text-sm font-bold text-white">
                  {t('Sign in to Your Waiter Account', 'اپنے ویٹر اکاؤنٹ میں داخل ہوں', 'تسجيل الدخول للنادل')}
                </h3>
                <p className="text-[11px] text-stone-400">
                  {t('Orders and slips will be strictly tagged with your identity', 'آرڈرز اور پرچیاں آپ کے نام سے جاری ہوں گی', 'سيتم طباعة اسمك على إيصالات المطبخ')}
                </p>
              </div>
            </div>

            <form onSubmit={handleCredentialLogin} className="space-y-3.5">
              <div>
                <label className="text-xs font-bold text-stone-300 block mb-1">
                  {t('Waiter App ID / Username / Employee ID', 'ویٹر ایپ آئی ڈی / ملازم نمبر:', 'رقم النادل / المعرف:')}
                </label>
                <div className="relative">
                  <User className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-stone-400" />
                  <input
                    type="text"
                    required
                    placeholder="e.g. EMP-101, EMP-102"
                    value={appIdInput}
                    onChange={(e) => {
                      setAppIdInput(e.target.value);
                      setLoginError('');
                    }}
                    className="w-full bg-stone-950 border border-stone-700 rounded-2xl ps-10 pe-4 py-3 text-xs text-white font-mono placeholder-stone-500 focus:outline-none focus:ring-2 focus:ring-amber-500"
                    autoFocus
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-stone-300 block mb-1">
                  {t('Password / Secret PIN', 'خفیہ پاس ورڈ یا پن کوڈ:', 'كلمة المرور / الرمز السري:')}
                </label>
                <div className="relative">
                  <Lock className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-stone-400" />
                  <input
                    type="password"
                    required
                    placeholder="••••"
                    value={passwordInput}
                    onChange={(e) => {
                      setPasswordInput(e.target.value);
                      setLoginError('');
                    }}
                    className="w-full bg-stone-950 border border-stone-700 rounded-2xl ps-10 pe-4 py-3 text-xs text-white font-mono tracking-widest placeholder-stone-500 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              </div>

              {loginError && (
                <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 text-xs font-bold flex items-center gap-1.5">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{loginError}</span>
                </div>
              )}

              <button
                type="submit"
                className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-black font-black text-xs sm:text-sm shadow-lg shadow-amber-500/25 transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-2"
              >
                <ChefHat className="h-4 w-4" />
                <span>{t('Login to Waiter App', 'ویٹر پورٹل لاگ ان کریں', 'دخول تطبيق النادل')}</span>
              </button>
            </form>

            {/* Quick Helper Credentials Tags */}
            <div className="pt-2 border-t border-stone-800/80">
              <p className="text-[10px] text-stone-400 mb-1.5 font-bold">
                {t('Registered Waiter Accounts (Click to select ID):', 'رجسٹرڈ ویٹرز کے لاگ ان (آئی ڈی منتخب کرنے کے لیے کلک کریں):', 'الحسابات المسجلة:')}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {waiters.map(w => (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => {
                      setAppIdInput(w.employeeId);
                      setPasswordInput('');
                      setLoginError('');
                    }}
                    className="text-[10px] px-2 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 text-amber-300 font-mono border border-stone-700 cursor-pointer"
                  >
                    {w.name}: <strong>{w.employeeId}</strong> / ••••
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Option 2: Staff Profile Cards Pick */}
        {loginMode === 'quick_pick' && (
          <div className="space-y-3">
            <h3 className="text-xs font-black uppercase tracking-wider text-amber-400">
              {t('Active Waiters & Captains', 'موجودہ ویٹرز و کیپٹنز', 'قائمة النوادل والكباتن')}
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {waiters.map(waiter => {
                const isSelected = selectedLoginWaiter?.id === waiter.id;

                return (
                  <div
                    key={waiter.id}
                    onClick={() => handleSelectWaiterForLogin(waiter)}
                    className={`p-4 rounded-3xl glass-card border transition-all cursor-pointer relative overflow-hidden flex items-center gap-3.5 ${
                      isSelected
                        ? 'border-amber-500 bg-amber-500/10 shadow-lg shadow-amber-500/20 scale-[1.02]'
                        : 'border-stone-800 hover:border-stone-700 bg-stone-900/80 hover:bg-stone-800/80'
                    }`}
                  >
                    <img
                      src={waiter.avatarUrl || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150'}
                      alt={waiter.name}
                      className="h-14 w-14 rounded-2xl object-cover border-2 border-amber-500/40 shrink-0"
                    />

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-black text-white truncate block">
                          {waiter.name}
                        </span>
                      </div>
                      <span className="text-[11px] text-amber-400/90 font-serif block">
                        {waiter.nameUrdu}
                      </span>
                      <div className="flex items-center gap-2 mt-1">
                        <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-stone-950 text-stone-300 border border-stone-800">
                          {waiter.employeeId}
                        </span>
                        <span className="text-[10px] font-bold text-emerald-400">
                          {waiter.commissionRate}% {t('Comm.', 'کمیشن', 'عمولة')}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSelectWaiterForLogin(waiter);
                      }}
                      className="px-2.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-[10px] font-black shrink-0 transition-transform active:scale-95 shadow-sm"
                      title={t('Enter PIN to Login', 'پن درج کر کے لاگ ان کریں')}
                    >
                      {t('PIN Login', 'لاگ ان', 'دخول')}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* PIN Entry Drawer if Waiter Selected via Card Pick */}
        {selectedLoginWaiter && loginMode === 'quick_pick' && (
          <div className="p-5 rounded-3xl glass-card border border-amber-500/50 bg-stone-900 shadow-2xl space-y-4 animate-in fade-in">
            <div className="flex items-center justify-between pb-2 border-b border-stone-800">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-amber-400" />
                <h4 className="text-sm font-bold text-white">
                  {t('Enter Security PIN for', 'پن کوڈ درج کریں برائے:', 'أدخل الرمز لـ:')} <strong>{selectedLoginWaiter.name}</strong>
                </h4>
              </div>
              <button
                onClick={() => setSelectedLoginWaiter(null)}
                className="p-1 rounded-lg text-stone-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleLoginWithPin} className="space-y-3">
              <div>
                <label className="text-xs text-stone-400 block mb-1">
                  {t('Enter 4-Digit Waiter PIN', 'اپنا 4 ہندسوں کا ویٹر پن کوڈ درج کریں', 'أدخل رمز النادل')}
                </label>
                <div className="relative">
                  <Lock className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-stone-400" />
                  <input
                    type="password"
                    maxLength={4}
                    placeholder="••••"
                    value={pinInput}
                    inputMode="numeric"
                    autoComplete="off"
                    pattern="[0-9]*"
                    onChange={(e) => {
                      setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4));
                      setPinError('');
                    }}
                    className="w-full bg-stone-950 border border-stone-700 rounded-2xl ps-10 pe-4 py-3 text-center text-lg font-mono tracking-widest text-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
                    autoFocus
                  />
                </div>
                {pinError && <p className="text-xs text-rose-400 mt-1">{pinError}</p>}
              </div>

              <div className="flex gap-2">
                <button
                  type="submit"
                  className="flex-1 py-3 rounded-2xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-black font-black text-xs sm:text-sm shadow-md transition-all active:scale-95 cursor-pointer"
                >
                  {t('Start Shift / Verify PIN', 'ڈیوٹی شروع کریں', 'بدء الوردية')}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* LAN Pairing Instructions */}
        <div className="p-4 rounded-3xl bg-stone-900/60 border border-stone-800 text-center space-y-2 text-xs text-stone-400">
          <div className="flex items-center justify-center gap-1.5 text-cyan-400 font-bold">
            <Wifi className="h-4 w-4" />
            <span>{t('Local WiFi LAN URL for Mobile Phone', 'موبائل پر کھولنے کے لیے وائی فائی لنک:', 'رابط الموبايل عبر الشبكة المحلية:')}</span>
          </div>
          <code className="px-3 py-1 rounded-xl bg-stone-950 border border-stone-800 text-amber-400 font-mono text-[11px] inline-block">
            {lanUrl}
          </code>
        </div>
      </div>
    );
  }

  // LOGGED IN WAITER MAIN VIEW
  return (
    <div className="w-full max-w-[1920px] 2xl:max-w-none mx-auto space-y-4 pb-44 lg:pb-24 px-1 sm:px-2">
      {/* Toast Notification */}
      {orderSentToast && (
        <div role="status" className="fixed top-20 end-4 z-[200] w-[calc(100%-2rem)] max-w-md p-3.5 rounded-2xl bg-emerald-950 border border-emerald-500/50 text-emerald-300 text-xs font-bold flex items-center justify-between gap-2 shadow-2xl animate-in fade-in">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            <span>{orderSentToast}</span>
          </div>
          <button onClick={() => setOrderSentToast(null)} className="text-emerald-400 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Waiter Identity & Shift Banner */}
      <div className="p-4 rounded-3xl glass-card border border-amber-500/30 shadow-xl space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-stone-800">
          {/* Waiter Info */}
          <div className="flex items-center gap-3">
            <img
              src={loggedWaiter.avatarUrl || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150'}
              alt={loggedWaiter.name}
              className="h-14 w-14 rounded-2xl object-cover border-2 border-amber-500 shadow-md shrink-0"
            />
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-black text-white">
                  {loggedWaiter.name}
                </h3>
                <span className="text-[10px] font-mono font-black px-2 py-0.5 rounded-md bg-amber-500 text-black">
                  {loggedWaiter.employeeId}
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-stone-800 text-stone-300 capitalize">
                  {loggedWaiter.role}
                </span>
              </div>
              <p className="text-xs text-amber-400/90 font-serif">
                {loggedWaiter.nameUrdu}
              </p>
              <div className="flex items-center gap-3 text-[11px] text-stone-400 mt-1 flex-wrap">
                {loggedWaiter.email && (
                  <span className="flex items-center gap-1 break-all">
                    <Mail className="h-3 w-3 text-stone-500 shrink-0" />
                    {loggedWaiter.email}
                  </span>
                )}
                <span className="flex items-center gap-1">
                  <Phone className="h-3 w-3 text-stone-500" />
                  {loggedWaiter.phone}
                </span>
                <span className="text-emerald-400 font-bold">
                  {loggedWaiter.commissionRate}% {t('Commission Rate', 'کمیشن شرح')}
                </span>
              </div>
            </div>
          </div>

          {/* Switch Waiter / Logout Button */}
          <button
            onClick={handleLogout}
            className="min-h-[44px] px-3 py-2 rounded-2xl bg-stone-900 hover:bg-stone-800 border border-stone-700 hover:border-rose-500/50 text-stone-300 hover:text-rose-400 text-xs font-bold transition-all flex items-center gap-1.5 self-start sm:self-center cursor-pointer"
            title={t('Switch Waiter / Logout', 'لاگ آؤٹ یا ویٹر تبدیل کریں')}
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>{t('Switch Waiter', 'ویٹر لاگ آؤٹ')}</span>
          </button>
        </div>

        {/* Live Shift KPI Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="p-2.5 rounded-2xl bg-stone-900/90 border border-stone-800/80">
            <span className="text-[10px] text-stone-400 block">{t('Today Orders', 'آج کے آرڈرز')}</span>
            <span className="text-base font-black text-white font-mono">
              {waiterStats?.totalOrders || 0}
            </span>
          </div>

          <div className="p-2.5 rounded-2xl bg-stone-900/90 border border-stone-800/80">
            <span className="text-[10px] text-stone-400 block">{t('Shift Sales', 'سیلز والیوم')}</span>
            <span className="text-base font-black text-amber-400 money-num">
              {formatMoney(waiterStats?.totalSales || 0, settings)}
            </span>
          </div>

          <div className="p-2.5 rounded-2xl bg-emerald-950/30 border border-emerald-500/30">
            <span className="text-[10px] text-emerald-400 block font-bold">{t('Earned Commission', 'کمیشن کمائی')}</span>
            <span className="text-base font-black text-emerald-300 money-num">
              {formatMoney(waiterStats?.totalCommission || 0, settings)}
            </span>
          </div>

          <div className="p-2.5 rounded-2xl bg-stone-900/90 border border-stone-800/80">
            <span className="text-[10px] text-stone-400 block">{t('Base Salary', 'ماہانہ تنخواہ')}</span>
            <span className="text-base font-black text-stone-200 money-num">
              {formatMoney(loggedWaiter.baseSalary || 0, settings)}
            </span>
          </div>
        </div>
      </div>

      {/* Navigation Tabs for Waiter App */}
      <div className="flex items-center gap-2 p-1.5 rounded-2xl bg-stone-900/90 border border-stone-800 shadow-inner overflow-x-auto custom-scrollbar">
        <button
          onClick={() => setActiveTab('menu')}
          className={`flex-1 min-w-[104px] sm:min-w-[120px] min-h-[48px] py-2 px-3 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
            activeTab === 'menu'
              ? 'bg-amber-500 text-black shadow-md shadow-amber-500/20'
              : 'text-stone-400 hover:text-white'
          }`}
        >
          <UtensilsCrossed className="h-3.5 w-3.5" />
          <span>{t('Take Order (POS)', 'نیا آرڈر')}</span>
        </button>

        <button
          onClick={() => setActiveTab('orders')}
          className={`flex-1 min-w-[104px] sm:min-w-[120px] min-h-[48px] py-2 px-3 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 cursor-pointer relative ${
            activeTab === 'orders'
              ? 'bg-amber-500 text-black shadow-md shadow-amber-500/20'
              : 'text-stone-400 hover:text-white'
          }`}
        >
          <ChefHat className="h-3.5 w-3.5" />
          <span>{t('My Orders', 'میرے آرڈرز')}</span>
          {myOrders.length > 0 && (
            <span className="text-[11px] px-1.5 py-0.2 rounded-full bg-black/40 text-amber-200 font-mono font-bold">
              {myOrders.length}
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveTab('commission')}
          className={`flex-1 min-w-[104px] sm:min-w-[120px] min-h-[48px] py-2 px-3 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
            activeTab === 'commission'
              ? 'bg-amber-500 text-black shadow-md shadow-amber-500/20'
              : 'text-stone-400 hover:text-white'
          }`}
        >
          <TrendingUp className="h-3.5 w-3.5" />
          <span>{t('Commission Report', 'کمیشن رپورٹ')}</span>
        </button>

        <button
          onClick={() => setActiveTab('wifi')}
          className={`py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer shrink-0 ${
            activeTab === 'wifi'
              ? 'bg-cyan-500 text-black shadow-md'
              : 'text-stone-400 hover:text-cyan-400'
          }`}
          title={t('WiFi QR Sync', 'وائی فائی کیو آر کوڈ')}
        >
          <Wifi className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">WiFi Sync</span>
        </button>
      </div>

      {/* TAB 1: MENU & BOOK ORDER (MOBILE POS) */}
      {activeTab === 'menu' && (
        <div className="space-y-4">
          {/* Table / Room Selector Bar */}
          <div className="p-3.5 rounded-2xl glass-card border border-amber-500/20 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-1 min-w-0 w-full sm:w-auto sm:min-w-[200px]">
              <label className="text-xs font-bold text-stone-300 shrink-0">
                {isRoomService ? t('Room #:', 'کمرہ:') : t('Dining Table:', 'ٹیبل:')}
              </label>

              {!isRoomService ? (
                <>
                <select
                  value={selectedTableId}
                  onChange={(e) => setSelectedTableId(e.target.value)}
                  className="flex-1 min-w-0 min-h-[44px] bg-stone-900 border border-stone-700 rounded-xl px-3 py-1.5 text-xs font-bold text-amber-400 focus:ring-2 focus:ring-amber-500"
                >
                  {tables.map(tbl => (
                    <option key={tbl.id} value={tbl.id}>
                      {tbl.tableNumber} ({tbl.capacity} {isEn ? 'pax' : 'افراد'}) - {tbl.status.toUpperCase()}
                    </option>
                  ))}
                </select>
                <InlineAdd
                  label={t('Nayi Table Add Karein', 'نئی ٹیبل شامل کریں')}
                  title={t('Nayi Table Add Karein', 'نئی ٹیبل شامل کریں')}
                  saveLabel={t('Save & Select', 'محفوظ کر کے منتخب کریں')}
                  cancelLabel={t('Cancel', 'منسوخ')}
                  fields={[
                    { key: 'label', label: t('Table Number / Label', 'ٹیبل نمبر'), required: true, placeholder: 'e.g. T-13' },
                    { key: 'capacity', label: t('Capacity (Persons)', 'گنجائش'), type: 'number', defaultValue: '4' },
                  ]}
                  onSave={(v) => { const tbl = createTableInline(v.label, Number(v.capacity) || 4); setSelectedTableId(tbl.id); }}
                />
                </>
              ) : (
                <select
                  value={roomNumberInput}
                  onChange={(e) => setRoomNumberInput(e.target.value)}
                  className="flex-1 min-w-0 min-h-[44px] bg-stone-900 border border-stone-700 rounded-xl px-3 py-1.5 text-xs font-bold text-amber-400 focus:ring-2 focus:ring-amber-500"
                >
                  {hotelRooms.length > 0 ? (
                    hotelRooms.map(r => (
                      <option key={r.id} value={r.roomNumber}>
                        {t('Room', 'کمرہ')} {r.roomNumber} ({r.type})
                      </option>
                    ))
                  ) : (
                    <option value="101">{t('Room 101', 'کمرہ 101')}</option>
                  )}
                </select>
              )}
              {isRoomService && (
                <InlineAdd
                  label={t('Naya Room Add Karein', 'نیا کمرہ شامل کریں')}
                  title={t('Naya Room Add Karein', 'نیا کمرہ شامل کریں')}
                  saveLabel={t('Save & Select', 'محفوظ کر کے منتخب کریں')}
                  cancelLabel={t('Cancel', 'منسوخ')}
                  fields={[{ key: 'room', label: t('Room Number', 'کمرہ نمبر'), required: true, placeholder: 'e.g. 205' }]}
                  onSave={(v) => {
                    const res = createRoomInline(v.room);
                    if (!res.ok) return res.error;
                    dataService.updateRoomStatus(dataService.getHotelRooms().find(r => r.roomNumber === v.room.trim())!.id, 'occupied');
                    setRoomNumberInput(v.room.trim());
                  }}
                />
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setIsRoomService(!isRoomService)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all border cursor-pointer flex items-center gap-1 ${
                  isRoomService
                    ? 'bg-amber-500 text-black border-amber-400'
                    : 'bg-stone-900 border-stone-800 text-stone-300 hover:text-white'
                }`}
              >
                <Building2 className="h-3.5 w-3.5" />
                <span>{isRoomService ? t('Room Service', 'روم سروس') : t('Table Dine-in', 'ڈائن ان')}</span>
              </button>
            </div>
          </div>

          {/* Search & Dynamic Category Tabs */}
          <div className="space-y-2">
            {/* Search Input */}
            <div className="relative">
              <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-stone-400" />
              <input
                type="text"
                placeholder={t('Search dishes by name or barcode...', 'کھانا یا بارکوڈ تلاش کریں...')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full min-h-[44px] bg-stone-900/90 border border-stone-700 rounded-2xl ps-9 pe-4 py-2 text-xs text-white placeholder-stone-500 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            {/* Category Tabs */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1.5 custom-scrollbar">
              {categoryTabs.map(cat => {
                const isActive = activeCategory === cat.id;

                return (
                  <button
                    key={cat.id}
                    onClick={() => setActiveCategory(cat.id)}
                    className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer border ${
                      isActive
                        ? 'bg-amber-500 text-black border-amber-400 shadow-md'
                        : 'bg-stone-900 border-stone-800 text-stone-300 hover:text-white hover:border-amber-500/40'
                    }`}
                  >
                    <span>{cat.icon ? `${cat.icon} ` : ''}{isEn ? cat.label : cat.labelUrdu}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Food Items Grid - Visual Appetizing Cards for Mobile, Tablet & Desktop */}
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7 gap-3">
            {filteredItems.map(item => (
              <div
                key={item.id}
                className="p-2.5 rounded-2xl glass-card border border-stone-800 hover:border-amber-500/60 transition-all flex flex-col justify-between relative overflow-hidden group shadow-md"
              >
                <div>
                  {/* Photo */}
                  <div 
                    onClick={() => handleOpenItem(item)}
                    className="h-24 w-full rounded-xl overflow-hidden mb-2 bg-stone-900 border border-stone-800 relative cursor-pointer"
                  >
                    {item.image ? (
                      <img
                        src={item.image}
                        alt={item.name}
                        className="h-full w-full object-cover group-hover:scale-105 transition-transform"
                      />
                    ) : (
                      <div className="h-full w-full flex items-center justify-center text-stone-600">
                        <UtensilsCrossed className="h-6 w-6 text-amber-500/40" />
                      </div>
                    )}
                    {item.variants && item.variants.length > 0 && (
                      <span className="absolute bottom-1 start-1 px-1.5 py-0.5 rounded bg-black/80 text-amber-400 text-[11px] font-bold">
                        {item.variants.length} {isEn ? 'types' : 'اقسام'}
                      </span>
                    )}
                  </div>

                  {/* Title & Price */}
                  <h4 
                    onClick={() => handleOpenItem(item)}
                    className="text-xs font-bold text-white line-clamp-1 cursor-pointer group-hover:text-amber-400"
                  >
                    {isEn ? item.name : item.nameUrdu}
                  </h4>
                  <p className="text-[10px] text-amber-500/80 font-serif line-clamp-1">
                    {isEn ? item.nameUrdu : item.name}
                  </p>

                  <div className="mt-1 flex items-center justify-between">
                    <span className="text-xs font-black text-amber-400 money-num">
                      {formatMoney(item.variants && item.variants.length > 0 ? Math.min(...item.variants.map(v => v.price)) : item.price, settings)}
                    </span>
                  </div>

                  {/* Quick Portions or Varieties */}
                  {item.variants && item.variants.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => handleOpenItem(item)}
                      className="w-full mt-1.5 py-1 rounded-lg bg-amber-500/15 text-amber-400 border border-amber-500/30 text-[10px] font-bold hover:bg-amber-500 hover:text-black transition-colors"
                    >
                      {t('Choose Type', 'قسم منتخب کریں')}
                    </button>
                  ) : (item.portionType === 'half_full' || item.halfPrice) ? (
                    <div className="flex gap-1 mt-1.5">
                      <button
                        type="button"
                        onClick={() => handleAddPortionToCart(item, 'half')}
                        className="flex-1 py-1 rounded-lg bg-stone-800 hover:bg-amber-500 hover:text-black text-[11px] font-bold text-stone-300 text-center"
                      >
                        {t('Half', 'نصف')}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAddPortionToCart(item, 'full')}
                        className="flex-1 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500 hover:text-black text-[11px] font-bold text-amber-300 text-center"
                      >
                        {t('Full', 'فل')}
                      </button>
                    </div>
                  ) : null}
                </div>

                {/* Quick Add Button */}
                <button
                  type="button"
                  onClick={() => {
                    if (item.variants && item.variants.length > 0) {
                      handleOpenItem(item);
                    } else {
                      addToCartDirect(item);
                    }
                  }}
                  className="w-full min-h-[44px] mt-2 py-2 rounded-xl bg-stone-800 hover:bg-amber-500 hover:text-black text-stone-200 text-xs font-bold transition-all flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{t('Add', 'شامل کریں')}</span>
                </button>
              </div>
            ))}
          </div>

          {/* Sticky Bottom Cart Floating Bar (Always Visible when Cart > 0) */}
          {cart.length > 0 && (
            <div className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] lg:bottom-0 start-0 end-0 z-30 bg-stone-900/95 backdrop-blur-md border-t border-amber-500/40 p-3 shadow-2xl">
              <div className="w-full max-w-[1920px] 2xl:max-w-none mx-auto flex flex-wrap items-center justify-between gap-2 sm:gap-3 px-1 sm:px-4">
                <div 
                  onClick={() => setCartOpen(true)}
                  className="flex items-center gap-3 cursor-pointer min-w-0 flex-1"
                >
                  <div className="h-10 w-10 rounded-xl bg-amber-500 text-black flex items-center justify-center font-black text-sm relative">
                    <ShoppingBag className="h-5 w-5" />
                    <span className="absolute -top-1.5 -end-1.5 h-5 w-5 rounded-full bg-rose-500 text-white text-[10px] flex items-center justify-center font-bold">
                      {cart.reduce((s, i) => s + i.qty, 0)}
                    </span>
                  </div>

                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-black text-white">
                        {formatMoney(cartGrandTotal, settings)}
                      </span>
                      <span className="text-[10px] text-emerald-400 font-bold">
                        (+{formatMoney(waiterCommissionEarned, settings)} {t('My Commission', 'کمیشن')})
                      </span>
                    </div>
                    <p className="text-[10px] text-stone-400">
                      {isRoomService ? `Room ${roomNumberInput}` : `Table: ${selectedTable?.tableNumber || '1'}`} • {t('Tap to review items', 'آئٹمز دیکھنے کے لیے کلک کریں')}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap sm:flex-nowrap">
                  <button
                    type="button"
                    onClick={() => setCartOpen(true)}
                    className="px-2.5 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-bold cursor-pointer"
                  >
                    {t('Cart', 'کارٹ', 'السلة')}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSendKot('counter')}
                    className="px-3 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-black font-black text-xs shadow-md shadow-amber-500/25 transition-all active:scale-95 cursor-pointer flex items-center gap-1"
                    title={t('Send to Admin Counter for Review & KOT Purchi', 'کاؤنٹر کو بھیجیں برائے پرچی')}
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>{t('To Counter (Purchi)', 'کاؤنٹر پرچی', 'للكاشير')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSendKot('direct')}
                    className="px-3 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 text-white font-black text-xs shadow-md shadow-emerald-500/25 transition-all active:scale-95 cursor-pointer flex items-center gap-1"
                    title={t('Send directly to Kitchen KDS', 'براہ راست کچن')}
                  >
                    <ChefHat className="h-3.5 w-3.5" />
                    <span>{t('Direct KOT', 'براہ راست کچن', 'للمطبخ')}</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: MY ORDERS (LIVE KITCHEN STAGES & TIMERS) */}
      {activeTab === 'orders' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-black text-white">
              {t('Orders Placed by', 'آرڈرز درج کردہ بذریعہ:')} {loggedWaiter.name} ({myOrders.length})
            </h3>
            <button
              onClick={() => setOrders(dataService.getOrders())}
              className="p-1.5 rounded-xl text-stone-400 hover:text-amber-400 hover:bg-stone-800 flex items-center gap-1 text-xs"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>{t('Refresh', 'تازہ کریں')}</span>
            </button>
          </div>

          {myOrders.length === 0 ? (
            <div className="p-10 rounded-3xl glass-card border border-stone-800 text-center space-y-2 text-stone-500 text-xs">
              <ChefHat className="h-10 w-10 mx-auto opacity-30 text-amber-400" />
              <p>{t('No orders booked during this shift yet.', 'اس شفٹ میں ابھی تک کوئی آرڈر بک نہیں ہوا۔')}</p>
              <button
                onClick={() => setActiveTab('menu')}
                className="mt-2 px-4 py-2 rounded-xl bg-amber-500 text-black font-bold text-xs"
              >
                {t('Book First Order', 'پہلا آرڈر لیں')}
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {myOrders.map(order => {
                const isReady = order.status === 'ready';
                const isCompleted = order.status === 'completed';

                return (
                  <div
                    key={order.id}
                    className={`p-4 rounded-3xl glass-card border transition-all space-y-3 ${
                      isReady
                        ? 'border-emerald-500/50 bg-emerald-950/15 shadow-lg shadow-emerald-500/10'
                        : isCompleted
                        ? 'border-stone-800 bg-stone-900/60 opacity-80'
                        : 'border-amber-500/30 bg-stone-900/90'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="font-mono font-black text-sm text-white block">
                          {order.orderNumber}
                        </span>
                        <span className="text-xs text-stone-400">
                          {order.orderType === 'room_service' ? `Room ${order.roomNumber}` : `Table: ${order.tableNumber || 'N/A'}`} • {new Date(order.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className={`text-[10px] font-black uppercase px-2.5 py-1 rounded-full border ${
                          isReady
                            ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/50 animate-pulse'
                            : order.status === 'counter_review'
                            ? 'bg-amber-500/20 text-amber-300 border-amber-500/50 animate-pulse'
                            : order.status === 'kot_printed'
                            ? 'bg-purple-500/20 text-purple-400 border-purple-500/40'
                            : order.status === 'preparing'
                            ? 'bg-blue-500/20 text-blue-400 border-blue-500/40'
                            : isCompleted
                            ? 'bg-stone-800 text-stone-400 border-stone-700'
                            : 'bg-stone-800 text-stone-300 border-stone-700'
                        }`}>
                          {order.status === 'counter_review'
                            ? t('🕒 Counter Review', '🕒 کاؤنٹر پرچی کا انتظار', '🕒 بانتظار الكاشير')
                            : order.status === 'kot_printed'
                            ? t('👨‍🍳 KOT Dispatched', '👨‍🍳 کچن کو روانہ', '👨‍🍳 أرسلت للمطبخ')
                            : order.status === 'preparing'
                            ? t('🔥 Cooking in Kitchen', '🔥 پک رہا ہے', '🔥 قيد الطهي')
                            : isReady
                            ? t('🔔 READY TO SERVE', '🔔 کھانا تیار ہے', '🔔 جاهز للتقديم')
                            : isCompleted
                            ? t('✅ Completed', '✅ مکمل', '✅ مكتمل')
                            : order.status.replace('_', ' ')}
                        </span>
                      </div>
                    </div>

                    {/* Counter Review Notice */}
                    {order.status === 'counter_review' && (
                      <div className="p-2.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs flex items-center gap-2.5">
                        <Clock className="h-4 w-4 animate-spin text-amber-400 shrink-0" />
                        <div>
                          <p className="font-bold">
                            {t('Order Sent to Admin Counter (Awaiting KOT Purchi)', 'آرڈر مین کاؤنٹر کو روانہ ہو چکا ہے (پرچی کا انتظار)', 'تم إرسال الطلب للكاشير بانتظار طباعة الپرچی')}
                          </p>
                          <p className="text-[11px] text-amber-400/80">
                            {t('Cashier is reviewing order items to print KOT and forward to Cook.', 'کاؤنٹر مینیجر پرچی نکال کر کچن کک کو روانہ کرے گا۔', 'سيقوم الكاشير بمراجعة الأصناف وطباعة بون المطبخ.')}
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Food Ready Alert */}
                    {isReady && (
                      <div className="p-3 rounded-2xl bg-gradient-to-r from-emerald-500/20 to-teal-500/20 border border-emerald-500/60 text-emerald-300 text-xs flex items-center justify-between gap-2 shadow-lg animate-pulse">
                        <div className="flex items-center gap-2.5">
                          <Bell className="h-5 w-5 text-emerald-400 animate-bounce shrink-0" />
                          <div>
                            <span className="font-black block text-white text-xs sm:text-sm">
                              {t('🔔 FOOD READY IN KITCHEN!', '🔔 کھانا کچن میں تیار ہے!', '🔔 الطعام جاهز للاستلام!')}
                            </span>
                            <span className="text-[11px] text-emerald-300/90">
                              {t('Collect from chef & serve to Table / Room immediately.', 'کچن سے وصول کر کے فوری ٹیبل یا کمرے پر پیش کریں۔', 'استلم الطلب من الشيف وقدمه للزبون الآن.')}
                            </span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleMarkServed(order.id)}
                          className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs cursor-pointer shadow-md transition-all active:scale-95 shrink-0"
                        >
                          {t('Mark Served', 'پیش کر دیا', 'تم التقديم')}
                        </button>
                      </div>
                    )}

                    {/* Items List */}
                    <div className="space-y-1 bg-stone-950/70 p-2.5 rounded-xl border border-stone-800/80 text-xs">
                      {order.items.map((it, idx) => (
                        <div key={idx} className="flex justify-between items-center text-stone-300">
                          <span>
                            <strong className="text-amber-400">{it.qty}x</strong> {it.menuItem.name}
                            {it.selectedVariant && <span className="text-stone-400"> ({it.selectedVariant.name})</span>}
                            {it.portionSelected && <span className="text-stone-400"> ({it.portionSelected})</span>}
                          </span>
                          <span className="money-num text-stone-400">
                            {formatMoney(it.menuItem.price * it.qty, settings)}
                          </span>
                        </div>
                      ))}
                    </div>

                    {/* Financial Summary & Actions */}
                    <div className="flex items-center justify-between pt-1 text-xs">
                      <div>
                        <span className="text-stone-400 block">{t('Total Bill:', 'کل بل:')}</span>
                        <span className="text-sm font-black text-amber-400 money-num">
                          {formatMoney(order.totalAmount, settings)}
                        </span>
                      </div>

                      <div className="text-end">
                        <span className="text-stone-400 block">{t('My Commission:', 'میرا کمیشن:')}</span>
                        <span className="text-xs font-black text-emerald-400 money-num">
                          +{formatMoney(order.waiterCommission || Math.round((order.subtotal * (loggedWaiter.commissionRate || 0)) / 100), settings)}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {isReady && (
                          <button
                            type="button"
                            onClick={() => handleMarkServed(order.id)}
                            className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs cursor-pointer shadow-md transition-all active:scale-95"
                          >
                            {t('Mark Served', 'پیش کیا')}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: COMMISSION & SHIFT REPORT */}
      {activeTab === 'commission' && (
        <div className="space-y-4">
          <div className="p-5 rounded-3xl glass-card border border-amber-500/40 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-stone-800">
              <div>
                <h3 className="text-base font-black text-white">
                  {t('Shift & Commission Statement', 'شفٹ و کمیشن رپورٹ')}
                </h3>
                <p className="text-xs text-stone-400">
                  {loggedWaiter.name} ({loggedWaiter.employeeId}) • {t('Commission Rate:', 'کمیشن شرح:')}{' '}
                  <strong className="text-amber-400">{loggedWaiter.commissionRate}%</strong>
                </p>
              </div>
              <div className="p-3 rounded-2xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                <DollarSign className="h-6 w-6" />
              </div>
            </div>

            {/* Payout Breakdown Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="p-3 rounded-2xl bg-stone-900 border border-stone-800">
                <span className="text-[10px] text-stone-400 block">{t('Total Shift Orders', 'شفٹ آرڈرز')}</span>
                <span className="text-lg font-black text-white font-mono">
                  {waiterStats?.totalOrders || 0}
                </span>
              </div>

              <div className="p-3 rounded-2xl bg-stone-900 border border-stone-800">
                <span className="text-[10px] text-stone-400 block">{t('Total Revenue Generated', 'کل سیلز والیوم')}</span>
                <span className="text-lg font-black text-amber-400 money-num">
                  {formatMoney(waiterStats?.totalSales || 0, settings)}
                </span>
              </div>

              <div className="p-3 rounded-2xl bg-emerald-950/40 border border-emerald-500/40 col-span-2 sm:col-span-1">
                <span className="text-[10px] text-emerald-400 font-bold block">{t('Total Commission Earned', 'کل کمیشن کمائی')}</span>
                <span className="text-lg font-black text-emerald-300 money-num">
                  {formatMoney(waiterStats?.totalCommission || 0, settings)}
                </span>
              </div>
            </div>

            {/* Net Salary Projection */}
            <div className="p-4 rounded-2xl bg-stone-950 border border-stone-800 flex items-center justify-between text-xs">
              <div>
                <span className="text-stone-400 block">{t('Monthly Base Salary:', 'ماہانہ بنیادی تنخواہ:')}</span>
                <span className="font-bold text-white money-num">{formatMoney(loggedWaiter.baseSalary || 0, settings)}</span>
              </div>
              <div className="text-end">
                <span className="text-stone-400 block">{t('Projected Payout (Base + Commission):', 'تخمینہ شدہ کل ادائیگی:')}</span>
                <span className="text-base font-black text-emerald-400 money-num">
                  {formatMoney(((loggedWaiter.baseSalary || 0) + (waiterStats?.totalCommission || 0)), settings)}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: WIFI & LAN PAIRING */}
      {activeTab === 'wifi' && (
        <div className="p-6 rounded-3xl glass-card border border-cyan-500/30 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-cyan-500/20 text-cyan-400 border border-cyan-500/40 flex items-center justify-center mx-auto">
            <Wifi className="h-7 w-7" />
          </div>

          <div>
            <h3 className="text-lg font-black text-white">
              {t('Local WiFi LAN Mobile Pairing', 'لوکل وائی فائی ویٹر ایپ پیئرنگ')}
            </h3>
            <p className="text-xs text-stone-400 max-w-md mx-auto mt-1">
              {t(
                'Open your phone camera, scan this QR code, and take orders directly from tables with instant KDS dispatch!',
                'اپنے موبائل کیمرے سے کیو آر کوڈ اسکین کریں اور وائی فائی کے ذریعے ٹیبلز سے فوری آرڈر درج کریں۔'
              )}
            </p>
          </div>

          {qrDataUrl && (
            <div className="inline-block p-4 rounded-3xl bg-white shadow-xl">
              <img src={qrDataUrl} alt="LAN QR" className="w-44 h-44 mx-auto" />
            </div>
          )}

          <div className="space-y-1.5">
            <span className="text-xs text-stone-400 block">{t('Direct Browser URL:', 'براہ راست براؤزر لنک:')}</span>
            <code className="px-4 py-2 rounded-xl bg-stone-900 border border-stone-700 text-cyan-400 font-mono text-sm inline-block">
              {lanUrl}
            </code>
          </div>
        </div>
      )}

      {/* CART DRAWER MODAL */}
      {cartOpen && (
        <div 
          className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in"
          onClick={() => setCartOpen(false)}
        >
          <div 
            className="w-full max-w-lg bg-stone-900 rounded-t-3xl sm:rounded-3xl border border-amber-500/40 p-5 shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-stone-800">
              <div className="flex items-center gap-2">
                <ShoppingBag className="h-5 w-5 text-amber-400" />
                <h3 className="font-bold text-sm text-white">
                  {t('Review Order Cart', 'آرڈر کارٹ کی تفصیل')}
                </h3>
              </div>
              <button
                onClick={() => setCartOpen(false)}
                className="p-1.5 rounded-xl text-stone-400 hover:text-white hover:bg-stone-800 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-2 max-h-60 overflow-y-auto pe-1">
              {cart.map(item => {
                const unitPrice = resolveUnitPrice(item);
                const modSum = item.selectedModifiers.reduce((s, m) => s + m.price, 0);

                return (
                  <div key={item.id} className="p-3 rounded-2xl bg-stone-950 border border-stone-800 flex items-center justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <span className="font-bold text-xs text-white block truncate">
                        {item.menuItem.name}
                      </span>
                      {item.selectedVariant && (
                        <span className="text-[10px] text-amber-400 block font-bold">
                          {item.selectedVariant.name}
                        </span>
                      )}
                      {item.specialNotes && (
                        <span className="text-[11px] text-stone-400 italic block">
                          Note: {item.specialNotes}
                        </span>
                      )}
                      <span className="text-[11px] money-num text-stone-300">
                        {formatMoney((unitPrice + modSum) * item.qty, settings)}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => updateCartQty(item.id, -1)}
                        className="p-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 cursor-pointer"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="w-6 text-center font-mono font-bold text-xs text-white">
                        {item.qty}
                      </span>
                      <button
                        onClick={() => updateCartQty(item.id, 1)}
                        className="p-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                      <button
                        onClick={() => removeCartItem(item.id)}
                        className="p-1.5 rounded-lg text-stone-500 hover:text-rose-400 transition-colors ms-1 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Calculations */}
            <div className="p-3.5 rounded-2xl bg-stone-950/90 border border-stone-800 space-y-1.5 text-xs">
              <div className="flex justify-between text-stone-400">
                <span>{t('Subtotal', 'سب ٹوٹل')}:</span>
                <span className="money-num text-white">{formatMoney(cartSubtotal, settings)}</span>
              </div>
              <div className="flex justify-between text-stone-400">
                <span>{t('Service Charges', 'سروس چارجز')}:</span>
                <span className="money-num text-white">{formatMoney(serviceCharges, settings)}</span>
              </div>
              <div className="flex justify-between text-stone-400">
                <span>{t('GST / Tax', 'ٹیکس')}:</span>
                <span className="money-num text-white">{formatMoney(taxAmount, settings)}</span>
              </div>
              <div className="flex justify-between text-base font-black text-amber-400 pt-1.5 border-t border-stone-800">
                <span>{t('Grand Total', 'کل رقم')}:</span>
                <span className="money-num">{formatMoney(cartGrandTotal, settings)}</span>
              </div>
              <div className="flex justify-between text-xs font-bold text-emerald-400 pt-1">
                <span>{t('Your Commission on this Order', 'آپ کا کمیشن')}:</span>
                <span className="money-num">+{formatMoney(waiterCommissionEarned, settings)} ({loggedWaiter.commissionRate}%)</span>
              </div>
            </div>

            {/* Confirm Send */}
            <div className="space-y-2 pt-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleSendKot('counter')}
                  className="py-3 rounded-2xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-black font-black text-xs sm:text-sm shadow-lg shadow-amber-500/25 transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-2"
                >
                  <Send className="h-4 w-4" />
                  <span>{t('Send to Counter (Purchi)', 'کاؤنٹر کو بھیجیں (پرچی)', 'إرسال للكاشير (الپرچی)')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSendKot('direct')}
                  className="py-3 rounded-2xl bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 text-white font-black text-xs sm:text-sm shadow-lg shadow-emerald-500/25 transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-2"
                >
                  <ChefHat className="h-4 w-4" />
                  <span>{t('Direct Kitchen KDS', 'براہ راست کچن بھیجیں', 'مباشرة للمطبخ')}</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => setCart([])}
                className="w-full py-2 rounded-xl bg-stone-800/80 hover:bg-stone-700 text-stone-400 hover:text-stone-200 text-xs font-bold cursor-pointer transition-colors"
              >
                {t('Clear Cart', 'کارٹ خالی کریں', 'إفراغ السلة')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VARIANT / MODIFIER SELECTION MODAL */}
      {selectedItemForModal && (
        <div className="fixed inset-0 z-[70] bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 animate-in fade-in">
          <div className="w-full max-w-md bg-stone-900 rounded-3xl border border-amber-500/40 p-5 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-stone-800">
              <div className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-amber-400" />
                <h3 className="font-bold text-sm text-white">
                  {selectedItemForModal.name}
                </h3>
              </div>
              <button
                onClick={() => setSelectedItemForModal(null)}
                className="p-1 rounded-lg text-stone-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Variants Options */}
            {selectedItemForModal.variants && selectedItemForModal.variants.length > 0 && (
              <div className="space-y-2">
                <label className="text-xs font-bold text-stone-300 block">
                  {t('Select Variety / Type:', 'قسم منتخب کریں:')}
                </label>
                <div className="space-y-1.5">
                  {selectedItemForModal.variants.map(variant => {
                    const isSelected = activeVariant?.id === variant.id;
                    return (
                      <div
                        key={variant.id}
                        onClick={() => setActiveVariant(variant)}
                        className={`p-2.5 rounded-xl border flex items-center justify-between cursor-pointer transition-all ${
                          isSelected
                            ? 'bg-amber-500/20 border-amber-500 text-white font-bold shadow-sm'
                            : 'bg-stone-950 border-stone-800 text-stone-300 hover:border-stone-700'
                        }`}
                      >
                        <div>
                          <span className="text-xs block">{variant.name}</span>
                          {variant.nameUrdu && <span className="text-[10px] text-amber-500/80 font-serif block">{variant.nameUrdu}</span>}
                        </div>
                        <span className="money-num text-amber-400 font-bold text-xs">
                          {formatMoney(variant.price, settings)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Kitchen Notes */}
            <div className="space-y-1">
              <label className="text-xs font-bold text-stone-300 block">
                {t('Kitchen Instructions:', 'کچن کے لیے ہدایات:')}
              </label>
              <input
                type="text"
                placeholder={t('e.g. Less spicy, well-done, extra sauce...', 'مثلاً: کم مرچ، تیز ساس...')}
                value={specialNotesInput}
                onChange={(e) => setSpecialNotesInput(e.target.value)}
                className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-xs text-white"
              />
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={handleConfirmCustomItem}
                className="flex-1 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-black text-xs shadow-md"
              >
                {t('Add to Cart', 'کارٹ میں شامل کریں')}
              </button>
              <button
                type="button"
                onClick={() => setSelectedItemForModal(null)}
                className="px-4 py-3 rounded-xl bg-stone-800 text-stone-300 text-xs font-bold"
              >
                {t('Cancel', 'منسوخ')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* KOT Ticket Modal */}
      <KotModal kot={activeKot} onClose={() => setActiveKot(null)} />
    </div>
  );
};
