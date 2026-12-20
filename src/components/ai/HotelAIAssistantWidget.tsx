import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Sparkles,
  Bot,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  X,
  Maximize2,
  Minimize2,
  Send,
  TrendingUp,
  UtensilsCrossed,
  Building2,
  ChefHat,
  Users,
  Activity,
  ArrowRight,
  Receipt,
  HelpCircle,
  ClipboardList,
  PlusCircle,
  Edit3,
  Trash2,
  KeyRound,
} from 'lucide-react';
import { dataService } from '../../services/dataService';
import { useLanguage } from '../../context/LanguageContext';
import { MenuItem } from '../../types';
import { formatMoney } from '../../utils/money';
import {
  SaasLanguageMode,
  SaasVoiceEmotion,
  askSaasCloudCopilot,
  isNewsOrResearchPrompt,
  speakSaasNeuralVoice,
  stopSaasNeuralVoice,
  getSavedAgentPersona,
  saveAgentPersonaLocal,
  getSavedLanguageMode,
  saveLanguageModeLocal,
  getSavedVoiceEmotion,
  saveVoiceEmotionLocal,
  getSavedVoiceProfile,
  saveVoiceProfileLocal,
  fetchSaasAiSettings,
  formatTextForSpeech,
  saveSaasAiSettings,
  unlockSaasAudio,
} from '../../services/saasAiClient';
import { CloudAiKeyPanel } from './CloudAiKeyPanel';

interface Message {
  id: string;
  role: 'assistant' | 'user';
  text: string;
  time: string;
  metrics?: { label: string; value: string; color?: string }[];
  actions?: { label: string; tab: string }[];
  isAgentAction?: boolean;
  isFallback?: boolean;
  mood?: string;
  emotionHint?: string;
  speechText?: string;
}

