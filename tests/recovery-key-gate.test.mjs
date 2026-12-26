// 2026-12-26 recovery-key gate regression — source assertions.
// Run: node tests/recovery-key-gate.test.mjs
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
let passed = 0;
const failures = [];
const check = (name, cond) => { if (cond) passed += 1; else failures.push(name); };

const gate = read('src/components/auth/RecoveryKeyGate.tsx');
check('gate: checkbox testid', gate.includes('data-testid="recovery-key-saved"'));
check('gate: proceed disabled until saved', gate.includes('disabled={!saved}'));
check('gate: roman urdu confirm', gate.includes('Maine key save kar li hai'));
check('gate: never re-shown warning', gate.includes('Ye key dobara nahi dikhegi'));
check('gate: settings rotate button', gate.includes('Nayi Recovery Key Banayein'));

const svc = read('src/services/saasSubscriptionService.ts');
check('trial: returns recoveryKey', svc.includes('recoveryKey: data.recoveryKey || undefined'));
check('trial: defers unlock sync', svc.includes('this.recoveryGatePending = true'));
check('sync: blocked while gate pending', svc.includes('if (this.recoveryGatePending) return { online: true, updated: false }'));
check('rotate: endpoint called', svc.includes('/api/saas/rotate-recovery-key'));
check('reset: rotated key returned', svc.includes('recoveryKey: data.recoveryKey || undefined'));

const lock = read('src/components/auth/SaasSubscriptionLockScreen.tsx');
check('lock: gate before unlock', lock.includes('setPendingRecoveryKey(res.recoveryKey)'));
check('lock: proceed clears gate', lock.includes('clearRecoveryGate()'));

const login = read('src/components/auth/RestaurantLoginView.tsx');
check('login: reset gate', login.includes('up.recoveryKey') && login.includes('pendingRecoveryKey'));

const settings = read('src/components/settings/RestaurantSettingsView.tsx');
check('settings: card admin-only', settings.includes('RecoveryKeySettingsCard') && settings.includes("role === 'admin'"));
check('settings: rotate via service', settings.includes('rotateRecoveryKey(u, p)'));

console.log(`recovery-key-gate: ${passed} passed, ${failures.length} failed`);
if (failures.length) { console.error(failures.join('\n')); process.exit(1); }
