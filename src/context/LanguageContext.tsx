import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { dataService } from '../services/dataService';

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
  // Settings — Sidebar Background
  '3. Sidebar Background': '3. Sidebar Background (Peechay ki Tasveer)',
  'Glass Panel Art': 'Glass Panel Art',
  'Default Art': 'Default Art',
  'Custom Image': 'Apni Tasveer',
  'Logo': 'Logo',
  'Brand Name': 'Brand Naam',
  'None (Plain Glass)': 'Koi Nahi (Saada Glass)',
  'Art Visibility': 'Art Kitna Dikhay',
  'Upload Sidebar Image': 'Sidebar Tasveer Upload Karen',
  'Remove Image': 'Tasveer Hatayein',
  'Sidebar Preview': 'Sidebar Preview',
  'Uploading…': 'Upload ho raha hai…',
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
  // WhatsApp Alerts
  'WhatsApp Alerts': 'WhatsApp Alerts',
  'Send receipts and khata reminders from your own WhatsApp Business number (Meta Cloud API).': 'Apne WhatsApp Business number se receipt aur khata reminder bhejein (Meta Cloud API).',
  'Enable WhatsApp sending': 'WhatsApp bhejna ON karo',
  'Phone Number ID': 'Phone Number ID',
  'From Meta app → WhatsApp → API Setup.': 'Meta app → WhatsApp → API Setup se lein.',
  'Access Token': 'Access Token',
  'Token saved ✓ — leave blank to keep saved': 'Token saved hai ✓ — khali chhoro to wahi rahega',
  'Paste system-user token': 'System-user token paste karo',
  'Show or hide token': 'Token dikhao ya chhupao',
  'Stored only on this device — never synced or included in backups.': 'Sirf is device par saved — sync ya backup me shamil nahi hota.',
  'Template name': 'Template ka naam',
  'Approved Meta template. Blank = plain text (24h window only).': 'Meta se approved template. Khali = saada text (sirf 24 ghante window).',
  'Template language': 'Template zuban',
  'Save WhatsApp settings': 'WhatsApp settings save karo',
  'Remove token': 'Token hatao',
  'WhatsApp settings saved.': 'WhatsApp settings save ho gayin.',
  'WhatsApp token removed from this device.': 'Is device se WhatsApp token hata diya gaya.',
  'Send test message': 'Test message bhejo',
  'Send test': 'Test bhejo',
  'Sending…': 'Bhej rahe hain…',
  'Enter a valid mobile number (03xx-xxxxxxx).': 'Sahi mobile number dalo (03xx-xxxxxxx).',
  'Test send failed.': 'Test message nahi gaya.',
  'Test message from Restaurant ERP WhatsApp alerts.': 'Restaurant ERP WhatsApp alerts se test message.',
  'WhatsApp message log': 'WhatsApp message log',
  'No WhatsApp messages sent yet.': 'Abhi koi WhatsApp message nahi bheja gaya.',
  'Time': 'Waqt',
  'To': 'Number',
  'Type': 'Qisam',
  'Status': 'Halat',
  'Detail': 'Tafseel',
  'Receipt sent on WhatsApp ✓': 'Receipt WhatsApp par bhej di gayi ✓',
  'WhatsApp send failed': 'WhatsApp bhejna nakaam hua',
  'Open WhatsApp app': 'WhatsApp app kholo',
  'Send Receipt via WhatsApp': 'Receipt WhatsApp par bhejo',
  'WhatsApp reminder': 'WhatsApp reminder',
  'Send WhatsApp reminder': 'WhatsApp reminder bhejo',
  'WhatsApp reminder failed': 'WhatsApp reminder nakaam hua',
  'Per-event templates': 'Har event ke templates',
  'Approved Meta template name per event. Blank uses the Template name above.': 'Har event ke liye approved Meta template ka naam. Khali ho to upar wala template use hoga.',
  'Order Ready template': 'Order Ready template',
  'Reservation Confirm template': 'Reservation Confirm template',
  'Khata Reminder template': 'Khata Reminder template',
  'Payment Received template': 'Payment Received template',
  'Sale Receipt template': 'Sale Receipt template',
  'Auto-send when order is ready': 'Order ready honay par khud bhejo',
  'Auto-send on reservation save': 'Reservation save honay par khud bhejo',
  'Auto-send on khata payment': 'Khata payment par khud bhejo',
  'Payment WhatsApp sent': 'Payment WhatsApp bhej di gayi',
  'Payment WhatsApp failed': 'Payment WhatsApp nakaam hua',
  'WhatsApp confirmation sent': 'WhatsApp confirmation bhej di gayi',
  'WhatsApp confirmation failed': 'WhatsApp confirmation nakaam hua',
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

const langStorageKey = () => {
  try {
    const host = window.location.hostname.toLowerCase().replace(/[^a-z0-9]/g, '_');
    return `df_erp_language_${host}`;
  } catch { return 'df_erp_language'; }
};

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<Language>(() => {
    try {
      const stored = (localStorage.getItem(langStorageKey()) || localStorage.getItem('df_erp_language')) as Language;
      if (stored === 'ru' || stored === 'ur' || stored === 'ar' || stored === 'en') return stored;
      // Tenant default from settings (synced), else Roman Urdu.
      const s = dataService.getSettings() as any;
      const fromSettings = s?.language as Language;
      return (fromSettings === 'ru' || fromSettings === 'ur' || fromSettings === 'ar' || fromSettings === 'en') ? fromSettings : 'ru';
    } catch {
      return 'ru';
    }
  });

  const setLanguage = useCallback((lang: Language) => {
    setLanguageState(lang);
    try {
      localStorage.setItem(langStorageKey(), lang);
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
      try { localStorage.setItem(langStorageKey(), next); } catch {}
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
