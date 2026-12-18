import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Anchor,
  CheckCircle2,
  Clock,
  PlusCircle,
  RefreshCw,
  ShieldAlert,
  Timer,
} from 'lucide-react';
import { DemoSimulationPanel } from '../components/DemoSimulationPanel';
import { useDemo } from '../context/DemoContext';
import {
  checkinTrip,
  extendTrip,
  extractApiError,
  fetchActiveTrip,
  fetchLandingSites,
  recordTripPing,
  startTrip,
  type LandingSiteOut,
  type TripOut,
} from '../services/api';

const DURATION_PRESETS = [
  { label: '2 Hours', minutes: 120 },
  { label: '4 Hours', minutes: 240 },
  { label: '6 Hours', minutes: 360 },
  { label: '8 Hours', minutes: 480 },
] as const;

function toLocalDatetimeValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatDuration(msAbs: number): string {
  const totalSec = Math.max(0, Math.floor(msAbs / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
}

export const TripTimerPage: React.FC = () => {
  const { lat, lon, selectedPortName } = useDemo();
  const [activeTrip, setActiveTrip] = useState<TripOut | null>(null);
  const [sites, setSites] = useState<LandingSiteOut[]>([]);
  const [selectedSiteId, setSelectedSiteId] = useState<string>('');
  const [durationMinutes, setDurationMinutes] = useState<number>(240);
  const [customReturnLocal, setCustomReturnLocal] = useState<string>(() =>
    toLocalDatetimeValue(new Date(Date.now() + 240 * 60_000)),
  );
  const [customExtendMinutes, setCustomExtendMinutes] = useState<number>(45);
  const [vesselInfo, setVesselInfo] = useState<string>('');
  const [crewCount, setCrewCount] = useState<number>(3);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [loading, setLoading] = useState<boolean>(true);
  const [busy, setBusy] = useState<boolean>(false);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadState = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [tripRes, loadedSites] = await Promise.all([
        fetchActiveTrip(),
        fetchLandingSites({ lat, lon }).catch(() => [] as LandingSiteOut[]),
      ]);
      setActiveTrip(tripRes);
      setSites(loadedSites);
      if (loadedSites.length > 0) {
        setSelectedSiteId(loadedSites[0].id);
      }
    } catch (err) {
      setErrorMsg(extractApiError(err));
    } finally {
      setLoading(false);
    }
  }, [lat, lon]);

  useEffect(() => {
    loadState();
  }, [loadState]);

  useEffect(() => {
    const onTripUpdated = () => {
      void loadState();
    };
    window.addEventListener('matsya:trip-updated', onTripUpdated);
    const poll = window.setInterval(() => {
      fetchActiveTrip()
        .then((res) => setActiveTrip(res))
        .catch(() => {});
    }, 5000);
    return () => {
      window.removeEventListener('matsya:trip-updated', onTripUpdated);
      window.clearInterval(poll);
    };
  }, [loadState]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const handleSelectPreset = (minutes: number) => {
    setDurationMinutes(minutes);
    setCustomReturnLocal(toLocalDatetimeValue(new Date(Date.now() + minutes * 60_000)));
  };

  const handleStartTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setBannerMsg(null);
    try {
      const returnDate = new Date(customReturnLocal);
      if (Number.isNaN(returnDate.getTime()) || returnDate.getTime() <= Date.now()) {
        setErrorMsg('Expected return time must be in the future.');
        setBusy(false);
        return;
      }
      const created = await startTrip({
        site_id: selectedSiteId || null,
        expected_return_site_id: selectedSiteId || null,
        expected_return_at: returnDate.toISOString(),
        crew_count: crewCount,
        vessel_info: vesselInfo.trim() || `${selectedPortName} Boat`,
      });
      setActiveTrip(created);
      // Record current coordinates right away so auto-overdue watchdog has fresh GPS coordinates
      recordTripPing(created.id, { lat, lon }).catch(() => {
        // Non-blocking telemetry breadcrumb
      });
      setBannerMsg('Trip Check-In started. Watchdog monitoring is active.');
    } catch (err) {
      setErrorMsg(extractApiError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleExtend = async (extraMinutes: number) => {
    if (!activeTrip) return;
    setBusy(true);
    setErrorMsg(null);
    setBannerMsg(null);
    try {
      const baseMs = Math.max(
        Date.now(),
        new Date(activeTrip.extended_until || activeTrip.expected_return_at).getTime(),
      );
      const nextIso = new Date(baseMs + extraMinutes * 60_000).toISOString();
      const updated = await extendTrip(activeTrip.id, nextIso);
      setActiveTrip(updated);
      setBannerMsg(`Trip extended by +${extraMinutes} minutes. Overdue alert timer reset.`);
    } catch (err) {
      setErrorMsg(extractApiError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCheckout = async () => {
    if (!activeTrip) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await checkinTrip(activeTrip.id);
      setActiveTrip(null);
      setBannerMsg('Checked out safely! Your float plan is marked SAFE & closed.');
    } catch (err) {
      setErrorMsg(extractApiError(err));
    } finally {
      setBusy(false);
    }
  };

  const tripTiming = useMemo(() => {
    if (!activeTrip) return null;
    const deadlineIso = activeTrip.extended_until || activeTrip.expected_return_at;
    const deadlineMs = new Date(deadlineIso).getTime();
    const diffMs = deadlineMs - nowMs;
    const isOverdue =
      diffMs <= 0 ||
      activeTrip.status === 'OVERDUE' ||
      activeTrip.status === 'OVERDUE_REMINDED' ||
      activeTrip.status === 'ESCALATED' ||
      activeTrip.status === 'SOS';
    const isDueSoon = !isOverdue && diffMs <= 15 * 60_000;
    const stateLabel: 'SAFE / AT SEA' | 'DUE SOON' | 'OVERDUE' = isOverdue
      ? 'OVERDUE'
      : isDueSoon
        ? 'DUE SOON'
        : 'SAFE / AT SEA';
    return {
      deadlineIso,
      diffMs,
      isOverdue,
      isDueSoon,
      stateLabel,
      countdownText: formatDuration(Math.abs(diffMs)),
    };
  }, [activeTrip, nowMs]);

  const activeHarbourName = useMemo(() => {
    if (!activeTrip?.site_id) return selectedPortName;
    return sites.find((s) => s.id === activeTrip.site_id)?.name ?? selectedPortName;
  }, [activeTrip, sites, selectedPortName]);

  return (
    <div className="max-w-4xl mx-auto px-gutter-md pt-gutter-md space-y-gutter-md">
      <DemoSimulationPanel />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-headline-lg font-extrabold text-primary flex items-center gap-2">
            <Timer className="w-7 h-7 text-primary" aria-hidden="true" />
            <span>Trip Check-In / Check-Out Timer</span>
          </h1>
          <p className="text-body-md text-on-surface-variant font-medium">
            Log expected return time before sailing. Auto-triggers Coast Guard & family SOS if missed.
          </p>
        </div>

        <button
          type="button"
          onClick={loadState}
          disabled={loading}
          className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-md bg-secondary-container text-on-secondary-container font-label font-bold"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>Refresh</span>
        </button>
      </div>

      {bannerMsg && (
        <div
          role="status"
          className="p-4 rounded-xl bg-safe-container border border-safe text-on-safe-container font-bold flex items-center gap-2"
        >
          <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
          <span>{bannerMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-error-container border border-error text-on-error-container font-bold flex items-center gap-2"
        >
          <ShieldAlert className="w-5 h-5 shrink-0" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      {activeTrip && tripTiming ? (
        <div
          className={`rounded-2xl border-2 p-6 shadow-md space-y-5 ${
            tripTiming.isOverdue
              ? 'bg-error-container border-error text-on-error-container'
              : tripTiming.isDueSoon
                ? 'bg-caution-container border-amber-caution text-on-caution-container'
                : 'bg-safe-container border-safe text-on-safe-container'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold uppercase tracking-wider ${
                  tripTiming.isOverdue
                    ? 'bg-error text-white animate-pulse'
                    : tripTiming.isDueSoon
                      ? 'bg-caution text-on-caution'
                      : 'bg-safe text-on-safe'
                }`}
              >
                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{tripTiming.stateLabel}</span>
              </span>
              <h2 className="font-headline text-title-lg font-extrabold mt-2">
                {activeHarbourName} · {activeTrip.vessel_info || 'Fishing Boat'}
              </h2>
              <p className="text-body-md opacity-90">
                Expected return: {new Date(tripTiming.deadlineIso).toLocaleString()} · Crew:{' '}
                {activeTrip.crew_count ?? 1}
              </p>
            </div>

            <div className="text-right">
              <p className="text-label-sm uppercase font-bold opacity-80">
                {tripTiming.isOverdue ? 'Overdue By' : 'Time Remaining'}
              </p>
              <p className="font-display text-4xl font-extrabold tabular-nums">
                {tripTiming.isOverdue ? `+${tripTiming.countdownText}` : tripTiming.countdownText}
              </p>
            </div>
          </div>

          {activeTrip.status === 'SOS' && (
            <div className="p-3 rounded-lg bg-red-700 text-white font-bold text-sm flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 shrink-0" aria-hidden="true" />
              <span>
                AUTO-SOS TRIGGERED (auto_overdue_timer): Shore Command and your emergency contacts
                have been alerted. Tap Check Out immediately once safely ashore.
              </span>
            </div>
          )}

          {/* Extend Time Controls */}
          <div className="bg-white/85 rounded-xl p-4 border border-black/10 space-y-3 text-on-surface">
            <p className="text-label-md font-extrabold uppercase tracking-wider text-slate-700">
              Need More Time at Sea? Extend Return Window
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {[30, 60, 120].map((mins) => (
                <button
                  key={mins}
                  type="button"
                  disabled={busy}
                  onClick={() => handleExtend(mins)}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 rounded-lg bg-primary text-on-primary font-label font-bold hover:bg-slate-800 disabled:opacity-60"
                >
                  <PlusCircle className="w-4 h-4" aria-hidden="true" />
                  <span>{mins === 30 ? '+30 min' : `+${mins / 60} hr`}</span>
                </button>
              ))}
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={5}
                  max={720}
                  value={customExtendMinutes}
                  onChange={(e) => setCustomExtendMinutes(Math.max(5, Number(e.target.value) || 30))}
                  aria-label="Custom extension minutes"
                  className="w-20 min-h-[44px] px-2.5 rounded-lg border border-outline-variant bg-white font-bold text-center"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleExtend(customExtendMinutes)}
                  className="min-h-[44px] px-3 py-2 rounded-lg bg-secondary-container text-on-secondary-container font-bold"
                >
                  +Custom (min)
                </button>
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={handleCheckout}
            className="w-full min-h-[56px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-display text-title-lg font-extrabold shadow-lg flex items-center justify-center gap-2 transition disabled:opacity-60"
          >
            <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
            <span>Check Out (Returned Safely)</span>
          </button>
        </div>
      ) : (
        <form
          onSubmit={handleStartTrip}
          className="bg-surface-container-lowest border-2 border-outline-variant rounded-2xl p-6 shadow-sm space-y-5"
        >
          <div className="flex items-center gap-2 text-primary">
            <Anchor className="w-6 h-6" aria-hidden="true" />
            <h2 className="font-headline text-title-lg font-extrabold">
              Start New Sea Trip Check-In
            </h2>
          </div>

          <div>
            <label className="block text-label-md font-extrabold text-secondary mb-2">
              Quick Expected Return Duration
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {DURATION_PRESETS.map((preset) => (
                <button
                  key={preset.minutes}
                  type="button"
                  onClick={() => handleSelectPreset(preset.minutes)}
                  className={`min-h-[48px] px-3 py-2 rounded-xl font-bold border-2 transition ${
                    durationMinutes === preset.minutes
                      ? 'bg-primary text-on-primary border-primary'
                      : 'bg-surface-container-low text-on-surface border-outline-variant hover:border-primary'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="trip-return-input"
                className="block text-label-md font-bold text-secondary mb-1"
              >
                Expected Return Date &amp; Time
              </label>
              <input
                id="trip-return-input"
                type="datetime-local"
                value={customReturnLocal}
                onChange={(e) => {
                  setDurationMinutes(-1);
                  setCustomReturnLocal(e.target.value);
                }}
                required
                className="w-full min-h-[48px] px-3 py-2 rounded-lg border border-outline-variant bg-white font-semibold"
              />
            </div>

            <div>
              <label
                htmlFor="trip-harbour-select"
                className="block text-label-md font-bold text-secondary mb-1"
              >
                Departure Harbour
              </label>
              <select
                id="trip-harbour-select"
                value={selectedSiteId}
                onChange={(e) => setSelectedSiteId(e.target.value)}
                className="w-full min-h-[48px] px-3 py-2 rounded-lg border border-outline-variant bg-white font-semibold"
              >
                {sites.length === 0 ? (
                  <option value="">{selectedPortName}</option>
                ) : (
                  sites.map((site) => (
                    <option key={site.id} value={site.id}>
                      {site.name} ({site.district})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label
                htmlFor="trip-vessel-input"
                className="block text-label-md font-bold text-secondary mb-1"
              >
                Vessel / Boat Name (Optional)
              </label>
              <input
                id="trip-vessel-input"
                type="text"
                value={vesselInfo}
                onChange={(e) => setVesselInfo(e.target.value)}
                placeholder="e.g. Matsya Jyoti KA-02"
                className="w-full min-h-[48px] px-3 py-2 rounded-lg border border-outline-variant bg-white font-medium"
              />
            </div>

            <div>
              <label
                htmlFor="trip-crew-input"
                className="block text-label-md font-bold text-secondary mb-1"
              >
                Crew Count Aboard
              </label>
              <input
                id="trip-crew-input"
                type="number"
                min={1}
                max={100}
                value={crewCount}
                onChange={(e) => setCrewCount(Math.max(1, Number(e.target.value) || 1))}
                className="w-full min-h-[48px] px-3 py-2 rounded-lg border border-outline-variant bg-white font-semibold"
              />
            </div>
          </div>

          <div className="p-3 rounded-xl bg-secondary-container text-on-secondary-container text-xs font-semibold">
            APScheduler Safety Watchdog checks every 60 seconds: if check-out is missed past the
            expected return time without extending, an automatic SOS (`auto_overdue_timer`) is raised
            with your last coordinates to Shore Monitor &amp; emergency contacts.
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[56px] rounded-xl bg-primary hover:bg-slate-800 text-on-primary font-display text-title-lg font-extrabold shadow-lg flex items-center justify-center gap-2 transition disabled:opacity-60"
          >
            <Clock className="w-6 h-6" aria-hidden="true" />
            <span>{busy ? 'Starting Trip...' : 'Check In (Start Trip)'}</span>
          </button>
        </form>
      )}
    </div>
  );
};
