// Round-7 acceptance suite (19 checks). Run: node scripts/acceptance.mjs
import { readFileSync } from 'node:fs';
import { computeBill, clampDiscount, computeSubtotal } from '../src/utils/billing.ts';
import { formatMoney } from '../src/utils/money.ts';
import { validateLogoFile, computeDownscale, clampLogoScale, logoHeightPx, logoMaxWidthPx } from '../src/utils/logoImage.ts';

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
check('khata cells padded', khata.includes('pb-2 px-2') && khata.includes('py-2.5 px-3">{proofThumbs'));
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
check('receipt logo applies scale', src('src/components/restaurant/ReceiptModal.tsx').includes('logoHeightPx(48, settings.logoScale)'));
check('KOT logo applies scale', src('src/components/restaurant/KotModal.tsx').includes('logoHeightPx(36, settings.logoScale)'));
check('sidebar logo applies scale', src('src/components/layout/Sidebar.tsx').includes('logoHeightPx(40, settings.logoScale)'));
check('logoScale in settings type', src('src/types/index.ts').includes('logoScale?: number'));

console.log(`\n${pass}/${pass + fail} passed`);
process.exit(fail ? 1 : 0);
