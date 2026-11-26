import React, { useState, useRef, useEffect } from 'react';
import {
  ArrowUp,
  Plus,
  ShieldCheck,
  ShieldAlert,
  PhoneCall,
  PhoneOff,
  Sun,
  Moon,
  AlertCircle,
  Navigation,
  FileText,
  BadgeCheck,
  MapPin,
  Clock,
  Globe,
  Mic,
  MicOff,
  Menu,
  X,
  LogOut,
  CheckCircle2,
  CreditCard,
  BriefcaseMedical,
  ImagePlus,
  ArrowLeft,
} from 'lucide-react';
import { UbuntuTrailLogo } from './UbuntuTrailLogo';
import {
  CaseStage,
  ChatMessage,
  CountryInfo,
  IncidentCase,
  IncidentCategory,
  SafePoint,
  SupportedLanguage,
  UserAccount,
} from '../types/safety';
import { SAFE_POINTS } from '../data/capeTownSafetyData';
import { LANGUAGE_OPTIONS, UI_TRANSLATIONS } from '../data/i18n';
import { DeterrentModal } from './DeterrentModal';
import { DossierModal } from './DossierModal';
import { OfficerPinModal } from './OfficerPinModal';

interface SafetyChatWorkspaceProps {
  user: UserAccount;
  authToken: string;
  countryInfo: CountryInfo;
  cases: IncidentCase[];
  onCreateCase: (payload: {
    category: IncidentCategory;
    location: string;
    summary: string;
    stolenItems: string;
    urgency: string;
  }) => IncidentCase;
  onActivateCaution: (caseId: string) => void;
  onCorroborateCase: (caseId: string, badgeId: string, gpsSummary: string, note: string) => void;
  onAttachCas: (caseId: string, casNumber: string) => void;
  onUpdateLanguage: (lang: SupportedLanguage) => void;
  onBackToWelcome: () => void;
  onSignOut: () => void;
  isDark: boolean;
  onToggleTheme: () => void;
}

