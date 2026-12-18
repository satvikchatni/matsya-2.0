import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Clock, Radio, Send, Siren, X } from 'lucide-react';
import {
  extractApiError,
  fetchActiveSos,
  fetchShoreSos,
  type ActiveSosOut,
} from '../services/api';

const POLL_MS = 5000;

const HAIL_PRESETS = [
  'Coast Guard vessel dispatched — ETA 15 min, hold position',
  'Proceed immediately to nearest safe harbour, maintain VHF Ch-16',
] as const;

/** Real open SOS incidents from the backend, newest first. Keeps the last list if a poll fails. */
export function useActiveSos(): ActiveSosOut[] {
  const [items, setItems] = useState<ActiveSosOut[]>([]);
  useEffect(() => {
    let cancelled = false;
    const load = () =>
      fetchActiveSos()
        .then((list) => {
          if (!cancelled) setItems(list);
        })
        .catch(() => {});
    load();
    const timer = window.setInterval(load, POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);
  return items;
}

/** Full 24h Coast Guard SOS queue (ACTIVE -> ACKNOWLEDGED -> RESOLVED -> ALL_CLEAR). */
export function useShoreSos(): {
  items: ActiveSosOut[];
  error: string | null;
  reload: () => Promise<void>;
} {
  const [items, setItems] = useState<ActiveSosOut[]>([]);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const list = await fetchShoreSos();
      setItems(list);
      setError(null);
    } catch (err) {
      setError(extractApiError(err));
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const poll = () => {
      fetchShoreSos()
        .then((list) => {
          if (!cancelled) {
            setItems(list);
            setError(null);
          }
        })
        .catch((err) => {
          if (!cancelled) setError(extractApiError(err));
        });
    };
    poll();
    const timer = window.setInterval(poll, POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  return { items, error, reload };
}

export const LiveSosBeacons: React.FC<{
  items: ActiveSosOut[];
  onFocus: (coords: [number, number]) => void;
  onRespond?: (
    sosId: string,
    status: 'ACKNOWLEDGED' | 'ANSWERED' | 'RESOLVED' | 'ALL_CLEAR',
    note?: string,
  ) => Promise<void>;
  onHail?: (sosId: string, message: string) => Promise<void>;
  onDismiss?: (sosId: string) => Promise<void>;
  busySosId?: string | null;
}> = ({ items, onFocus, onRespond, onHail, onDismiss, busySosId }) => {
  const [hailDrafts, setHailDrafts] = useState<Record<string, string>>({});

  if (items.length === 0) return null;

  const statusBadgeClass = (st?: string) => {
    if (st === 'ALL_CLEAR' || st === 'RESOLVED') {
      return 'bg-emerald-100 text-emerald-900 border-emerald-400';
    }
    if (st === 'ACKNOWLEDGED' || st === 'ANSWERED') {
      return 'bg-amber-100 text-amber-900 border-amber-400';
    }
    return 'bg-red-600 text-white border-red-700 animate-pulse';
  };

  return (
    <section
      aria-label="Live SOS beacons"
      className="rounded-xl border-2 border-error bg-error-container/70 p-4 space-y-3"
    >
      <h2 className="flex items-center gap-2 font-extrabold text-on-error-container">
        <Siren className="w-5 h-5 animate-pulse" aria-hidden="true" />
        LIVE SOS INCIDENTS &amp; COAST GUARD COMMAND ({items.length})
      </h2>

      {items.map((sos) => {
        const currentStatus = sos.status || 'ACTIVE';
        const canDismiss =
          currentStatus === 'RESOLVED' ||
          currentStatus === 'ALL_CLEAR' ||
          currentStatus === 'ANSWERED';
        const draft = hailDrafts[sos.id] ?? '';
        const busy = busySosId === sos.id;
        const history = sos.action_history ?? [];

        return (
          <div
            key={sos.id}
            className="rounded-xl bg-white border-2 border-error/40 p-4 space-y-3 shadow-sm text-on-surface"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <button
                type="button"
                disabled={sos.lat == null}
                onClick={() => sos.lat != null && sos.lon != null && onFocus([sos.lat, sos.lon])}
                className="text-left flex-1 min-w-[200px]"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-extrabold border ${statusBadgeClass(
                      currentStatus,
                    )}`}
                  >
                    {currentStatus}
                  </span>
                  {sos.source === 'auto_overdue_timer' && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-100 text-purple-900 text-xs font-extrabold">
                      <Clock className="w-3 h-3" aria-hidden="true" />
                      AUTO OVERDUE TIMER
                    </span>
                  )}
                  {sos.source === 'offline_outbox' && (
                    <span className="px-2 py-0.5 rounded-full bg-sky-100 text-sky-900 text-xs font-extrabold">
                      OFFLINE OUTBOX SYNCED
                    </span>
                  )}
                </div>
                <p className="text-base font-extrabold text-primary mt-1">
                  {sos.display_name ?? 'Unknown Vessel'}{' '}
                  {sos.vessel_id ? `(${sos.vessel_id})` : ''}{' '}
                  {sos.fisher_phone ? `· ${sos.fisher_phone}` : ''}
                </p>
                <p className="text-xs font-semibold text-on-surface-variant tabular-nums">
                  {new Date(sos.triggered_at).toLocaleString()} ·{' '}
                  {sos.lat != null && sos.lon != null
                    ? `${sos.lat.toFixed(4)}° N, ${sos.lon.toFixed(4)}° E`
                    : 'No GPS fix'}
                  {sos.note ? ` · ${sos.note}` : ''}
                </p>
              </button>

              {onRespond && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busy || currentStatus === 'ACKNOWLEDGED'}
                    onClick={() =>
                      onRespond(
                        sos.id,
                        'ACKNOWLEDGED',
                        draft.trim() ||
                          'Matsya Coast Guard Alert: Your SOS has been acknowledged. Help is on the way. Stay calm and hold your position.',
                      )
                    }
                    className="px-3 py-1.5 rounded-md bg-amber-600 text-white text-xs font-extrabold hover:bg-amber-700 disabled:opacity-50"
                  >
                    Respond SOS
                  </button>
                  <button
                    type="button"
                    disabled={busy || currentStatus === 'RESOLVED'}
                    onClick={() => onRespond(sos.id, 'RESOLVED', draft.trim() || undefined)}
                    className="px-3 py-1.5 rounded-md bg-emerald-700 text-white text-xs font-extrabold hover:bg-emerald-800 disabled:opacity-50"
                  >
                    Resolve
                  </button>
                  <button
                    type="button"
                    disabled={busy || currentStatus === 'ALL_CLEAR'}
                    onClick={() => onRespond(sos.id, 'ALL_CLEAR', draft.trim() || undefined)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-sky-700 text-white text-xs font-extrabold hover:bg-sky-800 disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    All Clear
                  </button>
                  {canDismiss && onDismiss && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onDismiss(sos.id)}
                      title="Dismiss resolved SOS card"
                      aria-label="Dismiss resolved SOS card"
                      className="inline-flex items-center justify-center w-8 h-8 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 disabled:opacity-50"
                    >
                      <X className="w-4 h-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
              )}
            </div>

            {onHail && (
              <div className="bg-slate-50 rounded-lg p-3 border border-slate-200 space-y-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 flex items-center gap-1">
                    <Radio className="w-3.5 h-3.5 text-sky-700" aria-hidden="true" />
                    Hail Boat (Twilio SMS + WhatsApp):
                  </span>
                  {HAIL_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      disabled={busy}
                      onClick={() => setHailDrafts((prev) => ({ ...prev, [sos.id]: preset }))}
                      className="text-[11px] font-semibold px-2 py-1 rounded bg-white border border-slate-300 hover:border-sky-600 text-slate-800"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const trimmed = draft.trim();
                    if (!trimmed) return;
                    await onHail(sos.id, trimmed);
                    setHailDrafts((prev) => ({ ...prev, [sos.id]: '' }));
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={draft}
                    onChange={(e) =>
                      setHailDrafts((prev) => ({ ...prev, [sos.id]: e.target.value }))
                    }
                    placeholder="Type dispatch instruction to send to boat..."
                    className="flex-1 min-h-[38px] px-3 py-1.5 rounded-md border border-slate-300 bg-white text-xs font-medium"
                  />
                  <button
                    type="submit"
                    disabled={busy || !draft.trim()}
                    className="inline-flex items-center gap-1 min-h-[38px] px-3.5 py-1.5 rounded-md bg-primary text-on-primary text-xs font-extrabold hover:bg-slate-800 disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Hail Boat</span>
                  </button>
                </form>
              </div>
            )}

            {history.length > 0 && (
              <div className="border-t border-slate-200 pt-2 space-y-1">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                  Response Log ({history.length})
                </p>
                <div className="max-h-28 overflow-y-auto space-y-1">
                  {history
                    .slice()
                    .reverse()
                    .map((entry, idx) => (
                      <div key={`${sos.id}-hist-${idx}`} className="text-xs text-slate-700 flex flex-wrap gap-1.5">
                        <span className="font-bold text-slate-900">
                          {new Date(entry.timestamp).toLocaleTimeString()}
                        </span>
                        <span className="font-bold text-sky-800">[{entry.action}]</span>
                        <span>{entry.by_name || 'System'}:</span>
                        <span>{entry.message || entry.note || entry.status}</span>
                      </div>
                    ))}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
};
