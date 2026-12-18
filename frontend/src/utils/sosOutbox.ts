import { fetchHealth, triggerSos, type SosEventOut } from '../services/api';

const OUTBOX_STORAGE_KEY = 'matsya_sos_outbox_v1';
export const SOS_OUTBOX_EVENT = 'matsya:sos-outbox-changed';
export const SOS_OUTBOX_FLUSHED_EVENT = 'matsya:sos-outbox-flushed';

export interface SosOutboxItem {
  client_uuid: string;
  lat: number | null;
  lon: number | null;
  note?: string | null;
  trip_id?: string | null;
  captured_at: string;
  retry_count: number;
  last_error?: string;
}

export function createClientUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function emitOutboxChange(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SOS_OUTBOX_EVENT));
  }
}

export function readSosOutbox(): SosOutboxItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(OUTBOX_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SosOutboxItem[]) : [];
  } catch {
    return [];
  }
}

function writeSosOutbox(items: SosOutboxItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    if (items.length === 0) {
      window.localStorage.removeItem(OUTBOX_STORAGE_KEY);
    } else {
      window.localStorage.setItem(OUTBOX_STORAGE_KEY, JSON.stringify(items));
    }
  } catch {
    // Ignore storage quota errors
  }
  emitOutboxChange();
}

export function enqueueSosOutbox(item: {
  lat: number | null;
  lon: number | null;
  note?: string | null;
  trip_id?: string | null;
  client_uuid?: string | null;
  last_error?: string;
}): SosOutboxItem {
  const existing = readSosOutbox();
  const nextUuid = item.client_uuid || createClientUuid();
  if (existing.some((it) => it.client_uuid === nextUuid)) {
    return existing.find((it) => it.client_uuid === nextUuid)!;
  }
  const next: SosOutboxItem = {
    client_uuid: nextUuid,
    lat: item.lat,
    lon: item.lon,
    note: item.note ?? null,
    trip_id: item.trip_id ?? null,
    captured_at: new Date().toISOString(),
    retry_count: 1,
    last_error: item.last_error,
  };
  writeSosOutbox([...existing, next]);
  return next;
}

export function removeSosOutboxItem(clientUuid: string): void {
  const remaining = readSosOutbox().filter((it) => it.client_uuid !== clientUuid);
  writeSosOutbox(remaining);
}

let flushInFlight = false;

export async function flushSosOutbox(): Promise<SosEventOut[]> {
  if (flushInFlight) return [];
  const queue = readSosOutbox();
  if (queue.length === 0) return [];
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return [];
  }

  flushInFlight = true;
  const delivered: SosEventOut[] = [];
  const stillPending: SosOutboxItem[] = [];

  try {
    // Lightweight reachability ping before dispatching queued items
    try {
      await fetchHealth();
    } catch {
      return [];
    }

    for (const item of queue) {
      try {
        const res = await triggerSos({
          lat: item.lat,
          lon: item.lon,
          note: item.note ?? null,
          trip_id: item.trip_id ?? null,
          client_uuid: item.client_uuid,
          source: 'offline_outbox',
        });
        delivered.push(res);
      } catch (err) {
        stillPending.push({
          ...item,
          retry_count: item.retry_count + 1,
          last_error: err instanceof Error ? err.message : 'Network error',
        });
      }
    }

    writeSosOutbox(stillPending);
    if (delivered.length > 0 && typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent(SOS_OUTBOX_FLUSHED_EVENT, {
          detail: { delivered },
        }),
      );
    }
  } finally {
    flushInFlight = false;
  }

  return delivered;
}
