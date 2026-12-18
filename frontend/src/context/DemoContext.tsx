import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  fetchCoastalDistance,
  getBrowserPosition,
  type CoastalDistanceOut,
} from '../services/api';

export type DemoZoneTier = 'SAFE' | 'CAUTION' | 'RED';

export type DemoPortId =
  | 'old_mangaluru'
  | 'malpe'
  | 'karwar'
  | 'honnavar'
  | 'bhatkal';

export interface DemoPortPreset {
  id: DemoPortId;
  name: string;
  shortName: string;
  lat: number;
  lon: number;
}

export const DEMO_PORTS: DemoPortPreset[] = [
  {
    id: 'old_mangaluru',
    name: 'Old Mangaluru Port (Bunder)',
    shortName: 'Old Mangaluru',
    lat: 12.8536,
    lon: 74.8325,
  },
  {
    id: 'malpe',
    name: 'Malpe Fishing Harbor',
    shortName: 'Malpe',
    lat: 13.3489,
    lon: 74.6812,
  },
  {
    id: 'karwar',
    name: 'Karwar Port',
    shortName: 'Karwar',
    lat: 14.8015,
    lon: 74.1297,
  },
  {
    id: 'honnavar',
    name: 'Honnavar Harbor',
    shortName: 'Honnavar',
    lat: 14.2798,
    lon: 74.4439,
  },
  {
    id: 'bhatkal',
    name: 'Bhatkal Port',
    shortName: 'Bhatkal',
    lat: 13.9667,
    lon: 74.5333,
  },
];

export type DemoScenarioId =
  | 'old_mangaluru_safe'
  | 'old_mangaluru_caution'
  | 'offshore_danger'
  | 'malpe_safe'
  | 'mysuru_inland'
  | 'custom'
  | 'live';

export interface DemoScenarioPreset {
  id: Exclude<DemoScenarioId, 'custom' | 'live'>;
  label: string;
  shortLabel: string;
  lat: number;
  lon: number;
  description: string;
}

export const DEMO_SCENARIOS: DemoScenarioPreset[] = [
  {
    id: 'old_mangaluru_safe',
    label: '🟢 Safe Zone — Old Mangaluru Port (Inner Harbor)',
    shortLabel: 'Old Mangaluru Safe (1.1m)',
    lat: 12.8536,
    lon: 74.8325,
    description: 'Swell 1.1m, Wind 11 kn WNW, Visibility Good, Harbor Distance 0.6 km',
  },
  {
    id: 'old_mangaluru_caution',
    label: '🟠 Caution Zone — Old Mangaluru Outer Shoal (~8 km)',
    shortLabel: 'Outer Shoal Caution (2.3m)',
    lat: 12.845,
    lon: 74.76,
    description: 'Swell 2.3m, Wind 22 kn WSW — choppy bar mouth advisory',
  },
  {
    id: 'offshore_danger',
    label: '🔴 Red Zone — Deep Sea Cyclone / Boundary (~28 km)',
    shortLabel: 'Cyclone Red Zone (3.9m)',
    lat: 12.82,
    lon: 74.58,
    description: 'Swell 3.9m, Wind 35 kn — active cyclone / maritime border breach alert',
  },
];

const DEMO_LOCATION_STORAGE_KEY = 'matsya_demo_location';

function playHazardAlertChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    ctx.resume().catch(() => {});
    const notes = [880, 660, 880, 987.77];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.001, ctx.currentTime + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + idx * 0.14 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.14 + 0.13);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + idx * 0.14);
      osc.stop(ctx.currentTime + idx * 0.14 + 0.14);
    });
    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 900);
  } catch {
    // Browser autoplay guard or unsupported audio context
  }
}

interface StoredDemoState {
  portId: DemoPortId;
  zoneTier: DemoZoneTier;
  scenarioId?: DemoScenarioId;
  coordSource?: 'browser' | 'simulated';
  isSimulating?: boolean;
  lat: number;
  lon: number;
}

