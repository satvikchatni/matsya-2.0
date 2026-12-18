import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, ShieldCheck, WifiOff } from 'lucide-react';
import {
  flushSosOutbox,
  readSosOutbox,
  SOS_OUTBOX_EVENT,
  SOS_OUTBOX_FLUSHED_EVENT,
  type SosOutboxItem,
} from '../utils/sosOutbox';

/**
 * App-root offline SOS outbox watcher: stays mounted across all routes and tabs,
 * listening to browser `online` events and polling every 6s whenever queued alerts exist.
 */
export const OutboxSyncManager: React.FC = () => {
  const [outboxItems, setOutboxItems] = useState<SosOutboxItem[]>(() => readSosOutbox());
  const [flushing, setFlushing] = useState(false);
  const [dispatchedBanner, setDispatchedBanner] = useState(false);

  const tryFlush = useCallback(async () => {
    if (readSosOutbox().length === 0) return;
    setFlushing(true);
    try {
      const sent = await flushSosOutbox();
      setOutboxItems(readSosOutbox());
      if (sent.length > 0) {
        setDispatchedBanner(true);
        window.setTimeout(() => setDispatchedBanner(false), 7000);
      }
    } finally {
      setFlushing(false);
    }
  }, []);

  useEffect(() => {
    const syncItems = () => setOutboxItems(readSosOutbox());
    const onFlushed = () => {
      setOutboxItems(readSosOutbox());
      setDispatchedBanner(true);
      window.setTimeout(() => setDispatchedBanner(false), 7000);
    };

    window.addEventListener(SOS_OUTBOX_EVENT, syncItems);
    window.addEventListener(SOS_OUTBOX_FLUSHED_EVENT, onFlushed);
    window.addEventListener('online', tryFlush);
    tryFlush();

    const interval = window.setInterval(() => {
      if (readSosOutbox().length > 0) {
        void tryFlush();
      }
    }, 6000);

    return () => {
      window.removeEventListener(SOS_OUTBOX_EVENT, syncItems);
      window.removeEventListener(SOS_OUTBOX_FLUSHED_EVENT, onFlushed);
      window.removeEventListener('online', tryFlush);
      window.clearInterval(interval);
    };
  }, [tryFlush]);

  if (outboxItems.length === 0 && !dispatchedBanner) {
    return null;
  }

  return (
    <div className="fixed bottom-20 md:bottom-4 left-1/2 -translate-x-1/2 z-[500] w-[min(94vw,640px)] space-y-2 pointer-events-auto">
      {outboxItems.length > 0 && (
        <div
          role="status"
          className="rounded-xl border-2 border-amber-600 bg-amber-50 text-amber-950 px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-xl"
        >
          <div className="flex items-center gap-2 font-bold text-sm">
            <WifiOff className="w-5 h-5 text-amber-700 shrink-0" aria-hidden="true" />
            <span>
              Queued in Outbox ({outboxItems.length}) — will auto-send when signal returns
            </span>
          </div>
          <button
            type="button"
            disabled={flushing}
            onClick={() => void tryFlush()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-amber-700 text-white text-xs font-extrabold hover:bg-amber-800 disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${flushing ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{flushing ? 'Sending...' : 'Retry Now'}</span>
          </button>
        </div>
      )}

      {dispatchedBanner && (
        <div
          role="status"
          className="rounded-xl border-2 border-emerald-600 bg-emerald-50 text-emerald-950 px-4 py-3 flex items-center justify-between gap-2 font-extrabold text-sm shadow-xl"
        >
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0" aria-hidden="true" />
            <span>Queued SOS dispatched successfully</span>
          </div>
          <button
            type="button"
            onClick={() => setDispatchedBanner(false)}
            className="text-xs font-bold underline"
          >
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
};
