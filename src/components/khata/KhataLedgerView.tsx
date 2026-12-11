import React, { useState, useEffect, useMemo } from 'react';
import { dataService } from '../../services/dataService';
import { KhataTransaction, Employee, BanquetBooking, HotelGuest, RestaurantOrder } from '../../types';
import { useLanguage } from '../../context/LanguageContext';
import { formatMoney } from '../../utils/money';
import { BookOpen, Plus, CheckCircle2, Bike, Building2, Sparkles, ArrowUpRight, ArrowDownLeft, X } from 'lucide-react';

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

  const [payModal, setPayModal] = useState<{ entry: KhataTransaction; amount: number; method: 'cash' | 'card' | 'online' } | null>(null);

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
    () => banquets.filter(b => (b.status === 'confirmed' || b.status === 'tentative') && Number(b.remainingDue || 0) > 0),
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
    if (!newEntry.partyName.trim() || Number(newEntry.totalAmount) <= 0) return;
    dataService.saveKhataTransaction({
      id: `kht_${Date.now()}`,
      type: newEntry.type,
      partyName: newEntry.partyName.trim(),
      phone: newEntry.phone.trim(),
      description: newEntry.description.trim() || (newEntry.type === 'receivable' ? 'Customer Credit Bill' : 'Vendor / Mandi Supply Bill'),
      totalAmount: Number(newEntry.totalAmount),
      paidAmount: 0,
      date: new Date().toISOString().split('T')[0],
      status: 'open',
    });
    reloadAll();
    setAddModalOpen(false);
    setNewEntry({ type: 'receivable', partyName: '', phone: '', description: '', totalAmount: 0 });
  };

  const handleConfirmPayment = () => {
    if (!payModal || payModal.amount <= 0) return;
    dataService.recordKhataPayment(payModal.entry.id, payModal.amount, payModal.method);
    if (payModal.entry.type === 'payable') {
      dataService.saveExpense({
        id: `exp_kht_${Date.now()}`,
        title: `Vendor Payment: ${payModal.entry.partyName}`,
        category: 'groceries_spices',
        amount: payModal.amount,
        paymentMethod: payModal.method === 'card' ? 'bank_transfer' : payModal.method,
        paidTo: payModal.entry.partyName,
        date: new Date().toISOString().split('T')[0],
        time: new Date().toTimeString().slice(0, 5),
        notes: payModal.entry.description,
      });
    }
    reloadAll();
    setPayModal(null);
  };

  return (
    <div className="space-y-5 w-full max-w-[1600px] mx-auto">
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
            setAddModalOpen(true);
          }}
          className="px-4 py-2.5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 text-stone-950 font-black text-xs flex items-center gap-1.5 shadow-lg cursor-pointer self-start sm:self-auto"
        >
          <Plus className="h-4 w-4" />
          <span>{t('Add Khata Entry', 'نیا کھاتہ درج کریں')}</span>
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 space-y-1">
          <span className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
            <ArrowDownLeft className="h-4 w-4" />
            {t('Total Receivables (پیسے لینے ہیں)', 'کل وصول طلب (Receivables)')}
          </span>
          <div className="text-2xl font-black font-mono text-white">{formatMoney(totalReceivableAmt, settings)}</div>
          <p className="text-[11px] text-stone-400">{banquetDues.length} Banquets • {guestDues.length} Room Folios • {customReceivables.length} Custom Khata</p>
        </div>

        <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 space-y-1">
          <span className="text-xs font-bold text-rose-300 flex items-center gap-1.5">
            <ArrowUpRight className="h-4 w-4" />
            {t('Vendor / Mandi Payables (پیسے دینے ہیں)', 'سپلائر واجبات (Payables)')}
          </span>
          <div className="text-2xl font-black font-mono text-white">{formatMoney(totalPayableAmt, settings)}</div>
          <p className="text-[11px] text-stone-400">{customPayables.filter(p => p.status === 'open').length} Open Vendor Bills</p>
        </div>

        <div className="p-4 rounded-2xl bg-purple-500/10 border border-purple-500/30 space-y-1">
          <span className="text-xs font-bold text-purple-300 flex items-center gap-1.5">
            <Bike className="h-4 w-4" />
            {t('Unsettled Rider COD', 'رائیڈر کیش سیٹلمنٹ')}
          </span>
          <div className="text-2xl font-black font-mono text-white">
            {formatMoney(deliveryOrders.filter(o => !o.riderSettled).reduce((s, o) => s + (o.totalAmount || 0), 0), settings)}
          </div>
          <p className="text-[11px] text-stone-400">{deliveryOrders.filter(o => !o.riderSettled).length} Pending COD Handovers</p>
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
            className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer border transition-all ${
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
                <div key={b.id} className="p-4 rounded-2xl bg-stone-900 border border-stone-800 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-bold text-white flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                      <span>Banquet #{b.bookingNumber} — {b.customerName}</span>
                    </div>
                    <p className="text-stone-400 mt-0.5">{b.eventDate} • {b.guestCount} Guests • {b.customerPhone}</p>
                  </div>
                  <div className="text-end">
                    <span className="font-mono font-black text-emerald-400 text-sm">{formatMoney(b.remainingDue, settings)}</span>
                    <span className="block text-[10px] text-stone-500">Banquet Balance</span>
                  </div>
                </div>
              ))}
              {guestDues.map(({ guest, due }) => (
                <div key={guest.id} className="p-4 rounded-2xl bg-stone-900 border border-stone-800 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-bold text-white flex items-center gap-1.5">
                      <Building2 className="h-3.5 w-3.5 text-cyan-400" />
                      <span>Room #{guest.roomNumber} — {guest.fullName}</span>
                    </div>
                    <p className="text-stone-400 mt-0.5">Checked in {guest.checkInDate} • {guest.phone}</p>
                  </div>
                  <div className="text-end">
                    <span className="font-mono font-black text-emerald-400 text-sm">{formatMoney(due, settings)}</span>
                    <span className="block text-[10px] text-stone-500">Room Folio Due</span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {customReceivables.length > 0 && (
            <div className="p-4 rounded-2xl bg-stone-900 border border-stone-800 overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead>
                  <tr className="border-b border-stone-800 text-stone-400">
                    <th className="pb-2 text-start">Customer / Party</th>
                    <th className="pb-2 text-start">Description</th>
                    <th className="pb-2 text-end">Total</th>
                    <th className="pb-2 text-end">Paid</th>
                    <th className="pb-2 text-end">Remaining</th>
                    <th className="pb-2 text-end">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-800">
                  {customReceivables.map(entry => {
                    const rem = Math.max(0, entry.totalAmount - entry.paidAmount);
                    return (
                      <tr key={entry.id}>
                        <td className="py-2.5 font-bold text-white">{entry.partyName} {entry.phone ? `(${entry.phone})` : ''}</td>
                        <td className="py-2.5 text-stone-400">{entry.description}</td>
                        <td className="py-2.5 text-end font-mono">{formatMoney(entry.totalAmount, settings)}</td>
                        <td className="py-2.5 text-end font-mono text-emerald-400">{formatMoney(entry.paidAmount, settings)}</td>
                        <td className="py-2.5 text-end font-mono font-black text-amber-400">{formatMoney(rem, settings)}</td>
                        <td className="py-2.5 text-end">
                          {rem > 0 ? (
                            <button
                              type="button"
                              onClick={() => setPayModal({ entry, amount: rem, method: 'cash' })}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold text-[11px] cursor-pointer"
                            >
                              Receive Cash/Card
                            </button>
                          ) : (
                            <span className="text-emerald-400 font-bold">✓ Settled</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Payables Tab */}
      {subTab === 'payables' && (
        <div className="p-4 rounded-2xl bg-stone-900 border border-stone-800 overflow-x-auto">
          {customPayables.length === 0 ? (
            <div className="p-8 text-center text-xs text-stone-400">
              {t('No open supplier / Mandi payable accounts yet. Add one with "+ Add Khata Entry".', 'کوئی سپلائر ادائیگی کھاتہ درج نہیں ہے۔')}
            </div>
          ) : (
            <table className="w-full text-start text-xs">
              <thead>
                <tr className="border-b border-stone-800 text-stone-400">
                  <th className="pb-2 text-start">Vendor / Mandi Supplier</th>
                  <th className="pb-2 text-start">Bill / Notes</th>
                  <th className="pb-2 text-end">Total Bill</th>
                  <th className="pb-2 text-end">Paid</th>
                  <th className="pb-2 text-end">Remaining</th>
                  <th className="pb-2 text-end">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-800">
                {customPayables.map(entry => {
                  const rem = Math.max(0, entry.totalAmount - entry.paidAmount);
                  return (
                    <tr key={entry.id}>
                      <td className="py-2.5 font-bold text-white">{entry.partyName}</td>
                      <td className="py-2.5 text-stone-400">{entry.description}</td>
                      <td className="py-2.5 text-end font-mono">{formatMoney(entry.totalAmount, settings)}</td>
                      <td className="py-2.5 text-end font-mono text-emerald-400">{formatMoney(entry.paidAmount, settings)}</td>
                      <td className="py-2.5 text-end font-mono font-black text-rose-400">{formatMoney(rem, settings)}</td>
                      <td className="py-2.5 text-end">
                        {rem > 0 ? (
                          <button
                            type="button"
                            onClick={() => setPayModal({ entry, amount: rem, method: 'cash' })}
                            className="px-2.5 py-1 rounded-lg bg-rose-600 text-white font-bold text-[11px] cursor-pointer"
                          >
                            Pay Vendor
                          </button>
                        ) : (
                          <span className="text-emerald-400 font-bold">✓ Paid</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Rider COD Settlement Tab */}
      {subTab === 'riders' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {riders.map(rider => {
              const stats = dataService.getEmployeeStats(rider.id);
              return (
                <div key={rider.id} className="p-4 rounded-2xl bg-stone-900 border border-purple-500/30 text-xs space-y-1">
                  <div className="font-black text-white">{rider.name} ({rider.employeeId})</div>
                  <div className="flex justify-between text-stone-400">
                    <span>Dispatched Orders:</span>
                    <strong className="font-mono text-white">{stats?.totalOrders || 0}</strong>
                  </div>
                  <div className="flex justify-between text-stone-400">
                    <span>Unsettled COD:</span>
                    <strong className="font-mono text-amber-400">{formatMoney((stats as any)?.unsettledCod || 0, settings)}</strong>
                  </div>
                  <div className="flex justify-between text-stone-400">
                    <span>Delivery Fees Earned:</span>
                    <strong className="font-mono text-emerald-400">{formatMoney(stats?.totalCommission || 0, settings)}</strong>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="p-4 rounded-2xl bg-stone-900 border border-stone-800 overflow-x-auto">
            {deliveryOrders.length === 0 ? (
              <div className="p-8 text-center text-xs text-stone-400">
                No delivery dispatches recorded yet.
              </div>
            ) : (
              <table className="w-full text-start text-xs">
                <thead>
                  <tr className="border-b border-stone-800 text-stone-400">
                    <th className="pb-2 text-start">Order #</th>
                    <th className="pb-2 text-start">Rider</th>
                    <th className="pb-2 text-start">Customer</th>
                    <th className="pb-2 text-end">Delivery Fee</th>
                    <th className="pb-2 text-end">Bill Total</th>
                    <th className="pb-2 text-end">Settlement</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-800">
                  {deliveryOrders.map(ord => (
                    <tr key={ord.id}>
                      <td className="py-2.5 font-mono font-bold text-amber-400">#{ord.orderNumber}</td>
                      <td className="py-2.5 font-bold text-white">{ord.riderName || ord.riderId || 'Unassigned'}</td>
                      <td className="py-2.5 text-stone-400">{ord.customerName || 'Delivery'}</td>
                      <td className="py-2.5 text-end font-mono">{formatMoney(ord.deliveryFee || 0, settings)}</td>
                      <td className="py-2.5 text-end font-mono font-bold text-white">{formatMoney(ord.totalAmount, settings)}</td>
                      <td className="py-2.5 text-end">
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
                            className="px-2.5 py-1 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-bold text-[11px] cursor-pointer"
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
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-stone-900 border border-stone-800 rounded-3xl p-6 space-y-4">
            <div className="flex justify-between items-center pb-2 border-b border-stone-800">
              <h3 className="font-black text-white text-sm">{t('Add Khata Account Entry', 'نیا کھاتہ اندراج')}</h3>
              <button type="button" onClick={() => setAddModalOpen(false)} className="text-stone-400 hover:text-white"><X className="h-5 w-5" /></button>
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
                  value={newEntry.partyName}
                  onChange={e => setNewEntry({ ...newEntry, partyName: e.target.value })}
                  className="w-full p-2.5 rounded-xl bg-stone-950 border border-stone-700 text-white"
                  placeholder="e.g. Sabzi Mandi Supplier / Corporate Guest"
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
                  className="w-full p-2.5 rounded-xl bg-stone-950 border border-stone-700 text-amber-400 font-mono font-bold"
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
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setAddModalOpen(false)} className="px-4 py-2 rounded-xl bg-stone-800 text-stone-300 font-bold">Cancel</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-amber-500 text-stone-950 font-black">Save Entry</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Payment Modal */}
      {payModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-stone-900 border border-stone-800 rounded-3xl p-6 space-y-4 text-xs">
            <h3 className="font-black text-white text-sm">Record Payment — {payModal.entry.partyName}</h3>
            <div>
              <label className="block font-bold text-stone-300 mb-1">Amount</label>
              <input
                type="number"
                value={payModal.amount}
                onChange={e => setPayModal({ ...payModal, amount: Number(e.target.value) })}
                className="w-full p-2.5 rounded-xl bg-stone-950 border border-stone-700 text-emerald-400 font-mono font-bold"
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
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setPayModal(null)} className="px-4 py-2 rounded-xl bg-stone-800 text-stone-300 font-bold">Cancel</button>
              <button type="button" onClick={handleConfirmPayment} className="px-4 py-2 rounded-xl bg-emerald-600 text-white font-black">Confirm Payment</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