export const HotelAIAssistantWidget: React.FC<{ onNavigateTab?: (tab: string) => void; userRole?: string }> = ({ onNavigateTab, userRole }) => {
  const canMutate = ['admin', 'owner', 'manager'].includes((userRole || '').toLowerCase());
  const isAdmin = ['admin', 'owner'].includes((userRole || '').toLowerCase());
  const [pendingAction, setPendingAction] = useState<{ label: string; run: () => void } | null>(null);
  const { t, language, isEn } = useLanguage();
  const settings = dataService.getSettings();
  const isUrdu = language === 'ur';
  const isArabic = language === 'ar';

  const [isOpen, setIsOpen] = useState(false);
  const [displayMode, setDisplayMode] = useState<'popup' | 'drawer'>('popup');
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [ttsEnabled, setTtsEnabled] = useState(false);
  const [speechLang, setSpeechLang] = useState<'auto' | 'roman_urdu' | 'urdu' | 'en' | 'hi' | 'ar'>(() => getSavedLanguageMode('restaurant'));
  const [voiceEmotion, setVoiceEmotion] = useState<SaasVoiceEmotion>(() => getSavedVoiceEmotion('restaurant'));
  const [voiceProfile, setVoiceProfile] = useState<string>(() => getSavedVoiceProfile('restaurant'));
  const [showKeySettings, setShowKeySettings] = useState(false);
  const [aiMood, setAiMood] = useState<string>('warm');
  const [agentPersona, setAgentPersona] = useState<'female' | 'male'>(() => getSavedAgentPersona('restaurant'));
  const [showBulkPasteModal, setShowBulkPasteModal] = useState(false);
  const [bulkPasteInput, setBulkPasteInput] = useState('');
  const [statsTick, setStatsTick] = useState(0);

  useEffect(() => {
    let active = true;
    void fetchSaasAiSettings('restaurant').then((s) => {
      if (!active || !s?.preferences) return;
      if (s.preferences.agentPersona) {
        setAgentPersona(s.preferences.agentPersona);
        saveAgentPersonaLocal('restaurant', s.preferences.agentPersona);
      }
      if (s.preferences.languageMode) {
        setSpeechLang(s.preferences.languageMode);
        saveLanguageModeLocal('restaurant', s.preferences.languageMode);
      }
      if (s.preferences.voiceEmotion) {
        setVoiceEmotion(s.preferences.voiceEmotion);
        saveVoiceEmotionLocal('restaurant', s.preferences.voiceEmotion);
      }
      if (s.preferences.voiceProfile !== undefined) {
        setVoiceProfile(s.preferences.voiceProfile || '');
        saveVoiceProfileLocal('restaurant', s.preferences.voiceProfile || '');
      }
    });
    return () => { active = false; };
  }, []);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<any>(null);

  // Live ERP Context snapshot from dataService
  const liveStats = useMemo(() => {
    const orders = dataService.getOrders();
    const tables = dataService.getTables();
    const rooms = dataService.getHotelRooms();
    const expenseStats = dataService.getExpenseStats();
    const employees = dataService.getEmployees().filter(e => e.isActive);

    const localDay = (iso: string) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
    const today = localDay(new Date().toISOString());
    const todayOrders = orders.filter(o => o.status !== 'cancelled' && o.settledAt && localDay(o.settledAt) === today);
    const completedOrders = todayOrders;
    const todayRevenue = expenseStats.todaySales;
    const pendingOrders = orders.filter(o => ['booked', 'kot_printed', 'preparing', 'ready'].includes(o.status));

    const occupiedTables = tables.filter(t => t.status === 'occupied');
    const vacantTables = tables.filter(t => t.status === 'vacant');

    const occupiedRooms = rooms.filter(r => r.status === 'occupied');
    const availableRooms = rooms.filter(r => r.status === 'available');

    // Count top dish sales
    const dishSales: Record<string, number> = {};
    todayOrders.forEach(o => {
      o.items.forEach(it => {
        const dishName = it.menuItem?.name || 'Popular Food Item';
        dishSales[dishName] = (dishSales[dishName] || 0) + (it.qty || 1);
      });
    });

    const topDishes = Object.entries(dishSales)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([name, qty]) => `${name} (${qty})`);

    return {
      todayRevenue,
      todayExpenses: expenseStats.todayExpenses,
      netProfit: expenseStats.netProfitToday,
      totalOrders: todayOrders.length,
      pendingKots: pendingOrders.length,
      totalTables: tables.length,
      occupiedTablesCount: occupiedTables.length,
      vacantTablesCount: vacantTables.length,
      tableOccupancyRate: tables.length > 0 ? Math.round((occupiedTables.length / tables.length) * 100) : 0,
      totalRooms: rooms.length,
      occupiedRoomsCount: occupiedRooms.length,
      availableRoomsCount: availableRooms.length,
      roomOccupancyRate: rooms.length > 0 ? Math.round((occupiedRooms.length / rooms.length) * 100) : 0,
      activeStaffCount: employees.length,
      topDishesList: topDishes.length > 0 ? topDishes.join(', ') : 'No settled sales yet today',
    };
  }, [isOpen, statsTick]);

  const [messages, setMessages] = useState<Message[]>(() => [
    {
      id: 'welcome',
      role: 'assistant',
      text: isUrdu
        ? 'السلام علیکم! میں آپ کا **ہوٹل و ریسٹورنٹ AI کوپائلٹ** ہوں۔ میں لائیو کچن KDS، ٹیبلز، ہوٹل کمروں، آمدنی و اخراجات کا تمام ڈیٹا ریئل ٹائم دیکھ سکتا ہوں۔ مجھ سے بول کر یا ٹائپ کر کے کچھ بھی پوچھیں!'
        : isArabic
        ? 'أهلاً بك! أنا **المساعد الذكي لإدارة الفندق والمطعم**. يمكنني متابعة الطاولات، الغرف، المطبخ، والإيرادات مباشرة.'
        : 'Welcome! I am your **Hotel & Restaurant AI Business Copilot**. I have live access to Kitchen KDS, dining tables, hotel room folios, sales, and daily expenses. Ask or speak anything!',
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      actions: [
        { label: isUrdu ? '🍳 کچن KDS اسکرین' : '🍳 Kitchen KDS', tab: 'kitchen' },
        { label: isUrdu ? '🍽️ ٹیبل فلور پلان' : '🍽️ Floor Tables', tab: 'tables' },
        { label: isUrdu ? '🏨 ہوٹل روم بکنگ' : '🏨 Hotel Rooms', tab: 'hotel' },
        { label: isUrdu ? '⚡ نیا پی او ایس آرڈر' : '⚡ POS Counter', tab: 'pos' },
      ],
    },
  ]);

  // Auto scroll to bottom
  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen]);

  // Global Keyboard Shortcut: Alt + A or Ctrl + Space
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.altKey && (e.key === 'a' || e.key === 'A')) || (e.ctrlKey && e.code === 'Space')) {
        e.preventDefault();
        setIsOpen(prev => !prev);
      } else if (e.key === 'Escape' && isOpen) {
        setIsOpen(false);
      }
    };
    const handleOpen = () => setIsOpen(true);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('open_hotel_ai', handleOpen);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('open_hotel_ai', handleOpen);
    };
  }, [isOpen]);

  // Web Speech API Voice Recognition
  useEffect(() => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SpeechRecognition) {
      const recognition = new SpeechRecognition();
      recognition.continuous = false;
      recognition.interimResults = false;
      
      let recLang = 'en-US';
      if (speechLang === 'urdu' || speechLang === 'auto' || speechLang === 'roman_urdu') recLang = 'ur-PK';
      else if (speechLang === 'hi') recLang = 'hi-IN';
      else if (speechLang === 'ar') recLang = 'ar-SA';
      else if (speechLang === 'en') recLang = 'en-US';
      recognition.lang = recLang;

      recognition.onstart = () => setIsListening(true);
      recognition.onresult = (event: any) => {
        const transcript = event.results[0][0].transcript;
        if (transcript) {
          setInput(transcript);
          handleSend(transcript);
        }
      };
      recognition.onerror = () => setIsListening(false);
      recognition.onend = () => setIsListening(false);

      recognitionRef.current = recognition;
    }
  }, [speechLang, isUrdu, isArabic]);

  const toggleVoice = () => {
    if (!recognitionRef.current) {
      alert(isUrdu ? 'آپ کا براؤزر وائس ٹائپنگ سپورٹ نہیں کرتا۔ کروم براؤزر استعمال کریں۔' : 'Browser speech recognition not supported. Use Google Chrome or MS Edge.');
      return;
    }
    if (isListening) {
      recognitionRef.current.stop();
    } else {
      try {
        let recLang = 'en-US';
        if (speechLang === 'urdu' || speechLang === 'auto' || speechLang === 'roman_urdu') recLang = 'ur-PK';
        else if (speechLang === 'hi') recLang = 'hi-IN';
        else if (speechLang === 'ar') recLang = 'ar-SA';
        else if (speechLang === 'en') recLang = 'en-US';
        recognitionRef.current.lang = recLang;
        recognitionRef.current.start();
      } catch {
        recognitionRef.current.stop();
      }
    }
  };

  // Language Detection Engine (Respects explicit English / Roman Urdu / Urdu selection first)
  const detectQueryLang = (text: string): 'roman_urdu' | 'ur_script' | 'en' | 'ar' => {
    if (speechLang === 'en') return 'en';
    if (speechLang === 'roman_urdu' || speechLang === 'hi') return 'roman_urdu';
    if (speechLang === 'urdu') return 'ur_script';
    if (speechLang === 'ar') return 'ar';
    if (!text) return isUrdu ? 'ur_script' : isArabic ? 'ar' : 'en';
    if (/[\u0600-\u06FF]/.test(text)) {
      return isArabic ? 'ar' : 'ur_script';
    }
    const lower = text.toLowerCase();
    const romanUrduWords = [
      'kardo', 'kar do', 'kr do', 'kro', 'kr', 'karo', 'karna', 'kese', 'kesy', 'kaise', 'batao', 'bata', 'kitna', 'kitni',
      'kitnay', 'hai', 'hain', 'he', 'hin', 'ho', 'horha', 'raha', 'rahi', 'mein', 'main', 'mai', 'me', 'ko', 'ka', 'ki', 'ke', 'aur', 'kuch', 'hoga', 'hogi',
      'chahiye', 'khatam', 'dalo', 'daal', 'bhai', 'shamil', 'rupay', 'rupe', 'qeemat', 'keemat',
      'maal', 'tadad', 'tedad', 'aj', 'aaj', 'kal', 'konsa', 'konsi', 'kahan', 'kab', 'kyun', 'wala', 'wali',
      'dish', 'khana', 'rate', 'badal', 'nikal', 'hata', 'bik', 'munafa', 'kamai', 'khud', 'skty',
      'kya', 'kia', 'kaya', 'kiya', 'lay', 'le', 'lein', 'lo', 'liye', 'leye', 'chez', 'cheez', 'chiz',
      'software', 'hotel', 'room', 'kamra', 'table', 'kds', 'waiter', 'menu', 'tariqa', 'tareeqa', 'kholein', 'kholo', 'khol',
      'khabar', 'khabrain', 'ap', 'aap', 'koi', 'ye', 'yeh', 'wo', 'abi', 'abhi', 'tak', 'nai', 'nahi', 'han', 'haan', 'ji', 'deshbord', 'tarikh', 'waqt'
    ];
    const words = lower.split(/[\s,.\-!?:;]+/).filter(Boolean);
    const hits = words.filter(w => romanUrduWords.includes(w)).length;
    if (
      hits >= 1 ||
      /kardo|krdo|kese|kesy|kaise|batao|kitna|kitnay|hoga|khatam|daal|bhai|hata|nikal|kya|kia|kaya|mai|mein|leye|liye|khud|skty|horha|kholo|abhi|nahi/i.test(
        lower
      )
    ) {
      return 'roman_urdu';
    }
    return 'en';
  };

  // Phonetic smoothing for Roman Urdu & Hinglish
  const normalizeRomanUrduPhonetics = (text: string) => {
    if (!text) return '';
    return text
      .replace(/\bpar\s+jayein\b/gi, 'par jaaein')
      .replace(/\bpe\s+jayein\b/gi, 'pay jaaein')
      .replace(/\bpar\s+click\s+karein\b/gi, 'par click karain')
      .replace(/\bpe\s+click\s+karein\b/gi, 'pay click karain')
      .replace(/\bpar\s+karein\b/gi, 'par karain')
      .replace(/\bjayein\b/gi, 'jaaein')
      .replace(/\bjayen\b/gi, 'jaa-ein')
      .replace(/\baayein\b/gi, 'aaein')
      .replace(/\bkarein\b/gi, 'karain')
      .replace(/\bkaren\b/gi, 'karain')
      .replace(/\bho\s+jayega\b/gi, 'ho jaayega')
      .replace(/\bhoga\b/gi, 'hogaa')
      .replace(/\bhogi\b/gi, 'hogee')
      .replace(/\bchahiye\b/gi, 'chaahiye')
      .replace(/\btariqa\b|\btareeqa\b/gi, 'tareeqa')
      .replace(/\bmehfooz\b/gi, 'meh-fooz')
      .replace(/\bshukriya\b/gi, 'shukriya')
      .replace(/\bwasooli\b/gi, 'vasooli')
      .replace(/\bkhatam\b/gi, 'khatam')
      .replace(/\bakhrajaat\b/gi, 'akhrajaat')
      .replace(/\bpoochein\b/gi, 'poochhein')
      .replace(/\blazmi\b/gi, 'laazmi')
      .replace(/\bkeemat\b|\bqeemat\b/gi, 'qeemat')
      .replace(/\brupay\b|\brupe\b/gi, 'rupay')
      .replace(/\bbatao\b/gi, 'bataao')
      .replace(/\bbataiye\b/gi, 'bataayein')
      .replace(/\bdalo\b/gi, 'daalo')
      .replace(/\btheek\b|\btek\b/gi, 'theek')
      .replace(/\bkitna\b/gi, 'kitnaa')
      .replace(/\bkitnay\b/gi, 'kitnay')
      .replace(/\bzarurat\b|\bzaroorat\b/gi, 'zaroorat')
      .replace(/\bdekhein\b/gi, 'dekhain')
      .replace(/\bkholiye\b|\bkholein\b/gi, 'kholain')
      .replace(/\bkijiye\b/gi, 'keejiye')
      .replace(/\bleye\b|\bliye\b/gi, 'liye')
      .replace(/\bkesy\b|\bkese\b/gi, 'kese')
      .replace(/\blay\b|\blein\b/gi, 'lain')
      .replace(/\bchez\b|\bchiz\b/gi, 'cheez')
      .replace(/\bkaya\b|\bkiya\b/gi, 'kya');
  };

  // Text to Speech playback: Neural Cloud Expressive Voice (Gemini 3.8 / Edge) -> Strict-Gender Browser Fallback
  const speakBrowserFallback = (text: string) => {
    if (!window.speechSynthesis || !text) return;
    try {
      window.speechSynthesis.cancel();
      let clean = formatTextForSpeech(text);
      if (!clean) return;

      const hasUrduArabic = /[\u0600-\u06FF]/.test(clean);
      const isRoman = !hasUrduArabic && (
        speechLang === 'roman_urdu' || speechLang === 'hi' ||
        (speechLang !== 'en' && detectQueryLang(clean) === 'roman_urdu')
      );

      if (isRoman) {
        clean = normalizeRomanUrduPhonetics(clean);
      }

      const utt = new SpeechSynthesisUtterance(clean);
      const voices = window.speechSynthesis.getVoices();
      const maleRx = /\b(?:david|mark|george|ravi|prabhat|asad|salman|hemant|madhur|rishi|arjun|kabir|guy|andrew|brian|christopher|eric|roger|steffan|daniel|ryan|james|oliver|arthur|thomas|aaron|fred|alex|male)\b/i;
      const femaleRx = /\b(?:zira|heera|neerja|swara|aria|jenny|ava|emma|sonia|libby|uzma|gul|kalpana|sara|salma|fatima|female)\b/i;
      const genderPool = voices.filter((v) =>
        agentPersona === 'male' ? !femaleRx.test(v.name) : !maleRx.test(v.name)
      );
      const pool = genderPool.length > 0 ? genderPool : voices;
      const pickExplicitGender = (list: SpeechSynthesisVoice[]) =>
        agentPersona === 'male'
          ? list.find((v) => maleRx.test(v.name)) || list[0]
          : list.find((v) => femaleRx.test(v.name)) || null;

      if (hasUrduArabic) {
        const urList = pool.filter(v => v.lang.startsWith('ur') || /urdu|uzma/i.test(v.name));
        const hiList = pool.filter(v => v.lang.startsWith('hi') || /hindi|swara|kalpana/i.test(v.name));
        const enList = pool.filter(v => v.lang.startsWith('en'));
        const urduVoice = pickExplicitGender(urList) || pickExplicitGender(hiList) || pickExplicitGender(enList) || (agentPersona === 'male' ? urList[0] : pool[0]);
        utt.lang = isArabic ? 'ar-SA' : (urduVoice?.lang || 'ur-PK');
        if (urduVoice) utt.voice = urduVoice;
      } else if (isRoman) {
        const inList = pool.filter(v => v.lang.startsWith('en-IN') || v.lang.startsWith('hi-IN') || /neerja|heera|swara|india|prabhat/i.test(v.name));
        const enList = pool.filter(v => v.lang.startsWith('en'));
        const southAsianVoice = pickExplicitGender(inList) || pickExplicitGender(enList) || inList[0] || enList[0];
        utt.lang = southAsianVoice?.lang || 'en-IN';
        if (southAsianVoice) utt.voice = southAsianVoice;
      } else {
        const enList = pool.filter(v => v.lang.startsWith('en'));
        const enVoice = pickExplicitGender(enList) || enList[0];
        utt.lang = enVoice?.lang || 'en-US';
        if (enVoice) utt.voice = enVoice;
      }

      const softStyle = voiceEmotion === 'romantic' || voiceEmotion === 'soft';
      utt.pitch = agentPersona === 'female' ? (softStyle ? 1.08 : 1.05) : 0.95;
      utt.rate = softStyle ? 0.94 : 1.01;
      window.speechSynthesis.speak(utt);
    } catch {
      // Ignored
    }
  };

  const speakText = (text: string, emotionHint?: string, forcePlay = false) => {
    if (!forcePlay && !ttsEnabled) return;
    if (!text || !text.trim()) return;
    if (forcePlay) unlockSaasAudio();
    const lm: SaasLanguageMode =
      speechLang === 'en' ? 'en' : speechLang === 'roman_urdu' || speechLang === 'hi' ? 'roman_urdu' : speechLang === 'urdu' ? 'urdu' : 'auto';
    void speakSaasNeuralVoice({
      product: 'restaurant',
      text,
      persona: agentPersona,
      emotion: emotionHint || voiceEmotion || aiMood || 'warm',
      voiceProfile,
      languageMode: lm,
      rate: 1.0,
      fallbackFn: () => speakBrowserFallback(text),
    });
  };

  // --- AGENTIC AUTONOMOUS PARSING & DATABASE MUTATION ENGINES ---
  const executeHotelAddDish = (
    query: string
  ): { text: string; speechText?: string; actions?: { label: string; tab: string }[]; isAgentAction: boolean } | null => {
    const isHowTo = /kaise|kese|how to|tariqa|طریقہ|کیسے|رہنمائی|guide/i.test(query);
    if (isHowTo) return null;

    const isAddDish =
      /(?:add dish|add menu|add item|کھانا شامل|ڈش شامل|نیا کھانا|ڈش ایڈ|add food|add deal|dish add|khana add|shamil kardo|dalo|daal do|add kardo)/i.test(query) ||
      (query.includes('\n') && (query.includes('price') || query.includes('قیمت') || query.includes('rs') || query.includes('rate') || query.includes('keemat') || query.includes('qeemat')) && (query.includes('karahi') || query.includes('bbq') || query.includes('burger') || query.includes('biryani') || query.includes('tikka') || query.includes('dish') || query.includes('food')));

    if (!isAddDish) return null;

    const lang = detectQueryLang(query);
    const lines = query.split('\n').map(l => l.trim()).filter(l => l.length > 0);
    const addedDishes: MenuItem[] = [];

    lines.forEach((rawLine, idx) => {
      if (lines.length > 1 && /(?:add|شامل|ایڈ|درج|list|یہ ڈشز|following|dishes:)/i.test(rawLine) && !rawLine.match(/[0-9]/)) {
        return;
      }
      const line = rawLine.replace(/^[\d\-\*\•\.\)]+\s*/, '').trim();
      if (!line || line.length < 3) return;

      const priceMatch = line.match(/(?:price|rate|قیمت|روپے|keemat|qeemat|rs\.?|pkr)\s*[:=\-]?\s*([0-9]+)/i) ||
                         line.match(/([0-9]+)\s*(?:price|rate|قیمت|روپے|keemat|qeemat|rs)/i);
      if (!priceMatch) return; // never invent a price
      const price = parseInt(priceMatch[1], 10);
      if (!(price > 0)) return;

      let category = 'Main Course';
      if (/karahi|کڑاہی|handi|ہانڈی/i.test(line)) category = 'Karahi & Handi';
      else if (/bbq|تکہ|کباب|kabab|tikka|boti/i.test(line)) category = 'BBQ';
      else if (/burger|pizza|sandwich|fast|برگر|پیزا/i.test(line)) category = 'Fast Food';
      else if (/biryani|pulao|rice|بریانی|پلاؤ|چاول/i.test(line)) category = 'Rice';
      else if (/roti|naan|نان|روٹی|paratha/i.test(line)) category = 'Tandoor & Breads';
      else if (/tea|chai|coffee|drink|beverage|چائے|مشروب|شربت/i.test(line)) category = 'Beverages';
      else if (/sweet|dessert|کھیل|حلوہ|ice cream/i.test(line)) category = 'Desserts';

      const catMatch = line.match(/(?:category|کیٹیگری|قسم)\s*[:=\-]?\s*([A-Za-z\u0600-\u06FF\s]+?)(?:,|price|قیمت|rate|keemat|$)/i);
      if (catMatch) category = catMatch[1].trim();

      let name = line
        .replace(/(?:add dish|add menu|add item|کھانا شامل|ڈش شامل|نیا کھانا|ڈش ایڈ|add food|add deal|dish add|khana add|shamil kardo|dalo|daal do|add kardo|add|ایڈ|شامل|کرو|kardo|bhai)\s*[:=-]?/gi, '')
        .replace(/(?:price|rate|قیمت|روپے|keemat|qeemat|rs\.?|pkr)\s*[:=\-]?\s*[0-9]+/gi, '')
        .replace(/(?:category|کیٹیگری|قسم)\s*[:=\-]?\s*[A-Za-z\u0600-\u06FF\s]+/gi, '')
        .replace(/[,;:]+/g, ' ')
        .trim();

      if (!name || name.length < 2) {
        const parts = line.split(/[,;\t]+/).map(p => p.trim());
        if (parts.length >= 1) name = parts[0];
      }

      if (!name || name.length < 2) return;

      const resolvedCatId = dataService.resolveCategoryId(category, name);
      const newItem: MenuItem = {
        id: `dish_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
        name: name.charAt(0).toUpperCase() + name.slice(1),
        nameUrdu: name,
        category: resolvedCatId,
        station: dataService.getDishStation({ category: resolvedCatId, name }),
        price: price,
        costPrice: 0,
        isAvailable: true,
        portionType: 'single',
        isPopular: true,
      };

      dataService.saveMenuItem(newItem);
      addedDishes.push(newItem);
    });

    if (addedDishes.length === 0) return null;

    window.dispatchEvent(new CustomEvent('restaurant_menu_updated'));

    const rows = addedDishes.map((d, i) =>
      `${i + 1}. **${d.name}** — ${lang === 'roman_urdu' ? 'Rate' : lang === 'ur_script' ? 'قیمت' : 'Price'}: **${formatMoney(d.price, settings)}** | Category: **${d.category}**`
    ).join('\n');

    let text = '';
    if (lang === 'roman_urdu') {
      text = `🎉 **Action Mukammal! AI ne menu mein (${addedDishes.length} dishes) shamil kardi hain:**\n\n${rows}\n\nYe khaney fori tor par Restaurant POS aur Waiter app par live orders ke liye tayyar hain!`;
    } else if (lang === 'ur_script') {
      text = `🎉 **شاندار! AI خودکار مینو انٹری مکمل (${addedDishes.length} ڈشز شامل کی گئیں):**\n\n${rows}\n\nتمام کھانے فوری طور پر ریسٹورنٹ POS اور ویٹر ایپ پر لائیو آرڈرز کے لیے فعال ہو چکے ہیں!`;
    } else {
      text = `🎉 **Success! AI Autonomous Dish Ingestion Complete (${addedDishes.length} Item(s) Added):**\n\n${rows}\n\nDishes are now committed to the database and live on POS & Waiter apps!`;
    }

    return {
      text,
      speechText: lang === 'en'
        ? `[warm, delighted] Great! I have added ${addedDishes.map(d => d.name).join(' and ')} to your restaurant menu and POS.`
        : `[warm, delighted] Bohat khoob! ${addedDishes.map(d => d.name).join(' aur ')} aap ke restaurant menu aur POS par add ho gaya hai.`,
      isAgentAction: true,
      actions: [
        { label: lang === 'roman_urdu' ? '🚀 Menu POS Check Karein' : lang === 'ur_script' ? '🚀 مینو و POS پر دیکھیں' : '🚀 View on Menu & POS', tab: 'pos' },
        { label: lang === 'roman_urdu' ? '🍳 Kitchen KDS' : lang === 'ur_script' ? '🍳 کچن KDS' : '🍳 Kitchen KDS', tab: 'kitchen' },
      ]
    };
  };

  const executeHotelUpdateDish = (
    query: string
  ): { text: string; actions?: { label: string; tab: string }[]; isAgentAction: boolean } | null => {
    const isHowTo = /kaise|kese|how to|tariqa|طریقہ|کیسے|رہنمائی|guide/i.test(query);
    if (isHowTo) return null;

    const isUpdate = /(?:price|rate|قیمت|ریٹ|keemat|qeemat)\s*[:=\s]*[0-9]+|([0-9]+)\s*(?:kardo|kar do|کرو|کر دو|تبدیل|update|badal do|change)/i.test(query);
    if (!isUpdate) return null;

    const priceMatch = query.match(/(?:price|rate|قیمت|ریٹ|keemat|qeemat)\s*(?:to|ko|karke|ka|ki|کا|کی)?\s*[:=\-]?\s*([0-9]+)/i) ||
                       query.match(/([0-9]+)\s*(?:price|rate|قیمت|ریٹ|keemat|qeemat|rupees|rs)/i) ||
                       query.match(/(?:rate|price)\s*([0-9]+)/i);

    if (!priceMatch) return null;
    const newPrice = parseInt(priceMatch[1], 10);

    const items = dataService.getMenuItems();
    let matchedItem = items.find(m => query.toLowerCase().includes(m.name.toLowerCase()));

    if (!matchedItem) {
      const words = query.split(/\s+/).map(w => w.replace(/[^a-zA-Z\u0600-\u06FF]/g, '')).filter(w => w.length >= 3);
      for (const w of words) {
        if (['price', 'rate', 'kardo', 'update', 'dish', 'قیمت', 'keemat', 'qeemat', 'bhai', 'badal'].includes(w.toLowerCase())) continue;
        const found = items.find(m => m.name.toLowerCase().includes(w.toLowerCase()));
        if (found) {
          matchedItem = found;
          break;
        }
      }
    }

    if (!matchedItem) return null;

    const oldPrice = matchedItem.price;
    matchedItem.price = newPrice;
    if (matchedItem.variants && matchedItem.variants.length === 1) {
      matchedItem.variants = matchedItem.variants.map(v => ({ ...v, price: newPrice }));
    }
    dataService.saveMenuItem(matchedItem);

    window.dispatchEvent(new CustomEvent('restaurant_menu_updated'));

    const lang = detectQueryLang(query);
    let text = '';
    if (lang === 'roman_urdu') {
      text = `⚡ **Action Mukammal! Dish ka rate update hogya:**\nDish **${matchedItem.name}** ka rate **${formatMoney(oldPrice, settings)}** se badal kar **${formatMoney(newPrice, settings)}** kardiya gaya hai.\n\nNaya rate POS billing aur Kitchen KDS par foran lagoo hogya hai.`;
    } else if (lang === 'ur_script') {
      text = `⚡ **AI خودکار ترمیم مکمل:**\nڈش **${matchedItem.name}** کا ریٹ **${formatMoney(oldPrice, settings)}** سے تبدیل کر کے **${formatMoney(newPrice, settings)}** کر دیا گیا ہے۔\n\nنئی قیمت لائیو POS بلنگ اور ویٹر آرڈر اسکرین پر لاگو ہو چکی ہے۔`;
    } else {
      text = `⚡ **AI Autonomous Dish Price Update Complete:**\n**${matchedItem.name}** price has been updated from **${formatMoney(oldPrice, settings)}** to **${formatMoney(newPrice, settings)}**!\n\nInstantly live across POS & KDS terminal.`;
    }

    return {
      text,
      isAgentAction: true,
      actions: [
        { label: lang === 'roman_urdu' ? '🚀 POS Terminal Kholo' : lang === 'ur_script' ? '🚀 POS بلنگ چیک کریں' : '🚀 Open POS Terminal', tab: 'pos' }
      ]
    };
  };

  const executeHotelDeleteDish = (
    query: string
  ): { text: string; actions?: { label: string; tab: string }[]; isAgentAction: boolean } | null => {
    const isHowTo = /kaise|kese|how to|tariqa|طریقہ|کیسے|رہنمائی|guide/i.test(query);
    if (isHowTo) return null;

    const isDelete = /(?:delete|remove|ڈیلیٹ|ختم کرو|ہٹاؤ|hata do|hatao|nikal do|delete kardo|khatam kardo)/i.test(query);
    if (!isDelete) return null;

    const items = dataService.getMenuItems();
    let target = items.find(m => query.toLowerCase().includes(m.name.toLowerCase()));

    if (!target) {
      const words = query.split(/\s+/).map(w => w.replace(/[^a-zA-Z\u0600-\u06FF]/g, '')).filter(w => w.length >= 3);
      for (const w of words) {
        if (['delete', 'remove', 'karo', 'kardo', 'hata', 'nikal', 'bhai'].includes(w.toLowerCase())) continue;
        const found = items.find(m => m.name.toLowerCase().includes(w.toLowerCase()));
        if (found) {
          target = found;
          break;
        }
      }
    }

    if (!target) return null;

    dataService.deleteMenuItem(target.id);
    window.dispatchEvent(new CustomEvent('restaurant_menu_updated'));

    const lang = detectQueryLang(query);
    let text = '';
    if (lang === 'roman_urdu') {
      text = `🗑️ **Action Mukammal! Dish delete kardi gayi:**\n**${target.name}** ko restaurant menu aur POS terminal se permanently hata diya gaya hai.`;
    } else if (lang === 'ur_script') {
      text = `🗑️ **AI خودکار کارروائی: کھانا مینو سے ڈیلیٹ ہو گیا ہے:**\n**${target.name}** کو مینو لسٹ اور POS سے مستقل خارج کر دیا گیا ہے۔`;
    } else {
      text = `🗑️ **AI Autonomous Action: Dish Deleted:**\n**${target.name}** has been removed from your active restaurant menu.`;
    }

    return {
      text,
      isAgentAction: true,
      actions: [
        { label: lang === 'roman_urdu' ? '🚀 Menu Check Karein' : lang === 'ur_script' ? '🚀 مینو چیک کریں' : '🚀 Check Menu', tab: 'pos' }
      ]
    };
  };

  // Intelligent Local Business Answer Engine
  const generateBusinessAnswer = (query: string): { text: string; metrics?: any[]; actions?: any[]; isAgentAction?: boolean; isFallback?: boolean; mood?: string; speechText?: string; emotionHint?: string } => {
    const q = query.toLowerCase();
    const lang = detectQueryLang(query);

    if (!canMutate && /(?:add dish|add item|delete|remove|price|rate|expense|kharcha|ڈیلیٹ|شامل)/i.test(query)) {
      return { text: 'Menu/expense changes need an Admin or Manager login. I can still answer questions about sales, tables and kitchen status.', isAgentAction: false };
    }
    // 0A. AUTONOMOUS ACTION 1: Add Dish(es) / Menu Items
    const addDishResult = executeHotelAddDish(query);
    if (addDishResult) {
      return {
        text: addDishResult.text,
        actions: addDishResult.actions,
        isAgentAction: true,
      };
    }

    // 0B. AUTONOMOUS ACTION 2: Update Dish Price / Rate
    const updateDishResult = executeHotelUpdateDish(query);
    if (updateDishResult) {
      return {
        text: updateDishResult.text,
        actions: updateDishResult.actions,
        isAgentAction: true,
      };
    }

    // 0C. AUTONOMOUS ACTION 3: Delete Dish
    const deleteDishResult = executeHotelDeleteDish(query);
    if (deleteDishResult) {
      return {
        text: deleteDishResult.text,
        actions: deleteDishResult.actions,
        isAgentAction: true,
      };
    }

    // 0C-1. INSTANT LIVE CLOCK / DATE QUERY
    if (/(?:what\s+time|current\s+time|time\s+kya|kya\s+time|kitna\s+baja|kitne\s+baje|aaj\s+kya\s+date|today'?s?\s+date|tarikh|تاریخ|وقت|کتنے بجے)/i.test(q)) {
      const now = new Date();
      const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
      const dateStr = now.toLocaleDateString([], { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
      return {
        text: lang === 'roman_urdu' ? `🕒 Abhi waqt **${timeStr}** hai aur aaj **${dateStr}** hai.` : lang === 'ur_script' ? `🕒 اس وقت **${timeStr}** بجے ہیں اور آج **${dateStr}** ہے۔` : `🕒 Current time is **${timeStr}** on **${dateStr}**.`,
        speechText: lang === 'roman_urdu' ? `Abhi ${timeStr} ho rahe hain.` : lang === 'ur_script' ? `اس وقت ${timeStr} بجے ہیں۔` : `The current time is ${timeStr}.`,
      };
    }

    // 0C-2. INSTANT DIRECT NAVIGATION ("setting kholo", "kds open kro", "tables kholo")
    if (!/kaise|kese|how to|tariqa|tareeqa|طریقہ|کیسے|guide/i.test(q) && /(?:\bopen\b|\bkholo\b|\bkhol\b|\bkholna\b|\bdikhao\b|\ble\s*jao\b|\bgo\s*to\b|کھولو|کھولیں)/i.test(q) && !/(?:\badd\b|\bdelete\b|\bremove\b|\bedit\b|\bupdate\b|\bshamil\b)/i.test(q)) {
      const hotelNav: { match: RegExp; tab: string; label: string }[] = [
        { match: /setting|سیٹنگ/i, tab: 'settings', label: 'Settings' },
        { match: /kds|kitchen|کچن/i, tab: 'kitchen', label: 'Kitchen KDS' },
        { match: /table|ٹیبل/i, tab: 'tables', label: 'Floor & Tables' },
        { match: /room|hotel|کمرہ/i, tab: 'hotel', label: 'Hotel Rooms' },
        { match: /menu|dish|مینو/i, tab: 'pos', label: 'Menu Items' },
        { match: /inventory|stock|اسٹاک/i, tab: 'inventory', label: 'Inventory' },
        { match: /expense|خرچ/i, tab: 'expenses', label: 'Expenses' },
        { match: /staff|اسٹاف/i, tab: 'staff', label: 'Staff' },
        { match: /rider|ڈلیوری/i, tab: 'rider', label: 'Rider Portal' },
        { match: /report|رپورٹ/i, tab: 'dashboard', label: 'Dashboard' },
        { match: /pos|bill|کاؤنٹر/i, tab: 'pos', label: 'POS Counter' },
        { match: /dashboard|deshbord|ڈیش بورڈ/i, tab: 'dashboard', label: 'Dashboard' },
      ];
      const hit = hotelNav.find((n) => n.match.test(q));
      if (hit && onNavigateTab) {
        onNavigateTab(hit.tab);
        return {
          text: lang === 'roman_urdu' ? `🚀 **${hit.label}** screen open kar di gayi hai!` : `🚀 Opened **${hit.label}** for you!`,
          isAgentAction: true,
          actions: [{ label: hit.label, tab: hit.tab }],
        };
      }
    }

    // 0E. SOFTWARE OVERVIEW & MODULES / ہوٹل و ریسٹورنٹ ای آر پی مکمل خصوصیات و تعارف
    const isOverview =
      q.includes('kya kya') ||
      q.includes('kia kia') ||
      q.includes('kya kaya') ||
      q.includes('kia kiya') ||
      q.includes('kya he') ||
      q.includes('kia he') ||
      q.includes('kya hai') ||
      q.includes('kia hai') ||
      q.includes('features') ||
      q.includes('feature') ||
      q.includes('modules') ||
      q.includes('overview') ||
      q.includes('taaruf') ||
      q.includes('خصوصیات') ||
      q.includes('تعارف') ||
      q.includes('کیا کیا') ||
      q.includes('کیا ہے');

    const mentionsSoftware =
      q.includes('software') ||
      q.includes('softwer') ||
      q.includes('system') ||
      q.includes('erp') ||
      q.includes('app') ||
      q.includes('سافٹ ویئر') ||
      q.includes('سسٹم');

    if (
      (mentionsSoftware && isOverview) ||
      q.includes('kya kya') ||
      q.includes('kia kia') ||
      q.includes('kya kaya') ||
      q.includes('kia kiya') ||
      q.includes('features') ||
      q === 'software' ||
      q === 'help' ||
      q === 'مدد'
    ) {
      let text = '';
      if (lang === 'roman_urdu') {
        text = `🏨 **DineFlow Hotel & Restaurant ERP - Mukammal Modules Aur Features:**\n\nYe software hotel, restaurant, cafe aur banquet management ke liye all-in-one system hai:\n\n1. ⚡ **Restaurant POS Counter:** Fast order punch, thermal KOT & customer bill print, split bill, discounts.\n2. 🍳 **Kitchen Display System (KDS):** Chef tablet screen, live cooking status, order timer, ready alert.\n3. 🍽️ **Tables & Dining Room Management:** Graphical floor layout, occupied vs vacant tables, table transfer, floor capacity.\n4. 🏨 **Hotel Rooms & Guest Check-In:** Room booking, guest check-in/out, folio ledgers, automated room service billing.\n5. 📱 **Waiter Mobile Ordering:** Waiters punch table orders from the Waiter screen on phone/tablet.\n6. 🛵 **QR Guest Menu & Delivery:** Table QR self-order, takeaway, rider portal.\n7. 💵 **Daily Expenses & Accounts:** Expense vouchers, khata ledger, net profit, supplier payments.\n8. 📊 **Reports:** Daily sales, khata ageing and expense reports.\n\nAap kisi bhi feature ka tareeqa pooch saktay hain ya neeche buttons se direct open karein!`;
      } else if (lang === 'ur_script') {
        text = `🏨 **DineFlow ہوٹل و ریسٹورنٹ ERP - تمام ماڈیولز اور سہولیات کی تفصیل:**\n\nیہ ہوٹل و ریسٹورنٹ انڈسٹری کے لیے مکمل ڈیجیٹل سسٹم ہے جس میں درج ذیل سہولیات شامل ہیں:\n\n1. ⚡ **ریسٹورنٹ پی او ایس (POS Counter):** تیز رفتار آرڈر بلنگ، تھرمل KOT، کسٹمر رسید، اور ڈسکاؤنٹ۔\n2. 🍳 **کچن ڈسپلے سسٹم (Kitchen KDS):** شیف اسکرین، لائیو کوکنگ ٹائمر، اور آرڈر ریڈی الرٹ۔\n3. 🍽️ **ڈائننگ ٹیبلز و فلور پلان:** گرافیکل ٹیبل لے آؤٹ، خالی و مصروف ٹیبلز کا لائیو اسٹیٹس۔\n4. 🏨 **ہوٹل رومز و گیسٹ بکنگ:** کمروں کی بکنگ، گیسٹ چیک ان و چیک آؤٹ، اور روم سروس فولیو بلنگ۔\n5. 📱 **ویٹر موبائل آرڈرنگ:** ویٹرز ویٹر اسکرین سے ٹیبل آرڈرز پنچ کرتے ہیں۔\n6. 🛵 **کیو آر گیسٹ مینو و ڈلیوری:** ٹیبل کیو آر سیلف آرڈر، ٹیک اوے، رائیڈر پورٹل۔\n7. 💵 **اخراجات و اکاؤنٹس:** اخراجات واؤچرز، کھاتہ، خالص منافع۔\n8. 📊 **رپورٹس:** روزانہ سیل، کھاتہ ایجنگ اور اخراجات رپورٹس۔\n\nآپ کسی بھی ماڈیول کا طریقہ پوچھ سکتے ہیں یا نیچے دیے گئے بٹنز پر کلک کریں!`;
      } else {
        text = `🏨 **DineFlow Hotel & Restaurant ERP - Complete System Architecture:**\n\nThis all-in-one suite automates dining, kitchen, hotel rooms, and financial management:\n\n1. ⚡ **Restaurant POS Counter:** Fast billing, thermal KOT & customer receipts, hold orders, discounts.\n2. 🍳 **Kitchen Display System (KDS):** Digital touch screen for chefs with order cooking timers and sound alerts.\n3. 🍽️ **Tables & Floor Management:** Visual table map, occupied vs vacant tracking, table shifting.\n4. 🏨 **Hotel Rooms & Guest Check-In:** Room reservation, guest check-in/out, folio ledgers, automated room service billing.\n5. 📱 **Waiter Mobile Ordering:** Table order entry from the Waiter screen.\n6. 🛵 **QR Guest Menu & Delivery:** Table QR self-order, takeaway, rider portal.\n7. 💵 **Daily Expenses & Accounts:** Expense vouchers, khata ledger, net profit.\n8. 📊 **Reports:** Daily sales, khata ageing and expense reports.\n\nClick any button below to navigate directly:`;
      }

      return {
        text,
        actions: [
          { label: lang === 'roman_urdu' ? '⚡ Restaurant POS' : lang === 'ur_script' ? '⚡ ریسٹورنٹ POS' : 'Restaurant POS', tab: 'pos' },
          { label: lang === 'roman_urdu' ? '🍳 Kitchen KDS' : lang === 'ur_script' ? '🍳 کچن KDS' : 'Kitchen KDS', tab: 'kitchen' },
          { label: lang === 'roman_urdu' ? '🏨 Hotel Rooms' : lang === 'ur_script' ? '🏨 ہوٹل رومز' : 'Hotel Rooms', tab: 'hotel' },
          { label: lang === 'roman_urdu' ? '🍽️ Tables' : lang === 'ur_script' ? '🍽️ ٹیبلز' : 'Tables', tab: 'tables' },
        ],
      };
    }

    // 1. Sales & Revenue Questions
    if (q.includes('sale') || q.includes('revenue') || q.includes('آمدنی') || q.includes('سیل') || q.includes('مبيعات') || q.includes('kamai') || q.includes('munafa') || q.includes('expenses') || q.includes('bik')) {
      const isProfit = liveStats.netProfit >= 0;
      let text = '';
      if (lang === 'roman_urdu') {
        text = `📊 **Aaj Ki Financial Report:**\n- Kul Sale (Gross Sales): **${formatMoney(liveStats.todayRevenue, settings)}** (${liveStats.totalOrders} total orders)\n- Aaj Ke Expenses: **${formatMoney(liveStats.todayExpenses, settings)}**\n- Saafi Munafa (Net Profit): **${formatMoney(Math.abs(liveStats.netProfit), settings)}** (${isProfit ? 'Munafa (Surplus) 📈' : 'Nuqsan (Deficit) 📉'})\n\nKya aap expenses vouchers ya POS counter dekhna chahte hain?`;
      } else if (lang === 'ur_script') {
        text = `📊 **آج کی مالیاتی رپورٹ:**\n- کل سیل (Gross Sales): **${formatMoney(liveStats.todayRevenue, settings)}** (${liveStats.totalOrders} کل آرڈرز)\n- آج کے اخراجات (Expenses): **${formatMoney(liveStats.todayExpenses, settings)}**\n- خالص منافع (Net Profit): **${formatMoney(Math.abs(liveStats.netProfit), settings)}** (${isProfit ? 'منافع میں ہے 📈' : 'خسارہ 📉'})\n\nکیا آپ اخراجات یا کیش کاؤنٹر دیکھنا چاہتے ہیں؟`;
      } else {
        text = `📊 **Today Financial Summary:**\n- Today's Revenue: **${formatMoney(liveStats.todayRevenue, settings)}** across **${liveStats.totalOrders}** orders\n- Daily Expenses: **${formatMoney(liveStats.todayExpenses, settings)}**\n- Net Profit: **${formatMoney(Math.abs(liveStats.netProfit), settings)}** (${isProfit ? 'Surplus' : 'Deficit'})`;
      }

      return {
        text,
        metrics: [
          { label: lang === 'roman_urdu' ? 'Kul Sale' : lang === 'ur_script' ? 'کل سیل' : 'Revenue', value: formatMoney(liveStats.todayRevenue, settings), color: 'text-emerald-400' },
          { label: lang === 'roman_urdu' ? 'Expenses' : lang === 'ur_script' ? 'اخراجات' : 'Expenses', value: formatMoney(liveStats.todayExpenses, settings), color: 'text-rose-400' },
          { label: lang === 'roman_urdu' ? 'Net Profit' : lang === 'ur_script' ? 'خالص منافع' : 'Net Profit', value: formatMoney(Math.abs(liveStats.netProfit), settings), color: 'text-cyan-400' },
        ],
        actions: [
          { label: lang === 'roman_urdu' ? '💵 Expenses Vouchers' : lang === 'ur_script' ? '💵 اخراجات واؤچرز' : 'View Expenses', tab: 'expenses' },
          { label: lang === 'roman_urdu' ? '⚡ Naya Order POS' : lang === 'ur_script' ? '⚡ نیا آرڈر بل' : 'New Order', tab: 'pos' },
        ],
      };
    }

    // 2. Kitchen & KDS Questions
    if (q.includes('kds') || q.includes('kitchen') || q.includes('kot') || q.includes('کچن') || q.includes('باورچی') || q.includes('مطبخ') || q.includes('کھانے') || q.includes('cooking') || q.includes('khana')) {
      let text = '';
      if (lang === 'roman_urdu') {
        text = `🍳 **Kitchen KDS Status Report:**\n- Is waqt **${liveStats.pendingKots} orders** kitchen mein cooking aur tayyari ke marhale mein hain.\n- Chef screen par fori tayyari ke baad ye Ready to Serve ho jayenge.\n\nKitchen display screen kholne ke liye button dabayein:`;
      } else if (lang === 'ur_script') {
        text = `🍳 **کچن KDS اسٹیٹس رپورٹ:**\n- فی الوقت **${liveStats.pendingKots} آرڈرز** کچن میں تیاری و کوکنگ کے مرحلے میں ہیں۔\n- شیف اسکرین پر فوری تیاری کے بعد یہ Ready to Serve ہو جائیں گے۔\n\nآپ کچن ڈسپلے اسکرین فوری کھول سکتے ہیں:`;
      } else {
        text = `🍳 **Kitchen KDS Operations:**\n- Currently **${liveStats.pendingKots} active orders** are under preparation in the kitchen.\n- Tap below to open Kitchen Display Screen.`;
      }

      return {
        text,
        actions: [{ label: lang === 'roman_urdu' ? '🍳 Kitchen KDS Kholo' : lang === 'ur_script' ? '🍳 کچن KDS کھولیں' : 'Open Kitchen KDS', tab: 'kitchen' }],
      };
    }

    // 3. Tables & Dining Questions
    if (q.includes('table') || q.includes('ٹیبل') || q.includes('طاول') || q.includes('khali') || q.includes('bhari')) {
      let text = '';
      if (lang === 'roman_urdu') {
        text = `🍽️ **Dining Tables Ki Surat-e-Haal:**\n- Kul Tables: **${liveStats.totalTables}**\n- Busy / Occupied: **${liveStats.occupiedTablesCount}** (${liveStats.tableOccupancyRate}% floor load)\n- Khali Tables (Vacant): **${liveStats.vacantTablesCount}** dastiyab hain naye mehmanon ke liye.`;
      } else if (lang === 'ur_script') {
        text = `🍽️ **ڈائننگ ٹیبلز کی صورتحال:**\n- کل ٹیبلز: **${liveStats.totalTables}**\n- مصروف (Occupied): **${liveStats.occupiedTablesCount}** (${liveStats.tableOccupancyRate}% فلور لوڈ)\n- خالی ٹیبلز (Vacant): **${liveStats.vacantTablesCount}** دستیاب ہیں مہمانوں کے بیٹھنے کے لیے۔`;
      } else {
        text = `🍽️ **Dining Tables Status:**\n- Total Tables: **${liveStats.totalTables}**\n- Occupied: **${liveStats.occupiedTablesCount}** (${liveStats.tableOccupancyRate}% occupancy)\n- Vacant: **${liveStats.vacantTablesCount}** ready for seating.`;
      }

      return {
        text,
        actions: [{ label: lang === 'roman_urdu' ? '🍽️ Table Floor Plan' : lang === 'ur_script' ? '🍽️ ٹیبل فلور پلان' : 'Floor Tables', tab: 'tables' }],
      };
    }

    // 4. Hotel Rooms Questions
    if (q.includes('room') || q.includes('hotel') || q.includes('کمرہ') || q.includes('ہوٹل') || q.includes('غرف') || q.includes('فندق') || q.includes('kamre') || q.includes('kamra')) {
      let text = '';
      if (lang === 'roman_urdu') {
        text = `🏨 **Hotel Rooms & Guests Report:**\n- Kul Kamre (Total Rooms): **${liveStats.totalRooms}**\n- Book Shuda (Occupied): **${liveStats.occupiedRoomsCount}** (${liveStats.roomOccupancyRate}% occupancy)\n- Khali Kamre (Available): **${liveStats.availableRoomsCount}** tayyar hain nai booking ke liye.\n\nGuest folio charges room service par automatically post hotay hain.`;
      } else if (lang === 'ur_script') {
        text = `🏨 **ہوٹل رومز و گیسٹ رپورٹ:**\n- کل کمرے: **${liveStats.totalRooms}**\n- بک شدہ کمرے (Occupied): **${liveStats.occupiedRoomsCount}** (${liveStats.roomOccupancyRate}% اوکیوپینسی)\n- خالی کمرے (Available): **${liveStats.availableRoomsCount}** برائے نئی بکنگ۔\n\nمہمانوں کے فولیو چارجز روم سروس پر خودکار پوسٹ ہوتے ہیں۔`;
      } else {
        text = `🏨 **Hotel Rooms & Guests:**\n- Total Rooms: **${liveStats.totalRooms}**\n- Occupied: **${liveStats.occupiedRoomsCount}** (${liveStats.roomOccupancyRate}% occupancy)\n- Available: **${liveStats.availableRoomsCount}** vacant rooms ready for check-in.`;
      }

      return {
        text,
        actions: [{ label: lang === 'roman_urdu' ? '🏨 Hotel Rooms Management' : lang === 'ur_script' ? '🏨 ہوٹل روم مینجمنٹ' : 'Hotel Rooms', tab: 'hotel' }],
      };
    }

    // 5. Food dishes & popularity
    if (q.includes('dish') || q.includes('popular') || q.includes('کھانا') || q.includes('مینو') || q.includes('طعام') || q.includes('biki') || q.includes('bikne') || q.includes('fav')) {
      let text = '';
      if (lang === 'roman_urdu') {
        text = `⭐ **Sab Se Zyada Bikne Walay Khaney (Top Popular Dishes):**\n- ${liveStats.topDishesList}\n\nYe dishes customers mein bohot maqbool hain aur behtareen munafa provide kar rahi hain.`;
      } else if (lang === 'ur_script') {
        text = `⭐ **سب سے زیادہ بکنے والے کھانے (Top Popular Dishes):**\n- ${liveStats.topDishesList}\n\nیہ ڈشز کسٹمرز میں سب سے زیادہ مقبول ہیں اور بہترین منافع فراہم کر رہی ہیں۔`;
      } else {
        text = `⭐ **Top Selling Dishes Today:**\n- ${liveStats.topDishesList}\n\nThese items are generating the highest volume & customer demand.`;
      }

      return {
        text,
        actions: [{ label: lang === 'roman_urdu' ? '📋 Menu & POS Kholo' : lang === 'ur_script' ? '📋 مینو و پی او ایس' : 'Menu & POS', tab: 'pos' }],
      };
    }

    // Default intelligent guidance
    let defaultText = '';
    if (lang === 'roman_urdu') {
      defaultText = `Maine aapki request analyze karli hai. **${dataService.getSettings().businessName || 'Hotel & Restaurant'}** ka ERP system 100% online aur active hai.\n\nAap mujhse sales, kitchen orders, tables ya hotel rooms ki live position Roman Urdu, Urdu ya English mein pooch saktay hain!`;
    } else if (lang === 'ur_script') {
      defaultText = `میں نے آپ کے سوال کا تجزیہ کیا ہے۔ **${dataService.getSettings().businessNameUrdu || 'ہوٹل و ریسٹورنٹ'}** کا سسٹم 100% آن لائن اور لائیو ہے۔\n\nآپ مجھ سے روزانہ کی آمدنی، کچن کے لائیو آرڈرز، ٹیبلز یا ہوٹل کے کمروں کی پوزیشن پوچھ سکتے ہیں!`;
    } else {
      defaultText = `I have analyzed your request. Your **${dataService.getSettings().businessName || 'Hotel & Restaurant'}** ERP is fully operational with live telemetry.\n\nYou can ask about today's sales, KDS orders, occupied tables, or available hotel rooms!`;
    }

    return {
      text: defaultText,
      isFallback: true,
      actions: [
        { label: lang === 'roman_urdu' ? '📊 Dashboard' : lang === 'ur_script' ? '📊 ڈیش بورڈ' : 'Dashboard', tab: 'dashboard' },
        { label: lang === 'roman_urdu' ? '🍳 Kitchen KDS' : lang === 'ur_script' ? '🍳 کچن KDS' : 'Kitchen KDS', tab: 'kitchen' },
        { label: lang === 'roman_urdu' ? '🍽️ Tables' : lang === 'ur_script' ? '🍽️ ٹیبلز' : 'Tables', tab: 'tables' },
      ],
    };
  };

  const handleSend = async (customPrompt?: string) => {
    const textToSend = customPrompt || input;
    if (!textToSend || !textToSend.trim() || loading) return;

    if (textToSend === '__OPEN_BULK_ENTRY__') {
      setShowKeySettings(false);
      setShowBulkPasteModal(true);
      return;
    }

    unlockSaasAudio();
    setShowKeySettings(false);
    setShowBulkPasteModal(false);

    const userMsg: Message = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: textToSend.trim(),
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const historySnap = messages.slice(-6).map((m) => ({ role: m.role, text: m.text }));
    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    const localReply = generateBusinessAnswer(textToSend.trim());
    if (localReply.isAgentAction) {
      setStatsTick((t) => t + 1);
    }
    const shouldUseCloud =
      (!localReply.isAgentAction && Boolean((localReply as any).isFallback)) || isNewsOrResearchPrompt(textToSend);

    let finalReply = localReply;
    if (shouldUseCloud) {
      const lm: SaasLanguageMode =
        speechLang === 'en' ? 'en' : speechLang === 'roman_urdu' || speechLang === 'hi' ? 'roman_urdu' : speechLang === 'urdu' ? 'urdu' : 'auto';
      const cloudRes = await askSaasCloudCopilot({
        product: 'restaurant',
        prompt: textToSend.trim(),
        history: historySnap,
        userRole: userRole || 'staff',
        agentPersona,
        languageMode: lm,
        voiceEmotion,
        voiceProfile,
        liveContext: {
          businessName: dataService.getSettings().businessName || 'Hotel & Restaurant',
          todayRevenue: liveStats.todayRevenue,
          todayExpenses: liveStats.todayExpenses,
          netProfit: liveStats.netProfit,
          totalOrders: liveStats.totalOrders,
          pendingKots: liveStats.pendingKots,
          occupiedTables: `${liveStats.occupiedTablesCount}/${liveStats.totalTables}`,
          occupiedRooms: `${liveStats.occupiedRoomsCount}/${liveStats.totalRooms}`,
          topDishes: liveStats.topDishesList,
        },
      });
      if (cloudRes && cloudRes.reply) {
        if (cloudRes.mood) setAiMood(cloudRes.mood);
        let replyText = cloudRes.reply;
        let executedAction = false;
        let actButtons = localReply.actions;
        const act = cloudRes.action;
        const mutating = act && ['add_dish', 'update_dish', 'delete_dish', 'add_expense'].includes(act.type);
        if (mutating && !canMutate) {
          replyText = `${replyText}\n\n⚠️ This action needs an Admin or Manager login — nothing was changed.`;
        }
        const normalizeTabAlias = (rawTab: string) => {
          const map: Record<string, string> = { rooms: 'hotel', room: 'hotel', kds: 'kitchen', menu: 'pos', reports: 'dashboard', report: 'dashboard', riders: 'rider', billing: 'pos' };
          const key = String(rawTab || 'pos').toLowerCase().trim();
          return map[key] || key;
        };
        if (act && typeof act === 'object' && act.type && !(mutating && !canMutate)) {
          if (act.type === 'navigate' && act.tab && onNavigateTab) {
            const targetTab = normalizeTabAlias(String(act.tab));
            onNavigateTab(targetTab);
            executedAction = true;
            actButtons = [{ label: `🚀 Open ${targetTab}`, tab: targetTab }];
          } else if (act.type === 'add_dish' && act.name && Number(String(act.price || '').replace(/[^0-9.]/g, '')) > 0) {
            const p = Number(String(act.price).replace(/[^0-9.]/g, ''));
            const resolvedCatId = dataService.resolveCategoryId(String(act.category || ''), String(act.name));
            dataService.saveMenuItem({
              id: `dish_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              name: String(act.name).trim(),
              nameUrdu: String(act.name).trim(),
              category: resolvedCatId,
              station: act.station || dataService.getDishStation({ category: resolvedCatId, name: String(act.name) }),
              price: p,
              costPrice: 0,
              isAvailable: true,
              portionType: 'single',
              isPopular: true,
            });
            window.dispatchEvent(new CustomEvent('restaurant_menu_updated'));
            setStatsTick((t) => t + 1);
            executedAction = true;
            replyText = `${replyText}\n\n✅ **Menu Updated:** **${String(act.name).trim()}** added at Rs. ${p} (${resolvedCatId}).`;
            actButtons = [{ label: '🍽️ Open Menu & POS', tab: 'pos' }];
          } else if (act.type === 'update_dish' && act.name && act.price) {
            const want = String(act.name).toLowerCase().trim();
            const target = dataService.getMenuItems().find((m) => m.name.toLowerCase().includes(want) || want.includes(m.name.toLowerCase()));
            const p = Number(String(act.price).replace(/[^0-9.]/g, '')) || 0;
            if (target && p > 0) {
              dataService.saveMenuItem({ ...target, price: p, variants: target.variants && target.variants.length === 1 ? target.variants.map(v => ({ ...v, price: p })) : target.variants });
              window.dispatchEvent(new CustomEvent('restaurant_menu_updated'));
              setStatsTick((t) => t + 1);
              executedAction = true;
              replyText = `${replyText}\n\n✅ **Rate Updated:** **${target.name}** price set to Rs. ${p}.`;
              actButtons = [{ label: '🍽️ Open Menu', tab: 'pos' }];
            }
          } else if (act.type === 'delete_dish' && act.name) {
            const want = String(act.name).toLowerCase().trim();
            const target = dataService.getMenuItems().find((m) => m.name.toLowerCase().includes(want) || want.includes(m.name.toLowerCase()));
            if (target) {
              dataService.deleteMenuItem(target.id);
              window.dispatchEvent(new CustomEvent('restaurant_menu_updated'));
              setStatsTick((t) => t + 1);
              executedAction = true;
              replyText = `${replyText}\n\n🗑️ **Dish Removed:** **${target.name}** deleted from menu.`;
              actButtons = [{ label: '🍽️ Open Menu', tab: 'pos' }];
            }
          } else if (act.type === 'add_expense' && act.amount) {
            const amt = Number(String(act.amount).replace(/[^0-9.]/g, '')) || 0;
            if (amt > 0) {
              const now = new Date();
              dataService.saveExpense({
                id: `exp_${Date.now()}`,
                title: String(act.note || 'Kitchen Expense').trim(),
                category: 'miscellaneous',
                amount: amt,
                paymentMethod: 'cash',
                date: now.toISOString().split('T')[0],
                time: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                notes: 'Added via AI Copilot',
                recordedBy: 'AI Copilot',
              });
              setStatsTick((t) => t + 1);
              executedAction = true;
              replyText = `${replyText}\n\n✅ **Expense Saved:** Rs. ${amt} (${String(act.note || 'Kitchen Expense')}).`;
              actButtons = [{ label: '💸 View Expenses', tab: 'expenses' }];
            }
          }
        }
        finalReply = {
          text: replyText,
          speechText: cloudRes.speechText,
          emotionHint: cloudRes.emotionHint,
          mood: cloudRes.mood,
          isAgentAction: executedAction,
          actions: actButtons,
        };
      }
    }

    const aiMsg: Message = {
      id: `a-${Date.now()}`,
      role: 'assistant',
      text: finalReply.text,
      metrics: finalReply.metrics,
      actions: finalReply.actions,
      isAgentAction: finalReply.isAgentAction,
      mood: (finalReply as any).mood,
      emotionHint: (finalReply as any).emotionHint,
      speechText: (finalReply as any).speechText,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages(prev => [...prev, aiMsg]);
    setLoading(false);

    if (ttsEnabled) {
      speakText(aiMsg.speechText || aiMsg.text, aiMsg.emotionHint);
    }
  };

  const handleAction = (tab: string) => {
    const map: Record<string, string> = { rooms: 'hotel', room: 'hotel', kds: 'kitchen', menu: 'pos', reports: 'dashboard', report: 'dashboard', riders: 'rider', billing: 'pos' };
    const cleanTab = map[String(tab || '').toLowerCase()] || tab;
    if (onNavigateTab) {
      onNavigateTab(cleanTab);
      setIsOpen(false);
    }
  };

  // Draggable floating robot button like Shopigo
  const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(() => {
    try {
      const s = localStorage.getItem('hotel_ai_drag_pos');
      return s ? JSON.parse(s) : null;
    } catch {
      return null;
    }
  });
  const curPosRef = useRef<{ x: number; y: number }>(dragPos || { x: 0, y: 0 });
  const dragStartRef = useRef<{ startX: number; startY: number; left: number; top: number; hasMoved: boolean }>({
    startX: 0,
    startY: 0,
    left: 0,
    top: 0,
    hasMoved: false,
  });

  const onDragStart = (e: React.MouseEvent | React.TouchEvent) => {
    const isTouch = 'touches' in e;
    const cx = isTouch ? (e as React.TouchEvent).touches[0].clientX : (e as React.MouseEvent).clientX;
    const cy = isTouch ? (e as React.TouchEvent).touches[0].clientY : (e as React.MouseEvent).clientY;
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    dragStartRef.current = {
      startX: cx,
      startY: cy,
      left: rect.left,
      top: rect.top,
      hasMoved: false,
    };

    const onMove = (me: MouseEvent | TouchEvent) => {
      const isMoveTouch = 'touches' in me;
      const mx = isMoveTouch ? (me as TouchEvent).touches[0].clientX : (me as MouseEvent).clientX;
      const my = isMoveTouch ? (me as TouchEvent).touches[0].clientY : (me as MouseEvent).clientY;
      const dx = mx - dragStartRef.current.startX;
      const dy = my - dragStartRef.current.startY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
        dragStartRef.current.hasMoved = true;
        const newX = Math.max(12, Math.min(window.innerWidth - 64, dragStartRef.current.left + dx));
        const newY = Math.max(12, Math.min(window.innerHeight - 64, dragStartRef.current.top + dy));
        curPosRef.current = { x: newX, y: newY };
        setDragPos({ x: newX, y: newY });
      }
    };

    const onEnd = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onEnd);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      if (dragStartRef.current.hasMoved) {
        try {
          localStorage.setItem('hotel_ai_drag_pos', JSON.stringify(curPosRef.current));
        } catch {}
      }
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onEnd);
    window.addEventListener('touchmove', onMove);
    window.addEventListener('touchend', onEnd);
  };

  return (
    <>
      {/* Universal Floating Draggable Robot AI Launcher (Matching Shopigo) */}
      <div
        style={dragPos ? { position: 'fixed', left: `${dragPos.x}px`, top: `${dragPos.y}px`, zIndex: 40 } : undefined}
        className={`z-40 select-none touch-none ${!dragPos ? 'fixed bottom-[calc(9.25rem+env(safe-area-inset-bottom))] end-4 sm:end-5 lg:bottom-6' : ''}`}
      >
        <button
          type="button"
          onMouseDown={onDragStart}
          onTouchStart={onDragStart}
          onClick={(e) => {
            if (dragStartRef.current.hasMoved) {
              e.preventDefault();
              e.stopPropagation();
              return;
            }
            setIsOpen((prev) => !prev);
          }}
          className={`relative w-12 h-12 rounded-full text-white shadow-2xl border-2 transition-transform duration-200 hover:scale-110 active:scale-95 cursor-grab active:cursor-grabbing flex items-center justify-center backdrop-blur-md ${
            isOpen
              ? 'bg-amber-500 border-amber-300 ring-4 ring-amber-400/40 shadow-amber-500/50'
              : 'bg-gradient-to-tr from-amber-600 via-orange-600 to-amber-500 border-white/40 shadow-amber-500/40'
          }`}
          title={isUrdu ? 'ہوٹل و ریسٹورنٹ AI روبوٹ (ڈریگ کر کے کہیں بھی لے جائیں / کلک کریں)' : 'Smart AI Copilot (Drag to reposition / Click to open)'}
          aria-label="AI Assistant"
        >
          <span className="relative flex items-center justify-center" aria-hidden="true">
            <Sparkles className="w-6 h-6 text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.35)]" />
            <span className="absolute -bottom-1 -start-1 h-2 w-2 rounded-full bg-emerald-300 ring-2 ring-amber-500/50" />
          </span>
          <span className="flex h-2.5 w-2.5 absolute top-0 end-0">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500 border border-white" />
          </span>
        </button>
      </div>

      {/* AI Assistant Modal Popup or Drawer */}
      {isOpen && (
        <>
          {/* Mobile backdrop */}
          <div
            onClick={() => setIsOpen(false)}
            className={`fixed inset-0 z-40 bg-black/60 backdrop-blur-xs transition-opacity duration-200 ${
              displayMode === 'popup' ? 'md:bg-transparent md:pointer-events-none' : 'pointer-events-auto'
            }`}
          />

          {/* Assistant Window Container */}
          <div
            className={`preserve-dark fixed z-40 bg-stone-900/98 border border-amber-500/35 text-white flex flex-col shadow-2xl transition-all duration-300 pointer-events-auto ${
              displayMode === 'popup'
                ? 'bottom-[calc(10.5rem+env(safe-area-inset-bottom))] end-4 sm:end-5 lg:bottom-24 w-[430px] max-w-[calc(100vw-2rem)] h-[620px] max-h-[calc(100dvh-13rem)] lg:max-h-[calc(100dvh-8rem)] rounded-3xl shadow-amber-500/10 backdrop-blur-md animate-in zoom-in-95 duration-200 overflow-hidden'
                : 'inset-y-0 end-0 w-full max-w-lg sm:max-w-xl border-s border-stone-800 animate-in slide-in-from-right duration-200'
            }`}
          >
            {/* Header */}
            <header className="px-4 py-3.5 border-b border-stone-800 bg-stone-950/90 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-amber-500 via-orange-500 to-amber-300 text-black flex items-center justify-center shadow-md shadow-amber-500/20 shrink-0">
                  <Sparkles className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <h3 className="text-sm font-black tracking-tight text-white truncate">
                      {isUrdu ? 'ہوٹل و ریسٹورنٹ AI کوپائلٹ' : 'Hospitality AI Business Copilot'}
                    </h3>
                    <span className="px-1.5 py-0.5 rounded text-[11px] font-black uppercase font-mono bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 shrink-0">
                      Cloud AI · {aiMood}
                    </span>
                  </div>
                  <span className="text-[10px] text-stone-400 font-mono block truncate">
                    Enterprise Engine • KDS, Tables, Rooms
                  </span>
                </div>
              </div>

              {/* Controls */}
              <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const nextP = agentPersona === 'female' ? 'male' : 'female';
                    setAgentPersona(nextP);
                    saveAgentPersonaLocal('restaurant', nextP);
                    void saveSaasAiSettings('restaurant', { preferences: { agentPersona: nextP } });
                  }}
                  className="px-2 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 text-amber-300 border border-stone-700 text-[10px] font-bold transition cursor-pointer"
                  title="Switch Agent Voice Persona: MIRA (Female) / APEX (Male)"
                >
                  {agentPersona === 'male' ? '👨 APEX' : '👩 MIRA'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowKeySettings(!showKeySettings)}
                  className={`p-1.5 rounded-lg border text-xs transition cursor-pointer ${
                    showKeySettings
                      ? 'bg-amber-500/25 border-amber-400 text-amber-300'
                      : 'bg-stone-800 hover:bg-stone-700 text-stone-400 hover:text-white border-stone-700'
                  }`}
                  title="AI API Keys & Cloud Brain Settings"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => {
                    const order: ('auto' | 'roman_urdu' | 'en' | 'urdu' | 'hi' | 'ar')[] = ['auto', 'roman_urdu', 'en', 'urdu', 'hi', 'ar'];
                    const next = order[(order.indexOf(speechLang) + 1) % order.length];
                    setSpeechLang(next);
                    const lm: SaasLanguageMode = next === 'en' ? 'en' : next === 'roman_urdu' || next === 'hi' ? 'roman_urdu' : next === 'urdu' ? 'urdu' : 'auto';
                    saveLanguageModeLocal('restaurant', lm);
                    void saveSaasAiSettings('restaurant', { preferences: { languageMode: lm } });
                  }}
                  className="px-2 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 hover:text-white border border-stone-700 text-[10px] font-mono font-bold transition cursor-pointer"
                  title="Language & Voice Mode: Auto / Roman Urdu / English / Urdu / Hindi / Arabic"
                >
                  🎙️ {speechLang === 'auto' ? 'Auto' : speechLang === 'roman_urdu' ? 'Roman' : speechLang === 'urdu' ? 'اردو' : speechLang === 'hi' ? 'हिंदी' : speechLang === 'ar' ? 'عربي' : 'EN'}
                </button>
                <button
                  onClick={() => setDisplayMode(displayMode === 'popup' ? 'drawer' : 'popup')}
                  className="hidden md:inline-flex p-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-400 hover:text-white border border-stone-700 text-xs transition cursor-pointer"
                  title={displayMode === 'popup' ? 'Expand to Side Drawer' : 'Dock to Corner Popup'}
                >
                  {displayMode === 'popup' ? <Maximize2 className="h-3.5 w-3.5" /> : <Minimize2 className="h-3.5 w-3.5" />}
                </button>
                <button
                  onClick={() => {
                    const nextS = !ttsEnabled;
                    setTtsEnabled(nextS);
                    if (nextS) {
                      speakText(
                        agentPersona === 'male'
                          ? '[warm, confident] Restaurant voice active hai! Main APEX hoon.'
                          : '[warm, delighted] Restaurant voice active hai! Main MIRA hoon.',
                        'delighted',
                        true
                      );
                    } else {
                      stopSaasNeuralVoice();
                    }
                  }}
                  className={`p-1.5 rounded-lg border transition text-xs cursor-pointer ${
                    ttsEnabled
                      ? 'bg-amber-500/20 border-amber-500/40 text-amber-400'
                      : 'bg-stone-800 border-stone-700 text-stone-400 hover:text-white'
                  }`}
                  title={ttsEnabled ? 'Voice Reading On' : 'Voice Reading Muted'}
                >
                  {ttsEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                </button>
                <button
                  onClick={() => setIsOpen(false)}
                  className="p-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-400 hover:text-white border border-stone-700 text-xs transition cursor-pointer"
                  title="Close (Esc)"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </header>

            {/* Cloud AI Key Panel — Admin only */}
            {showKeySettings && isAdmin && (
              <CloudAiKeyPanel
                product="restaurant"
                isUrdu={isUrdu}
                onClose={() => setShowKeySettings(false)}
                onSaved={(saved) => {
                  if (saved.preferences?.agentPersona) setAgentPersona(saved.preferences.agentPersona);
                  if (saved.preferences?.languageMode) setSpeechLang(saved.preferences.languageMode);
                  if (saved.preferences?.voiceEmotion) setVoiceEmotion(saved.preferences.voiceEmotion);
                  if (saved.preferences?.voiceProfile !== undefined) setVoiceProfile(saved.preferences.voiceProfile || '');
                }}
              />
            )}

            {/* Quick Live Telemetry Strip & Suggested Prompts (Hidden while Settings open so panel never squashes chat) */}
            {!showKeySettings && (
              <>
                <div className="grid grid-cols-3 gap-2 p-2.5 bg-stone-950/60 border-b border-stone-800 text-xs shrink-0 font-mono">
                  <div className="bg-stone-900/90 p-2 rounded-xl border border-stone-800 text-center">
                    <span className="text-[10px] text-stone-400 block font-bold uppercase truncate">
                      {isUrdu ? 'آج کی سیل' : 'Today Sales'}
                    </span>
                    <span className="text-xs font-black text-emerald-400 truncate block">
                      {formatMoney(liveStats.todayRevenue, settings)}
                    </span>
                  </div>
                  <div className="bg-stone-900/90 p-2 rounded-xl border border-stone-800 text-center">
                    <span className="text-[10px] text-stone-400 block font-bold uppercase truncate">
                      {isUrdu ? 'کچن KOT' : 'Kitchen KDS'}
                    </span>
                    <span className="text-xs font-black text-amber-400 truncate block">
                      {liveStats.pendingKots} {isUrdu ? 'آرڈرز' : 'Active'}
                    </span>
                  </div>
                  <div className="bg-stone-900/90 p-2 rounded-xl border border-stone-800 text-center">
                    <span className="text-[10px] text-stone-400 block font-bold uppercase truncate">
                      {isUrdu ? 'ٹیبلز اوکیوپینسی' : 'Occupancy'}
                    </span>
                    <span className="text-xs font-black text-cyan-400 truncate block">
                      {liveStats.tableOccupancyRate}% ({liveStats.occupiedTablesCount} Tables)
                    </span>
                  </div>
                </div>
              </>
            )}

            {/* Bulk Dishes / Menu Paste Modal */}
            {showBulkPasteModal && (
              <div className="p-3.5 bg-stone-900 border-b border-stone-800 text-xs space-y-2.5 animate-in slide-in-from-top duration-200">
                <div className="flex items-center justify-between font-bold text-white">
                  <span className="flex items-center gap-1.5 text-amber-400">
                    <ClipboardList className="w-4 h-4" />
                    {isUrdu ? '📋 مینو و ڈشز لسٹ خودکار درج کریں (AI Bulk Menu Entry)' : '📋 Paste Dishes Menu List for Autonomous AI Entry'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowBulkPasteModal(false)}
                    className="text-stone-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <p className="text-[11px] text-stone-400">
                  {isUrdu
                    ? 'کھانے کا نام، قیمت اور کیٹیگری لکھیں یا کاپی پیسٹ کریں۔ AI خود تمام ڈشز کو ڈیٹا بیس میں محفوظ کر دے گا:'
                    : 'Enter or paste dishes (Name, Price, Category). AI will autonomously commit all to the live menu & POS:'}
                </p>

                <textarea
                  rows={4}
                  value={bulkPasteInput}
                  onChange={(e) => setBulkPasteInput(e.target.value)}
                  placeholder={`Chicken Karahi Full, price 1800, category Karahi\nMutton Karahi Full, price 3200, category Karahi\nChicken Tikka, price 350, category BBQ\nSeekh Kabab, price 300, category BBQ\nSpecial Chicken Biryani, price 450, category Rice`}
                  className="w-full p-2 text-xs rounded-xl bg-stone-950 border border-stone-700 font-mono text-white focus:outline-none focus:border-amber-500"
                />

                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setBulkPasteInput(`Chicken Karahi Full, price 1800, category Karahi\nMutton Karahi Full, price 3200, category Karahi\nChicken Tikka, price 350, category BBQ\nSeekh Kabab, price 300, category BBQ\nSpecial Chicken Biryani, price 450, category Rice`);
                    }}
                    className="text-[10px] text-amber-400 hover:underline cursor-pointer"
                  >
                    {isUrdu ? 'نمونہ لسٹ بھریں (Load Sample)' : 'Load Sample List'}
                  </button>

                  <button
                    type="button"
                    disabled={!bulkPasteInput.trim()}
                    onClick={() => {
                      const toSend = bulkPasteInput;
                      setShowBulkPasteModal(false);
                      setBulkPasteInput('');
                      handleSend(toSend);
                    }}
                    className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 disabled:opacity-40 text-black font-black text-xs flex items-center gap-1.5 shadow-md shadow-amber-500/20 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {isUrdu ? '⚡ اب مینو میں شامل کریں' : '⚡ Add to Menu via AI'}
                  </button>
                </div>
              </div>
            )}

            {/* Suggested Prompts Chips */}
            {!showKeySettings && (
            <div className="flex items-center gap-1.5 p-2 overflow-x-auto border-b border-stone-800 bg-stone-900/60 custom-scrollbar shrink-0">
              {[
                { labelUr: '📋 ڈشز لسٹ انٹری (Bulk AI Entry)', labelEn: '📋 Bulk Dishes Entry', q: '__OPEN_BULK_ENTRY__' },
                { labelUr: '📰 آج کی خبریں و بریفنگ', labelEn: '📰 Live News & Briefing', q: 'Aaj ki Pakistan aur Business news sunao' },
                { labelUr: '➕ چکن کڑاہی شامل کرو', labelEn: '➕ Add Chicken Karahi', q: 'Add dish: Chicken Karahi Full, price 1800, category Karahi' },
                { labelUr: '✏️ چکن کڑاہی ریٹ 2000 کرو', labelEn: '✏️ Update Karahi Price', q: 'Chicken Karahi ka rate 2000 kardo' },
                { labelUr: '🍳 کچن KDS پینڈنگ آرڈرز', labelEn: '🍳 Pending KDS Orders', q: 'kitchen KDS mein kitnay orders pending ya cooking hain?' },
                { labelUr: '🍽️ خالی و بک ٹیبلز', labelEn: '🍽️ Table Occupancy', q: 'restaurant tables ki occupancy rate aur khali tables kitnay hain?' },
                { labelUr: '🏨 ہوٹل رومز و گیسٹ', labelEn: '🏨 Hotel Rooms Status', q: 'hotel rooms kitnay occupied hain aur kitnay available hain?' },
                { labelUr: '💰 آج کی سیل و منافع', labelEn: '💰 Today Sales & Profit', q: 'aaj ki total sale, expenses aur net profit kitna hai?' },
              ].map((chip, idx) => (
                <button
                  key={idx}
                  onClick={() => handleSend(chip.q)}
                  disabled={loading}
                  className="px-2.5 py-1 rounded-full bg-stone-800 hover:bg-stone-700 text-stone-300 hover:text-white border border-stone-700 text-[11px] font-bold whitespace-nowrap transition cursor-pointer shrink-0"
                >
                  {isUrdu ? chip.labelUr : chip.labelEn}
                </button>
              ))}
            </div>
            )}

            {/* Messages Area */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3.5 custom-scrollbar">
              {messages.map(m => {
                const isUser = m.role === 'user';
                return (
                  <div key={m.id} className={`flex gap-2.5 ${isUser ? 'justify-end' : 'justify-start'}`}>
                    {!isUser && (
                      <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-amber-500 via-orange-500 to-amber-300 text-black flex items-center justify-center font-bold text-xs shrink-0 shadow">
                        ⚡
                      </div>
                    )}

                    <div
                      className={`max-w-[85%] rounded-2xl px-4 py-3 text-xs leading-relaxed space-y-2 shadow-sm ${
                        isUser
                          ? 'bg-gradient-to-r from-amber-600 to-orange-600 text-white rounded-br-xs'
                          : 'bg-stone-800/90 text-stone-200 border border-stone-700/80 rounded-bl-xs'
                      }`}
                    >
                      {m.isAgentAction && (
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 mb-2 rounded-lg text-[10px] font-black uppercase tracking-wider bg-amber-500/15 text-amber-300 border border-amber-500/30">
                          <Sparkles className="w-3.5 h-3.5 text-amber-400 animate-pulse" />
                          <span>{isUrdu ? '⚡ AI خودکار مینو و ڈیٹا بیس کارروائی' : '⚡ AI Autonomous Action Executed'}</span>
                        </div>
                      )}

                      <div className="whitespace-pre-wrap selection:bg-amber-500 selection:text-black">
                        {m.text}
                      </div>

                      {/* Metrics Pill Grid if provided */}
                      {Array.isArray(m.metrics) && m.metrics.length > 0 && (
                        <div className="grid grid-cols-3 gap-1.5 pt-1.5 border-t border-white/10 font-mono">
                          {m.metrics.map((met, idx) => (
                            <div key={idx} className="p-1.5 rounded-lg bg-stone-900 border border-stone-700 text-center">
                              <span className="text-[11px] text-stone-400 block">{met.label}</span>
                              <span className={`text-[11px] font-bold ${met.color || 'text-white'}`}>{met.value}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Interactive Navigation Action Chips */}
                      {Array.isArray(m.actions) && m.actions.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1.5 border-t border-white/10">
                          {m.actions.map((act, idx) => (
                            <button
                              key={idx}
                              onClick={() => handleAction(act.tab)}
                              className="px-2.5 py-1 rounded-lg bg-stone-700 hover:bg-stone-600 text-[11px] font-bold text-amber-300 border border-amber-500/30 transition flex items-center gap-1 cursor-pointer"
                            >
                              <span>{act.label}</span>
                              <ArrowRight className="h-3 w-3" />
                            </button>
                          ))}
                        </div>
                      )}

                      <div className="flex items-center justify-between text-[10px] text-stone-400 pt-1">
                        <span>{m.time}</span>
                        {!isUser && (
                          <button
                            onClick={() => speakText(m.text)}
                            className="hover:text-white p-0.5 rounded cursor-pointer"
                            title="Read Aloud"
                          >
                            🔊
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}

              {loading && (
                <div className="flex gap-2.5 items-center text-xs text-stone-400 animate-pulse">
                  <div className="w-8 h-8 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center text-xs">
                    ⚡
                  </div>
                  <span>{isUrdu ? 'AI اسسٹنٹ لائیو ڈیٹا چیک کر رہا ہے...' : 'AI Copilot is processing live ERP data...'}</span>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            {/* Input Bar */}
            <footer className="p-3 border-t border-stone-800 bg-stone-950/95 space-y-2 shrink-0">
              {isListening && (
                <div className="flex items-center justify-between bg-rose-500/20 border border-rose-500/40 rounded-xl px-3 py-1.5 text-xs text-rose-300 font-bold animate-pulse">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-rose-500" />
                    <span>{isUrdu ? 'سن رہا ہوں... بولیں' : 'Listening... Speak now'}</span>
                  </div>
                  <button onClick={toggleVoice} className="text-xs text-rose-400 hover:text-white cursor-pointer">
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              <form
                onSubmit={e => {
                  e.preventDefault();
                  handleSend();
                }}
                className="flex items-center gap-2"
              >
                <button
                  type="button"
                  onClick={toggleVoice}
                  className={`w-10 h-10 rounded-xl flex items-center justify-center text-base border transition shrink-0 cursor-pointer ${
                    isListening
                      ? 'bg-rose-500 text-white border-rose-400 shadow-lg shadow-rose-500/30 animate-pulse'
                      : 'bg-stone-800 hover:bg-stone-700 text-stone-300 hover:text-white border-stone-700'
                  }`}
                  title={isUrdu ? 'مائیکروفون پر بولیں' : 'Voice Input (Speak)'}
                >
                  <Mic className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={() => setShowBulkPasteModal(true)}
                  className="w-10 h-10 rounded-xl flex items-center justify-center bg-stone-800 hover:bg-amber-500/20 text-stone-300 hover:text-amber-400 border border-stone-700 transition shrink-0 cursor-pointer"
                  title={isUrdu ? 'مینو لسٹ پیسٹ کریں (بلک انٹری)' : 'Paste Menu List (Bulk Add)'}
                >
                  <ClipboardList className="h-4 w-4" />
                </button>

                <input
                  type="text"
                  value={input}
                  onChange={e => setInput(e.target.value)}
                  placeholder={
                    isUrdu
                      ? 'پوچھیں: آج کی سیل، کچن KDS، ٹیبلز یا ہوٹل رومز...'
                      : 'Ask anything: sales, KDS orders, tables, hotel rooms...'
                  }
                  className="flex-1 bg-stone-800 border border-stone-700 focus:border-amber-500 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-stone-500 focus:outline-none transition"
                />

                <button
                  type="submit"
                  disabled={loading || !input.trim()}
                  className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 via-orange-500 to-amber-400 hover:from-amber-400 hover:to-orange-400 disabled:opacity-40 text-black font-black text-xs transition shadow-md shadow-amber-500/20 shrink-0 cursor-pointer"
                >
                  {isUrdu ? 'ارسال' : 'Send'}
                </button>
              </form>
            </footer>
          </div>
        </>
      )}
    </>
  );
};