function getZoneCoordinates(port: DemoPortPreset, tier: DemoZoneTier): { lat: number; lon: number } {
  if (tier === 'SAFE') {
    return { lat: port.lat, lon: port.lon };
  }
  if (tier === 'CAUTION') {
    if (port.id === 'old_mangaluru') {
      return { lat: 12.845, lon: 74.76 };
    }
    return {
      lat: Number((port.lat - 0.0086).toFixed(4)),
      lon: Number((port.lon - 0.0725).toFixed(4)),
    };
  }
  if (port.id === 'old_mangaluru') {
    return { lat: 12.82, lon: 74.58 };
  }
  return {
    lat: Number((port.lat - 0.0336).toFixed(4)),
    lon: Number((port.lon - 0.2525).toFixed(4)),
  };
}

function readInitialDemoState(): StoredDemoState {
  const defaultPort = DEMO_PORTS[0]; // Old Mangaluru Port (Bunder)
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(DEMO_LOCATION_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<StoredDemoState>;
        const port = DEMO_PORTS.find((p) => p.id === parsed.portId) ?? defaultPort;
        const tier: DemoZoneTier =
          parsed.zoneTier === 'CAUTION' || parsed.zoneTier === 'RED' || parsed.zoneTier === 'SAFE'
            ? parsed.zoneTier
            : 'SAFE';
        if (typeof parsed.lat === 'number' && typeof parsed.lon === 'number') {
          return {
            portId: port.id,
            zoneTier: tier,
            scenarioId: parsed.scenarioId,
            coordSource: parsed.coordSource === 'browser' ? 'browser' : 'simulated',
            isSimulating: Boolean(parsed.isSimulating),
            lat: parsed.lat,
            lon: parsed.lon,
          };
        }
      }
    } catch {
      // Fall back to Old Mangaluru Port
    }
  }
  return {
    portId: defaultPort.id,
    zoneTier: 'SAFE',
    lat: defaultPort.lat,
    lon: defaultPort.lon,
  };
}

// Same shoreline baseline as the backend's PostGIS query, [lat, lon].
const COAST_BASELINE: [number, number][] = [
  [12.8536, 74.8325],
  [13.3489, 74.6812],
  [13.621, 74.69],
  [13.9667, 74.5333],
  [14.2798, 74.4439],
  [14.8015, 74.1297],
];

/** Offline stand-in for ST_Distance: nearest point on the baseline, flat-earth per segment. */
function distanceToCoastKm(lat: number, lon: number): number {
  const kx = 111.32 * Math.cos((lat * Math.PI) / 180);
  const ky = 110.6;
  let best = Infinity;
  for (let i = 1; i < COAST_BASELINE.length; i += 1) {
    const ax = (COAST_BASELINE[i - 1][1] - lon) * kx;
    const ay = (COAST_BASELINE[i - 1][0] - lat) * ky;
    const dx = (COAST_BASELINE[i][1] - lon) * kx - ax;
    const dy = (COAST_BASELINE[i][0] - lat) * ky - ay;
    const u = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy)));
    best = Math.min(best, Math.hypot(ax + u * dx, ay + u * dy));
  }
  return Math.round(best * 10) / 10;
}

