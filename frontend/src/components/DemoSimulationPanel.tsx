import React, { useState } from 'react';
import {
  AlertTriangle,
  ChevronUp,
  Clock,
  Compass,
  MapPin,
  Radio,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  DEMO_PORTS,
  useDemo,
  type DemoPortId,
  type DemoZoneTier,
} from '../context/DemoContext';
import { useDemoPanelVisible } from '../context/demoMode';
import { extractApiError, overrideTripTimer } from '../services/api';

export const DemoSimulationPanel: React.FC = () => {
  const { user } = useAuth();
  const panelVisible = useDemoPanelVisible();
  const {
    selectedPortId,
    selectedPortName,
    zoneTier,
    lat,
    lon,
    coastalInfo,
    loadingCoastal,
    soundMuted,
    toggleMute,
    selectPort,
    selectZone,
    setCustomCoords,
    syncLiveGps,
  } = useDemo();
  const [expanded, setExpanded] = useState(false);
  const [timerMinutesInput, setTimerMinutesInput] = useState('1');
  const [timerBusy, setTimerBusy] = useState(false);
  const [timerStatusMsg, setTimerStatusMsg] = useState<string | null>(null);

  const handleOverrideTrip = async (secondsRemaining: number) => {
    setTimerBusy(true);
    setTimerStatusMsg(null);
    try {
      const updated = await overrideTripTimer(secondsRemaining);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('matsya:trip-updated'));
      }
      setTimerStatusMsg(
        secondsRemaining === 0
          ? `Overdue forced (${updated.status}). Auto-SOS triggered to Shore Monitor.`
          : `Timer updated on backend (${secondsRemaining}s left). Watchdog active.`,
      );
    } catch (err) {
      setTimerStatusMsg(extractApiError(err));
    } finally {
      setTimerBusy(false);
    }
  };

  const status = coastalInfo?.zone_status ?? 'SAFE';

  const statusPill =
    status === 'DANGER'
      ? {
          bg: 'bg-[#DC2626] text-white animate-pulse',
          label: 'RED ZONE — DANGER',
          icon: ShieldAlert,
        }
      : status === 'CAUTION'
        ? {
            bg: 'bg-[#EA580C] text-white',
            label: 'CAUTION ZONE',
            icon: AlertTriangle,
          }
        : status === 'INLAND'
          ? {
              bg: 'bg-sky-700 text-white',
              label: 'INLAND LOCATION',
              icon: MapPin,
            }
          : {
              bg: 'bg-[#16A34A] text-white',
              label: 'SAFE ZONE',
              icon: ShieldCheck,
            };

  const StatusIcon = statusPill.icon;

  // Hidden only if someone opted out with `?demo=0` (see context/demoMode.ts).
  if (!panelVisible) return null;

  // Collapsed: compact chip showing active port & zone
  if (!expanded) {
    return (
      <button
        type="button"
        onClick={() => setExpanded(true)}
        aria-label="Open Demo Simulation Panel"
        className={`fixed top-[76px] md:top-[134px] right-2 z-[450] inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-extrabold shadow-lg border border-white/60 ${statusPill.bg}`}
      >
        <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
        <StatusIcon className="w-3.5 h-3.5" aria-hidden="true" />
        <span className="max-w-[140px] truncate">{selectedPortName}</span>
      </button>
    );
  }

  const zoneButtons: Array<{
    tier: DemoZoneTier;
    label: string;
    activeClass: string;
    idleClass: string;
  }> = [
    {
      tier: 'SAFE',
      label: '🟢 Safe',
      activeClass: 'bg-[#16A34A] text-white border-[#15803D] shadow-sm',
      idleClass: 'bg-emerald-50 text-emerald-900 border-emerald-200 hover:bg-emerald-100',
    },
    {
      tier: 'CAUTION',
      label: '🟠 Caution',
      activeClass: 'bg-[#EA580C] text-white border-[#C2410C] shadow-sm',
      idleClass: 'bg-orange-50 text-orange-900 border-orange-200 hover:bg-orange-100',
    },
    {
      tier: 'RED',
      label: '🔴 Red Zone',
      activeClass: 'bg-[#DC2626] text-white border-[#B91C1C] shadow-sm',
      idleClass: 'bg-red-50 text-red-900 border-red-200 hover:bg-red-100',
    },
  ];

  return (
    <aside
      aria-label="Demo Simulation Panel"
      className="fixed top-20 md:top-[134px] right-3 z-[450] w-[330px] max-w-[calc(100vw-1.5rem)] rounded-xl border-2 border-slate-300 bg-white/95 backdrop-blur shadow-2xl text-slate-900 overflow-hidden max-h-[calc(100dvh-10rem)] overflow-y-auto"
    >
      {/* Header Bar */}
      <div className="flex items-center justify-between gap-2 bg-slate-900 text-white px-3 py-2.5">
        <button
          type="button"
          onClick={() => setExpanded(false)}
          className="flex items-center gap-2 text-left flex-1 min-w-0 font-bold text-xs tracking-wide"
        >
          <SlidersHorizontal className="w-4 h-4 text-sky-400 shrink-0" />
          <span className="truncate">Demo Simulation Panel</span>
          <ChevronUp className="w-4 h-4 ml-auto" />
        </button>
        <button
          type="button"
          onClick={toggleMute}
          title={soundMuted ? 'Unmute hazard chime' : 'Mute hazard chime'}
          className="p-1 rounded hover:bg-white/15"
        >
          {soundMuted ? (
            <VolumeX className="w-4 h-4 text-slate-400" />
          ) : (
            <Volume2 className="w-4 h-4 text-sky-300" />
          )}
        </button>
      </div>

      {/* Live Status Strip */}
      <div
        className={`px-3 py-1.5 flex items-center justify-between text-xs font-extrabold ${statusPill.bg}`}
      >
        <span className="inline-flex items-center gap-1.5">
          <StatusIcon className="w-4 h-4" />
          {statusPill.label}
        </span>
        <span className="tabular-nums">
          {coastalInfo
            ? `${coastalInfo.swell_height_m.toFixed(1)}m · ${coastalInfo.wind_knots.toFixed(0)} kn`
            : '...'}
        </span>
      </div>

      <div className="p-3 space-y-3 text-xs">
        {/* Karnataka Port Switcher */}
        <div>
          <label
            htmlFor="demo-port-select"
            className="block font-bold text-slate-700 uppercase tracking-wider text-[11px] mb-1"
          >
            Simulated Port (Karnataka Coast)
          </label>
          <select
            id="demo-port-select"
            value={selectedPortId}
            onChange={(e) => selectPort(e.target.value as DemoPortId)}
            className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-slate-50 font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600"
          >
            {DEMO_PORTS.map((port) => (
              <option key={port.id} value={port.id}>
                {port.name} ({port.lat.toFixed(4)}, {port.lon.toFixed(4)})
              </option>
            ))}
          </select>
        </div>

        {/* 3-Tier Hazard Zone Selector */}
        <div>
          <span className="block font-bold text-slate-700 uppercase tracking-wider text-[11px] mb-1">
            Hazard Zone Tier
          </span>
          <div className="grid grid-cols-3 gap-1.5">
            {zoneButtons.map((btn) => (
              <button
                key={btn.tier}
                type="button"
                onClick={() => selectZone(btn.tier)}
                aria-pressed={zoneTier === btn.tier}
                className={`px-2 py-2 rounded-md font-extrabold border text-[11px] transition ${
                  zoneTier === btn.tier ? btn.activeClass : btn.idleClass
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>
        </div>

        {/* Custom Coordinate Sliders */}
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 space-y-2">
          <div className="flex items-center justify-between font-bold text-slate-700">
            <span>Custom Coordinates</span>
            <button
              type="button"
              onClick={() => void syncLiveGps()}
              className="text-sky-700 hover:underline inline-flex items-center gap-1"
            >
              <Radio className="w-3 h-3" /> Live GPS
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="text-[10px] font-bold text-slate-500">Lat ({lat.toFixed(4)})</span>
              <input
                type="number"
                step="0.01"
                value={lat}
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  if (!Number.isNaN(v)) setCustomCoords(v, lon);
                }}
                className="w-full mt-0.5 px-2 py-1 rounded border border-slate-300 bg-white font-mono text-xs"
              />
              <input
                type="range"
                min={11.5}
                max={15.5}
                step={0.01}
                value={Math.min(15.5, Math.max(11.5, lat))}
                onChange={(e) => setCustomCoords(parseFloat(e.target.value), lon)}
                className="w-full mt-1 accent-sky-700"
              />
            </label>
            <label className="block">
              <span className="text-[10px] font-bold text-slate-500">Lon ({lon.toFixed(4)})</span>
              <input
                type="number"
                step="0.01"
                value={lon}
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  if (!Number.isNaN(v)) setCustomCoords(lat, v);
                }}
                className="w-full mt-0.5 px-2 py-1 rounded border border-slate-300 bg-white font-mono text-xs"
              />
              <input
                type="range"
                min={73.5}
                max={77.5}
                step={0.01}
                value={Math.min(77.5, Math.max(73.5, lon))}
                onChange={(e) => setCustomCoords(lat, parseFloat(e.target.value))}
                className="w-full mt-1 accent-sky-700"
              />
            </label>
          </div>
        </div>

        {coastalInfo && (
          <div className="rounded-lg border border-slate-200 p-2 text-[11px] font-semibold text-slate-700 space-y-1">
            <p className="font-bold text-slate-900">
              {status === 'DANGER'
                ? '🔴 Cyclone / Maritime Border breach alert'
                : status === 'CAUTION'
                  ? '🟠 Elevated swells & choppy bar conditions—small craft exercise caution'
                  : status === 'INLAND'
                    ? '📍 Inland position — no sea hazard at this coordinate'
                    : '🟢 Visibility Good · Safe Harbor Operations'}
            </p>
          </div>
        )}

        {/* PostGIS Distance Metrics */}
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 space-y-1">
          <div className="flex items-center justify-between font-bold text-slate-700">
            <span className="inline-flex items-center gap-1">
              <Compass className="w-3.5 h-3.5 text-sky-700" />
              Harbor / Coast Distance
            </span>
            <span className="tabular-nums text-slate-900">
              {loadingCoastal ? '...' : `${coastalInfo?.distance_to_coast_km.toFixed(1) ?? '0.6'} km`}
            </span>
          </div>
          <div className="flex items-center justify-between text-slate-600 font-semibold">
            <span>{coastalInfo?.is_inland ? 'Marine Boundary Dist' : 'Border Proximity'}</span>
            <span className="tabular-nums">
              {loadingCoastal ? '...' : `${coastalInfo?.nearest_border_km.toFixed(1) ?? '—'} km`}
            </span>
          </div>
          <p className="text-[11px] text-slate-600 pt-0.5">
            Active Port: <strong className="text-slate-900">{coastalInfo?.nearest_harbour_name ?? selectedPortName}</strong>
          </p>
        </div>

        {/* Active Check-Out Trip Timer Override (Backend expected_return_at) */}
        {user?.role !== 'coast_guard' && (
          <div className="rounded-lg border border-sky-200 bg-sky-50/70 p-2.5 space-y-2">
            <div className="flex items-center justify-between font-bold text-slate-800 text-[11px]">
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-sky-700" aria-hidden="true" />
                Check-Out Timer Control
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1">
              <button
                type="button"
                disabled={timerBusy}
                onClick={() => void handleOverrideTrip(60)}
                className="px-1.5 py-1.5 rounded bg-white border border-slate-300 font-bold text-[10px] hover:border-sky-600 disabled:opacity-50"
              >
                Set 1 min left
              </button>
              <button
                type="button"
                disabled={timerBusy}
                onClick={() => void handleOverrideTrip(10)}
                className="px-1.5 py-1.5 rounded bg-amber-100 border border-amber-400 text-amber-950 font-bold text-[10px] hover:bg-amber-200 disabled:opacity-50"
              >
                Set 10 sec left
              </button>
              <button
                type="button"
                disabled={timerBusy}
                onClick={() => void handleOverrideTrip(0)}
                className="px-1.5 py-1.5 rounded bg-red-600 text-white font-bold text-[10px] hover:bg-red-700 disabled:opacity-50"
              >
                Force Overdue
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const mins = Math.max(0, Number(timerMinutesInput) || 0);
                void handleOverrideTrip(Math.round(mins * 60));
              }}
              className="flex items-center gap-1.5"
            >
              <input
                type="number"
                min={0}
                max={1440}
                step={0.5}
                value={timerMinutesInput}
                onChange={(e) => setTimerMinutesInput(e.target.value)}
                aria-label="Override remaining minutes"
                className="flex-1 px-2 py-1 rounded border border-slate-300 bg-white font-mono text-[11px]"
              />
              <button
                type="submit"
                disabled={timerBusy}
                className="px-2.5 py-1 rounded bg-slate-900 text-white font-bold text-[10px] hover:bg-slate-800 disabled:opacity-50"
              >
                Set min
              </button>
            </form>
            {timerStatusMsg && (
              <p className="text-[10px] font-semibold text-slate-800">{timerStatusMsg}</p>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
