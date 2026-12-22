import React, { useState, useMemo, useEffect, useRef, useDeferredValue, useCallback } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { 
  MenuItem, 
  MenuItemCategory, 
  CartItem, 
  OrderType, 
  MenuItemVariant, 
  MenuItemModifier, 
  RestaurantOrder, 
  KotTicket,
  SpicyLevel,
  PortionType,
  MenuCategory,
  KitchenStation,
  RecipeBOMItem,
  HeldBill,
} from '../../types';
import { dataService } from '../../services/dataService';
import { formatMoney } from '../../utils/money';
import { computeBill, clampDiscount, computeSubtotal, resolveUnitPrice } from '../../utils/billing';
import { buildComboCartItem, comboActiveOn, comboRegularPrice, comboSavings } from '../../utils/advanced';
import type { ComboDeal } from '../../types';
import { createWhatsAppLink } from '../../utils/whatsapp';
import {
  posCartStore,
  posCartContextKey,
  type PosCartContext,
  type PosCartState,
} from '../../utils/posCartStore';
import { KotModal } from './KotModal';
import { InlineAdd, createTableInline, createStaffInline, createRoomInline, createRawInline } from '../common/InlineAdd';
import { ReceiptModal } from './ReceiptModal';
import { useBodyScrollLock } from '../../utils/useBodyScrollLock';
import { 
  Search, 
  UtensilsCrossed, 
  Flame, 
  Clock, 
  Plus, 
  Minus, 
  Trash2, 
  ChefHat, 
  Receipt, 
  Sparkles, 
  Bike, 
  ShoppingBag, 
  Building2, 
  User, 
  Phone, 
  MapPin, 
  X, 
  Check, 
  Layers,
  Barcode,
  Scan,
  Camera,
  CheckCircle2,
  Edit,
  Upload,
  UserCheck,
  Percent,
  Image as ImageIcon,
  DollarSign,
  Tag,
  AlertTriangle,
  Printer,
  Bell,
  Send,
  FileText,
  CheckCheck,
  PauseCircle,
  PlayCircle,
  Split,
  ShieldAlert,
  Ban,
  Package,
  Award,
} from 'lucide-react';

interface MenuPosViewProps {
  selectedTableId?: string;
  onOrderCompleted?: () => void;
}

