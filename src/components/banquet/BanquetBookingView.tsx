import React, { useState } from 'react';
import {
  Sparkles,
  Plus,
  Calendar,
  Clock,
  Users,
  DollarSign,
  MessageCircle,
  Search,
  CheckCircle2,
  AlertCircle,
  Building,
  Edit2,
  Trash2,
  X,
  Phone,
  FileText,
  Printer
} from 'lucide-react';
import { BanquetBooking, BanquetEventType } from '../../types';
import { dataService } from '../../services/dataService';
import { useLanguage } from '../../context/LanguageContext';
import { formatMoney } from '../../utils/money';
import { createWhatsAppLink } from '../../utils/whatsapp';
import { InlineAdd } from '../common/InlineAdd';

export const BanquetBookingView: React.FC = () => {
  const { isEn } = useLanguage();
  const [bookings, setBookings] = useState<BanquetBooking[]>(() => dataService.getBanquetBookings());
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingBooking, setEditingBooking] = useState<BanquetBooking | null>(null);
  const [printBooking, setPrintBooking] = useState<BanquetBooking | null>(null);

  const settings = dataService.getSettings();

  const [customHalls, setCustomHalls] = useState<string[]>(() => dataService.getCustomBanquetHalls());
  const [formData, setFormData] = useState<Partial<BanquetBooking>>({
    bookingNumber: `BQ-${Math.floor(1000 + Math.random() * 9000)}`,
    customerName: '',
    customerPhone: '',
    customerCnic: '',
    eventType: 'valima',
    eventDate: new Date().toISOString().split('T')[0],
    timeSlot: 'dinner',
    hallName: 'Grand Royal Banquet Hall (Hall A)',
    guestCount: 200,
    perHeadRate: 2000,
    totalAmount: 400000,
    advancePaid: 100000,
    remainingDue: 300000,
    status: 'confirmed',
    menuPackageDetails: 'Chicken Biryani, Mutton Karahi, Naan, Salad, Raita, Kheer, Cold Drinks',
    specialArrangements: 'Stage floral setup, sound system, VIP sofa lounge',
  });

  const handleOpenAdd = () => {
    setEditingBooking(null);
    const count = 200;
    const rate = 2000;
    const total = count * rate;
    const adv = 100000;
    setFormData({
      bookingNumber: `BQ-${Math.floor(1000 + Math.random() * 9000)}`,
      customerName: '',
      customerPhone: '',
      customerCnic: '',
      eventType: 'valima',
      eventDate: new Date().toISOString().split('T')[0],
      timeSlot: 'dinner',
      hallName: 'Grand Royal Banquet Hall (Hall A)',
      guestCount: count,
      perHeadRate: rate,
      totalAmount: total,
      advancePaid: adv,
      remainingDue: total - adv,
      status: 'confirmed',
      menuPackageDetails: 'Chicken Biryani, Mutton Karahi, Roghani Naan, Salad, Raita, Kheer, Cold Drinks',
      specialArrangements: 'Stage floral setup, sound system, VIP sofa lounge',
    });
    setIsModalOpen(true);
  };

  const handleOpenEdit = (b: BanquetBooking) => {
    setEditingBooking(b);
    setFormData(b);
    setIsModalOpen(true);
  };

  const handleGuestOrRateChange = (guests: number, rate: number, advance: number) => {
    const total = guests * rate;
    const rem = total - advance;
    setFormData((prev) => ({
      ...prev,
      guestCount: guests,
      perHeadRate: rate,
      totalAmount: total,
      advancePaid: advance,
      remainingDue: rem,
    }));
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.customerName || !formData.customerPhone) return;

    const total = (formData.guestCount || 0) * (formData.perHeadRate || 0);
    const advance = formData.advancePaid || 0;

    const bookingItem: BanquetBooking = {
      id: editingBooking?.id || `bq_${Date.now()}`,
      bookingNumber: formData.bookingNumber || `BQ-${Math.floor(1000 + Math.random() * 9000)}`,
      customerName: formData.customerName,
      customerPhone: formData.customerPhone,
      customerCnic: formData.customerCnic,
      eventType: (formData.eventType as BanquetEventType) || 'valima',
      eventDate: formData.eventDate || new Date().toISOString().split('T')[0],
      timeSlot: formData.timeSlot || 'dinner',
      hallName: formData.hallName || 'Grand Royal Banquet Hall (Hall A)',
      guestCount: Number(formData.guestCount) || 100,
      perHeadRate: Number(formData.perHeadRate) || 1500,
      totalAmount: total,
      advancePaid: advance,
      remainingDue: total - advance,
      status: formData.status || 'confirmed',
      menuPackageDetails: formData.menuPackageDetails || 'Standard Menu',
      specialArrangements: formData.specialArrangements || '',
      createdAt: editingBooking?.createdAt || new Date().toISOString().split('T')[0],
    };

    const res = dataService.saveBanquetBooking(bookingItem);
    if (!res.ok) { setBanquetError(res.error || 'Booking could not be saved.'); return; }
    setBanquetError('');
    setBookings(dataService.getBanquetBookings());
    setIsModalOpen(false);
  };

  const [banquetError, setBanquetError] = useState('');
  const [payBookingId, setPayBookingId] = useState<string | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const handleRecordPayment = (id: string) => {
    const res = dataService.recordBanquetPayment(id, Number(payAmount) || 0, 'cash');
    if (!res.ok) { setBanquetError(res.error || 'Payment failed.'); return; }
    setBanquetError('');
    setPayBookingId(null);
    setPayAmount('');
    setBookings(dataService.getBanquetBookings());
  };
  const handleSetStatus = (bk: BanquetBooking, status: BanquetBooking['status']) => {
    if (status === 'cancelled') {
      const refundStr = window.prompt(isEn ? `Refund amount (advance paid ${bk.advancePaid})?` : `رقم واپسی (ایڈوانس ${bk.advancePaid})؟`, String(bk.advancePaid));
      if (refundStr === null) return;
      const res = dataService.cancelBanquetBooking(bk.id, Number(refundStr) || 0);
      if (!res.ok) { setBanquetError(res.error || 'Cancel failed.'); return; }
    } else {
      const res = dataService.saveBanquetBooking({ ...bk, status });
      if (!res.ok) { setBanquetError(res.error || 'Status update failed.'); return; }
    }
    setBanquetError('');
    setBookings(dataService.getBanquetBookings());
  };

  const handleDelete = (id: string) => {
    if (confirm(isEn ? 'Delete this banquet reservation?' : 'کیا آپ اس بینکوئٹ بکنگ کو حذف کرنا چاہتے ہیں؟')) {
      dataService.deleteBanquetBooking(id);
      setBookings(dataService.getBanquetBookings());
    }
  };

  const filteredBookings = bookings.filter((b) => {
    const matchSearch =
      b.customerName.toLowerCase().includes(search.toLowerCase()) ||
      b.customerPhone.includes(search) ||
      b.bookingNumber.toLowerCase().includes(search.toLowerCase()) ||
      b.hallName.toLowerCase().includes(search.toLowerCase());
    const matchStatus = statusFilter === 'all' || b.status === statusFilter;
    return matchSearch && matchStatus;
  });

  const activeBookings = bookings.filter(x => x.status !== 'cancelled');
  const totalAdvance = activeBookings.reduce((sum, x) => sum + x.advancePaid, 0);
  const totalDue = bookings.filter(x => x.status === 'tentative' || x.status === 'confirmed').reduce((sum, x) => sum + x.remainingDue, 0);
  const totalGuests = bookings.filter(x => x.status === 'confirmed' || x.status === 'completed').reduce((sum, x) => sum + x.guestCount, 0);

  return (
    <div className="space-y-6 pb-12 animate-fade-in">
      {banquetError && (
        <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/40 text-xs font-bold text-rose-300">{banquetError}</div>
      )}
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-amber-400 flex items-center gap-2.5">
            <Sparkles className="h-7 w-7 text-amber-500" />
            {isEn ? 'Banquet & Event Reservation Hub' : 'بینکوئٹ ہال و شادی تقریبات شیڈولر'}
          </h1>
          <p className="text-xs text-stone-400 mt-1">
            {isEn
              ? 'Wedding receptions, corporate dinners, birthday packages with advance deposits and 1-Click WhatsApp vouchers'
              : 'شادی، ولیمہ، سالگرہ اور کارپوریٹ تقریبات کی بکنگ، ایڈوانس ادائیگی اور واٹس ایپ تصدیق نامہ'}
          </p>
        </div>

        <button
          onClick={handleOpenAdd}
          className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-stone-950 font-black text-sm shadow-md active:scale-95 transition-all cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          {isEn ? 'New Banquet Booking' : 'نئی بینکوئٹ بکنگ'}
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="glass-card p-4 rounded-2xl border border-stone-800 bg-stone-900/60 flex items-center justify-between">
          <div>
            <span className="text-xs text-stone-400">{isEn ? 'Confirmed Events' : 'کل تقریبات'}</span>
            <p className="text-2xl font-black text-stone-100 mt-1">{bookings.length}</p>
          </div>
          <div className="p-3 rounded-xl bg-amber-500/10 text-amber-400">
            <Building className="h-6 w-6" />
          </div>
        </div>

        <div className="glass-card p-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/5 flex items-center justify-between">
          <div>
            <span className="text-xs text-emerald-300 font-bold">{isEn ? 'Total Advance Paid' : 'وصول شدہ ایڈوانس'}</span>
            <p className="text-2xl font-black text-emerald-400 mt-1">{formatMoney(totalAdvance, settings)}</p>
          </div>
          <div className="p-3 rounded-xl bg-emerald-500/20 text-emerald-400">
            <DollarSign className="h-6 w-6" />
          </div>
        </div>

        <div className="glass-card p-4 rounded-2xl border border-amber-500/30 bg-amber-500/5 flex items-center justify-between">
          <div>
            <span className="text-xs text-amber-300 font-bold">{isEn ? 'Outstanding Due' : 'بقایا رقم'}</span>
            <p className="text-2xl font-black text-amber-400 mt-1">{formatMoney(totalDue, settings)}</p>
          </div>
          <div className="p-3 rounded-xl bg-amber-500/20 text-amber-400">
            <AlertCircle className="h-6 w-6" />
          </div>
        </div>

        <div className="glass-card p-4 rounded-2xl border border-cyan-500/30 bg-cyan-500/5 flex items-center justify-between">
          <div>
            <span className="text-xs text-cyan-300 font-bold">{isEn ? 'Expected Guests' : 'توقعی مہمان'}</span>
            <p className="text-2xl font-black text-cyan-400 mt-1">{totalGuests.toLocaleString()}</p>
          </div>
          <div className="p-3 rounded-xl bg-cyan-500/20 text-cyan-400">
            <Users className="h-6 w-6" />
          </div>
        </div>
      </div>

      {/* Filter and Search */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="sm:col-span-2 relative">
          <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-stone-400" />
          <input
            type="text"
            placeholder={isEn ? 'Search by customer name, phone, booking # or hall...' : 'گاہک کا نام، فون نمبر یا بکنگ کوڈ تلاش کریں...'}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full text-xs bg-stone-900 border border-stone-800 rounded-xl ps-9 pe-3 py-2.5 text-stone-200 focus:ring-2 focus:ring-amber-500 outline-none"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="text-xs bg-stone-900 border border-stone-800 rounded-xl px-3 py-2.5 text-stone-200 focus:ring-2 focus:ring-amber-500 cursor-pointer outline-none"
        >
          <option value="all">{isEn ? 'All Statuses' : 'تمام صورتحال'}</option>
          <option value="confirmed">{isEn ? 'Confirmed' : 'کنفرم شدہ'}</option>
          <option value="tentative">{isEn ? 'Tentative' : 'غیر حتمی'}</option>
          <option value="completed">{isEn ? 'Completed' : 'مکمل شدہ'}</option>
          <option value="cancelled">{isEn ? 'Cancelled' : 'منسوخ'}</option>
        </select>
      </div>

      {/* Bookings Grid Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filteredBookings.length === 0 ? (
          <div className="col-span-2 py-12 text-center text-stone-500 bg-stone-900/40 rounded-3xl border border-stone-800">
            {isEn ? 'No banquet bookings found.' : 'کوئی بینکوئٹ بکنگ دستیاب نہیں ہے۔'}
          </div>
        ) : (
          filteredBookings.map((b) => {
            const statusLine = b.status === 'cancelled'
              ? `آپ کی بینکوئٹ بکنگ منسوخ کر دی گئی ہے۔ واپسی: ${formatMoney(b.refundAmount || 0, settings)}۔`
              : b.status === 'completed'
                ? `آپ کی تقریب مکمل ہو گئی ہے۔ شکریہ! بقایا: ${formatMoney(b.remainingDue, settings)}۔`
                : b.status === 'tentative'
                  ? `آپ کی بینکوئٹ بکنگ عارضی (tentative) ہے — تصدیق کے لیے ایڈوانس جمع کروائیں۔ کل رقم: ${formatMoney(b.totalAmount, settings)}، ایڈوانس: ${formatMoney(b.advancePaid, settings)}، بقایا: ${formatMoney(b.remainingDue, settings)}۔`
                  : `آپ کی بینکوئٹ بکنگ تصدیق کر دی گئی ہے۔ کل رقم: ${formatMoney(b.totalAmount, settings)}، ایڈوانس وصول شدہ: ${formatMoney(b.advancePaid, settings)}، بقیہ واجب الادا: ${formatMoney(b.remainingDue, settings)}۔`;
            const waMsg = `محترم ${b.customerName} صاحب! ${settings.businessName} کی جانب سے "${b.hallName}" بتاریخ ${b.eventDate} (${b.timeSlot.toUpperCase()}) برائے ${b.eventType.toUpperCase()}: ${statusLine} بکنگ نمبر: ${b.bookingNumber}۔ شکریہ!`;
            const waUrl = createWhatsAppLink(b.customerPhone, waMsg, settings.countryPhoneCode || '92');

            return (
              <div
                key={b.id}
                className="glass-card p-5 rounded-3xl border border-stone-800 bg-stone-900/70 space-y-4 hover:border-amber-500/40 transition-all shadow-xl"
              >
                {/* Header */}
                <div className="flex items-start justify-between border-b border-stone-800 pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-xs px-2 py-0.5 rounded-lg bg-amber-500/20 text-amber-400 border border-amber-500/30">
                        {b.bookingNumber}
                      </span>
                      <h3 className="font-bold text-stone-100 text-sm">{b.customerName}</h3>
                    </div>
                    <span className="text-xs text-stone-400 flex items-center gap-1 mt-1">
                      <Phone className="h-3 w-3 text-stone-500" />
                      {b.customerPhone}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {b.status === 'confirmed' && b.eventDate && b.eventDate < new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' }) && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-500/20 text-rose-400 border border-rose-500/40">
                        {isEn ? 'Overdue' : 'تاریخ گزر چکی'}
                      </span>
                    )}
                    <span
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold capitalize ${
                        b.status === 'confirmed'
                          ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                          : b.status === 'completed'
                          ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/40'
                          : 'bg-amber-500/20 text-amber-400 border border-amber-500/40'
                      }`}
                    >
                      {b.status}
                    </span>
                  </div>
                </div>

                {/* Event Schedule Info */}
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="p-2.5 rounded-xl bg-stone-950/70 border border-stone-800/80">
                    <span className="text-[10px] text-stone-500 block uppercase font-bold">{isEn ? 'Date & Time' : 'تاریخ و وقت'}</span>
                    <span className="font-bold text-stone-200 flex items-center gap-1 mt-0.5">
                      <Calendar className="h-3 w-3 text-amber-400" />
                      {b.eventDate} ({b.timeSlot})
                    </span>
                  </div>

                  <div className="p-2.5 rounded-xl bg-stone-950/70 border border-stone-800/80">
                    <span className="text-[10px] text-stone-500 block uppercase font-bold">{isEn ? 'Hall & Venue' : 'ہال کا نام'}</span>
                    <span className="font-bold text-stone-200 truncate block mt-0.5">
                      {b.hallName}
                    </span>
                  </div>
                </div>

                {/* Finance Details */}
                <div className="p-3 rounded-2xl bg-amber-500/5 border border-amber-500/20 grid grid-cols-3 gap-2 text-center text-xs">
                  <div>
                    <span className="text-[10px] text-stone-400 block">{isEn ? 'Guests' : 'مہمان'}</span>
                    <span className="font-bold text-stone-100">{b.guestCount} ({b.perHeadRate}/head)</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-stone-400 block">{isEn ? 'Advance' : 'ایڈوانس'}</span>
                    <span className="font-bold text-emerald-400 money-num">{formatMoney(b.advancePaid, settings)}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-stone-400 block">{isEn ? 'Due Balance' : 'بقایا'}</span>
                    <span className="font-black text-rose-400 money-num">{formatMoney(b.remainingDue, settings)}</span>
                  </div>
                </div>

                {/* Menu Details */}
                <div className="text-xs text-stone-400 bg-stone-950/50 p-2.5 rounded-xl border border-stone-800/60">
                  <span className="font-bold text-stone-300 block mb-0.5">{isEn ? 'Menu Package:' : 'کھانے کا مینیو:'}</span>
                  <p className="line-clamp-2">{b.menuPackageDetails}</p>
                </div>

                {/* Actions */}
                <div className="flex items-center justify-between pt-1 border-t border-stone-800/60">
                  <div className="flex items-center gap-2">
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-green-500/20 hover:bg-green-500/30 text-green-400 text-xs font-bold transition-all border border-green-500/30"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      {isEn ? 'WhatsApp' : 'واٹس ایپ'}
                    </a>

                    <button
                      onClick={() => setPrintBooking(b)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 text-xs font-bold transition-all border border-amber-500/30 cursor-pointer"
                      title={isEn ? 'Print Banquet Agreement & Voucher' : 'معاہدہ و سلپ پرنٹ کریں'}
                    >
                      <Printer className="h-3.5 w-3.5" />
                      {isEn ? 'Print Voucher' : 'سلپ پرنٹ'}
                    </button>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    {b.status !== 'cancelled' && b.status !== 'completed' && b.remainingDue > 0 && (
                      payBookingId === b.id ? (
                        <span className="flex items-center gap-1">
                          <input type="number" min={0} value={payAmount} onChange={e => setPayAmount(e.target.value)} placeholder={String(b.remainingDue)} className="w-24 bg-stone-950 border border-stone-700 rounded-lg px-2 py-1.5 text-white font-mono text-xs" />
                          <button type="button" onClick={() => handleRecordPayment(b.id)} className="min-h-[40px] px-2.5 rounded-lg bg-emerald-600 text-white text-xs font-bold cursor-pointer">{isEn ? 'Save' : 'محفوظ'}</button>
                        </span>
                      ) : (
                        <button type="button" onClick={() => { setPayBookingId(b.id); setPayAmount(''); }} className="min-h-[40px] px-2.5 rounded-lg bg-emerald-600/20 text-emerald-300 border border-emerald-500/40 text-xs font-bold cursor-pointer">{isEn ? 'Record Payment' : 'ادائیگی درج'}</button>
                      )
                    )}
                    {b.status === 'tentative' && (
                      <button type="button" onClick={() => handleSetStatus(b, 'confirmed')} className="min-h-[40px] px-2.5 rounded-lg bg-amber-500/20 text-amber-300 border border-amber-500/40 text-xs font-bold cursor-pointer">{isEn ? 'Confirm' : 'تصدیق'}</button>
                    )}
                    {b.status === 'confirmed' && (
                      <button type="button" onClick={() => handleSetStatus(b, 'completed')} className="min-h-[40px] px-2.5 rounded-lg bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 text-xs font-bold cursor-pointer">{isEn ? 'Complete' : 'مکمل'}</button>
                    )}
                    {b.status !== 'cancelled' && (
                      <button type="button" onClick={() => handleSetStatus(b, 'cancelled')} className="min-h-[40px] px-2.5 rounded-lg bg-rose-500/15 text-rose-300 border border-rose-500/40 text-xs font-bold cursor-pointer">{isEn ? 'Cancel' : 'منسوخ'}</button>
                    )}
                    <button
                      onClick={() => handleOpenEdit(b)}
                      className="p-2 rounded-xl text-stone-400 hover:text-amber-400 hover:bg-stone-800 transition-colors cursor-pointer"
                    >
                      <Edit2 className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(b.id)}
                      className="p-2 rounded-xl text-stone-400 hover:text-rose-400 hover:bg-stone-800 transition-colors cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Add / Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-xs">
          <div className="bg-stone-900 border border-stone-800 rounded-3xl w-full max-w-xl overflow-hidden shadow-2xl max-h-[92dvh] flex flex-col">
            <div className="p-5 border-b border-stone-800 bg-stone-950/60 flex items-center justify-between">
              <h3 className="font-bold text-stone-100 text-sm">
                {editingBooking ? (isEn ? 'Edit Banquet Reservation' : 'بینکوئٹ بکنگ میں ترمیم') : (isEn ? 'New Banquet Booking' : 'نئی بینکوئٹ بکنگ')}
              </h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-1 rounded-lg text-stone-400 hover:text-stone-100 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-5 space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-stone-300 font-bold mb-1">
                    {isEn ? 'Customer Full Name' : 'گاہک کا نام'} *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.customerName}
                    onChange={(e) => setFormData({ ...formData, customerName: e.target.value })}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-stone-100 focus:ring-2 focus:ring-amber-500 outline-none"
                  />
                </div>

                <div>
                  <label className="block text-stone-300 font-bold mb-1">
                    {isEn ? 'WhatsApp Phone' : 'واٹس ایپ فون نمبر'} *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="0300-1234567"
                    value={formData.customerPhone}
                    onChange={(e) => setFormData({ ...formData, customerPhone: e.target.value })}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-stone-100 focus:ring-2 focus:ring-amber-500 outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-stone-300 font-bold mb-1">{isEn ? 'Customer CNIC' : 'کسٹمر شناختی کارڈ'}</label>
                  <input type="text" placeholder="35202-1234567-1" value={formData.customerCnic || ''} onChange={(e) => setFormData({ ...formData, customerCnic: e.target.value })} className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-stone-100 focus:ring-2 focus:ring-amber-500 outline-none" />
                </div>
                <div>
                  <label className="block text-stone-300 font-bold mb-1">{isEn ? 'Special Arrangements' : 'خصوصی انتظامات'}</label>
                  <input type="text" placeholder="Stage, sound, VIP lounge…" value={formData.specialArrangements || ''} onChange={(e) => setFormData({ ...formData, specialArrangements: e.target.value })} className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-stone-100 focus:ring-2 focus:ring-amber-500 outline-none" />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-stone-300 font-bold mb-1">
                    {isEn ? 'Event Type' : 'تقریب کی قسم'}
                  </label>
                  <select
                    value={formData.eventType}
                    onChange={(e) => setFormData({ ...formData, eventType: e.target.value as BanquetEventType })}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-stone-200 outline-none"
                  >
                    <option value="valima">Valima (ولیمہ)</option>
                    <option value="wedding">Barat / Wedding (بارات)</option>
                    <option value="birthday">Birthday (سالگرہ)</option>
                    <option value="corporate_dinner">Corporate Dinner (کارپوریٹ ڈنر)</option>
                    <option value="qawwali_night">Qawwali Night (محفل قوالی)</option>
                    <option value="get_together">Get-Together (تقریب)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-stone-300 font-bold mb-1">
                    {isEn ? 'Date' : 'تاریخ'}
                  </label>
                  <input
                    type="date"
                    value={formData.eventDate}
                    onChange={(e) => setFormData({ ...formData, eventDate: e.target.value })}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-stone-200 outline-none"
                  />
                  {formData.eventDate && formData.eventDate < new Date().toLocaleDateString('en-CA') && (
                    <p className="text-[10px] font-bold text-amber-400 mt-1">{isEn ? '⚠️ This date is in the past.' : '⚠️ یہ تاریخ گزر چکی ہے۔'}</p>
                  )}
                </div>

                <div>
                  <label className="block text-stone-300 font-bold mb-1">
                    {isEn ? 'Time Slot' : 'ٹائم سلاٹ'}
                  </label>
                  <select
                    value={formData.timeSlot}
                    onChange={(e) => setFormData({ ...formData, timeSlot: e.target.value as BanquetBooking['timeSlot'] })}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-stone-200 outline-none"
                  >
                    <option value="lunch">Lunch (دوپہر 1 تا 4)</option>
                    <option value="dinner">Dinner (رات 7 تا 11)</option>
                    <option value="full_day">Full Day (پورا دن)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-stone-300 font-bold mb-1">
                  {isEn ? 'Hall / Venue' : 'ہال یا مقام'}
                </label>
                <select
                  value={formData.hallName}
                  onChange={(e) => setFormData({ ...formData, hallName: e.target.value })}
                  className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-stone-200 outline-none"
                >
                  <option value="Grand Royal Banquet Hall (Hall A)">Grand Royal Banquet Hall (Hall A)</option>
                  <option value="Executive Banquet & Terrace (Hall B)">Executive Banquet & Terrace (Hall B)</option>
                  <option value="Rooftop Open Sky Lawn">Rooftop Open Sky Lawn</option>
                  <option value="VIP Private Hall">VIP Private Hall</option>
                  {customHalls.map(h => <option key={h} value={h}>{h}</option>)}
                </select>
                <div className="mt-1.5">
                  <InlineAdd
                    label={isEn ? 'Naya Hall Add Karein' : 'نیا ہال شامل کریں'}
                    title={isEn ? 'Naya Hall Add Karein' : 'نیا ہال شامل کریں'}
                    saveLabel={isEn ? 'Save & Select' : 'محفوظ کر کے منتخب کریں'}
                    cancelLabel={isEn ? 'Cancel' : 'منسوخ'}
                    fields={[{ key: 'name', label: isEn ? 'Hall / Venue Name' : 'ہال کا نام', required: true, placeholder: 'e.g. Garden Marquee' }]}
                    onSave={(v) => {
                      const hall = dataService.addCustomBanquetHall(v.name);
                      setCustomHalls(dataService.getCustomBanquetHalls());
                      setFormData(prev => ({ ...prev, hallName: hall }));
                    }}
                  />
                </div>
              </div>

              {/* Guest & Finance calculation */}
              <div className="grid grid-cols-1 min-[480px]:grid-cols-3 gap-3 p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/20">
                <div>
                  <label className="block text-stone-300 font-bold mb-1">
                    {isEn ? 'Guests Count' : 'تعداد مہمان'}
                  </label>
                  <input
                    type="number"
                    value={formData.guestCount}
                    onChange={(e) =>
                      handleGuestOrRateChange(Number(e.target.value), formData.perHeadRate || 2000, formData.advancePaid || 0)
                    }
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-stone-100 font-mono outline-none"
                  />
                </div>

                <div>
                  <label className="block text-stone-300 font-bold mb-1">
                    {isEn ? 'Per Head Rate' : 'فی کس ریٹ'}
                  </label>
                  <input
                    type="number"
                    value={formData.perHeadRate}
                    onChange={(e) =>
                      handleGuestOrRateChange(formData.guestCount || 100, Number(e.target.value), formData.advancePaid || 0)
                    }
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-stone-100 font-mono outline-none"
                  />
                </div>

                <div>
                  <label className="block text-stone-300 font-bold mb-1">
                    {isEn ? `Advance Paid (${settings.currencySymbol || settings.defaultCurrency || 'Rs.'})` : 'ایڈوانس وصولی'}
                  </label>
                  <input
                    type="number"
                    value={formData.advancePaid}
                    onChange={(e) =>
                      handleGuestOrRateChange(formData.guestCount || 100, formData.perHeadRate || 2000, Number(e.target.value))
                    }
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-emerald-400 font-mono font-bold outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-stone-300 font-bold mb-1">
                  {isEn ? 'Menu Package Details' : 'کھانے کا پیکیج و مینیو تفصیل'}
                </label>
                <textarea
                  rows={2}
                  value={formData.menuPackageDetails}
                  onChange={(e) => setFormData({ ...formData, menuPackageDetails: e.target.value })}
                  className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-stone-100 outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-stone-800">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-stone-700 text-stone-300 font-bold cursor-pointer"
                >
                  {isEn ? 'Cancel' : 'منسوخ'}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-stone-950 font-black cursor-pointer shadow-sm"
                >
                  {isEn ? 'Save Booking' : 'بکنگ محفوظ کریں'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable Banquet Agreement & Voucher Modal */}
      {printBooking && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-xs print-reset">
          <div className="bg-white text-stone-900 rounded-3xl w-full max-w-2xl overflow-hidden shadow-2xl max-h-[95vh] flex flex-col print-reset">
            <div className="p-4 bg-stone-100 border-b border-stone-200 flex items-center justify-between print:hidden">
              <span className="font-bold text-stone-700 text-xs">
                {isEn ? 'Banquet Contract & Payment Voucher Preview' : 'بینکوئٹ معاہدہ و رسید پرنٹ پریویو'}
              </span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => window.print()}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-stone-950 font-bold text-xs cursor-pointer shadow-xs"
                >
                  <Printer className="h-3.5 w-3.5" />
                  {isEn ? 'Print / Save PDF' : 'پرنٹ کریں'}
                </button>
                <button
                  onClick={() => setPrintBooking(null)}
                  className="p-1 rounded-lg text-stone-500 hover:text-stone-900 cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="p-4 sm:p-8 print:p-8 overflow-y-auto space-y-6 text-xs leading-relaxed font-sans print-area width-a4">
              {/* Banquet Top Header */}
              <div className="text-center border-b pb-4">
                <h2 className="text-xl font-black uppercase tracking-wider text-stone-900">
                  {settings.businessName || 'Grand Royal Banquet & Hotel Suites'}
                </h2>
                <p className="text-[11px] text-stone-600 font-medium">
                  {settings.address || 'Main Boulevard, Gulberg III, Lahore, Pakistan'} | Ph: {settings.phone || '042-35870000 / 0300-1234567'}
                </p>
                <div className="inline-block mt-3 px-4 py-1 rounded-full bg-stone-900 text-amber-400 font-bold text-xs tracking-wide">
                  OFFICIAL BANQUET BOOKING CONTRACT & RECEIPT (بینکوئٹ بکنگ معاہدہ)
                </div>
              </div>

              {/* Event & Booking Meta */}
              <div className="grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-4 border p-3 rounded-xl bg-stone-50 text-[11px]">
                <div>
                  <p><span className="text-stone-500 font-bold">Booking No:</span> <strong className="font-mono text-stone-900">{printBooking.bookingNumber}</strong></p>
                  <p><span className="text-stone-500 font-bold">Date of Booking:</span> {printBooking.createdAt}</p>
                  <p><span className="text-stone-500 font-bold">Venue / Hall:</span> <strong>{printBooking.hallName}</strong></p>
                </div>
                <div>
                  <p><span className="text-stone-500 font-bold">Event Type:</span> <strong className="capitalize">{printBooking.eventType.replace('_', ' ')}</strong></p>
                  <p><span className="text-stone-500 font-bold">Event Date:</span> <strong className="text-amber-800">{printBooking.eventDate}</strong></p>
                  <p><span className="text-stone-500 font-bold">Time Slot:</span> <strong className="capitalize">{printBooking.timeSlot}</strong></p>
                </div>
              </div>

              {/* Client Info */}
              <div className="border p-3 rounded-xl text-[11px]">
                <h4 className="font-bold text-stone-800 uppercase tracking-wider mb-1.5 border-b pb-1 text-[10px]">Client / Host Information</h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 print:grid-cols-3 gap-2">
                  <div>
                    <span className="text-stone-500 block text-[10px]">Client Name:</span>
                    <strong className="text-stone-900">{printBooking.customerName}</strong>
                  </div>
                  <div>
                    <span className="text-stone-500 block text-[10px]">Contact Mobile:</span>
                    <strong className="text-stone-900">{printBooking.customerPhone}</strong>
                  </div>
                  <div>
                    <span className="text-stone-500 block text-[10px]">CNIC Number:</span>
                    <span className="text-stone-900 font-mono">{printBooking.customerCnic || 'N/A'}</span>
                  </div>
                </div>
              </div>

              {/* Financial Calculation */}
              <div>
                <h4 className="font-bold text-stone-800 uppercase tracking-wider mb-1.5 text-[10px]">Financial Terms & Deposit Status</h4>
                <div className="overflow-x-auto max-w-full print:overflow-visible">
                <table className="w-full min-w-[480px] print:min-w-0 border-collapse border border-stone-300 text-center text-[11px]">
                  <thead>
                    <tr className="bg-stone-100 text-stone-700">
                      <th className="border border-stone-300 p-2">Guaranteed Guests</th>
                      <th className="border border-stone-300 p-2">Per Head Rate</th>
                      <th className="border border-stone-300 p-2">Total Contract Amount</th>
                      <th className="border border-stone-300 p-2 text-emerald-800 bg-emerald-50">Advance Paid</th>
                      <th className="border border-stone-300 p-2 text-rose-800 bg-rose-50">Remaining Due Balance</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="font-bold">
                      <td className="border border-stone-300 p-2">{printBooking.guestCount} persons</td>
                      <td className="border border-stone-300 p-2">{formatMoney(printBooking.perHeadRate, settings)}</td>
                      <td className="border border-stone-300 p-2">{formatMoney(printBooking.totalAmount, settings)}</td>
                      <td className="border border-stone-300 p-2 text-emerald-700 bg-emerald-50">{formatMoney(printBooking.advancePaid, settings)}</td>
                      <td className="border border-stone-300 p-2 text-rose-700 bg-rose-50">{formatMoney(printBooking.remainingDue, settings)}</td>
                    </tr>
                  </tbody>
                </table>
                </div>
              </div>

              {/* Menu Package & Special Arrangements */}
              <div className="grid grid-cols-2 gap-3 text-[11px]">
                <div className="border p-2.5 rounded-xl">
                  <span className="font-bold text-stone-800 block text-[10px] uppercase mb-1">Approved Menu Package:</span>
                  <p className="text-stone-700">{printBooking.menuPackageDetails || 'Standard Menu'}</p>
                </div>
                <div className="border p-2.5 rounded-xl">
                  <span className="font-bold text-stone-800 block text-[10px] uppercase mb-1">Special Arrangements:</span>
                  <p className="text-stone-700">{printBooking.specialArrangements || 'Standard hall illumination and sound setup.'}</p>
                </div>
              </div>

              {/* Terms & Regulations */}
              <div className="border border-dashed border-stone-300 p-3 rounded-xl bg-stone-50 text-[10px] text-stone-600 space-y-1">
                <span className="font-bold text-stone-800 block uppercase">Terms & Regulations (شرائط و ضوابط):</span>
                <p>1. 100% remaining balance must be cleared at least 2 days prior to the function date.</p>
                <p>2. Hall closing hours strictly comply with Punjab/Sindh Govt timings (e.g., 10:00 PM / 11:00 PM). Sound system must be turned off 30 mins before closing.</p>
                <p>3. Firearms, fireworks, and aerial firing are strictly illegal and prohibited in the banquet premises.</p>
                <p>4. Advance booking fee is non-refundable in case of cancellation within 15 days of event.</p>
              </div>

              {/* Signatures */}
              <div className="pt-8 grid grid-cols-2 gap-8 text-center text-xs">
                <div>
                  <div className="border-t border-stone-400 pt-1 font-bold text-stone-800">
                    Host / Client Signature
                  </div>
                  <span className="text-[10px] text-stone-500">دستخط گاہک / میزبان</span>
                </div>
                <div>
                  <div className="border-t border-stone-400 pt-1 font-bold text-stone-800">
                    Authorized Banquet Manager
                  </div>
                  <span className="text-[10px] text-stone-500">دستخط و مہر بینکوئٹ منیجر</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
