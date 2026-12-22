export interface MenuCategory {
  id: string;
  name: string;
  nameUrdu: string;
  icon?: string;
  description?: string;
}

export type MenuItemCategory = string;

export interface MenuItemVariant {
  id: string;
  name: string;
  nameUrdu?: string;
  price: number;
  description?: string;
  image?: string;
}

export interface MenuItemModifier {
  id: string;
  name: string;
  price: number;
}

export type SpicyLevel = 'none' | 'mild' | 'medium' | 'hot' | 'extra_hot';
export type PortionType = 'single' | 'half_full' | 'sizes' | 'custom_variants';
export type KitchenStation = 'kitchen' | 'bbq' | 'fastfood' | 'bar' | 'bakery';

export interface MenuItem {
  id: string;
  name: string;
  nameUrdu: string;
  barcode?: string;
  category: MenuItemCategory;
  station?: KitchenStation;
  price: number; // Default or Full Price
  costPrice: number;
  isAvailable: boolean;
  image?: string;
  description?: string;
  portionType?: PortionType;
  halfPrice?: number;
  fullPrice?: number;
  quarterPrice?: number;
  familyPrice?: number;
  spicyLevel?: SpicyLevel;
  calories?: number;
  isPopular?: boolean;
  variants?: MenuItemVariant[];
  modifiers?: MenuItemModifier[];
  prepTimeMins?: number;
  recipeBOM?: RecipeBOMItem[];
}

export interface FloorArea {
  id: string;
  name: string;
  nameUrdu: string;
  badgeColor: string;
}

export type TableStatus = 'vacant' | 'occupied' | 'reserved' | 'billed';

export interface RestaurantTable {
  id: string;
  tableNumber: string;
  capacity: number;
  floorId: string;
  status: TableStatus;
  currentOrderId?: string;
  occupiedSince?: string;
  waiterId?: string;
  waiterName?: string;
  guestCount?: number;
}

export type OrderType = 'dine_in' | 'takeaway' | 'delivery' | 'room_service';
export type OrderStatus = 'counter_review' | 'booked' | 'kot_printed' | 'preparing' | 'ready' | 'served' | 'completed' | 'cancelled';

export interface CartItem {
  id: string;
  menuItem: MenuItem;
  qty: number;
  portionSelected?: 'single' | 'half' | 'full' | 'quarter' | 'family';
  selectedVariant?: MenuItemVariant;
  selectedModifiers: MenuItemModifier[];
  specialNotes?: string;
  /** Set when this line is a combo/deal: priced at comboPrice, KOT expands components. */
  comboId?: string;
  comboComponents?: ComboComponentSnapshot[];
  unitPrice?: number; // resolved unit price snapshot (variant/portion) at cart-add time
}

export interface ComboComponentSnapshot {
  menuItemId: string;
  name: string;
  nameUrdu?: string;
  qty: number;
  variantName?: string;
}

export interface ComboDealItem {
  menuItemId: string;
  qty: number;
  variantId?: string;
}

export interface ComboDeal {
  id: string;
  name: string;
  nameUrdu?: string;
  items: ComboDealItem[];
  comboPrice: number;
  isActive: boolean;
  /** ISO dates (yyyy-mm-dd); empty = always valid */
  validFrom?: string;
  validTo?: string;
  /** 0=Sunday … 6=Saturday; empty/undefined = every day */
  daysOfWeek?: number[];
  description?: string;
  createdAt: string;
}

export type ReservationStatus = 'waiting' | 'confirmed' | 'seated' | 'cancelled' | 'no_show';

export interface TableReservation {
  id: string;
  customerName: string;
  customerPhone: string;
  partySize: number;
  tableId?: string;
  tableNumber?: string;
  /** ISO datetime the party wants the table */
  reservedFor: string;
  status: ReservationStatus;
  notes?: string;
  createdAt: string;
  seatedAt?: string;
  seatedOrderId?: string;
}

export type WastageType = 'raw_spoilage' | 'dish_waste' | 'breakage' | 'expired' | 'other';

export interface WastageEntry {
  id: string;
  date: string; // yyyy-mm-dd
  type: WastageType;
  rawMaterialId?: string;
  menuItemId?: string;
  name: string;
  qty: number;
  unit: string;
  unitCost: number;
  totalCost: number;
  reason: string;
  recordedBy?: string;
  notes?: string;
  /** true when raw stock was deducted for this entry (delete restores it) */
  stockDeducted?: boolean;
  /** ACTUAL qty taken from stock (delete restores exactly this — never invents) */
  stockDeductedQty?: number;
  createdAt: string;
}

