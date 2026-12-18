import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  type AppLanguage,
  type BackendStrictLanguage,
  SUPPORTED_LANGUAGES,
  type TranslationBundle,
  TRANSLATIONS,
} from './translations';

interface PlayAudioOptions {
  synthesize?: () => Promise<string | null>;
}

interface LanguageContextValue {
  lang: AppLanguage;
  setLang: (next: AppLanguage) => void;
  bilingual: boolean;
  setBilingual: (next: boolean) => void;
  toggleBilingual: () => void;
  t: TranslationBundle;
  speechTag: string;
  backendLang: BackendStrictLanguage;
  speakText: (text: string) => void;
  stopSpeech: () => void;
  activePlaybackId: string | null;
  playAudioOrSpeech: (
    id: string,
    text: string,
    audioUrl?: string | null,
    opts?: PlayAudioOptions,
  ) => Promise<void>;
  stopAllAudio: () => void;
}

const LanguageContext = createContext<LanguageContextValue | undefined>(undefined);

const STORAGE_LANG_KEY = 'matsya_lang';
const STORAGE_BILINGUAL_KEY = 'matsya_bilingual';

function readInitialLang(): AppLanguage {
  const saved = typeof window !== 'undefined' ? window.localStorage.getItem(STORAGE_LANG_KEY) : null;
  if (saved && SUPPORTED_LANGUAGES.some((item) => item.code === saved)) {
    return saved as AppLanguage;
  }
  return 'en';
}

function readInitialBilingual(): boolean {
  const saved =
    typeof window !== 'undefined' ? window.localStorage.getItem(STORAGE_BILINGUAL_KEY) : null;
  return saved === 'true';
}

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<AppLanguage>(readInitialLang);
  const [bilingual, setBilingualState] = useState<boolean>(readInitialBilingual);
  const [activePlaybackId, setActivePlaybackId] = useState<string | null>(null);
  const activePlaybackIdRef = useRef<string | null>(null);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      window.localStorage.setItem(STORAGE_LANG_KEY, lang);
    } catch {
      // Ignore private browsing storage errors
    }
  }, [lang]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_BILINGUAL_KEY, String(bilingual));
    } catch {
      // Ignore private browsing storage errors
    }
  }, [bilingual]);

  const setLang = useCallback((next: AppLanguage) => {
    setLangState(next);
  }, []);

  const setBilingual = useCallback((next: boolean) => {
    setBilingualState(next);
  }, []);

  const toggleBilingual = useCallback(() => {
    setBilingualState((prev) => !prev);
  }, []);

  const meta = useMemo(
    () => SUPPORTED_LANGUAGES.find((item) => item.code === lang) ?? SUPPORTED_LANGUAGES[0],
    [lang],
  );

  const stopAllAudio = useCallback(() => {
    activePlaybackIdRef.current = null;
    setActivePlaybackId(null);
    if (activeAudioRef.current) {
      try {
        activeAudioRef.current.onended = null;
        activeAudioRef.current.onerror = null;
        activeAudioRef.current.pause();
        activeAudioRef.current.currentTime = 0;
      } catch {
        // Ignore media reset errors
      }
      activeAudioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  useEffect(() => () => stopAllAudio(), [stopAllAudio]);

  const speakText = useCallback(
    (text: string) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text.trim()) {
        return;
      }
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = meta.speechTag;
      utterance.rate = 0.92;
      window.speechSynthesis.speak(utterance);
    },
    [meta.speechTag],
  );

  const stopSpeech = useCallback(() => {
    stopAllAudio();
  }, [stopAllAudio]);

  const playAudioOrSpeech = useCallback(
    async (
      id: string,
      text: string,
      audioUrl?: string | null,
      opts?: PlayAudioOptions,
    ): Promise<void> => {
      if (activePlaybackIdRef.current === id) {
        stopAllAudio();
        return;
      }

      stopAllAudio();
      activePlaybackIdRef.current = id;
      setActivePlaybackId(id);

      let resolvedUrl = audioUrl || null;
      if (!resolvedUrl && opts?.synthesize) {
        try {
          resolvedUrl = await opts.synthesize();
        } catch {
          resolvedUrl = null;
        }
      }

      // User pressed Stop or triggered another playback while TTS was synthesizing
      if (activePlaybackIdRef.current !== id) {
        return;
      }

      const startBrowserSpeech = () => {
        if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text.trim()) {
          if (activePlaybackIdRef.current === id) {
            stopAllAudio();
          }
          return;
        }
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = meta.speechTag;
        utterance.rate = 0.92;
        utterance.onend = () => {
          if (activePlaybackIdRef.current === id) {
            stopAllAudio();
          }
        };
        utterance.onerror = () => {
          if (activePlaybackIdRef.current === id) {
            stopAllAudio();
          }
        };
        window.speechSynthesis.speak(utterance);
      };

      if (resolvedUrl) {
        try {
          const audio = new Audio(resolvedUrl);
          activeAudioRef.current = audio;
          audio.onended = () => {
            if (activePlaybackIdRef.current === id) {
              stopAllAudio();
            }
          };
          audio.onerror = () => {
            if (activePlaybackIdRef.current === id) {
              activeAudioRef.current = null;
              startBrowserSpeech();
            }
          };
          await audio.play();
          return;
        } catch {
          activeAudioRef.current = null;
        }
      }

      startBrowserSpeech();
    },
    [meta.speechTag, stopAllAudio],
  );

  const value = useMemo<LanguageContextValue>(
    () => ({
      lang,
      setLang,
      bilingual,
      setBilingual,
      toggleBilingual,
      t: TRANSLATIONS[lang] ?? TRANSLATIONS.en,
      speechTag: meta.speechTag,
      backendLang: meta.backendLang,
      speakText,
      stopSpeech,
      activePlaybackId,
      playAudioOrSpeech,
      stopAllAudio,
    }),
    [
      lang,
      setLang,
      bilingual,
      setBilingual,
      toggleBilingual,
      meta,
      speakText,
      stopSpeech,
      activePlaybackId,
      playAudioOrSpeech,
      stopAllAudio,
    ],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
};

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return ctx;
}
