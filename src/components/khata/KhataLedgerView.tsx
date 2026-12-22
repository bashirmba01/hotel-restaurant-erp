import React, { useState, useEffect, useMemo } from 'react';
import { dataService } from '../../services/dataService';
import { KhataTransaction, Employee, BanquetBooking, HotelGuest, RestaurantOrder } from '../../types';
import { useLanguage } from '../../context/LanguageContext';
import { formatMoney } from '../../utils/money';
import { BookOpen, Plus, CheckCircle2, Bike, Building2, Sparkles, ArrowUpRight, ArrowDownLeft, X, Paperclip, MessageCircle } from 'lucide-react';
import { buildKhataReminderParams, buildKhataReminderText, buildPaymentReceivedParams, buildPaymentReceivedText, resolveWaAutoSend, resolveWhatsAppConfig } from '../../utils/whatsappCloud';

// Ageing buckets from entry/due date (local days): 0-7 / 8-30 / 31-60 / 60+ din.
const ageingOf = (dateStr: string): { days: number; bucket: '0-7' | '8-30' | '31-60' | '60plus' } => {
  const d = new Date(`${String(dateStr || '').slice(0, 10)}T00:00:00`);
  const days = Number.isNaN(d.getTime()) ? 0 : Math.max(0, Math.floor((Date.now() - d.getTime()) / 86400000));
  return { days, bucket: days <= 7 ? '0-7' : days <= 30 ? '8-30' : days <= 60 ? '31-60' : '60plus' };
};

const AGEING_STYLE: Record<string, string> = {
  '0-7': 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/40',
  '8-30': 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/40',
  '31-60': 'bg-orange-100 text-orange-800 border-orange-300 dark:bg-orange-500/15 dark:text-orange-300 dark:border-orange-500/40',
  '60plus': 'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/40',
};

// Downscale a proof photo so tenant storage + cloud sync stay light.
const downscaleProof = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const maxSide = 1200;
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) { reject(new Error('canvas')); return; }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', 0.8));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image')); };
    img.src = url;
  });

