import React, { useEffect, useState } from 'react';
import { KeyRound, CheckCircle2, X, Loader2, Eye, EyeOff } from 'lucide-react';
import {
  SaasProductType,
  SaasLanguageMode,
  SaasVoiceEmotion,
  SaasAiSettingsPayload,
  fetchSaasAiSettings,
  saveSaasAiSettings,
  testSaasAiKey,
  speakSaasNeuralVoice,
  saveAgentPersonaLocal,
  getSavedAgentPersona,
  getSavedLanguageMode,
  saveLanguageModeLocal,
  getSavedVoiceEmotion,
  saveVoiceEmotionLocal,
  getSavedVoiceProfile,
  saveVoiceProfileLocal,
  unlockSaasAudio,
} from '../../services/saasAiClient';

interface CloudAiKeyPanelProps {
  product: SaasProductType;
  isUrdu?: boolean;
  onClose: () => void;
  onSaved?: (settings: SaasAiSettingsPayload) => void;
}

const PROVIDERS = [
  { id: 'gemini', label: 'Google Gemini (Free Key)', defaultModel: 'gemini-2.5-flash', portal: 'https://aistudio.google.com/app/apikey' },
  { id: 'groq', label: 'Groq Ultra-Fast (Free Tier)', defaultModel: 'llama-3.3-70b-versatile', portal: 'https://console.groq.com/keys' },
  { id: 'openai', label: 'OpenAI (GPT-4o-mini)', defaultModel: 'gpt-4o-mini', portal: 'https://platform.openai.com/api-keys' },
  { id: 'openrouter', label: 'OpenRouter (100+ Free & Paid)', defaultModel: 'openrouter/free', portal: 'https://openrouter.ai/keys' },
  { id: 'anthropic', label: 'Anthropic Claude', defaultModel: 'claude-3-5-sonnet-latest', portal: 'https://console.anthropic.com/' },
];

