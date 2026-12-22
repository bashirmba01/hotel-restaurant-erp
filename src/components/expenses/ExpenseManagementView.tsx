import React, { useState, useMemo, useEffect } from 'react';
import { ExpenseItem, ExpenseCategory } from '../../types';
import { dataService } from '../../services/dataService';
import { useLanguage } from '../../context/LanguageContext';
import {
  Wallet,
  Plus,
  Search,
  Filter,
  Trash2,
  Edit,
  DollarSign,
  TrendingDown,
  TrendingUp,
  Receipt,
  Calendar,
  Clock,
  Printer,
  X,
  Check,
  Tag,
  AlertTriangle,
  Building2,
  FileText,
  CreditCard,
  Banknote,
  Sparkles
} from 'lucide-react';
import { formatMoney } from '../../utils/money';
import { InlineAdd } from '../common/InlineAdd';

const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
const nextReceiptNumber = () => {
  const all = dataService.getExpenses();
  const seq = all.reduce((mx, x) => { const m = /EXP-(\d+)/.exec(x.receiptNumber || ''); return m ? Math.max(mx, Number(m[1])) : mx; }, 100);
  return `EXP-${seq + 1}`;
};

export const ExpenseManagementView: React.FC = () => {
  const { isEn, t } = useLanguage();
  const settings = dataService.getSettings();
  const [expenses, setExpenses] = useState<ExpenseItem[]>(() => dataService.getExpenses());
  useEffect(() => {
    const refresh = () => setExpenses(dataService.getExpenses());
    window.addEventListener('restaurant_data_updated', refresh);
    window.addEventListener('restaurant_db_ready', refresh);
    return () => {
      window.removeEventListener('restaurant_data_updated', refresh);
      window.removeEventListener('restaurant_db_ready', refresh);
    };
  }, []);
  const [search, setSearch] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<ExpenseCategory | 'all'>('all');
  const [selectedDateFilter, setSelectedDateFilter] = useState<'all' | 'today' | 'month'>('today');

  // Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<ExpenseItem | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<ExpenseItem | null>(null);

  // Form State
  const [formData, setFormData] = useState<Partial<ExpenseItem>>({
    title: '',
    category: 'raw_meat',
    amount: 1500,
    paymentMethod: 'cash',
    paidTo: '',
    date: localToday(),
    time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    receiptNumber: nextReceiptNumber(),
    notes: '',
    recordedBy: 'Admin / Cashier'
  });

  const [customCats, setCustomCats] = useState(() => dataService.getCustomExpenseCategories());
  const todayStr = localToday();
  const currentMonthStr = todayStr.slice(0, 7);

  // Filtered Expenses
  const filteredExpenses = useMemo(() => {
    return expenses.filter(exp => {
      const matchCat = selectedCategory === 'all' || exp.category === selectedCategory;
      const q = search.toLowerCase().trim();
      const matchSearch = !q || 
        exp.title.toLowerCase().includes(q) || 
        (exp.paidTo && exp.paidTo.toLowerCase().includes(q)) ||
        (exp.receiptNumber && exp.receiptNumber.toLowerCase().includes(q));

      let matchDate = true;
      if (selectedDateFilter === 'today') {
        matchDate = exp.date === todayStr;
      } else if (selectedDateFilter === 'month') {
        matchDate = exp.date?.startsWith(currentMonthStr);
      }

      return matchCat && matchSearch && matchDate;
    });
  }, [expenses, selectedCategory, search, selectedDateFilter, todayStr, currentMonthStr]);

  // Financial Stats
  const stats = useMemo(() => {
    return dataService.getExpenseStats();
  }, [expenses]);

  const handleOpenAdd = () => {
    setEditingExpense(null);
    setFormData({
      title: '',
      category: 'raw_meat',
      amount: 1000,
      paymentMethod: 'cash',
      paidTo: '',
      date: localToday(),
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      receiptNumber: nextReceiptNumber(),
      notes: '',
      recordedBy: 'Admin / Cashier'
    });
    setModalOpen(true);
  };

  const handleOpenEdit = (exp: ExpenseItem) => {
    setEditingExpense(exp);
    setFormData(exp);
    setModalOpen(true);
  };

  const [expError, setExpError] = useState('');
  const isLinkedExpense = (exp: ExpenseItem) => exp.id.startsWith('exp_kht_') || exp.id.startsWith('exp_restock_') || exp.id.startsWith('exp_adjust_');
  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.title?.trim() || !(Number(formData.amount) > 0)) { setExpError(isEn ? 'Title and a positive amount are required.' : 'عنوان اور مثبت رقم لازم ہے۔'); return; }
    if (editingExpense && isLinkedExpense(editingExpense)) { setExpError(isEn ? 'This expense is linked to Khata/Inventory — manage it from that screen.' : 'یہ خرچ کھاتہ/انوینٹری سے منسلک ہے — وہیں سے تبدیل کریں۔'); return; }
    if ((formData.date || '') > localToday() && !window.confirm(isEn ? 'This expense date is in the future. Save anyway?' : 'تاریخ مستقبل کی ہے۔ پھر بھی محفوظ کریں؟')) return;
    setExpError('');

    const expToSave: ExpenseItem = {
      id: editingExpense ? editingExpense.id : `exp_${Date.now()}`,
      title: formData.title.trim(),
      category: (formData.category as ExpenseCategory) || 'miscellaneous',
      amount: Number(formData.amount) || 0,
      paymentMethod: formData.paymentMethod || 'cash',
      paidTo: formData.paidTo?.trim() || undefined,
      date: formData.date || todayStr,
      time: formData.time || new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      receiptNumber: formData.receiptNumber?.trim() || undefined,
      notes: formData.notes?.trim() || undefined,
      recordedBy: formData.recordedBy?.trim() || 'Staff'
    };

    dataService.saveExpense(expToSave);
    setExpenses(dataService.getExpenses());
    setModalOpen(false);
  };

  const handleConfirmDelete = () => {
    if (!deleteConfirm) return;
    if (isLinkedExpense(deleteConfirm)) { setExpError(isEn ? 'Linked expenses cannot be deleted here — reverse them from Khata/Inventory.' : 'منسلک خرچ یہاں حذف نہیں ہو سکتا۔'); setDeleteConfirm(null); return; }
    dataService.deleteExpense(deleteConfirm.id);
    setExpenses(dataService.getExpenses());
    setDeleteConfirm(null);
  };

  const getCategoryDetails = (cat: ExpenseCategory) => {
    const map: Record<ExpenseCategory, { label: string; labelUrdu: string; color: string }> = {
      raw_meat: { label: 'Raw Meat & Chicken', labelUrdu: 'مرغی و گوشت', color: 'bg-rose-500/15 text-rose-400 border-rose-500/30' },
      vegetables: { label: 'Fresh Vegetables', labelUrdu: 'سبزیاں و سلاد', color: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' },
      dairy_milk: { label: 'Dairy & Pure Milk', labelUrdu: 'دودھ و دیسی گھی', color: 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30' },
      groceries_spices: { label: 'Groceries & Spices', labelUrdu: 'کریانہ و مصالحہ جات', color: 'bg-amber-500/15 text-amber-400 border-amber-500/30' },
      utilities_gas_electricity: { label: 'Gas / Power Utilities', labelUrdu: 'گیس و بجلی بلز', color: 'bg-orange-500/15 text-orange-400 border-orange-500/30' },
      staff_welfare_tea: { label: 'Staff Tea & Welfare', labelUrdu: 'اسٹاف چائے و ویلفیئر', color: 'bg-blue-500/15 text-blue-400 border-blue-500/30' },
      maintenance_repairs: { label: 'Repairs & Hardware', labelUrdu: 'مرمت و مینٹیننس', color: 'bg-purple-500/15 text-purple-400 border-purple-500/30' },
      packaging_disposables: { label: 'Packaging & Boxes', labelUrdu: 'ڈبے و پیکنگ', color: 'bg-yellow-500/15 text-yellow-400 border-yellow-500/30' },
      rent: { label: 'Building Rent', labelUrdu: 'عمارت کا کرایہ', color: 'bg-red-500/15 text-red-400 border-red-500/30' },
      miscellaneous: { label: 'Miscellaneous', labelUrdu: 'متفرق اخراجات', color: 'bg-stone-500/15 text-stone-400 border-stone-500/30' }
    };
    const custom = dataService.getCustomExpenseCategories().find(c => c.id === cat);
    return map[cat] || { label: custom?.label || cat, labelUrdu: custom?.label || cat, color: 'bg-stone-800 text-stone-300 border-stone-700' };
  };

  const CATEGORIES_LIST: { id: ExpenseCategory; label: string; labelUrdu: string }[] = [
    { id: 'raw_meat', label: 'Raw Meat & Chicken', labelUrdu: 'مرغی و گوشت' },
    { id: 'vegetables', label: 'Fresh Vegetables', labelUrdu: 'سبزیاں و سلاد' },
    { id: 'dairy_milk', label: 'Dairy & Pure Milk', labelUrdu: 'دودھ و دیسی گھی' },
    { id: 'groceries_spices', label: 'Groceries & Spices', labelUrdu: 'کریانہ و مصالحہ جات' },
    { id: 'utilities_gas_electricity', label: 'Gas & Power Bills', labelUrdu: 'گیس و بجلی بلز' },
    { id: 'staff_welfare_tea', label: 'Staff Tea & Welfare', labelUrdu: 'اسٹاف چائے و ویلفیئر' },
    { id: 'packaging_disposables', label: 'Packaging & Boxes', labelUrdu: 'ڈبے و پیکنگ' },
    { id: 'maintenance_repairs', label: 'Repairs & Maintenance', labelUrdu: 'مرمت و مینٹیننس' },
    { id: 'rent', label: 'Building Rent', labelUrdu: 'کرایہ' },
    { id: 'miscellaneous', label: 'Miscellaneous', labelUrdu: 'متفرق' },
    ...customCats.map(c => ({ id: c.id as ExpenseCategory, label: c.label, labelUrdu: c.label })),
  ];

  return (
    <div className="space-y-6">
      {/* Top Header & Add Expense Button */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-white flex items-center gap-2">
            <Wallet className="h-6 w-6 text-rose-400" />
            {t('Restaurant Daily Expenses (روزانہ اخراجات)', 'روزانہ اخراجات کا کھاتہ')}
          </h2>
          <p className="text-xs text-stone-400 mt-0.5">
            {t(
              'Track meat, vegetables, dairy, bills, and operational payouts with automatic net profit deduction.',
              'گوشت، سبزی، دودھ، یوٹیلٹی بلز اور متفرق اخراجات درج کریں تاکہ روزانہ خالص منافع آٹو معلوم ہو۔'
            )}
          </p>
        </div>

        <button
          onClick={handleOpenAdd}
          className="min-h-[48px] px-4 py-2.5 rounded-2xl bg-gradient-to-r from-rose-500 to-rose-600 hover:from-rose-400 hover:to-rose-500 text-white font-black text-xs sm:text-sm shadow-lg shadow-rose-500/20 transition-all active:scale-95 flex items-center gap-2 cursor-pointer self-start sm:self-auto"
        >
          <Plus className="h-4 w-4 stroke-[3]" />
          <span>{t('+ Record New Expense', '+ نیا خرچہ درج کریں')}</span>
        </button>
      </div>

      {/* Neon KPI Metric Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {/* Today Expenses */}
        <div className="p-4 sm:p-5 rounded-3xl glass-card neon-card min-w-0 overflow-hidden border border-rose-500/40 shadow-lg shadow-rose-500/10">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-xs font-bold text-stone-400">{t("Today's Expenses", 'آج کے کل اخراجات')}</span>
            <div className="p-2 rounded-xl bg-rose-500/15 text-rose-400">
              <TrendingDown className="h-4 w-4" />
            </div>
          </div>
          <span className="text-[22px] leading-tight sm:text-3xl font-black text-rose-400 money-num block break-words">
            {formatMoney(stats.todayExpenses, settings)}
          </span>
          <span className="text-[10px] text-stone-400 mt-1 block">
            {expenses.filter(e => e.date === todayStr).length} {t('entries recorded today', 'اندراجات برائے آج')}
          </span>
        </div>

        {/* This Month Expenses */}
        <div className="p-4 sm:p-5 rounded-3xl glass-card neon-card min-w-0 overflow-hidden border border-amber-500/40 shadow-lg shadow-amber-500/10">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-xs font-bold text-stone-400">{t('This Month Expenses', 'رواں ماہ کے اخراجات')}</span>
            <div className="p-2 rounded-xl bg-amber-500/15 text-amber-400">
              <Calendar className="h-4 w-4" />
            </div>
          </div>
          <span className="text-[22px] leading-tight sm:text-3xl font-black text-amber-400 money-num block break-words">
            {formatMoney(stats.thisMonthExpenses, settings)}
          </span>
          <span className="text-[10px] text-stone-400 mt-1 block">
            {t('Total Monthly Spend', 'ماہانہ کل لاگت')}
          </span>
        </div>

        {/* Today's Sales */}
        <div className="p-4 sm:p-5 rounded-3xl glass-card neon-card min-w-0 overflow-hidden border border-emerald-500/40 shadow-lg shadow-emerald-500/10">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-xs font-bold text-stone-400">{t("Today's Sales Revenue", 'آج کی کل سیلز')}</span>
            <div className="p-2 rounded-xl bg-emerald-500/15 text-emerald-400">
              <TrendingUp className="h-4 w-4" />
            </div>
          </div>
          <span className="text-[22px] leading-tight sm:text-3xl font-black text-emerald-400 money-num block break-words">
            {formatMoney(stats.todaySales, settings)}
          </span>
          <span className="text-[10px] text-stone-400 mt-1 block">
            {t('Restaurant Completed Orders', 'مکمل شدہ آرڈرز')}
          </span>
        </div>

        {/* Net Daily Profit (Sales - Expenses) */}
        <div className={`p-5 rounded-3xl glass-card neon-card border shadow-lg ${
          stats.netProfitToday >= 0 
            ? 'border-cyan-500/40 shadow-cyan-500/10' 
            : 'border-red-500/40 shadow-red-500/10'
        }`}>
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-xs font-bold text-stone-400">{t('Net Daily Profit (خالص منافع)', 'آج کا خالص منافع')}</span>
            <div className="p-2 rounded-xl bg-cyan-500/15 text-cyan-400">
              <Sparkles className="h-4 w-4" />
            </div>
          </div>
          <span className={`text-[22px] leading-tight sm:text-3xl font-black money-num block break-words ${stats.netProfitToday >= 0 ? 'text-cyan-400' : 'text-rose-400'}`}>
            {formatMoney(stats.netProfitToday, settings)}
          </span>
          <span className="text-[10px] text-stone-400 mt-1 block">
            {t(`Sales minus Food Cost (${formatMoney(stats.todayFoodCost || 0, settings)}) & Expenses`, `آمدنی منہا فوڈ کاسٹ (${formatMoney(stats.todayFoodCost || 0, settings)}) و اخراجات`)}
          </span>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="p-4 rounded-3xl glass-card border border-stone-800 shadow-xl space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* Search Box */}
          <div className="relative flex-1 min-w-0 w-full sm:max-w-md">
            <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-stone-400" />
            <input
              type="text"
              placeholder={t('Search by title, vendor, or voucher #...', 'عنوان، سپلائر یا رسید نمبر سے تلاش کریں...')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full min-h-[44px] bg-stone-900 border border-stone-700 rounded-xl ps-9 pe-3 py-2 text-xs text-white placeholder-stone-500 focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
          </div>

          {/* Date Filter Pills */}
          <div className="flex items-center gap-1.5 p-1 rounded-xl bg-stone-900 border border-stone-800 self-start sm:self-auto max-w-full overflow-x-auto custom-scrollbar">
            <button
              onClick={() => setSelectedDateFilter('today')}
              className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                selectedDateFilter === 'today'
                  ? 'bg-rose-500 text-white shadow-xs'
                  : 'text-stone-400 hover:text-white'
              }`}
            >
              {t('Today', 'آج')}
            </button>
            <button
              onClick={() => setSelectedDateFilter('month')}
              className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                selectedDateFilter === 'month'
                  ? 'bg-rose-500 text-white shadow-xs'
                  : 'text-stone-400 hover:text-white'
              }`}
            >
              {t('This Month', 'رواں ماہ')}
            </button>
            <button
              onClick={() => setSelectedDateFilter('all')}
              className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                selectedDateFilter === 'all'
                  ? 'bg-rose-500 text-white shadow-xs'
                  : 'text-stone-400 hover:text-white'
              }`}
            >
              {t('All Time', 'تمام')}
            </button>
          </div>
        </div>

        {/* Category Filter Chips */}
        <div className="flex flex-wrap items-center gap-1.5 pb-1">
          <button
            onClick={() => setSelectedCategory('all')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 transition-all cursor-pointer border ${
              selectedCategory === 'all'
                ? 'bg-rose-500 text-white border-rose-400'
                : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-white'
            }`}
          >
            {t('All Categories', 'تمام کیٹیگریز')}
          </button>

          {CATEGORIES_LIST.map(cat => (
            <button
              key={cat.id}
              onClick={() => setSelectedCategory(cat.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 transition-all cursor-pointer border ${
                selectedCategory === cat.id
                  ? 'bg-rose-500 text-white border-rose-400'
                  : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-white'
              }`}
            >
              {isEn ? cat.label : cat.labelUrdu}
            </button>
          ))}
        </div>
      </div>

      {/* Expenses Table */}
      <div className="p-4 sm:p-5 rounded-3xl glass-card border border-stone-800 shadow-xl overflow-hidden">
        <div className="pb-3 mb-3 border-b border-stone-800 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-black text-sm text-white flex items-center gap-2">
            <Receipt className="h-4 w-4 text-rose-400" />
            {t('Itemized Expense Roster', 'اخراجات کی تفصیل')} ({filteredExpenses.length})
          </h3>
          <span className="text-xs money-num font-bold text-rose-400">
            {t('Total Filtered:', 'منتخب ٹوٹل:')} {formatMoney(filteredExpenses.reduce((s, e) => s + e.amount, 0), settings)}
          </span>
        </div>

        {filteredExpenses.length === 0 ? (
          <div className="text-center py-12 text-stone-500 text-xs space-y-2">
            <Wallet className="h-10 w-10 mx-auto opacity-30 text-rose-400" />
            <p>{t('No expenses found for this filter.', 'اس فلٹر کے تحت کوئی خرچہ نہیں ملا۔')}</p>
          </div>
        ) : (
          <div className="overflow-x-auto max-w-full">
          <table className="w-full min-w-[680px] text-start text-xs">
            <thead>
              <tr className="border-b border-stone-800 text-stone-400 font-bold">
                <th className="pb-2.5 pe-3 text-start sticky-col bg-stone-900 whitespace-nowrap">{t('Date & Time', 'تاریخ و وقت')}</th>
                <th className="pb-2.5 text-start">{t('Expense Title / Item', 'خرچے کا عنوان')}</th>
                <th className="pb-2.5 text-start">{t('Category', 'کیٹگری')}</th>
                <th className="pb-2.5 text-start">{t('Paid To / Vendor', 'ادائیگی برائے')}</th>
                <th className="pb-2.5 text-center">{t('Payment Method', 'طریقہ ادائیگی')}</th>
                <th className="pb-2.5 text-center">{t(`Amount (${settings.currencySymbol || settings.defaultCurrency || 'Rs.'})`, 'رقم')}</th>
                <th className="pb-2.5 text-end">{t('Actions', 'اقدامات')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-800/60">
              {filteredExpenses.map(exp => {
                const catInfo = getCategoryDetails(exp.category);

                return (
                  <tr key={exp.id} className="hover:bg-stone-900/60 transition-colors">
                    <td className="py-3 pe-3 text-stone-400 font-mono text-[11px] sticky-col bg-stone-900 whitespace-nowrap">
                      <div>{exp.date}</div>
                      <div className="text-[10px] text-stone-500">{exp.time}</div>
                    </td>

                    <td className="py-3">
                      <span className="font-bold text-white block">{exp.title}</span>
                      {exp.receiptNumber && (
                        <span className="text-[10px] font-mono text-stone-400 block">
                          Voucher: {exp.receiptNumber}
                        </span>
                      )}
                      {exp.notes && (
                        <span className="text-[10px] text-stone-500 italic block">
                          {exp.notes}
                        </span>
                      )}
                    </td>

                    <td className="py-3">
                      <span className={`px-2.5 py-0.5 rounded-lg text-[10px] font-bold border ${catInfo.color}`}>
                        {isEn ? catInfo.label : catInfo.labelUrdu}
                      </span>
                    </td>

                    <td className="py-3 text-stone-300 font-medium">
                      {exp.paidTo || 'N/A'}
                    </td>

                    <td className="py-3 text-center">
                      <span className="px-2 py-0.5 rounded-md bg-stone-800 text-stone-300 text-[10px] font-bold uppercase border border-stone-700">
                        {exp.paymentMethod.replace('_', ' ')}
                      </span>
                    </td>

                    <td className="py-3 text-center money-num font-black text-rose-400 text-sm">
                      {formatMoney(exp.amount, settings)}
                    </td>

                    <td className="py-3 text-end">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => handleOpenEdit(exp)}
                          className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-stone-400 hover:text-amber-400 hover:bg-stone-800 transition-colors cursor-pointer"
                          title={t('Edit Expense', 'ترمیم کریں')}
                        >
                          <Edit className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => setDeleteConfirm(exp)}
                          className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-stone-400 hover:text-rose-400 hover:bg-stone-800 transition-colors cursor-pointer"
                          title={t('Delete Expense', 'حذف کریں')}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        )}
      </div>

      {/* Add / Edit Expense Modal */}
      {modalOpen && (
        <div 
          className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in"
          onClick={() => setModalOpen(false)}
        >
          <div 
            className="w-full max-w-lg bg-stone-900 rounded-3xl border border-rose-500/40 p-4 sm:p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-stone-800">
              <div className="flex items-center gap-2">
                <Wallet className="h-5 w-5 text-rose-400" />
                <h3 className="font-bold text-base text-white">
                  {editingExpense ? t('Edit Expense Entry', 'خرچے کا اندراج ترمیم کریں') : t('Record New Restaurant Expense', 'نیا خرچہ درج کریں')}
                </h3>
              </div>
              <button
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-xl text-stone-400 hover:text-white hover:bg-stone-800 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-3.5 text-xs">
              <div>
                <label className="block text-stone-300 font-bold mb-1">
                  {t('Expense Title / Description', 'خرچے کا عنوان و تفصیل')} *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. 35kg Fresh Chicken, Mandi Vegetables, Sui Gas refill"
                  value={formData.title}
                  onChange={e => setFormData({ ...formData, title: e.target.value })}
                  className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-white text-xs font-bold focus:ring-2 focus:ring-rose-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-stone-300 font-bold mb-1">
                    {t('Category', 'کیٹگری')} *
                  </label>
                  <select
                    value={formData.category}
                    onChange={e => setFormData({ ...formData, category: e.target.value as ExpenseCategory })}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-white font-bold cursor-pointer focus:ring-2 focus:ring-rose-500"
                  >
                    {CATEGORIES_LIST.map(cat => (
                      <option key={cat.id} value={cat.id}>
                        {cat.label} ({cat.labelUrdu})
                      </option>
                    ))}
                  </select>
                  <div className="mt-1.5">
                    <InlineAdd
                      label={t('Nayi Category Add Karein', 'نئی کیٹیگری شامل کریں')}
                      title={t('Nayi Category Add Karein', 'نئی کیٹیگری شامل کریں')}
                      saveLabel={t('Save & Select', 'محفوظ کر کے منتخب کریں')}
                      cancelLabel={t('Cancel', 'منسوخ')}
                      fields={[{ key: 'name', label: t('Category Name', 'کیٹیگری کا نام'), required: true, placeholder: 'e.g. Generator Diesel' }]}
                      onSave={(v) => {
                        const cat = dataService.addCustomExpenseCategory(v.name);
                        setCustomCats(dataService.getCustomExpenseCategories());
                        setFormData(prev => ({ ...prev, category: cat.id as ExpenseCategory }));
                      }}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-stone-300 font-bold mb-1">
                    {t(`Amount (${settings.currencySymbol || settings.defaultCurrency || 'Rs.'})`, `رقم (${settings.currencySymbol || settings.defaultCurrency || 'روپے'})`)} *
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={formData.amount}
                    onChange={e => setFormData({ ...formData, amount: Number(e.target.value) || 0 })}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-rose-400 font-mono font-black text-sm focus:ring-2 focus:ring-rose-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-stone-300 font-bold mb-1">
                    {t('Payment Mode', 'طریقہ ادائیگی')}
                  </label>
                  <select
                    value={formData.paymentMethod}
                    onChange={e => setFormData({ ...formData, paymentMethod: e.target.value as any })}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-white cursor-pointer focus:ring-2 focus:ring-rose-500"
                  >
                    <option value="cash">Cash (کیش)</option>
                    <option value="bank_transfer">Bank Transfer (بینک)</option>
                    <option value="online">Online / EasyPaisa / JazzCash</option>
                    <option value="petty_cash">Petty Cash (چھوٹا کیش)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-stone-300 font-bold mb-1">
                    {t('Paid To / Vendor / Person', 'ادائیگی برائے (سپلائر)')}
                  </label>
                  <input
                    type="text"
                    list="expense-known-suppliers"
                    placeholder="e.g. Haji Poultry, Sabzi Mandi"
                    value={formData.paidTo}
                    onChange={e => setFormData({ ...formData, paidTo: e.target.value })}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-white"
                  />
                  <datalist id="expense-known-suppliers">
                    {[...new Set([...expenses.map(e => e.paidTo).filter(Boolean), ...dataService.getRawMaterials().map(r => r.supplier).filter(Boolean)])].map(name => (
                      <option key={name as string} value={name as string} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-stone-300 font-bold mb-1">
                    {t('Date', 'تاریخ')}
                  </label>
                  <input
                    type="date"
                    value={formData.date}
                    onChange={e => setFormData({ ...formData, date: e.target.value })}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-white font-mono"
                  />
                </div>

                <div>
                  <label className="block text-stone-300 font-bold mb-1">
                    {t('Voucher / Bill #', 'رسید / واؤچر نمبر')}
                  </label>
                  <input
                    type="text"
                    value={formData.receiptNumber}
                    onChange={e => setFormData({ ...formData, receiptNumber: e.target.value })}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-white font-mono"
                    placeholder="REC-001"
                  />
                </div>
              </div>

              <div>
                <label className="block text-stone-300 font-bold mb-1">
                  {t('Additional Notes', 'اضافی نوٹس')}
                </label>
                <textarea
                  rows={2}
                  value={formData.notes}
                  onChange={e => setFormData({ ...formData, notes: e.target.value })}
                  className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-white resize-none"
                  placeholder={t('Item weight, quality, or invoice reference...', 'وزن، کوالٹی یا بل حوالہ...')}
                />
              </div>

              <div className="pt-3 border-t border-stone-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 font-bold cursor-pointer"
                >
                  {t('Cancel', 'منسوخ')}
                </button>
                <button
                  type="submit"
                  className="px-6 py-2 rounded-xl bg-gradient-to-r from-rose-500 to-rose-600 hover:from-rose-400 hover:to-rose-500 text-white font-black shadow-md cursor-pointer"
                >
                  {t('Save Expense', 'خرچہ محفوظ کریں')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirm Modal */}
      {deleteConfirm && (
        <div 
          className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in"
          onClick={() => setDeleteConfirm(null)}
        >
          <div 
            className="w-full max-w-sm bg-stone-900 rounded-3xl border border-rose-500/50 p-4 sm:p-6 shadow-2xl space-y-4 text-center max-h-[92dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-12 rounded-2xl bg-rose-500/20 text-rose-400 border border-rose-500/40 flex items-center justify-center mx-auto">
              <AlertTriangle className="h-6 w-6" />
            </div>

            <div>
              <h3 className="text-base font-black text-white">
                {t('Delete Expense Entry?', 'کیا آپ یہ خرچہ حذف کرنا چاہتے ہیں؟')}
              </h3>
              <p className="text-xs text-rose-400 font-bold mt-1">
                {deleteConfirm.title} ({formatMoney(deleteConfirm.amount, settings)})
              </p>
              <p className="text-[11px] text-stone-400 mt-1">
                {t('This entry will be permanently removed from financial reports.', 'یہ اندراج کھاتے سے مستقل طور پر خارج ہو جائے گا۔')}
              </p>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black text-xs shadow-md transition-all active:scale-95 cursor-pointer"
              >
                {t('Yes, Delete', 'ہاں، حذف کریں')}
              </button>
              <button
                type="button"
                onClick={() => setDeleteConfirm(null)}
                className="px-4 py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-bold cursor-pointer"
              >
                {t('Cancel', 'منسوخ')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
