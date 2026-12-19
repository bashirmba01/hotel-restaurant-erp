import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';

// 'ru' = Roman Urdu (default for counter/munshi readability), 'en' English,
// 'ur' Urdu script, 'ar' Arabic. Roman Urdu reuses the English key of t()
// through ROMAN_URDU below, falling back to English for untranslated strings.
export type Language = 'ru' | 'en' | 'ur' | 'ar';

export interface LanguageContextValue {
  language: Language;
  isEn: boolean;
  isRoman: boolean;
  isRtl: boolean;
  setLanguage: (lang: Language) => void;
  toggleLanguage: () => void;
  t: (en: string, ur: string, ar?: string) => string;
}

const ROMAN_URDU: Record<string, string> = {
  // Shell / sidebar
  'Dashboard': 'Dashboard',
  'POS Menu': 'POS / Bill Banao',
  'Kitchen KDS': 'Kitchen Screen',
  'Tables': 'Tables',
  'Raw Stock & BOM': 'Stock aur Recipe',
  'Banquets & Events': 'Banquet Booking',
  'Khata & Vendors': 'Khata',
  'Staff & Waiters': 'Staff',
  'Expenses': 'Kharchay',
  'Hotel Rooms': 'Hotel Rooms',
  'Waiter App': 'Waiter App',
  'My Orders & Comm.': 'Mere Orders',
  'Rider Portal': 'Rider Portal',
  'My Deliveries': 'Meri Deliveries',
  'Settings': 'Settings',
  'Switch': 'Staff Badlo',
  'Select Language': 'Zuban Chuno',
  // Dashboard KPIs
  'Aaj ki Sale': 'Aaj ki Sale',
  "Today's Revenue": 'Aaj ki Sale',
  'Occupied Tables': 'Bhari Tables',
  'Pending Orders': 'Pending Orders',
  'Cash': 'Cash Rokar',
  'Cash Rokar': 'Cash Rokar',
  'Pending Bills': 'Pending Bills',
  'Kitchen Queue': 'Kitchen Queue',
  // POS
  'Add to Cart': 'Cart me Dalo',
  'Cash Bill': 'Cash Bill',
  'Card POS': 'Card POS',
  'Cash Amount': 'Cash Raqam',
  'Card POS Amount': 'Card Raqam',
  'Discount:': 'Discount:',
  'Delivery Fee': 'Delivery Charges',
  'Delivery Charges:': 'Delivery Charges:',
  'Bill Total Payable:': 'Total Dena Hai:',
  'Current Running Bill:': 'Chalta Bill:',
  'Active Order Cart': 'Order Cart',
  'Cart is empty, select items or scan barcode.': 'Cart khali hai — item chuno ya barcode scan karo.',
  'Dine-In': 'Dine-In',
  'Dining': 'Dining',
  'Delivery': 'Delivery',
  'Cancel': 'Cancel',
  'Close': 'Band Karo',
  'Add': 'Shamil Karo',
  'Add Dish': 'Dish Shamil Karo',
  'Categories': 'Categories',
  'Category': 'Category',
  'Authorize & Void Order': 'Manager PIN se Void Karo',
  'Complete Split Settlement & Print Receipt': 'Split Bill Mukammal Karo aur Receipt Print Karo',
  // Tables
  'Dining Tables Live Floor Status': 'Tables ki Halat',
  'Add New Table': 'Naya Table',
  'Add Table Now': 'Table Banao',
  'Confirm Shift': 'Shift Confirm Karo',
  'Available': 'Khali',
  'Billed': 'Bill Ban Gaya',
  'Active Dining Table': 'Chalta Table',
  'Capacity (Persons)': 'Kitne Bande',
  // Khata
  'Add Khata Entry': 'Khata Entry Dalo',
  'Add Khata Account Entry': 'Khata Entry Dalo',
  'Lena Hai (Receivables)': 'Lena Hai',
  'Dena Hai (Payables)': 'Dena Hai',
  'Record Payment': 'Payment Likho',
  'Attach Proof': 'Proof Lagao (Cheque/Bill Photo)',
  'Proof': 'Proof',
  'Ageing': 'Kitna Purana',
  'Aaj': 'Aaj',
  '7 Din': '7 Din',
  '30 Din': '30 Din',
  '30+ Din': '30+ Din',
  // Login
  'Staff & Admin Sign In': 'Staff Login',
  'Owner Login': 'Owner Login',
  'Staff Login': 'Staff Login',
  'Enter PIN': 'PIN Dalo',
  'Wrong PIN, try again': 'PIN ghalat hai — dobara try karo',
  'Sign In': 'Login Karo',
  'Sign In to Workspace': 'Login Karo',
  'Authenticating...': 'Check ho raha hai...',
  'Forgot ID / Password?': 'Password bhool gaye?',
  'Back': 'Wapas',
  'Clear': 'Saaf Karo',
  'Too many failed attempts. Try again in': 'Bohat zyada ghalat koshishain. Dobara try karo',
};

const LanguageContext = createContext<LanguageContextValue>({
  language: 'ru',
  isEn: true,
  isRoman: true,
  isRtl: false,
  setLanguage: () => {},
  toggleLanguage: () => {},
  t: (en) => ROMAN_URDU[en] || en,
});

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<Language>(() => {
    try {
      const stored = localStorage.getItem('df_erp_language') as Language;
      return (stored === 'ru' || stored === 'ur' || stored === 'ar' || stored === 'en') ? stored : 'ru';
    } catch {
      return 'ru';
    }
  });

  const setLanguage = useCallback((lang: Language) => {
    setLanguageState(lang);
    try {
      localStorage.setItem('df_erp_language', lang);
    } catch {}
  }, []);

  useEffect(() => {
    document.documentElement.lang = language === 'ru' ? 'ur-Latn' : language;
    document.documentElement.dir = (language === 'ur' || language === 'ar') ? 'rtl' : 'ltr';
  }, [language]);

  const toggleLanguage = useCallback(() => {
    setLanguageState(prev => {
      const order: Language[] = ['ru', 'en', 'ur', 'ar'];
      const nextIdx = (order.indexOf(prev) + 1) % order.length;
      const next = order[nextIdx];
      try { localStorage.setItem('df_erp_language', next); } catch {}
      return next;
    });
  }, []);

  const t = useCallback((en: string, ur: string, ar?: string) => {
    // Round 15 (D8): Arabic falls back to English (not Urdu) so headings
    // stay consistent when no Arabic string exists.
    if (language === 'ar') return ar || en;
    if (language === 'ur') return ur;
    if (language === 'ru') return ROMAN_URDU[en] || en;
    return en;
  }, [language]);

  return (
    <LanguageContext.Provider value={{
      language,
      // Roman Urdu uses Latin layout + English business-name fields.
      isEn: language === 'en' || language === 'ru',
      isRoman: language === 'ru',
      isRtl: language === 'ur' || language === 'ar',
      setLanguage,
      toggleLanguage,
      t
    }}>
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = () => useContext(LanguageContext);
