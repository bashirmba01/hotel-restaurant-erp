import React, { useState, useEffect } from 'react';
import { 
  Bike, 
  MapPin, 
  Phone, 
  MessageSquare, 
  CheckCircle2, 
  Clock, 
  ExternalLink, 
  DollarSign, 
  ShoppingBag, 
  Navigation, 
  Check, 
  User, 
  Calendar 
} from 'lucide-react';
import { RestaurantOrder, Employee } from '../../types';
import { dataService } from '../../services/dataService';
import { useLanguage } from '../../context/LanguageContext';
import { formatMoney } from '../../utils/money';

interface RiderPortalViewProps {
  currentUser: Employee;
}

export const RiderPortalView: React.FC<RiderPortalViewProps> = ({ currentUser }) => {
  const { isEn, t } = useLanguage();
  const settings = dataService.getSettings();
  const [orders, setOrders] = useState<RestaurantOrder[]>(() => dataService.getOrders());
  const [filter, setFilter] = useState<'active' | 'delivered' | 'all'>('active');

  useEffect(() => {
    const syncOrders = () => setOrders(dataService.getOrders());
    window.addEventListener('restaurant_db_ready', syncOrders);
    window.addEventListener('restaurant_data_updated', syncOrders);
    return () => {
      window.removeEventListener('restaurant_db_ready', syncOrders);
      window.removeEventListener('restaurant_data_updated', syncOrders);
    };
  }, []);

  // Filter orders that are delivery type
  const deliveryOrders = orders.filter(o => o.orderType === 'delivery');

  // Orders assigned to this rider or unassigned
  const myDeliveries = deliveryOrders.filter(o => 
    !o.riderId || o.riderId === currentUser.id || o.riderId === currentUser.employeeId || o.riderName?.includes(currentUser.name)
  );

  const displayedOrders = myDeliveries.filter(o => {
    if (filter === 'active') return o.status !== 'completed' && o.status !== 'cancelled';
    if (filter === 'delivered') return o.status === 'completed';
    return true;
  });

  const completedCount = myDeliveries.filter(o => o.status === 'completed').length;
  const pendingCount = myDeliveries.filter(o => o.status !== 'completed' && o.status !== 'cancelled').length;
  const totalDeliveryFeeEarned = myDeliveries
    .filter(o => o.status === 'completed' && o.riderSettled)
    .reduce((sum, o) => sum + (o.deliveryFee || 0), 0);

  const [riderMsg, setRiderMsg] = useState<string | null>(null);
  const handleMarkDelivered = (orderId: string) => {
    const order = orders.find(o => o.id === orderId);
    if (!order) return;
    if (order.status !== 'ready' && order.status !== 'served') {
      setRiderMsg(isEn ? 'Order is not ready yet — kitchen must mark it Ready first.' : 'آرڈر ابھی تیار نہیں۔');
      return;
    }
    if (order.settledAt) {
      // Prepaid: delivery completes without a second cash settle.
      dataService.updateOrderStatus(orderId, 'completed');
      setRiderMsg(isEn ? 'Delivered (prepaid).' : 'ڈیلیور ہو گیا (پیشگی ادائیگی)۔');
    } else {
      const settled = dataService.settleRiderOrder(orderId, currentUser.employeeId);
      setRiderMsg(settled
        ? (isEn ? 'Delivered — cash collected.' : 'ڈیلیور — نقد وصول۔')
        : (isEn ? 'Could not settle — order state changed.' : 'وصولی ناکام۔'));
    }
    setOrders(dataService.getOrders());
  };

  const handleOpenMaps = (order: RestaurantOrder) => {
    if (order.deliveryLocationUrl) {
      window.open(order.deliveryLocationUrl, '_blank');
    } else if (order.deliveryAddress) {
      window.open(`https://maps.google.com/?q=${encodeURIComponent(order.deliveryAddress)}`, '_blank');
    }
  };

  const handleWhatsAppCustomer = (order: RestaurantOrder) => {
    if (!order.customerPhone) return;
    const cleanPhone = order.customerPhone.replace(/[^0-9]/g, '');
    const cc = (settings.countryPhoneCode || '+92').replace(/[^0-9]/g, '') || '92';
    const phoneWithCode = cleanPhone.startsWith('0') ? `${cc}${cleanPhone.slice(1)}` : cleanPhone;
    const msg = encodeURIComponent(
      `${t('Hello', 'السلام علیکم')} ${order.customerName || t('Customer', 'کسٹمر')}! ${t('Your food order', 'آپ کا فوڈ آرڈر')} (${order.orderNumber}) ${t('is on its way with rider', 'رائیڈر کے ساتھ روانہ ہو چکا ہے')} ${currentUser.name} (${currentUser.phone}). ${t('Total Bill', 'کل بل')}: ${formatMoney(order.totalAmount, settings)}.`
    );
    window.open(`https://wa.me/${phoneWithCode}?text=${msg}`, '_blank');
  };

  return (
    <div className="space-y-6 pb-20 max-w-5xl mx-auto font-['Outfit',sans-serif]">
      {/* Top Banner / Rider Profile */}
      <div className="p-6 rounded-3xl bg-gradient-to-r from-purple-950/80 via-stone-900 to-stone-900 border border-purple-500/30 shadow-2xl flex flex-col sm:flex-row items-center justify-between gap-5">
        <div className="flex items-center gap-4">
          <div className="relative">
            <img
              src={currentUser.avatarUrl || 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=150&auto=format&fit=crop&q=80'}
              alt={currentUser.name}
              className="w-16 h-16 rounded-2xl object-cover border-2 border-purple-500 shadow-md"
            />
            <span className="absolute -bottom-1 -right-1 p-1 rounded-full bg-purple-600 text-white">
              <Bike className="w-3.5 h-3.5" />
            </span>
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-black text-white break-words">{currentUser.name}</h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-500/20 text-purple-300 border border-purple-500/40 uppercase">
                Official Delivery Rider
              </span>
            </div>
            <p className="text-xs text-stone-400 font-urdu mt-0.5">
              {currentUser.nameUrdu || 'ہوم ڈلیوری رائیڈر'} • {currentUser.phone}
            </p>
          </div>
        </div>

        {/* Stats Pills */}
        <div className="grid grid-cols-3 gap-2 sm:gap-3 w-full sm:w-auto">
          <div className="p-2.5 sm:p-3 rounded-2xl bg-stone-950/80 border border-stone-800 text-center min-w-0">
            <span className="block text-[10px] font-bold text-stone-400 uppercase">Pending</span>
            <span className="text-lg font-black text-amber-400">{pendingCount}</span>
          </div>
          <div className="p-2.5 sm:p-3 rounded-2xl bg-stone-950/80 border border-stone-800 text-center min-w-0">
            <span className="block text-[10px] font-bold text-stone-400 uppercase">Delivered</span>
            <span className="text-lg font-black text-emerald-400">{completedCount}</span>
          </div>
          <div className="p-2.5 sm:p-3 rounded-2xl bg-stone-950/80 border border-stone-800 text-center min-w-0">
            <span className="block text-[10px] font-bold text-stone-400 uppercase">Earnings</span>
            <span dir="ltr" className="text-base sm:text-lg font-black text-purple-400 money-num tabular-nums break-words">{formatMoney(totalDeliveryFeeEarned, settings)}</span>
          </div>
        </div>
      </div>

      {riderMsg && (
        <div className="p-3 rounded-2xl bg-purple-500/10 border border-purple-500/30 text-xs font-bold text-purple-200">{riderMsg}</div>
      )}

      {/* Filter Tabs */}
      <div className="flex items-center justify-between gap-3 border-b border-stone-800 pb-3">
        <div className="flex items-center gap-2 overflow-x-auto max-w-full custom-scrollbar pb-1">
          <button
            type="button"
            onClick={() => setFilter('active')}
            className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0 whitespace-nowrap ${
              filter === 'active'
                ? 'bg-purple-600 text-white shadow-md'
                : 'bg-stone-900 text-stone-400 hover:text-white border border-stone-800'
            }`}
          >
            Active Deliveries ({pendingCount})
          </button>
          <button
            type="button"
            onClick={() => setFilter('delivered')}
            className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0 whitespace-nowrap ${
              filter === 'delivered'
                ? 'bg-purple-600 text-white shadow-md'
                : 'bg-stone-900 text-stone-400 hover:text-white border border-stone-800'
            }`}
          >
            Delivered History ({completedCount})
          </button>
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0 whitespace-nowrap ${
              filter === 'all'
                ? 'bg-purple-600 text-white shadow-md'
                : 'bg-stone-900 text-stone-400 hover:text-white border border-stone-800'
            }`}
          >
            All Orders ({myDeliveries.length})
          </button>
        </div>
      </div>

      {/* Orders List */}
      {displayedOrders.length === 0 ? (
        <div className="p-12 text-center rounded-3xl bg-stone-900/60 border border-stone-800 text-stone-400">
          <Bike className="w-12 h-12 text-stone-600 mx-auto mb-3" />
          <h3 className="text-base font-bold text-white">No delivery orders in this queue</h3>
          <p className="text-xs text-stone-500 mt-1">
            New takeaway and home delivery orders will appear here automatically when booked from POS.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {displayedOrders.map((order) => {
            const isCompleted = order.status === 'completed';
            return (
              <div
                key={order.id}
                className={`p-5 rounded-3xl border transition-all ${
                  isCompleted 
                    ? 'bg-stone-900/40 border-stone-800 opacity-80' 
                    : 'bg-stone-900 border-purple-500/40 shadow-xl'
                }`}
              >
                {/* Header */}
                <div className="flex items-center justify-between pb-3 border-b border-stone-800">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-black text-amber-400 font-mono">
                      #{order.orderNumber}
                    </span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border ${
                      isCompleted 
                        ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30' 
                        : 'bg-purple-500/20 text-purple-300 border-purple-500/30'
                    }`}>
                      {order.status}
                    </span>
                  </div>
                  <span className="text-sm font-black text-white">
                    Rs. {order.totalAmount}
                  </span>
                </div>

                {/* Customer Details */}
                <div className="mt-3.5 space-y-2">
                  <div className="flex items-start gap-2.5">
                    <User className="w-4 h-4 text-stone-400 flex-shrink-0 mt-0.5" />
                    <div>
                      <span className="text-xs font-bold text-white block">
                        {order.customerName || 'Walk-in Customer'}
                      </span>
                      {order.customerPhone && (
                        <span className="text-[11px] text-stone-400 font-mono">
                          {order.customerPhone}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5">
                    <MapPin className="w-4 h-4 text-purple-400 flex-shrink-0 mt-0.5" />
                    <p className="text-xs text-stone-300 leading-relaxed">
                      {order.deliveryAddress || 'Address not specified'}
                    </p>
                  </div>
                </div>

                {/* Food Items Summary */}
                <div className="mt-3 p-3 rounded-2xl bg-stone-950/60 border border-stone-800/80">
                  <span className="text-[10px] font-bold text-stone-500 uppercase block mb-1">
                    Items ({order.items.length})
                  </span>
                  <div className="text-xs text-stone-300 space-y-1">
                    {order.items.map((item, idx) => (
                      <div key={idx} className="flex justify-between">
                        <span>{item.qty}x {item.menuItem.name}</span>
                        <span className="text-stone-400 font-mono">Rs. {item.menuItem.price * item.qty}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="mt-4 pt-3 border-t border-stone-800 flex items-center gap-2">
                  {/* Google Maps GPS Button */}
                  <button
                    type="button"
                    onClick={() => handleOpenMaps(order)}
                    className="flex-1 py-2.5 px-3 rounded-xl bg-stone-800 hover:bg-stone-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Navigation className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Open GPS Map</span>
                  </button>

                  {/* WhatsApp Customer Button */}
                  {order.customerPhone && (
                    <button
                      type="button"
                      onClick={() => handleWhatsAppCustomer(order)}
                      className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>WhatsApp</span>
                    </button>
                  )}

                  {/* Mark Delivered Button */}
                  {!isCompleted && (
                    <button
                      type="button"
                      onClick={() => handleMarkDelivered(order.id)}
                      className="py-2.5 px-3 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-black text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-md"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Delivered</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
