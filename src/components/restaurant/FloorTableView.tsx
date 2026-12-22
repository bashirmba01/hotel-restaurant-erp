import React, { useState, useEffect } from 'react';
import { RestaurantTable, TableStatus, FloorArea, RestaurantOrder } from '../../types';
import { dataService } from '../../services/dataService';
import { useLanguage } from '../../context/LanguageContext';
import { formatMoney } from '../../utils/money';
import { computeBill, computeSubtotal } from '../../utils/billing';
import { ReceiptModal } from './ReceiptModal';
import { InlineAdd, createTableInline } from '../common/InlineAdd';
import { useBodyScrollLock } from '../../utils/useBodyScrollLock';
import {
  LayoutGrid,
  Users,
  Clock,
  ArrowRightLeft,
  CheckCircle2,
  UtensilsCrossed,
  Receipt,
  X,
  Plus,
  Edit,
  Trash2,
  Building2,
  Check,
  AlertTriangle,
  Layers,
  GitMerge,
  Split,
  DollarSign,
  Printer,
  QrCode,
  ExternalLink
} from 'lucide-react';
import QRCode from 'qrcode';

interface FloorTableViewProps {
  onSelectTableForOrder: (tableId: string) => void;
}

export const FloorTableView: React.FC<FloorTableViewProps> = ({ onSelectTableForOrder }) => {
  const { isEn, t } = useLanguage();
  const settings = dataService.getSettings();
  const [floors, setFloors] = useState<FloorArea[]>(() => dataService.getFloors());
  const [tables, setTables] = useState<RestaurantTable[]>(() => dataService.getTables());
  const [activeFloorId, setActiveFloorId] = useState<string>(floors[0]?.id || 'floor_main');

  // Live clock for elapsed-time chips on occupied tables (real order timestamps).
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  const elapsedForTable = (table: RestaurantTable): string | null => {
    if (!table.currentOrderId) return null;
    const order = dataService.getOrders().find(o => o.id === table.currentOrderId);
    if (!order?.timestamp) return null;
    const mins = Math.max(0, Math.floor((now - new Date(order.timestamp).getTime()) / 60000));
    if (mins < 1) return t('Just now', 'ابھی ابھی');
    if (mins < 60) return `${mins} min`;
    return `${Math.floor(mins / 60)}h ${mins % 60}m`;
  };

  useEffect(() => {
    const syncFloorsTables = () => {
      const f = dataService.getFloors();
      setFloors(f);
      setTables(dataService.getTables());
    };
    window.addEventListener('restaurant_db_ready', syncFloorsTables);
    window.addEventListener('restaurant_data_updated', syncFloorsTables);
    return () => {
      window.removeEventListener('restaurant_db_ready', syncFloorsTables);
      window.removeEventListener('restaurant_data_updated', syncFloorsTables);
    };
  }, []);

  // Table Shift Modal State
  const [shiftModalOpen, setShiftModalOpen] = useState(false);
  const [sourceTable, setSourceTable] = useState<RestaurantTable | null>(null);
  const [targetTableId, setTargetTableId] = useState<string>('');

  // Table Merge & Split Modal State
  const [mergeSplitModalOpen, setMergeSplitModalOpen] = useState(false);
  const [mergeTargetTableId, setMergeTargetTableId] = useState<string>('');
  const [splitCount, setSplitCount] = useState<number>(2);
  const [splitResult, setSplitResult] = useState<{ parts: number[]; splitAmount: number; receiptNumbers: string[] } | null>(null);
  const [mergeSplitTab, setMergeSplitTab] = useState<'merge' | 'split'>('merge');

  // Table Add / Edit Modal State
  const [tableModalOpen, setTableModalOpen] = useState(false);
  const [qrTableModal, setQrTableModal] = useState<{ table: RestaurantTable; dataUrl: string; url: string } | null>(null);
  const [editingTable, setEditingTable] = useState<RestaurantTable | null>(null);
  const [tableFormData, setTableFormData] = useState<{
    tableNumber: string;
    capacity: number;
    floorId: string;
    status: TableStatus;
  }>({
    tableNumber: '',
    capacity: 4,
    floorId: activeFloorId,
    status: 'vacant'
  });

  // Floor / Hall Manager Modal State
  const [floorModalOpen, setFloorModalOpen] = useState(false);
  const [editingFloor, setEditingFloor] = useState<FloorArea | null>(null);
  const [floorFormData, setFloorFormData] = useState<{
    name: string;
    nameUrdu: string;
    badgeColor: string;
  }>({
    name: '',
    nameUrdu: '',
    badgeColor: '#f59e0b'
  });

  // Delete Confirmation Modal State
  const [deleteConfirm, setDeleteConfirm] = useState<{
    type: 'table' | 'floor';
    id: string;
    title: string;
    subtitle?: string;
  } | null>(null);

  // Table Bill & Settle State
  const [activeReceiptTable, setActiveReceiptTable] = useState<RestaurantOrder | null>(null);
  const [settleTableConfirm, setSettleTableConfirm] = useState<{ table: RestaurantTable; order: RestaurantOrder | null } | null>(null);
  const [orphanManagerPin, setOrphanManagerPin] = useState('');
  const [settleError, setSettleError] = useState('');

  const getActiveOrderForTable = (table: RestaurantTable): RestaurantOrder | undefined => {
    const allOrders = dataService.getOrders();
    if (table.currentOrderId) {
      const match = allOrders.find(o => o.id === table.currentOrderId && o.status !== 'completed' && o.status !== 'cancelled');
      if (match) return match;
    }
    return allOrders.find(o => o.tableId === table.id && o.status !== 'completed' && o.status !== 'cancelled');
  };

  const handlePrintTableBill = (table: RestaurantTable) => {
    const order = getActiveOrderForTable(table);
    if (order) {
      setActiveReceiptTable(order);
    } else {
      // No fabricated Rs 0 bill: an occupied table without an order is an
      // error state that needs manager resolution (see settle flow).
      setSettleError('');
      setOrphanManagerPin('');
      setSettleTableConfirm({ table, order: null });
    }
  };

  const handleSettleTable = (table: RestaurantTable, method: 'cash' | 'card' | 'online' = 'cash') => {
    const order = getActiveOrderForTable(table);
    if (!order) return; // orphaned table: manager-PIN path only
    const settled = dataService.settleOrder(order.id, method);
    if (!settled) {
      setSettleError(t('Settlement rejected — order already settled or cancelled.', 'ادائیگی مسترد — آرڈر پہلے ہی مکمل/منسوخ ہے۔'));
      setTables(dataService.getTables());
      return;
    }
    setTables(dataService.getTables());
    setSettleTableConfirm(null);
  };

  const handleForceFreeOrphanedTable = () => {
    if (!settleTableConfirm) return;
    const res = dataService.forceFreeOrphanedTable(settleTableConfirm.table.id, orphanManagerPin);
    if (!res.ok) {
      setSettleError(res.error || 'Manager PIN required.');
      return;
    }
    setTables(dataService.getTables());
    setSettleTableConfirm(null);
    setOrphanManagerPin('');
    setSettleError('');
  };

  const filteredTables = React.useMemo(
    () => tables.filter(t => t.floorId === activeFloorId),
    [tables, activeFloorId],
  );
  const statusCounts = React.useMemo(() => ({
    vacant: tables.filter(t => t.status === 'vacant').length,
    occupied: tables.filter(t => t.status === 'occupied').length,
    billed: tables.filter(t => t.status === 'billed').length,
    reserved: tables.filter(t => t.status === 'reserved').length,
  }), [tables]);

  const getStatusBadge = (status: TableStatus) => {
    switch (status) {
      case 'vacant':
        return {
          label: isEn ? 'Available' : 'خالی',
          color: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
          dot: 'bg-emerald-500'
        };
      case 'occupied':
        return {
          label: isEn ? 'Dining' : 'کھانا جاری',
          color: 'bg-rose-500/10 text-rose-400 border-rose-500/30',
          dot: 'bg-rose-500'
        };
      case 'reserved':
        return {
          label: isEn ? 'Reserved' : 'بک شدہ',
          color: 'bg-amber-500/10 text-amber-400 border-amber-500/30',
          dot: 'bg-amber-500'
        };
      case 'billed':
        return {
          label: isEn ? 'Bill Ready' : 'بل تیار',
          color: 'bg-blue-500/10 text-blue-400 border-blue-500/30',
          dot: 'bg-blue-500'
        };
    }
  };

  const handleToggleStatus = (table: RestaurantTable, nextStatus: TableStatus) => {
    if (table.currentOrderId && nextStatus === 'vacant') {
      alert(isEn ? 'This table has a live order — settle or void it first.' : 'اس ٹیبل پر فعال آرڈر ہے — پہلے وصولی کریں۔');
      return;
    }
    dataService.updateTableStatus(table.id, nextStatus);
    setTables(dataService.getTables());
  };

  const handleOpenShift = (table: RestaurantTable) => {
    setSourceTable(table);
    const firstVacant = tables.find(t => t.status === 'vacant' && t.id !== table.id);
    setTargetTableId(firstVacant?.id || '');
    setShiftModalOpen(true);
  };

  const handleConfirmShift = () => {
    if (!sourceTable || !targetTableId) return;
    const success = dataService.shiftTable(sourceTable.id, targetTableId);
    if (success) {
      setTables(dataService.getTables());
      setShiftModalOpen(false);
      setSourceTable(null);
    }
  };

  const handleOpenMergeSplit = (table: RestaurantTable) => {
    setSourceTable(table);
    setMergeTargetTableId('');
    setSplitCount(2);
    setSplitResult(null);
    setMergeSplitTab('merge');
    setMergeSplitModalOpen(true);
  };

  const handleExecuteMerge = () => {
    if (!sourceTable || !mergeTargetTableId) return;
    const ok = dataService.mergeTables(sourceTable.id, mergeTargetTableId);
    if (ok) {
      setTables(dataService.getTables());
      alert(isEn ? 'Tables and orders successfully merged!' : 'ٹیبلز اور آرڈرز کامیابی سے ایک بل میں یکجا کر دیے گئے!');
      setMergeSplitModalOpen(false);
    } else {
      alert(isEn ? 'Unable to merge. Both tables must have active orders.' : 'ضم کرنے میں ناکامی۔ دونوں ٹیبلز پر فعال آرڈر ہونا لازمی ہے۔');
    }
  };

  const [splitPaidParts, setSplitPaidParts] = useState<number[]>([]);
  const handleExecuteSplit = () => {
    if (!sourceTable || !sourceTable.currentOrderId) return;
    const result = dataService.splitBillEqual(sourceTable.currentOrderId, splitCount);
    setSplitResult(result);
    setSplitPaidParts([]);
  };

  const handlePaySplitPart = (partIndex: number, amount: number) => {
    if (!sourceTable?.currentOrderId) return;
    const settled = dataService.settleOrder(sourceTable.currentOrderId, 'cash', undefined, false, { amount });
    if (settled) {
      setSplitPaidParts(prev => [...prev, partIndex]);
      setTables(dataService.getTables());
      if (settled.paymentStatus === 'paid' || settled.settledAt) {
        setMergeSplitModalOpen(false);
        alert(isEn ? 'Bill fully settled — table freed.' : 'بل مکمل وصول — ٹیبل خالی ہو گئی۔');
      }
    } else {
      alert(isEn ? 'Payment rejected — order may already be settled.' : 'ادائیگی مسترد ہو گئی۔');
    }
  };

  // Table CRUD Handlers
  const handleOpenAddTable = () => {
    setEditingTable(null);
    const nextNum = tables.length + 1;
    setTableFormData({
      tableNumber: `T-${nextNum < 10 ? '0' + nextNum : nextNum}`,
      capacity: 4,
      floorId: activeFloorId,
      status: 'vacant'
    });
    setTableModalOpen(true);
  };

  const handleOpenEditTable = (table: RestaurantTable) => {
    setEditingTable(table);
    setTableFormData({
      tableNumber: table.tableNumber,
      capacity: table.capacity,
      floorId: table.floorId,
      status: table.status
    });
    setTableModalOpen(true);
  };

  const handleSaveTable = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tableFormData.tableNumber.trim()) return;

    // An occupied table with a live order can never be edited to vacant —
    // that strands the order invisibly.
    if (editingTable?.currentOrderId && tableFormData.status === 'vacant') {
      alert(isEn ? 'This table has a live order — settle or void it before marking vacant.' : 'اس ٹیبل پر فعال آرڈر ہے — پہلے وصولی کریں۔');
      return;
    }
    const tableToSave: RestaurantTable = {
      id: editingTable ? editingTable.id : `tbl_${Date.now()}`,
      tableNumber: tableFormData.tableNumber.trim().toUpperCase(),
      capacity: Number(tableFormData.capacity) || 4,
      floorId: tableFormData.floorId || activeFloorId,
      status: editingTable?.currentOrderId ? 'occupied' : tableFormData.status,
      currentOrderId: editingTable?.currentOrderId,
      occupiedSince: editingTable?.occupiedSince,
      waiterId: editingTable?.waiterId,
      waiterName: editingTable?.waiterName,
      guestCount: editingTable?.guestCount
    };

    dataService.saveTable(tableToSave);
    setTables(dataService.getTables());
    setTableModalOpen(false);
  };

  const handleDeleteTable = (table: RestaurantTable) => {
    setDeleteConfirm({
      type: 'table',
      id: table.id,
      title: isEn ? `Delete Table ${table.tableNumber}?` : `ٹیبل ${table.tableNumber} حذف کریں؟`,
      subtitle: isEn ? 'This table and its live assignment will be removed.' : 'یہ ٹیبل مستقل طور پر ختم ہو جائے گی۔'
    });
  };

  // Floor CRUD Handlers
  const handleOpenAddFloor = () => {
    setEditingFloor(null);
    setFloorFormData({
      name: '',
      nameUrdu: '',
      badgeColor: '#f59e0b'
    });
    setFloorModalOpen(true);
  };

  const handleOpenEditFloor = (floor: FloorArea) => {
    setEditingFloor(floor);
    setFloorFormData({
      name: floor.name,
      nameUrdu: floor.nameUrdu,
      badgeColor: floor.badgeColor
    });
    setFloorModalOpen(true);
  };

  const handleSaveFloor = (e: React.FormEvent) => {
    e.preventDefault();
    if (!floorFormData.name.trim()) return;

    const floorToSave: FloorArea = {
      id: editingFloor ? editingFloor.id : `floor_${Date.now()}`,
      name: floorFormData.name.trim(),
      nameUrdu: floorFormData.nameUrdu.trim() || floorFormData.name.trim(),
      badgeColor: floorFormData.badgeColor || '#f59e0b'
    };

    dataService.saveFloor(floorToSave);
    const updatedFloors = dataService.getFloors();
    setFloors(updatedFloors);
    if (!editingFloor) {
      setActiveFloorId(floorToSave.id);
    }
    setFloorModalOpen(false);
  };

  const handleDeleteFloor = (floor: FloorArea) => {
    setDeleteConfirm({
      type: 'floor',
      id: floor.id,
      title: isEn ? `Delete Dining Area "${floor.name}"?` : `ہال / سیکشن "${floor.nameUrdu}" حذف کریں؟`,
      subtitle: isEn ? 'Warning: All tables located in this floor area will also be deleted!' : 'انتباہ: اس سیکشن میں موجود تمام ٹیبلز بھی ختم ہو جائیں گی!'
    });
  };

  const handleConfirmDelete = () => {
    if (!deleteConfirm) return;
    if (deleteConfirm.type === 'table') {
      const res = dataService.deleteTable(deleteConfirm.id);
      if (!res.ok) alert(res.error || (isEn ? 'Table could not be deleted.' : 'ٹیبل حذف نہیں ہوئی۔'));
      setTables(dataService.getTables());
    } else if (deleteConfirm.type === 'floor') {
      dataService.deleteFloor(deleteConfirm.id);
      const updatedFloors = dataService.getFloors();
      setFloors(updatedFloors);
      setTables(dataService.getTables());
      if (activeFloorId === deleteConfirm.id) {
        setActiveFloorId(updatedFloors[0]?.id || '');
      }
    }
    setDeleteConfirm(null);
  };

  const FLOOR_COLORS = [
    '#f59e0b', // Amber
    '#10b981', // Emerald
    '#3b82f6', // Blue
    '#ec4899', // Pink
    '#8b5cf6', // Violet
    '#ef4444', // Red
    '#06b6d4', // Cyan
  ];

  // Any open table modal locks background scroll (mobile jump prevention).
  useBodyScrollLock(tableModalOpen || floorModalOpen || !!deleteConfirm || !!settleTableConfirm || !!qrTableModal || shiftModalOpen || mergeSplitModalOpen);

  return (
    <div className="space-y-6">
      {/* Floor & Table Management Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 p-4 rounded-3xl glass-card border border-amber-500/30 shadow-xl">
        {/* Floor Selection Tabs */}
        <div className="flex items-center gap-2 flex-wrap">
          {floors.map(floor => (
            <div key={floor.id} className="flex items-stretch gap-1 flex-1 min-w-[150px] max-w-full">
              <button
                onClick={() => setActiveFloorId(floor.id)}
                className={`min-h-[48px] px-4 py-2.5 rounded-2xl text-xs transition-all cursor-pointer flex items-center gap-2 ${
                  activeFloorId === floor.id
                    ? 'bg-gradient-to-r from-amber-400 to-lime-300 text-stone-950 font-black shadow-lg shadow-amber-500/25'
                    : 'bg-stone-900 border border-stone-800 text-stone-400 font-bold hover:text-white hover:border-amber-500/40'
                }`}
              >
                <div 
                  className="w-2.5 h-2.5 rounded-full" 
                  style={{ backgroundColor: floor.badgeColor || '#f59e0b' }} 
                />
                <div>
                  <span className="break-words">{floor.name}</span>
                  <span className="text-[10px] block opacity-80">{floor.nameUrdu}</span>
                </div>
              </button>

              {/* Edit/Delete beside the tab (never stacked over its label) */}
              <div className="flex flex-col justify-center gap-1">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleOpenEditFloor(floor);
                  }}
                  className="min-h-[24px] min-w-[36px] inline-flex items-center justify-center rounded-lg bg-stone-900 border border-stone-700 text-stone-400 hover:text-amber-400 cursor-pointer"
                  title={t('Edit Floor', 'سیکشن ترمیم کریں')}
                >
                  <Edit className="h-3 w-3" />
                </button>
                {floors.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteFloor(floor);
                    }}
                    className="min-h-[24px] min-w-[36px] inline-flex items-center justify-center rounded-lg bg-stone-900 border border-stone-700 text-stone-400 hover:text-rose-400 cursor-pointer"
                    title={t('Delete Floor', 'سیکشن حذف کریں')}
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>
          ))}

          {/* Add Floor Button */}
          <button
            onClick={handleOpenAddFloor}
            className="min-h-[48px] px-3 py-2.5 rounded-2xl bg-stone-900 hover:bg-stone-800 border border-dashed border-stone-700 hover:border-amber-500/60 text-stone-400 hover:text-amber-400 text-xs font-bold transition-all shrink-0 cursor-pointer flex items-center gap-1.5"
            title={t('Add Dining Section / Floor', 'نیا سیکشن / ہال شامل کریں')}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{t('+ Hall / Floor', '+ نیا ہال')}</span>
          </button>
        </div>

        {/* Right Controls: Legend & Add Table Button */}
        <div className="flex flex-wrap items-center gap-3">
          {/* Status Legend */}
          <div className="flex items-center gap-2.5 text-[11px] font-bold text-stone-400 flex-wrap">
            <div className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              <span>{t('Available', 'خالی')} ({statusCounts.vacant})</span>
            </div>
            <div className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse" />
              <span>{t('Dining', 'کھانا جاری')} ({statusCounts.occupied})</span>
            </div>
            <div className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-blue-500" />
              <span>{t('Billed', 'بل تیار')} ({statusCounts.billed})</span>
            </div>
            <div className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-amber-500" />
              <span>{t('Reserved', 'بک')} ({statusCounts.reserved})</span>
            </div>
          </div>

          {/* Add Table Button */}
          <button
            onClick={handleOpenAddTable}
            className="min-h-[48px] px-4 py-2.5 rounded-2xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-black font-black text-xs transition-all flex items-center gap-2 shadow-md shadow-amber-500/20 cursor-pointer shrink-0"
          >
            <Plus className="h-4 w-4 stroke-[3]" />
            <span>{t('Add New Table', 'نئی ٹیبل شامل کریں')}</span>
          </button>
        </div>
      </div>

      {/* Visual Table Cards Grid */}
      {filteredTables.length === 0 ? (
        <div className="p-12 rounded-3xl glass-card border border-stone-800 text-center space-y-4">
          <LayoutGrid className="h-12 w-12 mx-auto text-amber-500/40" />
          <h3 className="text-lg font-bold text-white">
            {t('No Tables in this Floor Area', 'اس ہال / سیکشن میں کوئی ٹیبل نہیں ہے')}
          </h3>
          <p className="text-xs text-stone-400 max-w-sm mx-auto">
            {t('Click "Add New Table" to create tables for this dining section.', 'اس سیکشن کے لیے ٹیبل شامل کرنے کے لیے "نئی ٹیبل شامل کریں" پر کلک کریں۔')}
          </p>
          <button
            onClick={handleOpenAddTable}
            className="px-5 py-2.5 rounded-2xl bg-amber-500 hover:bg-amber-400 text-black font-bold text-xs inline-flex items-center gap-2 cursor-pointer shadow-lg shadow-amber-500/20"
          >
            <Plus className="h-4 w-4" />
            <span>{t('Add Table Now', 'ابھی ٹیبل بنائیں')}</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3 sm:gap-5">
          {filteredTables.map((table, tableIdx) => {
            const badge = getStatusBadge(table.status);
            const elapsed = elapsedForTable(table);
            const activeOrder = getActiveOrderForTable(table);
            const orderItemCount = activeOrder ? activeOrder.items.reduce((sum, i) => sum + (i.qty || 0), 0) : 0;
            const waiterLabel = table.waiterName || activeOrder?.waiterName;

            return (
              <div
                key={table.id}
                style={{ animationDelay: `${Math.min(tableIdx, 12) * 45}ms` }}
                className={`cv-auto table-card-enter p-3 sm:p-4 rounded-3xl glass-card neon-card border transition-all duration-300 hover:-translate-y-1 relative overflow-hidden flex flex-col min-h-[196px] sm:min-h-[205px] min-w-0 shadow-lg group ${
                  table.status === 'occupied'
                    ? 'table-glow-occupied border-rose-500/50 bg-rose-950/15'
                    : table.status === 'billed'
                    ? 'table-glow-billed border-blue-500/50 bg-blue-950/15'
                    : table.status === 'reserved'
                    ? 'border-amber-500/50 bg-amber-950/15 shadow-[0_0_20px_rgba(245,158,11,0.15)]'
                    : 'border-stone-800 hover:border-emerald-500/50 hover:shadow-[0_0_20px_rgba(16,185,129,0.2)]'
                }`}
              >
                {/* Card Header: title + in-flow QR/Edit/Delete cluster (never overlaps the status chip) */}
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="h-10 w-10 rounded-2xl bg-stone-900 border-2 border-stone-800 flex items-center justify-center font-mono font-black text-base text-white shadow-inner shrink-0 group-hover:border-amber-500/40 transition-colors">
                      {table.tableNumber}
                    </div>
                    <div className="min-w-0">
                      <span className="text-[13px] font-black text-white block break-words leading-tight">
                        {t('Table', 'ٹیبل')} {table.tableNumber}
                      </span>
                      <span className="text-[11px] sm:text-xs text-stone-400 flex items-center gap-1 font-semibold mt-0.5">
                        <Users className="h-3.5 w-3.5 text-stone-400 shrink-0" />
                        {table.capacity} {t('Persons', 'افراد')}
                      </span>
                    </div>
                  </div>

                  {/* Quick QR, Edit & Delete Controls */}
                  <div className="flex items-center gap-0.5 shrink-0 self-end sm:self-auto opacity-85 group-hover:opacity-100 transition-opacity bg-stone-900/90 rounded-xl p-1 border border-stone-800 shadow-md">
                    <button
                      onClick={async () => {
                        const baseUrl = `${window.location.origin}${window.location.pathname}`;
                        const url = `${baseUrl}?qr_table=${encodeURIComponent(table.tableNumber)}`;
                        const dataUrl = await QRCode.toDataURL(url, { width: 280, margin: 2 });
                        setQrTableModal({ table, dataUrl, url });
                      }}
                      className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-stone-400 hover:text-cyan-400 hover:bg-stone-800 transition-colors cursor-pointer"
                      title={t('Table QR Self-Order Code', 'ٹیبل QR مینیو کارڈ')}
                    >
                      <QrCode className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => handleOpenEditTable(table)}
                      className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-stone-400 hover:text-amber-400 hover:bg-stone-800 transition-colors cursor-pointer"
                      title={t('Edit Table', 'ٹیبل ترمیم کریں')}
                    >
                      <Edit className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => handleDeleteTable(table)}
                      className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-stone-400 hover:text-rose-400 hover:bg-stone-800 transition-colors cursor-pointer"
                      title={t('Delete Table', 'ٹیبل حذف کریں')}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Status + elapsed chips on their own row — always fully visible */}
                <div className="flex items-center gap-2 flex-wrap mt-2.5">
                  <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-black border flex items-center gap-1.5 shrink-0 max-w-[150px] ${badge.color}`} title={badge.label}>
                    <span className={`h-2 w-2 rounded-full shrink-0 ${badge.dot}`} />
                    <span className="truncate">{badge.label}</span>
                  </span>
                  {(table.status === 'occupied' || table.status === 'billed') && (
                    <span className="elapsed-chip inline-flex items-center gap-1 font-mono font-black text-[11px] tracking-normal px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-400 border border-rose-500/40 tabular-nums whitespace-nowrap">
                      <Clock className="h-3 w-3 shrink-0" />
                      {elapsed || table.occupiedSince || t('Just now', 'ابھی ابھی')}
                    </span>
                  )}
                </div>

                {/* Card Middle: live order summary, or a clean empty/reserved state */}
                <div className="flex-1 mt-2.5 mb-3">
                  {(table.status === 'occupied' || table.status === 'billed') ? (
                    <div className="h-full p-2.5 rounded-2xl bg-stone-900/95 border border-stone-800 space-y-1 text-xs text-stone-300">
                      <div className="flex justify-between items-center">
                        <span className="text-stone-400">{t('Bill:', 'بل:')}</span>
                        <span className="money-num font-black text-sm text-amber-400 tabular-nums">
                          {activeOrder ? formatMoney(activeOrder.totalAmount, settings) : '—'}
                        </span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-stone-400">{t('Items:', 'آئٹمز:')}</span>
                        <span className="font-mono font-black text-white tabular-nums">
                          {activeOrder ? `${orderItemCount} ${t('items', 'آئٹمز')}` : t('No order', 'آرڈر نہیں')}
                        </span>
                      </div>
                      {waiterLabel && (
                        <div className="flex justify-between items-center gap-2">
                          <span className="text-stone-400 shrink-0">{t('Waiter:', 'ویٹر:')}</span>
                          <span className="font-bold text-white text-end break-words leading-snug min-w-0">{waiterLabel}</span>
                        </div>
                      )}
                      {table.guestCount ? (
                        <div className="flex justify-between items-center">
                          <span className="text-stone-400">{t('Guests:', 'مہمان:')}</span>
                          <span className="font-mono font-black text-white tabular-nums">{table.guestCount} {t('pax', 'افراد')}</span>
                        </div>
                      ) : null}
                    </div>
                  ) : table.status === 'reserved' ? (
                    <div className="h-full p-2.5 rounded-2xl bg-amber-500/10 border border-amber-500/25 flex items-center gap-2 text-xs font-bold text-amber-400">
                      <Clock className="h-4 w-4 shrink-0" />
                      <span>{t('Reserved — awaiting guests', 'بک شدہ — مہمانوں کا انتظار')}</span>
                    </div>
                  ) : (
                    <div className="h-full p-2.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-center gap-2 text-xs font-bold text-emerald-400">
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      <span>{t('Khali hai — ready to seat guests', 'خالی ہے — مہمان بٹھانے کے لیے تیار')}</span>
                    </div>
                  )}
                </div>

                {/* Action Buttons */}
                <div className="pt-3 border-t border-stone-800/90 space-y-2">
                  <button
                    onClick={() => onSelectTableForOrder(table.id)}
                    className="w-full min-h-[48px] py-2.5 rounded-2xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-black font-black text-xs sm:text-sm shadow-md transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-2"
                  >
                    <UtensilsCrossed className="h-4 w-4" />
                    {t('Take Order (POS)', 'آرڈر درج کریں')}
                  </button>

                  <div className="grid grid-cols-2 gap-2 text-xs font-bold">
                    {table.status === 'occupied' && (
                      <button
                        onClick={() => handleOpenShift(table)}
                        className="min-h-[44px] py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 font-bold cursor-pointer flex items-center justify-center gap-1.5 border border-stone-700"
                        title={t('Shift Table', 'ٹیبل شفٹ کریں')}
                      >
                        <ArrowRightLeft className="h-3.5 w-3.5" />
                        {t('Shift', 'شفٹ')}
                      </button>
                    )}

                    {(table.status === 'occupied' || table.status === 'billed') && (
                      <button
                        onClick={() => handlePrintTableBill(table)}
                        className="min-h-[44px] py-2 rounded-xl bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 font-bold border border-blue-500/40 cursor-pointer flex items-center justify-center gap-1.5 shadow-xs"
                        title={t('Print Customer Bill / Slip', 'کسٹمر بل پرنٹ کریں')}
                      >
                        <Printer className="h-3.5 w-3.5" />
                        <span>{t('Print Bill', 'بل پرنٹ')}</span>
                      </button>
                    )}

                    {(table.status === 'occupied' || table.status === 'billed') && (
                      <button
                        onClick={() => {
                          // Never fabricate a Rs 0 order: a missing order opens
                          // the manager-resolution (orphaned table) path instead.
                          setSettleError('');
                          setOrphanManagerPin('');
                          setSettleTableConfirm({ table, order: getActiveOrderForTable(table) || null });
                        }}
                        className="col-span-2 min-h-[44px] py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 font-bold border border-emerald-500/40 cursor-pointer flex items-center justify-center gap-1.5 shadow-xs"
                        title={t('Settle Table Payment & Free Table', 'بل وصول کریں اور ٹیبل خالی کریں')}
                      >
                        <DollarSign className="h-3.5 w-3.5" />
                        <span>{t('Settle Bill & Free Table', 'بل وصولی و ٹیبل خالی')}</span>
                      </button>
                    )}

                    {table.status === 'occupied' && (
                      <button
                        onClick={() => handleOpenMergeSplit(table)}
                        className="col-span-2 min-h-[44px] py-2 rounded-xl bg-purple-600/20 hover:bg-purple-600/30 text-purple-300 font-bold border border-purple-500/40 cursor-pointer flex items-center justify-center gap-1.5"
                      >
                        <Layers className="h-3.5 w-3.5" />
                        {t('Merge / Split Bill', 'ٹیبل مرج و بل تقسیم')}
                      </button>
                    )}

                    {table.status === 'vacant' && (
                      <button
                        onClick={() => handleToggleStatus(table, 'reserved')}
                        className="col-span-2 min-h-[44px] py-2 rounded-lg bg-stone-800 hover:bg-stone-700 text-amber-400 font-bold cursor-pointer"
                      >
                        {t('Mark Reserved', 'ریزرو کریں')}
                      </button>
                    )}

                    {table.status === 'reserved' && (
                      <button
                        onClick={() => handleToggleStatus(table, 'vacant')}
                        className="col-span-2 min-h-[44px] py-2 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 font-bold cursor-pointer"
                      >
                        {t('Cancel Reservation', 'ریزرویشن منسوخ کریں')}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Table Add / Edit Modal */}
      {tableModalOpen && (
        <div 
          className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in"
          onClick={() => setTableModalOpen(false)}
        >
          <div 
            className="w-full max-w-md bg-stone-900 rounded-3xl border border-amber-500/40 p-4 sm:p-6 shadow-2xl space-y-4 max-h-[92dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-stone-800">
              <div className="flex items-center gap-2">
                <LayoutGrid className="h-5 w-5 text-amber-400" />
                <h3 className="font-bold text-base text-white">
                  {editingTable ? t('Edit Table Details', 'ٹیبل کی تفصیلات ترمیم کریں') : t('Add New Restaurant Table', 'نئی ٹیبل شامل کریں')}
                </h3>
              </div>
              <button
                onClick={() => setTableModalOpen(false)}
                className="min-h-[40px] min-w-[40px] p-1.5 rounded-xl text-stone-400 hover:text-white hover:bg-stone-800 cursor-pointer inline-flex items-center justify-center shrink-0"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveTable} className="space-y-4">
              <div>
                <label className="text-xs font-bold text-stone-300 block mb-1">
                  {t('Table Number / Label', 'ٹیبل کا نام یا نمبر')} *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. T-09, VIP-01, Family-2"
                  value={tableFormData.tableNumber}
                  onChange={(e) => setTableFormData(prev => ({ ...prev, tableNumber: e.target.value }))}
                  className="w-full bg-stone-800 border border-stone-700 rounded-xl px-3.5 py-2.5 text-sm font-bold text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-stone-300 block mb-1">
                    {t('Capacity (Persons)', 'گنجائش (افراد)')}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={tableFormData.capacity}
                    onChange={(e) => setTableFormData(prev => ({ ...prev, capacity: Number(e.target.value) }))}
                    className="w-full bg-stone-800 border border-stone-700 rounded-xl px-3.5 py-2.5 text-sm font-bold text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-stone-300 block mb-1">
                    {t('Initial Status', 'حالت')}
                  </label>
                  <select
                    value={tableFormData.status}
                    onChange={(e) => setTableFormData(prev => ({ ...prev, status: e.target.value as TableStatus }))}
                    className="w-full bg-stone-800 border border-stone-700 rounded-xl px-3 py-2.5 text-xs font-bold text-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    <option value="vacant">{t('Vacant (Available)', 'خالی / دستیاب')}</option>
                    <option value="occupied">{t('Occupied (Dining)', 'کھانا جاری')}</option>
                    <option value="reserved">{t('Reserved', 'بک شدہ')}</option>
                    <option value="billed">{t('Billed', 'بل تیار')}</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-stone-300 block mb-1">
                  {t('Dining Section / Floor', 'ڈائننگ ہال / سیکشن')}
                </label>
                <select
                  value={tableFormData.floorId}
                  onChange={(e) => setTableFormData(prev => ({ ...prev, floorId: e.target.value }))}
                  className="w-full bg-stone-800 border border-stone-700 rounded-xl px-3 py-2.5 text-xs font-bold text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                >
                  {floors.map(f => (
                    <option key={f.id} value={f.id}>
                      {f.name} ({f.nameUrdu})
                    </option>
                  ))}
                </select>
                <div className="mt-1.5">
                  <InlineAdd
                    label={t('Naya Hall / Section Add Karein', 'نیا ہال / سیکشن شامل کریں')}
                    title={t('Naya Hall / Section Add Karein', 'نیا ہال / سیکشن شامل کریں')}
                    saveLabel={t('Save & Select', 'محفوظ کر کے منتخب کریں')}
                    cancelLabel={t('Cancel', 'منسوخ')}
                    fields={[
                      { key: 'name', label: t('Hall / Section Name', 'ہال / سیکشن کا نام'), required: true, placeholder: 'e.g. Family Hall' },
                      { key: 'nameUrdu', label: t('Urdu Name (optional)', 'اردو نام (اختیاری)') },
                    ]}
                    onSave={(v) => {
                      const floor = { id: `floor_${Date.now()}`, name: v.name.trim(), nameUrdu: v.nameUrdu.trim() || v.name.trim(), badgeColor: '#f59e0b' };
                      dataService.saveFloor(floor);
                      setFloors(dataService.getFloors());
                      setTableFormData(prev => ({ ...prev, floorId: floor.id }));
                    }}
                  />
                </div>
              </div>

              <div className="flex gap-2.5 pt-3">
                <button
                  type="submit"
                  className="flex-1 py-3 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-black font-black text-xs sm:text-sm shadow-md transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-2"
                >
                  <Check className="h-4 w-4 stroke-[3]" />
                  <span>{editingTable ? t('Update Table', 'ٹیبل اپڈیٹ کریں') : t('Save Table', 'ٹیبل محفوظ کریں')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTableModalOpen(false)}
                  className="px-4 py-3 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-bold cursor-pointer"
                >
                  {t('Cancel', 'منسوخ کریں')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Floor / Hall Add / Edit Modal */}
      {floorModalOpen && (
        <div 
          className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in"
          onClick={() => setFloorModalOpen(false)}
        >
          <div 
            className="w-full max-w-md bg-stone-900 rounded-3xl border border-amber-500/40 p-4 sm:p-6 shadow-2xl space-y-4 max-h-[92dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-stone-800">
              <div className="flex items-center gap-2">
                <Building2 className="h-5 w-5 text-amber-400" />
                <h3 className="font-bold text-base text-white">
                  {editingFloor ? t('Edit Dining Section', 'سیکشن ترمیم کریں') : t('Add New Dining Hall / Section', 'نیا سیکشن / ہال شامل کریں')}
                </h3>
              </div>
              <button
                onClick={() => setFloorModalOpen(false)}
                className="min-h-[40px] min-w-[40px] p-1.5 rounded-xl text-stone-400 hover:text-white hover:bg-stone-800 cursor-pointer inline-flex items-center justify-center shrink-0"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveFloor} className="space-y-4">
              <div>
                <label className="text-xs font-bold text-stone-300 block mb-1">
                  {t('Section Name (English)', 'ہال کا نام (انگریزی)')} *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Rooftop Starlight, VIP Executive Hall"
                  value={floorFormData.name}
                  onChange={(e) => setFloorFormData(prev => ({ ...prev, name: e.target.value }))}
                  className="w-full bg-stone-800 border border-stone-700 rounded-xl px-3.5 py-2.5 text-sm font-bold text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-stone-300 block mb-1">
                  {t('Section Name (Urdu)', 'ہال کا نام (اردو)')}
                </label>
                <input
                  type="text"
                  dir="rtl"
                  placeholder="مثلاً روف ٹاپ، وی آئی پی ہال"
                  value={floorFormData.nameUrdu}
                  onChange={(e) => setFloorFormData(prev => ({ ...prev, nameUrdu: e.target.value }))}
                  className="w-full bg-stone-800 border border-stone-700 rounded-xl px-3.5 py-2.5 text-sm font-bold text-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-500 font-serif"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-stone-300 block mb-1.5">
                  {t('Theme Accent Color', 'نمایاں رنگ')}
                </label>
                <div className="flex items-center gap-2">
                  {FLOOR_COLORS.map(color => (
                    <button
                      key={color}
                      type="button"
                      onClick={() => setFloorFormData(prev => ({ ...prev, badgeColor: color }))}
                      className={`h-7 w-7 rounded-full border-2 transition-transform cursor-pointer ${
                        floorFormData.badgeColor === color ? 'scale-115 border-white shadow-md' : 'border-transparent opacity-70 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>
              </div>

              <div className="flex gap-2.5 pt-3">
                <button
                  type="submit"
                  className="flex-1 py-3 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-black font-black text-xs sm:text-sm shadow-md transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-2"
                >
                  <Check className="h-4 w-4 stroke-[3]" />
                  <span>{editingFloor ? t('Update Section', 'سیکشن اپڈیٹ کریں') : t('Save Section', 'سیکشن محفوظ کریں')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFloorModalOpen(false)}
                  className="px-4 py-3 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-bold cursor-pointer"
                >
                  {t('Cancel', 'منسوخ کریں')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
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
                {deleteConfirm.title}
              </h3>
              {deleteConfirm.subtitle && (
                <p className="text-xs text-stone-400 mt-1">
                  {deleteConfirm.subtitle}
                </p>
              )}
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
                {t('Cancel', 'منسوخ کریں')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Table Shift Modal */}
      {shiftModalOpen && sourceTable && (
        <div 
          className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in"
          onClick={() => setShiftModalOpen(false)}
        >
          <div 
            className="w-full max-w-sm bg-stone-900 rounded-3xl border border-amber-500/30 p-4 sm:p-6 shadow-2xl space-y-4 max-h-[92dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-stone-800">
              <div className="flex items-center gap-2">
                <ArrowRightLeft className="h-5 w-5 text-amber-400" />
                <h3 className="font-bold text-sm text-white">
                  {t('Shift / Transfer Table', 'ٹیبل شفٹ / ٹرانسفر')}
                </h3>
              </div>
              <button
                onClick={() => setShiftModalOpen(false)}
                className="min-h-[40px] min-w-[40px] p-1.5 rounded-xl text-stone-400 hover:text-white hover:bg-stone-800 cursor-pointer inline-flex items-center justify-center shrink-0"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="text-xs text-stone-400">
              {t('Move order from table', 'ٹیبل')} <strong>{sourceTable.tableNumber}</strong> {t('to a vacant table:', 'کا آرڈر کسی خالی ٹیبل پر منتقل کریں:')}
            </p>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-stone-300 block">
                {t('Select destination table:', 'نیا ٹیبل منتخب کریں:')}
              </label>
              <select
                value={targetTableId}
                onChange={(e) => setTargetTableId(e.target.value)}
                className="w-full bg-stone-800 border border-stone-700 rounded-xl px-3 py-2 text-xs font-bold text-amber-400 focus:ring-2 focus:ring-amber-500"
              >
                {tables
                  .filter(t => t.status === 'vacant')
                  .map(t => (
                    <option key={t.id} value={t.id}>
                      {t.tableNumber} ({t.capacity} {isEn ? 'Persons' : 'افراد'}) - {isEn ? 'Vacant' : 'خالی'}
                    </option>
                  ))}
              </select>
              <InlineAdd
                label={t('Nayi Table Add Karein', 'نئی ٹیبل شامل کریں')}
                title={t('Nayi Table Add Karein', 'نئی ٹیبل شامل کریں')}
                saveLabel={t('Save & Select', 'محفوظ کر کے منتخب کریں')}
                cancelLabel={t('Cancel', 'منسوخ')}
                fields={[
                  { key: 'label', label: t('Table Number / Label', 'ٹیبل نمبر'), required: true, placeholder: 'e.g. T-13' },
                  { key: 'capacity', label: t('Capacity (Persons)', 'گنجائش (افراد)'), type: 'number', defaultValue: '4' },
                ]}
                onSave={(v) => {
                  const tbl = createTableInline(v.label, Number(v.capacity) || 4, activeFloorId);
                  setTables(dataService.getTables());
                  setTargetTableId(tbl.id);
                }}
              />
            </div>

            <div className="flex gap-2 pt-2">
              <button
                onClick={handleConfirmShift}
                className="flex-1 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-black font-bold text-xs shadow-md transition-all active:scale-95 cursor-pointer"
              >
                {t('Confirm Shift', 'شفٹ کی تصدیق کریں')}
              </button>
              <button
                onClick={() => setShiftModalOpen(false)}
                className="px-4 py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-bold cursor-pointer"
              >
                {t('Cancel', 'منسوخ کریں')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Table Merge & Split Bill Modal */}
      {mergeSplitModalOpen && sourceTable && (
        <div 
          className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in"
          onClick={() => setMergeSplitModalOpen(false)}
        >
          <div 
            className="w-full max-w-md bg-stone-900 rounded-3xl border border-purple-500/40 p-4 sm:p-6 shadow-2xl space-y-4 max-h-[92dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-stone-800">
              <div className="flex items-center gap-2">
                <Layers className="h-5 w-5 text-purple-400" />
                <h3 className="font-bold text-sm text-white">
                  {isEn ? `Table ${sourceTable.tableNumber}: Merge & Split Bill` : `ٹیبل ${sourceTable.tableNumber}: بل مرج و تقسیم`}
                </h3>
              </div>
              <button
                onClick={() => setMergeSplitModalOpen(false)}
                className="min-h-[40px] min-w-[40px] p-1.5 rounded-xl text-stone-400 hover:text-white hover:bg-stone-800 cursor-pointer inline-flex items-center justify-center shrink-0"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Sub Tabs */}
            <div className="flex bg-stone-950 p-1 rounded-xl border border-stone-800 text-xs">
              <button
                onClick={() => setMergeSplitTab('merge')}
                className={`flex-1 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
                  mergeSplitTab === 'merge' ? 'bg-purple-600 text-white shadow-sm' : 'text-stone-400 hover:text-stone-200'
                }`}
              >
                {isEn ? 'Merge Tables (ضم کریں)' : 'دو ٹیبلز یکجا کریں'}
              </button>
              <button
                onClick={() => setMergeSplitTab('split')}
                className={`flex-1 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
                  mergeSplitTab === 'split' ? 'bg-purple-600 text-white shadow-sm' : 'text-stone-400 hover:text-stone-200'
                }`}
              >
                {isEn ? 'Split Bill (تقسیم کریں)' : 'برابر بل تقسیم'}
              </button>
            </div>

            {mergeSplitTab === 'merge' ? (
              <div className="space-y-3.5 text-xs">
                <p className="text-stone-400">
                  {isEn
                    ? `Combine all orders from Table ${sourceTable.tableNumber} into another occupied table's bill:`
                    : `ٹیبل ${sourceTable.tableNumber} کا سارا آرڈر دوسرے ٹیبل کے ساتھ یکجا کر کے اکٹھا بل بنائیں:`}
                </p>

                <div>
                  <label className="text-stone-300 font-bold block mb-1">
                    {isEn ? 'Destination Table (مرکزی ٹیبل)' : 'کس ٹیبل کے بل میں ضم کرنا ہے؟'}
                  </label>
                  <select
                    value={mergeTargetTableId}
                    onChange={(e) => setMergeTargetTableId(e.target.value)}
                    className="w-full bg-stone-800 border border-stone-700 rounded-xl px-3 py-2 text-stone-100 font-bold outline-none"
                  >
                    <option value="">{isEn ? '-- Select Target Occupied Table --' : '-- کھانا جاری والی ٹیبل منتخب کریں --'}</option>
                    {tables
                      .filter(t => t.id !== sourceTable.id && (t.status === 'occupied' || t.status === 'billed'))
                      .map(t => (
                        <option key={t.id} value={t.id}>
                          {t.tableNumber} ({t.capacity} pax) — {t.waiterName || 'Staff'}
                        </option>
                      ))}
                  </select>
                </div>

                <div className="p-3 rounded-xl bg-purple-500/10 border border-purple-500/20 text-[11px] text-purple-300">
                  {isEn
                    ? `Note: Table ${sourceTable.tableNumber} will become vacant and its active food items will merge into the selected destination table.`
                    : `نوٹ: موجودہ ٹیبل خالی ہو جائے گی اور اس کے تمام کھانے نئی ٹیبل کے فائنل بل میں شامل ہو جائیں گے۔`}
                </div>

                <div className="flex gap-2 pt-2">
                  <button
                    onClick={handleExecuteMerge}
                    disabled={!mergeTargetTableId}
                    className="flex-1 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs shadow-md transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
                  >
                    {isEn ? 'Merge & Combine Bills' : 'بلز یکجا کریں'}
                  </button>
                  <button
                    onClick={() => setMergeSplitModalOpen(false)}
                    className="px-4 py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-bold cursor-pointer"
                  >
                    {isEn ? 'Cancel' : 'منسوخ'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3.5 text-xs">
                <div>
                  <label className="text-stone-300 font-bold block mb-1">
                    {isEn ? 'Split Between Persons' : 'کتنے افراد میں برابر تقسیم کرنا ہے؟'}
                  </label>
                  <div className="flex items-center gap-2">
                    {[2, 3, 4, 5, 6].map(num => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => {
                          setSplitCount(num);
                          setSplitResult(null);
                        }}
                        className={`flex-1 py-2 rounded-xl font-bold border transition-all cursor-pointer ${
                          splitCount === num
                            ? 'bg-purple-600 text-white border-purple-400 shadow-md'
                            : 'bg-stone-800 text-stone-300 border-stone-700 hover:bg-stone-700'
                        }`}
                      >
                        {num} {isEn ? 'Pax' : 'کس'}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleExecuteSplit}
                  className="w-full py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs shadow-md cursor-pointer transition-all active:scale-95"
                >
                  {isEn ? `Calculate Split (${splitCount} Persons)` : `${splitCount} افراد میں بل تقسیم حساب کریں`}
                </button>

                {splitResult && (
                  <div className="p-3.5 rounded-2xl bg-stone-950 border border-purple-500/30 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-stone-400">{isEn ? 'Each Person Share:' : 'فی کس حصہ:'}</span>
                      <span className="money-num font-black text-emerald-400 text-base">
                        {formatMoney(splitResult.splitAmount, settings)}
                      </span>
                    </div>

                    <div className="space-y-1.5 pt-1 border-t border-stone-800">
                      <span className="text-[10px] text-stone-500 block uppercase font-bold">
                        {isEn ? 'Collect each share (exact split):' : 'ہر حصہ وصول کریں:'}
                      </span>
                      {splitResult.parts.map((amt, i) => (
                        <div key={i} className="flex justify-between items-center font-mono text-[11px] text-stone-300">
                          <span>Person #{i + 1} · {splitResult.receiptNumbers[i]}</span>
                          {splitPaidParts.includes(i) ? (
                            <span className="text-emerald-400 font-bold">PAID {formatMoney(amt, settings)}</span>
                          ) : (
                            <button type="button" onClick={() => handlePaySplitPart(i, amt)} className="min-h-[40px] px-3 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer">
                              {isEn ? 'Collect' : 'وصول'} {formatMoney(amt, settings)}
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Table Settle Payment Modal */}
      {settleTableConfirm && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4">
          <div className="bg-stone-900 border border-emerald-500/50 rounded-3xl p-4 sm:p-6 w-full max-w-md shadow-2xl space-y-4 animate-in fade-in max-h-[92dvh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-stone-800">
              <div className="flex items-center gap-2">
                <DollarSign className="h-5 w-5 text-emerald-400" />
                <h3 className="text-base font-bold text-white">
                  {t('Settle Table', 'ٹیبل بل وصولی')} {settleTableConfirm.table.tableNumber}
                </h3>
              </div>
              <button
                onClick={() => setSettleTableConfirm(null)}
                className="p-1 rounded-lg text-stone-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {settleTableConfirm.order ? (
              <>
            <div className="p-3.5 rounded-2xl bg-stone-950 border border-stone-800 space-y-2 text-xs">
              <div className="flex justify-between text-stone-400">
                <span>{t('Order Number:', 'آرڈر نمبر:')}</span>
                <span className="font-mono text-white font-bold">#{settleTableConfirm.order.orderNumber}</span>
              </div>
              <div className="flex justify-between text-stone-400">
                <span>{t('Waiter / Server:', 'ویٹر:')}</span>
                <span className="text-amber-400 font-bold">{settleTableConfirm.order.waiterName || 'Staff'}</span>
              </div>
              {(() => {
                const o = settleTableConfirm.order;
                const bill = computeBill({
                  subtotal: computeSubtotal(o.items || []),
                  discount: o.discount || 0,
                  gstRate: o.gstRateSnapshot ?? settings.gstRate,
                  serviceChargeRate: o.serviceRateSnapshot ?? settings.serviceChargeRate,
                  serviceApplies: o.orderType === 'dine_in',
                  deliveryFee: o.deliveryFee || 0,
                });
                const remaining = Math.max(0, bill.total - (o.paidAmount || 0));
                return (
                  <>
                    <div className="flex justify-between text-base font-black text-white pt-2 border-t border-stone-800">
                      <span>{t('Total Bill Amount:', 'کل رقم:')}</span>
                      <span className="money-num text-emerald-400 font-bold">{formatMoney(bill.total, settings)}</span>
                    </div>
                    {(o.paidAmount || 0) > 0 && (
                      <div className="flex justify-between text-amber-300">
                        <span>{t('Already paid / Remaining:', 'ادا شدہ / باقی:')}</span>
                        <span className="money-num">{formatMoney(o.paidAmount || 0, settings)} / {formatMoney(remaining, settings)}</span>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>

            <p className="text-xs text-stone-400">
              {t('Select payment method to mark order as paid and make table vacant immediately:', 'ادائیگی کا طریقہ منتخب کر کے ٹیبل کو فوری خالی کریں:')}
            </p>
            {settleError && <p className="text-xs font-bold text-rose-400">{settleError}</p>}

            <div className="grid grid-cols-3 gap-2 pt-1">
              <button
                type="button"
                onClick={() => handleSettleTable(settleTableConfirm.table, 'cash')}
                className="py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs shadow-md transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-1.5"
              >
                <DollarSign className="h-4 w-4" />
                <span>{t('Cash', 'نقد')}</span>
              </button>

              <button
                type="button"
                onClick={() => handleSettleTable(settleTableConfirm.table, 'card')}
                className="py-3 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-black text-xs shadow-md transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Receipt className="h-4 w-4" />
                <span>{t('Card POS', 'کارڈ')}</span>
              </button>

              <button
                type="button"
                onClick={() => handleSettleTable(settleTableConfirm.table, 'online')}
                className="py-3 rounded-2xl bg-purple-600 hover:bg-purple-500 text-white font-black text-xs shadow-md transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-1.5"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>{t('Online / Jazz', 'آن لائن')}</span>
              </button>
            </div>
              </>
            ) : (
              <div className="space-y-3">
                <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/40 text-xs space-y-1">
                  <p className="font-black text-rose-300">{t('Orphaned table — no live order record', 'ٹیبل کا آرڈر ریکارڈ موجود نہیں')}</p>
                  <p className="text-stone-300">
                    {t('This table is marked occupied but no open order exists. It cannot be settled for Rs 0. A manager must clear it; the clearance is written to the audit log.', 'یہ ٹیبل occupied ہے مگر کوئی کھلا آرڈر نہیں۔ اسے صفر بل پر خالی نہیں کیا جا سکتا — منیجر پن سے صاف کریں، ریکارڈ آڈٹ لاگ میں جائے گا۔')}
                  </p>
                </div>
                <input
                  type="password"
                  value={orphanManagerPin}
                  onChange={(e) => setOrphanManagerPin(e.target.value)}
                  placeholder={t('Manager / Admin PIN', 'منیجر پن')}
                  className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2.5 text-white text-sm"
                />
                {settleError && <p className="text-xs font-bold text-rose-400">{settleError}</p>}
                <button
                  type="button"
                  onClick={handleForceFreeOrphanedTable}
                  className="w-full py-3 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white font-black text-xs cursor-pointer"
                >
                  {t('Manager: Clear Table (audited)', 'منیجر: ٹیبل صاف کریں')}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Table QR Self-Order Code Modal */}
      {qrTableModal && (
        <div className="fixed inset-0 z-[70] bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in print-reset" onClick={() => setQrTableModal(null)}>
          <div className="w-full max-w-sm bg-stone-900 rounded-3xl border border-cyan-500/40 p-4 sm:p-6 shadow-2xl space-y-4 text-center print-area width-80mm max-h-[92dvh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-stone-800 pb-3">
              <div className="flex items-center gap-2">
                <QrCode className="h-5 w-5 text-cyan-400" />
                <h3 className="font-bold text-sm text-white">Table {qrTableModal.table.tableNumber} — QR Self-Order</h3>
              </div>
              <button onClick={() => setQrTableModal(null)} className="text-stone-400 hover:text-white"><X className="h-4 w-4" /></button>
            </div>
            <div className="p-4 rounded-2xl bg-white inline-block mx-auto shadow-lg">
              <img src={qrTableModal.dataUrl} alt={`Table ${qrTableModal.table.tableNumber} QR`} className="w-48 h-48 mx-auto" />
            </div>
            <p className="text-xs text-stone-400">
              {t('Guests scan this QR code on their phone to browse menu & send dine-in orders directly to your counter & KDS.', 'مہمان فون سے یہ QR اسکین کر کے مینیو دیکھ سکتے ہیں اور خود آرڈر کر سکتے ہیں۔')}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <a
                href={qrTableModal.url}
                target="_blank"
                rel="noreferrer"
                className="py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-xs flex items-center justify-center gap-1.5"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Preview Menu</span>
              </a>
              <button
                type="button"
                onClick={() => window.print()}
                className="py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Print QR Card</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 80mm Thermal Receipt Modal */}
      {activeReceiptTable && (
        <ReceiptModal
          order={activeReceiptTable}
          onClose={() => setActiveReceiptTable(null)}
        />
      )}
    </div>
  );
};
