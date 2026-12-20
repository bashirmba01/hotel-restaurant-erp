import React, { useState, useRef } from 'react';
import { Employee, EmployeeRole, RestaurantOrder } from '../../types';
import { dataService } from '../../services/dataService';
import { useLanguage } from '../../context/LanguageContext';
import { formatMoney } from '../../utils/money';
import {
  Users,
  UserCheck,
  UserPlus,
  DollarSign,
  Receipt,
  Percent,
  Wallet,
  Phone,
  Calendar,
  Sparkles,
  Edit,
  Trash2,
  X,
  Check,
  Printer,
  ShoppingBag,
  UtensilsCrossed,
  FileText,
  BadgeCheck,
  Upload,
  Key,
  Lock,
  Eye,
  EyeOff,
  Mail,
  Image as ImageIcon
} from 'lucide-react';

export const StaffManagementView: React.FC = () => {
  const { isEn, t } = useLanguage();
  const settings = dataService.getSettings();
  const [employees, setEmployees] = useState<Employee[]>(() => dataService.getEmployees());
  const [orders] = useState<RestaurantOrder[]>(() => dataService.getOrders());

  // Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [showStaffPin, setShowStaffPin] = useState(false);
  const [editingEmp, setEditingEmp] = useState<Employee | null>(null);

  // Detail Drawer for Staff Orders
  const [selectedStaffForOrders, setSelectedStaffForOrders] = useState<Employee | null>(null);
  const [salarySlipEmployee, setSalarySlipEmployee] = useState<Employee | null>(null);

  const avatarFileInputRef = useRef<HTMLInputElement>(null);

  const PRESET_STAFF_AVATARS = [
    { label: 'Captain', url: 'https://images.unsplash.com/photo-1560250097-0b93528c311a?w=150&auto=format&fit=crop&q=80' },
    { label: 'Senior Waiter', url: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80' },
    { label: 'Waiter', url: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150&auto=format&fit=crop&q=80' },
    { label: 'Chef', url: 'https://images.unsplash.com/photo-1577219491135-ce391730fb2c?w=150&auto=format&fit=crop&q=80' },
    { label: 'Cashier', url: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=150&auto=format&fit=crop&q=80' },
    { label: 'Female Waiter', url: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=150&auto=format&fit=crop&q=80' }
  ];

  // Form State
  const [formData, setFormData] = useState<Partial<Employee>>({
    employeeId: dataService.nextEmployeeId(),
    name: '',
    nameUrdu: '',
    role: 'waiter',
    phone: '',
    email: '',
    cnic: '',
    loginPin: `${Math.floor(1000 + Math.random() * 9000)}`,
    loginPassword: `${Math.floor(1000 + Math.random() * 9000)}`,
    baseSalary: 25000,
    commissionRate: 2.5,
    isActive: true,
    joiningDate: new Date().toISOString().split('T')[0]
  });

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      setFormData(prev => ({ ...prev, avatarUrl: ev.target?.result as string }));
    };
    reader.readAsDataURL(file);
  };

  const handleOpenAdd = () => {
    setShowStaffPin(false);
    setEditingEmp(null);
    const pin = `${Math.floor(1000 + Math.random() * 9000)}`;
    setFormData({
      employeeId: dataService.nextEmployeeId(),
      name: '',
      nameUrdu: '',
      role: 'waiter',
      phone: '',
      email: '',
      cnic: '',
      loginPin: pin,
      loginPassword: pin,
      baseSalary: 25000,
      commissionRate: 2.5,
      isActive: true,
      joiningDate: new Date().toISOString().split('T')[0]
    });
    setModalOpen(true);
  };

  const handleOpenEdit = (emp: Employee) => {
    setShowStaffPin(false);
    setEditingEmp(emp);
    // Round 15 (D4): PIN field starts blank on edit; blank keeps the
    // existing PIN (saveEmployee preserves the stored verifier).
    setFormData({ ...emp, loginPin: '', loginPassword: '' });
    setModalOpen(true);
  };

  const [staffFormError, setStaffFormError] = useState('');
  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name?.trim() || !formData.employeeId) return;
    const pin = (formData.loginPin || '').trim();
    if (pin && !/^\d{4}$/.test(pin)) {
      setStaffFormError(isEn ? 'PIN must be exactly 4 digits.' : 'پن ٹھیک 4 ہندسوں کا ہونا چاہیے۔');
      return;
    }
    if ((Number(formData.baseSalary) || 0) < 0) { setStaffFormError('Salary cannot be negative.'); return; }
    const comm = Number(formData.commissionRate) || 0;
    if (comm < 0 || comm > 100) { setStaffFormError('Commission must be between 0 and 100%.'); return; }
    setStaffFormError('');

    const empToSave: Employee = {
      id: editingEmp ? editingEmp.id : `emp_${Date.now()}`,
      employeeId: formData.employeeId!,
      name: formData.name!,
      nameUrdu: formData.nameUrdu || formData.name!,
      role: (formData.role as EmployeeRole) || 'waiter',
      phone: formData.phone || '',
      email: formData.email || '',
      cnic: formData.cnic || '',
      // No default PIN is ever invented: blank means "not set yet" and the
      // employee cannot log in until a PIN is explicitly entered here.
      loginPin: formData.loginPin || undefined,
      loginPassword: formData.loginPassword || formData.loginPin || undefined,
      baseSalary: Math.max(0, Number(formData.baseSalary) || 0),
      commissionRate: Math.max(0, Math.min(100, Number(formData.commissionRate) || 0)),
      isActive: formData.isActive ?? true,
      joiningDate: formData.joiningDate || new Date().toISOString().split('T')[0],
      avatarUrl: formData.avatarUrl || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80'
    };

    dataService.saveEmployee(empToSave);
    setEmployees(dataService.getEmployees());
    setModalOpen(false);
  };

  // Round 15 (D3): the native confirm dialog is silently blocked in
  // embedded browsers, making Delete a no-op. Use an in-app modal.
  const [deleteTarget, setDeleteTarget] = useState<Employee | null>(null);
  const handleDelete = (emp: Employee) => setDeleteTarget(emp);
  const confirmDelete = () => {
    if (!deleteTarget) return;
    const res = dataService.deleteEmployee(deleteTarget.id);
    if (!res.ok) setStaffFormError(res.error || 'Staff member could not be deleted.');
    setEmployees(dataService.getEmployees());
    setDeleteTarget(null);
  };

  // Staff calculations
  const staffStats = employees.map(emp => {
    const stats = dataService.getEmployeeStats(emp.id) || {
      totalOrders: 0,
      totalSales: 0,
      totalCommission: 0,
      baseSalary: emp.baseSalary,
      netPayout: emp.baseSalary,
      orders: []
    };
    return { emp, ...stats };
  });

  const overallTotalOrders = staffStats.reduce((s, x) => s + x.totalOrders, 0);
  const overallTotalSales = staffStats.reduce((s, x) => s + x.totalSales, 0);
  const overallTotalCommission = staffStats.reduce((s, x) => s + x.totalCommission, 0);
  const overallBaseSalary = staffStats.reduce((s, x) => s + (x.emp.baseSalary || 0), 0);
  const overallPayroll = overallBaseSalary + overallTotalCommission;

  const getRoleBadge = (role: EmployeeRole) => {
    switch (role) {
      case 'captain':
        return 'bg-amber-500/15 text-amber-400 border-amber-500/30';
      case 'waiter':
        return 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30';
      case 'chef':
        return 'bg-rose-500/15 text-rose-400 border-rose-500/30';
      case 'cashier':
        return 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30';
      case 'rider':
        return 'bg-purple-500/15 text-purple-400 border-purple-500/30';
      default:
        return 'bg-stone-800 text-stone-300 border-stone-700';
    }
  };

  return (
    <div className="space-y-5 w-full">
      {/* Top Banner & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-3xl glass-card border border-amber-500/30 shadow-xl">
        <div>
          <h2 className="text-lg sm:text-xl font-black text-white flex items-center gap-2">
            <Users className="h-6 w-6 text-amber-500" />
            {t('Staff, Waiters & Payroll Commission', 'اسٹاف، ویٹرز، کمیشن و تنخواہ')}
          </h2>
          <p className="text-xs text-stone-400 mt-0.5">
            {t('Employee ID tracking, automated sales commission, monthly salary & performance report', 'ملازمین کے شناختی کارڈ، آرڈرز کے حساب سے کمیشن اور ماہانہ تنخواہوں کا خودکار انتظام')}
          </p>
        </div>

        <button
          onClick={handleOpenAdd}
          className="min-h-[48px] px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-black font-black text-xs shadow-md transition-all active:scale-95 cursor-pointer flex items-center gap-1.5 shrink-0"
        >
          <UserPlus className="h-4 w-4" />
          {t('Add New Staff / Waiter', 'نیا ویٹر / ملازم شامل کریں')}
        </button>
      </div>

      {/* KPI Overview Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-3.5">
        <div className="p-4 rounded-2xl glass-card border border-stone-800 shadow-lg">
          <p className="text-xs text-stone-400 font-bold mb-1">{t('Total Staff', 'کل ملازمین')}</p>
          <p className="text-xl sm:text-2xl font-mono font-black text-white">{employees.length}</p>
          <span className="text-[10px] text-emerald-400 font-bold">{employees.filter(e => e.isActive).length} {t('Active on Duty', 'ڈیوٹی پر')}</span>
        </div>

        <div className="p-4 rounded-2xl glass-card border border-amber-500/30 shadow-lg">
          <p className="text-xs text-amber-700 dark:text-amber-300 font-bold mb-1">{t('Orders Booked', 'بک شدہ آرڈرز')}</p>
          <p className="text-xl sm:text-2xl font-mono font-black text-white">{overallTotalOrders}</p>
          <span className="text-[10px] text-stone-400">{t('By registered staff', 'اسٹاف کے ذریعے')}</span>
        </div>

        <div className="p-4 rounded-2xl glass-card border border-emerald-500/30 shadow-lg">
          <p className="text-xs text-emerald-700 dark:text-emerald-300 font-bold mb-1">{t('Staff Sales Volume', 'اسٹاف کی کل سیل')}</p>
          <p className="text-xl sm:text-2xl money-num font-black break-words text-emerald-400">{formatMoney(overallTotalSales, settings)}</p>
          <span className="text-[10px] text-stone-400">{t('Total sales generated', 'کل جنریٹ شدہ آمدنی')}</span>
        </div>

        <div className="p-4 rounded-2xl glass-card border border-cyan-500/30 shadow-lg">
          <p className="text-xs text-cyan-700 dark:text-cyan-300 font-bold mb-1">{t('Commissions Earned', 'کل کمیشن')}</p>
          <p className="text-xl sm:text-2xl money-num font-black break-words text-cyan-400">{formatMoney(overallTotalCommission, settings)}</p>
          <span className="text-[10px] text-stone-400">{t('Sales % incentives', 'سیل پر مراعات')}</span>
        </div>

        <div className="p-4 rounded-2xl glass-card border border-purple-500/30 shadow-lg col-span-2 lg:col-span-1">
          <p className="text-xs text-purple-700 dark:text-purple-300 font-bold mb-1">{t('Total Payroll Due', 'تنخواہ + کمیشن')}</p>
          <p className="text-xl sm:text-2xl money-num font-black break-words text-purple-400">{formatMoney(overallPayroll, settings)}</p>
          <span className="text-[10px] text-stone-400">{t('Base + Commission', 'تنخواہ اور کمیشن')}</span>
        </div>
      </div>

      {/* Staff & Waiters Table */}
      <div className="p-4 sm:p-5 rounded-3xl glass-card border border-stone-800 shadow-xl w-full max-w-full overflow-hidden">
        <div className="pb-3 mb-3 border-b border-stone-800 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-black text-sm text-white flex items-center gap-2">
            <UserCheck className="h-4 w-4 text-amber-400" />
            {t('Employee Roster & Commission Statement', 'ملازمین کی فہرست و کمیشن اسٹیٹمنٹ')}
          </h3>
          <span className="text-[11px] text-stone-400 font-mono">
            Auto-linked with POS & Mobile Waiter orders
          </span>
        </div>

        <div className="overflow-x-auto w-full max-w-full">
        <table className="w-full min-w-[760px] text-start text-xs">
          <thead>
            <tr className="border-b border-stone-800 text-stone-400 font-bold">
              <th className="pb-2.5 pe-3 text-start sticky-col bg-stone-900 whitespace-nowrap">{t('ID & Staff Member', 'آئی ڈی و ملازم کا نام')}</th>
              <th className="pb-2.5 text-start">{t('Role', 'عہدہ')}</th>
              <th className="pb-2.5 text-start">{t('Phone / Contact', 'رابطہ فون')}</th>
              <th className="pb-2.5 text-center">{t('Base Salary', 'بنیادی تنخواہ')}</th>
              <th className="pb-2.5 text-center">{t('Comm. / Fee Rate', 'کمیشن شرح')}</th>
              <th className="pb-2.5 text-center">{t('Orders Booked', 'کل آرڈرز')}</th>
              <th className="pb-2.5 text-center">{t('Sales Generated', 'سیل حجم')}</th>
              <th className="pb-2.5 text-center">{t(`Commission (% of Subtotal) / Fee`, 'کمیشن رقم')}</th>
              <th className="pb-2.5 text-center">{t('Net Payout', 'کل ادائیگی')}</th>
              <th className="pb-2.5 text-end">{t('Actions', 'اقدامات')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-800/60">
            {staffStats.map(({ emp, totalOrders, totalSales, totalCommission, netPayout }) => (
              <tr key={emp.id} className="hover:bg-stone-900/60 transition-colors">
                <td className="py-3 pe-3 sticky-col bg-stone-900">
                  <div className="flex items-center gap-2.5 min-w-[180px]">
                    <img
                      src={emp.avatarUrl || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80'}
                      alt={emp.name}
                      className="h-9 w-9 rounded-xl object-cover border border-stone-700 shrink-0"
                    />
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-black text-white">{emp.name}</span>
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-stone-800 text-amber-400 font-bold border border-stone-700">
                          {emp.employeeId}
                        </span>
                        {(emp.pinHash || emp.passwordHash) && (
                          <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-700 dark:bg-cyan-950/80 dark:text-cyan-300 font-bold border border-cyan-500/40 whitespace-nowrap" title="Masked for security">
                            PIN: ••••
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-stone-400 font-serif block">
                        {emp.nameUrdu}
                      </span>
                    </div>
                  </div>
                </td>

                <td className="py-3">
                  <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black uppercase border ${getRoleBadge(emp.role)}`}>
                    {emp.role}
                  </span>
                </td>

                <td className="py-3 text-stone-300 font-mono text-[11px]">
                  {emp.phone || 'N/A'}
                </td>

                <td className="py-3 text-center money-num font-bold text-stone-300">
                  {formatMoney(emp.baseSalary, settings)}
                </td>

                <td className="py-3 text-center font-mono font-bold text-amber-400">
                  {emp.commissionRate}%
                </td>

                <td className="py-3 text-center font-mono font-bold text-white">
                  <span className="px-2 py-0.5 rounded bg-stone-800 border border-stone-700">
                    {totalOrders}
                  </span>
                </td>

                <td className="py-3 text-center money-num font-bold text-emerald-400">
                  {formatMoney(totalSales, settings)}
                </td>

                <td className="py-3 text-center money-num font-black text-cyan-400">
                  {formatMoney(totalCommission, settings)}
                </td>

                <td className="py-3 text-center money-num font-black text-amber-400 text-sm">
                  {formatMoney(netPayout, settings)}
                </td>

                <td className="py-3 text-end">
                  <div className="flex items-center justify-end gap-1.5">
                    <button
                      onClick={() => setSelectedStaffForOrders(emp)}
                      className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg bg-stone-800 hover:bg-amber-500 hover:text-black text-stone-300 transition-colors cursor-pointer"
                      title={t('View Staff Orders & Bills', 'آرڈرز کی تفصیل')}
                    >
                      <Receipt className="h-3.5 w-3.5" />
                    </button>

                    <button
                      onClick={() => setSalarySlipEmployee(emp)}
                      className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg bg-stone-800 hover:bg-cyan-500 hover:text-black text-stone-300 transition-colors cursor-pointer"
                      title={t('Print Salary & Commission Slip', 'تنخواہ پرچی پرنٹ کریں')}
                    >
                      <Printer className="h-3.5 w-3.5" />
                    </button>

                    <button
                      onClick={() => handleOpenEdit(emp)}
                      className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 transition-colors cursor-pointer"
                      title={t('Edit Employee', 'ترمیم')}
                    >
                      <Edit className="h-3.5 w-3.5" />
                    </button>

                    <button
                      onClick={() => handleDelete(emp)}
                      className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg bg-rose-950/40 hover:bg-rose-900/60 text-rose-400 transition-colors cursor-pointer"
                      title={t('Delete Employee', 'ڈیلیٹ')}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </div>

      {/* Modal: Add / Edit Staff */}
      {modalOpen && (
        <div className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in">
          <div className="w-full max-w-lg bg-stone-900 rounded-3xl border border-amber-500/30 p-4 sm:p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-stone-800">
              <div className="flex items-center gap-2">
                <UserPlus className="h-5 w-5 text-amber-400" />
                <h3 className="font-bold text-sm text-white">
                  {editingEmp ? t('Edit Staff Member', 'ملازم کی معلومات میں ترمیم') : t('Add New Staff Member', 'نیا ملازم شامل کریں')}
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
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-stone-300 font-bold mb-1">{t('Employee ID (شناختی کوڈ)', 'ایمپلائی آئی ڈی')}</label>
                  <input
                    type="text"
                    required
                    value={formData.employeeId}
                    onChange={e => setFormData({ ...formData, employeeId: e.target.value })}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-white font-mono"
                    placeholder="EMP-101"
                  />
                </div>

                <div>
                  <label className="block text-stone-300 font-bold mb-1">{t('Role (عہدہ)', 'عہدہ')}</label>
                  <select
                    value={formData.role}
                    onChange={e => setFormData({ ...formData, role: e.target.value as EmployeeRole })}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-white capitalize cursor-pointer"
                  >
                    <option value="waiter">Waiter (ویٹر)</option>
                    <option value="captain">Head Captain (ہیڈ کیپٹن)</option>
                    <option value="chef">Chef / Cook (باورچی)</option>
                    <option value="cashier">Cashier (کیشیئر)</option>
                    <option value="rider">Delivery Rider (رائیڈر)</option>
                    <option value="manager">Manager (منیجر)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-stone-300 font-bold mb-1">{t('Full Name (English)', 'پورا نام (انگریزی)')}</label>
                  <input
                    type="text"
                    required
                    value={formData.name}
                    onChange={e => setFormData({ ...formData, name: e.target.value })}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-white"
                    placeholder="e.g. Kamran Ali"
                  />
                </div>

                <div>
                  <label className="block text-stone-300 font-bold mb-1">{t('Name (Urdu)', 'نام (اردو)')}</label>
                  <input
                    type="text"
                    value={formData.nameUrdu}
                    onChange={e => setFormData({ ...formData, nameUrdu: e.target.value })}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-white font-serif"
                    placeholder="مثلاً کامران علی"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-stone-300 font-bold mb-1">{t(`Monthly Base Salary (${settings.currencySymbol || settings.defaultCurrency || 'Rs.'})`, `ماہانہ تنخواہ (${settings.currencySymbol || settings.defaultCurrency || 'روپے'})`)}</label>
                  <input
                    type="number"
                    min={0}
                    value={formData.baseSalary}
                    onChange={e => setFormData({ ...formData, baseSalary: Number(e.target.value) || 0 })}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-white font-mono font-bold"
                  />
                </div>

                <div>
                  <label className="block text-stone-300 font-bold mb-1">{t('Sales Commission Rate (%)', 'سیل کمیشن شرح (%)')}</label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    max={100}
                    value={formData.commissionRate}
                    onChange={e => setFormData({ ...formData, commissionRate: Number(e.target.value) || 0 })}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-amber-400 font-mono font-bold"
                    placeholder="e.g. 2.5"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-stone-300 font-bold mb-1">{t('Phone Number', 'رابطہ فون نمبر')}</label>
                  <input
                    type="text"
                    value={formData.phone}
                    onChange={e => setFormData({ ...formData, phone: e.target.value })}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-white font-mono"
                    placeholder="0300-1234567"
                  />
                </div>

                <div>
                  <label className="block text-stone-300 font-bold mb-1">{t('CNIC / ID Number', 'قومی شناختی کارڈ نمبر')}</label>
                  <input
                    type="text"
                    value={formData.cnic}
                    onChange={e => setFormData({ ...formData, cnic: e.target.value })}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-white font-mono"
                    placeholder="37405-xxxxxxx-x"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 items-end">
                <div>
                  <label className="block text-stone-300 font-bold mb-1">{t('Joining Date', 'شمولیت کی تاریخ')}</label>
                  <input
                    type="date"
                    value={formData.joiningDate || ''}
                    onChange={e => setFormData({ ...formData, joiningDate: e.target.value })}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-white font-mono"
                  />
                </div>
                <label className="flex items-center gap-2 min-h-[44px] text-stone-300 font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.isActive ?? true}
                    onChange={e => setFormData({ ...formData, isActive: e.target.checked })}
                    className="h-5 w-5 accent-emerald-500"
                  />
                  {t('Active (can log in)', 'فعال (لاگ ان کر سکتا ہے)')}
                </label>
              </div>

              {staffFormError && (
                <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/40 text-xs font-bold text-rose-300">{staffFormError}</div>
              )}

              {/* Photo Upload & Presets */}
              <div className="space-y-2">
                <label className="block text-stone-300 font-bold">
                  {t('Staff / Waiter Photo (تصویر اپلوڈ کریں)', 'ملازم / ویٹر کی تصویر')}
                </label>
                
                <div className="flex items-center gap-3">
                  {formData.avatarUrl ? (
                    <img
                      src={formData.avatarUrl}
                      alt="Preview"
                      className="h-16 w-16 rounded-2xl object-cover border-2 border-amber-500/50 shadow-md shrink-0"
                    />
                  ) : (
                    <div className="h-16 w-16 rounded-2xl bg-stone-950 border-2 border-dashed border-stone-700 flex items-center justify-center shrink-0">
                      <ImageIcon className="h-6 w-6 text-stone-600" />
                    </div>
                  )}

                  <div className="flex-1 space-y-1.5">
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => avatarFileInputRef.current?.click()}
                        className="px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400 font-bold hover:bg-amber-500 hover:text-black transition-all cursor-pointer flex items-center gap-1.5 text-xs shadow-xs"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        <span>{t('Upload Waiter Image', 'تصویر اپلوڈ کریں')}</span>
                      </button>
                      <input
                        ref={avatarFileInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={handleAvatarUpload}
                      />
                    </div>
                    <span className="text-[10px] text-stone-400 block">
                      {t('Or pick a preset avatar below:', 'یا نیچے سے تجویز کردہ اوتار چنیں:')}
                    </span>
                  </div>
                </div>

                {/* Preset Avatars */}
                <div className="flex flex-wrap items-center gap-2 max-w-full pb-1">
                  {PRESET_STAFF_AVATARS.map((preset, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setFormData(prev => ({ ...prev, avatarUrl: preset.url }))}
                      className={`flex items-center gap-1.5 px-2 py-1 rounded-xl border text-[10px] font-bold shrink-0 cursor-pointer transition-all ${
                        formData.avatarUrl === preset.url
                          ? 'border-amber-500 bg-amber-500/20 text-white'
                          : 'border-stone-800 bg-stone-950 text-stone-400 hover:text-white'
                      }`}
                    >
                      <img src={preset.url} alt={preset.label} className="w-5 h-5 rounded-full object-cover" />
                      <span>{preset.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Waiter Mobile App Login Credentials */}
              <div className="p-3.5 rounded-2xl bg-cyan-950/20 border border-cyan-500/30 space-y-2.5">
                <div className="flex items-center gap-2">
                  <Key className="h-4 w-4 text-cyan-400" />
                  <h4 className="text-xs font-black text-cyan-300 uppercase tracking-wider">
                    {t('Waiter Mobile App Login Credentials', 'موبائل ایپ لاگ ان تفصیلات')}
                  </h4>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[11px] font-bold text-stone-300 block mb-1 flex items-center gap-1">
                      <Mail className="h-3 w-3 text-stone-400" />
                      {t('Staff Email Address', 'ای میل ایڈریس')}
                    </label>
                    <input
                      type="email"
                      placeholder="waiter@dineflow.com"
                      value={formData.email}
                      onChange={e => setFormData({ ...formData, email: e.target.value })}
                      className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-1.5 text-xs text-white"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-stone-300 block mb-1 flex items-center gap-1">
                      <Lock className="h-3 w-3 text-stone-400" />
                      {t('App Password / 4-Digit PIN', 'موبائل ایپ پاس ورڈ / پن')}{editingEmp ? '' : ' *'}
                    </label>
                    <div className="relative">
                      <input
                        type={showStaffPin ? 'text' : 'password'}
                        required={!editingEmp}
                        placeholder={editingEmp ? t('PIN set hai — badalne ke liye naya likhein', 'پن سیٹ ہے — بدلنے کے لیے نیا لکھیں') : 'e.g. 1002'}
                        value={formData.loginPin || ''}
                        inputMode="numeric"
                        onChange={e => { const v = e.target.value.replace(/\D/g, '').slice(0, 4); setFormData({ ...formData, loginPin: v, loginPassword: v }); }}
                        className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 pe-10 py-1.5 text-xs font-mono font-bold text-amber-400"
                        autoComplete="new-password"
                        maxLength={4}
                      />
                      <button type="button" onClick={() => setShowStaffPin(!showStaffPin)} aria-label={showStaffPin ? 'Hide PIN' : 'Show PIN'} className="absolute inset-y-0 end-0 pe-3 flex items-center text-stone-400 hover:text-white transition-colors cursor-pointer">
                        {showStaffPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                </div>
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
                  className="px-6 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-black font-black shadow-md cursor-pointer"
                >
                  {t('Save Staff Member', 'محفوظ کریں')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete confirm modal (Round 15 D3) */}
      {deleteTarget && (
        <div className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in" onClick={() => setDeleteTarget(null)}>
          <div className="w-full max-w-sm rounded-3xl bg-stone-900 border border-rose-500/40 p-5 space-y-4 shadow-2xl" onClick={e => e.stopPropagation()} role="alertdialog" aria-label={t('Delete Employee', 'ڈیلیٹ')}>
            <h3 className="font-black text-white text-sm">{t('Delete this staff member?', 'کیا اس ملازم کو ڈیلیٹ کر دیں؟')}</h3>
            <p className="text-xs text-stone-400">{deleteTarget.name} ({deleteTarget.employeeId}) — {t('this removes their login PIN and staff record. Past orders stay in reports.', 'ان کا لاگ ان پن اور ریکارڈ ختم ہو جائے گا۔ پرانے آرڈرز رپورٹس میں رہیں گے۔')}</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDeleteTarget(null)} className="px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 font-bold cursor-pointer">{t('Cancel', 'منسوخ')}</button>
              <button type="button" onClick={confirmDelete} className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black cursor-pointer">{t('Delete', 'ڈیلیٹ کرو')}</button>
            </div>
          </div>
        </div>
      )}

      {/* Drawer: Detailed Orders Taken by Staff Member */}
      {selectedStaffForOrders && (
        <div className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in">
          <div className="w-full max-w-2xl bg-stone-900 rounded-3xl border border-amber-500/30 p-4 sm:p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-stone-800">
              <div>
                <h3 className="font-bold text-sm text-white flex items-center gap-2">
                  <Receipt className="h-4 w-4 text-amber-400" />
                  {t('Orders & Bills by:', 'بک شدہ آرڈرز و رسیدیں:')} {selectedStaffForOrders.name} ({selectedStaffForOrders.employeeId})
                </h3>
                <p className="text-[11px] text-stone-400 mt-0.5">
                  Commission Rate: {selectedStaffForOrders.commissionRate}%
                </p>
              </div>
              <button
                onClick={() => setSelectedStaffForOrders(null)}
                className="p-1.5 rounded-xl text-stone-400 hover:text-white hover:bg-stone-800 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* List of orders */}
            <div className="space-y-2.5 max-h-96 overflow-y-auto pe-1">
              {(() => {
                const stats = dataService.getEmployeeStats(selectedStaffForOrders.id);
                const empOrders = stats?.orders || [];

                if (empOrders.length === 0) {
                  return (
                    <div className="text-center py-12 text-stone-500 text-xs">
                      {t('No orders recorded under this staff ID yet.', 'اس ملازم نے ابھی تک کوئی آرڈر بک نہیں کیا۔')}
                    </div>
                  );
                }

                return empOrders.map(order => (
                  <div key={order.id} className="p-3 rounded-2xl bg-stone-950 border border-stone-800 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-black text-amber-400">#{order.orderNumber}</span>
                        <span className="font-bold text-white capitalize">{order.orderType.replace('_', ' ')}</span>
                        {order.tableNumber && (
                          <span className="px-1.5 py-0.5 rounded bg-stone-800 text-[10px] font-mono text-stone-300">
                            Table: {order.tableNumber}
                          </span>
                        )}
                      </div>
                      <p className="text-[10px] text-stone-400 mt-0.5">
                        {new Date(order.timestamp).toLocaleString()} • {order.items.length} {t('dishes', 'ڈشز')}
                      </p>
                    </div>

                    <div className="text-end">
                      <span className="money-num font-black text-white block">
                        {formatMoney(order.totalAmount, settings)}
                      </span>
                      <span className="text-[10px] money-num text-cyan-400 font-bold">
                        +{t('Comm.', 'کمیشن')}: {formatMoney(order.waiterCommission || Math.round((order.subtotal * selectedStaffForOrders.commissionRate) / 100), settings)}
                      </span>
                    </div>
                  </div>
                ));
              })()}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Printable Salary & Commission Slip */}
      {salarySlipEmployee && (
        <div className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in">
          <div className="w-full max-w-sm bg-stone-900 rounded-3xl border border-amber-500/30 p-4 sm:p-6 shadow-2xl space-y-4 max-h-[92dvh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-stone-800 no-print">
              <h3 className="font-bold text-xs text-white flex items-center gap-1.5">
                <Printer className="h-4 w-4 text-cyan-400" />
                {t('Staff Salary & Commission Slip', 'تنخواہ و کمیشن پرچی')}
              </h3>
              <button
                onClick={() => setSalarySlipEmployee(null)}
                className="p-1 rounded-lg text-stone-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Printable Slip */}
            <div className="print-area bg-white text-black p-4 rounded-xl font-mono text-xs shadow-inner space-y-2.5">
              <div className="text-center border-b border-black pb-2">
                <h4 className="font-black text-sm uppercase">SALARY &amp; COMMISSION SLIP</h4>
                <p className="text-[10px] font-bold">{settings.businessName}</p>
                <p className="text-[9px] text-gray-600">{settings.address}{settings.phone ? ` · ${settings.phone}` : ''}</p>
                <p className="text-[9px] text-gray-600">Month: {new Date().toLocaleString('default', { month: 'long', year: 'numeric' })}</p>
              </div>

              <div className="text-[11px] space-y-1 border-b border-black pb-2">
                <div className="flex justify-between font-bold">
                  <span>EMP ID:</span>
                  <span>{salarySlipEmployee.employeeId}</span>
                </div>
                <div className="flex justify-between">
                  <span>NAME:</span>
                  <span className="font-bold">{salarySlipEmployee.name}</span>
                </div>
                <div className="flex justify-between">
                  <span>ROLE:</span>
                  <span className="uppercase">{salarySlipEmployee.role}</span>
                </div>
                <div className="flex justify-between text-gray-700">
                  <span>PHONE:</span>
                  <span>{salarySlipEmployee.phone}</span>
                </div>
              </div>

              {(() => {
                const stats = dataService.getEmployeeStats(salarySlipEmployee.id);
                return (
                  <div className="space-y-1 border-b border-black pb-2 text-[11px]">
                    <div className="flex justify-between">
                      <span>BASE SALARY:</span>
                      <span className="font-bold">{formatMoney(salarySlipEmployee.baseSalary, settings)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>ORDERS BOOKED:</span>
                      <span>{stats?.totalOrders || 0}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>TOTAL SALES:</span>
                      <span>{formatMoney(stats?.totalSales || 0, settings)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>COMMISSION ({salarySlipEmployee.commissionRate}%):</span>
                      <span className="font-bold text-emerald-800">{formatMoney(stats?.totalCommission || 0, settings)}</span>
                    </div>
                    <div className="flex justify-between font-black text-sm pt-1 border-t border-dashed border-black">
                      <span>NET PAYABLE:</span>
                      <span>{formatMoney((salarySlipEmployee.baseSalary || 0) + (stats?.totalCommission || 0), settings)}</span>
                    </div>
                  </div>
                );
              })()}

              <div className="pt-2 flex justify-between text-[9px] text-gray-600">
                <span>Manager Signature: _________</span>
                <span>Employee Signature: _________</span>
              </div>
            </div>

            <div className="flex gap-2 pt-1 no-print">
              <button
                onClick={() => window.print()}
                className="flex-1 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-bold text-xs shadow-md cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Printer className="h-4 w-4" />
                {t('Print Slip', 'پرنٹ کریں')}
              </button>
              <button
                onClick={() => setSalarySlipEmployee(null)}
                className="px-4 py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 font-bold text-xs cursor-pointer"
              >
                {t('Close', 'بند کریں')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
