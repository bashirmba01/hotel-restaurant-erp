import React, { useState } from 'react';
import { Check, Copy, KeyRound, ShieldAlert } from 'lucide-react';

/**
 * One-time Recovery Key display (2026-12-26 defect fix, mirrored from
 * Humraz). The backend stores only the key HASH, so a key can never be
 * shown again after this screen. Previously start-trial / password
 * reset discarded the returned recoveryKey and entered the app at
 * once, making later password reset impossible. This gate blocks
 * proceeding until the user confirms "Maine key save kar li hai".
 */
export function RecoveryKeyGate(props: {
  recoveryKey: string;
  heading?: string;
  proceedLabel: string;
  onProceed: () => void;
}) {
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(props.recoveryKey);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-3 text-start" data-testid="recovery-key-panel">
      <div className="flex items-center gap-2">
        <KeyRound size={20} className="text-[#f5c542] shrink-0" />
        <h2 className="text-lg font-extrabold text-emerald-50">{props.heading || 'Aap ki Recovery Key'}</h2>
      </div>
      <p className="flex items-start gap-2 rounded-xl bg-amber-500/15 px-3 py-2 text-sm font-bold text-amber-200">
        <ShieldAlert size={16} className="mt-0.5 shrink-0" />
        <span>Ye key mehfooz jagah likh lein — password bhoolne par yehi kaam ayegi. Ye key dobara nahi dikhegi.</span>
      </p>
      <div className="flex items-center gap-2 rounded-2xl border border-emerald-300/25 bg-black/30 px-3 py-3">
        <code
          data-testid="recovery-key-value"
          className="min-w-0 flex-1 break-all text-center font-mono text-lg font-extrabold tracking-wide text-[#f5c542] sm:text-xl"
        >
          {props.recoveryKey}
        </code>
        <button
          type="button"
          onClick={copy}
          data-testid="recovery-key-copy"
          className="flex min-h-[44px] shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-500/20 px-3 py-2 text-xs font-extrabold text-emerald-100 transition hover:bg-emerald-500/30"
        >
          {copied ? <Check size={15} /> : <Copy size={15} />}
          {copied ? 'Copy ho gayi' : 'Copy'}
        </button>
      </div>
      <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-xl bg-emerald-400/5 px-3 py-2 text-sm font-bold text-emerald-100">
        <input
          type="checkbox"
          data-testid="recovery-key-saved"
          checked={saved}
          onChange={(e) => setSaved(e.target.checked)}
          className="h-5 w-5 shrink-0 accent-emerald-500"
        />
        Maine key save kar li hai
      </label>
      <button
        type="button"
        disabled={!saved}
        data-testid="recovery-key-proceed"
        onClick={props.onProceed}
        className="w-full cursor-pointer rounded-xl bg-gradient-to-r from-amber-400 to-[#f5c542] px-4 py-3 text-sm font-black text-stone-950 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
      >
        {props.proceedLabel}
      </button>
      {!saved && (
        <p className="text-center text-xs font-bold text-emerald-200/70">
          Aage barhne ke liye pehle key save karke tick karein
        </p>
      )}
    </div>
  );
}

/** Full-screen wrapper for flows that must not continue past the key. */
export function RecoveryKeyGateOverlay(props: {
  recoveryKey: string;
  heading?: string;
  proceedLabel: string;
  onProceed: () => void;
}) {
  return (
    <div className="preserve-dark fixed inset-0 z-[200] flex items-center justify-center overflow-y-auto bg-slate-950/95 p-4">
      <div className="my-auto max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-emerald-500/35 bg-slate-900 p-6 shadow-2xl">
        <RecoveryKeyGate {...props} />
      </div>
    </div>
  );
}

export type RotateRecoveryKeyResult = { success: boolean; message: string; recoveryKey?: string };

/**
 * Settings card (admin only): the server keeps only the key hash, so
 * the existing key can never be re-displayed. Re-entering the account
 * username + password mints a NEW key (old one dies), shown once on
 * the gated panel above.
 */
export function RecoveryKeySettingsCard(props: {
  isAdmin: boolean;
  defaultUsername?: string;
  onRotate: (username: string, password: string) => Promise<RotateRecoveryKeyResult>;
}) {
  const [username, setUsername] = useState(props.defaultUsername || 'admin');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [newKey, setNewKey] = useState('');

  if (!props.isAdmin) return null;

  const rotate = async () => {
    if (!username.trim() || !password) {
      setMsg({ ok: false, text: 'Username aur password lazmi hai' });
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      const res = await props.onRotate(username.trim(), password);
      if (res.success && res.recoveryKey) {
        setNewKey(res.recoveryKey);
        setPassword('');
      } else {
        setMsg({ ok: false, text: res.message || 'Recovery Key nahi ban saki — username/password check karein' });
      }
    } catch {
      setMsg({ ok: false, text: 'Recovery Key nahi ban saki — username/password check karein' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3 rounded-2xl border border-emerald-500/30 bg-slate-900/90 p-5 text-start" data-testid="recovery-key-settings-card">
      <div className="flex items-center gap-2">
        <KeyRound size={18} className="text-[#f5c542] shrink-0" />
        <h3 className="text-sm font-black text-white">Recovery Key (Password Bhoolne Par)</h3>
      </div>
      <p className="text-xs leading-relaxed text-slate-300">
        Server par key ka sirf hash save hota hai, is liye maujooda key dobara nahi dikhayi ja sakti.
        Agar key gum ho gayi hai to apna username aur password dobara likh kar nayi key banayein — purani key khatam ho jayegi.
      </p>
      {newKey ? (
        <RecoveryKeyGate
          recoveryKey={newKey}
          heading="Aap ki Nayi Recovery Key"
          proceedLabel="Band Karein"
          onProceed={() => { setNewKey(''); setMsg({ ok: true, text: 'Nayi Recovery Key ban gayi hai — purani key ab kaam nahi karegi.' }); }}
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-300">Admin Username</label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 font-mono text-xs text-white outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-300">Admin Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 font-mono text-xs text-white outline-none focus:border-emerald-500"
              />
            </div>
          </div>
          <button
            type="button"
            onClick={rotate}
            disabled={busy}
            data-testid="recovery-key-rotate"
            className="cursor-pointer rounded-xl bg-gradient-to-r from-amber-400 to-[#f5c542] px-4 py-2.5 text-xs font-black text-stone-950 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? 'Ban rahi hai…' : 'Nayi Recovery Key Banayein'}
          </button>
        </>
      )}
      {msg && (
        <div className={`rounded-xl border p-2.5 text-xs font-bold ${msg.ok ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300' : 'border-rose-500/40 bg-rose-500/15 text-rose-300'}`}>
          {msg.text}
        </div>
      )}
    </div>
  );
}