export const CloudAiKeyPanel: React.FC<CloudAiKeyPanelProps> = ({ product, isUrdu = false, onClose, onSaved }) => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [provider, setProvider] = useState('gemini');
  const [model, setModel] = useState('gemini-2.5-flash');
  const [apiKey, setApiKey] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [showTavilyKey, setShowTavilyKey] = useState(false);
  const [tavilyKey, setTavilyKey] = useState('');
  const [gnewsKey, setGnewsKey] = useState('');
  const [newsRegion, setNewsRegion] = useState('PK');
  const [personaTone, setPersonaTone] = useState('warm');
  const [agentPersona, setAgentPersona] = useState<'female' | 'male'>(() => getSavedAgentPersona(product));
  const [languageMode, setLanguageMode] = useState<SaasLanguageMode>(() => getSavedLanguageMode(product));
  const [voiceEmotion, setVoiceEmotion] = useState<SaasVoiceEmotion>(() => getSavedVoiceEmotion(product));
  const [voiceProfile, setVoiceProfile] = useState<string>(() => getSavedVoiceProfile(product));
  const [serverData, setServerData] = useState<SaasAiSettingsPayload | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let mounted = true;
    (async () => {
      const s = await fetchSaasAiSettings(product);
      if (mounted && s) {
        setServerData(s);
        setProvider(s.activeProvider || 'gemini');
        setModel(s.activeModel || 'gemini-2.5-flash');
        setNewsRegion(s.preferences?.newsRegion || 'PK');
        setPersonaTone(s.preferences?.personaTone || 'warm');
        if (s.preferences?.agentPersona) {
          setAgentPersona(s.preferences.agentPersona);
          saveAgentPersonaLocal(product, s.preferences.agentPersona);
        }
        if (s.preferences?.languageMode) {
          setLanguageMode(s.preferences.languageMode);
          saveLanguageModeLocal(product, s.preferences.languageMode);
        }
        if (s.preferences?.voiceEmotion) {
          setVoiceEmotion(s.preferences.voiceEmotion);
          saveVoiceEmotionLocal(product, s.preferences.voiceEmotion);
        }
        if (s.preferences?.voiceProfile !== undefined) {
          setVoiceProfile(s.preferences.voiceProfile || '');
          saveVoiceProfileLocal(product, s.preferences.voiceProfile || '');
        }
      }
      if (mounted) setLoading(false);
    })();
    return () => {
      mounted = false;
    };
  }, [product]);

  const currentProvMeta = PROVIDERS.find((p) => p.id === provider) || PROVIDERS[0];
  const savedProvInfo = serverData?.providers?.[provider];

  const handleProviderChange = (nextProv: string) => {
    setProvider(nextProv);
    const meta = PROVIDERS.find((p) => p.id === nextProv);
    const existingModel = serverData?.providers?.[nextProv]?.model;
    setModel(existingModel || meta?.defaultModel || '');
    setApiKey('');
    setStatusMsg(null);
  };

  const handleTest = async () => {
    setTesting(true);
    setStatusMsg(null);
    const res = await testSaasAiKey(product, provider, apiKey, model);
    setTesting(false);
    setStatusMsg(
      res.ok
        ? { ok: true, text: `✓ Connected (${res.model}, ${res.latencyMs}ms)` }
        : { ok: false, text: res.error || 'Key verification failed' }
    );
  };

  const handleSave = async () => {
    setSaving(true);
    setStatusMsg(null);
    const res = await saveSaasAiSettings(product, {
      provider,
      model,
      apiKey,
      tavily_api_key: tavilyKey,
      gnews_api_key: gnewsKey,
      preferences: { newsRegion, personaTone, agentPersona, languageMode, voiceEmotion, voiceProfile },
    });
    saveAgentPersonaLocal(product, agentPersona);
    saveLanguageModeLocal(product, languageMode);
    saveVoiceEmotionLocal(product, voiceEmotion);
    saveVoiceProfileLocal(product, voiceProfile);
    setSaving(false);
    if (res.ok && res.settings) {
      setServerData(res.settings);
      setApiKey('');
      setTavilyKey('');
      setGnewsKey('');
      setStatusMsg({ ok: true, text: isUrdu ? '✓ API Keys محفوظ ہو گئیں!' : '✓ Cloud AI Keys & Settings saved!' });
      onSaved?.(res.settings);
    } else {
      setStatusMsg({ ok: false, text: res.error || 'Save failed' });
    }
  };

  return (
    <div className="p-3.5 bg-slate-900 text-slate-100 border-b border-slate-700 text-xs space-y-2.5 max-h-[340px] overflow-y-auto shrink-0">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 font-bold text-emerald-400">
          <KeyRound className="w-4 h-4" />
          <span>{isUrdu ? '🔑 یوزر API Keys اور کلاؤڈ AI برین' : '🔑 User API Keys & Cloud AI Brain'}</span>
        </div>
        <button type="button" onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer">
          <X className="w-4 h-4" />
        </button>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-slate-400 py-2">
          <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading portal AI config...
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] text-slate-400 font-bold mb-1">Agent Voice Persona</label>
              <select
                value={agentPersona}
                onChange={(e) => {
                  const v = e.target.value === 'male' ? 'male' : 'female';
                  setAgentPersona(v);
                  saveAgentPersonaLocal(product, v);
                }}
                className="w-full p-1.5 rounded-lg bg-slate-800 border border-slate-700 text-white text-[11px]"
              >
                <option value="female">👩 MIRA — Female (Warm & Expressive)</option>
                <option value="male">👨 APEX — Male (Calm & Confident)</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] text-slate-400 font-bold mb-1">Voice Preview (MBA-Jinn Neural)</label>
              <button
                type="button"
                onClick={() => {
                  unlockSaasAudio();
                  const sampleText =
                    languageMode === 'en'
                      ? agentPersona === 'male'
                        ? '[warm, confident] Hello! I am APEX, ready to manage your portal clearly.'
                        : '[romantic, soft] Hello! I am MIRA, right here with you and ready to help warmly.'
                      : agentPersona === 'male'
                        ? '[warm, confident] Assalam o Alaikum! Main APEX hoon, aap ka smart assistant ab bilkul tayyar hai.'
                        : '[romantic, soft] Assalam o Alaikum! Main MIRA hoon, aap ke saath naram aur pyari awaz mein tayyar hoon.';
                  void speakSaasNeuralVoice({
                    product,
                    persona: agentPersona,
                    emotion: voiceEmotion,
                    voiceProfile,
                    languageMode,
                    text: sampleText,
                  });
                }}
                className="w-full p-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-[11px] cursor-pointer"
              >
                🔊 Test {agentPersona === 'male' ? 'APEX' : 'MIRA'} ({voiceEmotion})
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            <div>
              <label className="block text-[10px] text-slate-400 font-bold mb-1">Language Mode</label>
              <select
                value={languageMode}
                onChange={(e) => {
                  const lm = e.target.value as SaasLanguageMode;
                  setLanguageMode(lm);
                  saveLanguageModeLocal(product, lm);
                }}
                className="w-full p-1.5 rounded-lg bg-slate-800 border border-slate-700 text-white text-[10px]"
              >
                <option value="auto">Auto</option>
                <option value="roman_urdu">Roman Urdu</option>
                <option value="en">English Only</option>
                <option value="urdu">اردو (Urdu)</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] text-slate-400 font-bold mb-1">Emotional Style</label>
              <select
                value={voiceEmotion}
                onChange={(e) => {
                  const em = e.target.value as SaasVoiceEmotion;
                  setVoiceEmotion(em);
                  saveVoiceEmotionLocal(product, em);
                }}
                className="w-full p-1.5 rounded-lg bg-slate-800 border border-slate-700 text-white text-[10px]"
              >
                <option value="warm">Warm &amp; Caring</option>
                <option value="romantic">Romantic &amp; Soft</option>
                <option value="delighted">Delighted &amp; Sweet</option>
                <option value="clear">Clear Executive</option>
                <option value="excited">Bright &amp; Excited</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] text-slate-400 font-bold mb-1">Voice Profile</label>
              <select
                value={voiceProfile}
                onChange={(e) => {
                  setVoiceProfile(e.target.value);
                  saveVoiceProfileLocal(product, e.target.value);
                }}
                className="w-full p-1.5 rounded-lg bg-slate-800 border border-slate-700 text-white text-[10px]"
              >
                <option value="">Auto ({agentPersona === 'male' ? 'Charon/Orus' : 'Aoede/Leda'})</option>
                <option value="Aoede">Aoede · Female Expressive</option>
                <option value="Leda">Leda · Female Romantic/Soft</option>
                <option value="Kore">Kore · Female Executive</option>
                <option value="Charon">Charon · Male Deep/Calm</option>
                <option value="Orus">Orus · Male Gentle</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] text-slate-400 font-bold mb-1">AI Provider</label>
              <select
                value={provider}
                onChange={(e) => handleProviderChange(e.target.value)}
                className="w-full p-1.5 rounded-lg bg-slate-800 border border-slate-700 text-white text-[11px]"
              >
                {PROVIDERS.map((p) => (
                  <option key={p.id} value={p.id}>{p.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] text-slate-400 font-bold mb-1">Model Name</label>
              <input
                type="text"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="w-full p-1.5 rounded-lg bg-slate-800 border border-slate-700 text-white text-[11px]"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[10px] text-slate-400 font-bold">
                {provider.toUpperCase()} API Key{' '}
                {savedProvInfo?.configured && (
                  <span className="text-emerald-400 ml-1">✓ Saved ({savedProvInfo.masked})</span>
                )}
              </label>
              <a href={currentProvMeta.portal} target="_blank" rel="noreferrer" className="text-[10px] text-cyan-400 hover:underline">
                Get Free Key ↗
              </a>
            </div>
            <div className="relative">
              <input
                type={showApiKey ? 'text' : 'password'}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={savedProvInfo?.configured ? `Leave blank to keep (${savedProvInfo.masked})` : `Paste ${provider.toUpperCase()} API Key...`}
                className="w-full p-1.5 pe-9 rounded-lg bg-slate-800 border border-slate-700 text-white text-[11px]"
                autoComplete="off"
                spellCheck={false}
              />
              <button type="button" onClick={() => setShowApiKey(!showApiKey)} aria-label={showApiKey ? 'Hide API key' : 'Show API key'} className="absolute inset-y-0 end-0 pe-2.5 flex items-center text-slate-400 hover:text-white transition-colors cursor-pointer">
                {showApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] text-slate-400 font-bold mb-1">
                Tavily Search Key {serverData?.integrations?.tavily_api_key?.configured ? <span className="text-emerald-400">✓</span> : '(Optional)'}
              </label>
              <div className="relative">
                <input
                  type={showTavilyKey ? 'text' : 'password'}
                  value={tavilyKey}
                  onChange={(e) => setTavilyKey(e.target.value)}
                  placeholder={serverData?.integrations?.tavily_api_key?.masked || 'tvly-...'}
                  className="w-full p-1.5 pe-9 rounded-lg bg-slate-800 border border-slate-700 text-white text-[11px]"
                  autoComplete="off"
                  spellCheck={false}
                />
                <button type="button" onClick={() => setShowTavilyKey(!showTavilyKey)} aria-label={showTavilyKey ? 'Hide Tavily key' : 'Show Tavily key'} className="absolute inset-y-0 end-0 pe-2.5 flex items-center text-slate-400 hover:text-white transition-colors cursor-pointer">
                  {showTavilyKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <div>
              <label className="block text-[10px] text-slate-400 font-bold mb-1">News Region & Tone</label>
              <div className="flex gap-1">
                <select
                  value={newsRegion}
                  onChange={(e) => setNewsRegion(e.target.value)}
                  className="w-1/2 p-1.5 rounded-lg bg-slate-800 border border-slate-700 text-white text-[11px]"
                >
                  <option value="PK">PK</option>
                  <option value="US">US</option>
                  <option value="GB">UK</option>
                  <option value="AE">UAE</option>
                </select>
                <select
                  value={personaTone}
                  onChange={(e) => setPersonaTone(e.target.value)}
                  className="w-1/2 p-1.5 rounded-lg bg-slate-800 border border-slate-700 text-white text-[11px]"
                >
                  <option value="warm">Warm</option>
                  <option value="professional">Pro</option>
                  <option value="concise">Short</option>
                </select>
              </div>
            </div>
          </div>

          {statusMsg && (
            <div className={`text-[11px] font-semibold px-2 py-1 rounded-lg ${statusMsg.ok ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/15 text-rose-300'}`}>
              {statusMsg.text}
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              disabled={testing}
              onClick={handleTest}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 font-bold text-[11px] cursor-pointer"
            >
              {testing ? 'Testing...' : '⚡ Test Key'}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] flex items-center gap-1 cursor-pointer"
            >
              {saving ? <Loader2 className="w-3 h-3 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
              <span>{isUrdu ? 'کیز محفوظ کریں' : 'Save Portal AI Keys'}</span>
            </button>
          </div>
        </>
      )}
    </div>
  );
};
