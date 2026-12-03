import React, { useState } from 'react';
import { Lock, KeyRound, RefreshCw, Rocket, CheckCircle2, AlertCircle, Globe, MessageCircle } from 'lucide-react';
import { getRestaurantTenantDomain, restaurantSaasService, RestaurantSaasCache } from '../../services/saasSubscriptionService';

interface Props {
  cache: RestaurantSaasCache | null;
  onUnlocked: () => void;
}

export const SaasSubscriptionLockScreen: React.FC<Props> = ({ cache, onUnlocked }) => {
  const domain = getRestaurantTenantDomain();
  const [keyInput, setKeyInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const isRevoked = Boolean(cache?.isRevoked || cache?.status === 'revoked');
  const canStartTrial = !isRevoked && (!cache || cache.status === 'unactivated');

  const handleCopyDomain = () => {
    navigator.clipboard?.writeText(domain).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleCheckStatus = async () => {
    setLoading(true);
    setStatusMsg(null);
    const res = await restaurantSaasService.syncSaasDomainStatus();
    setLoading(false);
    if (!restaurantSaasService.isPortalLocked()) {
      onUnlocked();
    } else if (!res.online) {
      setStatusMsg({ type: 'err', text: 'Cloud server unreachable. Check internet connection.' });
    } else {
      setStatusMsg({ type: 'err', text: 'Portal is still awaiting activation from MBA SoftHub Admin.' });
    }
  };

  const handleStartTrial = async () => {
    setLoading(true);
    setStatusMsg(null);
    const res = await restaurantSaasService.startTrial(cache?.clientName);
    setLoading(false);
    if (res.success) {
      setStatusMsg({ type: 'ok', text: res.message });
      onUnlocked();
    } else {
      setStatusMsg({ type: 'err', text: res.message });
    }
  };

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyInput.trim()) return;
    setLoading(true);
    setStatusMsg(null);
    const res = await restaurantSaasService.activateKey(keyInput.trim(), cache?.clientName);
    setLoading(false);
    if (res.success) {
      setStatusMsg({ type: 'ok', text: res.message });
      onUnlocked();
    } else {
      setStatusMsg({ type: 'err', text: res.message });
    }
  };

  return (
    <div className="preserve-dark min-h-screen bg-stone-950 text-stone-100 flex items-center justify-center p-4 font-['Outfit',sans-serif]">
      <div className="w-full max-w-lg rounded-3xl bg-stone-900 border border-amber-500/35 p-6 shadow-2xl space-y-5">
        <div className="flex items-start gap-3">
          <div className="h-12 w-12 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-400 flex items-center justify-center shrink-0">
            <Lock className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <span className="inline-block text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/30 mb-1">
              {isRevoked ? 'PORTAL REVOKED' : 'SUBSCRIPTION REQUIRED'}
            </span>
            <h1 className="text-lg font-black text-white truncate">
              {cache?.clientName || 'DineFlow & GrandStay Cloud'}
            </h1>
            <p className="text-xs text-stone-400 truncate">
              {domain} • MBA SoftHub Restaurant &amp; Hotel SaaS
            </p>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-stone-950/90 border border-stone-800 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px] text-stone-400">Portal Domain</div>
            <div className="text-xs font-mono font-bold text-amber-300 flex items-center gap-1.5 truncate">
              <Globe className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{domain}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={handleCopyDomain}
            className="px-3 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-xs font-bold text-stone-200 border border-stone-700 cursor-pointer shrink-0"
          >
            {copied ? 'Copied!' : 'Copy Domain'}
          </button>
        </div>

        {canStartTrial && (
          <div className="p-4 rounded-2xl bg-emerald-950/30 border border-emerald-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-xs font-black text-emerald-300">7-Day Free Web Trial</div>
              <div className="text-[11px] text-stone-300">Try complete POS, Kitchen KDS, Tables &amp; Hotel Rooms free for 7 days.</div>
            </div>
            <button
              type="button"
              onClick={handleStartTrial}
              disabled={loading}
              className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
            >
              <Rocket className="w-3.5 h-3.5" /> Start 7-Day Trial
            </button>
          </div>
        )}

        <form onSubmit={handleActivate} className="space-y-2.5">
          <label className="block text-xs font-bold text-stone-300 flex items-center gap-1.5">
            <KeyRound className="w-3.5 h-3.5 text-amber-400" /> Enter Cloud SaaS Key
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              placeholder="MBA-SAAS-RES-..."
              className="flex-1 min-w-0 bg-stone-950 border border-stone-700 rounded-xl px-3 py-2.5 text-xs font-mono text-white outline-none focus:border-amber-500"
            />
            <button
              type="submit"
              disabled={loading || !keyInput.trim()}
              className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-stone-950 font-black text-xs cursor-pointer shrink-0"
            >
              Activate
            </button>
          </div>
        </form>

        {statusMsg && (
          <div
            className={`p-3 rounded-xl border text-xs font-semibold flex items-start gap-2 ${
              statusMsg.type === 'ok'
                ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-300'
                : 'bg-rose-950/50 border-rose-500/40 text-rose-300'
            }`}
          >
            {statusMsg.type === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
            <span>{statusMsg.text}</span>
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-2 pt-1">
          <a
            href={`https://wa.me/923037700067?text=${encodeURIComponent(`Assalam-o-Alaikum, please activate Restaurant SaaS Portal: ${domain}`)}`}
            target="_blank"
            rel="noreferrer"
            className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-2"
          >
            <MessageCircle className="w-4 h-4" /> Activate via WhatsApp
          </a>
          <button
            type="button"
            onClick={handleCheckStatus}
            disabled={loading}
            className="py-2.5 px-4 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 font-bold text-xs flex items-center justify-center gap-1.5 border border-stone-700 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Check Status
          </button>
        </div>
      </div>
    </div>
  );
};