export const MenuPosView: React.FC<MenuPosViewProps> = ({ 
  selectedTableId,
  onOrderCompleted 
}) => {
  const { isEn, t } = useLanguage();
  const settings = dataService.getSettings();
  const tables = dataService.getTables();
  const hotelRooms = dataService.getHotelRooms().filter(r => r.status === 'occupied');
  const employees = dataService.getEmployees().filter(e => e.isActive);

  // Cart persistence: App unmounts this view on tab switches, so the
  // working cart lives in posCartStore (one cart per order context —
  // per dine-in table, takeaway, delivery, per room). Restore the last
  // context (or the table the user just opened from Tables) and its cart.
  const lastPosContext = posCartStore.getLastContext();
  const initialPosContext: PosCartContext = selectedTableId
    ? { orderType: 'dine_in', tableId: selectedTableId, roomNumber: lastPosContext?.roomNumber }
    : (lastPosContext ?? { orderType: 'dine_in', tableId: tables[0]?.id || '' });
  const initialTableId = initialPosContext.tableId && tables.some(t => t.id === initialPosContext.tableId)
    ? initialPosContext.tableId
    : (tables[0]?.id || '');
  const initialRoomNumber = initialPosContext.roomNumber && hotelRooms.some(r => r.roomNumber === initialPosContext.roomNumber)
    ? initialPosContext.roomNumber
    : (hotelRooms[0]?.roomNumber || '');
  const resolvedInitialContext: PosCartContext = {
    orderType: initialPosContext.orderType,
    tableId: initialTableId,
    roomNumber: initialRoomNumber,
  };
  // Re-resolve dish snapshots against the current menu so restored carts
  // bill at today's prices/variants; unknown dishes keep their snapshot.
  const refreshCartMenuSnapshots = (state: PosCartState): PosCartState => {
    if (state.items.length === 0) return state;
    const freshMenu = dataService.getMenuItems();
    return {
      ...state,
      items: state.items.map(item => {
        // Portion lines carry a baked price snapshot (unitPrice + menuItem
        // copy priced at the portion rate); refreshing the menuItem would
        // reprice them at the full rate. Keep those snapshots untouched.
        if (item.unitPrice !== undefined) return item;
        const fresh = freshMenu.find(m => m.id === item.menuItem.id);
        if (!fresh) return item;
        const freshVariant = item.selectedVariant
          ? (fresh.variants || []).find(v => v.id === item.selectedVariant!.id) || item.selectedVariant
          : item.selectedVariant;
        const freshModifiers = item.selectedModifiers.map(mod =>
          (fresh.modifiers || []).find(m => m.id === mod.id) || mod
        );
        return { ...item, menuItem: fresh, selectedVariant: freshVariant, selectedModifiers: freshModifiers };
      }),
    };
  };
  const initialCartState = refreshCartMenuSnapshots(posCartStore.get(posCartContextKey(resolvedInitialContext)));

  const [menuItems, setMenuItems] = useState<MenuItem[]>(() => dataService.getMenuItems());
  const currentUser = dataService.getCurrentUser();
  const initialWaiterId = (currentUser && (currentUser.role === 'waiter' || currentUser.role === 'captain'))
    ? currentUser.employeeId
    : (employees.find(e => e.role === 'waiter' || e.role === 'captain')?.employeeId || employees[0]?.employeeId || 'EMP-101');
  const [selectedWaiterId, setSelectedWaiterId] = useState<string>(
    initialCartState.waiterId && employees.some(e => e.employeeId === initialCartState.waiterId || e.id === initialCartState.waiterId)
      ? initialCartState.waiterId
      : initialWaiterId
  );

  useEffect(() => {
    const handleUserSync = (e: any) => {
      const u = e.detail || dataService.getCurrentUser();
      if (u && (u.role === 'waiter' || u.role === 'captain')) {
        setSelectedWaiterId(u.employeeId);
      }
    };
    window.addEventListener('restaurant_user_changed', handleUserSync);
    return () => window.removeEventListener('restaurant_user_changed', handleUserSync);
  }, []);

  // Search & Category
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState<MenuItemCategory | 'all'>('all');
  const [categories, setCategories] = useState<MenuCategory[]>(() => dataService.getCategories());
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<MenuCategory | null>(null);
  const [categoryFormData, setCategoryFormData] = useState<{ name: string; nameUrdu: string; icon: string }>({
    name: '',
    nameUrdu: '',
    icon: '🍽️'
  });
  const [deleteConfirmDish, setDeleteConfirmDish] = useState<MenuItem | null>(null);
  const [deleteConfirmCategory, setDeleteConfirmCategory] = useState<MenuCategory | null>(null);

  // Barcode Scanner State
  const [barcodeInput, setBarcodeInput] = useState('');
  const [barcodeModalOpen, setBarcodeModalOpen] = useState(false);
  const [scanToast, setScanToast] = useState<{ message: string; sub?: string } | null>(null);
  const barcodeScanBuffer = useRef<string>('');
  const lastKeyTime = useRef<number>(0);

  // Order Details (restored from the persisted cart context above)
  const [orderType, setOrderType] = useState<OrderType>(resolvedInitialContext.orderType);
  const [currentTableId, setCurrentTableId] = useState<string>(initialTableId);
  const [currentRoomNumber, setCurrentRoomNumber] = useState<string>(initialRoomNumber);
  const [customerName, setCustomerName] = useState<string>(initialCartState.customerName);
  const [customerPhone, setCustomerPhone] = useState<string>(initialCartState.customerPhone);
  const [deliveryAddress, setDeliveryAddress] = useState<string>(initialCartState.deliveryAddress);
  const [deliveryLocationUrl, setDeliveryLocationUrl] = useState<string>(initialCartState.deliveryLocationUrl);
  const [selectedRiderId, setSelectedRiderId] = useState<string>(initialCartState.riderId);
  const [isCapturingGps, setIsCapturingGps] = useState<boolean>(false);

  // Cart State (persisted per context via posCartStore — see below)
  const [cart, setCart] = useState<CartItem[]>(initialCartState.items);
  const [discountAmount, setDiscountAmount] = useState<number>(initialCartState.discount);

  // Variant/Modifier Modal
  const [selectedItemForModal, setSelectedItemForModal] = useState<MenuItem | null>(null);
  const [activeVariant, setActiveVariant] = useState<MenuItemVariant | undefined>(undefined);
  const [activeModifiers, setActiveModifiers] = useState<MenuItemModifier[]>([]);
  const [specialNotesInput, setSpecialNotesInput] = useState<string>('');

  // Add/Edit Dish Modal State
  const [dishModalOpen, setDishModalOpen] = useState(false);
  const [editingDish, setEditingDish] = useState<MenuItem | null>(null);
  const [dishVariants, setDishVariants] = useState<MenuItemVariant[]>([]);
  const [dishModifiers, setDishModifiers] = useState<MenuItemModifier[]>([]);
  const [dishRecipeBom, setDishRecipeBom] = useState<RecipeBOMItem[]>([]);
  const [heldOrders, setHeldOrders] = useState<HeldBill[]>(() => dataService.getHeldOrders());
  const [heldModalOpen, setHeldModalOpen] = useState(false);
  const [splitModalOpen, setSplitModalOpen] = useState(false);
  const [splitCashAmt, setSplitCashAmt] = useState<number>(0);
  const [splitCardAmt, setSplitCardAmt] = useState<number>(0);
  const [splitOnlineAmt, setSplitOnlineAmt] = useState<number>(0);
  const [tableSettleModalOpen, setTableSettleModalOpen] = useState<boolean>(false);
  const [voidTargetOrder, setVoidTargetOrder] = useState<RestaurantOrder | null>(null);
  const [voidPinInput, setVoidPinInput] = useState('');
  const [voidReasonInput, setVoidReasonInput] = useState('');
  const [voidErrorMsg, setVoidErrorMsg] = useState('');
  const [rawTick, setRawTick] = useState(0);
  const rawMaterialsList = useMemo(() => dataService.getRawMaterials(), [dishModalOpen, rawTick]);
  const [dishFormData, setDishFormData] = useState<Partial<MenuItem>>({
    name: '',
    nameUrdu: '',
    category: 'karahi',
    station: 'kitchen',
    price: 1200,
    costPrice: 700,
    portionType: 'half_full',
    halfPrice: 650,
    fullPrice: 1200,
    spicyLevel: 'medium',
    prepTimeMins: 20,
    calories: 550,
    image: '',
    description: '',
    barcode: '',
    isAvailable: true
  });
  const dishImageInputRef = useRef<HTMLInputElement>(null);

  const [activeKot, setActiveKot] = useState<KotTicket | null>(null);
  const [activeReceipt, setActiveReceipt] = useState<RestaurantOrder | null>(null);
  const [orders, setOrders] = useState<RestaurantOrder[]>(() => dataService.getOrders());

  useEffect(() => {
    const refreshMenuAndDb = () => {
      setMenuItems(dataService.getMenuItems());
      setCategories(dataService.getCategories());
      setOrders(dataService.getOrders());
      setHeldOrders(dataService.getHeldOrders());
    };
    window.addEventListener('restaurant_menu_updated', refreshMenuAndDb);
    window.addEventListener('restaurant_db_ready', refreshMenuAndDb);
    // Round 14: incremental KOTs arriving via waiter/KDS paths dispatch
    // restaurant_data_updated; without this the POS orders state (and the
    // settle total) went stale while settleOrder used the fresh record.
    window.addEventListener('restaurant_data_updated', refreshMenuAndDb);
    return () => {
      window.removeEventListener('restaurant_menu_updated', refreshMenuAndDb);
      window.removeEventListener('restaurant_db_ready', refreshMenuAndDb);
      window.removeEventListener('restaurant_data_updated', refreshMenuAndDb);
    };
  }, []);

  // Active Dining Order for selected table (if occupied)
  const activeTableOrder = useMemo(() => {
    if (orderType !== 'dine_in' || !currentTableId) return null;
    const t = tables.find(tbl => tbl.id === currentTableId);
    if (!t || t.status !== 'occupied') return null;
    if (t.currentOrderId) {
      const match = orders.find(o => o.id === t.currentOrderId && o.status !== 'completed' && o.status !== 'cancelled');
      if (match) return match;
    }
    return orders.find(o => o.tableId === currentTableId && o.status !== 'completed' && o.status !== 'cancelled') || null;
  }, [currentTableId, orderType, tables, orders]);

  // Round 15 (D1): POS must never show a stale running bill after its OWN
  // KOT. Refresh orders from dataService after every KOT action and when
  // the KOT modal closes, and derive the displayed bill from the fresh
  // order's ITEMS (items are the truth, like the settle panel).
  const refreshOrders = () => setOrders(dataService.getOrders());
  const freshActiveOrder = activeTableOrder
    ? (dataService.getOrders().find(o => o.id === activeTableOrder.id) || activeTableOrder)
    : null;
  const runningBill = freshActiveOrder ? computeBill({
    subtotal: computeSubtotal(freshActiveOrder.items || []),
    discount: freshActiveOrder.discount || 0,
    gstRate: freshActiveOrder.gstRateSnapshot ?? settings.gstRate,
    serviceChargeRate: freshActiveOrder.serviceRateSnapshot ?? settings.serviceChargeRate,
    serviceApplies: freshActiveOrder.orderType === 'dine_in',
    deliveryFee: freshActiveOrder.deliveryFee || 0,
  }) : null;
  const runningDishCount = freshActiveOrder ? (freshActiveOrder.items || []).reduce((s, it) => s + it.qty, 0) : 0;

  const handlePrintActiveTableBill = () => {
    if (freshActiveOrder) {
      setActiveReceipt(freshActiveOrder);
    }
  };

  useEffect(() => { refreshOrders(); }, [currentTableId]);

  const [tableSettleAmount, setTableSettleAmount] = useState<string>('');
  const [tableTendered, setTableTendered] = useState<string>('');
  const handleSettleActiveTable = (method: 'cash' | 'card' | 'online' | 'khata' = 'cash') => {
    if (!activeTableOrder) return;
    const amt = tableSettleAmount.trim() === '' ? undefined : Math.max(0, Math.round(Number(tableSettleAmount) || 0));
    const tendered = tableTendered.trim() === '' ? undefined : Math.max(0, Math.round(Number(tableTendered) || 0));
    const settled = dataService.settleOrder(activeTableOrder.id, method, undefined, false, {
      amount: amt,
      tendered,
      khataParty: activeTableOrder.customerName && activeTableOrder.customerName !== 'Walk-in Guest' ? activeTableOrder.customerName : (customerName.trim() || `Table ${activeTableOrder.tableNumber || ''} Guest`),
      khataPhone: activeTableOrder.customerPhone || customerPhone || undefined,
    });
    if (!settled) {
      setScanToast({
        message: isEn ? 'Settlement rejected — order already settled or cancelled.' : 'ادائیگی مسترد — آرڈر پہلے ہی مکمل/منسوخ ہے۔',
        sub: `#${activeTableOrder.orderNumber}`
      });
      setTimeout(() => setScanToast(null), 4000);
      setOrders(dataService.getOrders());
      setTableSettleModalOpen(false);
      return;
    }
    const updated = dataService.getOrders();
    setOrders(updated);
    setTableSettleAmount(''); setTableTendered('');
    if (settled.paymentStatus === 'partial') {
      setScanToast({
        message: isEn ? `Partial payment recorded — remaining ${formatMoney(settled.totalAmount - (settled.paidAmount || 0), settings)}` : `جزوی ادائیگی درج — باقی ${formatMoney(settled.totalAmount - (settled.paidAmount || 0), settings)}`,
        sub: `Paid via ${method.toUpperCase()}`
      });
      setTimeout(() => setScanToast(null), 4000);
      return;
    }
    setTableSettleModalOpen(false);
    setActiveReceipt(settled);
    // Table freed: its working cart (unsent add-ons) belongs to the guests
    // who just left — clear that context so it never greets the next party.
    if (activeTableOrder.tableId) {
      posCartStore.clear(posCartContextKey({ orderType: 'dine_in', tableId: activeTableOrder.tableId }));
      if (cartContextKey === posCartContextKey({ orderType: 'dine_in', tableId: activeTableOrder.tableId })) {
        setCart([]);
        setDiscountAmount(0);
        setDiscountApproved(false);
      }
    }
    setScanToast({
      message: isEn ? `Table settled & freed!` : `ٹیبل کا بل موصول ہو گیا، ٹیبل اب خالی ہے!`,
      sub: `Paid via ${method.toUpperCase()}${(settled.changeReturned || 0) > 0 ? ` · Change ${formatMoney(settled.changeReturned || 0, settings)}` : ''}`
    });
    setTimeout(() => setScanToast(null), 3000);
    if (onOrderCompleted) onOrderCompleted();
  };

    const handleAddIncrementalKotToTable = () => {
    if (!activeTableOrder || cart.length === 0) return;
    // Append through the service: it re-reads the FRESH stored order (items
    // a waiter added after our last refresh survive), recomputes the bill
    // from all items, deducts stock for the new batch only, and writes the
    // KOT with modifiers + portion in the notes.
    const { order: updatedOrder, kot: incrementalKot } = dataService.appendItemsToOrder(
      activeTableOrder.id,
      cart,
      { discount: (activeTableOrder.discount || 0) + effectiveDiscount }
    );
    setOrders(dataService.getOrders());
    refreshOrders();
    setActiveKot(incrementalKot);
    setCart([]);
    setDiscountAmount(0);
    setDiscountApproved(false);
    setScanToast({
      message: isEn ? 'Additional KOT Sent to Kitchen!' : 'اضافی KOT کچن کو روانہ ہو گئی!',
      sub: `KOT #${incrementalKot.kotNumber}`
    });
    setTimeout(() => setScanToast(null), 3500);
  };

  // Current assigned waiter & commission preview
  const currentWaiter = employees.find(e => e.employeeId === selectedWaiterId || e.id === selectedWaiterId) || employees[0];

  // Audio Chime on Barcode Scan
  const playBeep = () => {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.setValueAtTime(1200, ctx.currentTime);
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.12);
      osc.start();
      osc.stop(ctx.currentTime + 0.12);
    } catch {}
  };

  // Pending Waiter Orders Workflow (Waiter Mobile -> Admin Counter Review & Purchi -> Kitchen KDS)
  const [pendingWaiterOrders, setPendingWaiterOrders] = useState<RestaurantOrder[]>(() => dataService.getPendingWaiterOrders());
  const [waiterOrderModalOpen, setWaiterOrderModalOpen] = useState(false);

  useEffect(() => {
    const syncInterval = setInterval(() => {
      const pending = dataService.getPendingWaiterOrders();
      setPendingWaiterOrders(prev => {
        if (pending.length > prev.length) {
          playBeep();
        }
        return pending;
      });
    }, 3000);
    return () => clearInterval(syncInterval);
  }, []);

  const handleApproveWaiterOrder = (orderId: string) => {
    const res = dataService.approveWaiterOrder(orderId);
    if (res?.kot) {
      setActiveKot(res.kot);
    }
    const updated = dataService.getPendingWaiterOrders();
    setPendingWaiterOrders(updated);
    setScanToast({
      message: isEn ? `KOT Purchi Generated for Order ${orderId}` : `آرڈر کی KOT پرچی تیار ہو کر کچن روانہ ہو گئی!`,
      sub: `Dispatched to Kitchen KDS`
    });
    setTimeout(() => setScanToast(null), 3000);
  };

  const handleRejectWaiterOrder = (orderId: string) => {
    dataService.updateOrderStatus(orderId, 'cancelled');
    const updated = dataService.getPendingWaiterOrders();
    setPendingWaiterOrders(updated);
    setOrders(dataService.getOrders());
    setScanToast({
      message: isEn ? `Order ${orderId} Rejected & Stock Restored` : `آرڈر منسوخ کر کے اسٹاک بحال کر دیا گیا`,
      sub: `Cancelled`
    });
    setTimeout(() => setScanToast(null), 3000);
  };

  // Hardware Barcode Scanner Listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName) && !barcodeScanBuffer.current) {
        return;
      }

      const now = Date.now();
      const diff = now - lastKeyTime.current;
      lastKeyTime.current = now;

      if (diff > 80 && barcodeScanBuffer.current.length > 0) {
        barcodeScanBuffer.current = '';
      }

      if (e.key === 'Enter') {
        if (barcodeScanBuffer.current.trim().length >= 2) {
          e.preventDefault();
          handleProcessBarcode(barcodeScanBuffer.current.trim());
          barcodeScanBuffer.current = '';
        }
      } else if (e.key.length === 1) {
        barcodeScanBuffer.current += e.key;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [menuItems]);

  const handleProcessBarcode = (code: string) => {
    const cleanCode = code.trim().toLowerCase();
    const matched = menuItems.find(
      item => (item.barcode && item.barcode.toLowerCase() === cleanCode) || item.id.toLowerCase() === cleanCode
    );

    if (matched) {
      playBeep();
      if (!matched.isAvailable) {
        setScanToast({ message: isEn ? 'Item is sold out.' : 'یہ آئٹم ختم ہے۔' });
        setTimeout(() => setScanToast(null), 2500);
        return;
      }
      if (matched.portionType === 'half_full' || (matched.modifiers && matched.modifiers.length > 0)) {
        handleOpenItem(matched);
        return;
      }
      addToCartDirect(matched);
      setScanToast({
        message: isEn ? `Scanned: ${matched.name}` : `بارکوڈ اسکین: ${matched.nameUrdu}`,
        sub: formatMoney(matched.price, settings)
      });
      setTimeout(() => setScanToast(null), 3000);
      setBarcodeInput('');
      setBarcodeModalOpen(false);
    } else {
      setScanToast({
        message: isEn ? `No dish found for barcode: "${code}"` : `اس بارکوڈ کا کھانا نہیں ملا: "${code}"`,
        sub: isEn ? 'Please check menu or enter manually' : 'براہ کرم کوڈ چیک کریں'
      });
      setTimeout(() => setScanToast(null), 3500);
    }
  };

  const CATEGORY_ICON_EMOJI: Record<string, string> = {
    Flame: '🔥',
    Utensils: '🍲',
    Sandwich: '🍔',
    Coffee: '🥤',
    Bowl: '🥢',
    IceCream: '🍨',
    Sparkles: '✨',
  };

  const categoryTabs = useMemo(() => {
    const list: { id: MenuItemCategory | 'all'; label: string; labelUrdu: string; icon?: string }[] = [
      { id: 'all', label: 'All Items', labelUrdu: 'تمام کھانے', icon: '🍽️' }
    ];
    categories.forEach(c => {
      const rawIcon = c.icon || '🍽️';
      const resolvedIcon = CATEGORY_ICON_EMOJI[rawIcon] || rawIcon;
      list.push({
        id: c.id,
        label: c.name,
        labelUrdu: c.nameUrdu,
        icon: resolvedIcon
      });
    });
    return list;
  }, [categories]);

  const handleOpenCategoryManager = () => {
    setEditingCategory(null);
    setCategoryFormData({ name: '', nameUrdu: '', icon: '🍽️' });
    setCategoryModalOpen(true);
  };

  const handleEditCategory = (cat: MenuCategory) => {
    setEditingCategory(cat);
    setCategoryFormData({
      name: cat.name,
      nameUrdu: cat.nameUrdu,
      icon: cat.icon || '🍽️'
    });
  };

  const handleSaveCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!categoryFormData.name.trim()) return;

    const catId = editingCategory 
      ? editingCategory.id 
      : categoryFormData.name.trim().toLowerCase().replace(/[^a-z0-9]/g, '_');

    const catToSave: MenuCategory = {
      id: catId,
      name: categoryFormData.name.trim(),
      nameUrdu: categoryFormData.nameUrdu.trim() || categoryFormData.name.trim(),
      icon: categoryFormData.icon || '🍽️'
    };

    dataService.saveCategory(catToSave);
    const updated = dataService.getCategories();
    setCategories(updated);
    setEditingCategory(null);
    setCategoryFormData({ name: '', nameUrdu: '', icon: '🍽️' });
    setScanToast({
      message: isEn ? `Category "${catToSave.name}" saved!` : `کیٹیگری "${catToSave.nameUrdu}" محفوظ ہوگئی!`
    });
  };

  const handleDeleteCategory = (cat: MenuCategory) => {
    setDeleteConfirmCategory(cat);
  };

  const handleConfirmDeleteCategory = () => {
    if (!deleteConfirmCategory) return;
    dataService.deleteCategory(deleteConfirmCategory.id);
    const updated = dataService.getCategories();
    setCategories(updated);
    if (activeCategory === deleteConfirmCategory.id) {
      setActiveCategory('all');
    }
    setDeleteConfirmCategory(null);
    setScanToast({
      message: isEn ? `Category removed` : `کیٹیگری حذف کر دی گئی`
    });
  };

  const handleDeleteDish = (dish: MenuItem) => {
    setDeleteConfirmDish(dish);
  };

  const handleConfirmDeleteDish = () => {
    if (!deleteConfirmDish) return;
    dataService.deleteMenuItem(deleteConfirmDish.id);
    setMenuItems(dataService.getMenuItems());
    setDeleteConfirmDish(null);
    setScanToast({
      message: isEn ? `Dish "${deleteConfirmDish.name}" deleted` : `ڈش "${deleteConfirmDish.nameUrdu}" حذف کر دی گئی`
    });
  };

  // Deferred search keeps keystrokes instant on long menus: the input
  // updates immediately, the (heavier) grid filter follows a frame later.
  const deferredSearch = useDeferredValue(search);
  const filteredItems = useMemo(() => {
    const q = deferredSearch.toLowerCase().trim();
    return menuItems.filter(item => {
      const matchCategory = activeCategory === 'all' || item.category === activeCategory;
      const matchSearch = !q ||
        item.name.toLowerCase().includes(q) ||
        item.nameUrdu.includes(q) ||
        (item.barcode && item.barcode.toLowerCase().includes(q));
      return matchCategory && matchSearch;
    });
  }, [menuItems, activeCategory, deferredSearch]);

  // Category counts computed once per menu change (was: one full filter
  // per category button on every render, in three separate maps).
  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    menuItems.forEach(m => counts.set(m.category, (counts.get(m.category) ?? 0) + 1));
    return counts;
  }, [menuItems]);
  const catCountFor = useCallback(
    (catId: string) => (catId === 'all' ? menuItems.length : (categoryCounts.get(catId) ?? 0)),
    [categoryCounts, menuItems.length],
  );

  const cartItemCount = useMemo(() => cart.reduce((s, i) => s + i.qty, 0), [cart]);

  // Speed keys: "/" jumps to dish search from anywhere on POS (unless the
  // cashier is already typing in a field); Escape clears the search.
  const searchInputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = !!target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);
      if (e.key === '/' && !typing) {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      } else if (e.key === 'Escape' && target === searchInputRef.current && search) {
        setSearch('');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [search]);

  const handleOpenItem = (item: MenuItem) => {
    if (item.isAvailable === false) {
      setScanToast({
        message: isEn ? `"${item.name}" is marked Sold Out (86)` : `"${item.nameUrdu}" اس وقت اسٹاک میں دستیاب نہیں ہے`,
        sub: isEn ? 'Toggle availability on card to sell' : 'دستیاب کرنے کے لیے کارڈ پر کلک کریں',
      });
      setTimeout(() => setScanToast(null), 2500);
      return;
    }
    if ((item.variants && item.variants.length > 0) || (item.modifiers && item.modifiers.length > 0)) {
      setSelectedItemForModal(item);
      setActiveVariant(item.variants ? item.variants[0] : undefined);
      setActiveModifiers([]);
      setSpecialNotesInput('');
    } else {
      addToCartDirect(item);
    }
  };

  const handleToggleAvailability = (item: MenuItem) => {
    const updated = dataService.toggleMenuItemAvailability(item.id);
    setMenuItems(dataService.getMenuItems());
    if (updated) {
      setScanToast({
        message: updated.isAvailable
          ? (isEn ? `"${updated.name}" marked IN STOCK` : `"${updated.nameUrdu}" اب دستیاب ہے`)
          : (isEn ? `"${updated.name}" marked SOLD OUT (86)` : `"${updated.nameUrdu}" ختم (Sold Out) نشان زد ہوگیا`),
      });
      setTimeout(() => setScanToast(null), 2200);
    }
  };

  const activeCombos: ComboDeal[] = dataService.getCombos().filter(c => comboActiveOn(c, new Date()));

  const addComboToCart = (combo: ComboDeal) => {
    const line = buildComboCartItem(combo, dataService.getMenuItems(), dataService.getRawMaterials());
    setCart(prev => {
      const existing = prev.find(c => c.comboId === combo.id);
      if (existing) return prev.map(c => c === existing ? { ...c, qty: c.qty + 1 } : c);
      return [...prev, line];
    });
    playBeep();
    setScanToast({
      message: `${isEn ? combo.name : (combo.nameUrdu || combo.name)} Added!`,
      sub: formatMoney(combo.comboPrice, settings),
    });
    setTimeout(() => setScanToast(null), 1800);
  };

  const addToCartDirect = (item: MenuItem) => {
    setCart(prev => {
      const existing = prev.find(c => c.menuItem.id === item.id && !c.selectedVariant && c.selectedModifiers.length === 0 && !c.portionSelected);
      if (existing) {
        return prev.map(c => c === existing ? { ...c, qty: c.qty + 1 } : c);
      }
      return [...prev, {
        id: `cart_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        menuItem: item,
        qty: 1,
        selectedModifiers: []
      }];
    });
  };

  const handleAddPortionToCart = (item: MenuItem, portion: 'half' | 'full') => {
    const unitPrice = portion === 'half' ? (item.halfPrice || Math.round(item.price * 0.55)) : (item.fullPrice || item.price);
    setCart(prev => {
      const existing = prev.find(c => c.menuItem.id === item.id && c.portionSelected === portion);
      if (existing) {
        return prev.map(c => c === existing ? { ...c, qty: c.qty + 1 } : c);
      }
      return [...prev, {
        id: `cart_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        menuItem: { ...item, price: unitPrice },
        qty: 1,
        portionSelected: portion,
        // Snapshot the charged portion price: resolveUnitPrice/computeSubtotal
        // must return it as-is instead of re-deriving a portion price from the
        // baked menuItem copy (which would halve an already-halved price).
        unitPrice,
        selectedModifiers: []
      }];
    });
    playBeep();
    setScanToast({
      message: `${isEn ? item.name : item.nameUrdu} (${portion.toUpperCase()}) Added!`,
      sub: formatMoney(unitPrice, settings)
    });
    setTimeout(() => setScanToast(null), 1800);
  };

  const handleAddSpecificVariantDirect = (item: MenuItem, variant: MenuItemVariant) => {
    setCart(prev => {
      const existing = prev.find(c => c.menuItem.id === item.id && c.selectedVariant?.id === variant.id && c.selectedModifiers.length === 0 && !c.specialNotes);
      if (existing) {
        return prev.map(c => c === existing ? { ...c, qty: c.qty + 1 } : c);
      }
      return [...prev, {
        id: `cart_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        menuItem: item,
        qty: 1,
        selectedVariant: variant,
        selectedModifiers: []
      }];
    });

    playBeep();
    setScanToast({
      message: `${isEn ? variant.name : (variant.nameUrdu || variant.name)} Added!`,
      sub: formatMoney(variant.price, settings)
    });
    setTimeout(() => setScanToast(null), 1800);
  };

  const handleConfirmCustomItem = () => {
    if (!selectedItemForModal) return;

    const chosenVariant = activeVariant || (selectedItemForModal.variants && selectedItemForModal.variants[0]);

    setCart(prev => [
      ...prev,
      {
        id: `cart_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        menuItem: selectedItemForModal,
        qty: 1,
        selectedVariant: chosenVariant,
        selectedModifiers: activeModifiers,
        specialNotes: specialNotesInput.trim() || undefined
      }
    ]);

    playBeep();
    setScanToast({
      message: `${isEn ? selectedItemForModal.name : selectedItemForModal.nameUrdu} Added!`,
      sub: chosenVariant ? `Type: ${chosenVariant.name} (${formatMoney(chosenVariant.price, settings)})` : formatMoney(selectedItemForModal.price, settings)
    });
    setTimeout(() => setScanToast(null), 1800);

    setSelectedItemForModal(null);
  };

  const updateCartQty = (cartId: string, delta: number) => {
    setCart(prev => prev.map(item => {
      if (item.id === cartId) {
        const newQty = item.qty + delta;
        return newQty > 0 ? { ...item, qty: newQty } : null;
      }
      return item;
    }).filter(Boolean) as CartItem[]);
  };

  const removeCartItem = (cartId: string) => {
    setCart(prev => prev.filter(item => item.id !== cartId));
  };

  // Financial Calculations
  const cartSubtotal = useMemo(() => {
    return cart.reduce((sum, item) => {
      const unitPrice = item.selectedVariant ? item.selectedVariant.price : item.menuItem.price;
      const modifiersSum = item.selectedModifiers.reduce((s, m) => s + m.price, 0);
      return sum + (unitPrice + modifiersSum) * item.qty;
    }, 0);
  }, [cart]);

  // Single billing engine: discount clamped to [0, subtotal], GST/service on
  // the discounted base. 100% discount => Rs 0. Negative discount impossible.
  const bill = computeBill({
    subtotal: cartSubtotal,
    discount: discountAmount,
    gstRate: settings.gstRate,
    serviceChargeRate: settings.serviceChargeRate,
    serviceApplies: orderType === 'dine_in',
    deliveryFee: orderType === 'delivery' ? settings.deliveryFeeDefault : 0,
  });
  const effectiveDiscount = bill.discount;
  // Discount control: above the settings cap a manager PIN is required.
  const discountCapPercent = settings.discountCapPercent ?? 30;
  const discountPercent = cartSubtotal > 0 ? (effectiveDiscount / cartSubtotal) * 100 : 0;
  const discountNeedsPin = discountPercent > discountCapPercent;
  const [discountPinOpen, setDiscountPinOpen] = useState(false);
  const [discountPinInput, setDiscountPinInput] = useState('');
  const [discountApproved, setDiscountApproved] = useState(false);
  const guardDiscount = (): boolean => {
    if (!discountNeedsPin || discountApproved) return true;
    setDiscountPinOpen(true);
    return false;
  };

  // --- Cart persistence across tab switches -------------------------------
  // The cart is written through to posCartStore on every change, keyed by
  // order context (dine-in table / takeaway / delivery / room). Switching
  // context saves the outgoing cart and loads the incoming one, so carts
  // never bleed across tables. Settle/KOT/hold clear the local cart, and
  // the write-through then stores the empty cart (entry removed).
  // Discount PIN approval is deliberately NOT persisted: a restored
  // over-cap discount re-prompts for the manager PIN at checkout.
  const cartContext: PosCartContext = { orderType, tableId: currentTableId, roomNumber: currentRoomNumber };
  const cartContextKey = posCartContextKey(cartContext);
  const snapshotCartState = (): PosCartState => ({
    items: cart,
    discount: discountAmount,
    customerName,
    customerPhone,
    deliveryAddress,
    deliveryLocationUrl,
    riderId: selectedRiderId,
    waiterId: selectedWaiterId,
    updatedAt: Date.now(),
  });
  const prevCartKeyRef = useRef(cartContextKey);
  const moveCartToKeyRef = useRef<string | null>(null);
  const applyingCartRef = useRef<PosCartState | null>(null);

  // Context switch: save outgoing, load incoming. Declared before the
  // write-through effect so it runs first on a context change.
  useEffect(() => {
    if (prevCartKeyRef.current === cartContextKey) return;
    const outgoingKey = prevCartKeyRef.current;
    prevCartKeyRef.current = cartContextKey;
    if (moveCartToKeyRef.current === cartContextKey) {
      // Inline-added table mid-order: the running cart was seeded into the
      // new table's context and must not also stay behind on the old table.
      moveCartToKeyRef.current = null;
      posCartStore.clear(outgoingKey);
    } else {
      posCartStore.set(outgoingKey, snapshotCartState());
    }
    const loaded = refreshCartMenuSnapshots(posCartStore.get(cartContextKey));
    applyingCartRef.current = loaded;
    setCart(loaded.items);
    setDiscountAmount(loaded.discount);
    setCustomerName(loaded.customerName);
    setCustomerPhone(loaded.customerPhone);
    setDeliveryAddress(loaded.deliveryAddress);
    setDeliveryLocationUrl(loaded.deliveryLocationUrl);
    setSelectedRiderId(loaded.riderId);
    if (loaded.waiterId && employees.some(e => e.employeeId === loaded.waiterId || e.id === loaded.waiterId)) {
      setSelectedWaiterId(loaded.waiterId);
    }
    setDiscountApproved(false);
    posCartStore.setLastContext(cartContext);
    // snapshotCartState reads this render's (outgoing) cart fields.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cartContextKey]);

  // Write-through: every cart/context-field change lands in the store.
  useEffect(() => {
    if (applyingCartRef.current) {
      const loaded = applyingCartRef.current;
      const now = snapshotCartState();
      const settled =
        JSON.stringify(now.items) === JSON.stringify(loaded.items) &&
        now.discount === loaded.discount &&
        now.customerName === loaded.customerName &&
        now.customerPhone === loaded.customerPhone &&
        now.deliveryAddress === loaded.deliveryAddress &&
        now.deliveryLocationUrl === loaded.deliveryLocationUrl &&
        now.riderId === loaded.riderId;
      applyingCartRef.current = null;
      if (settled) return; // this render is the context load itself
    }
    posCartStore.set(cartContextKey, snapshotCartState());
    posCartStore.setLastContext(cartContext);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cart, discountAmount, customerName, customerPhone, deliveryAddress, deliveryLocationUrl, selectedRiderId, selectedWaiterId, cartContextKey, currentRoomNumber]);

  // Opening POS from Tables for a specific table switches context to it.
  useEffect(() => {
    if (selectedTableId && selectedTableId !== currentTableId) {
      setOrderType('dine_in');
      setCurrentTableId(selectedTableId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTableId]);

  const validateDelivery = (): boolean => {
    if (orderType !== 'delivery') return true;
    if (!deliveryAddress.trim() || !customerPhone.trim()) {
      setScanToast({ message: isEn ? 'Delivery needs address + phone.' : 'ڈیلیوری کے لیے پتہ اور فون ضروری ہے۔' });
      setTimeout(() => setScanToast(null), 3500);
      return false;
    }
    return true;
  };

  const taxAmount = bill.taxAmount;
  const serviceCharges = bill.serviceCharges;
  const deliveryFee = bill.deliveryFee;
  const grandTotal = bill.total;

  // Staff Commission on Cart
  const estimatedCommission = currentWaiter ? Math.round((cartSubtotal * (currentWaiter.commissionRate || 0)) / 100) : 0;

  const selectedTable = tables.find(t => t.id === currentTableId);

  // Dish Management (Add / Edit) with Variants
  const handleAddVariantRow = () => {
    setDishVariants(prev => [
      ...prev,
      {
        id: `v_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: '',
        nameUrdu: '',
        price: Number(dishFormData.price) || 450,
        description: ''
      }
    ]);
  };

  const handleUpdateVariantRow = (index: number, field: keyof MenuItemVariant, value: string | number) => {
    setDishVariants(prev => {
      const updated = [...prev];
      updated[index] = { ...updated[index], [field]: value };
      return updated;
    });
  };

  const handleRemoveVariantRow = (index: number) => {
    setDishVariants(prev => prev.filter((_, i) => i !== index));
  };

  const handleOpenAddDish = () => {
    setEditingDish(null);
    const initialCat = activeCategory !== 'all' ? activeCategory : 'fastfood';
    setDishFormData({
      name: '',
      nameUrdu: '',
      category: initialCat,
      station: dataService.getDishStation({ category: initialCat, name: '' }),
      price: 450,
      costPrice: 240,
      portionType: 'single',
      halfPrice: undefined,
      fullPrice: 450,
      spicyLevel: 'medium',
      prepTimeMins: 15,
      calories: 550,
      image: '',
      description: '',
      barcode: `${Math.floor(1000 + Math.random() * 9000)}`,
      isAvailable: true
    });
    setDishVariants([]);
    setDishModifiers([]);
    setDishRecipeBom([]);
    setDishModalOpen(true);
  };

  const handleOpenEditDish = (dish: MenuItem) => {
    setEditingDish(dish);
    const derivedPortion = dish.portionType || (dish.variants && dish.variants.length > 0 ? 'custom_variants' : (dish.halfPrice ? 'half_full' : 'single'));
    setDishFormData({ ...dish, portionType: derivedPortion, station: dish.station || dataService.getDishStation(dish) });
    setDishVariants(dish.variants ? [...dish.variants] : []);
    setDishModifiers(dish.modifiers ? [...dish.modifiers] : []);
    setDishRecipeBom(dish.recipeBOM ? [...dish.recipeBOM] : []);
    setDishModalOpen(true);
  };

  const handleAddModifierRow = () => {
    setDishModifiers(prev => [...prev, { id: `mod_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`, name: '', price: 80 }]);
  };

  const handleAddBomRow = () => {
    const firstRaw = rawMaterialsList[0];
    if (!firstRaw) return;
    setDishRecipeBom(prev => [...prev, { rawMaterialId: firstRaw.id, rawMaterialName: firstRaw.name, qtyRequired: 0.25, unit: firstRaw.unit }]);
  };

  const handleHoldCurrentCart = () => {
    if (cart.length === 0) return;
    const label = customerName.trim() || (orderType === 'dine_in' ? `Table ${selectedTable?.tableNumber || 'Dine'}` : `${orderType.toUpperCase()} (${cart.length} items)`);
    dataService.holdOrder({
      label,
      orderType,
      tableId: orderType === 'dine_in' ? currentTableId : undefined,
      tableNumber: orderType === 'dine_in' ? selectedTable?.tableNumber : undefined,
      customerName: customerName || undefined,
      customerPhone: customerPhone || undefined,
      deliveryAddress: orderType === 'delivery' ? deliveryAddress : undefined,
      riderId: orderType === 'delivery' ? selectedRiderId : undefined,
      roomNumber: orderType === 'room_service' ? currentRoomNumber : undefined,
      discount: effectiveDiscount,
      items: cart,
    });
    setHeldOrders(dataService.getHeldOrders());
    setCart([]);
    setDiscountAmount(0);
    setDiscountApproved(false);
    setScanToast({ message: isEn ? `Order parked: ${label}` : `آرڈر ہولڈ پر رکھ دیا گیا: ${label}` });
    setTimeout(() => setScanToast(null), 2500);
  };

  const handleResumeHeldBill = (held: HeldBill) => {
    if (cart.length > 0 && !window.confirm(isEn ? 'Current cart will be replaced by the held bill. Continue?' : 'موجودہ کارٹ ہولڈ بل سے بدل جائے گا۔ جاری رکھیں؟')) return;
    // Write the held bill into its own context first: if the context
    // changes, the switch effect loads exactly this state; the outgoing
    // context's cart is saved under its own key instead of being lost.
    const targetContext: PosCartContext = {
      orderType: held.orderType,
      tableId: held.tableId || currentTableId,
      roomNumber: held.roomNumber || currentRoomNumber,
    };
    const targetKey = posCartContextKey(targetContext);
    const heldState: PosCartState = {
      items: held.items,
      discount: held.discount || 0,
      customerName: held.customerName || '',
      customerPhone: held.customerPhone || '',
      deliveryAddress: held.deliveryAddress || '',
      deliveryLocationUrl: '',
      riderId: held.riderId || '',
      waiterId: selectedWaiterId,
      updatedAt: Date.now(),
    };
    posCartStore.set(targetKey, heldState);
    setOrderType(held.orderType);
    if (held.tableId) setCurrentTableId(held.tableId);
    if (held.roomNumber) setCurrentRoomNumber(held.roomNumber);
    if (targetKey === cartContextKey) {
      // Same context: no switch effect fires, apply directly.
      setCart(held.items);
      setCustomerName(held.customerName || '');
      setCustomerPhone(held.customerPhone || '');
      setDeliveryAddress(held.deliveryAddress || '');
      setSelectedRiderId(held.riderId || '');
      setDiscountAmount(held.discount || 0);
      setDiscountApproved(false);
    }
    dataService.deleteHeldOrder(held.id);
    setHeldOrders(dataService.getHeldOrders());
    setHeldModalOpen(false);
    setScanToast({ message: isEn ? `Resumed bill: ${held.label}` : `ہولڈ بل دوبارہ کھل گیا: ${held.label}` });
    setTimeout(() => setScanToast(null), 2200);
  };

  const handleConfirmVoidOrder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!voidTargetOrder) return;
    const res = dataService.voidOrderWithAudit(voidTargetOrder.id, voidPinInput, voidReasonInput);
    if (!res.ok) {
      setVoidErrorMsg(res.error || 'Invalid PIN');
      return;
    }
    setOrders(dataService.getOrders());
    setVoidTargetOrder(null);
    setVoidPinInput('');
    setVoidReasonInput('');
    setVoidErrorMsg('');
    setScanToast({
      message: isEn ? `Order #${res.order?.orderNumber} Voided & Stock Restored` : `آرڈر #${res.order?.orderNumber} منسوخ اور اسٹاک بحال ہوگیا`,
    });
    setTimeout(() => setScanToast(null), 3000);
    if (onOrderCompleted) onOrderCompleted();
  };

  const handleDishImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      setDishFormData(prev => ({ ...prev, image: ev.target?.result as string }));
    };
    reader.readAsDataURL(file);
  };

  const handleSaveDish = (e: React.FormEvent) => {
    e.preventDefault();
    if (!dishFormData.name) return;

    const selectedPortionType = dishFormData.portionType || 'single';
    const isVariantMode = selectedPortionType === 'custom_variants' || selectedPortionType === 'sizes';
    const cleanVariants = isVariantMode
      ? dishVariants
          .filter(v => v.name && v.name.trim().length > 0)
          .map(v => ({
            id: v.id || `v_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            name: v.name.trim(),
            nameUrdu: v.nameUrdu?.trim() || undefined,
            price: Number(v.price) || 0,
            description: v.description?.trim() || undefined
          }))
      : [];

    const finalPortionType = cleanVariants.length > 0 ? selectedPortionType : (isVariantMode ? 'single' : selectedPortionType);

    const basePrice = cleanVariants.length > 0
      ? Math.min(...cleanVariants.map(v => v.price))
      : (Number(dishFormData.fullPrice) || Number(dishFormData.price) || 1000);

    const cleanModifiers = dishModifiers
      .filter(m => m.name && m.name.trim().length > 0)
      .map(m => ({ id: m.id || `mod_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`, name: m.name.trim(), price: Number(m.price) || 0 }));

    const cleanBom = dishRecipeBom.filter(b => b.rawMaterialId && b.qtyRequired > 0);
    const resolvedCategory = dataService.resolveCategoryId(dishFormData.category || 'fastfood', dishFormData.name || '');

    const categoryDefaultImages: Record<string, string> = {
      karahi: 'https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?w=500&auto=format&fit=crop&q=80',
      bbq: 'https://images.unsplash.com/photo-1599488615731-7e5c2823ff28?w=500&auto=format&fit=crop&q=80',
      fastfood: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=500&auto=format&fit=crop&q=80',
      beverages: 'https://images.unsplash.com/photo-1572490122747-3968b75cc699?w=500&auto=format&fit=crop&q=80',
      chinese: 'https://images.unsplash.com/photo-1512058564366-18510be2db19?w=500&auto=format&fit=crop&q=80',
      desserts: 'https://images.unsplash.com/photo-1578985545062-69928b1d9587?w=500&auto=format&fit=crop&q=80',
    };
    const defaultImg = categoryDefaultImages[resolvedCategory] || categoryDefaultImages.karahi;

    const dishToSave: MenuItem = {
      id: editingDish ? editingDish.id : `m_${Date.now()}`,
      name: dishFormData.name!,
      nameUrdu: dishFormData.nameUrdu?.trim() || '',
      category: resolvedCategory,
      station: dishFormData.station || dataService.getDishStation({ category: resolvedCategory, name: dishFormData.name! }),
      price: basePrice,
      costPrice: Number(dishFormData.costPrice) || Math.round(basePrice * 0.5),
      isAvailable: dishFormData.isAvailable ?? true,
      portionType: finalPortionType,
      halfPrice: finalPortionType === 'half_full' && dishFormData.halfPrice ? Number(dishFormData.halfPrice) : undefined,
      fullPrice: dishFormData.fullPrice ? Number(dishFormData.fullPrice) : basePrice,
      spicyLevel: dishFormData.spicyLevel || 'medium',
      prepTimeMins: Number(dishFormData.prepTimeMins) || 15,
      calories: Number(dishFormData.calories) || undefined,
      image: dishFormData.image?.trim() || defaultImg,
      description: dishFormData.description || '',
      barcode: dishFormData.barcode || `${Math.floor(1000 + Math.random() * 9000)}`,
      variants: cleanVariants.length > 0 ? cleanVariants : undefined,
      modifiers: cleanModifiers.length > 0 ? cleanModifiers : undefined,
      recipeBOM: cleanBom.length > 0 ? cleanBom : undefined,
    };

    dataService.saveMenuItem(dishToSave);
    setMenuItems(dataService.getMenuItems());
    setDishModalOpen(false);
  };

  const PRESET_FOOD_IMAGES = [
    { label: 'Karahi', url: 'https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?w=500&auto=format&fit=crop&q=80' },
    { label: 'Mutton', url: 'https://images.unsplash.com/photo-1544025162-d76694265947?w=500&auto=format&fit=crop&q=80' },
    { label: 'Tikka BBQ', url: 'https://images.unsplash.com/photo-1599488615731-7e5c2823ff28?w=500&auto=format&fit=crop&q=80' },
    { label: 'Kabab', url: 'https://images.unsplash.com/photo-1555939594-58d7cb561ad1?w=500&auto=format&fit=crop&q=80' },
    { label: 'Burger', url: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=500&auto=format&fit=crop&q=80' },
    { label: 'Shake', url: 'https://images.unsplash.com/photo-1572490122747-3968b75cc699?w=500&auto=format&fit=crop&q=80' },
    { label: 'Pizza', url: 'https://images.unsplash.com/photo-1513104890138-7c749659a591?w=500&auto=format&fit=crop&q=80' },
    { label: 'Fries', url: 'https://images.unsplash.com/photo-1573080496219-bb080dd4f877?w=500&auto=format&fit=crop&q=80' },
    { label: 'Chinese', url: 'https://images.unsplash.com/photo-1512058564366-18510be2db19?w=500&auto=format&fit=crop&q=80' },
    { label: 'Tea / Chai', url: 'https://images.unsplash.com/photo-1544787219-7f47ccb76574?w=500&auto=format&fit=crop&q=80' },
  ];

  // Live GPS Google Maps Location Capture
  const handleGetLiveLocation = () => {
    if (!navigator.geolocation) {
      alert(isEn ? 'Geolocation is not supported by your browser.' : 'آپ کا براؤزر جیو لوکیشن سپورٹ نہیں کرتا۔');
      return;
    }
    setIsCapturingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setIsCapturingGps(false);
        const { latitude, longitude } = pos.coords;
        const mapUrl = `https://maps.google.com/?q=${latitude},${longitude}`;
        setDeliveryLocationUrl(mapUrl);
        setScanToast({
          message: isEn ? 'Live Location Captured!' : 'لائیو لوکیشن پن محفوظ ہو گئی!',
          sub: `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`
        });
        setTimeout(() => setScanToast(null), 2500);
      },
      (err) => {
        setIsCapturingGps(false);
        alert(isEn ? `Failed to get GPS location: ${err.message}` : `لوکیشن حاصل کرنے میں مسئلہ: ${err.message}`);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  // WhatsApp Dispatch Share
  const handleSendWhatsAppDispatch = () => {
    const targetPhone = customerPhone || employees.find(e => e.employeeId === selectedRiderId || e.id === selectedRiderId)?.phone;
    if (!targetPhone) {
      alert(isEn ? 'Please enter customer phone or select a rider with phone.' : 'کسٹمر کا فون نمبر درج کریں یا منتخب رائڈر کا نمبر دیکھیں۔');
      return;
    }
    const rider = employees.find(e => e.employeeId === selectedRiderId || e.id === selectedRiderId);
    let msg = `*${settings.businessName} - Home Delivery Dispatch*\n`;
    if (customerName) msg += `👤 Customer: ${customerName}\n`;
    if (customerPhone) msg += `📞 Phone: ${customerPhone}\n`;
    if (deliveryAddress) msg += `🏠 Address: ${deliveryAddress}\n`;
    if (deliveryLocationUrl) msg += `📍 Google Maps Pin: ${deliveryLocationUrl}\n`;
    if (rider) msg += `🚴 Rider Assigned: ${rider.name} (${rider.phone || rider.employeeId})\n`;
    msg += `🍽️ Items: ${cart.map(c => `${c.qty}x ${isEn ? c.menuItem.name : c.menuItem.nameUrdu}`).join(', ') || 'Order'}\n`;
    msg += `💵 Total Amount: ${formatMoney(grandTotal, settings)}\n`;
    msg += `Status: Dispatched 🚀`;

    const link = createWhatsAppLink(targetPhone, msg);
    if (link) {
      window.open(link, '_blank');
    }
  };

  // KOT Generation Handler
  const handleGenerateKot = () => {
    if (cart.length === 0) return;
    if (!validateDelivery()) return;
    if (!guardDiscount()) return;

    const assignedRider = employees.find(e => e.employeeId === selectedRiderId || e.id === selectedRiderId);

    // Order number is reserved inside createOrder (single reservation
    // point) — callers never pre-issue numbers.
    const { order, kot } = dataService.createOrder({
      orderNumber: '',
      orderType,
      tableId: orderType === 'dine_in' ? currentTableId : undefined,
      tableNumber: orderType === 'dine_in' ? selectedTable?.tableNumber : undefined,
      roomNumber: orderType === 'room_service' ? currentRoomNumber : undefined,
      customerName: customerName || undefined,
      customerPhone: customerPhone || undefined,
      deliveryAddress: orderType === 'delivery' ? deliveryAddress : undefined,
      deliveryLocationUrl: orderType === 'delivery' ? deliveryLocationUrl : undefined,
      riderId: orderType === 'delivery' ? selectedRiderId : undefined,
      riderName: orderType === 'delivery' ? assignedRider?.name : undefined,
      waiterId: currentWaiter?.employeeId,
      waiterName: currentWaiter ? `${currentWaiter.name} (${currentWaiter.employeeId})` : undefined,
      waiterCommission: estimatedCommission,
      items: cart,
      subtotal: cartSubtotal,
      discount: effectiveDiscount,
      taxAmount,
      serviceCharges,
      deliveryFee,
      totalAmount: grandTotal,
      paymentStatus: 'pending',
      status: 'kot_printed'
    });

    setActiveKot(kot);
    setOrders(dataService.getOrders());
    setCart([]);
    setDiscountAmount(0);
    setDiscountApproved(false);
    setDeliveryAddress('');
    setDeliveryLocationUrl('');
    setSelectedRiderId('');
    setCustomerName('');
    setCustomerPhone('');
    setScanToast({
      message: isEn ? `KOT #${kot.kotNumber} Sent to Kitchen!` : `KOT #${kot.kotNumber} کچن میں بھیج دی گئی!`,
      sub: `Order #${order.orderNumber}`
    });
    setTimeout(() => setScanToast(null), 3000);
  };

  // Settle Bill Handler (supports cash, card, room_folio, online, split)
  const handleSettleBill = (
    method: 'cash' | 'card' | 'online' | 'room_folio' | 'split',
    splitPayments?: RestaurantOrder['splitPayments']
  ) => {
    if (cart.length === 0) return;
    // A running table order must settle through its running bill — a cart
    // settle here would create a second order and free the table under
    // the dining guests. Route the cart to an incremental KOT instead.
    if (activeTableOrder) {
      handleAddIncrementalKotToTable();
      setScanToast({ message: isEn ? 'Cart added to running table bill — settle from Chalta Bill.' : 'کارٹ چلتے بل میں شامل — چلتا بل سے وصولی کریں۔' });
      setTimeout(() => setScanToast(null), 4000);
      return;
    }
    if (!validateDelivery()) return;
    if (!guardDiscount()) return;
    // Pre-validate before creating anything: room folio needs a checked-in
    // guest; split parts must be non-negative.
    if (method === 'room_folio') {
      const guest = dataService.getGuests().find(g => g.roomNumber === currentRoomNumber && g.status === 'checked_in');
      if (!guest) {
        setScanToast({ message: isEn ? 'No checked-in guest in this room.' : 'اس کمرے میں کوئی مہمان نہیں۔' });
        setTimeout(() => setScanToast(null), 4000);
        return;
      }
    }
    if (method === 'split' && splitPayments && [splitPayments.cash || 0, splitPayments.card || 0, splitPayments.online || 0, splitPayments.room_folio || 0].some(p => p < 0)) {
      setScanToast({ message: isEn ? 'Split amounts cannot be negative.' : 'اسپلٹ رقم منفی نہیں ہو سکتی۔' });
      setTimeout(() => setScanToast(null), 4000);
      return;
    }

    const isRoomCharged = method === 'room_folio' && orderType === 'room_service';
    const assignedRider = employees.find(e => e.employeeId === selectedRiderId || e.id === selectedRiderId);

    const { order } = dataService.createOrder({
      orderNumber: '',
      orderType,
      tableId: orderType === 'dine_in' ? currentTableId : undefined,
      tableNumber: orderType === 'dine_in' ? selectedTable?.tableNumber : undefined,
      roomNumber: orderType === 'room_service' ? currentRoomNumber : undefined,
      customerName: customerName || (isRoomCharged ? `Room ${currentRoomNumber} Guest` : (orderType === 'delivery' ? 'Home Delivery Customer' : 'Walk-in Guest')),
      customerPhone: customerPhone || undefined,
      deliveryAddress: orderType === 'delivery' ? deliveryAddress : undefined,
      deliveryLocationUrl: orderType === 'delivery' ? deliveryLocationUrl : undefined,
      riderId: orderType === 'delivery' ? selectedRiderId : undefined,
      riderName: orderType === 'delivery' ? assignedRider?.name : undefined,
      waiterId: currentWaiter?.employeeId,
      waiterName: currentWaiter ? `${currentWaiter.name} (${currentWaiter.employeeId})` : undefined,
      waiterCommission: estimatedCommission,
      items: cart,
      subtotal: cartSubtotal,
      discount: effectiveDiscount,
      taxAmount,
      serviceCharges,
      deliveryFee,
      totalAmount: grandTotal,
      paymentMethod: method,
      // Created as pending: settleOrder is the single place that marks paid,
      // posts folios and awards loyalty — its guards reject double-settles.
      paymentStatus: 'pending',
      splitPayments,
      status: 'kot_printed'
    });

    // Dine-in pay-first: payment is recorded but the kitchen flow and the
    // table stay live until the food is served/completed.
    const settled = dataService.settleOrder(order.id, method, splitPayments, true);
    if (!settled) {
      // Roll back the just-created order so a retry never duplicates the
      // KOT, stock deduction, or folio post.
      dataService.updateOrderStatus(order.id, 'cancelled');
      setScanToast({
        message: isEn ? 'Settlement rejected — check split amounts / room guest.' : 'ادائیگی مسترد — رقم یا مہمان چیک کریں۔',
        sub: `Order #${order.orderNumber}`
      });
      setTimeout(() => setScanToast(null), 4000);
      setOrders(dataService.getOrders());
      return;
    }

    setActiveReceipt(settled);
    setOrders(dataService.getOrders());
    setSplitModalOpen(false);
    setCart([]);
    setDiscountAmount(0);
    setDiscountApproved(false);
    setDeliveryAddress('');
    setDeliveryLocationUrl('');
    setSelectedRiderId('');
    setCustomerName('');
    setCustomerPhone('');

    if (onOrderCompleted) {
      onOrderCompleted();
    }
  };

  // Any open POS modal locks background scroll (mobile jump prevention).
  useBodyScrollLock(!!selectedItemForModal || barcodeModalOpen || heldModalOpen || splitModalOpen || tableSettleModalOpen || !!voidTargetOrder || discountPinOpen);

  return (
    <div className="space-y-4 w-full">
      {/* Scan Toast Banner */}
      {scanToast && (
        <div role="status" className="fixed top-20 end-4 z-[200] w-[calc(100%-2rem)] max-w-md p-3.5 rounded-2xl bg-white dark:bg-stone-900 border border-emerald-500/60 dark:border-amber-500/50 text-stone-900 dark:text-white text-xs font-bold flex items-center justify-between gap-2 shadow-2xl animate-in fade-in">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span className="text-stone-900 dark:text-white">{scanToast.message}</span>
            {scanToast.sub && <span dir="ltr" className="font-mono tracking-normal tabular-nums text-stone-600 dark:text-stone-300">({scanToast.sub})</span>}
          </div>
          <button onClick={() => setScanToast(null)} className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-stone-500 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white shrink-0 cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Alert Banner for Incoming Waiter Orders */}
      {pendingWaiterOrders.length > 0 && (
        <div className="p-3.5 rounded-2xl bg-gradient-to-r from-amber-500/20 via-rose-500/20 to-amber-500/20 border border-amber-500/60 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xl animate-in fade-in">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-amber-500/20 text-amber-400 border border-amber-500/40 shrink-0">
              <Bell className="h-5 w-5 animate-bounce" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h4 className="text-sm font-black text-white">
                  {t('Incoming Waiter Orders Awaiting Review & KOT Purchi', 'ویٹرز کے نئے آرڈرز - کاؤنٹر پرچی و کچن روانگی کا انتظار', 'طلبات الويتر بانتظار الكاشير والپرچی')}
                </h4>
                <span className="px-2.5 py-0.5 rounded-full bg-rose-500 text-white text-[11px] font-mono font-black animate-pulse">
                  {pendingWaiterOrders.length} {t('New Orders', 'نئے آرڈرز', 'جديد')}
                </span>
              </div>
              <p className="text-xs text-stone-300 mt-0.5">
                {t(
                  'Waiters sent table orders from mobile app. Review, print KOT purchi slip, and dispatch to Cook.',
                  'ویٹرز نے موبائل سے آرڈرز بھیجے ہیں۔ تصدیق کر کے پرچی نکالیں اور کچن کو روانہ کریں۔',
                  'قام الويتر بإرسال الطلبات من الجوال، يرجى المراجعة وطباعة الپرچی وإرسالها للمطبخ.'
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setWaiterOrderModalOpen(true)}
            className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-black font-black text-xs cursor-pointer shadow-lg shadow-amber-500/25 transition-all active:scale-95 shrink-0 flex items-center gap-2"
          >
            <Printer className="h-4 w-4" />
            <span>{t('Review Orders & Print KOT Purchi', 'آرڈرز دیکھیں و پرچی نکالیں', 'مراجعة الطلبات وطباعة الپرچی')}</span>
          </button>
        </div>
      )}

      {/* Top Controls: Search, Barcode, Staff Selector & Order Mode */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 p-3.5 rounded-2xl bg-white dark:bg-stone-900/90 border border-stone-200 dark:border-amber-500/30 shadow-sm">
        {/* Order Mode Toggle Pills */}
        <div className="flex items-center flex-wrap gap-1.5 p-1 rounded-xl bg-stone-100 dark:bg-stone-900 border border-stone-200 dark:border-stone-800 shadow-inner">
          {/* Waiter Orders Review Pill Button */}
          <button
            type="button"
            onClick={() => setWaiterOrderModalOpen(true)}
            className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer shrink-0 ${
              pendingWaiterOrders.length > 0
                ? 'bg-rose-500/20 text-rose-600 dark:text-rose-300 border border-rose-500/50 animate-pulse'
                : 'text-stone-600 dark:text-stone-400 hover:text-stone-950 dark:hover:text-white'
            }`}
            title={t('View and approve waiter orders', 'ویٹر آرڈرز دیکھیں', 'طلبات الويتر')}
          >
            <Bell className={`h-3.5 w-3.5 ${pendingWaiterOrders.length > 0 ? 'animate-bounce text-amber-500' : ''}`} />
            <span>{t('Waiter Orders', 'ویٹر آرڈرز', 'طلبات الويتر')}</span>
            <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold ${
              pendingWaiterOrders.length > 0 ? 'bg-amber-500 text-stone-950' : 'bg-stone-200 dark:bg-stone-800 text-stone-700 dark:text-stone-400'
            }`}>
              {pendingWaiterOrders.length}
            </span>
          </button>

          <button
            onClick={() => setOrderType('dine_in')}
            className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shrink-0 ${
              orderType === 'dine_in'
                ? 'bg-amber-500 text-stone-950 font-black shadow-sm'
                : 'text-stone-600 dark:text-stone-400 hover:text-stone-950 dark:hover:text-white hover:bg-white dark:hover:bg-stone-800'
            }`}
          >
            <UtensilsCrossed className="h-3.5 w-3.5" />
            <span>{t('Dine-In', 'ڈائن ان')}</span>
          </button>

          <button
            onClick={() => setOrderType('takeaway')}
            className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shrink-0 ${
              orderType === 'takeaway'
                ? 'bg-amber-500 text-stone-950 font-black shadow-sm'
                : 'text-stone-600 dark:text-stone-400 hover:text-stone-950 dark:hover:text-white hover:bg-white dark:hover:bg-stone-800'
            }`}
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            <span>{t('Takeaway', 'ٹیک اوے')}</span>
          </button>

          <button
            onClick={() => setOrderType('delivery')}
            className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shrink-0 ${
              orderType === 'delivery'
                ? 'bg-amber-500 text-stone-950 font-black shadow-sm'
                : 'text-stone-600 dark:text-stone-400 hover:text-stone-950 dark:hover:text-white hover:bg-white dark:hover:bg-stone-800'
            }`}
          >
            <Bike className="h-3.5 w-3.5" />
            <span>{t('Delivery', 'ہوم ڈلیوری')}</span>
          </button>

          {settings.activeMode === 'hotel_and_restaurant' && (
            <button
              onClick={() => setOrderType('room_service')}
              className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shrink-0 ${
                orderType === 'room_service'
                  ? 'bg-amber-500 text-stone-950 font-black shadow-sm'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-950 dark:hover:text-white hover:bg-white dark:hover:bg-stone-800'
              }`}
            >
              <Building2 className="h-3.5 w-3.5" />
              <span>{t('Room Service', 'روم سروس')}</span>
            </button>
          )}
        </div>

        {/* Dynamic Context Selector based on Order Mode & Assigned Staff */}
        <div className="flex items-center gap-2 flex-wrap">
          {/* Staff / Waiter Selector */}
          {currentUser && (currentUser.role === 'waiter' || currentUser.role === 'captain') ? (
            <div className="flex items-center gap-2 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-500/40 rounded-xl px-3 py-1.5 shadow-xs">
              <UserCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <div className="leading-tight">
                <span className="text-xs text-emerald-900 dark:text-white font-black">{currentUser.name}</span>
                <span className="text-[10px] text-emerald-700 dark:text-emerald-400 font-mono ms-1.5 font-bold">({currentUser.employeeId}) • {currentUser.commissionRate}% {t('Comm.', 'کمیشن')}</span>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5 bg-stone-100 dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl px-2.5 py-1 max-w-full">
              <UserCheck className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400 shrink-0" />
              <span className="text-[11px] text-stone-600 dark:text-stone-400 font-bold">{t('Staff / ID:', 'ویٹر:')}</span>
              <select
                value={selectedWaiterId}
                onChange={(e) => setSelectedWaiterId(e.target.value)}
                className="bg-transparent text-xs font-bold text-stone-800 dark:text-cyan-300 focus:outline-none cursor-pointer min-w-[150px] flex-1"
              >
                {employees.map(emp => (
                  <option key={emp.id} value={emp.employeeId} className="bg-white dark:bg-stone-900 text-stone-900 dark:text-white">
                    {emp.name} ({emp.employeeId}) • {emp.commissionRate || 0}%
                  </option>
                ))}
              </select>
              <InlineAdd
                label={t('Naya Waiter Add Karein', 'نیا ویٹر شامل کریں')}
                title={t('Naya Waiter Add Karein', 'نیا ویٹر شامل کریں')}
                saveLabel={t('Save & Select', 'محفوظ کر کے منتخب کریں')}
                cancelLabel={t('Cancel', 'منسوخ')}
                className="min-h-[44px] px-2.5 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-[11px] font-black cursor-pointer whitespace-normal break-words"
                fields={[
                  { key: 'name', label: t('Waiter Name', 'ویٹر کا نام'), required: true, placeholder: 'e.g. Ali Raza' },
                  { key: 'phone', label: t('Phone (optional)', 'فون (اختیاری)'), type: 'tel' },
                ]}
                onSave={(v) => { const emp = createStaffInline(v.name, 'waiter', v.phone); setSelectedWaiterId(emp.employeeId); }}
              />
            </div>
          )}

          {orderType === 'dine_in' && (
            <div className="flex flex-wrap items-center gap-1.5 max-w-full">
              <span className="text-xs text-stone-600 dark:text-stone-400 font-bold">{t('Table:', 'ٹیبل:')}</span>
              <select
                value={currentTableId}
                onChange={(e) => setCurrentTableId(e.target.value)}
                className="bg-white dark:bg-stone-900 border border-amber-400 dark:border-amber-500/40 rounded-xl px-2.5 py-1.5 text-xs font-bold text-amber-900 dark:text-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-500 cursor-pointer shadow-xs"
              >
                {tables.map(t => (
                  <option key={t.id} value={t.id} className="bg-white dark:bg-stone-900 text-stone-900 dark:text-white">
                    {t.tableNumber} ({t.capacity} {isEn ? 'Persons' : 'افراد'}) - {isEn ? t.status.toUpperCase() : (t.status === 'vacant' ? 'خالی' : 'کھانا جاری')}
                  </option>
                ))}
              </select>
              <InlineAdd
                label={t('Nayi Table Add Karein', 'نئی ٹیبل شامل کریں')}
                title={t('Nayi Table Add Karein', 'نئی ٹیبل شامل کریں')}
                saveLabel={t('Save & Select', 'محفوظ کر کے منتخب کریں')}
                cancelLabel={t('Cancel', 'منسوخ')}
                className="min-h-[44px] px-2.5 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-[11px] font-black cursor-pointer whitespace-normal break-words"
                fields={[
                  { key: 'label', label: t('Table Number / Label', 'ٹیبل نمبر'), required: true, placeholder: 'e.g. T-13' },
                  { key: 'capacity', label: t('Capacity (Persons)', 'گنجائش (افراد)'), type: 'number', defaultValue: '4' },
                ]}
                onSave={(v) => {
                  const tbl = createTableInline(v.label, Number(v.capacity) || 4);
                  if (cart.length > 0) {
                    const key = posCartContextKey({ orderType: 'dine_in', tableId: tbl.id });
                    posCartStore.set(key, snapshotCartState());
                    moveCartToKeyRef.current = key;
                  }
                  setCurrentTableId(tbl.id);
                }}
              />
            </div>
          )}

          {orderType === 'room_service' && (
            <div className="flex flex-wrap items-center gap-1.5 max-w-full">
              <span className="text-xs text-stone-600 dark:text-stone-400 font-bold">{t("Guest's Room:", 'مہمان کا کمرہ:')}</span>
              <select
                value={currentRoomNumber}
                onChange={(e) => setCurrentRoomNumber(e.target.value)}
                className="bg-white dark:bg-stone-900 border border-cyan-400 dark:border-cyan-500/40 rounded-xl px-2.5 py-1.5 text-xs font-bold text-cyan-900 dark:text-cyan-400 focus:outline-none cursor-pointer shadow-xs"
              >
                {hotelRooms.length > 0 ? (
                  hotelRooms.map(r => (
                    <option key={r.id} value={r.roomNumber} className="bg-white dark:bg-stone-900 text-stone-900 dark:text-white">
                      {isEn ? `Room ${r.roomNumber}` : `کمرہ نمبر ${r.roomNumber}`} ({r.type.toUpperCase()})
                    </option>
                  ))
                ) : (
                  <option value="">{t('No Occupied Rooms', 'کوئی کمرہ مقیم نہیں')}</option>
                )}
              </select>
              <InlineAdd
                label={t('Naya Room Add Karein', 'نیا کمرہ شامل کریں')}
                title={t('Naya Room Add Karein', 'نیا کمرہ شامل کریں')}
                saveLabel={t('Save & Select', 'محفوظ کر کے منتخب کریں')}
                cancelLabel={t('Cancel', 'منسوخ')}
                className="min-h-[44px] px-2.5 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-[11px] font-black cursor-pointer whitespace-normal break-words"
                fields={[{ key: 'room', label: t('Room Number', 'کمرہ نمبر'), required: true, placeholder: 'e.g. 205' }]}
                onSave={(v) => {
                  const res = createRoomInline(v.room);
                  if (!res.ok) return res.error;
                  dataService.updateRoomStatus(dataService.getHotelRooms().find(r => r.roomNumber === v.room.trim())!.id, 'occupied');
                  setCurrentRoomNumber(v.room.trim());
                }}
              />
            </div>
          )}

          {orderType === 'delivery' && (
            <div className="flex items-center gap-1.5 bg-purple-50 dark:bg-purple-500/10 border border-purple-300 dark:border-purple-500/40 rounded-xl px-2.5 py-1 text-purple-800 dark:text-purple-300 text-xs font-bold">
              <Bike className="h-3.5 w-3.5" />
              <span>{t('Home Delivery Mode', 'ہوم ڈلیوری موڈ')}</span>
            </div>
          )}

          {/* Barcode Quick Scan Button */}
          <button
            onClick={() => setBarcodeModalOpen(true)}
            className="px-2.5 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-500/10 hover:bg-amber-100 dark:hover:bg-amber-500/20 border border-amber-300 dark:border-amber-500/40 text-amber-800 dark:text-amber-400 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-xs"
            title={t('Scan Barcode', 'بارکوڈ اسکین کریں')}
          >
            <Barcode className="h-4 w-4" />
            <span className="hidden sm:inline">{t('Barcode', 'بارکوڈ')}</span>
          </button>

          {/* Search Input */}
          <div className="relative">
            <Search className="absolute start-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-stone-400" />
            <input
              ref={searchInputRef}
              type="text"
              placeholder={t('Search dishes...  ( / )', 'کھانا تلاش کریں...')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full sm:w-56 bg-stone-50 dark:bg-stone-900/90 border border-stone-200 dark:border-stone-700 rounded-xl ps-8 pe-8 py-1.5 text-xs text-stone-900 dark:text-stone-200 placeholder-stone-400 dark:placeholder-stone-500 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
            {search && (
              <button
                type="button"
                onClick={() => { setSearch(''); searchInputRef.current?.focus(); }}
                className="absolute end-1.5 top-1/2 -translate-y-1/2 min-h-[28px] min-w-[28px] inline-flex items-center justify-center rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-white cursor-pointer"
                title={t('Clear search (Esc)', 'تلاش صاف کریں')}
                aria-label={t('Clear search', 'تلاش صاف کریں')}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Home Delivery & Live Location Dispatch Console */}
      {orderType === 'delivery' && (
        <div className="p-3.5 rounded-2xl bg-purple-50 dark:bg-gradient-to-r dark:from-purple-950/40 dark:via-stone-900 dark:to-purple-950/40 border border-purple-200 dark:border-purple-500/40 shadow-sm flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 animate-in fade-in">
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 rounded-2xl bg-purple-100 dark:bg-purple-500/20 text-purple-700 dark:text-purple-400 border border-purple-200 dark:border-purple-500/30 shrink-0">
              <Bike className="h-5 w-5" />
            </div>
            <div>
              <h4 className="text-xs sm:text-sm font-black text-stone-900 dark:text-white flex items-center gap-1.5">
                <span>{t('Home Delivery & Live Dispatching', 'ہوم ڈلیوری و لائیو لوکیشن روانگی')}</span>
                <span className="text-[10px] money-num px-2 py-0.5 rounded-full bg-purple-100 dark:bg-purple-500/20 text-purple-800 dark:text-purple-300 border border-purple-300 dark:border-purple-500/40">
                  {formatMoney(settings.deliveryFeeDefault, settings)} {t('Delivery Fee', 'ڈلیوری فیس')}
                </span>
              </h4>
              <p className="text-[11px] text-stone-600 dark:text-stone-400">
                {t('Assign rider, capture live GPS Google Maps pin, and dispatch directly via WhatsApp.', 'رائڈر منتخب کریں، لائیو لوکیشن پن حاصل کریں اور کسٹمر یا رائڈر کو واٹس ایپ کریں۔')}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Customer Name */}
            <div className="relative">
              <User className="absolute start-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-stone-400" />
              <input
                type="text"
                list="pos-known-customers"
                placeholder={t('Customer Name...', 'کسٹمر کا نام...')}
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="bg-white dark:bg-stone-900/90 border border-stone-200 dark:border-stone-700 rounded-xl ps-8 pe-3 py-1.5 text-xs text-stone-900 dark:text-stone-200 placeholder-stone-400 dark:placeholder-stone-500 focus:outline-none focus:ring-2 focus:ring-purple-500 w-36 sm:w-40"
              />
            </div>

            <datalist id="pos-known-customers">
              {dataService.getCustomers().map(c => <option key={c.id} value={c.name}>{c.phone}</option>)}
            </datalist>
            <InlineAdd
              label={t('Naya Customer Add Karein', 'نیا کسٹمر شامل کریں')}
              title={t('Naya Customer Add Karein', 'نیا کسٹمر شامل کریں')}
              saveLabel={t('Save & Select', 'محفوظ کر کے منتخب کریں')}
              cancelLabel={t('Cancel', 'منسوخ')}
              fields={[
                { key: 'name', label: t('Customer Name', 'کسٹمر کا نام'), required: true },
                { key: 'phone', label: t('Phone / WhatsApp', 'فون / واٹس ایپ'), type: 'tel', required: true },
              ]}
              onSave={(v) => {
                const c = dataService.addCustomer(v.name, v.phone);
                setCustomerName(c.name);
                setCustomerPhone(c.phone);
              }}
            />

            {/* Customer Phone */}
            <div className="relative">
              <Phone className="absolute start-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-stone-400" />
              <input
                type="text"
                placeholder={t('Phone / WhatsApp...', 'فون نمبر...')}
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                className="bg-white dark:bg-stone-900/90 border border-stone-200 dark:border-stone-700 rounded-xl ps-8 pe-3 py-1.5 text-xs text-stone-900 dark:text-stone-200 placeholder-stone-400 dark:placeholder-stone-500 focus:outline-none focus:ring-2 focus:ring-purple-500 w-36 sm:w-40 font-mono"
              />
            </div>

            {/* Delivery Address */}
            <div className="relative">
              <MapPin className="absolute start-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-stone-400" />
              <input
                type="text"
                placeholder={t('Street / Sector Address...', 'گھر کا پتہ / گلی نمبر...')}
                value={deliveryAddress}
                onChange={(e) => setDeliveryAddress(e.target.value)}
                className="bg-white dark:bg-stone-900/90 border border-stone-200 dark:border-stone-700 rounded-xl ps-8 pe-3 py-1.5 text-xs text-stone-900 dark:text-stone-200 placeholder-stone-400 dark:placeholder-stone-500 focus:outline-none focus:ring-2 focus:ring-purple-500 w-44 sm:w-56"
              />
            </div>

            {/* Rider Selector */}
            <div className="flex flex-wrap items-center gap-1.5 bg-white dark:bg-stone-900/90 border border-stone-200 dark:border-stone-700 rounded-xl px-2.5 py-1 max-w-full">
              <Bike className="h-3.5 w-3.5 text-purple-600 dark:text-purple-400 shrink-0" />
              <select
                value={selectedRiderId}
                onChange={(e) => setSelectedRiderId(e.target.value)}
                className="bg-transparent text-xs font-bold text-purple-800 dark:text-purple-300 focus:outline-none cursor-pointer"
              >
                <option value="" className="bg-white dark:bg-stone-900 text-stone-500">
                  {t('-- Select Delivery Rider --', '-- رائڈر منتخب کریں --')}
                </option>
                {employees.map(emp => (
                  <option key={emp.id} value={emp.employeeId} className="bg-white dark:bg-stone-900 text-stone-900 dark:text-white">
                    {emp.name} ({emp.role?.toUpperCase() || 'RIDER'})
                  </option>
                ))}
              </select>
              <InlineAdd
                label={t('Naya Rider Add Karein', 'نیا رائڈر شامل کریں')}
                title={t('Naya Rider Add Karein', 'نیا رائڈر شامل کریں')}
                saveLabel={t('Save & Select', 'محفوظ کر کے منتخب کریں')}
                cancelLabel={t('Cancel', 'منسوخ')}
                className="min-h-[44px] px-2.5 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-[11px] font-black cursor-pointer whitespace-normal break-words"
                fields={[
                  { key: 'name', label: t('Rider Name', 'رائڈر کا نام'), required: true },
                  { key: 'phone', label: t('Phone', 'فون'), type: 'tel' },
                ]}
                onSave={(v) => { const emp = createStaffInline(v.name, 'rider', v.phone); setSelectedRiderId(emp.employeeId); }}
              />
            </div>

            {/* Live GPS Pin Button */}
            <button
              type="button"
              onClick={handleGetLiveLocation}
              disabled={isCapturingGps}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer border shadow-sm ${
                deliveryLocationUrl
                  ? 'bg-emerald-500/20 border-emerald-500/60 text-emerald-300'
                  : 'bg-purple-500/20 hover:bg-purple-500/30 border-purple-500/50 text-purple-200'
              }`}
              title={deliveryLocationUrl || t('Capture GPS Coordinates', 'GPS لوکیشن حاصل کریں')}
            >
              <MapPin className={`h-3.5 w-3.5 ${isCapturingGps ? 'animate-spin' : ''}`} />
              <span>
                {isCapturingGps
                  ? t('Locating...', 'لوکیشن تلاش جاری...')
                  : deliveryLocationUrl
                  ? t('GPS Attached ✓', 'لوکیشن پن موجود ✓')
                  : t('Get GPS Pin', 'لوکیشن پن حاصل کریں')}
              </span>
            </button>

            {/* Open Map Link if Captured */}
            {deliveryLocationUrl && (
              <a
                href={deliveryLocationUrl}
                target="_blank"
                rel="noreferrer"
                className="px-2.5 py-1.5 rounded-xl bg-blue-500/20 border border-blue-500/40 text-blue-300 text-xs font-bold hover:bg-blue-500/30 flex items-center gap-1"
              >
                <span>Maps ↗</span>
              </a>
            )}

            {/* WhatsApp Share Button */}
            {customerPhone && (
              <button
                type="button"
                onClick={handleSendWhatsAppDispatch}
                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-md shadow-emerald-600/30 cursor-pointer"
                title={t('Send Dispatch Details on WhatsApp', 'واٹس ایپ پر آرڈر و لوکیشن بھیجیں')}
              >
                <Send className="h-3.5 w-3.5" />
                <span>WhatsApp</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main Area: Ergonomic Flex POS Layout — Category Rail + Menu Cards Grid + Sticky Active Cart */}
      <div className="flex flex-col md:flex-row gap-3.5 items-start w-full">
        {/* Left & Center Menu Workspace */}
        <div className="w-full md:flex-1 min-w-0 flex flex-col lg:flex-row gap-3 items-start">
          {/* Mobile / Tablet Compact Top Bar (Scrollable Categories + Right Management Cluster) */}
          <div className="w-full flex lg:hidden items-center justify-between gap-2 pb-1">
            <div className="flex items-center gap-1.5 overflow-x-auto flex-1 pb-1 custom-scrollbar chip-scroll">
              {categoryTabs.map(cat => {
                const isActive = activeCategory === cat.id;
                const catCount = catCountFor(cat.id);
                return (
                  <button
                    key={cat.id}
                    onClick={() => setActiveCategory(cat.id)}
                    className={`min-h-[44px] px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer border whitespace-nowrap inline-flex items-center ${
                      isActive
                        ? 'bg-amber-500 text-stone-950 border-amber-600 font-black shadow-sm'
                        : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-800 text-stone-700 dark:text-stone-300'
                    }`}
                  >
                    <span>{cat.icon ? `${cat.icon} ` : ''}{isEn ? cat.label : cat.labelUrdu}</span>
                    <span className="ms-1 text-[10px] opacity-75 font-mono">({catCount})</span>
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                onClick={handleOpenAddDish}
                className="min-h-[44px] px-3 py-2.5 rounded-xl bg-amber-500 text-black font-black text-xs flex items-center gap-1 cursor-pointer shadow-sm whitespace-normal"
              >
                <Plus className="h-3.5 w-3.5 stroke-[3]" />
                <span>{t('Dish', 'ڈش')}</span>
              </button>
              <button
                onClick={handleOpenCategoryManager}
                className="min-h-[44px] min-w-[44px] p-2.5 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-amber-500 cursor-pointer inline-flex items-center justify-center"
                title={t('Manage Categories', 'کیٹیگریز')}
              >
                <Tag className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Desktop Left Vertical Scrollable Category Rail + Dedicated Add Dish / Categories Header */}
          <aside className="hidden lg:flex flex-col w-52 xl:w-56 shrink-0 p-2.5 rounded-2xl bg-white dark:bg-stone-900/90 border border-stone-200 dark:border-stone-800 shadow-sm lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6.5rem)] space-y-2.5">
            {/* Management Cluster (Side Controls — Never Crowds Category Tabs) */}
            <div className="grid grid-cols-2 gap-1.5 pb-2.5 border-b border-stone-200 dark:border-stone-800 shrink-0">
              <button
                onClick={handleOpenAddDish}
                className="min-h-[44px] py-2.5 px-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-black font-black text-[10px] leading-tight transition-all flex items-center justify-center gap-1 cursor-pointer shadow-md shadow-amber-500/20 whitespace-normal"
              >
                <Plus className="h-3.5 w-3.5 stroke-[3] shrink-0" />
                <span className="whitespace-normal break-words text-center leading-tight">{t('Add Dish', 'نئی ڈش')}</span>
              </button>
              <button
                onClick={handleOpenCategoryManager}
                className="min-h-[44px] py-2.5 px-2 rounded-xl bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 font-bold text-[10px] leading-tight transition-all flex items-center justify-center gap-1 cursor-pointer whitespace-normal"
                title={t('Manage Categories', 'کیٹیگریز منیجر')}
              >
                <Tag className="h-3 w-3 text-amber-500 shrink-0" />
                <span className="whitespace-normal break-words text-center leading-tight">{t('Categories', 'کیٹیگریز')}</span>
              </button>
            </div>

            {/* Independently Scrollable Category List */}
            <div className="flex-1 overflow-y-auto space-y-1.5 pe-1 custom-scrollbar">
              {categoryTabs.map(cat => {
                const isActive = activeCategory === cat.id;
                const catCount = catCountFor(cat.id);
                return (
                  <button
                    key={cat.id}
                    onClick={() => setActiveCategory(cat.id)}
                    className={`w-full min-h-[44px] px-3 py-2.5 rounded-xl text-start transition-all cursor-pointer border flex items-center justify-between gap-2 ${
                      isActive
                        ? 'bg-amber-500 text-stone-950 border-amber-600 font-black shadow-sm'
                        : 'bg-stone-50 dark:bg-stone-950/60 border-stone-200/80 dark:border-stone-800 text-stone-700 dark:text-stone-300 hover:border-amber-500/50 hover:bg-stone-100 dark:hover:bg-stone-800/80'
                    }`}
                  >
                    <div className="min-w-0">
                      <span className="text-xs font-bold flex items-center gap-1.5 truncate">
                        {cat.icon && <span className="shrink-0">{cat.icon}</span>}
                        <span className="truncate">{isEn ? cat.label : cat.labelUrdu}</span>
                      </span>
                      <span className={`text-[10px] block truncate ${isActive ? 'text-stone-900/75 font-semibold' : 'text-stone-600 dark:text-stone-400'}`}>
                        {isEn ? cat.labelUrdu : cat.label}
                      </span>
                    </div>
                    <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono tracking-normal tabular-nums shrink-0 ${isActive ? 'bg-black/20 text-stone-950 font-black' : 'bg-stone-200 dark:bg-stone-800 text-stone-600 dark:text-stone-300'}`}>
                      {catCount}
                    </span>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Food Items Grid - Independently Scrollable Menu Cards */}
          <div className="w-full lg:flex-1 min-w-0 lg:max-h-[calc(100dvh-11.5rem)] lg:overflow-y-auto lg:pe-1.5 custom-scrollbar">
            {activeCombos.length > 0 && (
              <div className="mb-3">
                <p className="text-xs font-black uppercase tracking-wide text-amber-600 dark:text-amber-400 mb-2">
                  {isEn ? 'Combos & Deals' : 'کومبو ڈیلز'}
                </p>
                <div className="grid grid-cols-2 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-2.5 sm:gap-3">
                  {activeCombos.map(combo => {
                    const regular = comboRegularPrice(combo, menuItems);
                    const saveAmt = comboSavings(combo, menuItems);
                    return (
                      <button
                        key={combo.id}
                        type="button"
                        onClick={() => addComboToCart(combo)}
                        className="text-start p-3 rounded-2xl bg-gradient-to-br from-amber-500/20 to-emerald-500/10 border border-amber-500/40 hover:border-amber-500 shadow-xs transition-all cursor-pointer min-h-[110px]"
                      >
                        <span className="block text-xs font-black text-stone-900 dark:text-white line-clamp-2 break-words">
                          {isEn ? combo.name : (combo.nameUrdu || combo.name)}
                        </span>
                        <span className="block text-[11px] text-stone-600 dark:text-stone-400 line-clamp-2 break-words mt-1">
                          {combo.items.map(ci => {
                            const item = menuItems.find(m => m.id === ci.menuItemId);
                            return `${ci.qty}× ${item?.name || '?'}`;
                          }).join(' + ')}
                        </span>
                        <span className="block mt-2">
                          <span className="money-num font-black">{formatMoney(combo.comboPrice, settings)}</span>{' '}
                          <span className="money-num line-through text-stone-500 text-xs">{formatMoney(regular, settings)}</span>{' '}
                          <span className="money-num text-emerald-600 dark:text-emerald-400 text-xs font-bold">−{formatMoney(saveAmt, settings)}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            <div className="grid grid-cols-2 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-2.5 sm:gap-3">
            {filteredItems.map(item => (
              <div
                key={item.id}
                className={`cv-auto group p-2.5 sm:p-3 rounded-2xl bg-white dark:bg-stone-900/90 border border-stone-200 dark:border-stone-800/90 hover:border-amber-500/60 shadow-xs hover:shadow-md transition-all flex flex-col justify-between relative overflow-hidden min-h-[232px] sm:min-h-[250px] min-w-0 w-full ${item.isAvailable === false ? 'opacity-65 grayscale-[40%]' : ''}`}
              >
                <div>
                  {/* Dish Photo */}
                  <div 
                    onClick={() => handleOpenItem(item)}
                    className="relative h-20 sm:h-28 w-full rounded-xl overflow-hidden mb-2 bg-gradient-to-br from-amber-500/15 via-stone-100 to-emerald-500/10 dark:from-amber-500/10 dark:via-stone-900 dark:to-emerald-500/10 border border-stone-200 dark:border-stone-800 cursor-pointer"
                  >
                    {/* Fallback icon sits behind the photo: if the image
                        fails to load it hides itself (no broken alt-text
                        spill over the badges) and the icon shows instead. */}
                    <div className="absolute inset-0 flex items-center justify-center text-stone-400 dark:text-stone-600">
                      <UtensilsCrossed className="h-8 w-8 text-amber-600/50 dark:text-amber-500/40" />
                    </div>
                    {item.image && (
                      <img
                        src={item.image}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        onError={(e) => { e.currentTarget.style.display = 'none'; }}
                        className="absolute inset-0 h-full w-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    )}

                    {item.isAvailable === false && (
                      <div className="absolute inset-0 bg-black/65 flex items-center justify-center">
                        <span className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[10px] font-black tracking-wider uppercase shadow">
                          {t('SOLD OUT (86)', 'اسٹاک ختم')}
                        </span>
                      </div>
                    )}

                    {item.isPopular && item.isAvailable !== false && (
                      <span className="absolute top-1.5 start-1.5 px-2 py-0.5 rounded-md bg-amber-500 text-stone-950 text-[11px] font-black uppercase shadow-xs">
                        ★ POPULAR
                      </span>
                    )}

                    {item.spicyLevel && item.spicyLevel !== 'none' && (
                      <span className="absolute top-1.5 end-1.5 px-1.5 py-0.5 rounded-md bg-black/75 backdrop-blur-xs text-[11px] font-bold text-rose-300 border border-rose-500/40">
                        {item.spicyLevel === 'extra_hot' ? '🌶️🌶️🌶️' : item.spicyLevel === 'hot' ? '🌶️🌶️' : '🌶️'}
                      </span>
                    )}
                    {item.variants && item.variants.length > 0 && (
                      <span className="absolute bottom-1.5 start-1.5 px-2 py-0.5 rounded-md bg-white/95 dark:bg-stone-900/90 backdrop-blur-xs text-[11px] font-black text-amber-800 dark:text-amber-400 border border-amber-300 dark:border-amber-500/40 flex items-center gap-1 shadow-xs">
                        <Sparkles className="h-2.5 w-2.5" />
                        {item.variants.length} {isEn ? 'Types' : 'اقسام دستیاب'}
                      </span>
                    )}
                  </div>

                  {/* Title & Price */}
                  <div className="flex flex-col items-start gap-1 mb-1 min-w-0">
                    <span
                      onClick={() => handleOpenItem(item)}
                      title={isEn ? item.name : item.nameUrdu}
                      className="text-xs font-black text-stone-900 dark:text-white group-hover:text-amber-600 dark:group-hover:text-amber-400 transition-colors line-clamp-3 break-words leading-snug cursor-pointer min-w-0 w-full min-h-[2.6rem]"
                    >
                      {isEn ? item.name : item.nameUrdu}
                    </span>
                    {item.variants && item.variants.length > 0 ? (
                      <span dir="ltr" className="text-[11px] font-black px-1.5 py-0.5 rounded-md bg-amber-50 dark:bg-amber-500/15 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-500/30 shrink-0 money-num tracking-normal tabular-nums whitespace-nowrap">
                        {isEn ? 'From ' : 'شروع '}{formatMoney(Math.min(...item.variants.map(v => v.price)), settings)}
                      </span>
                    ) : (
                      <span dir="ltr" className="text-[11px] font-black px-1.5 py-0.5 rounded-md bg-amber-50 dark:bg-amber-500/15 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-500/30 shrink-0 money-num tracking-normal tabular-nums whitespace-nowrap">
                        {formatMoney(item.price, settings)}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-1 mb-1">
                    <p className="text-[11px] font-bold text-stone-600 dark:text-stone-300 font-serif line-clamp-2 break-words leading-[1.9] min-w-0">
                      {isEn ? item.nameUrdu : item.name}
                    </p>
                    {item.barcode && (
                      <span dir="ltr" className="text-[11px] font-mono tracking-normal tabular-nums px-1 py-0.2 rounded bg-stone-100 dark:bg-stone-900 text-stone-600 dark:text-stone-300 border border-stone-200 dark:border-stone-800 flex items-center gap-0.5 shrink-0">
                        <Barcode className="h-2.5 w-2.5 text-amber-600 dark:text-amber-400" />
                        {item.barcode}
                      </span>
                    )}
                  </div>

                  {/* Variety / Multiple Types Quick Selector */}
                  {item.variants && item.variants.length > 0 ? (
                    <div className="space-y-1.5 my-1.5">
                      <div className="flex flex-wrap items-center gap-1 py-0.5">
                        {item.variants.slice(0, 3).map((v, i) => (
                          <span key={i} dir="ltr" className="text-[10px] px-2 py-1 rounded bg-stone-100 dark:bg-stone-900 border border-stone-200 dark:border-stone-700/80 text-stone-700 dark:text-stone-300 font-bold tracking-normal tabular-nums whitespace-nowrap shrink-0">
                            {v.name.split(' ')[0]}: {formatMoney(v.price, settings)}
                          </span>
                        ))}
                        {item.variants.length > 3 && (
                          <span className="text-[11px] px-1 py-0.5 rounded bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 font-bold shrink-0">
                            +{item.variants.length - 3}
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => handleOpenItem(item)}
                        className="w-full min-h-[44px] py-2.5 rounded-xl bg-amber-50 dark:bg-amber-500/15 hover:bg-amber-500 hover:text-stone-950 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-500/40 text-[11px] font-black transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-xs whitespace-normal"
                      >
                        <UtensilsCrossed className="h-3 w-3 text-amber-600 dark:text-amber-400 group-hover:text-stone-950 shrink-0" />
                        <span className="whitespace-normal break-words text-center leading-tight">{t('Choose Type & Price', 'قسم و قیمت منتخب کریں')} ({item.variants.length})</span>
                      </button>
                    </div>
                  ) : (item.portionType === 'half_full' || item.halfPrice) ? (
                    <div className="flex items-center gap-1.5 my-1.5">
                      <button
                        onClick={() => handleAddPortionToCart(item, 'half')}
                        className="flex-1 min-h-[40px] py-2.5 rounded-lg bg-stone-100 dark:bg-stone-800/90 hover:bg-amber-500 hover:text-stone-950 border border-stone-200 dark:border-stone-700 text-[10px] font-bold tracking-normal tabular-nums transition-all text-stone-700 dark:text-stone-300 text-center cursor-pointer shadow-xs whitespace-normal"
                      >
                        {t('Half', 'نصف')}: {item.halfPrice || Math.round(item.price * 0.55)}
                      </button>
                      <button
                        onClick={() => handleAddPortionToCart(item, 'full')}
                        className="flex-1 min-h-[40px] py-2.5 rounded-lg bg-amber-50 dark:bg-amber-500/15 hover:bg-amber-500 hover:text-stone-950 border border-amber-300 dark:border-amber-500/30 text-[10px] font-bold tracking-normal tabular-nums transition-all text-amber-900 dark:text-amber-400 text-center cursor-pointer shadow-xs whitespace-normal"
                      >
                        {t('Full', 'فل')}: {item.fullPrice || item.price}
                      </button>
                    </div>
                  ) : null}
                </div>

                {/* Bottom Bar: Prep Time, Edit & Quick Add */}
                <div className="pt-2 mt-1.5 border-t border-stone-200 dark:border-stone-800/80 flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-stone-600 dark:text-stone-300">
                  <div className="flex items-center gap-1 font-bold text-[11px] text-stone-600 dark:text-stone-300">
                    <Clock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                    <span dir="ltr" className="tracking-normal tabular-nums whitespace-nowrap">{item.prepTimeMins || 15} min{item.calories ? ` · ${item.calories} kcal` : ''}</span>
                  </div>

                  <div className="flex items-center gap-1 w-full">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleToggleAvailability(item);
                      }}
                      className={`flex-1 min-h-[40px] min-w-0 sm:min-w-[44px] px-1 sm:px-2.5 py-2 rounded-md text-[11px] font-black border transition-colors cursor-pointer inline-flex items-center justify-center ${
                        item.isAvailable === false
                          ? 'bg-rose-500/15 text-rose-500 border-rose-500/40 hover:bg-emerald-500 hover:text-white'
                          : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 hover:bg-rose-500 hover:text-white'
                      }`}
                      title={item.isAvailable === false ? t('Mark Back In Stock', 'دوبارہ دستیاب کریں') : t('Mark 86 Sold Out', 'آئٹم ختم نشان زد کریں')}
                    >
                      {item.isAvailable === false ? '86' : 'OK'}
                    </button>

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOpenEditDish(item);
                      }}
                      className="min-h-[40px] min-w-[36px] sm:min-w-[40px] p-1.5 sm:p-2 rounded-lg text-stone-500 dark:text-stone-400 hover:text-amber-600 dark:hover:text-amber-400 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors inline-flex items-center justify-center cursor-pointer"
                      title={t('Edit Dish', 'ڈش ترمیم کریں')}
                    >
                      <Edit className="h-3 w-3" />
                    </button>

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteDish(item);
                      }}
                      className="min-h-[40px] min-w-[36px] sm:min-w-[40px] p-1.5 sm:p-2 rounded-lg text-stone-500 dark:text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors inline-flex items-center justify-center cursor-pointer"
                      title={t('Delete Dish', 'ڈش حذف کریں')}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>

                    <button
                      onClick={() => {
                        if (item.variants && item.variants.length > 0) {
                          handleOpenItem(item);
                        } else if (!item.isAvailable) {
                          setScanToast({ message: isEn ? 'Item is sold out.' : 'یہ آئٹم ختم ہے۔' });
                          setTimeout(() => setScanToast(null), 2500);
                        } else if (item.portionType === 'half_full' || (item.modifiers && item.modifiers.length > 0)) {
                          handleOpenItem(item);
                        } else {
                          addToCartDirect(item);
                        }
                      }}
                      className="min-h-[44px] min-w-[40px] sm:min-w-[44px] p-2 sm:p-2.5 rounded-lg bg-stone-100 dark:bg-stone-800 group-hover:bg-amber-500 group-hover:text-stone-950 text-stone-700 dark:text-stone-300 transition-all shadow-xs group-hover:scale-105 cursor-pointer border border-stone-200 dark:border-stone-700 inline-flex items-center justify-center shrink-0"
                      title={item.variants && item.variants.length > 0 ? t('Select Type', 'قسم منتخب کریں') : t('Quick Add to Cart', 'کارٹ میں شامل کریں')}
                    >
                      {item.variants && item.variants.length > 0 ? <Layers className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              </div>
            ))}
            </div>
            {filteredItems.length === 0 && (
              <div className="empty-state mt-3" role="status">
                <div className="empty-state-icon">
                  <Search className="h-6 w-6" />
                </div>
                <p className="mt-3 font-black text-stone-800 dark:text-white">
                  {menuItems.length === 0
                    ? t('Menu is empty — add your first dish', 'مینیو خالی ہے — پہلی ڈش شامل کریں')
                    : t('No dish matches this search', 'اس تلاش سے کوئی ڈش نہیں ملی')}
                </p>
                <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                  {menuItems.length === 0
                    ? t('Dishes you add appear here instantly for billing.', 'شامل کی گئی ڈشز بلنگ کے لیے یہاں فوراً آئیں گی۔')
                    : t('Try a shorter name, a barcode, or clear the search.', 'چھوٹا نام یا بارکوڈ آزمائیں، یا تلاش صاف کریں۔')}
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  {search && (
                    <button
                      type="button"
                      onClick={() => { setSearch(''); setActiveCategory('all'); searchInputRef.current?.focus(); }}
                      className="btn-accent min-h-[44px] px-4 py-2 rounded-xl text-xs font-black cursor-pointer"
                    >
                      {t('Clear search & show all', 'تلاش صاف کریں — سب دکھائیں')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleOpenAddDish}
                    className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-black bg-white dark:bg-stone-900 border border-stone-300 dark:border-stone-700 text-stone-700 dark:text-stone-200 cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <Plus className="h-3.5 w-3.5" /> {t('Add Dish', 'نئی ڈش')}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Fixed Ergonomic Cart Drawer */}
        <div id="pos-cart" className="w-full md:w-[330px] lg:w-[380px] xl:w-[430px] 2xl:w-[460px] shrink-0 p-4 rounded-2xl bg-white dark:bg-stone-900/90 border border-stone-200 dark:border-amber-500/30 shadow-lg space-y-3 scroll-mt-32 md:sticky md:top-20 md:max-h-[calc(100dvh-6.5rem)] md:overflow-y-auto custom-scrollbar z-10">
          <div className="flex items-center justify-between pb-2.5 border-b border-stone-200 dark:border-stone-800">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-xl bg-amber-100 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400">
                <UtensilsCrossed className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-xs sm:text-sm font-bold text-stone-900 dark:text-white">
                  {t('Active Order Cart', 'آرڈر کارٹ')}
                </h3>
                <p className="text-[10px] text-stone-500 dark:text-stone-400 font-mono">
                  {orderType === 'dine_in' ? `Table: ${selectedTable?.tableNumber || 'N/A'}` : orderType.toUpperCase()}
                  {currentWaiter && ` • Waiter: ${currentWaiter.employeeId}`}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              {heldOrders.length > 0 && (
                <button
                  type="button"
                  onClick={() => setHeldModalOpen(true)}
                  className="px-2 py-1 rounded-lg bg-purple-500/15 text-purple-600 dark:text-purple-300 border border-purple-500/30 text-[10px] font-black flex items-center gap-1 hover:bg-purple-500 hover:text-white transition-colors cursor-pointer"
                  title={t('View Held / Parked Bills', 'ہولڈ بل دیکھیں')}
                >
                  <PlayCircle className="h-3 w-3" />
                  <span>{heldOrders.length}</span>
                </button>
              )}
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={handleHoldCurrentCart}
                  className="px-2 py-1 rounded-lg bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border border-stone-300 dark:border-stone-700 text-[10px] font-bold flex items-center gap-1 hover:border-amber-500 hover:text-amber-500 transition-colors cursor-pointer"
                  title={t('Hold / Park Order for later', 'بل عارضی ہولڈ کریں')}
                >
                  <PauseCircle className="h-3 w-3" />
                  <span>{t('Hold', 'ہولڈ')}</span>
                </button>
              )}
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-500/20 text-amber-900 dark:text-amber-400 font-bold font-mono">
                {cartItemCount} {t('Items', 'آئٹمز')}
              </span>
            </div>
          </div>

          {/* Customer (dine-in/takeaway): pick known or add inline — cart stays intact */}
          <div className="flex flex-wrap items-center gap-1.5">
            <input
              type="text"
              list="pos-known-customers"
              placeholder={t('Customer Name...', 'کسٹمر کا نام...')}
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              className="flex-1 min-w-[120px] min-h-[44px] bg-white dark:bg-stone-900/90 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-xs text-stone-900 dark:text-stone-200 outline-none focus:ring-2 focus:ring-emerald-500"
            />
            <input
              type="tel"
              placeholder={t('Phone / WhatsApp...', 'فون نمبر...')}
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              className="flex-1 min-w-[120px] min-h-[44px] bg-white dark:bg-stone-900/90 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-xs text-stone-900 dark:text-stone-200 outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
            />
            <InlineAdd
              label={t('Naya Customer Add Karein', 'نیا کسٹمر شامل کریں')}
              title={t('Naya Customer Add Karein', 'نیا کسٹمر شامل کریں')}
              saveLabel={t('Save & Select', 'محفوظ کر کے منتخب کریں')}
              cancelLabel={t('Cancel', 'منسوخ')}
              fields={[
                { key: 'name', label: t('Customer Name', 'کسٹمر کا نام'), required: true },
                { key: 'phone', label: t('Phone / WhatsApp', 'فون / واٹس ایپ'), type: 'tel', required: true },
              ]}
              onSave={(v) => {
                const c = dataService.addCustomer(v.name, v.phone);
                setCustomerName(c.name);
                setCustomerPhone(c.phone);
              }}
            />
          </div>

          {/* CRM Returning Customer Quick Phone Lookup */}
          {(() => {
            const matchedCust = customerPhone.length >= 5 ? dataService.findCustomerByPhone(customerPhone) : undefined;
            if (!matchedCust) return null;
            return (
              <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-500/30 flex items-center justify-between text-[11px]">
                <div className="flex items-center gap-1.5 text-emerald-800 dark:text-emerald-300 font-bold">
                  <Award className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                  <span>{matchedCust.name} • {matchedCust.totalVisits} Visits • {matchedCust.loyaltyPoints} Pts</span>
                </div>
                {!customerName && (
                  <button
                    type="button"
                    onClick={() => {
                      setCustomerName(matchedCust.name);
                      if (matchedCust.address && !deliveryAddress) setDeliveryAddress(matchedCust.address);
                    }}
                    className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold cursor-pointer"
                  >
                    Fill
                  </button>
                )}
              </div>
            );
          })()}

          {/* If the current selected table has an active dining session */}
          {activeTableOrder && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-gradient-to-br dark:from-amber-950/40 dark:to-stone-900 border border-amber-300 dark:border-amber-500/50 shadow-xs space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 font-bold text-amber-900 dark:text-amber-400 text-xs">
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500"></span>
                  </span>
                  <span>{t('Active Dining Table', 'ٹیبل پر گاہک موجود ہے')}</span>
                </div>
                <span className="font-mono text-stone-600 dark:text-stone-400 text-xs font-bold">#{activeTableOrder.orderNumber}</span>
              </div>

              <div className="flex items-center justify-between text-stone-700 dark:text-stone-300 text-[11px]">
                <span>{t('Staff / Waiter:', 'ویٹر:')} <strong className="text-stone-900 dark:text-white">{(freshActiveOrder || activeTableOrder).waiterName || 'Staff'}</strong></span>
                <span>{t('Dishes on Table:', 'آئٹمز:')} <strong className="text-amber-900 dark:text-amber-300">{runningDishCount}</strong></span>
              </div>

              <div className="flex items-center justify-between font-black text-stone-900 dark:text-white pt-1.5 border-t border-amber-200 dark:border-amber-500/20 text-xs">
                <span className="text-stone-600 dark:text-stone-300">{t('Current Running Bill:', 'موجودہ بل:')}</span>
                <span dir="ltr" className="money-num tracking-normal tabular-nums text-emerald-700 dark:text-emerald-400 text-sm">{formatMoney(runningBill ? runningBill.total : activeTableOrder.totalAmount, settings)}</span>
              </div>

              {/* Table Bill Actions: Print Bill (کچا بل), Settle Table & Void (PIN) */}
              <div className="space-y-1.5 pt-1">
                <button
                  type="button"
                  onClick={handlePrintActiveTableBill}
                  className="w-full min-h-[44px] py-2.5 px-3 rounded-lg bg-white dark:bg-stone-800 hover:bg-stone-100 dark:hover:bg-stone-700 text-stone-800 dark:text-amber-300 font-bold text-xs flex items-center justify-center gap-1.5 border border-stone-300 dark:border-amber-500/30 cursor-pointer shadow-xs transition-all active:scale-95 whitespace-normal"
                >
                  <Printer className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span className="whitespace-normal">{t('Print Bill', 'کچا بل')}</span>
                </button>
                <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setTableSettleModalOpen(true)}
                  className="min-h-[44px] py-2.5 px-2 rounded-lg bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs flex items-center justify-center gap-1 cursor-pointer shadow-xs transition-all active:scale-95 whitespace-normal"
                >
                  <DollarSign className="h-3.5 w-3.5 shrink-0" />
                  <span className="whitespace-normal">{t('Settle', 'بل وصولی')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setVoidTargetOrder(activeTableOrder);
                    setVoidPinInput('');
                    setVoidReasonInput('');
                    setVoidErrorMsg('');
                  }}
                  className="min-h-[44px] py-2.5 px-2 rounded-lg bg-rose-500/15 hover:bg-rose-600 text-rose-600 dark:text-rose-400 hover:text-white font-bold text-xs flex items-center justify-center gap-1 border border-rose-500/30 cursor-pointer transition-all whitespace-normal"
                  title={t('Void Order with Manager PIN', 'منیجر پن سے آرڈر منسوخ کریں')}
                >
                  <Ban className="h-3.5 w-3.5 shrink-0" />
                  <span className="whitespace-normal">{t('Void', 'منسوخ')}</span>
                </button>
                </div>
              </div>
              {tableSettleModalOpen && (() => {
                // Round 14: recompute from the FRESH stored order's items
                // (all KOTs) at render/open time — never trust a possibly
                // stale totalAmount snapshot. Items are the truth.
                const freshOrder = dataService.getOrders().find(o => o.id === activeTableOrder.id) || activeTableOrder;
                const itemsSubtotal = computeSubtotal(freshOrder.items || []);
                const settleBill = computeBill({
                  subtotal: itemsSubtotal,
                  discount: freshOrder.discount || 0,
                  gstRate: freshOrder.gstRateSnapshot ?? settings.gstRate,
                  serviceChargeRate: freshOrder.serviceRateSnapshot ?? settings.serviceChargeRate,
                  serviceApplies: freshOrder.orderType === 'dine_in',
                  deliveryFee: freshOrder.deliveryFee || 0,
                });
                const settleItemCount = (freshOrder.items || []).reduce((s, it) => s + it.qty, 0);
                return (
                <div className="p-2.5 rounded-xl bg-stone-900 border border-emerald-500/40 space-y-2 text-[11px] mt-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-emerald-300">Settle {formatMoney(settleBill.total, settings)}:</span>
                    <button type="button" onClick={() => setTableSettleModalOpen(false)} className="text-stone-400 hover:text-white">×</button>
                  </div>
                  <div className="space-y-0.5 text-stone-400">
                    <div className="flex justify-between"><span>{t('Items', 'آئٹمز')} ({settleItemCount})</span><span dir="ltr" className="money-num tabular-nums">{formatMoney(settleBill.subtotal, settings)}</span></div>
                    {settleBill.discount > 0 && <div className="flex justify-between"><span>{t('Discount', 'رعایت')}</span><span dir="ltr" className="money-num tabular-nums">−{formatMoney(settleBill.discount, settings)}</span></div>}
                    <div className="flex justify-between"><span>{t('Tax + Service', 'ٹیکس + سروس')}</span><span dir="ltr" className="money-num tabular-nums">{formatMoney(settleBill.taxAmount + settleBill.serviceCharges, settings)}</span></div>
                  </div>
                  {(freshOrder.paidAmount || 0) > 0 && (
                    <div className="flex justify-between text-amber-300"><span>{t('Already paid', 'پہلے ادا')}</span><span dir="ltr" className="money-num tabular-nums">{formatMoney(freshOrder.paidAmount || 0, settings)}</span></div>
                  )}
                  <div className="grid grid-cols-2 gap-1.5">
                    <input type="number" min={0} value={tableSettleAmount} onChange={e => setTableSettleAmount(e.target.value)} placeholder={t('Amount (blank = full)', 'رقم (خالی = مکمل)')} className="bg-stone-950 border border-stone-700 rounded-lg px-2 py-2 text-emerald-400 font-mono text-xs" />
                    <input type="number" min={0} value={tableTendered} onChange={e => setTableTendered(e.target.value)} placeholder={t('Cash received', 'موصول نقد')} className="bg-stone-950 border border-stone-700 rounded-lg px-2 py-2 text-emerald-400 font-mono text-xs" />
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    <button type="button" onClick={() => handleSettleActiveTable('cash')} className="min-h-[44px] py-2 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer">Cash</button>
                    <button type="button" onClick={() => handleSettleActiveTable('card')} className="min-h-[44px] py-2 rounded-lg bg-blue-600 text-white font-bold cursor-pointer">Card</button>
                    <button type="button" onClick={() => handleSettleActiveTable('online')} className="min-h-[44px] py-2 rounded-lg bg-purple-600 text-white font-bold cursor-pointer">Online</button>
                    <button type="button" onClick={() => handleSettleActiveTable('khata')} className="min-h-[44px] py-2 rounded-lg bg-amber-600 text-white font-bold cursor-pointer">Khata</button>
                  </div>
                </div>
                );
              })()}
            </div>
          )}

          {/* Cart Items List */}
          <div className="max-h-72 xl:max-h-80 overflow-y-auto space-y-2 pe-1 custom-scrollbar">
            {cart.length === 0 ? (
              <div className="text-center py-8 text-stone-500 text-xs">
                <UtensilsCrossed className="h-7 w-7 mx-auto mb-2 opacity-30 text-amber-500" />
                {t('Cart is empty, select items or scan barcode.', 'کارٹ خالی ہے، مینیو سے کھانا منتخب کریں۔')}
              </div>
            ) : (
              cart.map((item) => {
                const unitPrice = resolveUnitPrice(item);
                const modifiersSum = item.selectedModifiers.reduce((s, m) => s + m.price, 0);
                const lineTotal = (unitPrice + modifiersSum) * item.qty;

                return (
                  <div
                    key={item.id}
                    className="p-2.5 rounded-xl bg-stone-50 dark:bg-stone-900/90 border border-stone-200 dark:border-stone-800/90 flex items-center justify-between gap-2 shadow-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1">
                        <span className="text-xs font-bold text-stone-900 dark:text-white line-clamp-2 break-words">
                          {isEn ? item.menuItem.name : item.menuItem.nameUrdu}
                        </span>
                        {item.portionSelected && (
                          <span className="text-[11px] px-1 py-0.2 rounded bg-amber-100 dark:bg-amber-500/15 text-amber-800 dark:text-amber-400 font-mono font-bold uppercase">
                            {item.portionSelected}
                          </span>
                        )}
                      </div>
                      {item.selectedVariant && (
                        <span className="text-[10px] text-amber-700 dark:text-amber-400 font-mono block">
                          [{item.selectedVariant.name}]
                        </span>
                      )}
                      {item.selectedModifiers.length > 0 && (
                        <span className="text-[11px] text-stone-500 dark:text-stone-400 block truncate">
                          + {item.selectedModifiers.map(m => m.name).join(', ')}
                        </span>
                      )}
                      {item.specialNotes && (
                        <span className="text-[11px] text-rose-600 dark:text-rose-400 block truncate">
                          ★ {item.specialNotes}
                        </span>
                      )}
                      <span dir="ltr" className="text-[10px] money-num tracking-normal tabular-nums text-stone-700 dark:text-stone-300 font-bold">
                        {formatMoney(lineTotal, settings)}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => updateCartQty(item.id, -1)}
                        className="min-h-[40px] min-w-[40px] p-2 rounded bg-stone-200 dark:bg-stone-800 hover:bg-stone-300 dark:hover:bg-stone-700 text-stone-800 dark:text-stone-300 transition-colors inline-flex items-center justify-center cursor-pointer"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span dir="ltr" className="w-6 text-center text-xs font-mono tracking-normal tabular-nums font-bold text-stone-900 dark:text-white">
                        {item.qty}
                      </span>
                      <button
                        onClick={() => updateCartQty(item.id, 1)}
                        className="min-h-[40px] min-w-[40px] p-2 rounded bg-stone-200 dark:bg-stone-800 hover:bg-stone-300 dark:hover:bg-stone-700 text-stone-800 dark:text-stone-300 transition-colors inline-flex items-center justify-center cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                      <button
                        onClick={() => removeCartItem(item.id)}
                        className="min-h-[40px] min-w-[40px] p-2 rounded text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-950/40 hover:text-rose-700 dark:hover:text-rose-300 transition-colors ms-0.5 inline-flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Cart Financial Summary & Staff Commission */}
          {cart.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t border-stone-200 dark:border-stone-800 text-xs">
              <div className="flex justify-between text-stone-600 dark:text-stone-400">
                <span>{t('Subtotal:', 'ذیلی میزان:')}</span>
                <span dir="ltr" className="money-num tracking-normal tabular-nums font-bold text-stone-900 dark:text-white">{formatMoney(cartSubtotal, settings)}</span>
              </div>

              <div className="flex justify-between items-center text-stone-600 dark:text-stone-400">
                <span>{t('Discount:', 'رعایت:')}</span>
                <input
                  type="number"
                  min={0}
                  value={discountAmount}
                  onChange={(e) => setDiscountAmount(clampDiscount(cartSubtotal, Number(e.target.value) || 0))}
                  className="w-20 text-center bg-stone-50 dark:bg-stone-900 border border-stone-300 dark:border-stone-700 rounded-lg py-0.5 text-xs font-mono text-stone-900 dark:text-amber-400"
                />
              </div>

              <div className="flex justify-between text-stone-600 dark:text-stone-400">
                <span>{t(`GST / Sales Tax (${settings.gstRate}%):`, `سیلز ٹیکس (${settings.gstRate}%):`)}</span>
                <span dir="ltr" className="money-num tracking-normal tabular-nums font-bold text-stone-800 dark:text-stone-200">{formatMoney(taxAmount, settings)}</span>
              </div>

              {orderType === 'dine_in' && (
                <div className="flex justify-between text-stone-600 dark:text-stone-400">
                  <span>{t(`Service Charges (${settings.serviceChargeRate}%):`, `سروس چارجز (${settings.serviceChargeRate}%):`)}</span>
                  <span dir="ltr" className="money-num tracking-normal tabular-nums font-bold text-stone-800 dark:text-stone-200">{formatMoney(serviceCharges, settings)}</span>
                </div>
              )}

              {orderType === 'delivery' && (
                <div className="flex justify-between text-stone-600 dark:text-stone-400">
                  <span>{t('Delivery Charges:', 'ڈلیوری چارجز:')}</span>
                  <span dir="ltr" className="money-num tracking-normal tabular-nums font-bold text-stone-800 dark:text-stone-200">{formatMoney(deliveryFee, settings)}</span>
                </div>
              )}

              {/* Delivery Details Summary Badge */}
              {orderType === 'delivery' && (
                <div className="p-2 rounded-xl bg-purple-50 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-500/30 text-[11px] space-y-1">
                  <div className="flex justify-between text-purple-900 dark:text-purple-300 font-bold">
                    <span>{t('Rider:', 'رائڈر:')}</span>
                    <span>{employees.find(e => e.employeeId === selectedRiderId || e.id === selectedRiderId)?.name || t('Not Assigned', 'غیر مقرر')}</span>
                  </div>
                  {deliveryAddress && (
                    <div className="text-stone-600 dark:text-stone-400 truncate">
                      🏠 {deliveryAddress}
                    </div>
                  )}
                  {deliveryLocationUrl && (
                    <div className="text-emerald-700 dark:text-emerald-400 font-bold flex items-center gap-1">
                      <MapPin className="h-3 w-3" />
                      <span>{t('Google Maps Pin Attached', 'گوگل میپس پن منسلک')}</span>
                    </div>
                  )}
                </div>
              )}

              {/* Waiter Commission Preview */}
              {currentWaiter && (
                <div className="flex justify-between text-cyan-700 dark:text-cyan-400/90 text-[11px] pt-1 border-t border-stone-200 dark:border-stone-800/80">
                  <span>{t('Staff Commission Earned:', 'ویٹر کمیشن رقم:')}</span>
                  <span dir="ltr" className="money-num tracking-normal tabular-nums font-bold">{formatMoney(estimatedCommission, settings)} ({currentWaiter.commissionRate}%)</span>
                </div>
              )}

              <div className="flex justify-between text-sm font-black text-stone-900 dark:text-white pt-2 border-t border-dashed border-stone-300 dark:border-stone-700">
                <span>{t('Net Payable:', 'کل واجب الادا:')}</span>
                <span dir="ltr" className="text-base money-num tracking-normal tabular-nums text-amber-700 dark:text-amber-400 font-black">{formatMoney(grandTotal, settings)}</span>
              </div>

              {/* Action Buttons */}
              <div className="space-y-2 pt-2">
                {activeTableOrder && cart.length > 0 ? (
                  <button
                    type="button"
                    onClick={handleAddIncrementalKotToTable}
                    className="w-full min-h-[48px] flex items-center justify-center gap-2 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-xs shadow-md transition-all active:scale-95 cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                    <span>{t('Send Extra Dishes (Incremental KOT) to Kitchen', 'اضافی کھانا کچن کو روانہ کریں (KOT)')}</span>
                  </button>
                ) : (
                  <button
                    onClick={handleGenerateKot}
                    className="w-full min-h-[48px] flex items-center justify-center gap-2 py-2.5 rounded-xl bg-gradient-to-r from-orange-600 to-amber-600 hover:from-orange-500 hover:to-amber-500 text-white font-bold text-xs shadow-md transition-all active:scale-95 cursor-pointer"
                  >
                    <ChefHat className="h-4 w-4" />
                    {orderType === 'delivery' ? t('Send Delivery to Kitchen (KOT)', 'ڈلیوری آرڈر کچن کو روانہ کریں (KOT)') : t('Send Order to Kitchen (KOT)', 'KOT کچن کو روانہ کریں')}
                  </button>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => handleSettleBill('cash')}
                    className="min-h-[48px] py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <Receipt className="h-3.5 w-3.5" />
                    {t('Cash Bill', 'کیش بل')}
                  </button>

                  <button
                    onClick={() => handleSettleBill('card')}
                    className="min-h-[48px] py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-md transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <Receipt className="h-3.5 w-3.5" />
                    {t('Card POS', 'کارڈ POS')}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setSplitCashAmt(Math.floor(grandTotal / 2));
                      setSplitCardAmt(grandTotal - Math.floor(grandTotal / 2));
                      setSplitOnlineAmt(0);
                      setSplitModalOpen(true);
                    }}
                    className="col-span-2 min-h-[48px] py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500 text-amber-700 dark:text-amber-300 hover:text-black border border-amber-500/40 font-black text-xs transition-all cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <Split className="h-3.5 w-3.5" />
                    {t('Split Payment (Cash + Card + Online)', 'مشترکہ ادائیگی (کیش + کارڈ + آن لائن)')}
                  </button>

                  {orderType === 'room_service' && (
                    <button
                      onClick={() => handleSettleBill('room_folio')}
                      className="col-span-2 min-h-[48px] py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white font-bold text-xs shadow-md transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      <Building2 className="h-3.5 w-3.5" />
                      {t('Post to Room Folio', 'کمرے کے کھاتے میں شامل کریں')}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Mobile sticky checkout bar: total + KOT/Settle always reachable
          above the bottom nav while the menu scrolls (cart sits below). */}
      {(cart.length > 0 || activeTableOrder) && (
        <>
          <div className="h-20 lg:hidden" aria-hidden="true" />
          <div
            data-testid="pos-sticky-checkout"
            className="lg:hidden fixed inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 rounded-2xl bg-white/95 dark:bg-stone-900/95 backdrop-blur-md border border-amber-500/50 shadow-2xl p-2 flex items-center gap-2"
          >
            <button
              type="button"
              onClick={() => document.getElementById('pos-cart')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
              className="min-w-0 flex-1 text-start px-1.5 py-1 rounded-xl cursor-pointer"
              aria-label={t('View cart', 'کارٹ دیکھیں')}
            >
              <span className="block text-[11px] font-bold text-stone-500 dark:text-stone-400 truncate">
                {cart.length > 0
                  ? `${cart.reduce((s, i) => s + i.qty, 0)} ${t('Items', 'آئٹمز')} · ${t('View Cart', 'کارٹ دیکھیں')}`
                  : t('Running Bill', 'موجودہ بل')}
              </span>
              <span dir="ltr" className="block money-num tabular-nums tracking-normal font-black text-base text-amber-700 dark:text-amber-400 truncate">
                {formatMoney(cart.length > 0 ? grandTotal : (activeTableOrder?.totalAmount || 0), settings)}
              </span>
            </button>
            {cart.length > 0 ? (
              <>
                <button
                  type="button"
                  onClick={activeTableOrder ? handleAddIncrementalKotToTable : handleGenerateKot}
                  className="min-h-[48px] shrink-0 px-3 rounded-xl bg-gradient-to-r from-orange-600 to-amber-600 text-white font-black text-xs flex items-center gap-1.5 cursor-pointer shadow-md active:scale-95"
                >
                  <ChefHat className="h-4 w-4 shrink-0" />
                  <span>KOT</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSettleBill('cash')}
                  className="min-h-[48px] shrink-0 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs flex items-center gap-1.5 cursor-pointer shadow-md active:scale-95"
                >
                  <Receipt className="h-4 w-4 shrink-0" />
                  <span>{t('Cash Bill', 'کیش بل')}</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setTableSettleModalOpen(true);
                  document.getElementById('pos-cart')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
                className="min-h-[48px] shrink-0 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 text-white font-black text-xs flex items-center gap-1.5 cursor-pointer shadow-md active:scale-95"
              >
                <DollarSign className="h-4 w-4 shrink-0" />
                <span>{t('Settle', 'بل وصولی')}</span>
              </button>
            )}
          </div>
        </>
      )}

      {/* Barcode Quick Scan Modal */}
      {barcodeModalOpen && (
        <div 
          className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in"
          onClick={() => setBarcodeModalOpen(false)}
        >
          <div 
            className="w-full max-w-sm bg-stone-900 rounded-3xl border border-amber-500/30 p-4 sm:p-6 shadow-2xl space-y-4 max-h-[92dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-stone-800">
              <div className="flex items-center gap-2">
                <Barcode className="h-5 w-5 text-amber-400" />
                <h3 className="font-bold text-sm text-white">
                  {t('Scan / Enter Barcode', 'بارکوڈ اسکینر')}
                </h3>
              </div>
              <button
                onClick={() => setBarcodeModalOpen(false)}
                className="min-h-[40px] min-w-[40px] p-1.5 rounded-xl text-stone-400 hover:text-white hover:bg-stone-800 cursor-pointer inline-flex items-center justify-center shrink-0"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="text-xs text-stone-400 leading-relaxed">
              {t(
                'Scan dish barcode with your laser scanner or enter item code:',
                'لیزر اسکینر سے بارکوڈ اسکین کریں یا کوڈ درج کریں:'
              )}
            </p>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (barcodeInput.trim()) {
                  handleProcessBarcode(barcodeInput.trim());
                }
              }}
              className="space-y-3"
            >
              <input
                type="text"
                autoFocus
                placeholder="1001, 1002..."
                value={barcodeInput}
                onChange={(e) => setBarcodeInput(e.target.value)}
                className="w-full bg-stone-950 border border-stone-700 rounded-2xl px-4 py-2.5 text-center text-sm font-mono tracking-normal tabular-nums text-amber-400 focus:ring-2 focus:ring-amber-500"
              />
              <button
                type="submit"
                className="w-full min-h-[44px] py-2.5 rounded-xl bg-amber-500 text-black font-bold text-xs hover:bg-amber-600 cursor-pointer shadow-md whitespace-normal"
              >
                {t('Add to Cart', 'کارٹ میں شامل کریں')}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Dish Modal */}
      {dishModalOpen && (
        <div className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in">
          <div className="w-full max-w-lg bg-stone-900 rounded-3xl border border-amber-500/30 p-4 sm:p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-stone-800">
              <div className="flex items-center gap-2">
                <UtensilsCrossed className="h-5 w-5 text-amber-400" />
                <h3 className="font-bold text-sm text-white">
                  {editingDish ? t('Edit Menu Dish', 'کھانے کی ترمیم') : t('Add New Menu Dish', 'نیا کھانا شامل کریں')}
                </h3>
              </div>
              <button
                onClick={() => setDishModalOpen(false)}
                className="min-h-[40px] min-w-[40px] p-1.5 rounded-xl text-stone-400 hover:text-white hover:bg-stone-800 cursor-pointer inline-flex items-center justify-center shrink-0"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveDish} className="space-y-3.5 text-xs">
              {/* Dish Names */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-stone-300 font-bold mb-1">{t('Dish Name (English)', 'ڈش کا نام (انگریزی)')}</label>
                  <input
                    type="text"
                    required
                    value={dishFormData.name}
                    onChange={e => setDishFormData({ ...dishFormData, name: e.target.value })}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-white"
                    placeholder="e.g. Chicken Shinwari Karahi"
                  />
                </div>

                <div>
                  <label className="block text-stone-300 font-bold mb-1">{t('Dish Name (Urdu)', 'ڈش کا نام (اردو)')}</label>
                  <input
                    type="text"
                    value={dishFormData.nameUrdu}
                    onChange={e => setDishFormData({ ...dishFormData, nameUrdu: e.target.value })}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-white font-serif"
                    placeholder="مثلاً چکن شنواری کڑاہی"
                  />
                </div>
              </div>

              {/* Category & Portion Type */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-stone-300 font-bold mb-1">{t('Category', 'کیٹگری')}</label>
                  <select
                    value={dishFormData.category}
                    onChange={e => {
                      const nextCat = e.target.value as MenuItemCategory;
                      const nextStation = dataService.getDishStation({ category: nextCat, name: dishFormData.name || '' });
                      setDishFormData({ ...dishFormData, category: nextCat, station: nextStation });
                    }}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-white cursor-pointer"
                  >
                    {categories.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.icon ? `${c.icon} ` : ''}{c.name} ({c.nameUrdu})
                      </option>
                    ))}
                  </select>
                  <div className="mt-1.5">
                    <InlineAdd
                      label={t('Nayi Category Add Karein', 'نئی کیٹیگری شامل کریں')}
                      title={t('Nayi Category Add Karein', 'نئی کیٹیگری شامل کریں')}
                      saveLabel={t('Save & Select', 'محفوظ کر کے منتخب کریں')}
                      cancelLabel={t('Cancel', 'منسوخ')}
                      fields={[
                        { key: 'name', label: t('Category Name', 'کیٹیگری کا نام'), required: true, placeholder: 'e.g. Seafood' },
                        { key: 'nameUrdu', label: t('Urdu Name (optional)', 'اردو نام (اختیاری)') },
                      ]}
                      onSave={(v) => {
                        const id = v.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_') || `cat_${Date.now()}`;
                        dataService.saveCategory({ id, name: v.name.trim(), nameUrdu: v.nameUrdu.trim() || v.name.trim(), icon: '🍽️' });
                        setCategories(dataService.getCategories());
                        setDishFormData(prev => ({ ...prev, category: id as MenuItemCategory }));
                      }}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-stone-300 font-bold mb-1">{t('Portion Style', 'پورشن انداز')}</label>
                  <select
                    value={dishFormData.portionType}
                    onChange={e => setDishFormData({ ...dishFormData, portionType: e.target.value as PortionType })}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-white cursor-pointer"
                  >
                    <option value="custom_variants">Multiple Types &amp; Individual Prices (مختلف اقسام و الگ قیمتیں)</option>
                    <option value="half_full">Half &amp; Full Portions (نصف اور فل)</option>
                    <option value="single">Single Fixed Price (سنگل قیمت)</option>
                    <option value="sizes">Sizes (Small / Medium / Large)</option>
                  </select>
                </div>
              </div>

              {/* Pricing: Half & Full */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-stone-300 font-bold mb-1">{t(`Base / Starting Price (${settings.currencySymbol || settings.defaultCurrency || 'Rs.'})`, `بنیادی قیمت (${settings.currencySymbol || settings.defaultCurrency || 'Rs.'})`)}</label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={dishFormData.fullPrice || dishFormData.price}
                    onChange={e => setDishFormData({ ...dishFormData, fullPrice: Number(e.target.value), price: Number(e.target.value) })}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-amber-400 font-mono font-bold"
                  />
                </div>

                <div>
                  <label className="block text-stone-300 font-bold mb-1">{t(`Half Price (${settings.currencySymbol || settings.defaultCurrency || 'Rs.'})`, `نصف قیمت (${settings.currencySymbol || settings.defaultCurrency || 'Rs.'})`)}</label>
                  <input
                    type="number"
                    min={0}
                    value={dishFormData.halfPrice || ''}
                    onChange={e => setDishFormData({ ...dishFormData, halfPrice: Number(e.target.value) || undefined })}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-white font-mono"
                    placeholder="e.g. 650"
                  />
                </div>

                <div>
                  <label className="block text-stone-300 font-bold mb-1">{t(`Cost Price (${settings.currencySymbol || settings.defaultCurrency || 'Rs.'})`, `لاگت قیمت (${settings.currencySymbol || settings.defaultCurrency || 'Rs.'})`)}</label>
                  <input
                    type="number"
                    min={0}
                    value={dishFormData.costPrice || ''}
                    onChange={e => setDishFormData({ ...dishFormData, costPrice: Number(e.target.value) || 0 })}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-white font-mono"
                    placeholder="e.g. 500"
                  />
                </div>
              </div>

              {/* Types & Sub-Variants Builder */}
              <div className="p-3.5 rounded-2xl bg-stone-950 border border-stone-800 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div>
                    <label className="text-xs font-bold text-amber-400 block flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5" />
                      {t('Dish Varieties & Prices (اقسام و قیمتیں)', 'ڈش کی اقسام و الگ الگ قیمتیں')}
                    </label>
                    <p className="text-[10px] text-stone-400">
                      {t('Add different types/flavors with individual prices (e.g. Zinger, Beef, Tower, or Mango Shake, Oreo Shake).', 'مختلف ورائٹی یا فلیورز مع قیمتیں شامل کریں (مثلاً زنگر، بیف، یا مینگو شیک، چاکلیٹ شیک)۔')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddVariantRow}
                    className="px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-400 border border-amber-500/40 text-xs font-bold hover:bg-amber-500 hover:text-black transition-all flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {t('Add Type', 'قسم شامل کریں')}
                  </button>
                </div>

                {dishVariants.length === 0 ? (
                  <div className="p-3 rounded-xl bg-stone-900/60 border border-dashed border-stone-800 text-center text-xs text-stone-500">
                    {t('No special varieties added. Standard base price applies.', 'کوئی ذیلی قسم شامل نہیں۔ بیس قیمت لاگو ہوگی۔')}
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                    {dishVariants.map((v, vIdx) => (
                      <div key={v.id || vIdx} className="grid grid-cols-2 sm:grid-cols-12 gap-1.5 items-center bg-stone-900 p-2 rounded-xl border border-stone-800">
                        <input
                          type="text"
                          placeholder={t('Type Name (e.g. Zinger)', 'قسم کا نام (انگریزی)')}
                          value={v.name}
                          onChange={e => handleUpdateVariantRow(vIdx, 'name', e.target.value)}
                          className="col-span-2 sm:col-span-5 bg-stone-950 border border-stone-700 rounded-lg px-2 py-1 text-xs text-white"
                          required
                        />
                        <input
                          type="text"
                          placeholder={t('Urdu Name', 'اردو نام')}
                          value={v.nameUrdu || ''}
                          onChange={e => handleUpdateVariantRow(vIdx, 'nameUrdu', e.target.value)}
                          className="col-span-2 sm:col-span-4 bg-stone-950 border border-stone-700 rounded-lg px-2 py-1 text-xs text-white font-serif"
                        />
                        <input
                          type="number"
                          placeholder="Price"
                          min={0}
                          value={v.price}
                          onChange={e => handleUpdateVariantRow(vIdx, 'price', Number(e.target.value))}
                          className="col-span-1 sm:col-span-2 bg-stone-950 border border-stone-700 rounded-lg px-2 py-1 text-xs text-amber-400 font-mono font-bold"
                          required
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveVariantRow(vIdx)}
                          className="col-span-1 min-h-[40px] p-1 text-stone-500 hover:text-rose-400 text-center transition-colors cursor-pointer"
                          title="Remove"
                        >
                          <Trash2 className="h-3.5 w-3.5 mx-auto" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Spicy Level & Prep Time */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-stone-300 font-bold mb-1">{t('Spicy Level', 'مرچ کی شدت')}</label>
                  <select
                    value={dishFormData.spicyLevel}
                    onChange={e => setDishFormData({ ...dishFormData, spicyLevel: e.target.value as SpicyLevel })}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-white cursor-pointer"
                  >
                    <option value="none">No Spice (نارمل)</option>
                    <option value="mild">Mild 🌶️ (ہلکی)</option>
                    <option value="medium">Medium 🌶️🌶️ (درمیانی)</option>
                    <option value="hot">Hot 🌶️🌶️🌶️ (تیز)</option>
                    <option value="extra_hot">Extra Spicy 🔥</option>
                  </select>
                </div>

                <div>
                  <label className="block text-stone-300 font-bold mb-1">{t('Prep Time (Mins)', 'تیاری کا وقت')}</label>
                  <input
                    type="number"
                    min={1}
                    value={dishFormData.prepTimeMins || 15}
                    onChange={e => setDishFormData({ ...dishFormData, prepTimeMins: Number(e.target.value) || 15 })}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-white font-mono"
                  />
                </div>

                <div>
                  <label className="block text-stone-300 font-bold mb-1">{t('Barcode / SKU', 'بارکوڈ')}</label>
                  <input
                    type="text"
                    value={dishFormData.barcode}
                    onChange={e => setDishFormData({ ...dishFormData, barcode: e.target.value })}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-white font-mono"
                    placeholder="1001"
                  />
                </div>
              </div>

              {/* Kitchen Station & Availability Toggle */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-stone-300 font-bold mb-1">{t('KDS Kitchen Station', 'کچن اسٹیشن روٹنگ')}</label>
                  <select
                    value={dishFormData.station || 'kitchen'}
                    onChange={e => setDishFormData({ ...dishFormData, station: e.target.value as KitchenStation })}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-white cursor-pointer"
                  >
                    <option value="kitchen">🍲 Hot Kitchen / Karahi &amp; Rice</option>
                    <option value="bbq">🔥 BBQ / Tandoor &amp; Grill</option>
                    <option value="fastfood">🍔 Fast Food / Burger &amp; Fryer</option>
                    <option value="bar">🥤 Drinks &amp; Cold Bar</option>
                    <option value="bakery">🍨 Desserts &amp; Bakery</option>
                  </select>
                </div>

                <div className="flex items-end">
                  <button
                    type="button"
                    onClick={() => setDishFormData({ ...dishFormData, isAvailable: !(dishFormData.isAvailable ?? true) })}
                    className={`w-full py-2 px-3 rounded-xl border font-bold text-xs cursor-pointer transition-colors ${
                      (dishFormData.isAvailable ?? true)
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                        : 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                    }`}
                  >
                    {(dishFormData.isAvailable ?? true) ? '✅ In Stock (Available on POS)' : '⛔ Sold Out (86 Hidden)'}
                  </button>
                </div>
              </div>

              {/* Modifiers / Add-ons Builder */}
              <div className="p-3.5 rounded-2xl bg-stone-950 border border-stone-800 space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <label className="text-xs font-bold text-cyan-400 flex items-center gap-1.5">
                      <Plus className="h-3.5 w-3.5" />
                      {t('Add-ons & Modifiers (اضافی لوازمات)', 'اضافی ٹاپنگز و سائیڈ آئٹمز')}
                    </label>
                    <p className="text-[10px] text-stone-400">
                      {t('Optional paid extras (e.g. Extra Cheese +100, Mint Raita +60)', 'اضافی چیز، رائتہ یا ڈرنک قیمت کے ساتھ شامل کریں')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddModifierRow}
                    className="px-2.5 py-1 rounded-lg bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 text-xs font-bold hover:bg-cyan-500 hover:text-black cursor-pointer"
                  >
                    + Add-on
                  </button>
                </div>
                {dishModifiers.map((mod, mIdx) => (
                  <div key={mod.id || mIdx} className="grid grid-cols-2 sm:grid-cols-12 gap-1.5 items-center bg-stone-900 p-2 rounded-xl border border-stone-800">
                    <input
                      type="text"
                      placeholder="e.g. Extra Cheese"
                      value={mod.name}
                      onChange={e => setDishModifiers(prev => prev.map((x, idx) => idx === mIdx ? { ...x, name: e.target.value } : x))}
                      className="col-span-2 sm:col-span-7 bg-stone-950 border border-stone-700 rounded-lg px-2 py-1 text-xs text-white"
                    />
                    <input
                      type="number"
                      min={0}
                      value={mod.price}
                      onChange={e => setDishModifiers(prev => prev.map((x, idx) => idx === mIdx ? { ...x, price: Number(e.target.value) || 0 } : x))}
                      className="col-span-1 sm:col-span-3 bg-stone-950 border border-stone-700 rounded-lg px-2 py-1 text-xs text-amber-400 font-mono font-bold"
                    />
                    <button
                      type="button"
                      onClick={() => setDishModifiers(prev => prev.filter((_, idx) => idx !== mIdx))}
                      className="col-span-1 sm:col-span-2 min-h-[40px] p-1 text-stone-500 hover:text-rose-400 text-center cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5 mx-auto" />
                    </button>
                  </div>
                ))}
              </div>

              {/* Recipe BOM Linker (Auto Inventory Deduction + True COGS) */}
              <div className="p-3.5 rounded-2xl bg-stone-950 border border-stone-800 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <label className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                      <Package className="h-3.5 w-3.5" />
                      {t('Recipe BOM (Auto Stock Deduction)', 'ریسیپی اجزاء و خودکار اسٹاک کٹوتی')}
                    </label>
                    <p className="text-[10px] text-stone-400">
                      {t('Raw materials auto-deducted per sold plate', 'ہر آرڈر پر کچن خام مال سے خودکار کٹوتی')}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {dishRecipeBom.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const calcCost = dishRecipeBom.reduce((sum, b) => {
                            const rm = rawMaterialsList.find(r => r.id === b.rawMaterialId);
                            return sum + (rm ? rm.costPerUnit * b.qtyRequired : 0);
                          }, 0);
                          setDishFormData(prev => ({ ...prev, costPrice: Math.round(calcCost) }));
                        }}
                        className="px-2 py-1 rounded-lg bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[10px] font-bold cursor-pointer"
                      >
                        Calc Cost
                      </button>
                    )}
                    <InlineAdd
                      label={t('Naya Ingredient Add Karein', 'نیا اجزاء شامل کریں')}
                      title={t('Naya Ingredient Add Karein', 'نیا اجزاء شامل کریں')}
                      saveLabel={t('Save & Select', 'محفوظ کر کے منتخب کریں')}
                      cancelLabel={t('Cancel', 'منسوخ')}
                      className="min-h-[40px] px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 text-xs font-black cursor-pointer whitespace-normal break-words"
                      fields={[
                        { key: 'name', label: t('Ingredient / Raw Material Name', 'اجزاء کا نام'), required: true },
                        { key: 'unit', label: t('Unit', 'یونٹ'), type: 'select', options: ['kg','g','liter','ml','piece','packet'].map(u => ({ value: u, label: u })) },
                      ]}
                      onSave={(v) => {
                        const raw = createRawInline(v.name, v.unit as any);
                        setRawTick(x => x + 1);
                        setDishRecipeBom(prev => [...prev, { rawMaterialId: raw.id, rawMaterialName: raw.name, qtyRequired: 0.1, unit: raw.unit }]);
                      }}
                    />
                    <button
                      type="button"
                      onClick={handleAddBomRow}
                      className="min-h-[40px] px-2.5 py-1.5 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-xs font-bold hover:bg-emerald-500 hover:text-black cursor-pointer"
                    >
                      + Ingredient
                    </button>
                  </div>
                </div>
                {dishRecipeBom.map((bom, bIdx) => (
                  <div key={bIdx} className="grid grid-cols-2 sm:grid-cols-12 gap-1.5 items-center bg-stone-900 p-2 rounded-xl border border-stone-800">
                    <select
                      value={bom.rawMaterialId}
                      onChange={e => {
                        const rm = rawMaterialsList.find(r => r.id === e.target.value);
                        if (!rm) return;
                        setDishRecipeBom(prev => prev.map((x, idx) => idx === bIdx ? { ...x, rawMaterialId: rm.id, rawMaterialName: rm.name, unit: rm.unit } : x));
                      }}
                      className="col-span-2 sm:col-span-6 bg-stone-950 border border-stone-700 rounded-lg px-2 py-1 text-xs text-white"
                    >
                      {rawMaterialsList.map(rm => (
                        <option key={rm.id} value={rm.id}>{rm.name} ({rm.unit})</option>
                      ))}
                    </select>
                    <input
                      type="number"
                      step="0.05"
                      min={0}
                      value={bom.qtyRequired}
                      onChange={e => setDishRecipeBom(prev => prev.map((x, idx) => idx === bIdx ? { ...x, qtyRequired: Number(e.target.value) || 0 } : x))}
                      className="col-span-1 sm:col-span-3 bg-stone-950 border border-stone-700 rounded-lg px-2 py-1 text-xs text-emerald-400 font-mono font-bold"
                    />
                    <span className="col-span-1 sm:col-span-2 text-[11px] text-stone-400 text-center">{bom.unit}</span>
                    <button
                      type="button"
                      onClick={() => setDishRecipeBom(prev => prev.filter((_, idx) => idx !== bIdx))}
                      className="col-span-1 min-h-[40px] p-1 text-stone-500 hover:text-rose-400 text-center cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5 mx-auto" />
                    </button>
                  </div>
                ))}
              </div>

              {/* Photo Upload & Preset Picker */}
              <div className="space-y-2">
                <label className="block text-stone-300 font-bold">{t('Dish Photo (تصویر منتخب کریں)', 'کھانے کی تصویر')}</label>
                
                <div className="flex items-center gap-3">
                  {dishFormData.image ? (
                    <img src={dishFormData.image} alt="Preview" className="h-16 w-16 rounded-xl object-cover border border-stone-700 shrink-0" />
                  ) : (
                    <div className="h-16 w-16 rounded-xl bg-stone-950 border border-dashed border-stone-700 flex items-center justify-center shrink-0">
                      <ImageIcon className="h-6 w-6 text-stone-600" />
                    </div>
                  )}

                  <div className="flex-1 space-y-1.5">
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => dishImageInputRef.current?.click()}
                        className="px-3 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-400 font-bold hover:bg-amber-500 hover:text-black transition-all cursor-pointer flex items-center gap-1.5"
                      >
                        <Upload className="h-3 w-3" />
                        {t('Upload File', 'فائل اپلوڈ کریں')}
                      </button>
                      <input
                        ref={dishImageInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={handleDishImageUpload}
                      />
                    </div>
                    <input
                      type="text"
                      placeholder={t('Or paste image URL...', 'یا تصویر کا یو آر ایل درج کریں...')}
                      value={dishFormData.image}
                      onChange={e => setDishFormData({ ...dishFormData, image: e.target.value })}
                      className="w-full bg-stone-950 border border-stone-700 rounded-xl px-2.5 py-1 text-[11px] text-stone-300"
                    />
                  </div>
                </div>

                {/* Preset Image Thumbnails */}
                <div>
                  <span className="text-[10px] text-stone-400 block mb-1">{t('Quick Presets:', 'تجویز کردہ تصاویر:')}</span>
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                    {PRESET_FOOD_IMAGES.map((preset, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setDishFormData({ ...dishFormData, image: preset.url })}
                        className="px-2 py-1 rounded bg-stone-800 hover:bg-amber-500 hover:text-black text-[10px] text-stone-300 font-bold shrink-0 transition-colors cursor-pointer"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Description */}
              <div>
                <label className="block text-stone-300 font-bold mb-1">{t('Description / Recipe Notes', 'تفصیل')}</label>
                <textarea
                  rows={2}
                  value={dishFormData.description}
                  onChange={e => setDishFormData({ ...dishFormData, description: e.target.value })}
                  className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-white text-xs resize-none"
                  placeholder={t('Ingredients, cooking style...', 'اجزاء، پکانے کا طریقہ...')}
                />
              </div>

              <div className="pt-3 border-t border-stone-800 flex items-center justify-between gap-2">
                {editingDish ? (
                  <button
                    type="button"
                    onClick={() => {
                      setDishModalOpen(false);
                      handleDeleteDish(editingDish);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500 text-rose-300 hover:text-white border border-rose-500/30 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{t('Delete Dish', 'ڈش حذف کریں')}</span>
                  </button>
                ) : (
                  <div />
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setDishModalOpen(false)}
                    className="px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 font-bold cursor-pointer"
                  >
                    {t('Cancel', 'منسوخ')}
                  </button>
                  <button
                    type="submit"
                    className="px-6 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-black font-black shadow-md cursor-pointer"
                  >
                    {t('Save Dish to Menu', 'ڈش محفوظ کریں')}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Item Customization & Variety Selection Modal */}
      {selectedItemForModal && (
        <div className="fixed inset-0 z-[70] bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 animate-in fade-in">
          <div className="w-full max-w-xl bg-stone-900 rounded-3xl border border-amber-500/40 p-5 sm:p-6 shadow-2xl space-y-4 max-h-[92dvh] overflow-y-auto">
            {/* Top Modal Header with Dish Photo & Info */}
            <div className="flex items-start justify-between pb-3 border-b border-stone-800 gap-3">
              <div className="flex items-center gap-3">
                {selectedItemForModal.image && (
                  <img
                    src={selectedItemForModal.image}
                    alt=""
                    onError={(e) => { e.currentTarget.style.display = 'none'; }}
                    className="h-16 w-16 rounded-2xl object-cover border border-amber-500/30 shadow-md shrink-0 bg-stone-800"
                  />
                )}
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-black text-base sm:text-lg text-white">
                      {isEn ? selectedItemForModal.name : selectedItemForModal.nameUrdu}
                    </h3>
                    <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-400 border border-amber-500/30">
                      {selectedItemForModal.category}
                    </span>
                  </div>
                  <p className="text-xs text-amber-400/90 font-serif font-bold">
                    {isEn ? selectedItemForModal.nameUrdu : selectedItemForModal.name}
                  </p>
                  {selectedItemForModal.description && (
                    <p className="text-[11px] text-stone-400 line-clamp-1 mt-0.5">
                      {selectedItemForModal.description}
                    </p>
                  )}
                </div>
              </div>

              <button
                onClick={() => setSelectedItemForModal(null)}
                className="min-h-[40px] min-w-[40px] p-1.5 rounded-xl text-stone-400 hover:text-white hover:bg-stone-800 cursor-pointer inline-flex items-center justify-center shrink-0"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* List of Types & Sub-Variants */}
            {selectedItemForModal.variants && selectedItemForModal.variants.length > 0 && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-black text-amber-400 flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5" />
                    {t('Choose Type / Variety (اقسام منتخب کریں):', 'مطلوبہ قسم منتخب کریں:')}
                  </label>
                  <span className="text-[10px] text-stone-400 font-mono">
                    {selectedItemForModal.variants.length} {isEn ? 'Options' : 'اقسام دستیاب'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {selectedItemForModal.variants.map((v) => {
                    const isChosen = activeVariant?.id === v.id;
                    return (
                      <div
                        key={v.id}
                        onClick={() => setActiveVariant(v)}
                        className={`p-3 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between gap-2 relative ${
                          isChosen
                            ? 'bg-amber-500/15 border-amber-500 shadow-md shadow-amber-500/10'
                            : 'bg-stone-950/80 border-stone-800 hover:border-amber-500/40 hover:bg-stone-800/50'
                        }`}
                      >
                        <div>
                          <div className="flex items-start justify-between gap-1">
                            <span className="font-bold text-xs text-white leading-snug">
                              {v.name}
                            </span>
                            <span className="money-num font-black text-xs px-2 py-0.5 rounded-lg bg-amber-500/20 text-amber-400 shrink-0">
                              {formatMoney(v.price, settings)}
                            </span>
                          </div>
                          {v.nameUrdu && (
                            <p className="text-[11px] font-serif text-stone-400 font-bold mt-0.5">
                              {v.nameUrdu}
                            </p>
                          )}
                          {v.description && (
                            <p className="text-[10px] text-stone-500 line-clamp-1 mt-0.5">
                              {v.description}
                            </p>
                          )}
                        </div>

                        {/* Direct Add Button & Select indicator */}
                        <div className="pt-1.5 border-t border-stone-800/80 flex items-center justify-between">
                          <div className="flex items-center gap-1 text-[10px] text-stone-400">
                            <span className={`h-3 w-3 rounded-full border flex items-center justify-center ${isChosen ? 'border-amber-500 bg-amber-500' : 'border-stone-600'}`}>
                              {isChosen && <Check className="h-2 w-2 text-black stroke-[3]" />}
                            </span>
                            <span>{isChosen ? t('Selected', 'منتخب') : t('Customize', 'ترتیب')}</span>
                          </div>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleAddSpecificVariantDirect(selectedItemForModal, v);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-black font-black text-[11px] transition-all flex items-center gap-1 cursor-pointer shadow-sm hover:scale-105 active:scale-95"
                            title={t('Add this specific type to cart', 'یہ قسم کارٹ میں شامل کریں')}
                          >
                            <Plus className="h-3 w-3 stroke-[3]" />
                            <span>{t('Add', 'شامل کریں')}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Modifiers & Add-ons */}
            {selectedItemForModal.modifiers && selectedItemForModal.modifiers.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-stone-800">
                <label className="text-xs font-bold text-stone-300 block flex items-center gap-1.5">
                  <Plus className="h-3.5 w-3.5 text-amber-400" />
                  {t('Add-ons & Extras (اضافی لوازمات):', 'اضافی لوازمات:')}
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {selectedItemForModal.modifiers.map(mod => {
                    const isSelected = activeModifiers.some(m => m.id === mod.id);
                    return (
                      <div
                        key={mod.id}
                        onClick={() => {
                          if (isSelected) {
                            setActiveModifiers(prev => prev.filter(m => m.id !== mod.id));
                          } else {
                            setActiveModifiers(prev => [...prev, mod]);
                          }
                        }}
                        className={`p-2.5 rounded-xl border flex items-center justify-between text-xs font-bold cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-amber-500/15 border-amber-500 text-amber-300'
                            : 'bg-stone-950 border-stone-800 text-stone-300 hover:border-stone-700'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span className={`h-4 w-4 rounded-md border flex items-center justify-center ${isSelected ? 'bg-amber-500 border-amber-400 text-black' : 'border-stone-700'}`}>
                            {isSelected && <Check className="h-3 w-3 stroke-[3]" />}
                          </span>
                          <span>{mod.name}</span>
                        </div>
                        {mod.price > 0 && <span className="money-num text-amber-400">+{formatMoney(mod.price, settings)}</span>}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Cooking Notes Input */}
            <div className="space-y-1.5 pt-1">
              <label className="text-xs font-bold text-stone-300 block">
                {t('Special Kitchen Notes / Instructions:', 'شیف کے لیے خصوصی ہدایات:')}
              </label>
              <input
                type="text"
                placeholder={t('e.g. Less spicy, extra sauce, well done...', 'مثلاً: کم مرچ، تیز ساس، کرسپی...')}
                value={specialNotesInput}
                onChange={(e) => setSpecialNotesInput(e.target.value)}
                className="w-full bg-stone-950 border border-stone-800 rounded-xl px-3 py-2 text-xs text-white placeholder-stone-500 focus:ring-2 focus:ring-amber-500"
              />
            </div>

            {/* Bottom Confirm Action Bar */}
            <div className="pt-2 border-t border-stone-800 flex items-center justify-between gap-3">
              <div className="text-xs money-num">
                <span className="text-stone-300 block">{t('Selected Total:', 'کل رقم:')}</span>
                <span dir="ltr" className="text-base font-black tracking-normal tabular-nums text-amber-400">
                  {formatMoney(((activeVariant ? activeVariant.price : selectedItemForModal.price) + activeModifiers.reduce((s, m) => s + m.price, 0)), settings)}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedItemForModal(null)}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 font-bold text-xs cursor-pointer transition-colors whitespace-normal"
                >
                  {t('Done', 'مکمل')}
                </button>
                <button
                  type="button"
                  onClick={handleConfirmCustomItem}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-black font-black text-xs shadow-lg cursor-pointer transition-all active:scale-95 flex items-center gap-1.5 whitespace-normal"
                >
                  <Plus className="h-4 w-4 stroke-[3] shrink-0" />
                  <span className="whitespace-normal break-words text-center leading-tight">{t('Add Customized Item', 'کارٹ میں شامل کریں')}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Category Manager Modal */}
      {categoryModalOpen && (
        <div 
          className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in"
          onClick={() => setCategoryModalOpen(false)}
        >
          <div 
            className="w-full max-w-lg bg-stone-900 rounded-3xl border border-amber-500/40 p-4 sm:p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-stone-800">
              <div className="flex items-center gap-2">
                <Tag className="h-5 w-5 text-amber-400" />
                <h3 className="font-bold text-base text-white">
                  {t('Menu Category Manager', 'مینیو کیٹیگریز منیجر')}
                </h3>
              </div>
              <button
                onClick={() => setCategoryModalOpen(false)}
                className="min-h-[40px] min-w-[40px] p-1.5 rounded-xl text-stone-400 hover:text-white hover:bg-stone-800 cursor-pointer inline-flex items-center justify-center shrink-0"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Add / Edit Form */}
            <form onSubmit={handleSaveCategory} className="p-4 rounded-2xl bg-stone-950/80 border border-stone-800 space-y-3">
              <h4 className="text-xs font-black text-amber-400 uppercase tracking-wider">
                {editingCategory ? t('Edit Category', 'کیٹیگری ترمیم کریں') : t('Add New Category', 'نئی کیٹیگری شامل کریں')}
              </h4>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[11px] font-bold text-stone-300 block mb-1">
                    {t('Category Name (English)', 'نام (انگریزی)')} *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Drinks, Ice Cream, Desserts"
                    value={categoryFormData.name}
                    onChange={(e) => setCategoryFormData(prev => ({ ...prev, name: e.target.value }))}
                    className="w-full bg-stone-900 border border-stone-700 rounded-xl px-3 py-2 text-xs text-white focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-bold text-stone-300 block mb-1">
                    {t('Category Name (Urdu)', 'نام (اردو)')}
                  </label>
                  <input
                    type="text"
                    dir="rtl"
                    placeholder="مثلاً کولڈ ڈرنکس، آئس کریم"
                    value={categoryFormData.nameUrdu}
                    onChange={(e) => setCategoryFormData(prev => ({ ...prev, nameUrdu: e.target.value }))}
                    className="w-full bg-stone-900 border border-stone-700 rounded-xl px-3 py-2 text-xs text-amber-400 font-serif focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-bold text-stone-300 block mb-1">
                  {t('Icon / Emoji', 'آئیکون / ایموجی')}
                </label>
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {['🍽️', '🥤', '🍔', '🍗', '🥩', '🍚', '🍨', '☕', '🍕', '🍰', '🍟', '🍹'].map(emoji => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => setCategoryFormData(prev => ({ ...prev, icon: emoji }))}
                      className={`h-8 w-8 rounded-lg text-sm flex items-center justify-center border cursor-pointer transition-all shrink-0 ${
                        categoryFormData.icon === emoji
                          ? 'bg-amber-500/20 border-amber-500 scale-110 shadow-sm'
                          : 'bg-stone-900 border-stone-800 hover:border-stone-600'
                      }`}
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="submit"
                  className="flex-1 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-black font-black text-xs shadow-md transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <Check className="h-3.5 w-3.5 stroke-[3]" />
                  <span>{editingCategory ? t('Update Category', 'اپڈیٹ کریں') : t('Save Category', 'محفوظ کریں')}</span>
                </button>
                {editingCategory && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCategory(null);
                      setCategoryFormData({ name: '', nameUrdu: '', icon: '🍽️' });
                    }}
                    className="px-3 py-2 rounded-xl bg-stone-800 text-stone-300 text-xs font-bold hover:bg-stone-700 cursor-pointer"
                  >
                    {t('Cancel Edit', 'منسوخ')}
                  </button>
                )}
              </div>
            </form>

            {/* List of Existing Categories */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-stone-400">
                {t('Existing Categories', 'موجودہ کیٹیگریز')} ({categories.length})
              </h4>
              <div className="space-y-1.5 max-h-56 overflow-y-auto pe-1">
                {categories.map(cat => {
                  const itemCount = catCountFor(cat.id);
                  return (
                    <div
                      key={cat.id}
                      className="p-2.5 rounded-xl bg-stone-950/60 border border-stone-800/80 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <span className="text-lg shrink-0">{cat.icon || '🍽️'}</span>
                        <div className="min-w-0">
                          <span className="font-bold text-white text-xs block truncate" title={cat.name}>{cat.name}</span>
                          <span className="text-[10px] text-amber-500/80 block font-serif truncate">{cat.nameUrdu}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-stone-900 border border-stone-800 text-stone-400">
                          {itemCount} {t('items', 'آئٹمز')}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleEditCategory(cat)}
                          className="p-1.5 rounded-lg text-stone-400 hover:text-amber-400 hover:bg-stone-800 cursor-pointer"
                          title={t('Edit Category', 'ترمیم کریں')}
                        >
                          <Edit className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCategory(cat)}
                          className="p-1.5 rounded-lg text-stone-400 hover:text-rose-400 hover:bg-stone-800 cursor-pointer"
                          title={t('Delete Category', 'حذف کریں')}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Dish Confirm Modal */}
      {deleteConfirmDish && (
        <div 
          className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in"
          onClick={() => setDeleteConfirmDish(null)}
        >
          <div 
            className="w-full max-w-sm bg-stone-900 rounded-3xl border border-rose-500/50 p-4 sm:p-6 shadow-2xl space-y-4 text-center max-h-[92dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-12 rounded-2xl bg-rose-500/20 text-rose-400 border border-rose-500/40 flex items-center justify-center mx-auto">
              <AlertTriangle className="h-6 w-6" />
            </div>

            <div>
              <h3 className="text-base font-black text-white">
                {t('Delete Dish from Menu?', 'کیا آپ یہ ڈش مینیو سے حذف کرنا چاہتے ہیں؟')}
              </h3>
              <p className="text-xs text-amber-400 font-bold mt-1">
                {deleteConfirmDish.name} ({deleteConfirmDish.nameUrdu})
              </p>
              <p className="text-[11px] text-stone-400 mt-1">
                {t('This dish will be permanently removed from the POS and Waiter App.', 'یہ ڈش مستقل طور پر مینیو اور ویٹر ایپ سے ختم کر دی جائے گی۔')}
              </p>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={handleConfirmDeleteDish}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black text-xs shadow-md transition-all active:scale-95 cursor-pointer"
              >
                {t('Yes, Delete Dish', 'ہاں، ڈش حذف کریں')}
              </button>
              <button
                type="button"
                onClick={() => setDeleteConfirmDish(null)}
                className="px-4 py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-bold cursor-pointer"
              >
                {t('Cancel', 'منسوخ')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Category Confirm Modal */}
      {deleteConfirmCategory && (
        <div 
          className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in"
          onClick={() => setDeleteConfirmCategory(null)}
        >
          <div 
            className="w-full max-w-sm bg-stone-900 rounded-3xl border border-rose-500/50 p-4 sm:p-6 shadow-2xl space-y-4 text-center max-h-[92dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-12 rounded-2xl bg-rose-500/20 text-rose-400 border border-rose-500/40 flex items-center justify-center mx-auto">
              <AlertTriangle className="h-6 w-6" />
            </div>

            <div>
              <h3 className="text-base font-black text-white">
                {t('Delete Category?', 'کیٹیگری حذف کریں؟')}
              </h3>
              <p className="text-xs text-amber-400 font-bold mt-1">
                {deleteConfirmCategory.name} ({deleteConfirmCategory.nameUrdu})
              </p>
              <p className="text-[11px] text-stone-400 mt-1">
                {t('Dishes under this category will remain, but the category tab will be removed.', 'اس کیٹیگری کے کھانے محفوظ رہیں گے لیکن ٹیب ہٹا دیا جائے گا۔')}
              </p>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={handleConfirmDeleteCategory}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black text-xs shadow-md transition-all active:scale-95 cursor-pointer"
              >
                {t('Yes, Delete Category', 'ہاں، کیٹیگری حذف کریں')}
              </button>
              <button
                type="button"
                onClick={() => setDeleteConfirmCategory(null)}
                className="px-4 py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-bold cursor-pointer"
              >
                {t('Cancel', 'منسوخ')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Pending Waiter Orders Review & KOT Purchi Dispatch Modal */}
      {waiterOrderModalOpen && (
        <div 
          className="fixed inset-0 z-[70] bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 animate-in fade-in"
          onClick={() => setWaiterOrderModalOpen(false)}
        >
          <div 
            className="w-full max-w-3xl bg-stone-900 rounded-3xl border border-amber-500/40 p-5 sm:p-6 shadow-2xl space-y-4 max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-3 border-b border-stone-800 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="p-2.5 rounded-2xl bg-amber-500/15 text-amber-400 border border-amber-500/30">
                  <ChefHat className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-black text-white flex items-center gap-2">
                    <span>{t('Waiter Orders & KOT Purchi Dispatch', 'ویٹر آرڈرز و کچن پرچی ڈسپیچ', 'مراجعة طلبات الويتر وطباعة الپرچی')}</span>
                    <span className="px-2.5 py-0.5 rounded-full bg-amber-500 text-black font-mono font-black text-xs">
                      {pendingWaiterOrders.length}
                    </span>
                  </h3>
                  <p className="text-xs text-stone-400">
                    {t(
                      'Cashier Counter: Review booked items, print thermal KOT purchi (پرچی), and dispatch to Kitchen cook.',
                      'کاؤنٹر کیشئر: آئٹمز چیک کر کے پرچی نکالیں تاکہ کچن شیف کھانا پکانا شروع کرے۔'
                    )}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setWaiterOrderModalOpen(false)}
                className="p-2 rounded-xl text-stone-400 hover:text-white hover:bg-stone-800 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Orders List Container */}
            <div className="flex-1 overflow-y-auto space-y-3.5 pe-1">
              {pendingWaiterOrders.length === 0 ? (
                <div className="p-12 text-center text-stone-400 space-y-3">
                  <CheckCheck className="h-12 w-12 text-emerald-400 mx-auto opacity-70" />
                  <p className="font-bold text-sm text-white">
                    {t('All caught up! No pending waiter orders.', 'تمام آرڈرز مکمل ہیں! کوئی آرڈر زیر التواء نہیں ہے۔', 'لا توجد طلبات معلقة من الويتر.')}
                  </p>
                  <p className="text-xs text-stone-500">
                    {t('New table orders from waiter mobile phones will appear here instantly.', 'ویٹر کے موبائل سے بھیجے گئے نئے آرڈرز یہاں فوری طور پر ظاہر ہوں گے۔')}
                  </p>
                </div>
              ) : (
                pendingWaiterOrders.map(order => (
                  <div
                    key={order.id}
                    className="p-4 rounded-2xl bg-stone-950/90 border border-amber-500/30 hover:border-amber-500/60 transition-all space-y-3 shadow-lg"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-stone-800/80">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-black text-amber-400 text-sm sm:text-base">
                            {order.orderNumber}
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-stone-800 text-stone-300 font-bold text-[10px] uppercase">
                            {order.orderType.replace('_', ' ')}
                          </span>
                          <span className="text-xs text-stone-400">
                            • {new Date(order.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                        <div className="text-xs text-stone-300 mt-1 flex items-center gap-3">
                          {order.tableNumber && (
                            <span className="font-bold text-white">
                              🪑 {t('Table:', 'ٹیبل:')} <span className="text-amber-400 font-mono text-sm">{order.tableNumber}</span>
                            </span>
                          )}
                          {order.roomNumber && (
                            <span className="font-bold text-white">
                              🏨 {t('Room:', 'کمرہ:')} <span className="text-amber-400 font-mono text-sm">{order.roomNumber}</span>
                            </span>
                          )}
                          <span className="text-stone-400">
                            👤 {t('Waiter:', 'ویٹر:')} <strong className="text-emerald-400">{order.waiterName || order.waiterId || 'Staff'}</strong>
                          </span>
                        </div>
                      </div>

                      <div className="text-start sm:text-end">
                        <span className="text-[10px] text-stone-400 block">{t('Total Amount', 'کل رقم')}</span>
                        <span className="money-num font-black text-white text-base">
                          {formatMoney(order.totalAmount, settings)}
                        </span>
                      </div>
                    </div>

                    {/* Items List */}
                    <div className="space-y-1.5 bg-stone-900/90 p-3 rounded-xl border border-stone-800/80">
                      <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block mb-1">
                        {t('Ordered Items to Cook:', 'پکوان کی تفصیل برائے کچن:')}
                      </span>
                      {order.items.map((it, idx) => (
                        <div key={idx} className="flex justify-between items-center text-xs text-stone-200">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-black text-amber-400 text-sm">
                              {it.qty}x
                            </span>
                            <span>
                              <strong className="text-white">{it.menuItem.name}</strong>
                              {it.menuItem.nameUrdu && <span className="text-stone-400 text-[11px]"> ({it.menuItem.nameUrdu})</span>}
                              {it.selectedVariant && <span className="text-amber-400 text-[11px]"> [{it.selectedVariant.name}]</span>}
                              {it.portionSelected && <span className="text-stone-400 text-[10px]"> ({it.portionSelected.toUpperCase()})</span>}
                              {it.specialNotes && <span className="text-rose-400 text-[10px] block">★ {it.specialNotes}</span>}
                            </span>
                          </div>
                          <span className="money-num text-stone-400">
                            {formatMoney(it.menuItem.price * it.qty, settings)}
                          </span>
                        </div>
                      ))}
                    </div>

                    {/* Action Buttons: 1-Click Print KOT Purchi & Dispatch, or Reject */}
                    <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 pt-1">
                      <div className="text-[11px] text-stone-400">
                        {t('Status:', 'کیفیت:')}{' '}
                        <span className="text-amber-400 font-bold uppercase">
                          {order.status.replace('_', ' ')}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                        <button
                          type="button"
                          onClick={() => handleRejectWaiterOrder(order.id)}
                          className="px-3 py-2 rounded-xl bg-stone-800 hover:bg-rose-950/40 text-stone-400 hover:text-rose-400 border border-stone-700 hover:border-rose-500/50 text-xs font-bold transition-all cursor-pointer"
                        >
                          {t('Reject / Cancel', 'مسترد کریں', 'إلغاء')}
                        </button>

                        <button
                          type="button"
                          onClick={() => handleApproveWaiterOrder(order.id)}
                          className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 text-white font-black text-xs sm:text-sm shadow-lg shadow-emerald-500/25 transition-all active:scale-95 cursor-pointer flex items-center gap-2"
                        >
                          <Printer className="h-4 w-4" />
                          <span>{t('Print KOT Purchi & Dispatch to Kitchen', 'پرچی نکالیں اور کچن بھیجیں', 'طباعة الپرچی وإرسال للمطبخ')}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Modal Footer */}
            <div className="pt-2 border-t border-stone-800 flex justify-between items-center text-xs text-stone-400 shrink-0">
              <span>
                {t('Auto-refreshing live every 3s', 'ہر 3 سیکنڈ بعد ازخود اپڈیٹ')}
              </span>
              <button
                type="button"
                onClick={() => setWaiterOrderModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-white font-bold cursor-pointer"
              >
                {t('Close', 'بند کریں', 'إغلاق')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Held / Parked Bills Modal */}
      {heldModalOpen && (
        <div className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in" onClick={() => setHeldModalOpen(false)}>
          <div className="w-full max-w-md bg-stone-900 rounded-3xl border border-purple-500/40 p-4 sm:p-6 shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between pb-3 border-b border-stone-800">
              <div className="flex items-center gap-2">
                <PauseCircle className="h-5 w-5 text-purple-400" />
                <h3 className="font-bold text-sm text-white">{t('Held / Parked Bills', 'ہولڈ شدہ بلز')}</h3>
              </div>
              <button onClick={() => setHeldModalOpen(false)} className="min-h-[40px] min-w-[40px] p-1.5 rounded-xl text-stone-400 hover:text-white inline-flex items-center justify-center shrink-0"><X className="h-4 w-4" /></button>
            </div>
            {heldOrders.length === 0 ? (
              <p className="text-xs text-stone-400 text-center py-6">{t('No held bills yet.', 'کوئی ہولڈ بل موجود نہیں۔')}</p>
            ) : (
              <div className="space-y-2.5">
                {heldOrders.map(h => (
                  <div key={h.id} className="p-3 rounded-2xl bg-stone-950 border border-stone-800 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-xs text-white truncate">{h.label}</p>
                      <p className="text-[10px] text-stone-400">{h.items.length} items • {new Date(h.savedAt).toLocaleTimeString()}</p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleResumeHeldBill(h)}
                        className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                      >
                        Resume
                      </button>
                      <button
                        type="button"
                        onClick={() => { dataService.deleteHeldOrder(h.id); setHeldOrders(dataService.getHeldOrders()); }}
                        className="p-1.5 rounded-xl bg-stone-800 text-rose-400 hover:bg-rose-600 hover:text-white cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Split Payment Checkout Modal (Cash + Card + Online) */}
      {splitModalOpen && (
        <div className="fixed inset-0 z-[70] bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in" onClick={() => setSplitModalOpen(false)}>
          <div className="w-full max-w-md bg-stone-900 rounded-3xl border border-amber-500/40 p-4 sm:p-6 shadow-2xl space-y-4 max-h-[92dvh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between pb-3 border-b border-stone-800">
              <div className="flex items-center gap-2">
                <Split className="h-5 w-5 text-amber-400" />
                <h3 className="font-bold text-sm text-white">{t('Split Payment Tender', 'مشترکہ ادائیگی')}</h3>
              </div>
              <button onClick={() => setSplitModalOpen(false)} className="min-h-[40px] min-w-[40px] p-1.5 rounded-xl text-stone-400 hover:text-white inline-flex items-center justify-center shrink-0"><X className="h-4 w-4" /></button>
            </div>
            <div className="p-3 rounded-xl bg-stone-950 border border-stone-800 flex justify-between items-center text-xs">
              <span className="text-stone-400">{t('Bill Total Payable:', 'کل بل رقم:')}</span>
              <span dir="ltr" className="text-base money-num tracking-normal tabular-nums font-black text-amber-400">{formatMoney(grandTotal, settings)}</span>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-stone-300 font-bold mb-1">💵 {t('Cash Amount', 'نقد (Cash)')}</label>
                <input type="number" min={0} value={splitCashAmt} onChange={e => setSplitCashAmt(Number(e.target.value) || 0)} className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-emerald-400 font-mono font-bold" />
              </div>
              <div>
                <label className="block text-stone-300 font-bold mb-1">💳 {t('Card POS Amount', 'کارڈ ادائیگی')}</label>
                <input type="number" min={0} value={splitCardAmt} onChange={e => setSplitCardAmt(Number(e.target.value) || 0)} className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-blue-400 font-mono font-bold" />
              </div>
              <div>
                <label className="block text-stone-300 font-bold mb-1">📱 {t('Online / JazzCash / EasyPaisa', 'آن لائن / بینک')}</label>
                <input type="number" min={0} value={splitOnlineAmt} onChange={e => setSplitOnlineAmt(Number(e.target.value) || 0)} className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-purple-400 font-mono font-bold" />
              </div>
            </div>
            {(() => {
              const splitSum = splitCashAmt + splitCardAmt + splitOnlineAmt;
              const diff = grandTotal - splitSum;
              return (
                <div className="space-y-3 pt-2 border-t border-stone-800">
                  <div className="flex justify-between text-xs money-num">
                    <span className="text-stone-400">Entered Sum:</span>
                    <span className={diff === 0 ? 'text-emerald-400 font-black' : 'text-rose-400 font-bold'}>
                      {formatMoney(splitSum, settings)} {diff !== 0 ? `(${diff > 0 ? `${diff} short` : `${Math.abs(diff)} excess`})` : '✓ Exact'}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={splitSum !== grandTotal}
                    title={splitSum > grandTotal ? 'Excess tender is change to return — it cannot be recorded as revenue. Enter exact amounts.' : undefined}
                    onClick={() => handleSettleBill('split', { cash: splitCashAmt, card: splitCardAmt, online: splitOnlineAmt })}
                    className="w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 disabled:opacity-40 text-white font-black text-xs cursor-pointer"
                  >
                    {t('Complete Split Settlement & Print Receipt', 'بل مکمل کریں اور رسید نکالیں')}
                  </button>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* Manager PIN for above-cap discounts */}
      {discountPinOpen && (
        <div className="fixed inset-0 z-[70] bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4" onClick={() => setDiscountPinOpen(false)}>
          <div className="bg-stone-900 border border-amber-500/40 rounded-2xl p-5 w-full max-w-sm space-y-3" onClick={e => e.stopPropagation()}>
            <h3 className="text-white font-bold text-sm">{t(`Discount ${Math.round(discountPercent)}% exceeds the ${discountCapPercent}% cashier cap`, 'رعایت حد سے زیادہ ہے')}</h3>
            <p className="text-stone-400 text-xs">{t('Enter manager PIN to approve this discount.', 'منیجر پن درج کریں۔')}</p>
            <input type="password" autoFocus value={discountPinInput} inputMode="numeric" autoComplete="off" onChange={e => setDiscountPinInput(e.target.value.replace(/\D/g, ''))} placeholder="••••" className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-amber-400 font-mono tracking-widest text-center" />
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setDiscountPinOpen(false)} className="min-h-[44px] rounded-lg bg-stone-800 text-stone-300 font-bold text-xs cursor-pointer">{t('Cancel', 'منسوخ')}</button>
              <button type="button" onClick={() => {
                if (dataService.verifyManagerPin(discountPinInput)) {
                  setDiscountApproved(true);
                  setDiscountPinOpen(false);
                  setDiscountPinInput('');
                  setScanToast({ message: isEn ? 'Discount approved by manager.' : 'رعایت منظور ہو گئی۔' });
                  setTimeout(() => setScanToast(null), 3000);
                } else {
                  setScanToast({ message: isEn ? 'Invalid manager PIN.' : 'غلط منیجر پن۔' });
                  setTimeout(() => setScanToast(null), 3000);
                }
              }} className="min-h-[44px] rounded-lg bg-amber-600 text-white font-bold text-xs cursor-pointer">{t('Approve', 'منظور')}</button>
            </div>
          </div>
        </div>
      )}

      {/* Manager Void Order PIN Modal */}
      {voidTargetOrder && (
        <div className="fixed inset-0 z-[70] bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in" onClick={() => setVoidTargetOrder(null)}>
          <form onSubmit={handleConfirmVoidOrder} className="w-full max-w-sm bg-stone-900 rounded-3xl border border-rose-500/40 p-4 sm:p-6 shadow-2xl space-y-4 max-h-[92dvh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between pb-3 border-b border-stone-800">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-5 w-5 text-rose-400" />
                <h3 className="font-bold text-sm text-white">{t('Manager PIN Required to Void', 'آرڈر منسوخی (منیجر پن)')}</h3>
              </div>
              <button type="button" onClick={() => setVoidTargetOrder(null)} className="min-h-[40px] min-w-[40px] p-1.5 rounded-xl text-stone-400 hover:text-white inline-flex items-center justify-center shrink-0"><X className="h-4 w-4" /></button>
            </div>
            <p className="text-xs text-stone-400">
              Voiding <strong className="text-white">#{voidTargetOrder.orderNumber}</strong> ({formatMoney(voidTargetOrder.totalAmount, settings)}) will cancel the order, free the table, and restore recipe stock.
            </p>
            <div className="space-y-2.5 text-xs">
              <div>
                <label className="block text-stone-300 font-bold mb-1">Void Reason</label>
                <input type="text" required value={voidReasonInput} onChange={e => setVoidReasonInput(e.target.value)} placeholder="e.g. Guest changed mind / Mistake" className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-white" />
              </div>
              <div>
                <label className="block text-stone-300 font-bold mb-1">Admin / Manager PIN</label>
                <input type="password" required autoFocus value={voidPinInput} inputMode="numeric" autoComplete="off" pattern="[0-9]*" onChange={e => setVoidPinInput(e.target.value.replace(/\D/g, ''))} placeholder="1234" className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-amber-400 font-mono tracking-widest text-center" />
              </div>
              {voidErrorMsg && <p className="text-rose-400 text-[11px] font-bold">{voidErrorMsg}</p>}
            </div>
            <button type="submit" className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black text-xs cursor-pointer">
              {t('Authorize & Void Order', 'تصدیق اور منسوخ کریں')}
            </button>
          </form>
        </div>
      )}

      {/* KOT Modal */}
      <KotModal kot={activeKot} onClose={() => { setActiveKot(null); refreshOrders(); }} />

      {/* Final Receipt Modal */}
      <ReceiptModal order={activeReceipt} onClose={() => setActiveReceipt(null)} />
    </div>
  );
};
