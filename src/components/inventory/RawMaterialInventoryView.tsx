import React, { useState, useEffect } from 'react';
import {
  Boxes,
  Plus,
  AlertTriangle,
  CheckCircle2,
  TrendingDown,
  RefreshCw,
  Search,
  Filter,
  DollarSign,
  Package,
  Layers,
  Sparkles,
  ArrowRight,
  Edit2,
  Trash2,
  X,
  Download,
} from 'lucide-react';
import { RawMaterial, RawMaterialCategory, BatchCookingLog } from '../../types';
import { dataService } from '../../services/dataService';
import { useLanguage } from '../../context/LanguageContext';
import { formatMoney } from '../../utils/money';
import { InlineAdd, createDishInline } from '../common/InlineAdd';

export const RawMaterialInventoryView: React.FC = () => {
  const { language, isEn } = useLanguage();
  const settings = dataService.getSettings();
  const [materials, setMaterials] = useState<RawMaterial[]>(() => dataService.getRawMaterials());
  const [batchLogs, setBatchLogs] = useState<BatchCookingLog[]>(() => dataService.getBatchLogs());

  useEffect(() => {
    const syncMaterials = () => {
      setMaterials(dataService.getRawMaterials());
      setBatchLogs(dataService.getBatchLogs());
    };
    window.addEventListener('restaurant_db_ready', syncMaterials);
    window.addEventListener('restaurant_data_updated', syncMaterials);
    return () => {
      window.removeEventListener('restaurant_db_ready', syncMaterials);
      window.removeEventListener('restaurant_data_updated', syncMaterials);
    };
  }, []);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [activeTab, setActiveTab] = useState<'stock' | 'bom' | 'batch' | 'mandi' | 'depletion'>('stock');

  // Restock Modal
  const [restockModalOpen, setRestockModalOpen] = useState(false);
  const [selectedMaterial, setSelectedMaterial] = useState<RawMaterial | null>(null);
  const [restockQty, setRestockQty] = useState<number>(10);
  const [restockCost, setRestockCost] = useState<number>(0);

  // New Material Modal
  const [newModalOpen, setNewModalOpen] = useState(false);
  const [formData, setFormData] = useState<Partial<RawMaterial>>({
    name: '',
    nameUrdu: '',
    category: 'poultry_meat',
    unit: 'kg',
    currentStock: 20,
    minAlertStock: 5,
    costPerUnit: 500,
    supplier: '',
  });

  const [menuTick, setMenuTick] = useState(0);
  useEffect(() => {
    const refresh = () => setMenuTick(t => t + 1);
    window.addEventListener('restaurant_data_updated', refresh);
    window.addEventListener('restaurant_menu_updated', refresh);
    return () => {
      window.removeEventListener('restaurant_data_updated', refresh);
      window.removeEventListener('restaurant_menu_updated', refresh);
    };
  }, []);
  const menuItems = dataService.getMenuItems();
  void menuTick;
  const [batchDishId, setBatchDishId] = useState<string>(() => menuItems.find(m => (m.recipeBOM || []).length > 0)?.id || menuItems[0]?.id || '');
  const [batchQty, setBatchQty] = useState<number>(10);
  const [batchWaste, setBatchWaste] = useState<number>(0);
  const [batchActualOverrides, setBatchActualOverrides] = useState<Record<string, number>>({});
  const [batchNotes, setBatchNotes] = useState<string>('');
  const [batchSavedBanner, setBatchSavedBanner] = useState<string | null>(null);
  const [batchAllowShortfall, setBatchAllowShortfall] = useState(false);
  const [restockOnCredit, setRestockOnCredit] = useState<boolean>(false);

  const selectedBatchDish = menuItems.find(m => m.id === batchDishId) || menuItems[0];

  const handleOpenRestock = (item: RawMaterial) => {
    setSelectedMaterial(item);
    setRestockQty(10);
    setRestockCost(item.costPerUnit);
    setRestockOnCredit(false);
    setRestockModalOpen(true);
  };

  const handleSaveRestock = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMaterial || Number(restockQty) <= 0) return;
    dataService.restockRawMaterial(selectedMaterial.id, Number(restockQty), Number(restockCost), { onCredit: restockOnCredit, supplier: selectedMaterial.supplier });
    setMaterials(dataService.getRawMaterials());
    setRestockModalOpen(false);
  };

  const handlePostBatchCooking = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBatchDish || Number(batchQty) <= 0) return;
    const bomList = selectedBatchDish.recipeBOM || [];
    const used = bomList.map(b => {
      const rm = materials.find(m => m.id === b.rawMaterialId);
      const planned = Number((b.qtyRequired * Number(batchQty)).toFixed(3));
      const actual = batchActualOverrides[b.rawMaterialId] !== undefined
        ? Number(batchActualOverrides[b.rawMaterialId])
        : planned;
      return {
        rawMaterialId: b.rawMaterialId,
        name: b.rawMaterialName,
        plannedQty: planned,
        actualQty: actual,
        unit: b.unit,
        unitCost: rm?.costPerUnit || 0,
      };
    });
    if (bomList.length === 0) {
      setBatchSavedBanner('This dish has no recipe (BOM) — add ingredients in the Recipe tab before batch cooking.');
      return;
    }
    if (used.some(u => u.actualQty < 0)) {
      setBatchSavedBanner('Actual quantities cannot be negative.');
      return;
    }
    const standardCost = used.reduce((s, u) => s + (u.plannedQty * u.unitCost), 0);
    const actualCost = used.reduce((s, u) => s + (u.actualQty * u.unitCost), 0);
    const log: BatchCookingLog = {
      id: `batch_${Date.now()}`,
      menuItemId: selectedBatchDish.id,
      dishName: selectedBatchDish.name,
      batchQty: Number(batchQty),
      wasteQty: Number(batchWaste) || 0,
      standardCost: Math.round(standardCost),
      actualCost: Math.round(actualCost),
      variance: Math.round(actualCost - standardCost),
      ingredientsUsed: used,
      notes: batchNotes.trim() || undefined,
      timestamp: new Date().toISOString(),
    };
    let saved: BatchCookingLog;
    try {
      saved = dataService.recordBatchCooking(log, { allowShortfall: batchAllowShortfall });
    } catch (err: any) {
      setBatchSavedBanner(err?.message || 'Batch could not be posted.');
      return;
    }
    setMaterials(dataService.getRawMaterials());
    setBatchLogs(dataService.getBatchLogs());
    setBatchActualOverrides({});
    setBatchNotes('');
    setBatchSavedBanner(`Posted ${batchQty}x ${selectedBatchDish.name} — Actual Cost ${formatMoney(saved.actualCost, settings)} · Cost/portion ${formatMoney(saved.costPerPortion || 0, settings)} (Variance: ${saved.variance >= 0 ? '+' : ''}${formatMoney(saved.variance, settings)})`);
    setTimeout(() => setBatchSavedBanner(null), 5000);
  };

  const handleSaveNewMaterial = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name) return;
    const newItem: RawMaterial = {
      id: `raw_${Date.now()}`,
      name: formData.name || 'Raw Item',
      nameUrdu: formData.nameUrdu || formData.name || 'را میٹریل',
      category: (formData.category as RawMaterialCategory) || 'poultry_meat',
      unit: formData.unit || 'kg',
      currentStock: Number(formData.currentStock) || 0,
      minAlertStock: Number(formData.minAlertStock) || 5,
      costPerUnit: Number(formData.costPerUnit) || 0,
      supplier: formData.supplier || 'Local Supplier',
      lastRestockedAt: new Date().toISOString().split('T')[0],
    };

    dataService.saveRawMaterial(newItem);
    if (restockOnCredit && newItem.currentStock > 0 && newItem.costPerUnit > 0) {
      dataService.saveKhataTransaction({
        id: `kht_stk_${Date.now()}`,
        type: 'payable',
        partyName: newItem.supplier || 'Mandi Vendor',
        phone: '',
        description: `Opening stock ${newItem.currentStock} ${newItem.unit} ${newItem.name} @ ${newItem.costPerUnit}`,
        totalAmount: Math.round(newItem.currentStock * newItem.costPerUnit),
        paidAmount: 0,
        date: new Date().toISOString().split('T')[0],
        status: 'open',
      });
    }
    setMaterials(dataService.getRawMaterials());
    setNewModalOpen(false);
  };

  const [invError, setInvError] = useState('');
  const handleDelete = (id: string) => {
    if (confirm(isEn ? 'Delete this raw material item?' : 'کیا آپ اس میٹریل آئٹم کو حذف کرنا چاہتے ہیں؟')) {
      const res = dataService.deleteRawMaterial(id);
      if (!res.ok) setInvError(res.error || 'Material could not be deleted.');
      else setInvError('');
      setMaterials(dataService.getRawMaterials());
    }
  };

  const [adjustMaterial, setAdjustMaterial] = useState<RawMaterial | null>(null);
  const [adjustDelta, setAdjustDelta] = useState('');
  const [adjustReason, setAdjustReason] = useState('');
  const handleAdjust = () => {
    if (!adjustMaterial) return;
    const delta = Number(adjustDelta);
    if (!delta) { setInvError('Enter a non-zero adjustment quantity.'); return; }
    const ok = dataService.adjustRawStock(adjustMaterial.id, delta, adjustReason.trim() || 'Manual adjustment');
    if (!ok) { setInvError('Adjustment failed.'); return; }
    setInvError('');
    setAdjustMaterial(null);
    setAdjustDelta('');
    setAdjustReason('');
    setMaterials(dataService.getRawMaterials());
  };

  const filteredMaterials = materials.filter(m => {
    const matchSearch =
      m.name.toLowerCase().includes(search.toLowerCase()) ||
      m.nameUrdu.includes(search) ||
      (m.supplier && m.supplier.toLowerCase().includes(search.toLowerCase()));
    const matchCat = categoryFilter === 'all' || m.category === categoryFilter;
    return matchSearch && matchCat;
  });

  const lowStockItems = materials.filter(m => m.currentStock <= m.minAlertStock);
  const totalValuation = materials.reduce((sum, m) => sum + (m.currentStock * m.costPerUnit), 0);

  return (
    <div className="space-y-6 pb-12 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-amber-400 flex items-center gap-2.5">
            <Boxes className="h-7 w-7 text-amber-500" />
            {isEn ? 'Raw Material Inventory & Recipe BOM' : 'را میٹریل انوینٹری و ریسیپی BOM'}
          </h1>
          <p className="text-xs text-stone-400 mt-1">
            {isEn
              ? 'Automated kitchen ingredient auto-depletion upon order placement, real-time yield costing and supplier restock'
              : 'کھانوں کے آرڈر پر کچن خام مال کی خودکار کٹوتی، ریسیپی لاگت اور اسٹاک ری آرڈر کنٹرول'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => {
              const headers = ['name', 'category', 'unit', 'currentStock', 'minAlertStock', 'costPerUnit', 'supplier'];
              const esc = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
              const rows = filteredMaterials.map((m) => headers.map((h) => esc((m as any)[h])).join(','));
              const csv = '\uFEFF' + [headers.join(','), ...rows].join('\r\n');
              const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
              const a = document.createElement('a');
              a.href = url;
              a.download = `restaurant-inventory-${new Date().toISOString().slice(0, 10)}.csv`;
              document.body.appendChild(a);
              a.click();
              a.remove();
              setTimeout(() => URL.revokeObjectURL(url), 4000);
            }}
            className="flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-100 font-bold text-xs border border-stone-700 cursor-pointer"
          >
            <Download className="h-4 w-4" />
            {isEn ? 'Export CSV' : 'ایکسپورٹ CSV'}
          </button>
          <button
            onClick={() => {
            setFormData({
              name: '',
              nameUrdu: '',
              category: 'poultry_meat',
              unit: 'kg',
              currentStock: 20,
              minAlertStock: 5,
              costPerUnit: 500,
              supplier: '',
            });
            setNewModalOpen(true);
          }}
          className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-stone-950 font-black text-sm shadow-md active:scale-95 transition-all cursor-pointer"
        >
            <Plus className="h-4 w-4" />
            {isEn ? 'Add Raw Material' : 'نیا را میٹریل شامل کریں'}
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
        <div className="glass-card p-3.5 sm:p-4 rounded-2xl border border-stone-800 bg-stone-900/60 flex items-center justify-between gap-2 min-w-0">
          <div>
            <span className="text-xs text-stone-400">{isEn ? 'Total Tracked Materials' : 'کل خام اشیاء'}</span>
            <p className="text-xl sm:text-2xl font-black text-stone-100 mt-1 break-words">{materials.length} {isEn ? 'Items' : 'آئٹمز'}</p>
          </div>
          <div className="p-3 rounded-xl bg-amber-500/10 text-amber-400">
            <Package className="h-6 w-6" />
          </div>
        </div>

        <div className="glass-card p-3.5 sm:p-4 rounded-2xl border border-rose-500/30 bg-rose-500/5 flex items-center justify-between gap-2 min-w-0">
          <div>
            <span className="text-xs text-rose-300 font-bold">{isEn ? 'Low Stock Reorder Alerts' : 'کم اسٹاک کی الرٹ'}</span>
            <p className="text-xl sm:text-2xl font-black text-rose-400 mt-1 break-words">{lowStockItems.length} {isEn ? 'Critical' : 'فوری ری آرڈر'}</p>
          </div>
          <div className="p-3 rounded-xl bg-rose-500/20 text-rose-400">
            <AlertTriangle className="h-6 w-6" />
          </div>
        </div>

        <div className="glass-card p-3.5 sm:p-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/5 flex items-center justify-between gap-2 min-w-0 col-span-2 sm:col-span-1">
          <div>
            <span className="text-xs text-emerald-300 font-bold">{isEn ? 'Total Raw Stock Valuation' : 'کل خام مال کی مالیاتی مالیت'}</span>
            <p className="text-xl sm:text-2xl font-black text-emerald-400 mt-1 break-words">{formatMoney(totalValuation, settings)}</p>
          </div>
          <div className="p-3 rounded-xl bg-emerald-500/20 text-emerald-400">
            <DollarSign className="h-6 w-6" />
          </div>
        </div>
      </div>

      {/* Navigation Sub-Tabs */}
      <div className="flex border-b border-stone-800 bg-stone-900/50 rounded-2xl p-1.5 gap-2 overflow-x-auto custom-scrollbar">
        <button
          onClick={() => setActiveTab('stock')}
          className={`flex-1 min-w-[132px] min-h-[44px] py-2 px-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
            activeTab === 'stock'
              ? 'bg-amber-500 text-stone-950 shadow-sm'
              : 'text-stone-400 hover:text-stone-200 hover:bg-stone-800/60'
          }`}
        >
          <Boxes className="h-3.5 w-3.5" />
          {isEn ? 'Raw Materials Live Stock' : 'را میٹریل لائیو اسٹاک لیجر'}
        </button>

        <button
          onClick={() => setActiveTab('bom')}
          className={`flex-1 min-w-[132px] min-h-[44px] py-2 px-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
            activeTab === 'bom'
              ? 'bg-amber-500 text-stone-950 shadow-sm'
              : 'text-stone-400 hover:text-stone-200 hover:bg-stone-800/60'
          }`}
        >
          <Layers className="h-3.5 w-3.5" />
          {isEn ? 'Menu Recipe BOM Formulas' : 'مینیو ڈش ریسیپی فارمولیشن'}
        </button>

        <button
          onClick={() => setActiveTab('batch')}
          className={`flex-1 min-w-[132px] min-h-[44px] py-2 px-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
            activeTab === 'batch'
              ? 'bg-amber-500 text-stone-950 shadow-sm'
              : 'text-stone-400 hover:text-stone-200 hover:bg-stone-800/60'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          {isEn ? 'Batch Cooking & Production' : 'بیچ کوکنگ و پروڈکشن'}
        </button>

        <button
          onClick={() => setActiveTab('mandi')}
          className={`flex-1 min-w-[132px] min-h-[44px] py-2 px-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
            activeTab === 'mandi'
              ? 'bg-amber-500 text-stone-950 shadow-sm'
              : 'text-stone-400 hover:text-stone-200 hover:bg-stone-800/60'
          }`}
        >
          <DollarSign className="h-3.5 w-3.5" />
          {isEn ? 'Mandi Rates & Food Cost' : 'منڈی ریٹس و فوڈ کاسٹ'}
        </button>

        <button
          onClick={() => setActiveTab('depletion')}
          className={`flex-1 min-w-[132px] min-h-[44px] py-2 px-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
            activeTab === 'depletion'
              ? 'bg-amber-500 text-stone-950 shadow-sm'
              : 'text-stone-400 hover:text-stone-200 hover:bg-stone-800/60'
          }`}
        >
          <RefreshCw className="h-3.5 w-3.5" />
          {isEn ? 'Auto-Depletion Engine Guide' : 'آٹو کٹوتی کا طریقہ کار'}
        </button>
      </div>

      {/* Tab 1: Stock Ledger Table */}
      {activeTab === 'stock' && (
        <div className="space-y-4">
          {/* Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2 relative">
              <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-stone-400" />
              <input
                type="text"
                placeholder={isEn ? 'Search raw material by name, Urdu name or supplier...' : 'خام مال کا نام، اردو یا سپلائر تلاش کریں...'}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full text-xs bg-stone-900 border border-stone-800 rounded-xl ps-9 pe-3 py-2.5 text-stone-200 focus:ring-2 focus:ring-amber-500 outline-none"
              />
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="text-xs bg-stone-900 border border-stone-800 rounded-xl px-3 py-2.5 text-stone-200 focus:ring-2 focus:ring-amber-500 cursor-pointer outline-none"
            >
              <option value="all">{isEn ? 'All Categories' : 'تمام کیٹیگریز'}</option>
              <option value="poultry_meat">{isEn ? 'Poultry & Meat' : 'گوشت و مرغی'}</option>
              <option value="rice_grains">{isEn ? 'Rice & Grains' : 'چاول و اناج'}</option>
              <option value="oil_ghee">{isEn ? 'Cooking Oil & Ghee' : 'تیل و گھی'}</option>
              <option value="vegetables">{isEn ? 'Fresh Vegetables' : 'سبزی جات'}</option>
              <option value="dairy">{isEn ? 'Dairy & Milk' : 'دودھ و دہی'}</option>
              <option value="spices_dry">{isEn ? 'Spices & Masalay' : 'مصالحہ جات'}</option>
              <option value="beverages_supplies">{isEn ? 'Drinks & Cans' : 'مشروبات'}</option>
            </select>
          </div>

          {/* Table */}
          <div className="bg-stone-900/80 rounded-2xl border border-stone-800 overflow-hidden shadow-lg w-full max-w-full">
            <div className="overflow-x-auto w-full">
              <table className="w-full min-w-[640px] text-start text-xs border-collapse">
                <thead>
                  <tr className="border-b border-stone-800 bg-stone-950/70 text-stone-400 font-bold">
                    <th className="py-3 px-4 text-start sticky-col bg-stone-950 whitespace-nowrap">{isEn ? 'Raw Material' : 'خام مال'}</th>
                    <th className="py-3 px-3 text-start">{isEn ? 'Category' : 'کیٹیگری'}</th>
                    <th className="py-3 px-3 text-start">{isEn ? 'Stock Level' : 'موجودہ اسٹاک'}</th>
                    <th className="py-3 px-3 text-start">{isEn ? 'Unit Cost' : 'فی یونٹ ریٹ'}</th>
                    <th className="py-3 px-3 text-start">{isEn ? 'Total Value' : 'کل مالیت'}</th>
                    <th className="py-3 px-3 text-start">{isEn ? 'Supplier' : 'سپلائر'}</th>
                    <th className="py-3 px-4 text-end">{isEn ? 'Actions' : 'کارروائی'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-800/60">
                  {filteredMaterials.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-stone-500">
                        {isEn ? 'No raw material items match your search.' : 'کوئی را میٹریل ریکارڈ دستیاب نہیں ہے۔'}
                      </td>
                    </tr>
                  ) : (
                    filteredMaterials.map((item) => {
                      const isLow = item.currentStock <= item.minAlertStock;
                      return (
                        <tr key={item.id} className="hover:bg-stone-800/30 transition-colors">
                          <td className="py-3 px-4 sticky-col bg-stone-900">
                            <div className="font-bold text-stone-100 flex items-center gap-1.5 min-w-[140px]">
                              {item.name}
                              {isLow && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] bg-rose-500/20 text-rose-400 font-bold border border-rose-500/40">
                                  {isEn ? 'LOW' : 'کم ہے'}
                                </span>
                              )}
                            </div>
                            <span className="block text-[11px] text-amber-400 font-urdu">{item.nameUrdu}</span>
                          </td>
                          <td className="py-3 px-3 text-stone-400 capitalize">
                            {item.category.replace('_', ' ')}
                          </td>
                          <td className="py-3 px-3">
                            <span className={`font-mono font-bold text-sm ${isLow ? 'text-rose-400' : 'text-emerald-400'}`}>
                              {item.currentStock} {item.unit}
                            </span>
                            <span className="block text-[10px] text-stone-500">
                              {isEn ? 'Alert under' : 'الرٹ حد'}: {item.minAlertStock} {item.unit}
                            </span>
                          </td>
                          <td className="py-3 px-3 money-num text-stone-300">
                            {formatMoney(item.costPerUnit, settings)} / {item.unit}
                          </td>
                          <td className="py-3 px-3 money-num font-bold text-amber-400">
                            {formatMoney(Math.round(item.currentStock * item.costPerUnit), settings)}
                          </td>
                          <td className="py-3 px-3 text-stone-400 text-[11px]">
                            {item.supplier || '—'}
                          </td>
                          <td className="py-3 px-4 text-end">
                            <div className="flex items-center justify-end gap-2">
                              <button
                                onClick={() => handleOpenRestock(item)}
                                className="min-h-[40px] flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 font-bold text-xs transition-colors cursor-pointer border border-amber-500/30"
                              >
                                <RefreshCw className="h-3.5 w-3.5" />
                                {isEn ? 'Restock' : 'اسٹاک ڈالیں'}
                              </button>
                              <button
                                onClick={() => { setAdjustMaterial(item); setAdjustDelta(''); setAdjustReason(''); }}
                                className="min-h-[40px] px-2.5 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 font-bold text-xs cursor-pointer border border-stone-700"
                              >
                                {isEn ? 'Adjust' : 'ایڈجسٹ'}
                              </button>
                              <button
                                onClick={() => handleDelete(item.id)}
                                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-stone-500 hover:text-rose-400 hover:bg-stone-800 transition-colors cursor-pointer"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Menu Recipe BOM Formulas */}
      {activeTab === 'bom' && (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-stone-900 border border-stone-800 text-xs text-stone-300 flex items-center justify-between">
            <span>
              {isEn
                ? 'These Bill of Materials (BOM) formulas dictate the exact quantity of raw materials deducted each time a dish is ordered.'
                : 'ہر ڈش کے آرڈر پر کچن سے منہا ہونے والے خام مال کے فارمولے درج ذیل ہیں۔'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {menuItems.map((dish) => {
              const boms = dish.recipeBOM || [];

              return (
                <div key={dish.id} className="glass-card p-4 rounded-2xl border border-stone-800 bg-stone-900/60 space-y-3">
                  <div className="flex items-center justify-between border-b border-stone-800 pb-2">
                    <div>
                      <h4 className="font-bold text-stone-100">{dish.name}</h4>
                      <span className="text-xs text-amber-400 font-urdu">{dish.nameUrdu}</span>
                    </div>
                    <span className="money-num font-bold text-sm text-emerald-400">
                      {formatMoney(dish.price, settings)}
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <span className="text-[11px] font-bold text-stone-400">
                      {isEn ? 'Ingredient Depletion Formula (Per Order):' : 'فی پلیٹ خام مال کھپت:'}
                    </span>
                    {boms.map((b, idx) => (
                      <div key={idx} className="flex items-center justify-between text-xs py-1 px-2.5 rounded-lg bg-stone-950/50 border border-stone-800/60">
                        <span className="text-stone-300 flex items-center gap-1.5">
                          <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                          {b.rawMaterialName}
                        </span>
                        <span className="font-mono font-bold text-amber-400">
                          {b.qtyRequired} {b.unit}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Tab 3: Auto-Depletion Simulator */}
      {activeTab === 'mandi' && (
        <div className="space-y-4">
          <div className="glass-card p-5 rounded-3xl border border-stone-800 bg-stone-900/70 space-y-3">
            <h3 className="font-black text-white text-sm">{isEn ? 'Daily Mandi Rates Board (Editable Rate / Unit)' : 'روزانہ منڈی ریٹس لسٹ'}</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              {materials.map(mat => (
                <div key={mat.id} className="p-3 rounded-2xl bg-stone-950 border border-stone-800 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-white">{mat.name}</div>
                    <div className="text-[10px] text-stone-400">{mat.supplier} • per {mat.unit}</div>
                  </div>
                  <input
                    type="number"
                    min={0}
                    defaultValue={mat.costPerUnit}
                    key={`${mat.id}-${mat.costPerUnit}`}
                    onBlur={(e) => {
                      const nextRate = Number(e.target.value);
                      if (Number.isNaN(nextRate) || nextRate < 0) { e.target.value = String(mat.costPerUnit); return; }
                      if (nextRate === mat.costPerUnit) return;
                      dataService.saveRawMaterial({ ...mat, costPerUnit: nextRate, lastRestockedAt: new Date().toISOString().split('T')[0] });
                      setMaterials(dataService.getRawMaterials());
                    }}
                    className="w-24 text-end p-1.5 rounded-lg bg-stone-900 border border-amber-500/40 text-amber-400 font-mono font-bold"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="glass-card p-4 sm:p-5 rounded-3xl border border-stone-800 bg-stone-900/70 space-y-3 overflow-hidden">
            <h3 className="font-black text-white text-sm">{isEn ? 'Standard vs Actual Dish Cost & Batch Margin' : 'معیاری بمقابلہ اصل ڈش لاگت و منافع'}</h3>
            <div className="overflow-x-auto max-w-full">
            <table className="w-full min-w-[560px] text-start text-xs">
              <thead>
                <tr className="border-b border-stone-800 text-stone-400">
                  <th className="pb-2 pe-3 text-start sticky-col bg-stone-900 whitespace-nowrap">Dish Name</th>
                  <th className="pb-2 text-end">Sale Price</th>
                  <th className="pb-2 text-end">Standard Cost</th>
                  <th className="pb-2 text-end">Recipe BOM Cost</th>
                  <th className="pb-2 text-end">Margin %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-800">
                {menuItems.map(dish => {
                  const bomCost = (dish.recipeBOM || []).reduce((s, b) => {
                    const rm = materials.find(m => m.id === b.rawMaterialId);
                    return s + (b.qtyRequired * (rm?.costPerUnit || 0));
                  }, 0);
                  const effCost = bomCost > 0 ? Math.round(bomCost) : (dish.costPrice || Math.round(dish.price * 0.45));
                  const marginPct = dish.price > 0 ? Math.round(((dish.price - effCost) / dish.price) * 100) : 0;
                  return (
                    <tr key={dish.id}>
                      <td className="py-2 pe-3 font-bold text-white sticky-col bg-stone-900">{dish.name}</td>
                      <td className="py-2 text-end money-num">{formatMoney(dish.price, settings)}</td>
                      <td className="py-2 text-end money-num text-stone-400">{formatMoney(dish.costPrice || effCost, settings)}</td>
                      <td className="py-2 text-end money-num text-amber-400">{bomCost > 0 ? formatMoney(Math.round(bomCost), settings) : 'Est. Standard'}</td>
                      <td className="py-2 text-end font-mono font-bold text-emerald-400">{marginPct}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'batch' && (
        <div className="space-y-4">
          {batchSavedBanner && (
            <div className="p-3.5 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs font-bold flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
              <span>{batchSavedBanner}</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <form onSubmit={handlePostBatchCooking} className="glass-card p-5 rounded-3xl border border-stone-800 bg-stone-900/70 space-y-4 text-xs">
              <h3 className="font-black text-white text-sm flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-amber-400" />
                {isEn ? 'Post Central Kitchen / Bulk Dish Batch' : 'بلک بیچ کوکنگ پروڈکشن درج کریں'}
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-stone-400 font-bold mb-1">{isEn ? 'Dish / Recipe' : 'ڈش / ریسیپی'}</label>
                  <select
                    value={selectedBatchDish?.id || ''}
                    onChange={(e) => { setBatchDishId(e.target.value); setBatchActualOverrides({}); }}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-stone-100 outline-none"
                  >
                    {menuItems.map(m => (
                      <option key={m.id} value={m.id}>
                        {m.name} {(m.recipeBOM || []).length > 0 ? `(${m.recipeBOM!.length} BOM items)` : '(Est.)'}
                      </option>
                    ))}
                  </select>
                  <div className="mt-1.5">
                    <InlineAdd
                      label={isEn ? 'Nayi Dish Add Karein' : 'نئی ڈش شامل کریں'}
                      title={isEn ? 'Nayi Dish Add Karein' : 'نئی ڈش شامل کریں'}
                      saveLabel={isEn ? 'Save & Select' : 'محفوظ کر کے منتخب کریں'}
                      cancelLabel={isEn ? 'Cancel' : 'منسوخ'}
                      fields={[
                        { key: 'name', label: isEn ? 'Dish Name' : 'ڈش کا نام', required: true },
                        { key: 'price', label: isEn ? 'Price (Rs)' : 'قیمت (روپے)', type: 'number', required: true },
                      ]}
                      onSave={(v) => { const dish = createDishInline(v.name, Number(v.price) || 0); setBatchDishId(dish.id); setBatchActualOverrides({}); }}
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-stone-400 font-bold mb-1">{isEn ? 'Batch Qty' : 'بیچ مقدار'}</label>
                  <input
                    type="number"
                    min={1}
                    value={batchQty}
                    onChange={(e) => setBatchQty(Math.max(1, Number(e.target.value)))}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-stone-100 font-mono font-bold outline-none"
                  />
                </div>
              </div>

              {(selectedBatchDish?.recipeBOM || []).length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11px] font-bold text-stone-400">{isEn ? 'Ingredient Consumption (Standard vs Actual)' : 'اجزاء کی کھپت'}</div>
                  <div className="space-y-1.5 max-h-52 overflow-y-auto">
                    {(selectedBatchDish?.recipeBOM || []).map(b => {
                      const rm = materials.find(m => m.id === b.rawMaterialId);
                      const planned = Number((b.qtyRequired * Number(batchQty)).toFixed(3));
                      const actual = batchActualOverrides[b.rawMaterialId] !== undefined ? batchActualOverrides[b.rawMaterialId] : planned;
                      return (
                        <div key={b.rawMaterialId} className="p-2.5 rounded-xl bg-stone-950 border border-stone-800 flex items-center justify-between gap-2">
                          <div>
                            <div className="font-bold text-stone-200">{b.rawMaterialName}</div>
                            <div className="text-[10px] text-stone-500">Std: {planned} {b.unit} • Stock: {rm?.currentStock ?? 0} {b.unit}</div>
                          </div>
                          <input
                            type="number"
                            step="0.01"
                            min={0}
                            value={actual}
                            onChange={(e) => setBatchActualOverrides(prev => ({ ...prev, [b.rawMaterialId]: Number(e.target.value) }))}
                            className="w-24 text-end bg-stone-900 border border-amber-500/40 rounded-lg px-2 py-1 text-amber-300 font-mono font-bold"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-stone-400 font-bold mb-1">{isEn ? 'Prep Waste Qty' : 'ضائع مقدار'}</label>
                  <input
                    type="number"
                    min={0}
                    step="0.5"
                    value={batchWaste}
                    onChange={(e) => setBatchWaste(Math.max(0, Number(e.target.value)))}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-stone-100 font-mono outline-none"
                  />
                </div>
                <div>
                  <label className="block text-stone-400 font-bold mb-1">{isEn ? 'Chef Note' : 'شیف نوٹ'}</label>
                  <input
                    type="text"
                    placeholder="e.g. Dinner rush Daig #2"
                    value={batchNotes}
                    onChange={(e) => setBatchNotes(e.target.value)}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-stone-100 outline-none"
                  />
                </div>
              </div>

              {(() => {
                if (!selectedBatchDish || batchQty <= 0) return null;
                const bom = selectedBatchDish.recipeBOM || [];
                const estTotalCost = bom.length > 0
                  ? bom.reduce((sum, b) => {
                      const rm = materials.find((r) => r.id === b.rawMaterialId);
                      const planned = Number((b.qtyRequired * Number(batchQty)).toFixed(3));
                      const actual = batchActualOverrides[b.rawMaterialId] !== undefined ? Number(batchActualOverrides[b.rawMaterialId]) : planned;
                      return sum + (actual * (rm?.costPerUnit || 0));
                    }, 0)
                  : 0;
                const sellableQty = Math.max(1, Number(batchQty) - (Number(batchWaste) || 0));
                const estPerPortion = Math.round((estTotalCost / sellableQty) * 100) / 100;
                const lowItem = bom.find((b) => {
                  const rm = materials.find((r) => r.id === b.rawMaterialId);
                  if (!rm) return false;
                  const planned = Number((b.qtyRequired * Number(batchQty)).toFixed(3));
                  const actual = batchActualOverrides[b.rawMaterialId] !== undefined ? Number(batchActualOverrides[b.rawMaterialId]) : planned;
                  return actual > (rm.currentStock || 0);
                });
                return (
                  <div className={`p-3 rounded-2xl border text-[11px] flex flex-wrap items-center justify-between gap-2 ${lowItem ? 'bg-rose-500/10 border-rose-500/40 text-rose-300' : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'}`}>
                    <span>
                      <strong>{isEn ? 'Live Preview:' : 'پیش نظارہ:'}</strong>{' '}
                      {isEn ? 'Est. Cost' : 'تخمینی لاگت'}: <strong className="money-num">{formatMoney(Math.round(estTotalCost), settings)}</strong> ·{' '}
                      {isEn ? 'Per Portion' : 'فی پورشن'}: <strong className="money-num">{formatMoney(estPerPortion, settings)}</strong>
                    </span>
                    {bom.length === 0 && (
                      <span className="font-bold text-rose-400">⚠️ {isEn ? 'No recipe (BOM) for this dish — batch blocked.' : 'اس ڈش کی ریسیپی نہیں — بیچ روکا گیا۔'}</span>
                    )}
                    {lowItem && (
                      <label className="flex items-center gap-1.5 font-bold text-rose-400 cursor-pointer">
                        <input type="checkbox" checked={batchAllowShortfall} onChange={e => setBatchAllowShortfall(e.target.checked)} className="h-4 w-4 accent-rose-500" />
                        {isEn ? `Low stock: ${lowItem.rawMaterialName} — allow shortfall` : `اسٹاک کم: ${lowItem.rawMaterialName} — اجازت دیں`}
                      </label>
                    )}
                  </div>
                );
              })()}

              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-black text-xs cursor-pointer shadow-lg"
              >
                {isEn ? 'Post Batch Production & Deduct Raw Stock' : 'بیچ پروڈکشن درج کریں اور اسٹاک منہا کریں'}
              </button>
            </form>

            <div className="glass-card p-5 rounded-3xl border border-stone-800 bg-stone-900/70 space-y-3 text-xs">
              <h3 className="font-black text-white text-sm">{isEn ? 'Recent Batch Cost & Variance Log' : 'حالیہ بیچ کاسٹ و ویریئنس لاگ'}</h3>
              {batchLogs.length === 0 ? (
                <div className="py-12 text-center text-stone-500">{isEn ? 'No batch runs recorded yet.' : 'ابھی کوئی بیچ درج نہیں ہوا۔'}</div>
              ) : (
                <div className="space-y-2 max-h-80 overflow-y-auto">
                  {batchLogs.map(log => (
                    <div key={log.id} className="p-3 rounded-xl bg-stone-950 border border-stone-800 space-y-1">
                      <div className="flex items-center justify-between font-bold text-white">
                        <span>{log.batchQty}x {log.dishName}</span>
                        <span className={log.variance > 0 ? 'text-rose-400 money-num' : 'text-emerald-400 money-num'}>
                          Variance: {log.variance >= 0 ? '+' : ''}{formatMoney(log.variance, settings)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-stone-400 money-num">
                        <span>Std: {formatMoney(log.standardCost, settings)} • Actual: {formatMoney(log.actualCost, settings)}{log.costPerPortion ? ` • /portion ${formatMoney(log.costPerPortion, settings)}` : ''}</span>
                        <span className="flex items-center gap-2">Waste: {log.wasteQty} • {new Date(log.timestamp).toLocaleTimeString()}
                          <button type="button" onClick={() => { if (dataService.reverseBatchCooking(log.id)) { setMaterials(dataService.getRawMaterials()); setBatchLogs(dataService.getBatchLogs()); } }} className="min-h-[40px] px-2 rounded-lg bg-rose-500/15 text-rose-300 border border-rose-500/40 font-bold cursor-pointer">{isEn ? 'Reverse' : 'واپس'}</button>
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'depletion' && (
        <div className="glass-card p-6 rounded-3xl border border-stone-800 bg-stone-900/70 space-y-4">
          <div className="flex items-center gap-3">
            <div className="p-3 rounded-2xl bg-amber-500/10 text-amber-400">
              <Sparkles className="h-6 w-6" />
            </div>
            <div>
              <h3 className="font-black text-stone-100 text-base">
                {isEn ? 'Real-Time Inventory Auto-Depletion Flow' : 'ریئل ٹائم خودکار انوینٹری کٹوتی فلو'}
              </h3>
              <p className="text-xs text-stone-400">
                {isEn
                  ? 'Whenever a cashier, captain, or waiter creates a Dine-In or Takeaway order, the ERP engine calculates the BOM and immediately decrements raw stock.'
                  : 'جب بھی کیشئر یا ویٹر آرڈر درج کرتا ہے، سافٹ ویئر بغیر کسی تاخیر کے خام مال کی کٹوتی فوری طور پر لاگو کرتا ہے۔'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3">
            <div className="p-3 rounded-xl bg-stone-950/80 border border-stone-800 text-xs">
              <span className="font-bold text-amber-400 block mb-1">1. Order Placed at POS / Waiter App</span>
              <p className="text-stone-400">Waiters select Chicken Shinwari Full (Qty: 2). Order is dispatched to KDS kitchen.</p>
            </div>

            <div className="p-3 rounded-xl bg-stone-950/80 border border-stone-800 text-xs">
              <span className="font-bold text-amber-400 block mb-1">2. Recipe BOM Trigger</span>
              <p className="text-stone-400">Engine scans BOM: 2 x 1.0kg Chicken = 2kg, 2 x 150ml Oil = 300ml, 2 x 300g Tomatoes = 600g.</p>
            </div>

            <div className="p-3 rounded-xl bg-stone-950/80 border border-stone-800 text-xs">
              <span className="font-bold text-emerald-400 block mb-1">3. Live Balance Updated</span>
              <p className="text-stone-400">Stock balances adjust in real-time. If stock dips below threshold, Red Alert triggers.</p>
            </div>
          </div>
        </div>
      )}

      {/* Restock Modal */}
      {restockModalOpen && selectedMaterial && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-xs">
          <div className="bg-stone-900 border border-stone-800 rounded-3xl w-full max-w-md overflow-y-auto shadow-2xl max-h-[92dvh]">
            <div className="p-5 border-b border-stone-800 bg-stone-950/60 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-stone-100 text-sm">
                  {isEn ? 'Restock Material:' : 'نیا اسٹاک درج کریں:'} {selectedMaterial.name}
                </h3>
                <span className="text-xs text-amber-400 font-urdu">{selectedMaterial.nameUrdu}</span>
              </div>
              <button
                onClick={() => setRestockModalOpen(false)}
                className="p-1 rounded-lg text-stone-400 hover:text-stone-100 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveRestock} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block text-stone-300 font-bold mb-1">
                  {isEn ? 'Current Available Stock' : 'موجودہ اسٹاک'}:
                </label>
                <input
                  type="text"
                  disabled
                  value={`${selectedMaterial.currentStock} ${selectedMaterial.unit}`}
                  className="w-full bg-stone-950 border border-stone-800 rounded-xl px-3 py-2 text-stone-400 font-mono"
                />
              </div>

              <div>
                <label className="block text-stone-300 font-bold mb-1">
                  {isEn ? `Quantity to Add (${selectedMaterial.unit})` : `کتنی مقدار ڈالنی ہے (${selectedMaterial.unit})`} *
                </label>
                <input
                  type="number"
                  step="0.1"
                  required
                  value={restockQty}
                  onChange={(e) => setRestockQty(Number(e.target.value))}
                  className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-stone-100 font-mono font-bold focus:ring-2 focus:ring-amber-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-stone-300 font-bold mb-1">
                  {isEn ? `Unit Purchase Cost (${settings.currencySymbol || settings.defaultCurrency || 'Rs.'})` : `فی یونٹ نئی خریداری قیمت (${settings.currencySymbol || settings.defaultCurrency || 'روپے'})`}
                </label>
                <input
                  type="number"
                  required
                  value={restockCost}
                  onChange={(e) => setRestockCost(Number(e.target.value))}
                  className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-stone-100 font-mono font-bold focus:ring-2 focus:ring-amber-500 outline-none"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-stone-300 cursor-pointer select-none pt-1">
                <input
                  type="checkbox"
                  checked={restockOnCredit}
                  onChange={(e) => setRestockOnCredit(e.target.checked)}
                  className="rounded border-stone-600 bg-stone-950 text-amber-500 focus:ring-amber-500"
                />
                <span>{isEn ? 'Record as Open Vendor Payable (Mandi Khata)' : 'وینڈر کھاتہ واجبات میں شامل کریں'}</span>
              </label>

              <div className="flex justify-end gap-2 pt-3 border-t border-stone-800">
                <button
                  type="button"
                  onClick={() => setRestockModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-stone-700 text-stone-300 font-bold cursor-pointer"
                >
                  {isEn ? 'Cancel' : 'منسوخ'}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-stone-950 font-black cursor-pointer shadow-sm"
                >
                  {isEn ? 'Save Restock' : 'اسٹاک محفوظ کریں'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* New Material Modal */}
      {newModalOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-xs">
          <div className="bg-stone-900 border border-stone-800 rounded-3xl w-full max-w-lg overflow-y-auto shadow-2xl max-h-[92dvh]">
            <div className="p-5 border-b border-stone-800 bg-stone-950/60 flex items-center justify-between">
              <h3 className="font-bold text-stone-100 text-sm">
                {isEn ? 'Register New Raw Material' : 'نیا خام مال / انگریڈینٹ درج کریں'}
              </h3>
              <button
                onClick={() => setNewModalOpen(false)}
                className="p-1 rounded-lg text-stone-400 hover:text-stone-100 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveNewMaterial} className="p-5 space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-stone-300 font-bold mb-1">
                    {isEn ? 'English Name' : 'انگریزی نام'} *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Mutton Ribs"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-stone-100 focus:ring-2 focus:ring-amber-500 outline-none"
                  />
                </div>

                <div>
                  <label className="block text-stone-300 font-bold mb-1 font-urdu">
                    {isEn ? 'Urdu Name' : 'اردو نام'}
                  </label>
                  <input
                    type="text"
                    placeholder="مثلاً مٹن چانپ"
                    value={formData.nameUrdu}
                    onChange={(e) => setFormData({ ...formData, nameUrdu: e.target.value })}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-stone-100 font-urdu focus:ring-2 focus:ring-amber-500 outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-stone-300 font-bold mb-1">
                    {isEn ? 'Category' : 'کیٹیگری'}
                  </label>
                  <select
                    value={formData.category}
                    onChange={(e) => setFormData({ ...formData, category: e.target.value as RawMaterialCategory })}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-stone-200 outline-none"
                  >
                    <option value="poultry_meat">Meat &amp; Poultry (گوشت و مرغی)</option>
                    <option value="rice_grains">Rice & Grains (چاول و اناج)</option>
                    <option value="oil_ghee">Oil & Ghee (تیل و گھی)</option>
                    <option value="vegetables">Vegetables (سبزی)</option>
                    <option value="dairy">Dairy (دودھ و دہی)</option>
                    <option value="spices_dry">Spices (مصالحہ)</option>
                    <option value="beverages_supplies">Beverages (کولڈ ڈرنکس)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-stone-300 font-bold mb-1">
                    {isEn ? 'Unit of Measurement' : 'پیمائش کا یونٹ'}
                  </label>
                  <select
                    value={formData.unit}
                    onChange={(e) => setFormData({ ...formData, unit: e.target.value as RawMaterial['unit'] })}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-stone-200 outline-none"
                  >
                    <option value="kg">Kilogram (kg)</option>
                    <option value="g">Gram (g)</option>
                    <option value="liter">Liter (L)</option>
                    <option value="ml">Milliliter (ml)</option>
                    <option value="piece">Piece (بوتل / دانہ)</option>
                    <option value="packet">Packet (پیکٹ)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-stone-300 font-bold mb-1">
                    {isEn ? 'Opening Stock' : 'ابتدائی اسٹاک'}
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    value={formData.currentStock}
                    onChange={(e) => setFormData({ ...formData, currentStock: Number(e.target.value) })}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-stone-100 font-mono outline-none"
                  />
                </div>

                <div>
                  <label className="block text-stone-300 font-bold mb-1">
                    {isEn ? 'Min Alert' : 'کم از کم الرٹ'}
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    value={formData.minAlertStock}
                    onChange={(e) => setFormData({ ...formData, minAlertStock: Number(e.target.value) })}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-stone-100 font-mono outline-none"
                  />
                </div>

                <div>
                  <label className="block text-stone-300 font-bold mb-1">
                    {isEn ? `Unit Cost (${settings.currencySymbol || settings.defaultCurrency || 'Rs.'})` : 'فی یونٹ لاگت'}
                  </label>
                  <input
                    type="number"
                    value={formData.costPerUnit}
                    onChange={(e) => setFormData({ ...formData, costPerUnit: Number(e.target.value) })}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-stone-100 font-mono outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-stone-300 font-bold mb-1">
                  {isEn ? 'Supplier / Dealer Name' : 'سپلائر یا وینڈر کا نام'}
                </label>
                <input
                  type="text"
                  list="inventory-known-suppliers"
                  placeholder="e.g. Al-Noor Traders"
                  value={formData.supplier}
                  onChange={(e) => setFormData({ ...formData, supplier: e.target.value })}
                  className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-stone-100 outline-none"
                />
                <datalist id="inventory-known-suppliers">
                  {[...new Set(materials.map(m => m.supplier).filter(Boolean))].map(name => <option key={name as string} value={name as string} />)}
                </datalist>
                <p className="text-[11px] text-stone-400 mt-1">{isEn ? 'Naya supplier? Name likh dein — save ho jayega, agli dafa list me ayega.' : 'نیا سپلائر؟ نام لکھ دیں — محفوظ ہو جائے گا۔'}</p>
              </div>

              <label className="flex items-center gap-2 text-xs text-stone-300 cursor-pointer select-none pt-1">
                <input
                  type="checkbox"
                  checked={restockOnCredit}
                  onChange={(e) => setRestockOnCredit(e.target.checked)}
                  className="rounded border-stone-600 bg-stone-950 text-amber-500 focus:ring-amber-500"
                />
                <span>{isEn ? 'Record as Open Vendor Payable (Mandi Khata)' : 'وینڈر کھاتہ واجبات میں شامل کریں'}</span>
              </label>

              <div className="flex justify-end gap-2 pt-3 border-t border-stone-800">
                <button
                  type="button"
                  onClick={() => setNewModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-stone-700 text-stone-300 font-bold cursor-pointer"
                >
                  {isEn ? 'Cancel' : 'منسوخ'}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-stone-950 font-black cursor-pointer shadow-sm"
                >
                  {isEn ? 'Register Material' : 'محفوظ کریں'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {invError && (
        <div className="fixed bottom-4 inset-x-4 sm:inset-x-auto sm:end-4 z-[80] p-3 rounded-2xl bg-rose-950 border border-rose-500/50 text-xs font-bold text-rose-200 shadow-2xl">{invError}</div>
      )}

      {adjustMaterial && (
        <div className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3" onClick={() => setAdjustMaterial(null)}>
          <div className="w-full max-w-sm bg-stone-900 rounded-3xl border border-amber-500/30 p-5 space-y-3" onClick={e => e.stopPropagation()}>
            <h3 className="font-black text-white text-sm">{isEn ? 'Adjust Stock' : 'اسٹاک ایڈجسٹ'} — {adjustMaterial.name}</h3>
            <p className="text-[11px] text-stone-400">{isEn ? `Current: ${adjustMaterial.currentStock} ${adjustMaterial.unit}. Negative = write-off (spoilage/damage), positive = found stock.` : `موجودہ: ${adjustMaterial.currentStock} ${adjustMaterial.unit}۔ منفی = خراب/ضائع، مثبت = اضافی ملا۔`}</p>
            <input type="number" step="0.001" value={adjustDelta} onChange={e => setAdjustDelta(e.target.value)} placeholder="+/- qty" className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-white font-mono" />
            <input type="text" value={adjustReason} onChange={e => setAdjustReason(e.target.value)} placeholder={isEn ? 'Reason (e.g. spoiled)' : 'وجہ'} className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-white" />
            <div className="flex gap-2">
              <button type="button" onClick={() => setAdjustMaterial(null)} className="flex-1 py-2 rounded-xl border border-stone-700 text-stone-300 font-bold cursor-pointer">{isEn ? 'Cancel' : 'منسوخ'}</button>
              <button type="button" onClick={handleAdjust} className="flex-1 py-2 rounded-xl bg-amber-500 text-stone-950 font-black cursor-pointer">{isEn ? 'Apply' : 'لاگو'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