export interface RestaurantOrder {
  id: string;
  orderNumber: string;
  orderType: OrderType;
  tableId?: string;
  tableNumber?: string;
  roomNumber?: string;
  customerName?: string;
  customerPhone?: string;
  deliveryAddress?: string;
  deliveryLocationUrl?: string;
  riderId?: string;
  riderName?: string;
  riderSettled?: boolean;
  riderSettledAt?: string;
  waiterId?: string;
  waiterName?: string;
  waiterCommission?: number;
  items: CartItem[];
  subtotal: number;
  discount: number;
  taxAmount: number;
  serviceCharges: number;
  deliveryFee: number;
  totalAmount: number;
  paymentStatus: 'paid' | 'pending' | 'charged_to_room' | 'partial';
  paymentMethod?: 'cash' | 'card' | 'online' | 'room_folio' | 'split' | 'khata';
  paidAmount?: number; // accumulated tendered amount (partial payments)
  payments?: { method: string; amount: number; at: string; tendered?: number; change?: number }[];
  stockDeductions?: { rawMaterialId: string; qty: number }[]; // ACTUAL deducted qty (restore never invents)
  stationDone?: Record<string, boolean>; // per-station KDS completion
  splitPayments?: {
    cash?: number;
    card?: number;
    online?: number;
    room_folio?: number;
  };
  voidReason?: string;
  voidedBy?: string;
  settledAt?: string; // set exactly once by settleOrder — double-settle guard
  changeReturned?: number; // cash change handed back (split excess is rejected, never recorded as revenue)
  loyaltyAwarded?: boolean; // loyalty points are awarded at most once per order
  stockDeducted?: boolean; // BOM stock deducted (only after counter approval for QR/waiter-review orders)
  gstRateSnapshot?: number; // rates at order time — reprints must not use today's rates
  serviceRateSnapshot?: number;
  customerId?: string;
  loyaltyPointsEarned?: number;
  source?: 'pos' | 'waiter' | 'qr_guest';
  kotNumber: number;
  timestamp: string;
  status: OrderStatus;
  prepStartedAt?: string;
  readyAt?: string;
  servedAt?: string;
}

export interface CustomerRecord {
  id: string;
  name: string;
  phone: string;
  address?: string;
  loyaltyPoints: number;
  totalVisits: number;
  totalSpent: number;
  lastVisitAt: string;
  notes?: string;
}

export interface KhataProof {
  id: string;
  name: string;
  /** Downscaled JPEG data URL (cheque / bill photo). Stored tenant-scoped with the khata ledger. */
  dataUrl: string;
  at: string;
  amount?: number;
}

export interface KhataTransaction {
  id: string;
  type: 'receivable' | 'payable';
  partyName: string;
  phone?: string;
  description: string;
  totalAmount: number;
  paidAmount: number;
  date: string;
  status: 'open' | 'settled';
  paymentMethod?: 'cash' | 'card' | 'online';
  proofs?: KhataProof[];
  payments?: { id: string; amount: number; method: string; at: string; advance?: number }[];
  advanceBalance?: number; // overpayment held as party advance credit
  orderId?: string; // linked POS order for khata-on-settle sales
  bookingDate?: string; // banquet ageing anchor
}

export interface HeldBill {
  id: string;
  label: string;
  orderType: OrderType;
  tableId?: string;
  customerName?: string;
  customerPhone?: string;
  discount: number;
  items: CartItem[];
  savedAt: string;
  deliveryAddress?: string;
  riderId?: string;
  roomNumber?: string;
  tableNumber?: string;
}

export interface VoidAuditRecord {
  id: string;
  orderId: string;
  orderNumber: string;
  amount: number;
  reason: string;
  approvedBy: string;
  timestamp: string;
}

export interface KotTicket {
  id: string;
  kotNumber: number;
  orderId: string;
  orderType: OrderType;
  tableNumber?: string;
  roomNumber?: string;
  waiterName?: string;
  items: {
    name: string;
    nameUrdu?: string;
    qty: number;
    portion?: string;
    variant?: string;
    notes?: string;
  }[];
  timestamp: string;
}

export type EmployeeRole = 'admin' | 'manager' | 'captain' | 'waiter' | 'cashier' | 'chef' | 'rider';

