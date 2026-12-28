// 2026-12-28 key/domain UX defect: correct license key on the wrong
// domain read as "key ghalat hai". License keys resolve their shop and
// make the domain optional; recovery keys keep a mandatory domain;
// login omits the domain until the server asks (needsDomain).
// Run: node tests/key-domain-ux.test.mjs
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
let passed = 0;
const failures = [];
const check = (name, cond) => { if (cond) passed += 1; else failures.push(name); };

const svc = read('src/services/saasSubscriptionService.ts');
check('svc: resolve-key endpoint', svc.includes('/api/saas/resolve-key'));
check('svc: classify license/recovery', svc.includes("k.startsWith('MBA-SAAS-')") && svc.includes("k.startsWith('MBA-REC-')"));
check('svc: activate follows auto-detected domain', svc.includes('setRestaurantTenantDomain(activatedDomain)'));
check('svc: recovery needsDomain roman urdu', svc.includes('Recovery Key ke liye apni shop ka domain lazmi likhein'));
check('svc: license verify omits domain', svc.includes('...(domain ? { domain } : {})'));
check('svc: no english generic key errors', !/Invalid Recovery Key|Key rejected by server|Domain Mismatch|Invalid SaaS/.test(svc));

const lock = read('src/components/auth/SaasSubscriptionLockScreen.tsx');
check('lock: shop confirm before activate', lock.includes('Shop mil gayi:') && lock.includes('Aage barhein?'));
check('lock: resolve before activate', lock.includes('resolveKey(keyInput.trim())'));
check('lock: domain optional hint', lock.includes('domain likhne ki zaroorat nahi'));

const login = read('src/components/auth/RestaurantLoginView.tsx');
check('login: recovery shop confirm', login.includes('Shop mil gayi:') && login.includes('recovery-resolved-shop'));
check('login: recovery domain mandatory field', login.includes('Shop ka Domain (lazmi)'));
check('login: needsDomain reveals domain field', login.includes('cloudNeedsDomain') && login.includes('setShowLoginDomain(true)'));
check('login: domain omitted in cloud mode', login.includes("isRestaurantCloudSaasMode() ? '' : getRestaurantTenantDomain()"));
check('login: productCode sent', login.includes("productCode: 'RES'"));
check('login: server roman urdu message shown', login.includes('cloudMessage'));
check('login: auto-detected domain followed', login.includes('setRestaurantTenantDomain(detectedDomain)'));

console.log(`key-domain-ux: ${passed} passed, ${failures.length} failed`);
if (failures.length) { console.error(failures.join('\n')); process.exit(1); }