function buildPortZoneTelemetry(
  port: DemoPortPreset,
  tier: DemoZoneTier | null,
  lat: number,
  lon: number,
): CoastalDistanceOut {
  const distCoast = distanceToCoastKm(lat, lon);
  const approxCoastLon = 74.85 - Math.max(0, lat - 12.85) * 0.36;
  const isInland = lon > approxCoastLon + 0.18 && distCoast > 20;

  if (isInland) {
    return {
      lat,
      lon,
      is_inland: true,
      nearest_harbour_name: port.name,
      distance_to_coast_km: distCoast,
      nearest_border_km: Math.round((distCoast + 22.2) * 10) / 10,
      zone_status: 'INLAND',
      swell_height_m: 1.4,
      wind_knots: 11,
      advisory_summary: `Inland location (${distCoast.toFixed(1)} km from ${port.name}). Swells at ${port.name} are 1.4 meters, wind speed 11 knots.`,
    };
  }

  const effectiveTier: DemoZoneTier =
    tier ??
    (distCoast >= 20 ? 'RED' : distCoast >= 5 ? 'CAUTION' : 'SAFE');

  if (effectiveTier === 'RED') {
    return {
      lat,
      lon,
      is_inland: false,
      nearest_harbour_name: port.name,
      distance_to_coast_km: distCoast < 1 ? 28.0 : distCoast,
      nearest_border_km: 3.2,
      zone_status: 'DANGER',
      swell_height_m: 3.9,
      wind_knots: 35,
      advisory_summary:
        `According to INCOIS High Wave Warning (Alert ID: INC-2026-042) and IMD Cyclone Advisory: Swells offshore near ${port.name} are 3.9 meters, wind speed 35 knots. Cyclone / Maritime Border breach alert — return to harbour immediately.`,
    };
  }

  if (effectiveTier === 'CAUTION') {
    return {
      lat,
      lon,
      is_inland: false,
      nearest_harbour_name: port.name,
      distance_to_coast_km: distCoast < 1 ? 8.0 : distCoast,
      nearest_border_km: 14.2,
      zone_status: 'CAUTION',
      swell_height_m: 2.3,
      wind_knots: 22,
      advisory_summary:
        `Elevated swells & choppy bar conditions—small craft exercise caution. Swells off ${port.name} are 2.3 meters, wind speed 22 knots WSW (moderate cross-currents).`,
    };
  }

  return {
    lat,
    lon,
    is_inland: false,
    nearest_harbour_name: port.name,
    distance_to_coast_km: distCoast < 0.8 ? 0.6 : distCoast,
    nearest_border_km: 22.4,
    zone_status: 'SAFE',
    swell_height_m: 1.1,
    wind_knots: 11,
    advisory_summary:
      `According to INCOIS High Wave Warning (Alert ID: INC-2026-042) and IMD Cyclone Advisory: Swells at ${port.name} are 1.1 meters, wind speed 11 knots WNW. Visibility Good — safe harbour operations.`,
  };
}

interface DemoContextValue {
  scenarioId: DemoScenarioId;
  selectedPortId: DemoPortId;
  selectedPortName: string;
  zoneTier: DemoZoneTier;
  lat: number;
  lon: number;
  coordSource: 'browser' | 'simulated';
  /** True only after someone picks a scenario, port, zone, or types coordinates in this session. */
  isSimulating: boolean;
  /** Position to put in an SOS: the chosen simulation, else real GPS, else nothing. */
  getSosPosition: () => Promise<{ lat: number | null; lon: number | null }>;
  coastalInfo: CoastalDistanceOut | null;
  loadingCoastal: boolean;
  soundMuted: boolean;
  toggleMute: () => void;
  selectPort: (portId: DemoPortId) => void;
  selectZone: (tier: DemoZoneTier) => void;
  selectScenario: (id: Exclude<DemoScenarioId, 'custom' | 'live'>) => void;
  setCustomCoords: (lat: number, lon: number) => void;
  syncLiveGps: () => Promise<{ lat: number; lon: number }>;
}

const DemoContext = createContext<DemoContextValue | undefined>(undefined);

