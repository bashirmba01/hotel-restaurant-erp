import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, LayoutGrid, Receipt, UtensilsCrossed, Users, X } from 'lucide-react';
import { dataService } from '../../services/dataService';
import { formatMoney } from '../../utils/money';
import { useLanguage } from '../../context/LanguageContext';

interface GlobalSearchProps {
  /** Returns true when the current role may open the tab. */
  canOpen: (tab: string) => boolean;
  onNavigateTab: (tab: string, subTab?: string) => void;
  onSelectTableForOrder: (tableId: string) => void;
  refreshKey?: number;
}

interface Hit {
  key: string;
  group: string;
  title: string;
  sub: string;
  icon: React.ReactNode;
  action: () => void;
}

const norm = (s: string) => s.toLowerCase().trim();

/** Topbar global search (Ctrl+K): tables, orders, menu items, khata customers. */
export const GlobalSearch: React.FC<GlobalSearchProps> = ({ canOpen, onNavigateTab, onSelectTableForOrder, refreshKey }) => {
  const { t } = useLanguage();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  const hits = useMemo<Hit[]>(() => {
    const q = norm(query);
    if (!q) return [];
    const out: Hit[] = [];
    const iconCls = 'h-4 w-4 shrink-0';

    // Module shortcuts (role-filtered): type "reports", "khata", "staff"…
    const modules: { tab: string; label: string; keywords: string; subTab?: string }[] = [
      { tab: 'dashboard', label: t('Dashboard', 'ڈیش بورڈ', 'لوحة التحكم'), keywords: 'dashboard home overview' },
      { tab: 'reports', label: t('Reports', 'رپورٹس', 'التقارير'), keywords: 'reports report sale summary kharchay item wise' },
      { tab: 'pos', label: t('POS Menu', 'مینیو و آرڈر', 'نقطة البيع'), keywords: 'pos menu order bill' },
      { tab: 'tables', label: t('Tables', 'ٹیبلز', 'الطاولات'), keywords: 'tables floor' },
      { tab: 'kitchen', label: t('Kitchen KDS', 'باورچی خانہ', 'شاشة المطبخ'), keywords: 'kitchen kds kot' },
      { tab: 'khata', label: t('Khata & Vendors', 'کھاتہ و سپلائرز', 'الحسابات'), keywords: 'khata udhar vendors', subTab: 'receivables' },
      { tab: 'staff', label: t('Staff & Waiters', 'اسٹاف و ویٹرز', 'الموظفون'), keywords: 'staff waiters employees pin' },
      { tab: 'expenses', label: t('Expenses', 'اخراجات', 'المصروفات'), keywords: 'expenses kharchay kharcha' },
      { tab: 'inventory', label: t('Raw Stock & BOM', 'را میٹریل و ریسیپی', 'المخزون'), keywords: 'stock inventory bom recipe' },
      { tab: 'settings', label: t('Settings', 'سیٹنگز', 'الإعدادات'), keywords: 'settings password setup' },
      { tab: 'hotel', label: t('Hotel Rooms', 'ہوٹل کمرے', 'غرف الفندق'), keywords: 'hotel rooms guest checkin folio' },
      { tab: 'banquet', label: t('Banquet', 'بینکوئٹ', 'القاعة'), keywords: 'banquet wedding hall booking event' },
      { tab: 'waiter', label: t('Waiter App', 'ویٹر ایپ', 'النادل'), keywords: 'waiter mobile order' },
      { tab: 'rider', label: t('Rider Portal', 'رائیڈر پورٹل', 'السائق'), keywords: 'rider delivery cod' },
    ];
    modules
      .filter(m => canOpen(m.tab) && norm(`${m.label} ${m.keywords}`).includes(q))
      .slice(0, 4)
      .forEach(m => out.push({
        key: `module-${m.tab}`,
        group: t('Modules', 'ماڈیولز', 'الوحدات'),
        title: m.label,
        sub: t('Open screen', 'اسکرین کھولو', 'افتح الشاشة'),
        icon: <LayoutGrid className={`${iconCls} text-violet-500`} />,
        action: () => onNavigateTab(m.tab, m.subTab),
      }));

    if (canOpen('tables')) {
      dataService.getTables()
        .filter(tb => norm(`${tb.tableNumber} ${tb.status} ${tb.waiterName || ''}`).includes(q))
        .slice(0, 5)
        .forEach(tb => out.push({
          key: `table-${tb.id}`,
          group: t('Tables', 'ٹیبلز', 'الطاولات'),
          title: `${t('Table', 'ٹیبل', 'طاولة')} ${tb.tableNumber}`,
          sub: `${tb.status} · ${tb.capacity} ${t('Persons', 'افراد', 'أشخاص')}${tb.waiterName ? ` · ${tb.waiterName}` : ''}`,
          icon: <LayoutGrid className={`${iconCls} text-amber-500`} />,
          action: () => onSelectTableForOrder(tb.id),
        }));
    }

    if (canOpen('pos')) {
      dataService.getOrders()
        .filter(o => o.status !== 'cancelled' && norm(`${o.orderNumber} ${o.kotNumber || ''} ${o.customerName || ''} ${o.customerPhone || ''} ${o.tableNumber || ''}`).includes(q))
        .slice(0, 5)
        .forEach(o => out.push({
          key: `order-${o.id}`,
          group: t('Orders', 'آرڈرز', 'الطلبات'),
          title: `#${o.orderNumber}${o.kotNumber ? ` · KOT ${o.kotNumber}` : ''}`,
          sub: `${o.status} · ${o.customerName || o.tableNumber || o.orderType}`,
          icon: <Receipt className={`${iconCls} text-emerald-500`} />,
          action: () => (o.tableId ? onSelectTableForOrder(o.tableId) : onNavigateTab('pos')),
        }));

      dataService.getMenuItems()
        .filter(m => norm(`${m.name} ${m.nameUrdu || ''} ${m.category}`).includes(q))
        .slice(0, 5)
        .forEach(m => out.push({
          key: `menu-${m.id}`,
          group: t('Menu Items', 'مینیو آئٹمز', 'عناصر القائمة'),
          title: m.name,
          sub: `${m.category} · ${m.isAvailable ? t('Available', 'دستیاب', 'متاح') : t('Unavailable', 'غیر دستیاب', 'غير متاح')}`,
          icon: <UtensilsCrossed className={`${iconCls} text-rose-500`} />,
          action: () => onNavigateTab('pos'),
        }));
    }

    if (canOpen('khata')) {
      const settings = dataService.getSettings();
      const parties = new Map<string, { rec: number; pay: number }>();
      dataService.getKhataTransactions().forEach(k => {
        const name = k.partyName || '';
        if (!name) return;
        const cur = parties.get(name) || { rec: 0, pay: 0 };
        const due = Math.max(0, Number(k.totalAmount || 0) - Number(k.paidAmount || 0));
        if (k.type === 'payable') cur.pay += due; else cur.rec += due;
        parties.set(name, cur);
      });
      Array.from(parties.entries())
        .filter(([name]) => norm(name).includes(q))
        .slice(0, 5)
        .forEach(([name, bal]) => out.push({
          key: `khata-${name}`,
          group: t('Khata', 'کھاتہ', 'الحسابات'),
          title: name,
          sub: bal.rec > 0
            ? `${t('Receivable', 'لینا ہے', 'مستحق لنا')}: ${formatMoney(bal.rec, settings)}`
            : bal.pay > 0
              ? `${t('Payable', 'دینا ہے', 'مستحق علينا')}: ${formatMoney(bal.pay, settings)}`
              : t('Settled', 'حساب برابر', 'مسدد'),
          icon: <Users className={`${iconCls} text-cyan-500`} />,
          action: () => onNavigateTab('khata', bal.pay > 0 && bal.rec === 0 ? 'payables' : 'receivables'),
        }));
    }

    return out.slice(0, 14);
    // refreshKey re-reads dataService after db updates
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, canOpen, onNavigateTab, onSelectTableForOrder, refreshKey, t]);

  useEffect(() => { setActiveIdx(0); }, [query]);

  const runHit = (hit: Hit) => {
    hit.action();
    setOpen(false);
    setQuery('');
    inputRef.current?.blur();
  };

  const onInputKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { setOpen(false); inputRef.current?.blur(); }
    if (e.key === 'ArrowDown') { e.preventDefault(); setActiveIdx(i => Math.min(hits.length - 1, i + 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setActiveIdx(i => Math.max(0, i - 1)); }
    if (e.key === 'Enter' && hits[activeIdx]) { e.preventDefault(); runHit(hits[activeIdx]); }
  };

  let lastGroup = '';

  return (
    <div ref={boxRef} className="relative flex-1 min-w-0 max-w-xl">
      <Search className="h-4 w-4 absolute start-3 top-1/2 -translate-y-1/2 text-stone-400 pointer-events-none" />
      <input
        ref={inputRef}
        value={query}
        onChange={e => { setQuery(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onKeyDown={onInputKey}
        placeholder={t('Search tables, orders, menu, khata…', 'ٹیبل، آرڈر، مینیو، کھاتہ تلاش کریں…', 'ابحث عن طاولات، طلبات، قائمة…')}
        aria-label={t('Global search', 'عمومی تلاش', 'بحث عام')}
        className="w-full min-h-[44px] ps-9 pe-11 sm:pe-16 py-2 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 text-sm font-semibold text-stone-800 dark:text-stone-100 placeholder:text-stone-400 outline-none focus:border-emerald-500/60"
      />
      {query ? (
        <button type="button" aria-label={t('Clear', 'صاف کریں', 'مسح')} onClick={() => setQuery('')} className="absolute end-1 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-stone-400 hover:text-rose-500 cursor-pointer">
          <X className="h-4 w-4" />
        </button>
      ) : (
        <kbd className="hidden sm:inline-flex absolute end-2.5 top-1/2 -translate-y-1/2 text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-md bg-stone-900/80 text-emerald-300 border border-emerald-500/30 pointer-events-none">Ctrl K</kbd>
      )}

      {open && query.trim() && (
        <div className="absolute start-0 end-0 top-[calc(100%+6px)] z-50 bg-white dark:bg-stone-900 rounded-2xl border border-emerald-500/40 dark:border-emerald-500/30 shadow-2xl ring-1 ring-black/10 dark:ring-white/10 max-h-[60vh] overflow-y-auto p-1.5" role="listbox">
          {hits.length === 0 ? (
            <p className="px-3 py-4 text-sm text-stone-500 dark:text-stone-400 text-center">
              {t('No matches — try a table number, order number or item name.', 'کوئی نتیجہ نہیں — ٹیبل نمبر، آرڈر نمبر یا آئٹم کا نام آزمائیں۔', 'لا نتائج مطابقة.')}
            </p>
          ) : (
            hits.map((hit, idx) => {
              const showGroup = hit.group !== lastGroup;
              lastGroup = hit.group;
              return (
                <React.Fragment key={hit.key}>
                  {showGroup && <div className="px-3 pt-2 pb-1 text-[10px] font-black uppercase tracking-wide text-emerald-600 dark:text-emerald-400">{hit.group}</div>}
                  <button
                    type="button"
                    role="option"
                    aria-selected={idx === activeIdx}
                    onMouseEnter={() => setActiveIdx(idx)}
                    onClick={() => runHit(hit)}
                    className={`w-full min-h-[44px] flex items-center gap-2.5 px-3 py-2 rounded-xl text-start cursor-pointer transition-colors ${idx === activeIdx ? 'bg-emerald-100 dark:bg-emerald-500/20' : 'hover:bg-stone-100 dark:hover:bg-stone-800'}`}
                  >
                    {hit.icon}
                    <span className="min-w-0">
                      <span className="block text-sm font-bold text-stone-800 dark:text-stone-100 truncate">{hit.title}</span>
                      <span className="block text-[11px] text-stone-500 dark:text-stone-400 truncate">{hit.sub}</span>
                    </span>
                  </button>
                </React.Fragment>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
