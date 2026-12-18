import React from 'react';
import { AlertTriangle, CheckCircle2, CircleHelp, OctagonX, ShieldCheck } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { SUPPORTED_LANGUAGES, type TranslationBundle } from '../context/translations';
import type { RiskLevel, StatusSlotOut } from '../services/api';

interface StatusHeroProps {
  /** Backend-provided risk level. undefined while the first load is in flight. */
  risk: RiskLevel | undefined;
  loading: boolean;
  siteName?: string;
  /** Plain-language, already-localized reasons from the backend (never computed here). */
  reasons: string[];
  isOfficial?: boolean;
  source?: string;
  lastUpdated?: string;
  disclaimer?: string;
  /** Upcoming time slots from the backend, shown as-is. */
  slots?: StatusSlotOut[];
}

type Look = {
  bg: string;
  Icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>;
  word: (t: TranslationBundle) => string;
};

// Colour is never the only signal: every state also has its own icon shape and a localized word.
const LOOKS: Record<RiskLevel, Look> = {
  GO: { bg: 'bg-safe text-on-safe', Icon: CheckCircle2, word: (t) => t.statusGo },
  CAUTION: { bg: 'bg-caution text-on-caution', Icon: AlertTriangle, word: (t) => t.statusCaution },
  NO_GO: { bg: 'bg-error text-on-error', Icon: OctagonX, word: (t) => t.statusNoGo },
  NO_DATA: { bg: 'bg-slate-600 text-white', Icon: CircleHelp, word: (t) => t.statusNoData },
};

export const StatusHero: React.FC<StatusHeroProps> = ({
  risk,
  loading,
  siteName,
  reasons,
  isOfficial,
  source,
  lastUpdated,
  disclaimer,
  slots,
}) => {
  const { lang, t } = useLanguage();
  const locale = SUPPORTED_LANGUAGES.find((item) => item.code === lang)?.speechTag ?? 'en-IN';

  if (loading && !risk) {
    return (
      <div
        role="status"
        aria-busy="true"
        className="rounded-xl bg-surface-container text-on-surface-variant p-6 min-h-[200px] flex items-center justify-center font-bold animate-pulse"
      >
        {t.loadingLabel}
      </div>
    );
  }

  const level: RiskLevel = risk ?? 'NO_DATA';
  const look = LOOKS[level];
  const Icon = look.Icon;
  const shownReasons = level === 'NO_DATA' && reasons.length === 0 ? [t.statusNoDataHint] : reasons;

  const formatTime = (iso: string, withDay = false): string => {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleString(
      locale,
      withDay
        ? { weekday: 'short', hour: 'numeric', minute: '2-digit' }
        : { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' },
    );
  };

  return (
    <section
      role="status"
      aria-live="polite"
      aria-label={t.statusHeading}
      className={`rounded-xl p-5 sm:p-6 shadow-lg ${look.bg}`}
    >
      <p className="text-label-md font-bold uppercase tracking-wider opacity-90">
        {t.statusHeading}
        {siteName ? ` · ${siteName}` : ''}
      </p>

      <div className="mt-2 flex items-center gap-3">
        <Icon className="w-14 h-14 sm:w-16 sm:h-16 shrink-0" aria-hidden="true" />
        <p className="font-display text-[40px] leading-[44px] sm:text-5xl font-extrabold break-words min-w-0">
          {look.word(t)}
        </p>
      </div>

      {shownReasons.length > 0 && (
        <ul className="mt-3 space-y-1 text-body-lg font-semibold">
          {shownReasons.slice(0, 3).map((reason, idx) => (
            <li key={`${idx}-${reason}`} className="flex gap-2">
              <span aria-hidden="true">•</span>
              <span>{reason}</span>
            </li>
          ))}
        </ul>
      )}

      {slots && slots.length > 0 && (
        <div className="mt-4">
          <p className="text-label-sm font-bold uppercase tracking-wider opacity-90">
            {t.statusNextSlots}
          </p>
          <ul className="mt-1.5 flex gap-2 overflow-x-auto pb-1">
            {slots.slice(0, 4).map((slot, idx) => {
              const slotLook = LOOKS[slot.risk_level] ?? LOOKS.NO_DATA;
              const SlotIcon = slotLook.Icon;
              return (
                <li
                  key={`${slot.slot_start}-${idx}`}
                  className="shrink-0 rounded-lg bg-white/20 px-3 py-2 text-xs font-bold"
                >
                  <span className="block tabular-nums">{formatTime(slot.slot_start, true)}</span>
                  <span className="mt-0.5 flex items-center gap-1">
                    <SlotIcon className="w-4 h-4" aria-hidden="true" />
                    {slotLook.word(t)}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="mt-4 pt-3 border-t border-white/30 space-y-1.5 text-sm font-semibold">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {typeof isOfficial === 'boolean' && (
            <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-1 text-xs font-bold">
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              {isOfficial ? t.statusOfficial : t.statusUnofficial}
            </span>
          )}
          {source && (
            <span>
              {t.statusSource}: {source}
            </span>
          )}
        </div>
        {lastUpdated && (
          <p className="tabular-nums">
            {t.statusUpdated}: {formatTime(lastUpdated)}
          </p>
        )}
        {disclaimer && <p className="text-xs opacity-90">{disclaimer}</p>}
      </div>
    </section>
  );
};