export interface Employee {
  id: string;
  employeeId: string; // e.g. EMP-101
  name: string;
  nameUrdu: string;
  role: EmployeeRole;
  phone: string;
  email?: string;
  cnic?: string;
  loginPin?: string; // legacy plaintext — migrated to pinHash on load, never persisted/synced
  loginPassword?: string; // legacy plaintext — migrated to passwordHash on load, never persisted/synced
  pinHash?: string; // salted SHA-256 verifier (sha256$salt$digest)
  passwordHash?: string; // salted SHA-256 verifier
  mustChangePin?: boolean; // true until the employee/owner sets their own credential
  baseSalary: number; // e.g. 25000
  commissionRate: number; // percentage, e.g. 3%
  isActive: boolean;
  joiningDate: string;
  avatarUrl?: string;
}

export interface ReceiptCustomSettings {
  paperWidth: '58mm' | '80mm' | 'a4';
  showLogo: boolean;
  showUrduName: boolean;
  showNtn: boolean;
  showAddress: boolean;
  showPhone: boolean;
  showWaiter: boolean;
  showTableRoom: boolean;
  showOrderType: boolean;
  showWifiPin: boolean;
  wifiSsid?: string;
  wifiPassword?: string;
  customHeaderLine1?: string;
  customHeaderLine2?: string;
  customFooterLine1?: string;
  customFooterLine2?: string;
  showQrCode: boolean;
  showItemUrdu: boolean;
  /** Bill header top mode (thermal + A4 + KOT). Default derived from showLogo. */
  headerMode?: 'logo' | 'brand' | 'logo_brand' | 'custom_image';
  /** Custom header image (data URL, downscaled to 1024px on upload). */
  headerImageUrl?: string;
  /** Brand-name font size percent 100–300 (default 100). */
  brandNameScale?: number;
  /** Brand-name extra bold on the slip header (default true). */
  brandNameBold?: boolean;
  /** Custom header image size percent 50–200 (default 100). */
  headerImageScale?: number;
  /** Header alignment (default center). */
  headerAlign?: 'left' | 'center' | 'right';
}

export type RoomType = 'standard' | 'deluxe' | 'executive_suite' | 'family_suite';
export type RoomStatus = 'available' | 'occupied' | 'cleaning' | 'maintenance';

export interface HotelRoom {
  id: string;
  roomNumber: string;
  floorNumber: number;
  type: RoomType;
  basePricePerNight: number;
  capacity: number;
  status: RoomStatus;
  currentGuestId?: string;
  amenities: string[];
}

export interface HotelGuest {
  id: string;
  fullName: string;
  cnic: string;
  phone: string;
  city: string;
  checkInDate: string;
  expectedCheckOutDate: string;
  actualCheckOutDate?: string;
  totalGuests: number;
  advanceDeposit: number;
  roomNumber: string;
  status: 'checked_in' | 'checked_out';
  settlementAmount?: number;
  settlementMethod?: string;
  refundDue?: number;
  nightsStayed?: number;
}

export interface RoomFolioItem {
  id: string;
  guestId: string;
  roomNumber: string;
  description: string;
  amount: number;
  date: string;
  category: 'room_rent' | 'restaurant' | 'laundry' | 'other' | 'settlement';
  referenceId?: string;
}

export interface HotelRestaurantSettings {
  businessName: string;
  businessNameUrdu: string;
  phone: string;
  address: string;
  addressUrdu: string;
  ntnNumber: string;
  gstRate: number;
  discountCapPercent?: number; // cashier discount cap; above needs manager PIN
  openingCashFloat?: number; // Percentage, e.g. 5
  serviceChargeRate: number; // Percentage, e.g. 5
  deliveryFeeDefault: number; // e.g. 150
  defaultCurrency: string; // e.g. 'Rs.'
  activeMode: 'restaurant_only' | 'hotel_and_restaurant';
  kotAutoPrint: boolean;
  receiptFooterNote: string;
  lanSyncPin: string;
  logoUrl?: string;
  logoScale?: number; // percent 50–200, default 100 — POS bill/KOT/sidebar logo size
  /** Sidebar background behind the glass panel (Settings → Branding). */
  sidebarBgMode?: 'default' | 'custom' | 'logo' | 'brand' | 'none';
  /** Custom sidebar background image (data URL, downscaled to 1024px on upload). */
  sidebarBgImageUrl?: string;
  /** Sidebar art visibility percent 0–100 (default 100). */
  sidebarBgVisibility?: number;
  brandBannerUrl?: string;
  tagline?: string;
  taglineUrdu?: string;
  email?: string;
  language?: 'ru' | 'en' | 'ur' | 'ar';
  showSalesOnDashboard?: boolean;
  receiptCustom?: ReceiptCustomSettings;
  taxName?: string;
  currencySymbol?: string;
  currencyCode?: string;
  countryPreset?: string;
  countryPhoneCode?: string;
  /** WhatsApp Cloud API alerts (Settings → WhatsApp Alerts, admin only). */
  waAlertsEnabled?: boolean;
  waPhoneNumberId?: string;
  /** Device-local secret — stripped from cloud sync + backups, preserved on pull. */
  waAccessToken?: string;
  waTemplateName?: string;
  waTemplateLang?: string;
  /** Per-event Meta template names. Blank = fall back to waTemplateName. */
  waTemplateOrderReady?: string;
  waTemplateReservationConfirm?: string;
  waTemplateKhataReminder?: string;
  waTemplatePaymentReceived?: string;
  waTemplateSaleReceipt?: string;
  /** Per-event auto-send toggles (default OFF). */
  waAutoOrderReady?: boolean;
  waAutoReservationConfirm?: boolean;
  waAutoPaymentReceived?: boolean;
}

