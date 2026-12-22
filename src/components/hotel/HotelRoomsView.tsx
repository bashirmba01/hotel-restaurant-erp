import React, { useState, useEffect } from 'react';
import { HotelRoom, HotelGuest, RoomFolioItem, RoomType, RoomStatus } from '../../types';
import { dataService } from '../../services/dataService';
import { 
  Building2, 
  UserCheck, 
  Key, 
  CreditCard, 
  LogOut, 
  CheckCircle2, 
  Clock, 
  Sparkles, 
  Phone, 
  User, 
  Calendar, 
  Receipt, 
  Plus, 
  X,
  Printer
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { formatMoney } from '../../utils/money';

export const HotelRoomsView: React.FC = () => {
  const { isEn, t } = useLanguage();
  const settings = dataService.getSettings();

  const [hotelError, setHotelError] = useState('');
  const [rooms, setRooms] = useState<HotelRoom[]>(() => dataService.getHotelRooms());
  const [guests, setGuests] = useState<HotelGuest[]>(() => dataService.getGuests());
  const [selectedStatus, setSelectedStatus] = useState<string>('all');

  useEffect(() => {
    const syncHotel = () => {
      setRooms(dataService.getHotelRooms());
      setGuests(dataService.getGuests());
    };
    window.addEventListener('restaurant_db_ready', syncHotel);
    window.addEventListener('restaurant_data_updated', syncHotel);
    return () => {
      window.removeEventListener('restaurant_db_ready', syncHotel);
      window.removeEventListener('restaurant_data_updated', syncHotel);
    };
  }, []);

  // Check-In Modal State
  const [checkInModalOpen, setCheckInModalOpen] = useState(false);
  const [targetRoom, setTargetRoom] = useState<HotelRoom | null>(null);
  const [guestForm, setGuestForm] = useState({
    fullName: '',
    cnic: '',
    phone: '',
    city: '',
    totalGuests: 2,
    advanceDeposit: 5000,
    expectedDays: 2
  });

  // Folio Viewer Modal State
  const [folioModalOpen, setFolioModalOpen] = useState(false);
  const [activeGuestForFolio, setActiveGuestForFolio] = useState<HotelGuest | null>(null);
  const [checkoutPayMethod, setCheckoutPayMethod] = useState<'cash' | 'card' | 'online'>('cash');
  const [confirmCheckoutStep, setConfirmCheckoutStep] = useState(false);

  // Add New Room Modal State
  const [addRoomOpen, setAddRoomOpen] = useState(false);
  const [roomForm, setRoomForm] = useState<{ roomNumber: string; floorNumber: number; type: RoomType; basePricePerNight: number; capacity: number }>({
    roomNumber: '',
    floorNumber: 1,
    type: 'standard',
    basePricePerNight: 5500,
    capacity: 2,
  });

  const filteredRooms = rooms.filter(r => selectedStatus === 'all' || r.status === selectedStatus);

  const getStatusDetails = (status: RoomStatus) => {
    switch (status) {
      case 'available':
        return { label: isEn ? 'Available' : 'دستیاب', badge: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30', dot: 'bg-emerald-500' };
      case 'occupied':
        return { label: isEn ? 'Occupied' : 'مقیم', badge: 'bg-rose-500/10 text-rose-400 border-rose-500/30', dot: 'bg-rose-500' };
      case 'cleaning':
        return { label: isEn ? 'Cleaning' : 'صفائی جاری', badge: 'bg-amber-500/10 text-amber-400 border-amber-500/30', dot: 'bg-amber-500' };
      case 'maintenance':
        return { label: isEn ? 'Maintenance' : 'مرمت', badge: 'bg-stone-500/10 text-stone-400 border-stone-500/30', dot: 'bg-stone-500' };
    }
  };

  const handleOpenCheckIn = (room: HotelRoom) => {
    setTargetRoom(room);
    setCheckInModalOpen(true);
  };

  const handleConfirmCheckIn = (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetRoom || !guestForm.fullName) return;

    const now = new Date();
    const exp = new Date(now.getTime() + guestForm.expectedDays * 24 * 60 * 60 * 1000);

    try {
      dataService.checkInGuest({
        fullName: guestForm.fullName,
        cnic: guestForm.cnic,
        phone: guestForm.phone,
        city: guestForm.city,
        checkInDate: now.toISOString().replace('T', ' ').slice(0, 16),
        expectedCheckOutDate: exp.toISOString().replace('T', ' ').slice(0, 16),
        totalGuests: guestForm.totalGuests,
        advanceDeposit: guestForm.advanceDeposit,
        roomNumber: targetRoom.roomNumber
      });
    } catch (err: any) {
      setHotelError(err?.message || 'Check-in failed.');
      return;
    }
    setHotelError('');

    setRooms(dataService.getHotelRooms());
    setGuests(dataService.getGuests());
    setCheckInModalOpen(false);
    setGuestForm({
      fullName: '',
      cnic: '',
      phone: '',
      city: '',
      totalGuests: 2,
      advanceDeposit: 5000,
      expectedDays: 2
    });
  };

  const handleOpenFolio = (room: HotelRoom) => {
    const guest = guests.find(g => g.roomNumber === room.roomNumber && g.status === 'checked_in');
    if (guest) {
      setActiveGuestForFolio(guest);
      setCheckoutPayMethod('cash');
      setConfirmCheckoutStep(false);
      setFolioModalOpen(true);
    }
  };

  const [checkoutCollected, setCheckoutCollected] = useState<string>('');
  const handleCheckOut = (guestId: string, balanceDue: number) => {
    const collected = checkoutCollected.trim() === '' ? Math.max(0, balanceDue) : Number(checkoutCollected) || 0;
    const res = dataService.checkOutGuest(guestId, { amount: collected, method: checkoutPayMethod });
    if (res.ok) {
      setHotelError(res.refundDue > 0 ? `Refund due to guest: ${formatMoney(res.refundDue, settings)}` : '');
      setRooms(dataService.getHotelRooms());
      setGuests(dataService.getGuests());
      setFolioModalOpen(false);
      setActiveGuestForFolio(null);
      setConfirmCheckoutStep(false);
      setCheckoutCollected('');
    } else {
      setHotelError(res.error || 'Check-out blocked.');
    }
  };

  const handleAddRoomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomForm.roomNumber.trim()) return;
    const res = dataService.saveHotelRoom({
      id: `rm_${Date.now()}`,
      roomNumber: roomForm.roomNumber.trim(),
      floorNumber: Number(roomForm.floorNumber) || 1,
      type: roomForm.type,
      basePricePerNight: Number(roomForm.basePricePerNight) || 4500,
      capacity: Math.max(1, Number(roomForm.capacity) || 2),
      status: 'available',
      amenities: ['Air Conditioning', 'LED TV', 'Wi-Fi', 'Attached Bath'],
    });
    if (!res.ok) { setHotelError(res.error || 'Room could not be added.'); return; }
    setHotelError('');
    setRooms(dataService.getHotelRooms());
    setAddRoomOpen(false);
    setRoomForm({ roomNumber: '', floorNumber: 1, type: 'standard', basePricePerNight: 5500, capacity: 2 });
  };

  const handleToggleRoomStatus = (roomId: string, status: RoomStatus) => {
    dataService.updateRoomStatus(roomId, status);
    setRooms(dataService.getHotelRooms());
  };

  return (
    <div className="space-y-6">
      {hotelError && (
        <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/40 text-xs font-bold text-rose-300">{hotelError}</div>
      )}
      {/* Top Controls: Status Filters & Summary */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-3xl glass-card border border-amber-500/30 shadow-xl">
        <div className="flex items-center gap-2 flex-wrap">
          {[
            { id: 'all', label: t('All Rooms', 'تمام کمرے') },
            { id: 'available', label: t('Available', 'دستیاب') },
            { id: 'occupied', label: t('Occupied', 'مقیم مہمان') },
            { id: 'cleaning', label: t('Cleaning', 'صفائی') },
          ].map(f => (
            <button
              key={f.id}
              onClick={() => setSelectedStatus(f.id)}
              className={`min-h-[44px] px-3.5 py-2 rounded-2xl text-xs font-bold transition-all shrink-0 cursor-pointer ${
                selectedStatus === f.id
                  ? 'bg-amber-500 text-black shadow-lg shadow-amber-500/20'
                  : 'bg-stone-900 border border-stone-800 text-stone-400 hover:text-white'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3 text-xs font-bold flex-wrap">
          <span className="text-emerald-400">
            {t('Available', 'دستیاب')}: {rooms.filter(r => r.status === 'available').length}
          </span>
          <span className="text-rose-400">
            {t('Occupied', 'مقیم')}: {rooms.filter(r => r.status === 'occupied').length}
          </span>
          <span className="text-amber-400">
            {t('Cleaning', 'صفائی')}: {rooms.filter(r => r.status === 'cleaning').length}
          </span>
          <button
            type="button"
            onClick={() => setAddRoomOpen(true)}
            className="min-h-[44px] px-3.5 py-2 rounded-2xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-black flex items-center gap-1.5 cursor-pointer shadow-md"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{t('Add Room', 'نیا کمرہ شامل کریں')}</span>
          </button>
        </div>
      </div>

      {/* Hotel Rooms Grid - Large Desktop Proportions */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-4 sm:gap-5">
        {filteredRooms.map(room => {
          const status = getStatusDetails(room.status);
          const currentGuest = guests.find(g => g.roomNumber === room.roomNumber && g.status === 'checked_in');

          return (
            <div
              key={room.id}
              className={`p-4 sm:p-6 rounded-3xl glass-card neon-card border transition-all flex flex-col justify-between min-h-[260px] shadow-lg min-w-0 ${
                room.status === 'occupied'
                  ? 'border-rose-500/50 bg-rose-950/15 shadow-[0_0_25px_rgba(244,63,94,0.2)]'
                  : room.status === 'available'
                  ? 'border-stone-800 hover:border-emerald-500/60 hover:shadow-[0_0_20px_rgba(16,185,129,0.2)]'
                  : 'border-amber-500/40 bg-amber-950/15 shadow-[0_0_20px_rgba(245,158,11,0.15)]'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-3.5">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="h-12 w-12 rounded-2xl bg-stone-900 border-2 border-stone-800 flex items-center justify-center font-mono font-black text-base text-white shadow-inner shrink-0">
                      {room.roomNumber}
                    </div>
                    <div className="min-w-0">
                      <span className="text-sm font-black text-white block truncate leading-tight">
                        {t('Room', 'کمرہ')} {room.roomNumber}
                      </span>
                      <span className="text-[11px] text-stone-400 uppercase font-bold tracking-wide block truncate leading-tight mt-0.5" title={room.type.replace('_', ' ')}>
                        {room.type.replace('_', ' ')}
                      </span>
                    </div>
                  </div>

                  <span className={`px-3 py-1 rounded-full text-xs font-black border flex items-center gap-1.5 shrink-0 whitespace-nowrap ${status.badge}`}>
                    <span className={`h-2 w-2 rounded-full shrink-0 ${status.dot}`} />
                    {status.label}
                  </span>
                </div>

                <div className="p-3.5 rounded-2xl bg-stone-900/95 border border-stone-800 space-y-2 text-xs text-stone-300 mb-3.5">
                  <div className="flex justify-between items-center text-stone-300 text-xs">
                    <span className="text-stone-400">{t('Rent/Night', 'کرایہ فی رات')}:</span>
                    <span className="money-num font-black text-sm text-amber-400">{formatMoney(room.basePricePerNight, settings)}</span>
                  </div>
                  <div className="flex justify-between items-center text-stone-300 text-xs">
                    <span className="text-stone-400">{t('Floor & Capacity', 'فلور و گنجائش')}:</span>
                    <span className="font-bold">{t('Floor', 'فلور')} {room.floorNumber} ({room.capacity} {t('Persons', 'افراد')})</span>
                  </div>

                  {currentGuest && (
                    <div className="pt-2.5 mt-2.5 border-t border-stone-800 space-y-1.5">
                      <div className="flex items-center justify-between text-rose-400 font-bold text-xs">
                        <span className="flex items-center gap-1 font-bold">
                          <User className="h-3.5 w-3.5" />
                          {t('Guest', 'مہمان')}:
                        </span>
                        <span className="truncate font-black">{currentGuest.fullName}</span>
                      </div>
                      <div className="flex justify-between text-[11px] text-stone-400">
                        <span>{t('Check-In', 'چیک ان')}:</span>
                        <span className="font-mono">{currentGuest.checkInDate}</span>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="pt-2 border-t border-stone-800/90 space-y-2">
                {room.status === 'available' && (
                  <button
                    onClick={() => handleOpenCheckIn(room)}
                    className="w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs sm:text-sm shadow-md shadow-emerald-600/30 transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-2"
                  >
                    <Key className="h-4 w-4" />
                    {t('Guest Check-In', 'مہمان چیک ان کریں')}
                  </button>
                )}

                {room.status === 'occupied' && (
                  <button
                    onClick={() => handleOpenFolio(room)}
                    className="w-full py-3 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-black text-xs sm:text-sm shadow-md shadow-blue-600/30 transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-2"
                  >
                    <Receipt className="h-4 w-4" />
                    {t('View Folio', 'روم فولیو و بل دیکھیں')}
                  </button>
                )}

                {room.status === 'available' && (
                  <button
                    onClick={() => handleToggleRoomStatus(room.id, 'maintenance')}
                    className="w-full min-h-[44px] py-2.5 rounded-2xl bg-stone-800 hover:bg-stone-700 text-stone-300 font-bold text-xs cursor-pointer"
                  >
                    {t('Send to Maintenance', 'مرمت کے لیے بھیجیں')}
                  </button>
                )}

                {room.status === 'cleaning' && (
                  <button
                    onClick={() => {
                      dataService.updateRoomStatus(room.id, 'available');
                      setRooms(dataService.getHotelRooms());
                    }}
                    className="w-full py-3 rounded-2xl bg-amber-600 hover:bg-amber-500 text-black font-black text-xs sm:text-sm shadow-md transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-2"
                  >
                    <Sparkles className="h-4 w-4" />
                    {t('Mark Cleaned', 'کمرہ تیار ہے')}
                  </button>
                )}

                {room.status === 'maintenance' && (
                  <button
                    onClick={() => {
                      dataService.updateRoomStatus(room.id, 'available');
                      setRooms(dataService.getHotelRooms());
                    }}
                    className="w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs sm:text-sm shadow-md transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-2"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {t('Mark Ready / Maintenance Done', 'مرمت مکمل — دستیاب کریں')}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Guest Check-In Modal */}
      {checkInModalOpen && targetRoom && (
        <div 
          className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in"
          onClick={() => setCheckInModalOpen(false)}
        >
          <div 
            className="w-full max-w-lg bg-stone-900 rounded-3xl border border-amber-500/30 p-4 sm:p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto custom-scrollbar"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-stone-800">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-400">
                  <Key className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-white">
                    {t('Guest Check-In', 'نئے مہمان کا چیک ان')}
                  </h3>
                  <p className="text-xs text-stone-400">
                    {t('Room', 'کمرہ')} #{targetRoom.roomNumber} ({targetRoom.type.toUpperCase()}) - {formatMoney(targetRoom.basePricePerNight, settings)}/night
                  </p>
                </div>
              </div>
              <button
                onClick={() => setCheckInModalOpen(false)}
                className="p-1.5 rounded-xl text-stone-400 hover:text-white hover:bg-stone-800 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmCheckIn} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-300 mb-1">
                    {t('Full Name *', 'مہمان کا پورا نام *')}
                  </label>
                  <input
                    type="text"
                    required
                    placeholder={t('e.g. Malik Zeeshan Farooq', 'مثلاً: ملک ذیشان فاروق')}
                    value={guestForm.fullName}
                    onChange={(e) => setGuestForm({ ...guestForm, fullName: e.target.value })}
                    className="w-full bg-stone-800 border border-stone-700 rounded-xl px-3 py-2 text-xs text-white focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-300 mb-1">
                    {t('CNIC / Passport *', 'شناختی کارڈ نمبر (CNIC / Passport) *')}
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="37405-1234567-1"
                    value={guestForm.cnic}
                    onChange={(e) => setGuestForm({ ...guestForm, cnic: e.target.value })}
                    className="w-full bg-stone-800 border border-stone-700 rounded-xl px-3 py-2 text-xs text-white font-mono focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-300 mb-1">
                    {t('Contact Phone *', 'رابطہ فون نمبر *')}
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="0300-1234567"
                    value={guestForm.phone}
                    onChange={(e) => setGuestForm({ ...guestForm, phone: e.target.value })}
                    className="w-full bg-stone-800 border border-stone-700 rounded-xl px-3 py-2 text-xs text-white font-mono focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-300 mb-1">
                    {t('City / Address', 'شہر / پتہ')}
                  </label>
                  <input
                    type="text"
                    placeholder={t('Lahore, Islamabad...', 'لاہور، اسلام آباد...')}
                    value={guestForm.city}
                    onChange={(e) => setGuestForm({ ...guestForm, city: e.target.value })}
                    className="w-full bg-stone-800 border border-stone-700 rounded-xl px-3 py-2 text-xs text-white focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 sm:gap-3">
                <div className="min-w-0">
                  <label className="block text-xs font-semibold text-stone-300 mb-1">
                    {t('Total Guests', 'کل افراد')}
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={guestForm.totalGuests}
                    onChange={(e) => setGuestForm({ ...guestForm, totalGuests: Number(e.target.value) || 1 })}
                    className="w-full bg-stone-800 border border-stone-700 rounded-xl px-3 py-2 text-xs text-white font-mono focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-300 mb-1">
                    {t('Expected Stay (Days)', 'متوقع قیام (Days)')}
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={guestForm.expectedDays}
                    onChange={(e) => setGuestForm({ ...guestForm, expectedDays: Number(e.target.value) || 1 })}
                    className="w-full bg-stone-800 border border-stone-700 rounded-xl px-3 py-2 text-xs text-white font-mono focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-300 mb-1">
                    {t(`Advance Deposit (${settings.currencySymbol || settings.defaultCurrency || 'Rs.'})`, `ایڈوانس ڈپازٹ (${settings.currencySymbol || settings.defaultCurrency || 'Rs.'})`)}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={guestForm.advanceDeposit}
                    onChange={(e) => setGuestForm({ ...guestForm, advanceDeposit: Number(e.target.value) || 0 })}
                    className="w-full bg-stone-800 border border-stone-700 rounded-xl px-3 py-2 text-xs text-white font-mono focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              </div>

              <div className="pt-3">
                <button
                  type="submit"
                  className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-lg transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-2"
                >
                  <Key className="h-4 w-4" />
                  {t('Confirm Check-In', 'چیک ان مکمل کریں')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Room Folio & Checkout Modal */}
      {folioModalOpen && activeGuestForFolio && (
        <div 
          className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in"
          onClick={() => setFolioModalOpen(false)}
        >
          <div 
            className="w-full max-w-lg bg-stone-900 rounded-3xl border border-blue-500/30 p-4 sm:p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-stone-800">
              <div>
                <h3 className="font-bold text-base text-white">
                  {t(`Room Folio #${activeGuestForFolio.roomNumber}`, `کمرے کا کھاتہ و بل #${activeGuestForFolio.roomNumber}`)}
                </h3>
                <p className="text-xs text-stone-400">
                  {t('Guest', 'مہمان')}: <span className="text-white font-bold">{activeGuestForFolio.fullName}</span> ({activeGuestForFolio.phone})
                </p>
              </div>
              <button
                onClick={() => setFolioModalOpen(false)}
                className="p-1.5 rounded-xl text-stone-400 hover:text-white hover:bg-stone-800 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Folio Ledger Table */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-stone-400">{t('Folio Ledger Entries', 'تفصیلی اخراجات')}:</h4>
              <div className="p-3 rounded-2xl bg-stone-800/80 border border-stone-700 space-y-2">
                {dataService.getGuestFolio(activeGuestForFolio.id).map(item => (
                  <div key={item.id} className="flex justify-between items-center text-xs pb-1.5 border-b border-stone-700/60 last:border-0 last:pb-0">
                    <div>
                      <span className="font-bold text-white block">{item.description}</span>
                      <span className="text-[10px] text-stone-400">{item.date} • {item.category.toUpperCase()}</span>
                    </div>
                    <span className="money-num font-bold text-amber-400">{formatMoney(item.amount, settings)}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Calculations Summary */}
            {(() => {
              const folioItems = dataService.getGuestFolio(activeGuestForFolio.id);
              const totalCharges = folioItems.reduce((s, i) => s + i.amount, 0);
              const balanceDue = Math.max(0, totalCharges - activeGuestForFolio.advanceDeposit);

              return (
                <div className="p-3 rounded-2xl bg-stone-950 border border-stone-800 space-y-1.5 text-xs">
                  <div className="flex justify-between text-stone-400">
                    <span>{t('Total Charges (Room + Restaurant)', 'کل چارجز (روم کرایہ + ریستوران)')}:</span>
                    <span className="money-num">{formatMoney(totalCharges, settings)}</span>
                  </div>
                  <div className="flex justify-between text-emerald-400">
                    <span>{t('Advance Deposit Received', 'ایڈوانس ڈپازٹ وصول شدہ')}:</span>
                    <span className="money-num">-{formatMoney(activeGuestForFolio.advanceDeposit, settings)}</span>
                  </div>
                  <div className="flex justify-between text-base font-black text-white pt-2 border-t border-stone-800">
                    <span>{t('Net Balance Due', 'بقایا واجب الادا')}:</span>
                    <span className="money-num text-amber-400">{formatMoney(balanceDue, settings)}</span>
                  </div>

                  <div className="pt-3 space-y-2.5">
                    <div>
                      <label className="block text-[11px] font-bold text-stone-400 mb-1">
                        {t('Settlement Payment Method:', 'ادائیگی کا طریقہ منتخب کریں:')}
                      </label>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(['cash', 'card', 'online'] as const).map(m => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setCheckoutPayMethod(m)}
                            className={`py-2 rounded-xl font-bold capitalize border cursor-pointer ${
                              checkoutPayMethod === m
                                ? 'bg-emerald-600 text-white border-emerald-400'
                                : 'bg-stone-900 text-stone-400 border-stone-700'
                            }`}
                          >
                            {m === 'cash' ? 'Cash' : m === 'card' ? 'Card POS' : 'Online'}
                          </button>
                        ))}
                      </div>
                    </div>

                    {!confirmCheckoutStep ? (
                      <button
                        type="button"
                        onClick={() => setConfirmCheckoutStep(true)}
                        className="w-full py-3 rounded-xl bg-gradient-to-r from-rose-600 to-orange-600 hover:from-rose-500 hover:to-orange-500 text-white font-bold text-xs shadow-lg transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-2"
                      >
                        <LogOut className="h-4 w-4" />
                        {t('Settle & Check-Out', 'بل وصول کر کے چیک آؤٹ کریں')}
                      </button>
                    ) : (
                      <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/50 space-y-2">
                        <p className="text-[11px] text-rose-200 font-bold">
                          Balance due {formatMoney(balanceDue, settings)} — enter amount collected via {checkoutPayMethod.toUpperCase()} (blank = full balance) & check out Room #{activeGuestForFolio.roomNumber}:
                        </p>
                        <input
                          type="number" min={0} inputMode="decimal"
                          value={checkoutCollected}
                          onChange={e => setCheckoutCollected(e.target.value)}
                          placeholder={String(Math.max(0, balanceDue))}
                          className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-white font-mono text-xs"
                        />
                        {hotelError && <p className="text-[11px] font-bold text-rose-300">{hotelError}</p>}
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => setConfirmCheckoutStep(false)}
                            className="flex-1 py-2 rounded-lg bg-stone-800 text-stone-300 font-bold cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCheckOut(activeGuestForFolio.id, balanceDue)}
                            className="flex-1 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-black cursor-pointer"
                          >
                            Confirm Check-Out
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* Add Room Modal */}
      {addRoomOpen && (
        <div className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-md bg-stone-900 border border-amber-500/30 rounded-3xl p-4 sm:p-6 space-y-4 text-xs max-h-[92dvh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-stone-800">
              <h3 className="font-black text-white text-sm">{t('Add New Hotel Room', 'نیا ہوٹل کمرہ شامل کریں')}</h3>
              <button type="button" onClick={() => setAddRoomOpen(false)} className="text-stone-400 hover:text-white"><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={handleAddRoomSubmit} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-stone-300 mb-1">Room Number *</label>
                  <input type="text" required value={roomForm.roomNumber} onChange={e => setRoomForm({ ...roomForm, roomNumber: e.target.value })} placeholder="e.g. 401" className="w-full p-2.5 rounded-xl bg-stone-950 border border-stone-700 text-white font-mono" />
                </div>
                <div>
                  <label className="block font-bold text-stone-300 mb-1">Floor</label>
                  <input type="number" min={1} value={roomForm.floorNumber} onChange={e => setRoomForm({ ...roomForm, floorNumber: Number(e.target.value) })} className="w-full p-2.5 rounded-xl bg-stone-950 border border-stone-700 text-white font-mono" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-stone-300 mb-1">Room Type</label>
                  <select value={roomForm.type} onChange={e => setRoomForm({ ...roomForm, type: e.target.value as RoomType })} className="w-full p-2.5 rounded-xl bg-stone-950 border border-stone-700 text-white">
                    <option value="standard">Standard</option>
                    <option value="deluxe">Deluxe</option>
                    <option value="executive_suite">Executive Suite</option>
                    <option value="family_suite">Family Suite</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-stone-300 mb-1">Rent / Night ({settings.currencySymbol || settings.defaultCurrency || 'Rs.'})</label>
                  <input type="number" min={0} value={roomForm.basePricePerNight} onChange={e => setRoomForm({ ...roomForm, basePricePerNight: Number(e.target.value) })} className="w-full p-2.5 rounded-xl bg-stone-950 border border-stone-700 text-amber-400 font-mono font-bold" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-300 mb-1">{t('Capacity (persons)', 'گنجائش (افراد)')}</label>
                  <input type="number" min={1} max={20} value={roomForm.capacity} onChange={e => setRoomForm({ ...roomForm, capacity: Number(e.target.value) })} className="w-full p-2.5 rounded-xl bg-stone-950 border border-stone-700 text-white font-mono" />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setAddRoomOpen(false)} className="px-4 py-2 rounded-xl bg-stone-800 text-stone-300 font-bold">Cancel</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-amber-500 text-stone-950 font-black">Save Room</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
