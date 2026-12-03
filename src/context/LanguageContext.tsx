import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';

export type Language = 'en' | 'ur' | 'ar';

export interface LanguageContextValue {
  language: Language;
  isEn: boolean;
  isRtl: boolean;
  setLanguage: (lang: Language) => void;
  toggleLanguage: () => void;
  t: (en: string, ur: string, ar?: string) => string;
}

const LanguageContext = createContext<LanguageContextValue>({
  language: 'en',
  isEn: true,
  isRtl: false,
  setLanguage: () => {},
  toggleLanguage: () => {},
  t: (en) => en,
});

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<Language>(() => {
    try {
      const stored = localStorage.getItem('df_erp_language') as Language;
      return (stored === 'ur' || stored === 'ar' || stored === 'en') ? stored : 'en';
    } catch {
      return 'en';
    }
  });

  const setLanguage = useCallback((lang: Language) => {
    setLanguageState(lang);
    try {
      localStorage.setItem('df_erp_language', lang);
    } catch {}
  }, []);

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = (language === 'ur' || language === 'ar') ? 'rtl' : 'ltr';
  }, [language]);

  const toggleLanguage = useCallback(() => {
    setLanguageState(prev => {
      const order: Language[] = ['en', 'ur', 'ar'];
      const nextIdx = (order.indexOf(prev) + 1) % order.length;
      const next = order[nextIdx];
      try { localStorage.setItem('df_erp_language', next); } catch {}
      return next;
    });
  }, []);

  const t = useCallback((en: string, ur: string, ar?: string) => {
    if (language === 'ar') return ar || ur || en;
    if (language === 'ur') return ur;
    return en;
  }, [language]);

  return (
    <LanguageContext.Provider value={{ 
      language, 
      isEn: language === 'en', 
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
