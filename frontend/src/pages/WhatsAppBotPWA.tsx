import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Anchor, ArrowLeft, Check, CheckCheck, Download, Mic, Send, Square } from 'lucide-react';
import {
  BOT_COPY,
  BOT_LANGS,
  LANGUAGE_PICKER,
  isDistress,
  isWeatherQuery,
  normalizeInput,
  type BotLang,
} from '../context/botStrings';
import { DEMO_SCENARIOS, useDemo } from '../context/DemoContext';
import { useLanguage } from '../context/LanguageContext';
import {
  extractApiError,
  resolveSos,
  simulateWhatsapp,
  toBackendStrictLang,
  transcribeSpeech,
  triggerSos,
  type CoastalDistanceOut,
  type SosEventOut,
} from '../services/api';

const ACTIVE_SOS_KEY = 'matsya_bot_sos_id';
const CHIPS = ['hi', '1 - Weather', '2 - Harbor Route', '3 - 🚨 SOS', 'SAFE'];

interface Message {
  id: number;
  from: 'me' | 'bot';
  text: string;
  time: string;
  pending?: boolean;
  sos?: SosEventOut;
  link?: { href: string; label: string };
}

type Stage = 'language' | 'menu';
type Reply = Pick<Message, 'text' | 'sos' | 'link'>;

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
}

const now = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/** WhatsApp *bold* only; everything else is shown as plain text. */
const Formatted: React.FC<{ text: string }> = ({ text }) => (
  <p className="whitespace-pre-wrap break-words">
    {text.split(/(\*[^*\n]+\*)/g).map((part, i) =>
      part.startsWith('*') && part.endsWith('*') && part.length > 2 ? (
        <strong key={i}>{part.slice(1, -1)}</strong>
      ) : (
        part
      ),
    )}
  </p>
);

/** Manifest, theme colour and service worker apply to this page only. */
function usePwaShell(): InstallPromptEvent | null {
  const [installEvent, setInstallEvent] = useState<InstallPromptEvent | null>(null);

  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as InstallPromptEvent);
    };
    const onInstalled = () => setInstallEvent(null);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);

    const manifest = document.createElement('link');
    manifest.rel = 'manifest';
    manifest.href = '/manifest.json';
    const theme = document.createElement('meta');
    theme.name = 'theme-color';
    theme.content = '#202C33';
    document.head.append(manifest, theme);
    const previousTitle = document.title;
    document.title = 'Matsya WhatsApp Co-Pilot';

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/whatsapp' })
        .then(() => navigator.serviceWorker.ready)
        .then((registration) => {
          const loaded = performance
            .getEntriesByType('resource')
            .map((entry) => entry.name)
            .filter((url) => url.startsWith(window.location.origin) && !url.includes('/api/'));
          registration.active?.postMessage({ cache: loaded });
        })
        .catch(() => {
          // Offline support is optional; the chat works without it.
        });
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
      manifest.remove();
      theme.remove();
      document.title = previousTitle;
    };
  }, []);

  return installEvent;
}