export const DemoProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [initial] = useState<StoredDemoState>(readInitialDemoState);
  const [selectedPortId, setSelectedPortId] = useState<DemoPortId>(initial.portId);
  const [zoneTier, setZoneTier] = useState<DemoZoneTier>(initial.zoneTier);
  const [scenarioId, setScenarioId] = useState<DemoScenarioId>(
    initial.scenarioId ??
      (initial.zoneTier === 'RED'
        ? 'offshore_danger'
        : initial.zoneTier === 'CAUTION'
          ? 'old_mangaluru_caution'
          : 'old_mangaluru_safe'),
  );
  const [lat, setLat] = useState<number>(initial.lat);
  const [lon, setLon] = useState<number>(initial.lon);
  const [coordSource, setCoordSource] = useState<'browser' | 'simulated'>(
    initial.coordSource ?? 'simulated',
  );
  const [presetLocked, setPresetLocked] = useState<boolean>(
    initial.scenarioId !== 'mysuru_inland' && initial.scenarioId !== 'custom' && initial.coordSource !== 'browser',
  );
  const [coastalInfo, setCoastalInfo] = useState<CoastalDistanceOut | null>(() => {
    const port = DEMO_PORTS.find((p) => p.id === initial.portId) ?? DEMO_PORTS[0];
    return buildPortZoneTelemetry(port, initial.zoneTier, initial.lat, initial.lon);
  });
  const [loadingCoastal, setLoadingCoastal] = useState<boolean>(false);
  const [soundMuted, setSoundMuted] = useState<boolean>(false);
  const [isSimulating, setIsSimulating] = useState<boolean>(initial.isSimulating ?? false);

  const selectedPort = DEMO_PORTS.find((p) => p.id === selectedPortId) ?? DEMO_PORTS[0];
  const activeLocationLabel =
    scenarioId === 'mysuru_inland'
      ? 'Mysuru (Inland)'
      : scenarioId === 'custom'
        ? `Custom (${lat.toFixed(2)}°N, ${lon.toFixed(2)}°E)`
        : selectedPort.name;

  // Sync active demo location to localStorage and listen for cross-tab updates
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(
        DEMO_LOCATION_STORAGE_KEY,
        JSON.stringify({
          portId: selectedPortId,
          zoneTier,
          scenarioId,
          coordSource,
          isSimulating,
          lat,
          lon,
        }),
      );
    } catch {
      // Ignore private storage errors
    }
  }, [selectedPortId, zoneTier, scenarioId, coordSource, isSimulating, lat, lon]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onStorage = (ev: StorageEvent) => {
      if (ev.key !== DEMO_LOCATION_STORAGE_KEY || !ev.newValue) return;
      try {
        const parsed = JSON.parse(ev.newValue) as Partial<StoredDemoState>;
        if (typeof parsed.lat === 'number' && typeof parsed.lon === 'number') {
          if (parsed.portId && DEMO_PORTS.some((p) => p.id === parsed.portId)) {
            setSelectedPortId(parsed.portId);
          }
          if (parsed.zoneTier === 'SAFE' || parsed.zoneTier === 'CAUTION' || parsed.zoneTier === 'RED') {
            setZoneTier(parsed.zoneTier);
          }
          if (parsed.scenarioId) setScenarioId(parsed.scenarioId);
          setLat(parsed.lat);
          setLon(parsed.lon);
          setCoordSource(parsed.coordSource === 'browser' ? 'browser' : 'simulated');
        }
      } catch {
        // Ignore malformed storage events
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoadingCoastal(true);
    const localPreset = buildPortZoneTelemetry(
      selectedPort,
      presetLocked ? zoneTier : null,
      lat,
      lon,
    );

    fetchCoastalDistance(lat, lon)
      .then((res) => {
        if (cancelled) return;
        if (presetLocked) {
          // Keep selected port/zone telemetry exact while refreshing PostGIS distances when non-inland
          setCoastalInfo({
            ...localPreset,
            distance_to_coast_km:
              zoneTier === 'SAFE' && localPreset.distance_to_coast_km === 0.6
                ? 0.6
                : res.distance_to_coast_km || localPreset.distance_to_coast_km,
            nearest_border_km: res.nearest_border_km || localPreset.nearest_border_km,
          });
          if (zoneTier === 'RED' && !soundMuted) {
            playHazardAlertChime();
          }
        } else {
          setCoastalInfo(res);
          if (res.zone_status === 'DANGER' && !soundMuted) {
            playHazardAlertChime();
          }
        }
      })
      .catch(() => {
        if (cancelled) return;
        setCoastalInfo(localPreset);
        if (localPreset.zone_status === 'DANGER' && !soundMuted) {
          playHazardAlertChime();
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingCoastal(false);
      });

    return () => {
      cancelled = true;
    };
  }, [lat, lon, soundMuted, presetLocked, zoneTier, selectedPort]);

  const selectPort = useCallback(
    (portId: DemoPortId) => {
      const port = DEMO_PORTS.find((p) => p.id === portId) ?? DEMO_PORTS[0];
      const coords = getZoneCoordinates(port, zoneTier);
      setSelectedPortId(port.id);
      setScenarioId(port.id === 'malpe' && zoneTier === 'SAFE' ? 'malpe_safe' : 'custom');
      setLat(coords.lat);
      setLon(coords.lon);
      setCoordSource('simulated');
      setPresetLocked(true);
      setIsSimulating(true);
      setCoastalInfo(buildPortZoneTelemetry(port, zoneTier, coords.lat, coords.lon));
    },
    [zoneTier],
  );

  const selectZone = useCallback(
    (tier: DemoZoneTier) => {
      const port = DEMO_PORTS.find((p) => p.id === selectedPortId) ?? DEMO_PORTS[0];
      const coords = getZoneCoordinates(port, tier);
      setZoneTier(tier);
      setScenarioId(
        tier === 'RED'
          ? 'offshore_danger'
          : tier === 'CAUTION'
            ? 'old_mangaluru_caution'
            : 'old_mangaluru_safe',
      );
      setLat(coords.lat);
      setLon(coords.lon);
      setCoordSource('simulated');
      setPresetLocked(true);
      setIsSimulating(true);
      setCoastalInfo(buildPortZoneTelemetry(port, tier, coords.lat, coords.lon));
    },
    [selectedPortId],
  );

  const selectScenario = useCallback((id: Exclude<DemoScenarioId, 'custom' | 'live'>) => {
    if (id === 'old_mangaluru_safe') {
      const port = DEMO_PORTS[0];
      setSelectedPortId(port.id);
      setZoneTier('SAFE');
      setScenarioId(id);
      setLat(port.lat);
      setLon(port.lon);
      setPresetLocked(true);
    } else if (id === 'old_mangaluru_caution') {
      const port = DEMO_PORTS[0];
      const coords = getZoneCoordinates(port, 'CAUTION');
      setSelectedPortId(port.id);
      setZoneTier('CAUTION');
      setScenarioId(id);
      setLat(coords.lat);
      setLon(coords.lon);
      setPresetLocked(true);
    } else if (id === 'offshore_danger') {
      const port = DEMO_PORTS[0];
      const coords = getZoneCoordinates(port, 'RED');
      setSelectedPortId(port.id);
      setZoneTier('RED');
      setScenarioId(id);
      setLat(coords.lat);
      setLon(coords.lon);
      setPresetLocked(true);
    } else if (id === 'malpe_safe') {
      const port = DEMO_PORTS[1];
      setSelectedPortId(port.id);
      setZoneTier('SAFE');
      setScenarioId(id);
      setLat(port.lat);
      setLon(port.lon);
      setPresetLocked(true);
    } else if (id === 'mysuru_inland') {
      setScenarioId(id);
      setLat(12.2958);
      setLon(76.6394);
      setPresetLocked(false);
    }
    setCoordSource('simulated');
    setIsSimulating(true);
  }, []);

  const setCustomCoords = useCallback((nextLat: number, nextLon: number) => {
    setScenarioId('custom');
    setLat(Number(nextLat.toFixed(4)));
    setLon(Number(nextLon.toFixed(4)));
    setCoordSource('simulated');
    setPresetLocked(false);
    setIsSimulating(true);
  }, []);

  const syncLiveGps = useCallback(async () => {
    const pos = await getBrowserPosition();
    setIsSimulating(false);
    setPresetLocked(false);
    setScenarioId(pos.source === 'browser' ? 'live' : 'old_mangaluru_safe');
    setLat(pos.lat);
    setLon(pos.lon);
    setCoordSource(pos.source === 'browser' ? 'browser' : 'simulated');
    return { lat: pos.lat, lon: pos.lon };
  }, []);

  const toggleMute = useCallback(() => {
    setSoundMuted((m) => !m);
  }, []);

  const getSosPosition = useCallback(async (): Promise<{
    lat: number | null;
    lon: number | null;
  }> => {
    if (isSimulating) {
      return { lat, lon };
    }
    const pos = await getBrowserPosition();
    if (pos.source === 'browser') {
      return { lat: pos.lat, lon: pos.lon };
    }
    return { lat: null, lon: null };
  }, [isSimulating, lat, lon]);

  return (
    <DemoContext.Provider
      value={{
        scenarioId,
        selectedPortId,
        selectedPortName: activeLocationLabel,
        zoneTier,
        lat,
        lon,
        coordSource,
        isSimulating,
        getSosPosition,
        coastalInfo,
        loadingCoastal,
        soundMuted,
        toggleMute,
        selectPort,
        selectZone,
        selectScenario,
        setCustomCoords,
        syncLiveGps,
      }}
    >
      {children}
    </DemoContext.Provider>
  );
};

export function useDemo(): DemoContextValue {
  const ctx = useContext(DemoContext);
  if (!ctx) {
    throw new Error('useDemo must be used inside DemoProvider');
  }
  return ctx;
}