export const KhataLedgerView: React.FC<{ initialSubTab?: 'receivables' | 'payables' | 'riders' }> = ({ initialSubTab }) => {
  const { isEn, t } = useLanguage();
  const settings = dataService.getSettings();

  const [entries, setEntries] = useState<KhataTransaction[]>(() => dataService.getKhataTransactions());
  const [banquets, setBanquets] = useState<BanquetBooking[]>(() => dataService.getBanquetBookings());
  const [guests, setGuests] = useState<HotelGuest[]>(() => dataService.getGuests());
  const [orders, setOrders] = useState<RestaurantOrder[]>(() => dataService.getOrders());
  const [employees, setEmployees] = useState<Employee[]>(() => dataService.getEmployees());
  const [subTab, setSubTab] = useState<'receivables' | 'payables' | 'riders'>(initialSubTab || 'receivables');

  useEffect(() => {
    if (initialSubTab) setSubTab(initialSubTab);
  }, [initialSubTab]);

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newEntry, setNewEntry] = useState<{
    type: 'receivable' | 'payable';
    partyName: string;
    phone: string;
    description: string;
    totalAmount: number;
  }>({
    type: 'receivable',
    partyName: '',
    phone: '',
    description: '',
    totalAmount: 0,
  });

  const [payModal, setPayModal] = useState<{ entry: KhataTransaction; amount: number; method: 'cash' | 'card' | 'online'; proof?: { name: string; dataUrl: string }; proofError?: string } | null>(null);
  const [waMsg, setWaMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [waSendingId, setWaSendingId] = useState<string | null>(null);
  const [entryProof, setEntryProof] = useState<{ name: string; dataUrl: string } | undefined>(undefined);
  const [entryProofError, setEntryProofError] = useState<string | undefined>(undefined);

  const reloadAll = () => {
    setEntries(dataService.getKhataTransactions());
    setBanquets(dataService.getBanquetBookings());
    setGuests(dataService.getGuests());
    setOrders(dataService.getOrders());
    setEmployees(dataService.getEmployees());
  };

  useEffect(() => {
    window.addEventListener('restaurant_db_ready', reloadAll);
    window.addEventListener('restaurant_data_updated', reloadAll);
    return () => {
      window.removeEventListener('restaurant_db_ready', reloadAll);
      window.removeEventListener('restaurant_data_updated', reloadAll);
    };
  }, []);

  const banquetDues = useMemo(
    () => banquets.filter(b => (b.status === 'confirmed' || b.status === 'tentative' || b.status === 'completed') && Number(b.remainingDue || 0) > 0),
    [banquets]
  );

  const guestDues = useMemo(
    () =>
      guests
        .filter(g => g.status === 'checked_in')
        .map(g => {
          const folioTotal = dataService.getGuestFolio(g.id).reduce((s, f) => s + (f.amount || 0), 0);
          const due = Math.max(0, folioTotal - Number(g.advanceDeposit || 0));
          return { guest: g, folioTotal, due };
        })
        .filter(x => x.due > 0),
    [guests]
  );

  const customReceivables = entries.filter(e => e.type === 'receivable');
  const customPayables = entries.filter(e => e.type === 'payable');
  const riders = employees.filter(e => e.role === 'rider' && e.isActive);
  const deliveryOrders = orders.filter(o => o.orderType === 'delivery' && o.status !== 'cancelled');

  const totalReceivableAmt =
    banquetDues.reduce((s, b) => s + Number(b.remainingDue || 0), 0) +
    guestDues.reduce((s, g) => s + g.due, 0) +
    customReceivables.reduce((s, r) => s + Math.max(0, r.totalAmount - r.paidAmount), 0);

  const totalPayableAmt = dataService.getTotalVendorPayables();

  const handleSaveNew = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEntry.partyName.trim() || Number(newEntry.totalAmount) <= 0) { setKhataError(isEn ? 'Party name and a positive amount are required.' : 'نام اور مثبت رقم لازم ہے۔'); return; }
    const saveRes = dataService.saveKhataTransaction({
      id: `kht_${Date.now()}`,
      type: newEntry.type,
      partyName: newEntry.partyName.trim(),
      phone: newEntry.phone.trim(),
      description: newEntry.description.trim() || (newEntry.type === 'receivable' ? 'Customer Credit Bill' : 'Vendor / Mandi Supply Bill'),
      totalAmount: Number(newEntry.totalAmount),
      paidAmount: 0,
      date: new Date().toISOString().split('T')[0],
      status: 'open',
      proofs: entryProof && entryProof.dataUrl
        ? [{ id: `prf_${Date.now()}`, name: entryProof.name || 'proof.jpg', dataUrl: entryProof.dataUrl, at: new Date().toISOString(), amount: Number(newEntry.totalAmount) }]
        : undefined,
    });
    if (!saveRes.ok) { setKhataError(saveRes.error || 'Entry could not be saved.'); return; }
    setKhataError('');
    reloadAll();
    setAddModalOpen(false);
    setNewEntry({ type: 'receivable', partyName: '', phone: '', description: '', totalAmount: 0 });
    setEntryProof(undefined);
    setEntryProofError(undefined);
  };

  const handleEntryProofFile = async (file: File | undefined) => {
    if (!file) return;
    if (!['image/jpeg', 'image/jpg', 'image/png'].includes(file.type)) {
      setEntryProofError(t('Only photo proof (JPG/PNG) allowed', 'صرف تصویر ثبوت (JPG/PNG) ہو سکتی ہے', 'صورة فقط'));
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setEntryProofError(t('Photo too large (max 8 MB)', 'تصویر بہت بڑی ہے (زیادہ سے زیادہ 8 MB)', 'الصورة كبيرة جدًا'));
      return;
    }
    try {
      const dataUrl = await downscaleProof(file);
      setEntryProof({ name: file.name, dataUrl });
      setEntryProofError(undefined);
    } catch {
      setEntryProofError(t('Photo could not be read', 'تصویر پڑھی نہیں جا سکی', 'تعذر قراءة الصورة'));
    }
  };

  const handleProofFile = async (file: File | undefined) => {
    if (!payModal || !file) return;
    if (!file.type.startsWith('image/')) {
      setPayModal({ ...payModal, proofError: t('Only photo proof (JPG/PNG) allowed', 'صرف تصویر ثبوت (JPG/PNG) ہو سکتی ہے', 'صورة فقط') });
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setPayModal({ ...payModal, proofError: t('Photo too large (max 8 MB)', 'تصویر بہت بڑی ہے (زیادہ سے زیادہ 8 MB)', 'الصورة كبيرة جدًا') });
      return;
    }
    try {
      const dataUrl = await downscaleProof(file);
      setPayModal(prev => (prev ? { ...prev, proof: { name: file.name, dataUrl }, proofError: undefined } : prev));
    } catch {
      setPayModal(prev => (prev ? { ...prev, proofError: t('Photo could not be read', 'تصویر پڑھی نہیں جا سکی', 'تعذر قراءة الصورة') } : prev));
    }
  };

  const [khataError, setKhataError] = useState('');
  const handleConfirmPayment = () => {
    if (!payModal || payModal.amount <= 0) { setKhataError(isEn ? 'Enter a valid amount.' : 'درست رقم درج کریں۔'); return; }
    const res = dataService.recordKhataPayment(payModal.entry.id, payModal.amount, payModal.method, payModal.proof);
    if (!res.ok) { setKhataError(res.error || 'Payment failed.'); return; }
    setKhataError(res.advance > 0 ? `${isEn ? 'Overpayment kept as advance credit' : 'زیادہ ادائیگی ایڈوانس کریڈٹ میں رکھی گئی'}: ${formatMoney(res.advance, settings)}` : '');
    if (payModal.entry.type === 'payable' && res.applied > 0) {
      // Expense only for the amount actually applied to the payable —
      // overpayment stays advance credit, never phantom expense.
      dataService.saveExpense({
        id: `exp_kht_${Date.now()}`,
        title: `Vendor Payment: ${payModal.entry.partyName}`,
        category: 'groceries_spices',
        amount: res.applied,
        paymentMethod: payModal.method === 'card' ? 'bank_transfer' : payModal.method,
        paidTo: payModal.entry.partyName,
        date: new Date().toISOString().split('T')[0],
        time: new Date().toTimeString().slice(0, 5),
        notes: payModal.entry.description,
      });
    }
    // Payment-received WhatsApp (customer receivables only — a vendor
    // payable payment is money going OUT, the template says money came
    // IN). Gated by the per-event auto toggle (default OFF); runs only
    // after the payment save above succeeded.
    if (payModal.entry.type === 'receivable' && payModal.entry.phone) {
      const waSettings = dataService.getSettings();
      if (resolveWaAutoSend(waSettings, 'payment_received')) {
        const fresh = dataService.getKhataTransactions().find(k => k.id === payModal.entry.id) || payModal.entry;
        const paidNow = res.applied + res.advance;
        void dataService.sendWhatsAppMessage(
          fresh.phone || '',
          buildPaymentReceivedText(fresh, paidNow, waSettings),
          'payment_received',
          { templateParams: buildPaymentReceivedParams(fresh, paidNow, waSettings) },
        ).then(waRes => {
          setWaMsg(waRes.ok
            ? { ok: true, text: t(`Payment WhatsApp sent to ${fresh.partyName} ✓`, `${fresh.partyName} کو ادائیگی کا واٹس ایپ بھیج دیا گیا ✓`) }
            : { ok: false, text: `${t('Payment WhatsApp failed', 'ادائیگی کا واٹس ایپ ناکام ہوا')}: ${waRes.error || ''}` });
        });
      }
    }
    reloadAll();
    setPayModal(null);
  };

  const handleReversePayment = (entry: KhataTransaction) => {
    const last = entry.payments && entry.payments.length > 0 ? entry.payments[entry.payments.length - 1] : null;
    if (!last) { setKhataError(isEn ? 'No recorded payment to reverse.' : 'واپسی کے لیے کوئی ادائیگی درج نہیں۔'); return; }
    const res = dataService.reverseKhataPayment(entry.id, last.id);
    if (!res.ok) { setKhataError(res.error || 'Reversal failed.'); return; }
    setKhataError('');
    reloadAll();
  };

  const handleDeleteEntry = (entry: KhataTransaction) => {
    if (!window.confirm(isEn ? `Delete khata entry for ${entry.partyName}?` : `${entry.partyName} کی انٹری حذف کریں؟`)) return;
    const res = dataService.deleteKhataTransaction(entry.id);
    if (!res.ok) { setKhataError(res.error || 'Delete failed.'); return; }
    setKhataError('');
    reloadAll();
  };

  const ageingBucketLabel = (bucket: string) =>
    bucket === '0-7' ? t('0-7 din', '0-7 دن', '0-7 يوم') : bucket === '8-30' ? t('8-30 din', '8-30 دن', '8-30 يوم') : bucket === '31-60' ? t('31-60 din', '31-60 دن', '31-60 يوم') : t('60+ din', '60+ دن', '+60 يوم');

  const ageingChipForDate = (dateStr: string) => {
    const { days, bucket } = ageingOf(dateStr);
    const label = `${ageingBucketLabel(bucket)} · ${days} ${t('din', 'دن', 'يوم')}`;
    return <span className={`ageing-chip inline-block px-2 py-0.5 rounded-full border text-[10px] font-black tracking-normal tabular-nums ${AGEING_STYLE[bucket]}`}>{label}</span>;
  };

  const ageingChip = (entry: KhataTransaction) => {
    if (entry.status === 'settled') return <span className="text-emerald-600 dark:text-emerald-400 font-bold">✓</span>;
    return ageingChipForDate(entry.date);
  };

  const ageingSummary = (list: KhataTransaction[]) => {
    const open = list.filter(e => e.status === 'open' && e.totalAmount - e.paidAmount > 0);
    const buckets = [
      { key: '0-7', label: t('0-7 din', '0-7 دن', '0-7 يوم') },
      { key: '8-30', label: t('8-30 din', '8-30 دن', '8-30 يوم') },
      { key: '31-60', label: t('31-60 din', '31-60 دن', '31-60 يوم') },
      { key: '60plus', label: t('60+ din', '60+ دن', '+60 يوم') },
    ];
    return (
      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        <span className="font-black text-stone-600 dark:text-stone-300">{t('Ageing', 'عمر (Ageing)', 'التقادم')}:</span>
        {buckets.map(b => {
          const inBucket = open.filter(e => ageingOf(e.date).bucket === b.key);
          const amt = inBucket.reduce((s, e) => s + Math.max(0, e.totalAmount - e.paidAmount), 0);
          return (
            <span key={b.key} className={`ageing-chip px-2.5 py-1 rounded-full border font-bold tracking-normal tabular-nums ${AGEING_STYLE[b.key]}`}>
              {b.label}: {inBucket.length} · <span dir="ltr" className="tracking-normal tabular-nums">{formatMoney(amt, settings)}</span>
            </span>
          );
        })}
      </div>
    );
  };

  const proofThumbs = (entry: KhataTransaction) => {
    if (!entry.proofs || entry.proofs.length === 0) return <span className="text-stone-400">—</span>;
    return (
      <span className="inline-flex items-center gap-1">
        {entry.proofs.slice(-3).map(p => (
          <a key={p.id} href={p.dataUrl} target="_blank" rel="noopener noreferrer" title={p.name} className="inline-block">
            <img src={p.dataUrl} alt={p.name} className="h-8 w-8 rounded-lg object-cover border border-emerald-500/40" />
          </a>
        ))}
        <span className="text-[10px] text-stone-400 font-bold tracking-normal tabular-nums">{entry.proofs.length}</span>
      </span>
    );
  };

  const whatsappBtn = (entry: KhataTransaction, rem: number) => {
    if (!entry.phone) return null;
    const digits = entry.phone.replace(/[^0-9]/g, '').replace(/^0/, '92');
    if (digits.length < 10) return null;
    const waCfg = resolveWhatsAppConfig(settings);
    // Cloud API configured → send the reminder directly; else wa.me share.
    if (waCfg.enabled && waCfg.configured) {
      return (
        <button
          type="button"
          disabled={waSendingId === entry.id}
          onClick={async () => {
            if (waSendingId) return;
            setWaSendingId(entry.id);
            setWaMsg(null);
            const res = await dataService.sendWhatsAppMessage(entry.phone || '', buildKhataReminderText(entry, settings), 'khata_reminder', { templateParams: buildKhataReminderParams(entry, settings) });
            setWaSendingId(null);
            setWaMsg(res.ok
              ? { ok: true, text: t(`WhatsApp reminder sent to ${entry.partyName} ✓`, `${entry.partyName} کو واٹس ایپ یاد دہانی بھیج دی گئی ✓`) }
              : { ok: false, text: `${t('WhatsApp reminder failed', 'واٹس ایپ یاد دہانی ناکام ہوئی')}: ${res.error || ''}` });
          }}
          title={t('Send WhatsApp reminder', 'واٹس ایپ یاد دہانی بھیجیں')}
          className="inline-flex min-h-[40px] items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-400 border border-emerald-500/40 font-bold text-[11px] ms-1.5 cursor-pointer disabled:opacity-50"
        >
          <MessageCircle className="h-3.5 w-3.5" /> {waSendingId === entry.id ? t('Sending…', 'بھیج رہے ہیں…') : t('WhatsApp reminder', 'واٹس ایپ یاد دہانی')}
        </button>
      );
    }
    const text = encodeURIComponent(
      `${settings.businessName || 'Restaurant'} — Khata Statement\n${entry.partyName}\nTotal: ${formatMoney(entry.totalAmount, settings)}\nPaid: ${formatMoney(entry.paidAmount, settings)}\nRemaining: ${formatMoney(rem, settings)}\nDate: ${entry.date}`
    );
    return (
      <a
        href={`https://wa.me/${digits}?text=${text}`}
        target="_blank"
        rel="noopener noreferrer"
        title={t('WhatsApp Statement', 'واٹس ایپ اسٹیٹمنٹ', 'كشف واتساب')}
        className="inline-flex min-h-[40px] items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-400 border border-emerald-500/40 font-bold text-[11px] ms-1.5"
      >
        <MessageCircle className="h-3.5 w-3.5" /> WA
      </a>
    );
  };

  return (
    <div className="space-y-5 w-full max-w-[1600px] mx-auto">
      {khataError && (
        <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/40 text-xs font-bold text-amber-200">{khataError}</div>
      )}
      {waMsg && (
        <div role="status" className={`fixed top-20 end-4 z-[200] max-w-sm p-3.5 rounded-2xl border text-xs font-bold shadow-2xl ${waMsg.ok ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200' : 'bg-rose-500/15 border-rose-500/40 text-rose-200'}`}>{waMsg.text}</div>
      )}
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-3xl glass-card border border-amber-500/30 shadow-xl">
        <div>
          <h2 className="text-lg font-black text-white flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-amber-400" />
            <span>{t('Khata, Vendor Payables & Rider Settlement', 'کھاتہ، سپلائر ادائیگیاں و رائیڈر سیٹلمنٹ')}</span>
          </h2>
          <p className="text-xs text-stone-400 mt-0.5">
            {t('Track customer/banquet receivables, Mandi/supplier bills, and Rider COD cash handovers.', 'ادھار کھاتہ جات، منڈی سپلائر واجبات اور رائیڈر کیش حساب کتاب')}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setNewEntry({ type: subTab === 'payables' ? 'payable' : 'receivable', partyName: '', phone: '', description: '', totalAmount: 0 });
            setEntryProof(undefined);
            setEntryProofError(undefined);
            setAddModalOpen(true);
          }}
          className="min-h-[48px] px-4 py-2.5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 text-stone-950 font-black text-xs flex items-center gap-1.5 shadow-lg cursor-pointer self-start sm:self-auto"
        >
          <Plus className="h-4 w-4" />
          <span>{t('Add Khata Entry', 'نیا کھاتہ درج کریں')}</span>
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
        <div className="p-3.5 sm:p-4 rounded-2xl bg-emerald-500/10 min-w-0 border border-emerald-500/30 space-y-1">
          <span className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
            <ArrowDownLeft className="h-4 w-4" />
            {t('Total Receivables (پیسے لینے ہیں)', 'کل وصول طلب (Receivables)')}
          </span>
          <div dir="ltr" className="text-xl sm:text-2xl font-black money-num tracking-normal tabular-nums text-white break-words">{formatMoney(totalReceivableAmt, settings)}</div>
          <p className="text-[11px] text-stone-600 dark:text-stone-300">{banquetDues.length} Banquets • {guestDues.length} Room Folios • {customReceivables.length} Custom Khata</p>
        </div>

        <div className="p-3.5 sm:p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 space-y-1 min-w-0">
          <span className="text-xs font-bold text-rose-300 flex items-center gap-1.5">
            <ArrowUpRight className="h-4 w-4" />
            {t('Vendor / Mandi Payables (پیسے دینے ہیں)', 'سپلائر واجبات (Payables)')}
          </span>
          <div dir="ltr" className="text-xl sm:text-2xl font-black money-num tracking-normal tabular-nums text-white break-words">{formatMoney(totalPayableAmt, settings)}</div>
          <p className="text-[11px] text-stone-600 dark:text-stone-300">{customPayables.filter(p => p.status === 'open').length} Open Vendor Bills</p>
        </div>

        <div className="p-3.5 sm:p-4 rounded-2xl bg-purple-500/10 border border-purple-500/30 space-y-1 min-w-0 col-span-2 sm:col-span-1">
          <span className="text-xs font-bold text-purple-300 flex items-center gap-1.5">
            <Bike className="h-4 w-4" />
            {t('Unsettled Rider COD', 'رائیڈر کیش سیٹلمنٹ')}
          </span>
          <div dir="ltr" className="text-xl sm:text-2xl font-black money-num tracking-normal tabular-nums text-white break-words">
            {formatMoney(deliveryOrders.filter(o => !o.riderSettled).reduce((s, o) => s + (o.totalAmount || 0), 0), settings)}
          </div>
          <p className="text-[11px] text-stone-600 dark:text-stone-300">{deliveryOrders.filter(o => !o.riderSettled).length} Pending COD Handovers</p>
        </div>
      </div>

      {/* Sub Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'receivables', label: t('Receivables Khata', 'وصول طلب کھاتہ') },
          { id: 'payables', label: t('Vendor / Mandi Payables', 'منڈی و سپلائر ادائیگیاں') },
          { id: 'riders', label: t('Rider COD Settlement', 'رائیڈر کیش سیٹلمنٹ') },
        ].map((tb) => (
          <button
            key={tb.id}
            type="button"
            onClick={() => setSubTab(tb.id as any)}
            className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold cursor-pointer border transition-all ${
              subTab === tb.id
                ? 'bg-amber-500 text-stone-950 border-transparent font-black'
                : 'bg-stone-900 text-stone-300 border-stone-800 hover:border-amber-500/40'
            }`}
          >
            {tb.label}
          </button>
        ))}
      </div>

      {/* Receivables Tab */}
      {subTab === 'receivables' && (
        <div className="space-y-4">
          {banquetDues.length === 0 && guestDues.length === 0 && customReceivables.length === 0 && (
            <div className="p-10 rounded-3xl bg-stone-900/70 border border-stone-800 text-center text-xs text-stone-400">
              {t('No pending receivables right now. Use "+ Add Khata Entry" to record customer credit.', 'فی الحال کوئی ادھار کھاتہ باقی نہیں ہے۔')}
            </div>
          )}

          {(banquetDues.length > 0 || guestDues.length > 0) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {banquetDues.map(b => (
                <div key={b.id} className="p-4 rounded-2xl bg-stone-900 border border-stone-800 flex items-center justify-between gap-3 text-xs min-w-0">
                  <div>
                    <div className="font-bold text-white flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                      <span>Banquet #{b.bookingNumber} — {b.customerName}</span>
                    </div>
                    <p className="text-stone-600 dark:text-stone-300 mt-0.5">{b.eventDate} • {b.guestCount} Guests • {b.customerPhone}</p>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      <span className="text-[10px] font-bold text-stone-600 dark:text-stone-300">{t('Ageing', 'عمر (Ageing)', 'التقادم')}:</span>
                      {ageingChipForDate(b.createdAt || b.eventDate)}
                    </div>
                  </div>
                  <div className="text-end">
                    <span dir="ltr" className="money-num tracking-normal tabular-nums font-black text-emerald-600 dark:text-emerald-400 text-sm">{formatMoney(b.remainingDue, settings)}</span>
                    <span className="block text-[10px] text-stone-500 dark:text-stone-400">Banquet Balance</span>
                  </div>
                </div>
              ))}
              {guestDues.map(({ guest, due }) => (
                <div key={guest.id} className="p-4 rounded-2xl bg-stone-900 border border-stone-800 flex items-center justify-between gap-3 text-xs min-w-0">
                  <div>
                    <div className="font-bold text-white flex items-center gap-1.5">
                      <Building2 className="h-3.5 w-3.5 text-cyan-400" />
                      <span>Room #{guest.roomNumber} — {guest.fullName}</span>
                    </div>
                    <p className="text-stone-600 dark:text-stone-300 mt-0.5">Checked in {guest.checkInDate} • {guest.phone}</p>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      <span className="text-[10px] font-bold text-stone-600 dark:text-stone-300">{t('Ageing', 'عمر (Ageing)', 'التقادم')}:</span>
                      {ageingChipForDate(guest.checkInDate)}
                    </div>
                  </div>
                  <div className="text-end">
                    <span dir="ltr" className="money-num tracking-normal tabular-nums font-black text-emerald-600 dark:text-emerald-400 text-sm">{formatMoney(due, settings)}</span>
                    <span className="block text-[10px] text-stone-500 dark:text-stone-400">Room Folio Due</span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {customReceivables.length > 0 && (
            <div className="space-y-3">
              {ageingSummary(customReceivables)}
            <div className="p-3 sm:p-4 rounded-2xl bg-stone-900 border border-stone-800 overflow-x-auto max-w-full">
              <table className="w-full min-w-[680px] text-start text-xs">
                <thead>
                  <tr className="border-b border-stone-800 text-stone-400">
                    <th className="pb-2 px-2 text-start sticky-col bg-stone-900 whitespace-nowrap">{t('Customer / Party', 'کسٹمر / پارٹی', 'العميل')}</th>
                    <th className="pb-2 px-2 text-start">{t('Description', 'تفصیل', 'الوصف')}</th>
                    <th className="pb-2 px-2 text-start">{t('Ageing', 'عمر', 'التقادم')}</th>
                    <th className="pb-2 px-2 text-end">{t('Total', 'کل', 'الإجمالي')}</th>
                    <th className="pb-2 px-2 text-end">{t('Paid', 'ادا شدہ', 'المدفوع')}</th>
                    <th className="pb-2 px-3 text-end whitespace-nowrap">{t('Remaining', 'بقایا', 'المتبقي')}</th>
                    <th className="pb-2 ps-4 pe-3 text-start whitespace-nowrap">{t('Proof', 'ثبوت', 'إثبات')}</th>
                    <th className="pb-2 px-2 text-end">{t('Action', 'عمل', 'إجراء')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-800">
                  {customReceivables.map(entry => {
                    const rem = Math.max(0, entry.totalAmount - entry.paidAmount);
                    return (
                      <tr key={entry.id}>
                        <td className="py-2.5 px-2 font-bold text-white sticky-col bg-stone-900">{entry.partyName} {entry.phone ? `(${entry.phone})` : ''}</td>
                        <td className="py-2.5 px-2 text-stone-400">{entry.description}</td>
                        <td className="py-2.5 px-2">{ageingChip(entry)}</td>
                        <td dir="ltr" className="py-2.5 px-2 text-end money-num tracking-normal tabular-nums">{formatMoney(entry.totalAmount, settings)}</td>
                        <td dir="ltr" className="py-2.5 px-2 text-end money-num tracking-normal tabular-nums text-emerald-600 dark:text-emerald-400">{formatMoney(entry.paidAmount, settings)}</td>
                        <td dir="ltr" className="py-2.5 px-2 text-end money-num tracking-normal tabular-nums font-black text-amber-600 dark:text-amber-400">{formatMoney(rem, settings)}</td>
                        <td className="py-2.5 ps-4 pe-3">{proofThumbs(entry)}</td>
                        <td className="py-2.5 px-2 text-end whitespace-nowrap">
                          {rem > 0 ? (
                            <button
                              type="button"
                              onClick={() => setPayModal({ entry, amount: rem, method: 'cash' })}
                              className="min-h-[40px] px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold text-[11px] cursor-pointer"
                            >
                              {t('Record Payment', 'ادائیگی درج کریں', 'تسجيل دفعة')}
                            </button>
                          ) : (
                            <span className="text-emerald-400 font-bold">✓ Settled</span>
                          )}
                          {whatsappBtn(entry, rem)}
                          {(entry.advanceBalance || 0) > 0 && <span className="block text-[10px] font-bold text-teal-400">Advance: {formatMoney(entry.advanceBalance || 0, settings)}</span>}
                          {(entry.payments?.length || 0) > 0 && (
                            <button type="button" onClick={() => handleReversePayment(entry)} className="min-h-[40px] px-2 rounded-lg bg-stone-800 text-stone-300 border border-stone-700 font-bold text-[10px] cursor-pointer">{t('Reverse Last', 'آخری واپس', 'عكس')}</button>
                          )}
                          <button type="button" onClick={() => handleDeleteEntry(entry)} className="min-h-[40px] px-2 rounded-lg bg-rose-500/10 text-rose-400 border border-rose-500/30 font-bold text-[10px] cursor-pointer">{t('Delete', 'حذف', 'حذف')}</button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            </div>
          )}
        </div>
      )}

      {/* Payables Tab */}
      {subTab === 'payables' && (
        <div className="space-y-3">
          {customPayables.length > 0 && ageingSummary(customPayables)}
        <div className="p-3 sm:p-4 rounded-2xl bg-stone-900 border border-stone-800 overflow-x-auto max-w-full">
          {customPayables.length === 0 ? (
            <div className="p-8 text-center text-xs text-stone-400">
              {t('No open supplier / Mandi payable accounts yet. Add one with "+ Add Khata Entry".', 'کوئی سپلائر ادائیگی کھاتہ درج نہیں ہے۔')}
            </div>
          ) : (
            <table className="w-full min-w-[680px] text-start text-xs">
              <thead>
                <tr className="border-b border-stone-800 text-stone-400">
                  <th className="pb-2 px-2 text-start sticky-col bg-stone-900 whitespace-nowrap">{t('Vendor / Mandi Supplier', 'سپلائر / منڈی', 'المورد')}</th>
                  <th className="pb-2 px-2 text-start">{t('Bill / Notes', 'بل / نوٹس', 'ملاحظات')}</th>
                  <th className="pb-2 px-2 text-start">{t('Ageing', 'عمر', 'التقادم')}</th>
                  <th className="pb-2 px-2 text-end">{t('Total Bill', 'کل بل', 'إجمالي الفاتورة')}</th>
                  <th className="pb-2 px-2 text-end">{t('Paid', 'ادا شدہ', 'المدفوع')}</th>
                  <th className="pb-2 px-3 text-end whitespace-nowrap">{t('Remaining', 'بقایا', 'المتبقي')}</th>
                  <th className="pb-2 ps-4 pe-3 text-start whitespace-nowrap">{t('Proof', 'ثبوت', 'إثبات')}</th>
                  <th className="pb-2 px-2 text-end">{t('Action', 'عمل', 'إجراء')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-800">
                {customPayables.map(entry => {
                  const rem = Math.max(0, entry.totalAmount - entry.paidAmount);
                  return (
                    <tr key={entry.id}>
                      <td className="py-2.5 px-2 font-bold text-white sticky-col bg-stone-900">{entry.partyName}</td>
                      <td className="py-2.5 px-2 text-stone-400">{entry.description}</td>
                      <td className="py-2.5 px-2">{ageingChip(entry)}</td>
                      <td dir="ltr" className="py-2.5 px-2 text-end money-num tracking-normal tabular-nums">{formatMoney(entry.totalAmount, settings)}</td>
                      <td dir="ltr" className="py-2.5 px-2 text-end money-num tracking-normal tabular-nums text-emerald-600 dark:text-emerald-400">{formatMoney(entry.paidAmount, settings)}</td>
                      <td dir="ltr" className="py-2.5 px-2 text-end money-num tracking-normal tabular-nums font-black text-rose-600 dark:text-rose-400">{formatMoney(rem, settings)}</td>
                      <td className="py-2.5 ps-4 pe-3">{proofThumbs(entry)}</td>
                      <td className="py-2.5 px-2 text-end whitespace-nowrap">
                        {rem > 0 ? (
                          <button
                            type="button"
                            onClick={() => setPayModal({ entry, amount: rem, method: 'cash' })}
                            className="min-h-[40px] px-3 py-1.5 rounded-lg bg-rose-600 text-white font-bold text-[11px] cursor-pointer"
                          >
                            Pay Vendor
                          </button>
                        ) : (
                          <span className="text-emerald-400 font-bold">✓ Paid</span>
                        )}
                        {(entry.advanceBalance || 0) > 0 && <span className="block text-[10px] font-bold text-teal-400">Advance: {formatMoney(entry.advanceBalance || 0, settings)}</span>}
                        {(entry.payments?.length || 0) > 0 && (
                          <button type="button" onClick={() => handleReversePayment(entry)} className="min-h-[40px] px-2 rounded-lg bg-stone-800 text-stone-300 border border-stone-700 font-bold text-[10px] cursor-pointer">{t('Reverse Last', 'آخری واپس', 'عكس')}</button>
                        )}
                        <button type="button" onClick={() => handleDeleteEntry(entry)} className="min-h-[40px] px-2 rounded-lg bg-rose-500/10 text-rose-400 border border-rose-500/30 font-bold text-[10px] cursor-pointer">{t('Delete', 'حذف', 'حذف')}</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
        </div>
      )}

      {/* Rider COD Settlement Tab */}
      {subTab === 'riders' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {riders.map(rider => {
              const stats = dataService.getEmployeeStats(rider.id);
              const oldestUnsettled = deliveryOrders
                .filter(o => !o.riderSettled && (o.riderId === rider.id || o.riderId === rider.employeeId || o.riderName === rider.name))
                .sort((a, b) => String(a.timestamp || '').localeCompare(String(b.timestamp || '')))[0];
              return (
                <div key={rider.id} className="p-4 rounded-2xl bg-stone-900 border border-purple-500/30 text-xs space-y-1">
                  <div className="font-black text-white">{rider.name} ({rider.employeeId})</div>
                  {oldestUnsettled && (
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-bold text-stone-600 dark:text-stone-300">{t('Ageing', 'عمر (Ageing)', 'التقادم')}:</span>
                      {ageingChipForDate(String(oldestUnsettled.timestamp || ''))}
                    </div>
                  )}
                  <div className="flex justify-between text-stone-400">
                    <span>Dispatched Orders:</span>
                    <strong className="font-mono text-white">{stats?.totalOrders || 0}</strong>
                  </div>
                  <div className="flex justify-between text-stone-400">
                    <span>COD Cash With Rider (this month):</span>
                    <strong dir="ltr" className="money-num tracking-normal tabular-nums text-amber-600 dark:text-amber-400">{formatMoney((stats as any)?.unsettledCod || 0, settings)}</strong>
                  </div>
                  <div className="flex justify-between text-stone-400">
                    <span>Delivery Fees Earned:</span>
                    <strong dir="ltr" className="money-num tracking-normal tabular-nums text-emerald-600 dark:text-emerald-400">{formatMoney(stats?.totalCommission || 0, settings)}</strong>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="p-3 sm:p-4 rounded-2xl bg-stone-900 border border-stone-800 overflow-x-auto max-w-full">
            {deliveryOrders.length === 0 ? (
              <div className="p-8 text-center text-xs text-stone-400">
                No delivery dispatches recorded yet.
              </div>
            ) : (
              <table className="w-full min-w-[560px] text-start text-xs">
                <thead>
                  <tr className="border-b border-stone-800 text-stone-400">
                    <th className="pb-2 px-2 text-start sticky-col bg-stone-900 whitespace-nowrap">Order #</th>
                    <th className="pb-2 px-2 text-start">Rider</th>
                    <th className="pb-2 px-2 text-start">Customer</th>
                    <th className="pb-2 px-2 text-end">Delivery Fee</th>
                    <th className="pb-2 px-2 text-end">Bill Total</th>
                    <th className="pb-2 px-2 text-end">Settlement</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-800">
                  {deliveryOrders.map(ord => (
                    <tr key={ord.id}>
                      <td className="py-2.5 px-2 money-num font-bold text-amber-400 sticky-col bg-stone-900 whitespace-nowrap">#{ord.orderNumber}</td>
                      <td className="py-2.5 px-2 font-bold text-white">{ord.riderName || ord.riderId || 'Unassigned'}</td>
                      <td className="py-2.5 px-2 text-stone-400">{ord.customerName || 'Delivery'}</td>
                      <td dir="ltr" className="py-2.5 px-2 text-end money-num tracking-normal tabular-nums">{formatMoney(ord.deliveryFee || 0, settings)}</td>
                      <td dir="ltr" className="py-2.5 px-2 text-end money-num tracking-normal tabular-nums font-bold text-white">{formatMoney(ord.totalAmount, settings)}</td>
                      <td className="py-2.5 px-2 text-end">
                        {ord.riderSettled ? (
                          <span className="inline-flex items-center gap-1 text-emerald-400 font-bold">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Settled
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              dataService.settleRiderOrder(ord.id);
                              reloadAll();
                            }}
                            className="min-h-[40px] px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-bold text-[11px] cursor-pointer"
                          >
                            Settle Rider COD
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* Add Khata Entry Modal */}
      {addModalOpen && (
        <div className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-md bg-stone-900 border border-stone-800 rounded-3xl p-4 sm:p-6 space-y-4 max-h-[92dvh] overflow-y-auto">
            <div className="flex justify-between items-center pb-2 border-b border-stone-800">
              <h3 className="font-black text-white text-sm">{t('Add Khata Account Entry', 'نیا کھاتہ اندراج')}</h3>
              <button type="button" onClick={() => { setAddModalOpen(false); setEntryProof(undefined); setEntryProofError(undefined); }} className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-stone-300 hover:text-white cursor-pointer"><X className="h-5 w-5" /></button>
            </div>
            <form onSubmit={handleSaveNew} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-stone-300 mb-1">Type</label>
                <select
                  value={newEntry.type}
                  onChange={e => setNewEntry({ ...newEntry, type: e.target.value as 'receivable' | 'payable' })}
                  className="w-full p-2.5 rounded-xl bg-stone-950 border border-stone-700 text-white font-bold"
                >
                  <option value="receivable">Customer Credit Receivable (پیسے لینے ہیں)</option>
                  <option value="payable">Vendor / Mandi Payable (پیسے دینے ہیں)</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-stone-300 mb-1">Party / Vendor Name *</label>
                <input
                  type="text"
                  required
                  list="khata-known-parties"
                  value={newEntry.partyName}
                  onChange={e => setNewEntry({ ...newEntry, partyName: e.target.value })}
                  className="w-full p-2.5 rounded-xl bg-stone-950 border border-stone-700 text-white"
                  placeholder="e.g. Sabzi Mandi Supplier / Corporate Guest"
                />
                <datalist id="khata-known-parties">
                  {[...new Set([...entries.map(e => e.partyName), ...dataService.getCustomers().map(c => c.name)])].map(name => <option key={name} value={name} />)}
                </datalist>
                <p className="text-[11px] text-stone-400 mt-1">{t('Nayi party? Name likh dein — entry ke sath save ho jayegi.', 'نئی پارٹی؟ نام لکھ دیں — اندراج کے ساتھ محفوظ ہو جائے گی۔')}</p>
              </div>
              <div>
                <label className="block font-bold text-stone-300 mb-1">WhatsApp Phone</label>
                <input
                  type="tel"
                  value={newEntry.phone}
                  onChange={e => setNewEntry({ ...newEntry, phone: e.target.value })}
                  className="w-full p-2.5 rounded-xl bg-stone-950 border border-stone-700 text-white font-mono"
                  placeholder="0300-1234567"
                />
              </div>
              <div>
                <label className="block font-bold text-stone-300 mb-1">Amount *</label>
                <input
                  type="number"
                  required
                  min={1}
                  value={newEntry.totalAmount || ''}
                  onChange={e => setNewEntry({ ...newEntry, totalAmount: Number(e.target.value) })}
                  className="w-full p-2.5 rounded-xl bg-stone-950 border border-stone-700 text-amber-400 money-num font-bold"
                />
              </div>
              <div>
                <label className="block font-bold text-stone-300 mb-1">Description</label>
                <input
                  type="text"
                  value={newEntry.description}
                  onChange={e => setNewEntry({ ...newEntry, description: e.target.value })}
                  className="w-full p-2.5 rounded-xl bg-stone-950 border border-stone-700 text-white"
                />
              </div>
              <div>
                <label className="block font-bold text-stone-300 mb-1 flex items-center gap-1.5">
                  <Paperclip className="h-3.5 w-3.5 text-emerald-400" />
                  {t('Attach Proof', 'ثبوت لگائیں (چیک/بل تصویر)', 'إرفاق إثبات')}
                </label>
                <input
                  type="file"
                  accept="image/jpeg,image/png"
                  onChange={e => handleEntryProofFile(e.target.files?.[0])}
                  className="w-full min-h-[44px] p-2 rounded-xl bg-stone-950 border border-stone-700 text-stone-200 file:me-2 file:px-2.5 file:py-1 file:rounded-lg file:border-0 file:bg-emerald-600 file:text-white file:font-bold cursor-pointer"
                />
                {entryProof && (
                  <div className="mt-2 flex items-center gap-2">
                    <img src={entryProof.dataUrl} alt={entryProof.name} className="h-10 w-10 rounded-lg object-cover border border-emerald-500/40" />
                    <span className="text-emerald-300 font-bold truncate flex-1">{entryProof.name}</span>
                    <button
                      type="button"
                      onClick={() => { setEntryProof(undefined); setEntryProofError(undefined); }}
                      className="min-h-[40px] px-2.5 py-1.5 rounded-lg bg-rose-500/15 text-rose-300 border border-rose-500/40 font-bold text-[11px] cursor-pointer inline-flex items-center gap-1 shrink-0"
                    >
                      <X className="h-3.5 w-3.5" />
                      {t('Remove', 'ہٹائیں', 'إزالة')}
                    </button>
                  </div>
                )}
                {entryProofError && <p className="mt-1.5 text-rose-300 font-bold">{entryProofError}</p>}
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => { setAddModalOpen(false); setEntryProof(undefined); setEntryProofError(undefined); }} className="min-h-[44px] px-4 py-2.5 rounded-xl bg-stone-800 text-stone-200 font-bold cursor-pointer">Cancel</button>
                <button type="submit" className="min-h-[44px] px-4 py-2.5 rounded-xl bg-amber-500 text-stone-950 font-black cursor-pointer">Save Entry</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Payment Modal */}
      {payModal && (
        <div className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-sm bg-stone-900 border border-stone-800 rounded-3xl p-4 sm:p-6 space-y-4 text-xs max-h-[92dvh] overflow-y-auto">
            <h3 className="font-black text-white text-sm">Record Payment — {payModal.entry.partyName}</h3>
            <div>
              <label className="block font-bold text-stone-300 mb-1">Amount</label>
              <input
                type="number"
                value={payModal.amount}
                onChange={e => setPayModal({ ...payModal, amount: Number(e.target.value) })}
                className="w-full p-2.5 rounded-xl bg-stone-950 border border-stone-700 text-emerald-400 money-num font-bold"
              />
            </div>
            <div>
              <label className="block font-bold text-stone-300 mb-1">Payment Method</label>
              <select
                value={payModal.method}
                onChange={e => setPayModal({ ...payModal, method: e.target.value as 'cash' | 'card' | 'online' })}
                className="w-full p-2.5 rounded-xl bg-stone-950 border border-stone-700 text-white font-bold"
              >
                <option value="cash">Cash</option>
                <option value="card">Card POS</option>
                <option value="online">Online Transfer</option>
              </select>
            </div>
            <div>
              <label className="block font-bold text-stone-300 mb-1 flex items-center gap-1.5">
                <Paperclip className="h-3.5 w-3.5 text-emerald-400" />
                {t('Attach Proof', 'ثبوت لگائیں (چیک/بل تصویر)', 'إرفاق إثبات')}
              </label>
              <input
                type="file"
                accept="image/*"
                onChange={e => handleProofFile(e.target.files?.[0])}
                className="w-full p-2 rounded-xl bg-stone-950 border border-stone-700 text-stone-300 file:me-2 file:px-2.5 file:py-1 file:rounded-lg file:border-0 file:bg-emerald-600 file:text-white file:font-bold cursor-pointer"
              />
              {payModal.proof && (
                <div className="mt-2 flex items-center gap-2">
                  <img src={payModal.proof.dataUrl} alt={payModal.proof.name} className="h-10 w-10 rounded-lg object-cover border border-emerald-500/40" />
                  <span className="text-emerald-400 font-bold truncate">{payModal.proof.name}</span>
                </div>
              )}
              {payModal.proofError && <p className="mt-1.5 text-rose-400 font-bold">{payModal.proofError}</p>}
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setPayModal(null)} className="px-4 py-2 rounded-xl bg-stone-800 text-stone-300 font-bold">{t('Cancel', 'منسوخ', 'إلغاء')}</button>
              <button type="button" onClick={handleConfirmPayment} className="px-4 py-2 rounded-xl bg-emerald-600 text-white font-black">{t('Record Payment', 'ادائیگی درج کریں', 'تسجيل دفعة')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