export const WhatsAppBotPWA: React.FC = () => {
  const { lang: appLang, setLang: setAppLang } = useLanguage();
  const { lat, lon, isSimulating, coastalInfo, getSosPosition } = useDemo();
  const installEvent = usePwaShell();

  const [messages, setMessages] = useState<Message[]>(() => [
    { id: 0, from: 'bot', text: LANGUAGE_PICKER, time: now() },
  ]);
  const [draft, setDraft] = useState('');
  const [recording, setRecording] = useState(false);
  const [micNote, setMicNote] = useState<string | null>(null);
  const [installed, setInstalled] = useState(false);

  const nextId = useRef(1);
  const stage = useRef<Stage>('language');
  const lang = useRef<BotLang>(
    (BOT_LANGS as string[]).includes(appLang) ? (appLang as BotLang) : 'en',
  );
  const sosSending = useRef(false);
  const stopRecording = useRef<(() => void) | null>(null);
  const speechUnavailable = useRef(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => () => stopRecording.current?.(), []);

  // A real position, or the scenario someone picked, or Malpe for weather questions.
  const place = isSimulating ? { lat, lon } : DEMO_SCENARIOS[0];

  const weatherText = (info: CoastalDistanceOut, offline: boolean): string => {
    const c = BOT_COPY[lang.current];
    return [
      `⚓ *${c.weatherTitle} — ${info.nearest_harbour_name}*`,
      c.status[info.zone_status],
      `🌊 ${c.swell}: *${info.swell_height_m.toFixed(1)} m*`,
      `💨 ${c.wind}: *${info.wind_knots.toFixed(0)} kn*`,
      `📍 ${c.coast}: *${info.distance_to_coast_km.toFixed(1)} km*`,
      '',
      offline ? c.offline : c.simulated,
    ].join('\n');
  };

  const sendSos = async (): Promise<Reply> => {
    const c = BOT_COPY[lang.current];
    if (sosSending.current) return { text: c.sosTitle };
    sosSending.current = true;
    try {
      const position = await getSosPosition();
      const sos = await triggerSos({ ...position, note: 'WhatsApp bot SOS' });
      localStorage.setItem(ACTIVE_SOS_KEY, sos.id);
      return { text: '', sos };
    } catch (err) {
      return { text: `${c.sosFailed}\n\n${extractApiError(err)}`, link: { href: 'tel:1554', label: '📞 1554' } };
    } finally {
      sosSending.current = false;
    }
  };

  const closeSos = async (): Promise<Reply> => {
    const c = BOT_COPY[lang.current];
    const id = localStorage.getItem(ACTIVE_SOS_KEY);
    if (!id) return { text: c.noActiveSos };
    try {
      await resolveSos(id);
      localStorage.removeItem(ACTIVE_SOS_KEY);
      return { text: c.allClear };
    } catch {
      return { text: c.resolveFailed };
    }
  };

  const route = async (): Promise<Reply> => {
    const c = BOT_COPY[lang.current];
    try {
      const data = await simulateWhatsapp<{
        harbour: string;
        distance_km: number;
        bearing_deg: number;
        map_link: string;
      }>({ action: 'route', lang: toBackendStrictLang(lang.current), lat: place.lat, lon: place.lon });
      return {
        text: `⚓ *${c.routeTitle}: ${data.harbour}*\n🧭 ${data.distance_km.toFixed(1)} km · ${data.bearing_deg.toFixed(0)}°`,
        link: { href: data.map_link, label: `🗺️ ${c.openMap}` },
      };
    } catch {
      return { text: c.noAnswer, link: { href: 'tel:1554', label: '📞 1554' } };
    }
  };

  const weather = async (): Promise<Reply> => {
    try {
      const info = await simulateWhatsapp<CoastalDistanceOut>({
        action: 'weather',
        lang: toBackendStrictLang(lang.current),
        lat: place.lat,
        lon: place.lon,
      });
      return { text: weatherText(info, false) };
    } catch {
      return {
        text: coastalInfo ? weatherText(coastalInfo, true) : BOT_COPY[lang.current].noAnswer,
      };
    }
  };

  const chooseLanguage = (next: BotLang): Reply => {
    lang.current = next;
    stage.current = 'menu';
    setAppLang(next);
    return { text: BOT_COPY[next].menu };
  };

  const answer = async (text: string): Promise<Reply> => {
    const isSosChip = /^3\s*-\s*🚨?\s*sos$/i.test(text.trim());
    // "2 - Harbor Route" style chips carry their menu number first.
    const value = normalizeInput(text).replace(/^([1-3])\s*-\s.*$/, '$1');

    // Safety first: these work at any point of the conversation.
    if (isDistress(text) || isSosChip || (value === '3' && stage.current === 'menu')) return sendSos();
    if (value === 'safe') return closeSos();
    if (['hi', 'hello', 'start', 'namaste', 'namaskara'].includes(value)) {
      stage.current = 'language';
      return { text: LANGUAGE_PICKER };
    }
    if (stage.current === 'language') {
      const next = BOT_LANGS[Number(value) - 1];
      return next ? chooseLanguage(next) : { text: LANGUAGE_PICKER };
    }
    if (value === '0' || value === 'menu') return { text: BOT_COPY[lang.current].menu };
    if (isWeatherQuery(value)) return weather();
    if (value === '2') return route();
    try {
      const data = await simulateWhatsapp<{ answer: string }>({
        action: 'ask',
        message: text,
        lang: toBackendStrictLang(lang.current),
        lat: place.lat,
        lon: place.lon,
      });
      return { text: data.answer };
    } catch {
      return { text: `${BOT_COPY[lang.current].noAnswer}\n\n${BOT_COPY[lang.current].menu}` };
    }
  };

  const send = async (text: string) => {
    const clean = text.trim();
    if (!clean) return;
    const mine = nextId.current++;
    setMessages((list) => [...list, { id: mine, from: 'me', text: clean, time: now(), pending: true }]);
    setDraft('');
    let reply: Reply;
    try {
      reply = await answer(clean);
    } catch {
      reply = { text: BOT_COPY[lang.current].noAnswer };
    }
    const theirs = nextId.current++;
    setMessages((list) => [
      ...list.map((m) => (m.id === mine ? { ...m, pending: false } : m)),
      { id: theirs, from: 'bot', time: now(), ...reply },
    ]);
  };

  // Recognition callbacks outlive a render, so they call the latest `send`.
  const sendRef = useRef(send);
  sendRef.current = send;

  const recordForServer = async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const recorder = new MediaRecorder(stream);
    const chunks: Blob[] = [];
    recorder.ondataavailable = (event) => chunks.push(event.data);
    recorder.onstop = async () => {
      stream.getTracks().forEach((track) => track.stop());
      setRecording(false);
      try {
        const text = await transcribeSpeech(
          new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }),
          lang.current,
        );
        if (text.trim()) sendRef.current(text);
        else setMicNote('Nothing was heard. Try again or type your message.');
      } catch (err) {
        setMicNote(extractApiError(err));
      }
    };
    recorder.start();
    stopRecording.current = () => {
      if (recorder.state !== 'inactive') recorder.stop();
    };
    setRecording(true);
  };

  const toggleMic = async () => {
    setMicNote(null);
    if (recording) {
      stopRecording.current?.();
      return;
    }
    try {
      const host = window as unknown as Record<string, any>;
      const Recognition = host.SpeechRecognition || host.webkitSpeechRecognition;
      if (Recognition && !speechUnavailable.current) {
        const recognition = new Recognition();
        recognition.lang = { kn: 'kn-IN', hi: 'hi-IN', en: 'en-IN', kok: 'hi-IN', tulu: 'kn-IN' }[lang.current];
        recognition.onresult = (event: any) => sendRef.current(event.results[0][0].transcript);
        recognition.onerror = (event: any) => {
          // The browser's recogniser needs its own network service; use the server next time.
          if (event.error === 'network' || event.error === 'service-not-allowed') {
            speechUnavailable.current = true;
          }
          setMicNote(`Voice input failed (${event.error}). Tap the mic to retry, or type.`);
        };
        recognition.onend = () => setRecording(false);
        recognition.start();
        stopRecording.current = () => recognition.stop();
        setRecording(true);
      } else {
        await recordForServer();
      }
    } catch {
      setRecording(false);
      setMicNote('Microphone is not available. Please type your message.');
    }
  };

  const install = async () => {
    try {
      await installEvent?.prompt();
    } finally {
      setInstalled(true);
    }
  };

  return (
    <div className="h-[100dvh] flex justify-center bg-[#0B141A] text-[#E9EDEF]">
      <div className="w-full max-w-md flex flex-col min-h-0">
        <header className="flex items-center gap-3 bg-[#202C33] px-3 py-2.5">
          <Link to="/" aria-label="Back to dashboard" className="p-1">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <span className="w-10 h-10 rounded-full bg-[#005C4B] flex items-center justify-center shrink-0">
            <Anchor className="w-6 h-6" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="text-[15px] font-semibold leading-tight truncate">
              Matsya Marine Safety <span className="text-[#53BDEB]">✓</span>
            </h1>
            <p className="text-xs text-[#8696A0] truncate">
              Business Account · in-app simulator{isSimulating ? ' · simulated position' : ''}
            </p>
          </div>
          {installEvent && !installed && (
            <button
              type="button"
              onClick={install}
              className="inline-flex items-center gap-1 rounded-full border border-[#8696A0]/50 px-2.5 py-1 text-xs font-semibold"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Install App
            </button>
          )}
        </header>

        <main
          aria-live="polite"
          className="flex-1 min-h-0 overflow-y-auto px-3 py-3 space-y-2 text-sm"
          style={{
            backgroundImage:
              "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='80' height='80' fill='none' stroke='%23ffffff' stroke-opacity='0.045' stroke-width='1.5'%3E%3Ccircle cx='14' cy='16' r='7'/%3E%3Cpath d='M44 14q8-9 18 0q-10 9-18 0l-6-6v12zM8 56q7-7 14 0t14 0M58 48v20M50 60q8 14 16 0M53 53h10'/%3E%3C/svg%3E\")",
          }}
        >
          {messages.map((m) => (
            <div key={m.id} className={`flex ${m.from === 'me' ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[85%] rounded-lg shadow overflow-hidden ${
                  m.from === 'me' ? 'bg-[#005C4B]' : 'bg-[#202C33]'
                }`}
              >
                {m.sos && (
                  <p className="bg-red-600 px-3 py-2 font-extrabold tracking-wide">
                    🚨 {BOT_COPY[lang.current].sosTitle}
                  </p>
                )}
                <div className="px-3 py-1.5 space-y-1">
                  {m.sos ? <SosCard sos={m.sos} copy={BOT_COPY[lang.current]} /> : <Formatted text={m.text} />}
                  {m.link && (
                    <a
                      href={m.link.href}
                      target="_blank"
                      rel="noreferrer"
                      className="block text-[#53BDEB] font-semibold underline"
                    >
                      {m.link.label}
                    </a>
                  )}
                  <p className="flex items-center justify-end gap-1 text-[10px] text-[#8696A0]">
                    {m.time}
                    {m.from === 'me' &&
                      (m.pending ? (
                        <Check className="w-3.5 h-3.5" aria-label="Sending" />
                      ) : (
                        <CheckCheck className="w-3.5 h-3.5 text-[#53BDEB]" aria-label="Answered" />
                      ))}
                  </p>
                </div>
              </div>
            </div>
          ))}
          <div ref={endRef} />
        </main>

        {micNote && (
          <p role="status" className="bg-[#202C33] px-3 py-1 text-xs text-amber-300">
            {micNote}
          </p>
        )}

        <div className="flex gap-2 overflow-x-auto px-3 py-2">
          {CHIPS.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => send(chip)}
              className="shrink-0 rounded-full border border-[#005C4B] bg-[#202C33] px-3 py-1.5 text-xs font-semibold"
            >
              {chip}
            </button>
          ))}
        </div>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            send(draft);
          }}
          className="flex items-center gap-2 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        >
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={recording ? 'Listening…' : 'Message'}
            aria-label="Message"
            className="flex-1 min-w-0 rounded-full bg-[#2A3942] px-4 py-2.5 text-sm placeholder:text-[#8696A0] focus:outline-none focus:ring-1 focus:ring-[#00A884]"
          />
          {draft.trim() ? (
            <button type="submit" aria-label="Send" className="w-11 h-11 rounded-full bg-[#00A884] flex items-center justify-center shrink-0">
              <Send className="w-5 h-5 text-[#0B141A]" />
            </button>
          ) : (
            <button
              type="button"
              onClick={toggleMic}
              aria-label={recording ? 'Stop recording' : 'Record voice note'}
              aria-pressed={recording}
              className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 ${
                recording ? 'bg-red-600 animate-pulse' : 'bg-[#00A884]'
              }`}
            >
              {recording ? <Square className="w-4 h-4" /> : <Mic className="w-5 h-5 text-[#0B141A]" />}
            </button>
          )}
        </form>
      </div>
    </div>
  );
};

const SosCard: React.FC<{ sos: SosEventOut; copy: (typeof BOT_COPY)[BotLang] }> = ({ sos, copy }) => (
  <div className="space-y-1">
    <p>{copy.sosLogged}</p>
    <p className="font-bold">{sos.notified_contacts_count > 0 ? copy.sosReached : copy.sosNotReached}</p>
    {(sos.contact_deliveries ?? []).map((d) => (
      <p key={`${d.source}-${d.phone}`} className="text-xs tabular-nums">
        {d.phone} · SMS: {d.sms_status} · WhatsApp: {d.whatsapp_status}
      </p>
    ))}
    {sos.lat != null && sos.lon != null ? (
      <a
        href={`https://maps.google.com/?q=${sos.lat},${sos.lon}`}
        target="_blank"
        rel="noreferrer"
        className="block text-[#53BDEB] font-semibold underline"
      >
        📍 {sos.lat.toFixed(5)}, {sos.lon.toFixed(5)}
      </a>
    ) : (
      <p>{copy.noGps}</p>
    )}
    <p className="text-[10px] text-[#8696A0] break-all">ID: {sos.id}</p>
    <a href="tel:1554" className="block text-[#53BDEB] font-semibold underline">
      📞 Coast Guard 1554
    </a>
  </div>
);