const STAGES: CaseStage[] = ['Logged', 'Caution Active', 'Officer-Corroborated', 'Resolved'];

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export const SafetyChatWorkspace: React.FC<SafetyChatWorkspaceProps> = ({
  user,
  authToken,
  countryInfo,
  cases,
  onCreateCase,
  onActivateCaution,
  onCorroborateCase,
  onAttachCas,
  onUpdateLanguage,
  onBackToWelcome,
  onSignOut,
  isDark,
  onToggleTheme,
}) => {
  const t = UI_TRANSLATIONS[user.language];
  const currentLangOption =
    LANGUAGE_OPTIONS.find((l) => l.code === user.language) ?? LANGUAGE_OPTIONS[0];

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [plusMenuOpen, setPlusMenuOpen] = useState(false);

  // Voice dictation & image upload state
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingImage, setPendingImage] = useState<{
    previewUrl: string;
    base64Data: string;
    mimeType: string;
    fileName: string;
  } | null>(null);

  // Excuse call state
  const [excuseCallActive, setExcuseCallActive] = useState(false);
  const audioCtxRef = useRef<AudioContext | null>(null);

  // On-demand modals triggered from chat actions
  const [deterrentOpen, setDeterrentOpen] = useState(false);
  const [dossierCaseId, setDossierCaseId] = useState<string | null>(null);
  const [officerModalCaseId, setOfficerModalCaseId] = useState<string | null>(null);
  const [nearestSafePoint, setNearestSafePoint] = useState<{
    point: SafePoint;
    distanceLabel: string;
  } | null>(null);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isTyping]);

  const handleNewChat = () => {
    setMessages([]);
    setInputText('');
    setChatError(null);
    setPlusMenuOpen(false);
    setSidebarOpen(false);
  };

  const handleLanguageChange = (newLang: SupportedLanguage) => {
    onUpdateLanguage(newLang);
    if (messages.length > 0) {
      const nextT = UI_TRANSLATIONS[newLang];
      setMessages((prev) => [
        ...prev,
        {
          id: `lang-${Date.now()}`,
          role: 'assistant',
          text: nextT.greeting(user.firstName, countryInfo.label),
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          intent: 'general_safety',
        },
      ]);
    }
  };

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setChatError('Please choose an image file (PNG, JPG, or WEBP).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setChatError('Image must be smaller than 5 MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      if (commaIdx !== -1) {
        setPendingImage({
          previewUrl: result,
          base64Data: result.slice(commaIdx + 1),
          mimeType: file.type,
          fileName: file.name,
        });
        setChatError(null);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const sendMessageToAssistant = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    const imageToSend = pendingImage;
    if ((!trimmed && !imageToSend) || isTyping) return;

    setChatError(null);
    setPlusMenuOpen(false);
    setSidebarOpen(false);

    const displayMessage = trimmed || 'Uploaded photo for safety review';
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: displayMessage,
      imageUrl: imageToSend?.previewUrl,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const updatedHistory = [...messages, userMsg];
    setMessages(updatedHistory);
    setInputText('');
    setPendingImage(null);
    setIsTyping(true);

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          message: displayMessage,
          language: currentLangOption.label,
          image: imageToSend
            ? {
                data: imageToSend.base64Data,
                mimeType: imageToSend.mimeType,
              }
            : undefined,
          user: {
            firstName: user.firstName,
            role: user.role,
            country: countryInfo.label,
            consulateName: countryInfo.consulateName,
            consulatePhone: countryInfo.consulatePhone,
            consulateLocation: countryInfo.consulateLocation,
          },
          cases: cases.map((c) => ({
            id: c.id,
            category: c.category,
            location: c.location,
            stage: c.stage,
            summary: c.summary,
            createdAt: c.createdAt,
            sapsCasNumber: c.sapsCasNumber,
          })),
          history: updatedHistory.slice(-10).map((m) => ({
            role: m.role,
            text: m.text,
          })),
        }),
      });

      const data = await response.json();
      if (response.status === 401) {
        onSignOut();
        return;
      }
      if (!response.ok) {
        throw new Error(data.error || 'Unable to reach the safety assistant.');
      }

      let linkedCaseId: string | undefined = data.referencedCaseId || undefined;
      if (data.shouldCreateCase && data.incidentDraft) {
        const draft = data.incidentDraft;
        const created = onCreateCase({
          category: (draft.category as IncidentCategory) || 'Robbery',
          location: draft.location || 'Cape Town',
          summary: draft.summary || trimmed,
          stolenItems: draft.stolenItems || 'To be confirmed',
          urgency: draft.urgency || 'Post-incident recovery',
        });
        linkedCaseId = created.id;
      }

      const intent = data.detectedIntent || 'general_safety';
      const assistantMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: data.reply,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        linkedCaseId,
        intent,
        showSafeTools: intent === 'feel_unsafe' || intent === 'card_or_impersonation',
        showAfterIncidentChecklist:
          intent === 'after_incident_steps' || Boolean(data.shouldCreateCase),
      };

      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to reach the safety assistant.';
      setChatError(msg);
    } finally {
      setIsTyping(false);
    }
  };

  const handleFindNearestSafePoint = () => {
    setPlusMenuOpen(false);
    setSidebarOpen(false);

    const appendSafePointMessage = (pt: SafePoint, distanceLabel: string, gpsSource: string) => {
      setNearestSafePoint({ point: pt, distanceLabel });
      setMessages((prev) => [
        ...prev,
        {
          id: `gps-${Date.now()}`,
          role: 'assistant',
          text: `${gpsSource}\n\nNearest verified safe point: ${pt.name} (${distanceLabel})\nAddress: ${pt.address}\nHours: ${pt.hours}\nGuidance: ${pt.guidance}`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          intent: 'feel_unsafe',
          showSafeTools: true,
        },
      ]);
    };

    if (!navigator.geolocation) {
      appendSafePointMessage(
        SAFE_POINTS[1],
        'City Bowl reference point',
        'Browser location is unavailable—here is the central City Bowl safe point:'
      );
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        let closest = SAFE_POINTS[0];
        let minMeters = Infinity;
        for (const pt of SAFE_POINTS) {
          const dist = haversineMeters(latitude, longitude, pt.lat, pt.lng);
          if (dist < minMeters) {
            minMeters = dist;
            closest = pt;
          }
        }
        const distanceLabel =
          minMeters < 1000
            ? `Approx. ${Math.round(minMeters)}m away`
            : `Approx. ${(minMeters / 1000).toFixed(1)} km away`;
        appendSafePointMessage(
          closest,
          distanceLabel,
          `GPS location checked (${latitude.toFixed(4)}, ${longitude.toFixed(4)}).`
        );
      },
      () => {
        appendSafePointMessage(
          SAFE_POINTS[1],
          'City Bowl patrol point',
          'Location access was declined—showing the nearest City Bowl CCID patrol point:'
        );
      },
      { timeout: 6000 }
    );
  };

  const stopExcuseCall = () => {
    setExcuseCallActive(false);
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  };

  const startExcuseCall = () => {
    setExcuseCallActive(true);
    setPlusMenuOpen(false);
    try {
      const AudioContextClass =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioContextClass) {
        const ctx = new AudioContextClass();
        audioCtxRef.current = ctx;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(440, ctx.currentTime);
        gain.gain.setValueAtTime(0.08, ctx.currentTime);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        setTimeout(() => {
          try {
            osc.stop();
          } catch {
            // ignore
          }
        }, 700);
      }
    } catch {
      // ignore audio context errors
    }

    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(
        `Hi ${user.firstName}, your hotel concierge and verified transfer driver are waiting right outside the main entrance for you now. Please step inside the lobby.`
      );
      utterance.rate = 0.96;
      setTimeout(() => {
        window.speechSynthesis.speak(utterance);
      }, 750);
    }
  };

  const toggleVoiceInput = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
    };

    const SpeechRecognitionClass = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRecognitionClass) {
      setChatError('Voice dictation is not supported in this browser. Please type your message.');
      return;
    }

    const recognition = new SpeechRecognitionClass();
    recognition.lang = user.language === 'zh' ? 'zh-CN' : user.language;
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript;
      if (transcript) {
        setInputText((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    recognition.onerror = () => setIsListening(false);
    recognition.onend = () => setIsListening(false);
    recognitionRef.current = recognition;
    setIsListening(true);
    recognition.start();
  };

  const handleOfficerCorroborate = (caseId: string, badgeId: string, note: string) => {
    onCorroborateCase(caseId, badgeId, '-33.9209, 18.4202 (Verified safe point)', note);
    setMessages((prev) => [
      ...prev,
      {
        id: `ccid-${Date.now()}`,
        role: 'assistant',
        text: `Case ${caseId} has been upgraded to Officer-Corroborated (Badge ${badgeId}). A structured digital docket has been prepared (simulated)—note that this does not claim police or CCID units were automatically dispatched.`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        linkedCaseId: caseId,
        intent: 'case_update',
      },
    ]);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessageToAssistant(inputText);
    }
  };

  const sidebarTopics = [
    {
      label: t.quickReplies.reportRobbery,
      prompt: t.quickPrompts.reportRobbery,
      icon: ShieldAlert,
    },
    {
      label: t.quickReplies.afterIncident,
      prompt: t.quickPrompts.afterIncident,
      icon: BriefcaseMedical,
    },
    {
      label: 'Passport or phone stolen',
      prompt: `My phone or passport was stolen in Cape Town. What should I do next and how do I reach my ${countryInfo.label} consulate?`,
      icon: FileText,
    },
    {
      label: t.quickReplies.feelUnsafe,
      prompt: t.quickPrompts.feelUnsafe,
      icon: Navigation,
    },
    {
      label: t.quickReplies.caseUpdate,
      prompt: t.quickPrompts.caseUpdate,
      icon: Clock,
    },
    {
      label: t.quickReplies.cardOrImpersonation,
      prompt: t.quickPrompts.cardOrImpersonation,
      icon: CreditCard,
    },
  ];

  const activeDossierCase = cases.find((c) => c.id === dossierCaseId) ?? null;

  const composerCard = (
    <div className="w-full max-w-2xl mx-auto rounded-2xl bg-[#fdfbf7] dark:bg-[#0d2039] border border-[#0b1f3a]/14 dark:border-white/15 shadow-sm p-3.5 sm:p-4 relative">
      {plusMenuOpen && (
        <div className="absolute bottom-full left-0 mb-2 w-64 rounded-2xl bg-[#fdfbf7] dark:bg-[#0d2039] border border-[#0b1f3a]/15 dark:border-white/15 shadow-xl p-2 space-y-1 z-30">
          <button
            type="button"
            onClick={handleFindNearestSafePoint}
            className="w-full text-left px-3 py-2 rounded-xl text-xs font-medium hover:bg-[#0b1f3a]/6 dark:hover:bg-white/10 flex items-center gap-2 cursor-pointer"
          >
            <MapPin className="w-3.5 h-3.5 text-[#8a610a] dark:text-[#f2b632]" />
            <span>{t.findNearestSafePoint}</span>
          </button>
          <button
            type="button"
            onClick={startExcuseCall}
            className="w-full text-left px-3 py-2 rounded-xl text-xs font-medium hover:bg-[#0b1f3a]/6 dark:hover:bg-white/10 flex items-center gap-2 cursor-pointer"
          >
            <PhoneCall className="w-3.5 h-3.5 text-[#8a610a] dark:text-[#f2b632]" />
            <span>{t.excuseCallLabel}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setPlusMenuOpen(false);
              setDeterrentOpen(true);
            }}
            className="w-full text-left px-3 py-2 rounded-xl text-xs font-medium hover:bg-[#0b1f3a]/6 dark:hover:bg-white/10 flex items-center gap-2 cursor-pointer"
          >
            <ShieldAlert className="w-3.5 h-3.5 text-[#8a610a] dark:text-[#f2b632]" />
            <span>{t.deterrentLabel}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setPlusMenuOpen(false);
              setOfficerModalCaseId(cases[0]?.id ?? 'CT-201');
            }}
            className="w-full text-left px-3 py-2 rounded-xl text-xs font-medium hover:bg-[#0b1f3a]/6 dark:hover:bg-white/10 flex items-center gap-2 cursor-pointer"
          >
            <BadgeCheck className="w-3.5 h-3.5 text-[#8a610a] dark:text-[#f2b632]" />
            <span>CCID Officer Sign-off (PIN)</span>
          </button>
        </div>
      )}

      {/* Pending Photo Preview inside Composer */}
      {pendingImage && (
        <div className="mb-3 flex items-center gap-3 p-2 rounded-xl bg-[#f3eee4] dark:bg-[#071324] border border-[#0b1f3a]/12 dark:border-white/12">
          <img
            src={pendingImage.previewUrl}
            alt="Selected upload preview"
            className="w-12 h-12 rounded-lg object-cover shrink-0"
          />
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold truncate">{pendingImage.fileName}</p>
            <p className="text-[11px] text-[#0b1f3a]/60 dark:text-[#f5f1e8]/60">
              Ready to analyze with your message
            </p>
          </div>
          <button
            type="button"
            onClick={() => setPendingImage(null)}
            className="min-h-[32px] min-w-[32px] rounded-lg flex items-center justify-center hover:bg-[#0b1f3a]/10 dark:hover:bg-white/10 cursor-pointer"
            aria-label="Remove selected photo"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileSelected}
        className="sr-only"
        aria-label="Upload a photo"
      />

      <label htmlFor="ubuntutrail-composer" className="sr-only">
        Ask UbuntuTrail
      </label>
      <textarea
        ref={textareaRef}
        id="ubuntutrail-composer"
        rows={messages.length === 0 ? 2 : 1}
        value={inputText}
        onChange={(e) => setInputText(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder={t.inputPlaceholder}
        className="w-full resize-none bg-transparent text-sm sm:text-[15px] text-[#0b1f3a] dark:text-[#f5f1e8] placeholder:text-[#0b1f3a]/45 dark:placeholder:text-[#f5f1e8]/45 focus:outline-none leading-relaxed"
      />

      <div className="mt-3 pt-2.5 border-t border-[#0b1f3a]/8 dark:border-white/10 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPlusMenuOpen((v) => !v)}
            className="w-9 h-9 rounded-xl border border-[#0b1f3a]/12 dark:border-white/15 flex items-center justify-center text-[#0b1f3a]/75 dark:text-[#f5f1e8]/80 hover:bg-[#0b1f3a]/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
            aria-label="Quick safety actions"
          >
            <Plus className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="h-9 px-2.5 rounded-xl border border-[#0b1f3a]/12 dark:border-white/15 inline-flex items-center gap-1.5 text-xs font-medium text-[#0b1f3a]/80 dark:text-[#f5f1e8]/85 hover:bg-[#0b1f3a]/5 dark:hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap"
            aria-label="Upload picture"
          >
            <ImagePlus className="w-4 h-4 text-[#8a610a] dark:text-[#f2b632]" />
            <span className="hidden sm:inline">Upload photo</span>
          </button>

          <div className="inline-flex items-center gap-1.5 px-2.5 h-9 rounded-xl bg-[#0b1f3a]/8 dark:bg-[#f2b632]/15 text-[#0b1f3a] dark:text-[#f2b632]">
            <Globe className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <label htmlFor="composer-lang" className="sr-only">
              Select language
            </label>
            <select
              id="composer-lang"
              value={user.language}
              onChange={(e) => handleLanguageChange(e.target.value as SupportedLanguage)}
              className="bg-transparent text-xs font-semibold focus:outline-none cursor-pointer pr-1"
            >
              {LANGUAGE_OPTIONS.map((lang) => (
                <option
                  key={lang.code}
                  value={lang.code}
                  className="bg-[#fdfbf7] dark:bg-[#0d2039] text-[#0b1f3a] dark:text-[#f5f1e8]"
                >
                  {lang.nativeLabel}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleVoiceInput}
            className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
              isListening
                ? 'bg-[#0b1f3a] text-[#f2b632] ring-2 ring-[#f2b632]'
                : 'text-[#0b1f3a]/65 dark:text-[#f5f1e8]/70 hover:bg-[#0b1f3a]/5 dark:hover:bg-white/10'
            }`}
            aria-label={isListening ? 'Stop voice dictation' : 'Start voice dictation'}
          >
            {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>

          <button
            type="button"
            disabled={isTyping || (!inputText.trim() && !pendingImage)}
            onClick={() => sendMessageToAssistant(inputText)}
            className="w-9 h-9 rounded-xl bg-[#f2b632] text-[#0b1f3a] flex items-center justify-center hover:bg-[#f5c451] transition-colors disabled:opacity-40 cursor-pointer"
            aria-label={t.send}
          >
            <ArrowUp className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="h-[100dvh] flex bg-[#f7f3eb] text-[#0b1f3a] dark:bg-[#071324] dark:text-[#f5f1e8] overflow-hidden">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#071324]/60 backdrop-blur-xs lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* LEFT SIDEBAR (Matches reference layout) */}
      <aside
        aria-label="Safety topics and navigation"
        className={`fixed inset-y-0 left-0 z-50 w-72 bg-[#f1ece1] dark:bg-[#0b1f3a] border-r border-[#0b1f3a]/10 dark:border-white/10 flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand Block */}
        <div className="p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <UbuntuTrailLogo size="md" />
            <div className="min-w-0">
              <p className="font-display text-base font-bold leading-tight truncate">UbuntuTrail</p>
              <p className="text-xs text-[#0b1f3a]/65 dark:text-[#f5f1e8]/65 truncate">
                Tourist safety &amp; response
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center cursor-pointer"
            aria-label="Close sidebar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* + New Chat Button */}
        <div className="px-4 pb-4">
          <button
            type="button"
            onClick={handleNewChat}
            className="w-full min-h-[44px] px-4 rounded-xl bg-[#0b1f3a] text-[#f5f1e8] dark:bg-[#f2b632] dark:text-[#0b1f3a] font-semibold text-sm flex items-center justify-center gap-2 hover:opacity-92 transition-opacity cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>New chat</span>
          </button>
        </div>

        {/* ASK ABOUT Topic List */}
        <div className="flex-1 overflow-y-auto px-3 py-2 space-y-1">
          <p className="px-3 pb-1.5 text-[11px] font-semibold tracking-wider text-[#0b1f3a]/55 dark:text-[#f5f1e8]/55 uppercase">
            Ask about
          </p>
          {sidebarTopics.map((topic) => {
            const Icon = topic.icon;
            return (
              <button
                key={topic.label}
                type="button"
                disabled={isTyping}
                onClick={() => sendMessageToAssistant(topic.prompt)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl text-left text-sm font-medium text-[#0b1f3a]/85 dark:text-[#f5f1e8]/85 hover:bg-[#0b1f3a]/6 dark:hover:bg-white/10 transition-colors flex items-center gap-3 cursor-pointer disabled:opacity-50"
              >
                <Icon className="w-4 h-4 text-[#8a610a] dark:text-[#f2b632] shrink-0" aria-hidden="true" />
                <span className="truncate">{topic.label}</span>
              </button>
            );
          })}

          {/* Active Cases Quick Access */}
          <div className="pt-4 mt-3 border-t border-[#0b1f3a]/10 dark:border-white/10">
            <p className="px-3 pb-1.5 text-[11px] font-semibold tracking-wider text-[#0b1f3a]/55 dark:text-[#f5f1e8]/55 uppercase">
              Recent cases
            </p>
            {cases.slice(0, 3).map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setDossierCaseId(c.id)}
                className="w-full px-3 py-2 rounded-xl text-left hover:bg-[#0b1f3a]/6 dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono-tabular font-semibold text-[#8a610a] dark:text-[#f2b632]">
                    {c.id}
                  </span>
                  <span className="text-[11px] text-[#0b1f3a]/65 dark:text-[#f5f1e8]/65 truncate">
                    {c.stage}
                  </span>
                </div>
                <p className="text-xs text-[#0b1f3a]/80 dark:text-[#f5f1e8]/80 truncate mt-0.5">
                  {c.category} · {c.location}
                </p>
              </button>
            ))}
          </div>
        </div>

        {/* Bottom Capability Summary & Sign Out */}
        <div className="p-4 border-t border-[#0b1f3a]/10 dark:border-white/10 space-y-3">
          <div className="space-y-2 text-xs text-[#0b1f3a]/75 dark:text-[#f5f1e8]/75">
            <p className="flex items-center gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#8a610a] dark:text-[#f2b632] shrink-0" aria-hidden="true" />
              <span>4-stage post-incident tracking</span>
            </p>
            <p className="flex items-center gap-2">
              <FileText className="w-3.5 h-3.5 text-[#8a610a] dark:text-[#f2b632] shrink-0" aria-hidden="true" />
              <span>SAPS CAS &amp; Consulate dossier</span>
            </p>
            <p className="flex items-center gap-2">
              <Globe className="w-3.5 h-3.5 text-[#8a610a] dark:text-[#f2b632] shrink-0" aria-hidden="true" />
              <span>Replies in 8+ visitor languages</span>
            </p>
          </div>

          <div className="pt-2 border-t border-[#0b1f3a]/10 dark:border-white/10 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-semibold truncate">{user.firstName}</p>
              <p className="text-[11px] text-[#0b1f3a]/60 dark:text-[#f5f1e8]/60 truncate">
                {countryInfo.label} · {user.role}
              </p>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="min-h-[36px] px-2.5 rounded-lg border border-[#0b1f3a]/15 dark:border-white/15 text-xs font-semibold inline-flex items-center gap-1 hover:bg-[#0b1f3a]/5 dark:hover:bg-white/10 cursor-pointer shrink-0"
              aria-label="Sign out"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      </aside>

      {/* MAIN CHAT CANVAS */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Minimal Top Strip with Back to Welcome + Visible Brand Name */}
        <header className="shrink-0 h-14 px-4 sm:px-6 flex items-center justify-between gap-4 border-b border-[#0b1f3a]/8 dark:border-white/8">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden min-h-[40px] min-w-[40px] rounded-xl border border-[#0b1f3a]/15 dark:border-white/15 flex items-center justify-center cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onBackToWelcome}
              className="min-h-[38px] px-3 rounded-xl border border-[#0b1f3a]/15 dark:border-white/15 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#0b1f3a]/5 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Welcome</span>
            </button>

            <span className="font-display text-base font-bold text-[#0b1f3a] dark:text-white whitespace-nowrap lg:hidden">
              UbuntuTrail
            </span>

            <span className="hidden sm:inline text-xs sm:text-sm font-medium text-[#0b1f3a]/70 dark:text-[#f5f1e8]/70 truncate">
              Hello {user.firstName} · {countryInfo.label}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleTheme}
              className="min-h-[38px] px-3 rounded-xl border border-[#0b1f3a]/15 dark:border-white/15 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[#0b1f3a]/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {isDark ? <Sun className="w-3.5 h-3.5 text-[#f2b632]" /> : <Moon className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{isDark ? 'Light' : 'Dark'}</span>
            </button>

            <button
              type="button"
              onClick={onSignOut}
              className="hidden sm:inline-flex min-h-[38px] px-3.5 rounded-xl border border-[#0b1f3a]/15 dark:border-white/15 text-xs font-semibold items-center gap-1.5 hover:bg-[#0b1f3a]/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              Sign out
            </button>
          </div>
        </header>

        {/* Active Excuse Call Banner */}
        {excuseCallActive && (
          <div
            role="region"
            aria-label="Simulated hotel excuse call"
            className="shrink-0 bg-[#0b1f3a] text-white border-b border-[#f2b632] px-4 sm:px-6 py-2.5 flex items-center justify-between gap-4"
          >
            <div className="flex items-center gap-2.5">
              <PhoneCall className="w-4 h-4 text-[#f2b632] shrink-0" aria-hidden="true" />
              <p className="text-xs sm:text-sm">
                <span className="font-semibold">Incoming Call · Hotel Concierge:</span> “Your transfer driver is waiting right outside.”
              </p>
            </div>
            <button
              type="button"
              onClick={stopExcuseCall}
              className="min-h-[36px] px-3.5 rounded-lg bg-[#f2b632] text-[#0b1f3a] text-xs font-semibold inline-flex items-center gap-1 hover:bg-[#f5c451] cursor-pointer shrink-0"
            >
              <PhoneOff className="w-3.5 h-3.5" />
              <span>End call</span>
            </button>
          </div>
        )}

        {/* EMPTY WELCOME STATE vs CONVERSATION THREAD */}
        {messages.length === 0 ? (
          <main className="flex-1 overflow-y-auto px-4 sm:px-8 flex flex-col items-center justify-center py-8">
            <div className="w-full max-w-2xl text-center space-y-6">
              <UbuntuTrailLogo size="lg" className="mx-auto" />

              <div className="space-y-2">
                <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-balance">
                  How can UbuntuTrail help you today?
                </h1>
                <p className="text-sm sm:text-base text-[#0b1f3a]/70 dark:text-[#f5f1e8]/70">
                  Report robbery or theft, follow closed-loop case updates, or reach a verified Cape Town safe point
                </p>
              </div>

              {chatError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-[#b91c1c]/10 dark:bg-[#b91c1c]/25 border border-[#b91c1c]/30 text-[#991b1b] dark:text-[#fecaca] text-xs flex items-start gap-2 text-left"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{chatError}</span>
                </div>
              )}

              {composerCard}

              {/* Centered Topic Buttons Below Composer (matching reference) */}
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                {sidebarTopics.map((topic) => {
                  const Icon = topic.icon;
                  return (
                    <button
                      key={topic.label}
                      type="button"
                      disabled={isTyping}
                      onClick={() => sendMessageToAssistant(topic.prompt)}
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-[#fdfbf7] dark:bg-[#0d2039] border border-[#0b1f3a]/12 dark:border-white/15 text-xs sm:text-sm font-medium text-[#0b1f3a] dark:text-[#f5f1e8] hover:border-[#f2b632] transition-colors inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                    >
                      <Icon className="w-3.5 h-3.5 text-[#8a610a] dark:text-[#f2b632]" aria-hidden="true" />
                      <span>{topic.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </main>
        ) : (
          <main className="flex-1 min-h-0 flex flex-col">
            <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6">
              <div className="max-w-3xl mx-auto space-y-5">
                {messages.map((msg) => {
                  const linkedCase = msg.linkedCaseId
                    ? cases.find((c) => c.id === msg.linkedCaseId)
                    : undefined;

                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[90%] sm:max-w-[80%] rounded-2xl px-4 py-3.5 text-sm sm:text-[15px] leading-relaxed whitespace-pre-line ${
                          msg.role === 'user'
                            ? 'bg-[#0b1f3a] text-[#f5f1e8] dark:bg-[#f2b632] dark:text-[#0b1f3a]'
                            : 'bg-[#fdfbf7] dark:bg-[#0d2039] text-[#0b1f3a] dark:text-[#f5f1e8] border border-[#0b1f3a]/12 dark:border-white/12'
                        }`}
                      >
                        {msg.imageUrl && (
                          <img
                            src={msg.imageUrl}
                            alt="Uploaded incident or safety photo"
                            className="mb-2.5 max-h-56 w-auto rounded-xl object-cover border border-white/20"
                          />
                        )}
                        <p>{msg.text}</p>

                        {/* Inline 4-Stage Case Tracker */}
                        {linkedCase && (
                          <div className="mt-3 pt-3 border-t border-[#0b1f3a]/15 dark:border-white/15 space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                              <span className="font-mono-tabular font-semibold text-[#8a610a] dark:text-[#f2b632]">
                                {linkedCase.id} · {linkedCase.category}
                              </span>
                              <span className="font-semibold">{linkedCase.location}</span>
                            </div>

                            <div className="grid grid-cols-4 gap-1.5">
                              {STAGES.map((st, idx) => {
                                const currentIdx = STAGES.indexOf(linkedCase.stage);
                                const active = idx <= currentIdx;
                                return (
                                  <div key={st}>
                                    <div
                                      className={`h-1.5 rounded-full mb-1 ${
                                        active ? 'bg-[#f2b632]' : 'bg-[#0b1f3a]/15 dark:bg-white/15'
                                      }`}
                                    />
                                    <p
                                      className={`text-[10px] leading-tight ${
                                        idx === currentIdx
                                          ? 'font-semibold'
                                          : 'text-[#0b1f3a]/65 dark:text-[#f5f1e8]/65'
                                      }`}
                                    >
                                      {st}
                                    </p>
                                  </div>
                                );
                              })}
                            </div>

                            {linkedCase.docket && (
                              <p className="text-[11px] font-mono-tabular text-[#8a610a] dark:text-[#f2b632]">
                                {linkedCase.docket.docketRef} · Badge {linkedCase.docket.badgeId} · {linkedCase.docket.simulationNotice}
                              </p>
                            )}

                            <div className="flex flex-wrap gap-2 pt-0.5">
                              <button
                                type="button"
                                onClick={() => setDossierCaseId(linkedCase.id)}
                                className="min-h-[36px] px-3 rounded-xl bg-[#0b1f3a] text-white dark:bg-[#f2b632] dark:text-[#0b1f3a] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <FileText className="w-3.5 h-3.5" />
                                <span>Insurance &amp; Consulate Dossier</span>
                              </button>
                              {linkedCase.stage === 'Logged' && (
                                <button
                                  type="button"
                                  onClick={() => onActivateCaution(linkedCase.id)}
                                  className="min-h-[36px] px-3 rounded-xl border border-[#0b1f3a]/20 dark:border-white/20 text-xs font-semibold cursor-pointer"
                                >
                                  Activate caution
                                </button>
                              )}
                              {(linkedCase.stage === 'Logged' || linkedCase.stage === 'Caution Active') && (
                                <button
                                  type="button"
                                  onClick={() => setOfficerModalCaseId(linkedCase.id)}
                                  className="min-h-[36px] px-3 rounded-xl border border-[#0b1f3a]/20 dark:border-white/20 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <BadgeCheck className="w-3.5 h-3.5" />
                                  <span>Officer sign-off (PIN)</span>
                                </button>
                              )}
                            </div>
                          </div>
                        )}

                        {/* Inline Post-Incident Checklist */}
                        {msg.showAfterIncidentChecklist && (
                          <div className="mt-3 pt-3 border-t border-[#0b1f3a]/15 dark:border-white/15 space-y-2 text-xs">
                            <p className="font-semibold text-[#8a610a] dark:text-[#f2b632]">
                              {t.afterReportTitle}
                            </p>
                            <ol className="list-decimal pl-4 space-y-1">
                              {t.afterReportSteps.map((step, i) => (
                                <li key={i}>{step}</li>
                              ))}
                            </ol>
                            <p className="pt-1 text-[#0b1f3a]/85 dark:text-[#f5f1e8]/85">
                              <span className="font-semibold">{countryInfo.consulateName}:</span>{' '}
                              <span className="font-mono-tabular">{countryInfo.consulatePhone}</span>
                            </p>
                          </div>
                        )}

                        {/* Inline Safety Tools */}
                        {msg.showSafeTools && (
                          <div className="mt-3 pt-3 border-t border-[#0b1f3a]/15 dark:border-white/15 flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={handleFindNearestSafePoint}
                              className="min-h-[38px] px-3 rounded-xl bg-[#f2b632] text-[#0b1f3a] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Navigation className="w-3.5 h-3.5" />
                              <span>{t.findNearestSafePoint}</span>
                            </button>
                            <button
                              type="button"
                              onClick={startExcuseCall}
                              className="min-h-[38px] px-3 rounded-xl bg-[#0b1f3a] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <PhoneCall className="w-3.5 h-3.5" />
                              <span>{t.excuseCallLabel}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeterrentOpen(true)}
                              className="min-h-[38px] px-3 rounded-xl border border-[#0b1f3a]/25 dark:border-white/25 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <ShieldAlert className="w-3.5 h-3.5" />
                              <span>{t.deterrentLabel}</span>
                            </button>
                          </div>
                        )}
                      </div>
                      <span className="font-mono-tabular text-[11px] text-[#0b1f3a]/50 dark:text-[#f5f1e8]/50 mt-1 px-1">
                        {msg.timestamp}
                      </span>
                    </div>
                  );
                })}

                {isTyping && (
                  <div className="flex items-start">
                    <div className="rounded-2xl px-4 py-3 bg-[#fdfbf7] dark:bg-[#0d2039] border border-[#0b1f3a]/12 dark:border-white/12 text-xs text-[#0b1f3a]/75 dark:text-[#f5f1e8]/75">
                      {t.thinking}
                    </div>
                  </div>
                )}

                {chatError && (
                  <div
                    role="alert"
                    className="p-3 rounded-xl bg-[#b91c1c]/10 dark:bg-[#b91c1c]/25 border border-[#b91c1c]/30 text-[#991b1b] dark:text-[#fecaca] text-xs flex items-start gap-2"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{chatError}</span>
                  </div>
                )}

                <div ref={chatEndRef} />
              </div>
            </div>

            {/* Bottom Pinned Composer */}
            <div className="shrink-0 px-4 sm:px-8 pb-4 pt-2">
              {composerCard}
            </div>
          </main>
        )}
      </div>

      {/* On-Demand Modals */}
      <DeterrentModal
        isOpen={deterrentOpen}
        onClose={() => setDeterrentOpen(false)}
        activeLocation={nearestSafePoint?.point.name ?? 'Cape Town CBD / Airport Corridor'}
        latestCaseId={cases[0]?.id}
      />

      <DossierModal
        incidentCase={activeDossierCase}
        countryInfo={countryInfo}
        onClose={() => setDossierCaseId(null)}
        onAttachCas={onAttachCas}
      />

      <OfficerPinModal
        isOpen={Boolean(officerModalCaseId)}
        authToken={authToken}
        cases={cases}
        initialCaseId={officerModalCaseId ?? undefined}
        onClose={() => setOfficerModalCaseId(null)}
        onCorroborate={handleOfficerCorroborate}
      />
    </div>
  );
};
