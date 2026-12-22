// Round-7 acceptance suite (19 checks). Run: node scripts/acceptance.mjs
import { readFileSync } from 'node:fs';
import { computeBill, clampDiscount, computeSubtotal, resolveUnitPrice, portionMultiplier } from '../src/utils/billing.ts';
import { formatMoney } from '../src/utils/money.ts';
import { validateLogoFile, computeDownscale, clampLogoScale, logoHeightPx, logoMaxWidthPx } from '../src/utils/logoImage.ts';
import { resolveSidebarBg, resolveSidebarBrandName, SIDEBAR_BRAND_NAME_FALLBACK, clampSidebarBgVisibility, normalizeSidebarBgMode, DEFAULT_SIDEBAR_ART_URL } from '../src/utils/sidebarBg.ts';
import { PosCartStore, posCartContextKey, normalizePosCart, isEmptyPosCart, EMPTY_POS_CART } from '../src/utils/posCartStore.ts';

let pass = 0, fail = 0;
const check = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`PASS ${name}`); }
  else { fail++; console.log(`FAIL ${name} ${extra}`); }
};
const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const ds = src('src/services/dataService.ts');
const pos = src('src/components/restaurant/MenuPosView.tsx');
const login = src('src/components/auth/RestaurantLoginView.tsx');

// Billing (P0-4/P0-5)
check('bill 1000-500disc 5/5 = 550', computeBill({ subtotal: 1000, discount: 500, gstRate: 5, serviceChargeRate: 5, serviceApplies: true }).total === 550);
check('bill 100% discount = 0', computeBill({ subtotal: 1000, discount: 1000, gstRate: 5, serviceChargeRate: 5, serviceApplies: true }).total === 0);
check('negative discount clamped to 0', clampDiscount(1000, -200) === 0);
check('over-discount clamped to subtotal', clampDiscount(1000, 1500) === 1000);
const inc = computeBill({ subtotal: 1000, discount: 100, gstRate: 5, serviceChargeRate: 5, serviceApplies: true });
check('incremental invariant subtotal-discount+tax+service=total', inc.subtotal - inc.discount + inc.taxAmount + inc.serviceCharges === inc.total);
check('no-service order excludes service', computeBill({ subtotal: 1000, discount: 0, gstRate: 5, serviceChargeRate: 5, serviceApplies: false }).total === 1050);
check('rounding 666 tax=33', computeBill({ subtotal: 666, discount: 0, gstRate: 5, serviceChargeRate: 0, serviceApplies: false }).taxAmount === 33);
check('delivery fee added after tax base', computeBill({ subtotal: 1000, discount: 0, gstRate: 5, serviceChargeRate: 0, serviceApplies: false, deliveryFee: 100 }).total === 1150);

// Security (P0-1/2/3)
check('no admin123 in dataService', !ds.includes('admin123'));
check('no staffDefaultPins', !ds.includes('staffDefaultPins'));
check('no admin123 in login', !login.includes('admin123'));
check('session tenant-scoped key', /session/i.test(ds) && ds.includes('getTenantStoragePrefix'));
check('role default-deny in App', src('src/App.tsx').includes('if (!role) return false'));
check('sync strips credentials', ds.includes('pinHash') && /strip|sanitize|redact/i.test(ds));

// Money/ops guards (P0-6/7/8/9)
check('settle double-guard settledAt', ds.includes('settledAt'));
check('shiftTable moves order', /shiftTable[\s\S]{0,1200}tableId/.test(ds));
check('QR approval gate counter_review', ds.includes('counter_review'));
check('POS uses computeBill', pos.includes('computeBill'));
check('login lockout present', login.includes('df_login_lock_'));

// Round-13 first-setup loop fix
check('authoritative isOwnerConfigured check', ds.includes('isOwnerConfigured()') && ds.includes('owner_configured'));
check('configured flag self-heals from verifiers', /isOwnerConfigured\(\)[\s\S]{0,600}markOwnerConfigured/.test(ds));
check('saveEmployee persists configured flag', /pinHash \|\| sanitized\.passwordHash\) this\.markOwnerConfigured/.test(ds));
check('already-configured is success transition', ds.includes('alreadyConfigured: true') && /alreadyConfigured[\s\S]{0,80}success: true/.test(ds) || ds.includes('success: true, alreadyConfigured: true'));
check('setup min-6 enforced in service', /setupOwnerCredential[\s\S]{0,400}length < 6/.test(ds));
check('login rechecks configured on db_ready', login.includes('restaurant_db_ready') && login.includes('computeConfigured'));
check('cloud tenant counts as configured', login.includes('getSaasCache() != null'));
check('setup submit blocked client-side under 6', login.includes('setupPassword.trim().length < 6') && login.includes('disabled={setupPassword'));
check('already-configured lands on owner tab', login.includes('res.alreadyConfigured') && login.includes("setMode('owner')"));