export interface WaMessageLogEntry {
  id: string;
  to: string;
  provider: string;
  template: string;
  /** Sanitized template parameters actually sent (template sends only). */
  templateParams?: string[];
  status: 'sent' | 'failed';
  error?: string;
  messageId?: string | null;
  kind: 'receipt' | 'khata_reminder' | 'test' | 'order_ready' | 'reservation_confirm' | 'payment_received';
  at: string;
}

export type ExpenseCategory =
  | 'raw_meat'
  | 'vegetables' 
  | 'dairy_milk' 
  | 'groceries_spices' 
  | 'utilities_gas_electricity' 
  | 'staff_welfare_tea' 
  | 'maintenance_repairs' 
  | 'packaging_disposables' 
  | 'rent' 
  | 'miscellaneous'
  | (string & {}); // owner-added categories via inline add

export interface ExpenseItem {
  id: string;
  title: string;
  category: ExpenseCategory;
  amount: number;
  paymentMethod: 'cash' | 'bank_transfer' | 'online' | 'petty_cash';
  paidTo?: string;
  date: string;
  time: string;
  receiptNumber?: string;
  notes?: string;
  recordedBy?: string;
}

export type RawMaterialCategory =
  | 'poultry_meat'
  | 'rice_grains'
  | 'oil_ghee'
  | 'vegetables'
  | 'dairy'
  | 'spices_dry'
  | 'beverages_supplies';

export interface RawMaterial {
  id: string;
  name: string;
  nameUrdu: string;
  category: RawMaterialCategory;
  unit: 'kg' | 'g' | 'liter' | 'ml' | 'piece' | 'dozen' | 'packet';
  currentStock: number;
  minAlertStock: number;
  costPerUnit: number;
  supplier?: string;
  lastRestockedAt?: string;
}

export interface RecipeBOMItem {
  rawMaterialId: string;
  rawMaterialName: string;
  qtyRequired: number;
  unit: string;
}

export type BanquetEventType =
  | 'wedding'
  | 'valima'
  | 'birthday'
  | 'corporate_dinner'
  | 'qawwali_night'
  | 'get_together';

export interface BanquetBooking {
  id: string;
  bookingNumber: string;
  customerName: string;
  customerPhone: string;
  customerCnic?: string;
  eventType: BanquetEventType;
  eventDate: string;
  timeSlot: 'lunch' | 'dinner' | 'full_day';
  hallName: string;
  guestCount: number;
  perHeadRate: number;
  totalAmount: number;
  advancePaid: number;
  remainingDue: number;
  status: 'confirmed' | 'tentative' | 'completed' | 'cancelled';
  menuPackageDetails: string;
  specialArrangements?: string;
  createdAt: string;
  payments?: { id: string; amount: number; method: string; at: string }[];
  refundAmount?: number;
  forfeitedAmount?: number;
  cancelledAt?: string;
}

export interface BatchCookingLog {
  id: string;
  menuItemId: string;
  dishName: string;
  batchQty: number;
  wasteQty: number;
  standardCost: number;
  actualCost: number;
  variance: number;
  costPerPortion?: number;
  allowShortfall?: boolean;
  ingredientsUsed: { rawMaterialId: string; name: string; plannedQty: number; actualQty: number; unit: string; unitCost: number }[];
  notes?: string;
  timestamp: string;
}
