import React, { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { dataService } from '../../services/dataService';
import type { EmployeeRole, MenuItem, RawMaterial, RestaurantTable } from '../../types';

/**
 * Inline "+ Naya/Nayi … Add Karein" for every dropdown that picks an
 * existing record (بشیر hard rule 2026-12-22): the user never leaves the
 * form — a small modal takes the essential fields, saves the record,
 * auto-selects it, and the original form (incl. a running cart/KOT)
 * keeps every entered value because nothing unmounts.
 */
export interface InlineField {
  key: string;
  label: string;
  type?: 'text' | 'tel' | 'number' | 'select';
  required?: boolean;
  placeholder?: string;
  options?: { value: string; label: string }[];
  defaultValue?: string;
}

interface InlineAddProps {
  /** Button label, e.g. t('＋ Naya Customer Add Karein', …) */
  label: string;
  title: string;
  fields: InlineField[];
  saveLabel: string;
  cancelLabel: string;
  /** Return an error string to keep the modal open, or null/undefined on success. */
  onSave: (values: Record<string, string>) => string | null | undefined | void;
  className?: string;
}

export const InlineAdd: React.FC<InlineAddProps> = ({ label, title, fields, saveLabel, cancelLabel, onSave, className }) => {
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({});
  const [error, setError] = useState('');

  const openModal = () => {
    const init: Record<string, string> = {};
    fields.forEach(f => { init[f.key] = f.defaultValue || f.options?.[0]?.value || ''; });
    setValues(init);
    setError('');
    setOpen(true);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    for (const f of fields) {
      if (f.required && !(values[f.key] || '').trim()) { setError(f.label); return; }
    }
    const err = onSave(values);
    if (err) { setError(err); return; }
    setOpen(false);
  };

  return (
    <>
      <button
        type="button"
        onClick={openModal}
        className={className || 'min-h-[44px] px-3 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-xs font-black cursor-pointer whitespace-normal break-words'}
      >
        <Plus className="inline h-3.5 w-3.5 -mt-0.5" /> {label}
      </button>
      {open && (
        <div className="fixed inset-0 z-[90] bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-3" role="dialog" aria-modal="true" aria-label={title}>
          <form onSubmit={submit} className="w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-3xl bg-stone-900 border border-emerald-500/35 shadow-2xl p-5 space-y-3.5 text-stone-100">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-black text-sm">{title}</h3>
              <button type="button" onClick={() => setOpen(false)} aria-label={cancelLabel} className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl hover:bg-stone-800 cursor-pointer shrink-0">
                <X className="h-5 w-5" />
              </button>
            </div>
            {fields.map(f => (
              <div key={f.key}>
                <label className="block text-xs font-bold text-stone-300 mb-1">{f.label}{f.required ? ' *' : ''}</label>
                {f.type === 'select' ? (
                  <select
                    value={values[f.key] || ''}
                    onChange={e => setValues({ ...values, [f.key]: e.target.value })}
                    className="w-full min-h-[44px] rounded-xl bg-stone-950 border border-stone-700 px-3 py-2.5 text-sm outline-none focus:border-emerald-500"
                  >
                    {(f.options || []).map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                ) : (
                  <input
                    type={f.type || 'text'}
                    value={values[f.key] || ''}
                    placeholder={f.placeholder}
                    autoFocus={f === fields[0]}
                    onChange={e => setValues({ ...values, [f.key]: e.target.value })}
                    className="w-full min-h-[44px] rounded-xl bg-stone-950 border border-stone-700 px-3 py-2.5 text-sm outline-none focus:border-emerald-500"
                  />
                )}
              </div>
            ))}
            {error && <p className="text-xs font-bold text-rose-400">{error}</p>}
            <div className="flex gap-2 pt-1">
              <button type="submit" className="flex-1 min-h-[48px] rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-black text-sm cursor-pointer">
                {saveLabel}
              </button>
              <button type="button" onClick={() => setOpen(false)} className="min-h-[48px] px-4 rounded-xl bg-stone-800 hover:bg-stone-700 font-bold text-sm cursor-pointer">
                {cancelLabel}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
};

/* ---------- record creators (essential fields only, safe defaults) ---------- */

export function createTableInline(label: string, capacity: number, floorId?: string): RestaurantTable {
  const table: RestaurantTable = {
    id: `tbl_${Date.now()}`,
    tableNumber: label.trim(),
    capacity: Math.max(1, capacity || 4),
    floorId: floorId || dataService.getFloors()[0]?.id || 'floor_main',
    status: 'vacant',
  };
  dataService.saveTable(table);
  return table;
}

export function createStaffInline(name: string, role: EmployeeRole, phone = '') {
  const emp = {
    id: `emp_${Date.now()}`,
    employeeId: dataService.nextEmployeeId(),
    name: name.trim(),
    nameUrdu: name.trim(),
    role,
    phone: phone.trim(),
    baseSalary: 0,
    commissionRate: 0,
    isActive: true,
    joiningDate: new Date().toISOString().slice(0, 10),
  };
  dataService.saveEmployee(emp);
  // saveEmployee may reassign employeeId on collision — read back the truth
  return dataService.getEmployees().find(e => e.id === emp.id) || emp;
}

export function createDishInline(name: string, price: number, category?: string): MenuItem {
  const dish: MenuItem = {
    id: `dish_${Date.now()}`,
    name: name.trim(),
    nameUrdu: name.trim(),
    category: (category || dataService.getCategories()[0]?.id || 'bbq_grills') as MenuItem['category'],
    price: Math.max(0, price || 0),
    costPrice: 0,
    isAvailable: true,
    portionType: 'single',
  };
  dataService.saveMenuItem(dish);
  return dish;
}

export function createRawInline(name: string, unit: RawMaterial['unit'] = 'kg'): RawMaterial {
  const raw: RawMaterial = {
    id: `raw_${Date.now()}`,
    name: name.trim(),
    nameUrdu: name.trim(),
    category: 'spices_dry',
    unit,
    currentStock: 0,
    minAlertStock: 0,
    costPerUnit: 0,
  };
  dataService.saveRawMaterial(raw);
  return raw;
}

export function createRoomInline(roomNumber: string): { ok: boolean; error?: string } {
  return dataService.saveHotelRoom({
    id: `room_${Date.now()}`,
    roomNumber: roomNumber.trim(),
    floorNumber: 1,
    type: 'standard',
    basePricePerNight: 0,
    capacity: 2,
    status: 'available',
    amenities: [],
  });
}