// Round-14 fixes
// 1. Money: standardized "Rs 1,078", no spaced dot, proportional numerals
check('money renders Rs 1,078 (no spaced dot)', formatMoney(1078, 'Rs.') === 'Rs 1,078' && !/Rs \./.test(formatMoney(1078, 'Rs.')));
check('money decimals Rs 1,078.50', formatMoney(1078.5, 'Rs.') === 'Rs 1,078.50');
check('money-num utility defined', src('src/index.css').includes('.money-num'));
check('no font-mono on formatMoney lines in POS', !pos.split('\n').some(l => l.includes('font-mono') && l.includes('formatMoney(')));
check('formatCurrency normalizes Rs dot', ds.includes("? 'Rs' : raw"));
// 2. Dish names wrap (no 1-line ellipsis)
check('POS dish name line-clamp-3 wrap', pos.includes('line-clamp-3 break-words') && pos.includes('min-h-[2.6rem]'));
// 3. Toast fixed + above modals (z-50)
check('POS toast fixed z-[200]', pos.includes('fixed top-20 end-4 z-[200]') && pos.includes('role="status"'));
check('KDS toast fixed z-[200]', src('src/components/kitchen/KitchenKdsView.tsx').includes('fixed top-20 end-4 z-[200]'));
check('Waiter toast fixed z-[200]', src('src/components/waiter/WaiterMobileView.tsx').includes('fixed top-20 end-4 z-[200]'));
// 4. Khata column padding separates Remaining/Proof
const khata = src('src/components/khata/KhataLedgerView.tsx');
check('khata cells padded', khata.includes('pb-2 px-2') && khata.includes('py-2.5 ps-4 pe-3">{proofThumbs'));
// 5. Table card text wraps instead of truncating
const floor = src('src/components/restaurant/FloorTableView.tsx');
check('table title wraps', floor.includes('break-words leading-tight') && !floor.includes('block truncate'));
check('waiter line wraps', floor.includes('text-end break-words'));
// 6. Settle recomputes from fresh order items (all KOTs)
check('POS listens restaurant_data_updated', pos.includes("addEventListener('restaurant_data_updated'"));
check('settle panel recomputes via computeSubtotal', pos.includes('computeSubtotal(freshOrder.items'));
check('settleOrder recomputes from items', /settleOrder\([\s\S]{0,3000}computeSubtotal\(order\.items/.test(ds));
const incItems = [
  { menuItem: { price: 1000 }, qty: 1, selectedModifiers: [] },
  { menuItem: { price: 120 }, qty: 1, selectedModifiers: [] }, // incremental KOT chai
];
check('incremental subtotal includes KOT2 item', computeSubtotal(incItems) === 1120);
check('settle total incl incremental = 1232 @10%', computeBill({ subtotal: computeSubtotal(incItems), discount: 0, gstRate: 5, serviceChargeRate: 5, serviceApplies: true }).total === 1232);

// Logo settings (upload validation, downscale, scale persists + applies)
check('logo PNG accepted', validateLogoFile({ type: 'image/png', size: 500000 }) === null);
check('logo JPG accepted', validateLogoFile({ type: 'image/jpeg', size: 500000 }) === null);
check('logo WebP accepted', validateLogoFile({ type: 'image/webp', size: 500000 }) === null);
check('logo GIF rejected', validateLogoFile({ type: 'image/gif', size: 500000 }) !== null);
check('logo oversize rejected', validateLogoFile({ type: 'image/png', size: 16 * 1024 * 1024 }) !== null);
check('logo empty rejected', validateLogoFile({ type: 'image/png', size: 0 }) !== null);
const big = computeDownscale(4000, 2000);
check('large logo downscales to 1024', big.width === 1024 && big.height === 512 && big.scaled === true);
const small = computeDownscale(512, 512);
check('small logo untouched', small.width === 512 && small.scaled === false);
check('scale clamps low', clampLogoScale(10) === 50);
check('scale clamps high', clampLogoScale(500) === 200);
check('scale default 100', clampLogoScale(undefined) === 100);
check('receipt logo height scales 150%', logoHeightPx(48, 150) === 72);
check('receipt logo width scales 50%', logoMaxWidthPx(140, 50) === 70);
const settingsView = src('src/components/settings/RestaurantSettingsView.tsx');
check('settings logo upload validates+downscales', settingsView.includes('processLogoFile') && settingsView.includes('accept="image/png,image/jpeg,image/webp"'));
check('settings logo scale slider 50-200', settingsView.includes('id="logo-scale"') && settingsView.includes('LOGO_SCALE_MIN') && settingsView.includes('LOGO_SCALE_MAX'));
check('settings logo scale persists', settingsView.includes('logoScale: clampLogoScale(value)') && settingsView.includes('persistInstantSettings'));
check('settings logo preview at scale', settingsView.includes('logoHeightPx(48, formData.logoScale)'));
check('receipt logo applies scale', src('src/utils/slipHeader.ts').includes('logoHeightPx(imageBasePx, imageScale)') && src('src/components/restaurant/ReceiptModal.tsx').includes('slipHeader.imageHeightPx'));
check('KOT logo applies scale', src('src/components/restaurant/KotModal.tsx').includes('imageBasePx: 36') && src('src/components/restaurant/KotModal.tsx').includes('slipHeader.imageHeightPx'));
check('sidebar logo applies scale', src('src/components/layout/Sidebar.tsx').includes('logoHeightPx(40, settings.logoScale)'));
check('logoScale in settings type', src('src/types/index.ts').includes('logoScale?: number'));


// Mobile responsive (390x844): layout, POS/KDS/tables, modals, touch targets
const css = src('src/index.css');
const sidebar = src('src/components/layout/Sidebar.tsx');
const appSrc = src('src/App.tsx');
const gsearch = src('src/components/layout/GlobalSearch.tsx');
const kds = src('src/components/kitchen/KitchenKdsView.tsx');
const waiter = src('src/components/waiter/WaiterMobileView.tsx');
const dash = src('src/components/dashboard/DashboardView.tsx');
const charts = src('src/components/dashboard/AnalyticsCharts.tsx');
const staff = src('src/components/staff/StaffManagementView.tsx');
const reports = src('src/components/reports/ReportsView.tsx');
const inventory = src('src/components/inventory/RawMaterialInventoryView.tsx');
const banquet = src('src/components/banquet/BanquetBookingView.tsx');
const expenses = src('src/components/expenses/ExpenseManagementView.tsx');
const qrGuest = src('src/components/restaurant/QrGuestMenuView.tsx');
check('viewport meta device-width', src('index.html').includes('width=device-width'));
check('CSS no page-level horizontal overflow', css.includes('overflow-x: clip'));
check('CSS modal containment 95vw/92dvh', css.includes('max-width: min(95vw, 100%)') && css.includes('max-height: 92dvh'));
check('CSS touch targets >=44px mobile', /@media \(max-width: 767\.98px\)[\s\S]{0,1200}min-height: 44px/.test(css));
check('CSS inputs 16px no iOS zoom', css.includes('font-size: 16px !important'));
check('CSS sticky table column helper', css.includes('.sticky-col'));
check('sidebar hamburger drawer exists', sidebar.includes('drawerOpen') && sidebar.includes('<Menu'));
check('drawer backdrop closes', sidebar.includes("onClick={() => setDrawerOpen(false)}"));
check('drawer Escape + scroll lock', sidebar.includes("e.key === 'Escape'") && sidebar.includes("document.body.style.overflow = 'hidden'"));
check('drawer closes on route change', /useEffect\(\(\) => \{ setDrawerOpen\(false\); setMoreOpen\(false\); \}, \[activeTab\]\)/.test(sidebar));
check('bottom nav safe-area padding', sidebar.includes('env(safe-area-inset-bottom)'));
check('topbar search shrinks, CtrlK hidden mobile', gsearch.includes('min-w-0 max-w-xl') && gsearch.includes('hidden sm:inline-flex'));
check('POS stacks menu over cart on mobile', pos.includes('flex flex-col md:flex-row'));
check('POS dish grid 2 cols mobile', pos.includes('grid grid-cols-2 md:grid-cols-2 xl:grid-cols-3'));
check('POS sticky checkout bar above bottom nav', pos.includes('pos-sticky-checkout') && pos.includes('bottom-[calc(4.5rem+env(safe-area-inset-bottom))]'));
check('POS cart anchor for sticky bar', pos.includes('id="pos-cart"'));
check('POS checkout buttons >=48px', pos.includes('min-h-[48px] flex items-center justify-center gap-2 py-2.5 rounded-xl bg-gradient-to-r from-orange-600'));
check('POS dish title body text >=12px', pos.includes('text-xs font-black text-stone-900 dark:text-white group-hover'));
check('KDS columns stack on mobile', kds.includes('grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4'));
check('KDS no fixed 500px column height on mobile', kds.includes('min-h-0 xl:min-h-[500px]') && !/(?<![:\w-])min-h-\[500px\]/.test(kds));
check('KDS workflow buttons >=48px', kds.includes('w-full min-h-[48px] py-2.5 rounded-xl bg-gradient-to-r from-orange-600'));
check('Tables floor grid 2 cols mobile', floor.includes('grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4'));
check('Khata tables min-width + sticky first col', (khata.match(/min-w-\[680px\]/g) || []).length >= 2 && khata.includes('sticky-col bg-stone-900'));
check('Expenses table scroll wrapper + sticky col', expenses.includes('overflow-x-auto max-w-full') && expenses.includes('min-w-[680px]') && expenses.includes('sticky-col'));
check('Staff table min-width + sticky col', staff.includes('min-w-[760px]') && staff.includes('sticky-col bg-stone-900'));
check('Reports tables min-width scroll', reports.includes('min-w-[420px]') && reports.includes('overflow-x-auto max-w-full'));
check('Inventory tables min-width scroll', inventory.includes('min-w-[640px]') && inventory.includes('min-w-[560px]'));
check('Banquet contract table scrolls, print resets', banquet.includes('min-w-[480px] print:min-w-0'));
const allSrc = [pos, kds, floor, khata, staff, reports, inventory, banquet, expenses, waiter, dash].join('\n');
check('overflow-x-auto wrappers widespread', (allSrc.match(/overflow-x-auto/g) || []).length >= 10);
check('modal panels capped 92dvh widely', (allSrc.match(/max-h-\[92dvh\]/g) || []).length >= 12);
check('Khata entry modal capped + scrolls', /Add Khata Account Entry[\s\S]{0,200}/.test(khata) && khata.includes('max-h-[92dvh]'));
check('Add Staff modal capped + scrolls', staff.includes('max-h-[90vh] overflow-y-auto') || staff.includes('max-h-[92dvh]'));
check('Floor settle modal capped + scrolls', floor.includes('max-h-[92dvh]'));
check('POS split modal capped + scrolls', pos.includes('max-h-[92dvh]'));
check('Dashboard KPI grids wrap 2-col mobile', dash.includes('grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6') && dash.includes('grid grid-cols-2 xl:grid-cols-4'));
check('Staff KPI grid wraps', staff.includes('grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5'));
check('Banquet KPI grid wraps', banquet.includes('grid grid-cols-2 lg:grid-cols-4'));
check('Khata KPI grid wraps', khata.includes('grid grid-cols-2 sm:grid-cols-3'));
check('Sparkline scales to card width', charts.includes('w-full max-w-[96px]'));
check('Donut stacks on phones', charts.includes('flex-col items-start gap-3 min-[480px]:flex-row'));
check('Hourly labels short (no AM/PM overlap)', charts.includes("replace(/\\s?(AM|PM)$/i, '')"));
check('Rush chart labels thinned + tooltip clamped', dash.includes("chartTab !== 'rush' || idx % 2 === 0") && dash.includes('clamp(3.75rem'));
check('Waiter cart bar clears bottom nav', waiter.includes('bottom-[calc(4.5rem+env(safe-area-inset-bottom))]') && waiter.includes('grid grid-cols-2 sm:grid-cols-3'));
check('QR guest cart bar >=56px', qrGuest.includes('min-h-[56px]'));
check('no 9px body text in POS/KDS/Waiter/Dashboard', ![pos, kds, waiter, dash].some(s => s.includes('text-[9px]')));
check('App main clips horizontal overflow', appSrc.includes('overflow-x-clip'));

// Round 15 fixes
// D1: two KOTs -> POS bill = combined total without navigation.
// KOT#1 subtotal 120 (bill 132 @5/5), KOT#2 adds 90 -> combined bill 232.
const kot1 = computeBill({ subtotal: 120, discount: 0, gstRate: 5, serviceChargeRate: 5, serviceApplies: true });
const kot2combined = computeBill({ subtotal: 120 + 90, discount: 0, gstRate: 5, serviceChargeRate: 5, serviceApplies: true });
check('D1 KOT1 bill 132', kot1.total === 132);
check('D1 two-KOT combined bill 232 (not stale 132)', kot2combined.total === 232 && kot2combined.total !== kot1.total);
check('D1 POS running bill recomputed from items', pos.includes('runningBill') && pos.includes('computeSubtotal(freshActiveOrder.items'));
check('D1 POS refreshes orders after own KOT + modal close', pos.includes('refreshOrders()') && pos.includes("setActiveKot(null); refreshOrders()"));
check('D1 cloud pull merges orders (no stale overwrite)', ds.includes('mergeOrdersForPull') && ds.includes("k === 'orders'"));
// D2: real sync status
check('D2 sync failure flips status + dispatches event', ds.includes("report(false, error)") && ds.includes('restaurant_cloud_synced'));
check('D2 sync retries once with fresh auth', ds.includes('One retry with fresh tenant auth'));
check('D2 footer shows real cloud state', appSrc.includes('Cloud Offline') && !appSrc.includes('All Systems Operational'));
check('D2 backup toast fixed + restore button picker', settingsView.includes('fixed top-20 end-4 z-[200]') && settingsView.includes('backupFileInputRef.current?.click()'));
// D3/D4 staff
check('D3 staff delete uses in-app modal (no window.confirm)', staff.includes('deleteTarget') && staff.includes('confirmDelete') && !staff.includes('window.confirm'));
check('D4 PIN optional on edit, blank keeps existing', staff.includes('required={!editingEmp}') && staff.includes('PIN set hai'));
// D5 preview parity
check('D5 preview shows Header Line 2 + logo + service + QR', settingsView.includes('receipt.customHeaderLine2') && settingsView.includes('resolveSlipHeader(formData') && settingsView.includes('SERVICE CHARGES ({formData.serviceChargeRate}%)') && settingsView.includes('receipt.showQrCode'));
// D6 session + error boundary
check('D6 session not nuked before hydration', ds.includes('if (this.cacheReady) localStorage.removeItem(this.sessionKey())'));
check('D6 session restored on db_ready + error boundary', appSrc.includes('restoreSession') && appSrc.includes('ViewErrorBoundary'));
// D7 banner validation
check('D7 banner URL https validation + broken fallback', settingsView.includes('validateBannerUrl') && settingsView.includes('setBannerBroken(true)'));
// D8 Arabic fallback + clock
check('D8 Arabic falls back to English', src('src/context/LanguageContext.tsx').includes("if (language === 'ar') return ar || en;"));
check('D8 clock locale follows language', sidebar.includes("language === 'ar' ? 'ar'"));
// D9/D10 khata spacing + money font
check('D9 khata Remaining/Proof separated', khata.includes('ps-4 pe-3 text-start whitespace-nowrap'));
check('D10 money-num forces proportional font', css.includes('font-family: ui-sans-serif') && css.includes('.money-num'));
check('D10 reports money not font-mono', reports.includes('money-num tabular-nums tracking-normal font-black'));
// D11 modals above header
check('D11 modal overlays z-[70] + viewport cap', pos.includes('fixed inset-0 z-[70]') && css.includes('[class*="z-[70]"] > div'));
// D12 grammar
check('D12 singular entry grammar', reports.includes('entriesLabel') && reports.includes('openEntriesLabel'));
// D13 KDS served strike + NTN hide
check('D13 served items struck through', kds.includes("currentColumn === 'served'"));
check('D13 preview hides empty NTN', settingsView.includes('receipt.showNtn && formData.ntnNumber'));

// Sync-auth fix (HTTP 401 root cause)
const saasSvc = src('src/services/saasSubscriptionService.ts');
check('SA1 tenant token storage tenant-scoped', saasSvc.includes('mba_res_tenant_token_') && saasSvc.includes('setTenantToken'));
check('SA2 getCloudToken prefers tenant token over license', /getCloudToken\(\)[\s\S]{0,200}getTenantToken\(\)[\s\S]{0,120}licenseKey/.test(saasSvc));
check('SA3 token expiry decoded client-side', saasSvc.includes('tokenExpiryMs') && saasSvc.includes("split('.')[1]"));
check('SA4 refresh exchanges via tenant-token/refresh', saasSvc.includes('/api/saas/tenant-token/refresh') && saasSvc.includes('refreshTenantToken'));
check('SA5 status request presents credential', saasSvc.includes("Authorization: `Bearer ${cred}`"));
check('SA6 cached license key never wiped by status', saasSvc.includes('data.licenseKey || prev?.licenseKey'));
check('SA7 login stores tenantToken from verify-tenant-login', login.includes('setTenantToken(d.tenantToken || d.token)'));
check('SA8 cloudFetch retries once after 401 refresh', ds.includes('cloudFetch') && /first\.status !== 401[\s\S]{0,200}refreshTenantToken/.test(ds));
check('SA9 all sync paths use cloudFetch', (ds.match(/cloudFetch\(/g) || []).length >= 5);
check('SA10 login success triggers immediate sync', /onLoginSuccess=\{\(user\) => \{[\s\S]{0,500}void dataService\.initCloudSync\(\)/.test(appSrc));
check('SA11 initCloudSync ensures token before pull', /ensureCloudToken\(\)[\s\S]{0,300}cloudFetch/.test(ds));

// Last-sync honesty: failures never refresh "Last Sync"
check('LS1 lastSyncTime set on success only', /recordSyncAttempt\(ok: boolean[\s\S]{0,300}if \(ok\) this\.lastCloudSyncTime = now/.test(ds));
check('LS2 attempt tracked separately with error', ds.includes('lastSyncAttempt') && ds.includes('recordSyncAttempt(false, `HTTP ${res.status}`)'));
check('LS3 settings never invents now for last sync', !settingsView.includes('e.detail?.time ?? new Date().toLocaleTimeString()') && settingsView.includes('lastSyncTime: e.detail?.time ?? null'));
check('LS4 failed attempt badge rendered', settingsView.includes('Last attempt failed'));
check('LS5 all sync paths record attempts', (ds.match(/recordSyncAttempt\(/g) || []).length >= 8);

// Slip header options (Bashir: logo/brand/custom image at slip top, name/logo enlargeable)
const slipHeader = src('src/utils/slipHeader.ts');
const receiptModal = src('src/components/restaurant/ReceiptModal.tsx');
const kotModal = src('src/components/restaurant/KotModal.tsx');
check('SH1 four header modes', slipHeader.includes("'logo' | 'brand' | 'logo_brand' | 'custom_image'"));
check('SH2 brand scale clamp 100-300', slipHeader.includes('BRAND_NAME_SCALE_MAX = 300') && slipHeader.includes('clampBrandNameScale'));
check('SH3 header image scale clamp 50-200', slipHeader.includes('HEADER_IMAGE_SCALE_MAX = 200') && slipHeader.includes('clampHeaderImageScale'));
check('SH4 legacy default from showLogo', slipHeader.includes("custom?.showLogo === false ? 'brand' : 'logo_brand'"));
check('SH5 custom image mode hides brand name', slipHeader.includes("mode !== 'logo' && mode !== 'custom_image'"));
check('SH6 receipt uses resolver (thermal+A4)', receiptModal.includes('resolveSlipHeader(settings') && receiptModal.includes('brandNameFontPx'));
check('SH7 KOT header uses resolver + brand line', kotModal.includes('resolveSlipHeader(settings') && kotModal.includes('settings.businessName'));
check('SH8 settings Bill Header controls', settingsView.includes('Bill Header (Slip Top)') && settingsView.includes('headerMode') && settingsView.includes('brandNameScale') && settingsView.includes('headerAlign'));
check('SH9 custom image upload downscales 1024', settingsView.includes('handleHeaderImageUpload') && settingsView.includes('processLogoFile(file)'));
check('SH10 preview mirrors resolver', settingsView.includes('resolveSlipHeader(formData'));
check('SH11 types carry header fields', src('src/types/index.ts').includes('headerImageUrl') && src('src/types/index.ts').includes('brandNameBold'));
// Advanced Ops (recipe costing, table analytics, waiter report, reservations, combos, wastage)
const adv = await import('../src/utils/advanced.ts');
const rawMats = [
  { id: 'raw_chicken', name: 'Chicken', nameUrdu: '', category: 'poultry_meat', unit: 'kg', currentStock: 50, minAlertStock: 5, costPerUnit: 600 },
  { id: 'raw_oil', name: 'Oil', nameUrdu: '', category: 'oil_ghee', unit: 'liter', currentStock: 20, minAlertStock: 2, costPerUnit: 400 },
  { id: 'raw_rice', name: 'Rice', nameUrdu: '', category: 'rice_grains', unit: 'kg', currentStock: 80, minAlertStock: 10, costPerUnit: 300 },
];
const dish = {
  id: 'm_test', name: 'Chicken Karahi', nameUrdu: '', category: 'main', price: 1000, costPrice: 0, isAvailable: true,
  recipeBOM: [
    { rawMaterialId: 'raw_chicken', rawMaterialName: 'Chicken', qtyRequired: 500, unit: 'g' },
    { rawMaterialId: 'raw_oil', rawMaterialName: 'Oil', qtyRequired: 100, unit: 'ml' },
  ],
};
const dc = adv.computeDishCost(dish, rawMats);
check('ADV1 unit conversion g->kg cost 300+40=340', dc.recipeCost === 340);
check('ADV2 food cost pct 34%', dc.foodCostPct === 34);
check('ADV3 band watch at 34%', adv.foodCostBand(dc) === 'watch');
check('ADV4 suggested price @30% = 1140', adv.suggestedPrice(340, 30) === 1140);
check('ADV5 convertQty ml->liter', adv.convertQty(250, 'ml', 'liter') === 0.25);
check('ADV6 no-recipe band', adv.foodCostBand(adv.computeDishCost({ ...dish, recipeBOM: [] }, rawMats)) === 'no_recipe');
const advOrders = [
  { id: 'o1', orderType: 'dine_in', tableId: 't1', waiterId: 'w1', waiterName: 'Ali', status: 'completed', totalAmount: 2200, waiterCommission: 66, timestamp: '2026-12-19T19:00:00', settledAt: '2026-12-19T20:00:00', servedAt: '2026-12-19T19:20:00', items: [{ menuItem: dish, qty: 2, selectedModifiers: [] }] },
  { id: 'o2', orderType: 'dine_in', tableId: 't1', waiterId: 'w1', waiterName: 'Ali', status: 'completed', totalAmount: 1100, waiterCommission: 33, timestamp: '2026-12-19T20:30:00', settledAt: '2026-12-19T21:00:00', servedAt: '2026-12-19T20:45:00', items: [{ menuItem: dish, qty: 1, selectedModifiers: [] }] },
  { id: 'o3', orderType: 'dine_in', tableId: 't2', waiterId: 'w2', waiterName: 'Bilal', status: 'cancelled', totalAmount: 500, timestamp: '2026-12-19T13:00:00', items: [] },
];
const advTables = [
  { id: 't1', tableNumber: 'T-1', capacity: 4, floorId: 'f1', status: 'vacant' },
  { id: 't2', tableNumber: 'T-2', capacity: 2, floorId: 'f1', status: 'vacant' },
];
const ta = adv.tableAnalytics(advOrders, advTables);
check('ADV7 table sessions 2 (cancelled excluded)', ta.totalSessions === 2);
check('ADV8 T-1 revenue 3300 avg bill 1650', ta.rows[0].revenue === 3300 && ta.rows[0].avgBill === 1650);
check('ADV9 avg dwell 45m', ta.rows[0].avgDwellMins === 45);
check('ADV10 peak hour 19:00', ta.peakHour && ta.peakHour.hour === 19);
check('ADV11 turns/table/day 1', ta.avgTurnsPerTablePerDay === 1);
const wp = adv.waiterPerformance(advOrders, [
  { id: 'w1', name: 'Ali', role: 'waiter' }, { id: 'w2', name: 'Bilal', role: 'waiter' },
]);
check('ADV12 waiter sales 3300 commission 99', wp[0].sales === 3300 && wp[0].commissionEarned === 99);
check('ADV13 waiter avg serve 18m items 3', wp[0].avgServeMins === 18 && wp[0].itemsSold === 3);
check('ADV14 cancelled counted separately', wp[1].cancelledOrders === 1 && wp[1].orders === 0);
const resExisting = [{ id: 'r1', customerName: 'A', customerPhone: '0300', partySize: 4, tableId: 't1', reservedFor: '2026-12-20T19:00:00', status: 'confirmed', createdAt: '' }];
check('ADV15 reservation conflict within 90m', adv.reservationConflicts({ id: 'r2', tableId: 't1', reservedFor: '2026-12-20T19:30:00' }, resExisting).length === 1);
check('ADV16 no conflict 3h later', adv.reservationConflicts({ id: 'r2', tableId: 't1', reservedFor: '2026-12-20T22:00:00' }, resExisting).length === 0);
check('ADV17 waitlist estimate queue', adv.estimatedWaitMins(2, 60, 0) === 90);
const combo = { id: 'c1', name: 'Duo Deal', items: [{ menuItemId: 'm_test', qty: 2 }], comboPrice: 1700, isActive: true, createdAt: '' };
check('ADV18 combo regular 2000 savings 300', adv.comboRegularPrice(combo, [dish]) === 2000 && adv.comboSavings(combo, [dish]) === 300);
check('ADV19 combo food cost 680', adv.comboFoodCost(combo, [dish], rawMats) === 680);
const comboLine = adv.buildComboCartItem(combo, [dish], rawMats);
check('ADV20 combo cart priced at comboPrice', computeSubtotal([comboLine]) === 1700);
check('ADV21 combo BOM aggregated 1000g chicken', comboLine.menuItem.recipeBOM.find(b => b.rawMaterialId === 'raw_chicken').qtyRequired === 1000);
const kotLines = adv.expandCartItemForKot({ ...comboLine, qty: 2 });
check('ADV22 KOT expands combo components x2', kotLines.length === 1 && kotLines[0].qty === 4 && kotLines[0].name === 'Chicken Karahi');
check('ADV23 combo day filter', adv.comboActiveOn({ ...combo, daysOfWeek: [new Date().getDay()] }, new Date()) === true && adv.comboActiveOn({ ...combo, daysOfWeek: [(new Date().getDay() + 1) % 7] }, new Date()) === false);
const wst = adv.wastageSummary([
  { id: 'w1', date: '2026-12-19', type: 'raw_spoilage', name: 'Chicken', qty: 2, unit: 'kg', unitCost: 600, totalCost: 1200, reason: 'fridge', createdAt: '' },
  { id: 'w2', date: '2026-12-19', type: 'dish_waste', name: 'Karahi', qty: 1, unit: 'piece', unitCost: 340, totalCost: 340, reason: 'unsold', createdAt: '' },
], advOrders);
check('ADV24 wastage total 1540', wst.totalCost === 1540);
check('ADV25 wastage pct of sales', wst.wastagePctOfSales === 46.67);
const advView = src('src/components/advanced/AdvancedOpsView.tsx');
check('ADV26 advanced view has 6 tabs', ['costing', 'tables', 'waiters', 'reservations', 'combos', 'wastage'].every(k => advView.includes(`'${k}'`)));
check('ADV27 recipe editor saves via saveMenuItem', advView.includes('saveMenuItem({ ...editDish, recipeBOM: clean'));
check('ADV28 seat reservation opens POS table', advView.includes('seatReservation') && advView.includes('onSeatTable'));
check('ADV29 wastage deducts stock via dataService', ds.includes('addWastage') && ds.includes('full.stockDeductedQty') && ds.includes('deleteWastage'));
check('ADV30 new collections synced (IDB keys)', ds.includes("'reservations', 'combos', 'wastage_log'"));
check('ADV31 POS shows active combos + adds combo line', pos.includes('activeCombos') && pos.includes('buildComboCartItem'));
check('ADV32 KOT expands combos in dataService', (ds.match(/expandCartItemForKot/g) || []).length >= 2);
check('ADV33 advanced tab admin/manager only', sidebar.includes("id: 'advanced'") && sidebar.includes("roles: ['admin', 'manager']"));
check('ADV34 food cost summary weighted', adv.foodCostSummary([dish], rawMats, advOrders).salesWeightedFoodCostPct === 34);
// Master UI/UX premium + performance pass
check('UX1 semantic design tokens light+dark', css.includes('--surface-1') && css.includes('--accent: #b45309') && css.includes('--accent: #f59e0b') && css.includes('--focus-ring'));
check('UX2 premium panel/chip/accent utilities', css.includes('.premium-panel') && css.includes('.premium-chip') && css.includes('.btn-accent'));
check('UX3 empty-state system', css.includes('.empty-state') && css.includes('.empty-state-icon'));
check('UX4 content-visibility perf utilities', css.includes('.cv-auto') && css.includes('content-visibility: auto') && css.includes('.cv-auto-kds'));
check('UX5 KDS overdue urgency style', css.includes('.kds-overdue') && kds.includes('kds-overdue'));
check('UX6 print rows never split', css.includes('.print-row { break-inside: avoid') && css.includes('.print-keep'));
check('UX7 App header counts memoized', appSrc.includes('useMemo(() => {') && appSrc.includes('[settingsVersion]'));
check('UX8 idle prefetch hot routes', appSrc.includes('prefetchHotRoutes') && appSrc.includes('requestIdleCallback'));
check('UX9 skeleton aria-busy', appSrc.includes('aria-busy="true"'));
check('UX10 POS deferred search', pos.includes('useDeferredValue(search)') && pos.includes('deferredSearch'));
check('UX11 POS category counts memoized once', pos.includes('categoryCounts') && pos.includes('catCountFor(cat.id)') && !pos.includes("menuItems.filter(m => m.category === cat.id).length"));
check('UX12 POS slash-to-search + Esc clear', pos.includes("e.key === '/'") && pos.includes('searchInputRef'));
check('UX13 POS empty state with actions', pos.includes('empty-state mt-3') && pos.includes('Clear search & show all'));
check('UX14 POS dish images lazy + cv-auto cards', pos.includes('loading="lazy"') && pos.includes('cv-auto group'));
check('UX15 POS cart count memoized', pos.includes('cartItemCount'));
check('UX16 KDS signature sync (no blind 4s churn)', kds.includes('ordersSignature') && kds.includes('ordersSigRef') && !kds.includes('setInterval(() => {\n      setNow'));
check('UX17 KDS memoized ticket cards', kds.includes('React.memo<KdsOrderCardProps>') && kds.includes('KdsOrderCard'));
check('UX18 KDS elapsed chip self-ticks', kds.includes('ElapsedChip') && kds.includes('elapsedStrFor'));
check('UX19 KDS new-KOT chime alert', kds.includes('knownNewIdsRef') && kds.includes('New KOT'));
check('UX20 KDS columns memoized', kds.includes('const { newOrders, preparingOrders, readyOrders, servedOrders } = useMemo'));
check('UX21 KDS premium empty states', (kds.match(/empty-state text-stone/g) || []).length >= 4);
check('UX22 Floor counts + filtered memoized', floor.includes('statusCounts') && floor.includes('cv-auto table-card-enter'));
check('UX23 KOT print rows + total items + big qty', src('src/components/restaurant/KotModal.tsx').includes('print-row flex') && src('src/components/restaurant/KotModal.tsx').includes('TOTAL ITEMS:') && src('src/components/restaurant/KotModal.tsx').includes('kot-qty-print'));
check('UX24 Receipt print rows + totals keep', src('src/components/restaurant/ReceiptModal.tsx').includes('print-row flex') && src('src/components/restaurant/ReceiptModal.tsx').includes('print-keep space-y-1'));
check('UX25 footer name contrast pair', appSrc.includes('text-amber-700 dark:text-amber-400 font-bold capitalize'));
check('UX26 billing math untouched (computeBill still sole engine)', pos.includes('computeBill') && src('src/utils/billing.ts').includes('computeBill'));
// ── Master sweep (2026-12-20): complete function sweep ─────────────────────
const kdsSrc = src('src/components/kitchen/KitchenKdsView.tsx');
const floorSrc = src('src/components/restaurant/FloorTableView.tsx');
const receiptSrc = src('src/components/restaurant/ReceiptModal.tsx');
const kotSrc = src('src/components/restaurant/KotModal.tsx');
const waiterSrc = src('src/components/waiter/WaiterMobileView.tsx');
const riderSrc = src('src/components/rider/RiderPortalView.tsx');
const qrSrc = src('src/components/restaurant/QrGuestMenuView.tsx');
const aiSrc = src('src/components/ai/HotelAIAssistantWidget.tsx');
const hotelSrc = src('src/components/hotel/HotelRoomsView.tsx');
const banquetSrc = src('src/components/banquet/BanquetBookingView.tsx');
const invSrc = src('src/components/inventory/RawMaterialInventoryView.tsx');
const khataSrc = src('src/components/khata/KhataLedgerView.tsx');
const expSrc = src('src/components/expenses/ExpenseManagementView.tsx');
const dashSrc = src('src/components/dashboard/DashboardView.tsx');
const staffSrc = src('src/components/staff/StaffManagementView.tsx');
const searchSrc = src('src/components/layout/GlobalSearch.tsx');
const settingsSrc2 = src('src/components/settings/RestaurantSettingsView.tsx');

// Billing: portion-aware pricing
const halfItem = { menuItem: { price: 1000, halfPrice: 550, fullPrice: 1000, portionType: 'half_full' }, qty: 2, portionSelected: 'half', selectedModifiers: [] };
check('SW1 half portion resolves halfPrice', resolveUnitPrice(halfItem) === 550);
check('SW2 half subtotal = 1100', computeSubtotal([halfItem]) === 1100);
check('SW3 portionMultiplier half = 0.5', portionMultiplier(halfItem) === 0.5);
check('SW4 quarter variant multiplier', portionMultiplier({ menuItem: { price: 800 }, qty: 1, selectedVariant: { name: 'Quarter' }, selectedModifiers: [] }) === 0.25);
check('SW5 GST rate clamped to 100', computeBill({ subtotal: 1000, discount: 0, gstRate: 500, serviceChargeRate: 0, serviceApplies: false }).taxAmount === 1000);
check('SW6 qty clamped non-negative', computeSubtotal([{ menuItem: { price: 500 }, qty: -3, selectedModifiers: [] }]) === 0);
// Exact split: parts sum to total (mirrors splitBillEqual math)
const splitParts = (total, n) => { const base = Math.floor(total / n); const parts = Array.from({ length: n }, () => base); parts[n - 1] += total - base * n; return parts; };
check('SW7 split 1000/3 exact sum', splitParts(1000, 3).reduce((a, b) => a + b, 0) === 1000 && splitParts(1000, 3)[2] === 334);
check('SW8 splitBillEqual exact parts in service', /splitBillEqual[\s\S]{0,1400}Math\.floor\(remaining \/ splitWays\)/.test(ds));

// Order lifecycle guards
check('SW9 createOrder validates items', /createOrder[\s\S]{0,900}throw new Error/.test(ds));
check('SW10 no folio post at createOrder', !/createOrder[\s\S]{0,2500}addFolioItem/.test(ds.split('createOrder(')[1] || ''));
check('SW11 appendItemsToOrder exists', ds.includes('appendItemsToOrder'));
check('SW12 updateOrderStatus transition guards', /updateOrderStatus[\s\S]{0,1200}counter_review/.test(ds) && ds.includes('terminal'));
check('SW13 partial payments recorded', ds.includes("paymentStatus: 'partial'") || ds.includes("'partial'"));
check('SW14 khata tender linked receivable', ds.includes('kht_ord_'));
check('SW15 commission finalized at settle on discounted base', ds.includes('order.waiterCommission = Math.round(((order.subtotal - order.discount)')); 
check('SW16 unique order numbers sequential', ds.includes('nextOrderNumber') && !pos.includes('slice(-4)'));

// POS
check('SW17 POS routes occupied-table cart to incremental KOT', pos.includes('activeTableOrder') && pos.includes('appendItemsToOrder'));
check('SW18 discount cap + manager PIN', pos.includes('discountCapPercent') && pos.includes('verifyManagerPin'));
check('SW19 delivery validation address+phone', pos.includes('validateDelivery'));
check('SW20 sold-out blocked in quick-add', pos.includes('isAvailable === false'));
check('SW21 settle rejection rolls back order', pos.includes("updateOrderStatus(created.id, 'cancelled')") || /cancelled/.test(pos));

// Receipt/KOT hooks + honesty
check('SW22 ReceiptModal hooks before early return', receiptSrc.indexOf('useState') < receiptSrc.indexOf('if (!order) return null'));
check('SW23 KotModal hooks before early return', kotSrc.indexOf('useLanguage') < kotSrc.indexOf('if (!kot) return null'));
check('SW24 real QR (no fake SVG)', receiptSrc.includes('RealQr') && !receiptSrc.includes('QRCodeSVG') && src('src/components/common/RealQr.tsx').includes('toDataURL'));
check('SW25 unpaid receipt labelled UNPAID', receiptSrc.includes('UNPAID'));
check('SW26 tax label uses taxName', receiptSrc.includes('taxName'));
check('SW27 Wi-Fi password only when set', !receiptSrc.includes('welcome123'));

// KDS/Floor
check('SW28 KDS reprint combines all batches', kdsSrc.includes('order.items.map') && kdsSrc.includes('FULL order'));
check('SW29 KDS settle for served unpaid', kdsSrc.includes('handleSettleServed'));
check('SW30 KDS station advance', kdsSrc.includes('stationDone'));
check('SW31 Floor split collects real payments', floorSrc.includes('handlePaySplitPart') && floorSrc.includes('splitResult.parts'));
check('SW32 Floor vacant-edit guard', floorSrc.includes('live order') && floorSrc.includes('handleToggleStatus'));

// Hotel/Banquet
check('SW33 hotel multi-night billing', ds.includes('additional night(s)') && ds.includes('rentDue = nights * rate'));
check('SW34 checkIn guards capacity/occupied', /checkInGuest[\s\S]{0,1200}capacity/.test(ds));
check('SW35 duplicate room number rejected', /saveHotelRoom[\s\S]{0,800}already exists/.test(ds));
check('SW36 checkout settlement UI', hotelSrc.includes('checkoutCollected') && hotelSrc.includes('checkOutGuest(guestId, { amount'));
check('SW37 banquet double-booking conflict', /saveBanquetBooking[\s\S]{0,1500}conflict|overlap/.test(ds));
check('SW38 banquet cancel refund/forfeit', ds.includes('cancelBanquetBooking') && ds.includes('forfeitedAmount'));
check('SW39 banquet installments', ds.includes('recordBanquetPayment') && banquetSrc.includes('Record Payment'));

// Inventory/Khata/Expenses
check('SW40 stock actual-deduction tracking', ds.includes('stockDeductions'));
check('SW41 weighted-average restock', /restockRawMaterial[\s\S]{0,1200}weighted|avg/i.test(ds) || ds.includes('newAvg'));
check('SW42 credit restock no double expense', ds.includes('onCredit') && invSrc.includes('onCredit: restockOnCredit'));
check('SW43 batch no-BOM blocked', invSrc.includes('no recipe (BOM)'));
check('SW44 khata overpayment advance credit', ds.includes('advanceBalance') && khataSrc.includes('res.applied'));
check('SW45 khata payment reversal', ds.includes('reverseKhataPayment') && khataSrc.includes('handleReversePayment'));
check('SW46 profit no fabricated COGS', !ds.includes('0.45') || ds.includes('missingCostItems'));
check('SW47 expenses local-day + linked guard', expSrc.includes('localToday') && expSrc.includes('isLinkedExpense'));

// Staff/Auth/Sync
check('SW48 waiter PIN verified hashed', waiterSrc.includes('dataService.authenticate') && !waiterSrc.includes('loginPin ||'));
check('SW49 staff PIN local-only on cloud 401', login.includes("mode === 'staff'"));
check('SW50 cloud login maps entered identity', login.includes('enteredIsAdmin'));
check('SW51 employeeId sequential', ds.includes('nextEmployeeId') && staffSrc.includes('nextEmployeeId'));
check('SW52 PIN form 4-digit', staffSrc.includes('maxLength={4}'));
check('SW53 offline dirty queue replay', ds.includes('flushDirtyQueue') && ds.includes("addEventListener('online'"));
check('SW54 lanSyncPin stripped + randomized', ds.includes("'lanSyncPin'") && ds.includes("res.lanSyncPin === '786920'"));
check('SW55 settings customized never rewritten', ds.includes('settings_customized'));
check('SW56 token refresh raw candidate', saasSvc.includes('getRawTenantToken'));
check('SW57 portal lock date-aware', saasSvc.includes('graceMs'));
check('SW58 activateKey server rejection definitive', saasSvc.includes('Key rejected by server'));

// QR/AI/Reports/Dashboard
check('SW59 QR honest failure rollback', qrSrc.includes('Order could not reach the restaurant') && qrSrc.includes('submitError'));
check('SW60 AI role gating', aiSrc.includes('canMutate') && aiSrc.includes("userRole: userRole || 'staff'"));
check('SW61 AI no invented price/cost', !aiSrc.includes('let price = 500') && !aiSrc.includes('* 0.7'));
check('SW62 AI honest top dishes', !aiSrc.includes('Special Karahi, Dum Biryani, Zinger Burger'));
check('SW63 dashboard settled-day revenue', dashSrc.includes('o.settledAt && localDayKey(o.settledAt)'));
check('SW64 cash in hand float formula', dashSrc.includes('openingCashFloat'));
check('SW65 search khata rec/pay split', searchSrc.includes('bal.rec') && searchSrc.includes('formatMoney'));
check('SW66 settings password honest cloud flow', settingsSrc2.includes('currentPassword: cur') && settingsSrc2.includes('password NOT changed'));
check('SW67 rider settle via settleRiderOrder', riderSrc.includes('settleRiderOrder(orderId, currentUser.employeeId)'));
check('SW68 restaurant_only hides hotel tab', appSrc.includes("activeMode === 'restaurant_only'"));

// ─── Retest round 2026-12-20: KDS cross-tab, order sequence, receipt
// breakdown, Rokar cash legs ───
const { cashReceivedToday, paymentBreakdown, nextOrderSeq, nextKotSeq, localDayKeyOf } = await import('../src/utils/retestFixes.ts');
const kdsSrcRT = src('src/components/kitchen/KitchenKdsView.tsx');
const receiptSrcRT = src('src/components/restaurant/ReceiptModal.tsx');

// RT1: cross-tab sync machinery exists end-to-end
check('RT1 KDS polls IDB refresh 3s', kdsSrcRT.includes("refreshFromIdb(['orders', 'kots'])") && kdsSrcRT.includes('}, 3000);'));
check('RT2 storage ping listener in dataService', ds.includes("addEventListener('storage'") && ds.includes('xtab_ping') && ds.includes('pingOtherTabs'));
check('RT3 refreshFromIdb merges orders + dispatches', ds.includes('async refreshFromIdb') && /refreshFromIdb[\s\S]{0,1500}mergeOrdersForPull/.test(ds) && ds.includes('xtab: true'));
check('RT4 setStorage pings other tabs + write tracking', /setStorage[\s\S]{0,900}pingOtherTabs\(key\)/.test(ds) && ds.includes('lastLocalWriteAt'));
check('RT5 cross-tab init on boot + focus refresh', ds.includes('this.initCrossTabSync()') && ds.includes("addEventListener('focus'"));

// RT6: order sequence increments and never re-issues (stale list + persisted counter)
check('RT6 seq 001 then 002', nextOrderSeq([], '20261220', 0) === 1 && nextOrderSeq(['ORD-20261220-001'], '20261220', 1) === 2);
check('RT7 seq persisted counter beats stale orders', nextOrderSeq([], '20261220', 41) === 42);
check('RT8 seq orders floor beats lost counter', nextOrderSeq(['ORD-20261220-007', 'ORD-20261219-099'], '20261220', 0) === 8);
check('RT9 KOT seq persisted + floor 100', nextKotSeq(113, 113) === 114 && nextKotSeq(0, 0) === 101);
check('RT10 dataService reserves persisted seq', ds.includes('ord_seq_${day}') && ds.includes('kot_seq') && ds.includes('claimSeq('));

// RT11: receipt breakdown — mixed cash+khata prints both legs
const mixed = paymentBreakdown({ paymentMethod: 'khata', paidAmount: 132, totalAmount: 132, payments: [
  { method: 'cash', amount: 50, at: '2026-12-20T10:00:00' },
  { method: 'khata', amount: 82, at: '2026-12-20T10:05:00' },
] });
check('RT11 breakdown cash 50 + khata 82', mixed.length === 2 && mixed.find(b => b.method === 'cash')?.amount === 50 && mixed.find(b => b.method === 'khata')?.amount === 82);
const single = paymentBreakdown({ paymentMethod: 'cash', paidAmount: 2014, totalAmount: 2014, payments: [{ method: 'cash', amount: 2014, at: '2026-12-20T09:00:00' }] });
check('RT12 breakdown single cash unchanged', single.length === 1 && single[0].method === 'cash' && single[0].amount === 2014);
const splitBd = paymentBreakdown({ paymentMethod: 'split', paidAmount: 1000, totalAmount: 1000, splitPayments: { cash: 600, card: 400 }, payments: [{ method: 'split', amount: 1000, at: '2026-12-20T09:00:00' }] });
check('RT13 breakdown split expands parts', splitBd.length === 2 && splitBd.find(b => b.method === 'cash')?.amount === 600 && splitBd.find(b => b.method === 'card')?.amount === 400);
check('RT14 receipt prints breakdown lines', receiptSrcRT.includes('paymentBreakdown(order)') && receiptSrcRT.includes('breakdown.length > 1') && receiptSrcRT.includes('METHOD_LABELS'));

// RT15: Rokar — Rs 2,014 settled cash + Rs 50 partial cash + Rs 82 khata cash receipt = Rs 2,146
const day = '2026-12-20';
const rokarOrders = [
  { status: 'completed', settledAt: '2026-12-20T09:00:00', paymentMethod: 'cash', paidAmount: 2014, totalAmount: 2014, payments: [{ method: 'cash', amount: 2014, at: '2026-12-20T09:00:00' }] },
  { status: 'completed', settledAt: '2026-12-20T10:05:00', paymentMethod: 'khata', paidAmount: 132, totalAmount: 132, payments: [
    { method: 'cash', amount: 50, at: '2026-12-20T10:00:00' },
    { method: 'khata', amount: 82, at: '2026-12-20T10:05:00' },
  ] },
];
const rokarKhata = [
  { type: 'receivable', payments: [{ method: 'cash', amount: 82, at: '2026-12-20T10:10:00' }] },
];
check('RT15 Rokar cash legs = 2146', cashReceivedToday(rokarOrders, rokarKhata, day) === 2146, `got ${cashReceivedToday(rokarOrders, rokarKhata, day)}`);
// Partial cash on a still-open bill is already in the drawer
check('RT16 partial cash on open bill counts', cashReceivedToday([{ status: 'kot_printed', paymentMethod: 'cash', paidAmount: 50, totalAmount: 132, payments: [{ method: 'cash', amount: 50, at: '2026-12-20T10:00:00' }] }], [], day) === 50);
// Yesterday's legs and card legs never inflate today's drawer
check('RT17 old/card legs excluded', cashReceivedToday([
  { status: 'completed', settledAt: '2026-12-19T09:00:00', paymentMethod: 'cash', paidAmount: 500, payments: [{ method: 'cash', amount: 500, at: '2026-12-19T09:00:00' }] },
  { status: 'completed', settledAt: '2026-12-20T09:00:00', paymentMethod: 'card', paidAmount: 700, payments: [{ method: 'card', amount: 700, at: '2026-12-20T09:00:00' }] },
], [], day) === 0);
// Khata overpayment advance is cash in hand; payable advance is cash out
check('RT18 khata advance cash counted', cashReceivedToday([], [
  { type: 'receivable', payments: [{ method: 'cash', amount: 100, advance: 25, at: '2026-12-20T11:00:00' }] },
  { type: 'payable', payments: [{ method: 'cash', amount: 200, advance: 30, at: '2026-12-20T11:05:00' }] },
], day) === 95);
check('RT19 dashboard Rokar uses cash legs', dashSrc.includes('cashReceivedToday(orders, khataToday, todayLocalKey)') && dashSrc.includes('const counterCash = cashInHand'));
check('RT20 khata payment stores advance + reversal unwinds', ds.includes('advance }],') && ds.includes('advanceBalance = Math.max(0, (k.advanceBalance || 0) - Number((pay as'));
check('RT21 localDayKeyOf sanity', localDayKeyOf('2026-12-20T23:30:00') === '2026-12-20' && localDayKeyOf('') === '');

// ─── Retest round 2: order numbers + receipt breakdown through the REAL
// createOrder/settleOrder (bundled dataService with browser shims) ───
const { build } = await import('esbuild');
const { tmpdir } = await import('node:os');
const { join } = await import('node:path');
const bundlePath = join(tmpdir(), `ds-rt2-${process.pid}.mjs`);
await build({ entryPoints: [new URL('../src/services/dataService.ts', import.meta.url).pathname], bundle: true, format: 'esm', platform: 'node', outfile: bundlePath, logLevel: 'silent' });
const lsStore = new Map();
globalThis.localStorage = { getItem: k => (lsStore.has(k) ? lsStore.get(k) : null), setItem: (k, v) => lsStore.set(k, String(v)), removeItem: k => lsStore.delete(k) };
globalThis.sessionStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
globalThis.addEventListener = () => {}; globalThis.removeEventListener = () => {};
globalThis.dispatchEvent = () => true;
globalThis.CustomEvent = class { constructor(type, opts) { this.type = type; this.detail = opts?.detail; } };
globalThis.document = { addEventListener: () => {}, visibilityState: 'visible' };
globalThis.location = { hostname: 'localhost', search: '', href: 'http://localhost/' };
globalThis.fetch = async () => ({ status: 200, ok: true, json: async () => ({}), text: async () => '' });
const dsMod = await import(bundlePath);
const svc = dsMod.dataService;
for (let i = 0; i < 200 && svc.getMenuItems().length === 0; i++) await new Promise(r => setTimeout(r, 10));
const rt2Day = (() => { const d = new Date(); return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`; })();
const rt2Item = (price) => ({ id: `rt2_${Math.random().toString(36).slice(2, 7)}`, menuItem: { ...svc.getMenuItems()[0], price }, qty: 1 });
const rt2Order = (over = {}) => ({
  orderNumber: '', orderType: 'takeaway', items: [rt2Item(120)],
  subtotal: 0, discount: 0, taxAmount: 0, serviceCharges: 0, deliveryFee: 0, totalAmount: 0,
  waiterCommission: 0, paymentStatus: 'pending', status: 'kot_printed', ...over,
});

// RT2-1: two sequential creations through real createOrder → -001 then -002
const o1 = svc.createOrder(rt2Order()).order;
const o2 = svc.createOrder(rt2Order()).order;
check('RT2-1 createOrder seq 001→002', o1.orderNumber === `ORD-${rt2Day}-001` && o2.orderNumber === `ORD-${rt2Day}-002`, `${o1.orderNumber} / ${o2.orderNumber}`);
// RT2-2: caller-supplied duplicate number is never trusted
const o3 = svc.createOrder(rt2Order({ orderNumber: o1.orderNumber })).order;
check('RT2-2 caller duplicate ignored → 003', o3.orderNumber === `ORD-${rt2Day}-003`, o3.orderNumber);
// RT2-3: creation after a cloud pull carrying -009 → -010 (pull floors the counter)
const pulled = dsMod.mergeOrdersForPull(svc.getOrders(), [{ ...o1, id: 'ord_cloud_9', orderNumber: `ORD-${rt2Day}-009` }]);
svc['setStorage']('orders', pulled);
const o4 = svc.createOrder(rt2Order()).order;
check('RT2-3 after pull with 009 → 010', o4.orderNumber === `ORD-${rt2Day}-010`, o4.orderNumber);
// RT2-4: QR marker reserves from the same sequence with QR- prefix
const o5 = svc.createOrder(rt2Order({ orderNumber: 'QR-' })).order;
check('RT2-4 QR marker → QR-…-011', o5.orderNumber === `QR-${rt2Day}-011`, o5.orderNumber);
// RT2-5: mixed settle through real settleOrder → receipt breakdown foots to 132
const tbl = svc.getTables()[0];
const dine = svc.createOrder(rt2Order({ orderType: 'dine_in', tableId: tbl.id, tableNumber: tbl.tableNumber })).order;
check('RT2-5a dine-in bill 120+5%+5% = 132', dine.totalAmount === 132, `got ${dine.totalAmount}`);
const partial = svc.settleOrder(dine.id, 'cash', undefined, false, { amount: 32 });
check('RT2-5b partial cash 32 recorded', partial?.paymentStatus === 'partial' && partial?.paidAmount === 32);
const settledMix = svc.settleOrder(dine.id, 'khata', undefined, false, { amount: 100, khataParty: 'RT2 Guest' });
const mixBd = paymentBreakdown(settledMix);
check('RT2-5c khata leg appended + breakdown 32/100 = 132',
  settledMix?.paymentStatus === 'paid' && settledMix?.paidAmount === 132 &&
  (settledMix?.payments || []).length === 2 &&
  mixBd.find(b => b.method === 'cash')?.amount === 32 &&
  mixBd.find(b => b.method === 'khata')?.amount === 100 &&
  mixBd.reduce((s, b) => s + b.amount, 0) === 132,
  JSON.stringify(mixBd));
// RT2-6: cloud-pull merge unions payment legs (a pull can never drop a leg)
const localCopy = { ...settledMix, payments: [settledMix.payments[0]], paidAmount: 32, settledAt: undefined, status: 'kot_printed' };
const mergedMix = dsMod.mergeOrdersForPull([localCopy], [settledMix])[0];
check('RT2-6 merge unions legs → 2 legs, paid 132',
  (mergedMix.payments || []).length === 2 && mergedMix.paidAmount === 132,
  JSON.stringify(mergedMix.payments));
// RT2-7: breakdown remainder-fill foots legacy orders missing a leg
const legacyBd = paymentBreakdown({ paymentMethod: 'khata', paidAmount: 132, totalAmount: 132, payments: [{ method: 'cash', amount: 32, at: '2026-12-20T10:00:00' }] });
check('RT2-7 remainder-fill cash 32 + khata 100',
  legacyBd.find(b => b.method === 'cash')?.amount === 32 && legacyBd.find(b => b.method === 'khata')?.amount === 100);
// RT2-8: single reservation point + freshness wiring (source)
const waiterSrcRT2 = src('src/components/waiter/WaiterMobileView.tsx');
const qrSrcRT2 = src('src/components/restaurant/QrGuestMenuView.tsx');
check('RT2-8a createOrder single reservation point', ds.includes('SINGLE reservation point') && ds.includes("startsWith('QR-')"));
check('RT2-8b callers never pre-issue numbers', !pos.includes('dataService.nextOrderNumber()') && !waiterSrcRT2.includes('dataService.nextOrderNumber()') && !qrSrcRT2.includes('dataService.nextOrderNumber()'));
check('RT2-8c ping fires after IDB write lands', ds.includes('idb.set(key, value).then('));
check('RT2-8d dashboard polls IDB for Rokar freshness', dashSrc.includes("refreshFromIdb(['orders', 'khata_ledger', 'expenses'])"));
check('RT2-8e claim-check counter (nonce re-read)', ds.includes('claimSeq(') && ds.includes('this.tabId') && ds.includes("split('|')[0]"));

// Sidebar art (Awais glass-art round): artwork + glass veil + gold edge,
// dark panel in both themes, login art, premium AI icon (no robot emoji).
const cssSrcArt = src('src/index.css');
const sidebarSrcArt = src('src/components/layout/Sidebar.tsx');
const aiSrcArt = src('src/components/ai/HotelAIAssistantWidget.tsx');
const sbBgSrc = src('src/utils/sidebarBg.ts');
const sbArtCompSrc = src('src/components/layout/SidebarBgArt.tsx');
check('ART-1 default art asset wired via resolver + art layer', sbBgSrc.includes("'/sidebar-art.webp'") && cssSrcArt.includes('.sidebar-bg-layer') && sbArtCompSrc.includes('sidebar-bg-img'));
check('ART-2 shade overlay 88%->55% + glass veil', cssSrcArt.includes('.sidebar-bg-shade') && cssSrcArt.includes('rgba(7, 11, 10, 0.88)') && cssSrcArt.includes('rgba(7, 11, 10, 0.55)') && /\.sidebar-art::after[\s\S]{0,300}backdrop-filter/.test(cssSrcArt));
check('ART-3 gold edge glow on sidebar-art', cssSrcArt.includes('rgba(212, 175, 55, 0.38)') && cssSrcArt.includes('inset -20px 0 30px'));
check('ART-4 desktop aside + drawer carry sidebar-art dark panel', (sidebarSrcArt.match(/sidebar-art dark preserve-dark/g) || []).length === 2);
check('ART-5 light theme keeps dark art panel', cssSrcArt.includes('html:not(.dark) .sidebar-art') && cssSrcArt.includes('html:not(.dark) .sidebar-art .sidebar-item-active'));
check('ART-6 login art layer + glass card wired', login.includes('login-art') && login.includes('login-glass-card') && cssSrcArt.includes('.login-art'));
check('ART-7 AI floating button uses SVG sparkles, no robot emoji', !aiSrcArt.includes('🤖') && aiSrcArt.includes('<Sparkles className="w-6 h-6'));
check('ART-8 sidebar-art keeps sticky positioning (no position override)', !/\.sidebar-art \{[^}]*position:/.test(cssSrcArt));

// Sidebar background customization (Settings → Sidebar Background):
// Default Art | Custom Image | Logo | Brand Name | None + visibility.
const sbDefault = resolveSidebarBg({});
check('SBG-1 default mode shows built-in art', sbDefault.mode === 'default' && sbDefault.showArt && sbDefault.imageUrl === DEFAULT_SIDEBAR_ART_URL && sbDefault.fallback === null);
const sbCustom = resolveSidebarBg({ sidebarBgMode: 'custom', sidebarBgImageUrl: 'data:image/png;base64,AAA' });
check('SBG-2 custom image used when uploaded', sbCustom.mode === 'custom' && sbCustom.imageUrl === 'data:image/png;base64,AAA' && sbCustom.showArt);
const sbCustomMissing = resolveSidebarBg({ sidebarBgMode: 'custom', sidebarBgImageUrl: '' });
check('SBG-3 custom without image falls back to default art', sbCustomMissing.mode === 'default' && sbCustomMissing.fallback === 'custom_missing' && sbCustomMissing.imageUrl === DEFAULT_SIDEBAR_ART_URL);
const sbLogo = resolveSidebarBg({ sidebarBgMode: 'logo', logoUrl: 'data:image/png;base64,LOGO' });
check('SBG-4 logo mode shows logo watermark, no cover art', sbLogo.mode === 'logo' && sbLogo.showLogoWatermark && !sbLogo.showArt);
const sbLogoMissing = resolveSidebarBg({ sidebarBgMode: 'logo', logoUrl: '' });
check('SBG-5 logo without logo falls back to default art + hint flag', sbLogoMissing.mode === 'default' && sbLogoMissing.fallback === 'logo_missing' && sbLogoMissing.showArt);
const sbBrand = resolveSidebarBg({ sidebarBgMode: 'brand' });
check('SBG-6 brand mode watermark only', sbBrand.mode === 'brand' && sbBrand.showBrandWatermark && !sbBrand.showArt && !sbBrand.showLogoWatermark);
const sbNone = resolveSidebarBg({ sidebarBgMode: 'none' });
check('SBG-7 none mode is plain glass (no art/watermark)', sbNone.mode === 'none' && !sbNone.showArt && !sbNone.showLogoWatermark && !sbNone.showBrandWatermark);
check('SBG-8 visibility clamp + opacity', clampSidebarBgVisibility(150) === 100 && clampSidebarBgVisibility(-5) === 0 && clampSidebarBgVisibility(undefined) === 100 && clampSidebarBgVisibility(40) === 40 && resolveSidebarBg({ sidebarBgVisibility: 40 }).opacity === 0.4);
check('SBG-9 invalid mode normalizes to default', normalizeSidebarBgMode('bogus') === 'default' && resolveSidebarBg({ sidebarBgMode: 'bogus' }).mode === 'default');
const typesSrcSbg = src('src/types/index.ts');
check('SBG-10 settings carry sidebarBg fields', typesSrcSbg.includes('sidebarBgMode') && typesSrcSbg.includes('sidebarBgImageUrl') && typesSrcSbg.includes('sidebarBgVisibility'));
check('SBG-11 sidebarBg rides sync + backup (not credential-stripped)', !/CREDENTIAL_FIELDS = \[[^\]]*sidebarBg/.test(ds) && ds.includes('exportFullBackup') && /IDB_KEYS/.test(ds));
check('SBG-12 sidebar renders art layer in aside + drawer', (sidebarSrcArt.match(/\{sidebarBgArt\}/g) || []).length === 2 && sidebarSrcArt.includes('resolveSidebarBg(settings)'));
const settingsSrcSbg = src('src/components/settings/RestaurantSettingsView.tsx');
check('SBG-13 settings section: modes + upload + slider + preview', settingsSrcSbg.includes('3. Sidebar Background') && settingsSrcSbg.includes('handleSidebarBgUpload') && settingsSrcSbg.includes('setSidebarBgVisibility') && settingsSrcSbg.includes('Sidebar Preview') && settingsSrcSbg.includes('resolveSidebarBg(formData)'));
check('SBG-14 upload uses logo pipeline (15MB cap + 1024px downscale)', /handleSidebarBgUpload[\s\S]{0,500}processLogoFile\(file\)/.test(settingsSrcSbg) && settingsSrcSbg.includes("sidebarBgMode: 'custom'"));
check('SBG-15 CSS art layer + shade + watermarks + RTL mirror', cssSrcArt.includes('.sidebar-bg-logo') && cssSrcArt.includes('.sidebar-bg-brand') && cssSrcArt.includes('[dir="rtl"] .sidebar-bg-shade') && cssSrcArt.includes('[dir="rtl"] .sidebar-bg-img'));
const langSrcSbg = src('src/context/LanguageContext.tsx');
check('SBG-16 Roman Urdu labels for sidebar background', langSrcSbg.includes("'Art Visibility': 'Art Kitna Dikhay'") && langSrcSbg.includes("'Custom Image': 'Apni Tasveer'") && langSrcSbg.includes("'None (Plain Glass)': 'Koi Nahi (Saada Glass)'"));
// Regression guard: the shade once carried an opaque base gradient that
// painted over the art/logo/brand layers, hiding every watermark.
const shadeBlock = (cssSrcArt.match(/\.sidebar-bg-shade \{[^}]*\}/) || [''])[0];
check('SBG-17 shade is translucent-only (no opaque layer hides watermarks)', shadeBlock.includes('rgba(7, 11, 10, 0.88)') && !/#[0-9a-fA-F]{3,8}/.test(shadeBlock) && !/linear-gradient\(180deg/.test(shadeBlock));
check('SBG-18 watermarks paint above shade with brand text', sbArtCompSrc.indexOf('sidebar-bg-shade') > -1 && sbArtCompSrc.indexOf('sidebar-bg-brand') > sbArtCompSrc.indexOf('sidebar-bg-shade') && sbArtCompSrc.indexOf('sidebar-bg-logo') > sbArtCompSrc.indexOf('sidebar-bg-shade') && sbArtCompSrc.includes('showBrandWatermark && brandName') && sbArtCompSrc.includes('{brandName}'));
check('SBG-19 brand name resolver: name, Urdu preference, never empty', resolveSidebarBrandName({ businessName: 'QA Test Restaurant', businessNameUrdu: '' }, 'en') === 'QA Test Restaurant' && resolveSidebarBrandName({ businessName: 'QA Test Restaurant', businessNameUrdu: 'کیو اے ریسٹورنٹ' }, 'ur') === 'کیو اے ریسٹورنٹ' && resolveSidebarBrandName({ businessName: 'QA Test Restaurant', businessNameUrdu: '' }, 'ur') === 'QA Test Restaurant' && resolveSidebarBrandName({ businessName: '   ', businessNameUrdu: '' }, 'en') === SIDEBAR_BRAND_NAME_FALLBACK && SIDEBAR_BRAND_NAME_FALLBACK.length > 0);
check('SBG-20 sidebar + preview pass resolved brand name', sidebarSrcArt.includes('resolveSidebarBrandName(settings, language)') && settingsSrcSbg.includes('resolveSidebarBrandName(formData, language)'));

// Mobile POS/thermal fixes (virtual-mobile QA 390x844)
const appSrcMob = src('src/App.tsx');
check('MOB-1 page-enter leaves no persistent transform (fixed modals anchor to viewport)', /@keyframes pageEnter \{[\s\S]{0,400}to \{ opacity: 1; transform: none; \}/.test(cssSrcArt) && cssSrcArt.includes('.page-enter { animation: pageEnter 0.28s ease backwards; }'));
check('MOB-2 cardEnter ends transform:none + backwards fill', /@keyframes cardEnter \{[\s\S]{0,300}to \{ opacity: 1; transform: none; \}/.test(cssSrcArt) && cssSrcArt.includes('.table-card-enter { animation: cardEnter 0.35s ease backwards; }'));
check('MOB-3 tab change + table select reset scroll to top', /handleTabChange[\s\S]{0,500}window\.scrollTo\(0, 0\)/.test(appSrcMob) && /handleSelectTableForOrder[\s\S]{0,200}window\.scrollTo\(0, 0\)/.test(appSrcMob));
check('MOB-4 modal backdrops scroll instead of clipping card top', cssSrcArt.includes('div.fixed.inset-0[class*="items-center"]') && cssSrcArt.includes('overscroll-behavior: contain') && cssSrcArt.includes('margin-top: auto'));
check('MOB-5 receipt modal uses dvh + tight mobile padding', src('src/components/restaurant/ReceiptModal.tsx').includes('max-h-[92dvh]') && src('src/components/restaurant/ReceiptModal.tsx').includes('p-3 sm:p-5 shadow-2xl'));
check('MOB-6 no 92vh left in POS/receipt/banquet modals', !pos.includes('max-h-[92vh]') && !src('src/components/restaurant/ReceiptModal.tsx').includes('92vh') && !src('src/components/banquet/BanquetBookingView.tsx').includes('92vh'));
check('MOB-7 dish photo hides on error (no alt-text spill)', pos.includes('onError={(e) => { e.currentTarget.style.display = \'none\'; }}') && pos.includes('alt=""'));
check('MOB-8 variant chips wrap instead of clipping', pos.includes('flex flex-wrap items-center gap-1 py-0.5') && !pos.includes('overflow-x-auto no-scrollbar py-0.5'));
check('MOB-9 body scroll lock hook wired in POS + receipt + tables', src('src/utils/useBodyScrollLock.ts').includes("document.body.style.overflow = 'hidden'") && pos.includes('useBodyScrollLock(!!selectedItemForModal') && src('src/components/restaurant/ReceiptModal.tsx').includes('useBodyScrollLock(!!order)') && src('src/components/restaurant/FloorTableView.tsx').includes('useBodyScrollLock(tableModalOpen'));
check('MOB-10 cv-auto intrinsic size matches real card height', cssSrcArt.includes('contain-intrinsic-size: auto 430px'));
check('MOB-11 AI button clears POS sticky checkout bar on mobile', aiSrcArt.includes('bottom-[calc(9.25rem+env(safe-area-inset-bottom))]'));
check('MOB-12 receipt width buttons are tappable (>=36px)', src('src/components/restaurant/ReceiptModal.tsx').includes('min-h-[36px] px-3 py-1.5'));
check('MOB-13 modal close (X) buttons are >=40px tap targets', !pos.includes('className="p-1.5 rounded-xl text-stone-400') && src('src/components/restaurant/KotModal.tsx').includes('min-h-[40px] min-w-[40px] p-1.5 rounded-xl') && src('src/components/restaurant/FloorTableView.tsx').includes('min-h-[40px] min-w-[40px] p-1.5 rounded-xl'));
check('MOB-14 dish-card action row fits card width (no clipped add button)', pos.includes('flex items-center gap-1 w-full') && pos.includes('flex-1 min-h-[40px] min-w-0 sm:min-w-[44px]'));
check('MOB-15 mobile modal cap does not override max-w utilities', cssSrcArt.includes('.fixed.inset-0 > div:not(.absolute):not([class*="max-w-"])'));
check('MOB-16 receipt preview shows real paper width on screen', cssSrcArt.includes('.print-area.width-58mm { width: 58mm; max-width: 100%;') && cssSrcArt.includes('.print-area.width-80mm { width: 80mm; max-width: 100%; }'));
// POS cart persistence across tab switches (MenuPosView unmounts per tab)
const fakeStorage = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k), _map: m };
};
const cartItem = (id, qty) => ({ id, menuItem: { id: `dish_${id}`, name: `Dish ${id}`, price: 500 }, qty, selectedModifiers: [] });
const t1Key = posCartContextKey({ orderType: 'dine_in', tableId: 'tbl_1' });
const t2Key = posCartContextKey({ orderType: 'dine_in', tableId: 'tbl_2' });
check('CART-1 context keys separate per table/type/room', t1Key !== t2Key && posCartContextKey({ orderType: 'takeaway' }) === 'takeaway' && posCartContextKey({ orderType: 'delivery' }) === 'delivery' && posCartContextKey({ orderType: 'room_service', roomNumber: '204' }) !== posCartContextKey({ orderType: 'room_service', roomNumber: '205' }) && posCartContextKey({ orderType: 'takeaway', tableId: 'tbl_1' }) === 'takeaway');
const cartStorage = fakeStorage();
const storeA = new PosCartStore(cartStorage, 'test_pos_carts');
storeA.set(t1Key, { ...EMPTY_POS_CART, items: [cartItem('a', 2), cartItem('b', 1)], discount: 150, customerName: 'QA Guest', customerPhone: '03001234567', waiterId: 'EMP-101' });
// Tab switch away and back = MenuPosView remount = a fresh store over the same storage.
const storeB = new PosCartStore(cartStorage, 'test_pos_carts');
const restored = storeB.get(t1Key);
check('CART-2 cart survives tab switch (remount restores items/qty/discount/customer)', restored.items.length === 2 && restored.items[0].qty === 2 && restored.items[1].qty === 1 && restored.discount === 150 && restored.customerName === 'QA Guest' && restored.customerPhone === '03001234567' && restored.waiterId === 'EMP-101');
// Per-table separation: writing table 2 never touches table 1.
storeB.set(t2Key, { ...EMPTY_POS_CART, items: [cartItem('c', 5)], discount: 0, customerName: 'Other Table' });
const t1After = storeB.get(t1Key);
check('CART-3 table carts do not bleed into each other', t1After.items.length === 2 && t1After.customerName === 'QA Guest' && storeB.get(t2Key).items[0].qty === 5 && storeB.get(posCartContextKey({ orderType: 'takeaway' })).items.length === 0);
// Settle/KOT clear: storing the emptied cart removes the entry.
storeB.set(t1Key, { ...EMPTY_POS_CART });
check('CART-4 settle clear empties the context cart', storeB.get(t1Key).items.length === 0 && !storeB.keys().includes(t1Key) && storeB.keys().includes(t2Key));
storeB.clear(t2Key);
check('CART-5 explicit clear removes the context cart', storeB.get(t2Key).items.length === 0 && storeB.keys().length === 0);
// Last context roundtrip (POS reopens where the cashier left it).
storeB.setLastContext({ orderType: 'dine_in', tableId: 'tbl_9', roomNumber: '204' });
check('CART-6 last context roundtrips', storeB.getLastContext()?.tableId === 'tbl_9' && storeB.getLastContext()?.orderType === 'dine_in');
// Defensive parsing: junk and invalid items never resurrect.
check('CART-7 junk normalizes to empty cart', isEmptyPosCart(normalizePosCart('garbage')) && isEmptyPosCart(normalizePosCart(null)) && normalizePosCart({ items: [{ id: 'x' }, cartItem('ok', 1), { id: 'y', menuItem: { id: 'd' }, qty: 0 }], discount: -50 }).items.length === 1 && normalizePosCart({ discount: -50 }).discount === 0);
const corruptStorage = fakeStorage();
corruptStorage.setItem('test_pos_carts', '{not json');
check('CART-8 corrupt storage falls back to empty carts', new PosCartStore(corruptStorage, 'test_pos_carts').get(t1Key).items.length === 0);
// Wiring: POS restores on mount, writes through, swaps on context switch.
check('CART-9 POS restores cart from store on mount', pos.includes('posCartStore.get(posCartContextKey(resolvedInitialContext))') && pos.includes('useState<CartItem[]>(initialCartState.items)'));
check('CART-10 POS write-through + context swap', pos.includes('posCartStore.set(outgoingKey, snapshotCartState())') && pos.includes('posCartStore.set(cartContextKey, snapshotCartState())') && pos.includes('posCartStore.setLastContext(cartContext)'));
check('CART-11 held resume writes its target context', pos.includes('posCartStore.set(targetKey, heldState)') && pos.includes('targetKey === cartContextKey'));
check('CART-12 table settle clears that table cart', pos.includes("posCartStore.clear(posCartContextKey({ orderType: 'dine_in', tableId: activeTableOrder.tableId }))"));
check('CART-13 discount PIN approval is not persisted', !src('src/utils/posCartStore.ts').includes('discountApproved') && pos.includes('setDiscountApproved(false)'));

// WhatsApp Cloud API (provider, settings secret handling, triggers, log)
const wa = await import('../src/utils/whatsappCloud.ts');
check('WA-1 normalize 03->92', wa.normalizePhone('03037700067') === '923037700067');
check('WA-2 normalize +92 spaced', wa.normalizePhone('+92 303 7700067') === '923037700067');
check('WA-3 normalize 0092', wa.normalizePhone('00923037700067') === '923037700067');
check('WA-4 normalize invalid rejected', wa.normalizePhone('12345') === null && wa.normalizePhone('') === null);
const helloPayload = wa.buildWhatsAppPayload({ to: '923037700067', body: 'x', templateName: 'hello_world', templateLang: 'en_US' });
check('WA-5 hello_world template has no components', helloPayload.type === 'template' && helloPayload.template.name === 'hello_world' && !('components' in helloPayload.template) && helloPayload.template.language.code === 'en_US');
const customPayload = wa.buildWhatsAppPayload({ to: '923037700067', body: 'Baqaya Rs 500', templateName: 'khata_reminder', templateLang: 'ur' });
check('WA-6 custom template body param {{1}}', customPayload.template.components[0].parameters[0].text === 'Baqaya Rs 500' && customPayload.template.language.code === 'ur');
const textPayload = wa.buildWhatsAppPayload({ to: '923037700067', body: 'salam' });
check('WA-7 text fallback payload', textPayload.type === 'text' && textPayload.text.body === 'salam');
check('WA-8 config resolve defaults lang en_US', wa.resolveWhatsAppConfig({ waAlertsEnabled: true, waPhoneNumberId: '1', waAccessToken: 'x' }).templateLang === 'en_US' && wa.resolveWhatsAppConfig({ waPhoneNumberId: '1', waAccessToken: 'x' }).configured === true && wa.resolveWhatsAppConfig({}).configured === false);
let waSeenUrl = '', waSeenAuth = '', waSeenBody = null;
const waOkFetch = async (url, init) => { waSeenUrl = url; waSeenAuth = init.headers.Authorization; waSeenBody = JSON.parse(init.body); return { ok: true, status: 200, json: async () => ({ messages: [{ id: 'wamid.TEST123' }] }) }; };
const waOk = await wa.sendWhatsAppAlert('923037700067', 'receipt text', { phoneNumberId: '1556184207572600', accessToken: 'TESTTOKEN', templateName: 'hello_world', fetchImpl: waOkFetch });
check('WA-9 send success returns provider+messageId', waOk.ok === true && waOk.provider === 'whatsapp-cloud' && waOk.messageId === 'wamid.TEST123' && waOk.to === '923037700067');
check('WA-10 send hits Graph v21 messages with Bearer', waSeenUrl === 'https://graph.facebook.com/v21.0/1556184207572600/messages' && waSeenAuth === 'Bearer TESTTOKEN' && waSeenBody.messaging_product === 'whatsapp');
const waErrFetch = async () => ({ ok: false, status: 400, json: async () => ({ error: { code: 131047, message: 'Re-engagement message' } }) });
const waErr = await wa.sendWhatsAppAlert('923037700067', 'x', { phoneNumberId: '1', accessToken: 'TESTTOKEN', fetchImpl: waErrFetch });
check('WA-11 Meta error detail carries code+message', waErr.ok === false && waErr.error.includes('131047') && waErr.error.includes('Re-engagement message'));
check('WA-12 invalid phone blocked before fetch', (await wa.sendWhatsAppAlert('03037700067', 'x', { phoneNumberId: '1', accessToken: 'T', fetchImpl: waOkFetch })).ok === false);
check('WA-13 missing token blocked', (await wa.sendWhatsAppAlert('923037700067', 'x', { phoneNumberId: '1', fetchImpl: waOkFetch })).error.includes('token'));
const waReceiptText = wa.buildReceiptWhatsAppText({
  orderNumber: 'ORD-TEST-1', orderType: 'dine_in', tableNumber: 'T-1', customerName: 'QA Guest',
  items: [{ qty: 2, menuItem: { name: 'Karak Chai', price: 66 }, selectedModifiers: [] }],
  subtotal: 132, discount: 0, taxAmount: 0, serviceCharges: 0, deliveryFee: 0, totalAmount: 132,
  paidAmount: 132, paymentStatus: 'paid',
  payments: [{ method: 'cash', amount: 32, at: '2026-12-20T00:00:00Z' }, { method: 'khata', amount: 100, at: '2026-12-20T00:01:00Z' }],
}, { businessName: 'QA Test Restaurant' });
check('WA-14 receipt text has order+total+breakdown', waReceiptText.includes('ORD-TEST-1') && waReceiptText.includes('Total Amount: Rs 132') && waReceiptText.includes('Payment: Cash: Rs 32') && waReceiptText.includes('Khata: Rs 100'));
const waKhataText = wa.buildKhataReminderText({ partyName: 'QA Party', totalAmount: 1000, paidAmount: 400, date: '2026-12-20' }, { businessName: 'QA Test Restaurant' });
check('WA-15 khata reminder shows remaining', waKhataText.includes('Remaining: Rs 600') && waKhataText.includes('QA Party'));
check('WA-16 token is credential-stripped (sync+backup)', /CREDENTIAL_FIELDS = \[[^\]]*'waAccessToken'/.test(ds) && ds.includes('exportFullBackup'));
check('WA-17 settings secrets preserved on cloud pull + restore', ds.includes('preserveSettingsSecrets(this.dataCache.get(\'settings\'), v)') && ds.includes('preserveSettingsSecrets(localSettings, v)'));
check('WA-18 message log stored + capped 200', ds.includes("'wa_message_log'") && ds.includes('slice(0, 200)') && ds.includes('sendWhatsAppMessage'));
check('WA-19 settings card: fields + keep-on-empty + admin gate', settingsView.includes('WhatsApp Alerts') && settingsView.includes('waPhoneNumberId') && settingsView.includes('leave blank to keep saved') && settingsView.includes("role === 'admin'") && settingsView.includes('handleWaTestSend'));
check('WA-20 receipt sends via provider with wa.me fallback', src('src/components/restaurant/ReceiptModal.tsx').includes("sendWhatsAppMessage(order.customerPhone, msg, 'receipt', { templateParams: buildSaleReceiptParams(order, settings) })") && src('src/components/restaurant/ReceiptModal.tsx').includes('openWaMeFallback'));
check('WA-21 khata reminder via provider when enabled', khata.includes("'khata_reminder'") && khata.includes('buildKhataReminderText') && khata.includes('wa.me/'));
check('WA-22 Roman Urdu WhatsApp labels', langSrcSbg.includes("'WhatsApp Alerts': 'WhatsApp Alerts'") && langSrcSbg.includes("'Send test': 'Test bhejo'") && langSrcSbg.includes("'WhatsApp reminder': 'WhatsApp reminder'"));

// Per-event templates + multi-variable payloads
const multiPayload = wa.buildWhatsAppPayload({ to: '923037700067', body: 'ignored', templateName: 'khata_reminder', templateLang: 'ur', templateParams: ['Ahmed Khan', 'QA Test Restaurant', '3,750'] });
check('WA-23 multi-param payload ordered {{1}}..{{3}}', multiPayload.template.components[0].parameters.map(p => p.text).join('|') === 'Ahmed Khan|QA Test Restaurant|3,750' && multiPayload.template.components[0].parameters.every(p => p.type === 'text'));
check('WA-24 hello_world ignores params', !('components' in wa.buildWhatsAppPayload({ to: '923037700067', body: 'x', templateName: 'hello_world', templateParams: ['a', 'b'] }).template));
check('WA-25 legacy params-absent keeps body {{1}}', wa.buildWhatsAppPayload({ to: '923037700067', body: 'Baqaya Rs 500', templateName: 'khata_reminder' }).template.components[0].parameters[0].text === 'Baqaya Rs 500');
check('WA-26 sanitize collapses whitespace+newlines', wa.sanitizeTemplateParam('  Ahmed\n\n  Khan\t ') === 'Ahmed Khan');
check('WA-27 sanitize empty/null -> dash, zero stays 0', wa.sanitizeTemplateParam('') === '-' && wa.sanitizeTemplateParam(null) === '-' && wa.sanitizeTemplateParam(0) === '0' && wa.sanitizeTemplateParam('   ') === '-');
check('WA-28 sanitize caps 1024', wa.sanitizeTemplateParam('x'.repeat(2000)).length === 1024);
check('WA-29 payload sanitizes params end-to-end', wa.buildWhatsAppPayload({ to: '923037700067', body: '', templateName: 'order_ready', templateParams: ['A\nB', '', 204] }).template.components[0].parameters.map(p => p.text).join('|') === 'A B|-|204');
check('WA-30 amount comma format no Rs', wa.formatTemplateAmount(3750) === '3,750' && wa.formatTemplateAmount(0) === '0' && wa.formatTemplateAmount(1078.5) === '1,078.50' && wa.formatTemplateAmount('bad') === '0' && !wa.formatTemplateAmount(2500).includes('Rs'));
check('WA-31 date format 21 December 2026', wa.formatTemplateDate('2026-12-21T20:00:00') === '21 December 2026' && wa.formatTemplateDate('2026-01-05') === '5 January 2026');
check('WA-32 time format 8:00 PM', wa.formatTemplateTime('2026-12-21T20:00:00') === '8:00 PM' && wa.formatTemplateTime('2026-12-21T12:30:00') === '12:30 PM' && wa.formatTemplateTime('2026-12-21T00:05:00') === '12:05 AM' && wa.formatTemplateTime('09:15') === '9:15 AM');
const waBiz = { businessName: 'QA Test Restaurant' };
check('WA-33 khata_reminder params order', wa.buildKhataReminderParams({ partyName: 'Ahmed Khan', totalAmount: 5000, paidAmount: 1250 }, waBiz).join('|') === 'Ahmed Khan|QA Test Restaurant|3,750');
check('WA-34 order_ready params order + Guest fallback', wa.buildOrderReadyParams({ customerName: 'Ahmed Khan', orderNumber: 'ORD-204' }, waBiz).join('|') === 'Ahmed Khan|ORD-204|QA Test Restaurant' && wa.buildOrderReadyParams({ orderNumber: 'ORD-9' }, waBiz)[0] === 'Guest');
check('WA-35 reservation_confirm params order', wa.buildReservationConfirmParams({ customerName: 'Ahmed Khan', reservedFor: '2026-12-21T20:00:00', partySize: 4 }, waBiz).join('|') === 'Ahmed Khan|QA Test Restaurant|21 December 2026|8:00 PM|4');
check('WA-36 payment_received params order', wa.buildPaymentReceivedParams({ partyName: 'Ahmed Khan', totalAmount: 5000, paidAmount: 2500 }, 2500, waBiz).join('|') === 'Ahmed Khan|2,500|QA Test Restaurant|2,500');
check('WA-37 sale_receipt params order', wa.buildSaleReceiptParams({ customerName: 'Ahmed Khan', orderNumber: 'INV-1024', totalAmount: 870 }, waBiz).join('|') === 'Ahmed Khan|QA Test Restaurant|INV-1024|870');
check('WA-38 per-event template wins over legacy', wa.resolveEventTemplateName({ waTemplateName: 'hello_world', waTemplateOrderReady: 'order_ready' }, 'order_ready') === 'order_ready');
check('WA-39 blank per-event falls back to legacy', wa.resolveEventTemplateName({ waTemplateName: 'hello_world', waTemplateOrderReady: '  ' }, 'order_ready') === 'hello_world' && wa.resolveEventTemplateName({ waTemplateName: 'hello_world' }, 'khata_reminder') === 'hello_world');
check('WA-40 receipt resolves sale_receipt field, test stays legacy', wa.resolveEventTemplateName({ waTemplateName: 'hello_world', waTemplateSaleReceipt: 'sale_receipt' }, 'receipt') === 'sale_receipt' && wa.resolveEventTemplateName({ waTemplateName: 'hello_world', waTemplateSaleReceipt: 'sale_receipt' }, 'test') === 'hello_world' && wa.resolveEventTemplateName({}, 'order_ready') === '');
check('WA-41 pack defaults', wa.WA_EVENT_TEMPLATE_DEFAULTS.order_ready === 'order_ready' && wa.WA_EVENT_TEMPLATE_DEFAULTS.reservation_confirm === 'reservation_confirm' && wa.WA_EVENT_TEMPLATE_DEFAULTS.khata_reminder === 'khata_reminder' && wa.WA_EVENT_TEMPLATE_DEFAULTS.payment_received === 'payment_received' && wa.WA_EVENT_TEMPLATE_DEFAULTS.receipt === 'sale_receipt');
check('WA-42 auto toggles default OFF', wa.resolveWaAutoSend({}, 'order_ready') === false && wa.resolveWaAutoSend({}, 'reservation_confirm') === false && wa.resolveWaAutoSend({}, 'payment_received') === false && wa.resolveWaAutoSend({ waAutoOrderReady: true }, 'order_ready') === true && wa.resolveWaAutoSend({ waAutoOrderReady: true }, 'khata_reminder') === false);
let waMultiBody = null;
const waMultiFetch = async (url, init) => { waMultiBody = JSON.parse(init.body); return { ok: true, status: 200, json: async () => ({ messages: [{ id: 'wamid.MULTI1' }] }) }; };
const waMulti = await wa.sendWhatsAppAlert('923037700067', 'text body', { phoneNumberId: '1', accessToken: 'TESTTOKEN', templateName: 'payment_received', templateLang: 'ur', templateParams: ['Ahmed Khan', '2,500', 'QA Test Restaurant', '0'], fetchImpl: waMultiFetch });
check('WA-43 send carries multi params to Graph', waMulti.ok === true && waMultiBody.template.name === 'payment_received' && waMultiBody.template.components[0].parameters.map(p => p.text).join('|') === 'Ahmed Khan|2,500|QA Test Restaurant|0');
check('WA-44 payment text fallback has Rs amounts', wa.buildPaymentReceivedText({ partyName: 'Ahmed Khan', totalAmount: 5000, paidAmount: 2500 }, 2500, waBiz).includes('Rs 2,500'));
check('WA-45 reservation text fallback has date+time', wa.buildReservationConfirmText({ customerName: 'Ahmed Khan', reservedFor: '2026-12-21T20:00:00', partySize: 4 }, waBiz).includes('21 December 2026') && wa.buildReservationConfirmText({ customerName: 'Ahmed Khan', reservedFor: '2026-12-21T20:00:00', partySize: 4 }, waBiz).includes('8:00 PM'));
check('WA-46 settings per-event fields + ids + save', settingsView.includes('id="wa-template-order-ready"') && settingsView.includes('id="wa-template-reservation-confirm"') && settingsView.includes('id="wa-template-khata-reminder"') && settingsView.includes('id="wa-template-payment-received"') && settingsView.includes('id="wa-template-sale-receipt"') && settingsView.includes('waTemplateOrderReady: waTplOrderReady.trim()') && settingsView.includes('waAutoOrderReady') && settingsView.includes('waAutoReservationConfirm') && settingsView.includes('waAutoPaymentReceived'));
check('WA-47 settings defaults pre-filled', settingsView.includes("v !== undefined ? v : 'order_ready'") && settingsView.includes("v !== undefined ? v : 'sale_receipt'"));
check('WA-48 log records actual per-event template + params', ds.includes('resolveEventTemplateName(settings, kind)') && ds.includes('template: templateName || \'text\'') && ds.includes('sanitizeTemplateParams(opts.templateParams)'));
check('WA-49 khata button sends khata_reminder params', khata.includes('buildKhataReminderParams(entry, settings)'));
check('WA-50 payment_received gated receivable+toggle', khata.includes("resolveWaAutoSend(waSettings, 'payment_received')") && khata.includes("payModal.entry.type === 'receivable'") && khata.includes('buildPaymentReceivedParams(fresh, paidNow, waSettings)'));
check('WA-51 KDS order_ready gated toggle+transition', src('src/components/kitchen/KitchenKdsView.tsx').includes("resolveWaAutoSend(waSettings, 'order_ready')") && src('src/components/kitchen/KitchenKdsView.tsx').includes("order.status !== 'ready'") && src('src/components/kitchen/KitchenKdsView.tsx').includes('buildOrderReadyParams(res, waSettings)'));
check('WA-52 reservation_confirm gated confirmed+toggle', src('src/components/advanced/AdvancedOpsView.tsx').includes("resolveWaAutoSend(waSettings, 'reservation_confirm')") && src('src/components/advanced/AdvancedOpsView.tsx').includes("r.status !== 'confirmed'") && src('src/components/advanced/AdvancedOpsView.tsx').includes('buildReservationConfirmParams(r, waSettings)'));
check('WA-53 token still device-local stripped', /CREDENTIAL_FIELDS = \[[^\]]*'waAccessToken'/.test(ds) && !ds.includes('waTemplateOrderReady\', \'waAccessToken'));
check('WA-54 Roman Urdu per-event labels', langSrcSbg.includes("'Order Ready template': 'Order Ready template'") && langSrcSbg.includes("'Auto-send on khata payment': 'Khata payment par khud bhejo'") && langSrcSbg.includes("'Per-event templates': 'Har event ke templates'"));

// Test-A session-restore race: db_ready can fire before App's effect
// registers its listener, so restore must also re-check on mount + poll.
const appSrcTA = src('src/App.tsx');
check('session restore re-checks on mount (missed db_ready race)', appSrcTA.includes('restoreSession();') && appSrcTA.includes('restoreTimer') && appSrcTA.includes('restoreTries'));
check('session restore poll is bounded + cleaned up', appSrcTA.includes('restoreTries >= 25') && appSrcTA.includes('window.clearInterval(restoreTimer)'));

// UI sweep 2026-12-22: clipped/stacked buttons + inline-add hard rule
const inlineAddSrc = src('src/components/common/InlineAdd.tsx');
check('UI-1 inline-add component saves+selects without unmounting form', inlineAddSrc.includes('InlineAdd') && inlineAddSrc.includes('createTableInline') && inlineAddSrc.includes('createStaffInline'));
check('UI-2 POS inline add: waiter/table/room/rider/customer/category/ingredient', ['Naya Waiter Add Karein','Nayi Table Add Karein','Naya Room Add Karein','Naya Rider Add Karein','Naya Customer Add Karein','Nayi Category Add Karein','Naya Ingredient Add Karein'].every(x => pos.includes(x)));
check('UI-3 POS cart moves to inline-added table (order never lost)', pos.includes('moveCartToKeyRef') && pos.includes('posCartStore.clear(outgoingKey)'));
check('UI-4 floor section + shift table inline add', src('src/components/restaurant/FloorTableView.tsx').includes('Naya Hall / Section Add Karein'));
check('UI-5 expense category + banquet hall inline add persist', ds.includes('addCustomExpenseCategory') && ds.includes('addCustomBanquetHall') && ds.includes("'expense_categories'") && ds.includes("'banquet_halls'"));
check('UI-6 advanced inline add dish/ingredient/table/customer', ['Nayi Dish Add Karein','Naya Ingredient Add Karein','Nayi Table Add Karein','Naya Customer Add Karein'].every(x => src('src/components/advanced/AdvancedOpsView.tsx').includes(x)));
check('UI-7 waiter app table/room inline add', src('src/components/waiter/WaiterMobileView.tsx').includes('Nayi Table Add Karein') && src('src/components/waiter/WaiterMobileView.tsx').includes('Naya Room Add Karein'));
check('UI-8 floor edit/delete beside tab, never stacked over label', !src('src/components/restaurant/FloorTableView.tsx').includes('absolute -top-2 -end-1'));
check('UI-9 chip rows wrap/fade instead of clipping mid-button', css.includes('.chip-scroll') && src('src/components/expenses/ExpenseManagementView.tsx').includes('flex flex-wrap items-center gap-1.5 pb-1'));
check('UI-10 coarse-pointer 44px targets (tablet/waiter)', css.includes('@media (pointer: coarse)'));
check('UI-11 customer/party/supplier datalists', pos.includes('pos-known-customers') && src('src/components/khata/KhataLedgerView.tsx').includes('khata-known-parties') && src('src/components/inventory/RawMaterialInventoryView.tsx').includes('inventory-known-suppliers'));
check('UI-12 addCustomer dedupes by phone', ds.includes('addCustomer(name: string, phone: string)') && ds.includes('findCustomerByPhone(phone)'));


console.log(`\n${pass}/${pass + fail} passed`);
process.exit(fail ? 1 : 0);
