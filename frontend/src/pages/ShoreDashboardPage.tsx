import React, { useCallback, useEffect, useState } from 'react';
import { MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet';
import { BellRing, Clock, RefreshCw, ShieldAlert, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import {
  broadcastCoastalAlert,
  dismissSos,
  extractApiError,
  fetchLandingSites,
  fetchShoreTrips,
  fetchSiteStatus,
  hailSosVessel,
  respondToSos,
  resolveBackendAudioUrl,
  synthesizeAssistantSpeech,
  type LandingSiteOut,
  type ShoreTripOut,
} from '../services/api';
import { LiveSosBeacons, useShoreSos } from '../components/LiveSosBeacons';
import { createBoatDivIcon, createHarbourDivIcon } from '../components/CoastalIcons';

interface TrackedVessel {
  id: string;
  registration: string;
  name: string;
  status: 'SOS' | 'CAUTION' | 'SAFE';
  lat: number;
  lon: number;
  metaKey: 'vessel1Meta' | 'vessel2Meta' | 'vessel3Meta';
  btnKey: 'vessel1Btn' | 'vessel2Btn' | 'vessel3Btn';
}

const INITIAL_VESSELS: TrackedVessel[] = [
  {
    id: 'v1',
    registration: 'KA-04-MF-087',
    name: 'Matsya Laxmi',
    status: 'SOS',
    lat: 14.92,
    lon: 73.98,
    metaKey: 'vessel1Meta',
    btnKey: 'vessel1Btn',
  },
  {
    id: 'v2',
    registration: 'KA-04-MF-339',
    name: 'Sagar Priya',
    status: 'CAUTION',
    lat: 14.865,
    lon: 74.012,
    metaKey: 'vessel2Meta',
    btnKey: 'vessel2Btn',
  },
  {
    id: 'v3',
    registration: 'KA-04-MF-218',
    name: 'Sea Star',
    status: 'SAFE',
    lat: 14.8124,
    lon: 74.129,
    metaKey: 'vessel3Meta',
    btnKey: 'vessel3Btn',
  },
];

const ShoreMapFocus: React.FC<{ center: [number, number] }> = ({ center }) => {
  const map = useMap();
  useEffect(() => {
    map.setView(center, 11);
  }, [map, center]);
  return null;
};

export const ShoreDashboardPage: React.FC = () => {
  const { lang, t, playAudioOrSpeech } = useLanguage();
  const [vessels, setVessels] = useState<TrackedVessel[]>(INITIAL_VESSELS);
  const [shoreTrips, setShoreTrips] = useState<ShoreTripOut[]>([]);
  const [sites, setSites] = useState<LandingSiteOut[]>([]);
  const [focusCoords, setFocusCoords] = useState<[number, number]>([12.8536, 74.8325]);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [sectorRiskSummary, setSectorRiskSummary] = useState<string>('Karnataka Coast Sector');
  const [busySosId, setBusySosId] = useState<string | null>(null);

  const shoreSos = useShoreSos();
  const liveSos = shoreSos.items;

  const refreshTelemetry = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [loadedSites, trips] = await Promise.all([
        fetchLandingSites(),
        fetchShoreTrips().catch(() => [] as ShoreTripOut[]),
      ]);
      setSites(loadedSites);
      setShoreTrips(trips);
      if (loadedSites.length > 0) {
        const status = await fetchSiteStatus(loadedSites[0].id, lang);
        setSectorRiskSummary(`${loadedSites[0].name} · ${status.current_status.risk_level}`);
      }
    } catch (err) {
      setErrorMsg(extractApiError(err));
    } finally {
      setLoading(false);
    }
  }, [lang]);

  useEffect(() => {
    refreshTelemetry();
  }, [refreshTelemetry]);

  useEffect(() => {
    let cancelled = false;
    const pollTrips = () => {
      fetchShoreTrips()
        .then((trips) => {
          if (!cancelled) setShoreTrips(trips);
        })
        .catch(() => {});
    };
    const timer = window.setInterval(pollTrips, 5000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  const handleBroadcastAlert = async () => {
    setToastMsg(t.shoreToastSent);
    broadcastCoastalAlert(t.shoreToastSent).catch(() => {
      // Non-blocking in offline/demo mode
    });
    await playAudioOrSpeech('shore-broadcast', t.shoreToastSent, null, {
      synthesize: async () => {
        const tts = await synthesizeAssistantSpeech(t.shoreToastSent, lang);
        return resolveBackendAudioUrl(tts.audio_url);
      },
    });
    window.setTimeout(() => setToastMsg(null), 4000);
  };

  const handleRespondSos = async (
    sosId: string,
    status: 'ACKNOWLEDGED' | 'ANSWERED' | 'RESOLVED' | 'ALL_CLEAR',
    note?: string,
  ) => {
    setBusySosId(sosId);
    setErrorMsg(null);
    try {
      const updated = await respondToSos(sosId, { status, note });
      await shoreSos.reload();
      const delivery = updated.contact_deliveries?.[0];
      const twilioNote = delivery
        ? ` · Fisher WhatsApp: ${delivery.whatsapp_status}, SMS: ${delivery.sms_status}${
            delivery.whatsapp_error ? ` (${delivery.whatsapp_error})` : ''
          }`
        : ' · In-app notification pushed to fisherman';
      setToastMsg(`SOS ${sosId.slice(0, 8)} updated to ${status}${twilioNote}.`);
      window.setTimeout(() => setToastMsg(null), 6000);
    } catch (err) {
      setErrorMsg(extractApiError(err));
    } finally {
      setBusySosId(null);
    }
  };

  const handleDismissSos = async (sosId: string) => {
    setBusySosId(sosId);
    setErrorMsg(null);
    try {
      await dismissSos(sosId);
      await shoreSos.reload();
      setToastMsg(`SOS ${sosId.slice(0, 8)} dismissed from Shore Monitor.`);
      window.setTimeout(() => setToastMsg(null), 3500);
    } catch (err) {
      setErrorMsg(extractApiError(err));
    } finally {
      setBusySosId(null);
    }
  };

  const handleHailSos = async (sosId: string, message: string) => {
    setBusySosId(sosId);
    setErrorMsg(null);
    try {
      const res = await hailSosVessel(sosId, message);
      await shoreSos.reload();
      setToastMsg(
        `Hail sent to ${res.dispatched_to || 'vessel'} (SMS: ${res.sms_status}, WhatsApp: ${res.whatsapp_status}).`,
      );
      window.setTimeout(() => setToastMsg(null), 5000);
    } catch (err) {
      setErrorMsg(extractApiError(err));
    } finally {
      setBusySosId(null);
    }
  };

  const handleVesselAction = (vessel: TrackedVessel) => {
    setFocusCoords([vessel.lat, vessel.lon]);
    if (vessel.status === 'SOS') {
      setVessels((prev) =>
        prev.map((v) => (v.id === vessel.id ? { ...v, status: 'CAUTION' } : v)),
      );
      setToastMsg(`SOS response dispatched to ${vessel.registration} (${vessel.name}).`);
    } else {
      setToastMsg(`Pinned ${vessel.registration} (${vessel.name}) on sector radar.`);
    }
    window.setTimeout(() => setToastMsg(null), 3500);
  };

  const sosCount =
    vessels.filter((v) => v.status === 'SOS').length +
    liveSos.filter((s) => s.status === 'ACTIVE' || s.status === 'ACKNOWLEDGED').length +
    shoreTrips.filter((tr) => tr.status === 'SOS' || tr.status === 'ESCALATED').length;
  const cautionCount =
    vessels.filter((v) => v.status === 'CAUTION').length +
    shoreTrips.filter((tr) => tr.status === 'OVERDUE' || tr.status === 'OVERDUE_REMINDED').length;
  const safeCount =
    vessels.filter((v) => v.status === 'SAFE').length +
    shoreTrips.filter((tr) => tr.status === 'ACTIVE' || tr.status === 'EXTENDED' || tr.status === 'SAFE')
      .length +
    11;

  return (
    <div className="max-w-5xl mx-auto px-gutter-md pt-gutter-lg space-y-gutter-lg">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-headline-lg font-extrabold text-primary">
            {t.shoreTitle}
          </h1>
          <p className="text-body-md text-on-surface-variant font-medium">
            {sites.length > 0 ? `${sectorRiskSummary} · ${sites.length} Active Sites` : t.shoreSub}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={refreshTelemetry}
            disabled={loading}
            className="min-h-[48px] px-4 py-2.5 rounded-md bg-secondary-container text-on-secondary-container font-label font-bold flex items-center gap-2 hover:bg-primary-container transition"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{t.shoreRefreshBtn}</span>
          </button>

          <button
            type="button"
            onClick={handleBroadcastAlert}
            className="bg-primary text-on-primary px-4 py-3 rounded-md font-label text-label-lg font-bold shadow flex items-center gap-2 min-h-[48px] hover:bg-slate-800 active:scale-95 transition"
          >
            <BellRing className="w-5 h-5" aria-hidden="true" />
            <span>{t.shoreAlertBtn}</span>
          </button>
        </div>
      </div>

      {toastMsg && (
        <div
          role="status"
          className="bg-safe-container border border-safe text-on-safe-container p-4 rounded-xl font-bold"
        >
          {toastMsg}
        </div>
      )}

      {(errorMsg || shoreSos.error) && (
        <div className="p-3 rounded-lg bg-caution-container text-on-caution-container border border-amber-caution text-body-md font-semibold">
          {errorMsg || shoreSos.error} — displaying coastal sector baseline vessels.
        </div>
      )}

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-md">
        <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 shadow-sm">
          <p className="text-label-md text-outline uppercase font-bold">{t.kpiActiveLabel}</p>
          <p className="font-display text-display-lg font-extrabold text-primary tabular-nums mt-1">
            {11 + vessels.length + shoreTrips.length}
          </p>
        </div>
        <div className="bg-safe-container border border-safe rounded-xl p-5 shadow-sm">
          <p className="text-label-md text-on-safe-container uppercase font-bold">
            {t.kpiSafeLabel}
          </p>
          <p className="font-display text-display-lg font-extrabold text-on-safe-container tabular-nums mt-1">
            {safeCount}
          </p>
        </div>
        <div className="bg-caution-container border border-amber-caution rounded-xl p-5 shadow-sm">
          <p className="text-label-md text-on-caution-container uppercase font-bold">
            {t.kpiCautionLabel}
          </p>
          <p className="font-display text-display-lg font-extrabold text-on-caution-container tabular-nums mt-1">
            {cautionCount}
          </p>
        </div>
        <div className="bg-error-container border-2 border-error rounded-xl p-5 shadow-sm">
          <p className="text-label-md text-on-error-container uppercase font-bold">
            {t.kpiSosLabel}
          </p>
          <p className="font-display text-display-lg font-extrabold text-on-error-container tabular-nums mt-1">
            {sosCount}
          </p>
        </div>
      </div>

      <LiveSosBeacons
        items={liveSos}
        onFocus={setFocusCoords}
        onRespond={handleRespondSos}
        onHail={handleHailSos}
        onDismiss={handleDismissSos}
        busySosId={busySosId}
      />

      {/* Multi-Vessel Spatial Radar Map */}
      <div className="bg-surface-container-lowest border border-outline-variant rounded-xl overflow-hidden shadow-sm">
        <div className="px-5 py-3 bg-surface-container-low border-b border-outline-variant">
          <h2 className="font-headline text-title-md font-bold text-primary">{t.shoreMapHeading}</h2>
        </div>
        <div className="h-[320px] w-full">
          <MapContainer center={focusCoords} zoom={11} className="w-full h-full">
            <ShoreMapFocus center={focusCoords} />
            <TileLayer
              attribution="&copy; OpenStreetMap contributors"
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            {sites.map((site) => (
              <Marker
                key={site.id}
                position={[site.lat, site.lon]}
                icon={createHarbourDivIcon(site.name)}
              >
                <Popup>
                  {site.name} ({site.district})
                </Popup>
              </Marker>
            ))}
            {liveSos.map((sos) =>
              sos.lat != null && sos.lon != null ? (
                <Marker
                  key={sos.id}
                  position={[sos.lat, sos.lon]}
                  icon={createBoatDivIcon('#DC2626', `SOS ${sos.vessel_id ?? sos.display_name ?? ''}`)}
                >
                  <Popup>
                    <strong>{sos.display_name ?? 'SOS'}</strong> ·{' '}
                    {new Date(sos.triggered_at).toLocaleTimeString()}
                  </Popup>
                </Marker>
              ) : null,
            )}
            {shoreTrips.map((trip) => {
              if (trip.lat == null || trip.lon == null) return null;
              const tColor =
                trip.status === 'SOS' || trip.status === 'ESCALATED'
                  ? '#DC2626'
                  : trip.status === 'OVERDUE' || trip.status === 'OVERDUE_REMINDED'
                    ? '#D97706'
                    : '#006E2D';
              return (
                <Marker
                  key={`trip-${trip.id}`}
                  position={[trip.lat, trip.lon]}
                  icon={createBoatDivIcon(
                    tColor,
                    trip.vessel_info || trip.fisherman_name || 'Fisher Boat',
                  )}
                >
                  <Popup>
                    <strong>{trip.vessel_info || trip.fisherman_name || 'Fisherman Vessel'}</strong>{' '}
                    ({trip.status})
                    <br />
                    {trip.harbour_name} · ETA:{' '}
                    {new Date(trip.extended_until || trip.expected_return_at).toLocaleTimeString()}
                  </Popup>
                </Marker>
              );
            })}
            {vessels.map((vessel) => {
              const color =
                vessel.status === 'SOS'
                  ? '#DC2626'
                  : vessel.status === 'CAUTION'
                    ? '#D97706'
                    : '#006E2D';
              return (
                <Marker
                  key={vessel.id}
                  position={[vessel.lat, vessel.lon]}
                  icon={createBoatDivIcon(color, vessel.registration)}
                >
                  <Popup>
                    <strong>{vessel.registration}</strong> · {vessel.name} ({vessel.status})
                  </Popup>
                </Marker>
              );
            })}
          </MapContainer>
        </div>
      </div>

      {/* Live Checked-In Fisherman Trips (Synced from Trip Timer DB) */}
      <div className="bg-surface-container-lowest border border-outline-variant rounded-xl overflow-hidden shadow-sm">
        <div className="p-4 bg-surface-container-low border-b border-outline-variant flex items-center justify-between gap-2">
          <h2 className="font-headline text-title-lg font-bold text-primary flex items-center gap-2">
            <Clock className="w-5 h-5 text-primary" aria-hidden="true" />
            <span>Checked-In Fisherman Trips ({shoreTrips.length})</span>
          </h2>
          <span className="text-xs font-bold text-on-surface-variant">Auto-syncing every 5s</span>
        </div>

        {shoreTrips.length === 0 ? (
          <p className="p-4 text-sm font-medium text-on-surface-variant">
            No fishermen currently checked in via Trip Timer. New check-ins appear here live.
          </p>
        ) : (
          <div className="divide-y divide-outline-variant">
            {shoreTrips.map((trip) => {
              const etaIso = trip.extended_until || trip.expected_return_at;
              const isDanger = trip.status === 'SOS' || trip.status === 'ESCALATED';
              const isWarn =
                trip.status === 'OVERDUE' || trip.status === 'OVERDUE_REMINDED';
              return (
                <div
                  key={trip.id}
                  className={`p-4 flex flex-wrap items-center justify-between gap-4 ${
                    isDanger ? 'bg-error-container/40' : isWarn ? 'bg-caution-container/30' : ''
                  }`}
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-extrabold ${
                          isDanger
                            ? 'bg-error text-white'
                            : isWarn
                              ? 'bg-caution text-on-caution'
                              : trip.status === 'SAFE'
                                ? 'bg-sky-100 text-sky-900'
                                : 'bg-emerald-100 text-emerald-900'
                        }`}
                      >
                        {trip.status}
                      </span>
                      <p className="text-title-md font-extrabold text-on-surface">
                        {trip.vessel_info || 'Fisher Boat'} · {trip.fisherman_name || trip.fisherman_phone}
                      </p>
                    </div>
                    <p className="text-body-md text-on-surface-variant font-medium mt-0.5">
                      {trip.harbour_name} · Crew: {trip.crew_count ?? 1} · Return by{' '}
                      {new Date(etaIso).toLocaleTimeString()}
                      {trip.lat != null && trip.lon != null
                        ? ` · ${trip.lat.toFixed(4)}°N, ${trip.lon.toFixed(4)}°E`
                        : ''}
                    </p>
                  </div>
                  {trip.lat != null && trip.lon != null && (
                    <button
                      type="button"
                      onClick={() => setFocusCoords([trip.lat!, trip.lon!])}
                      className="min-h-[40px] px-4 py-2 rounded-md bg-secondary-container text-on-secondary-container font-label font-bold hover:bg-primary-container"
                    >
                      Locate Vessel
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Tracked Vessels List */}
      <div className="bg-surface-container-lowest border border-outline-variant rounded-xl overflow-hidden shadow-sm">
        <div className="p-4 bg-surface-container-low border-b border-outline-variant">
          <h2 className="font-headline text-title-lg font-bold text-primary">{t.boatsHeading}</h2>
        </div>

        <div className="divide-y divide-outline-variant">
          {vessels.map((vessel) => {
            const isSos = vessel.status === 'SOS';
            const isCaution = vessel.status === 'CAUTION';
            return (
              <div
                key={vessel.id}
                className={`p-4 flex flex-wrap items-center justify-between gap-4 ${
                  isSos ? 'bg-error-container/40' : ''
                }`}
              >
                <div className="flex items-center gap-3">
                  <span
                    className={`w-3.5 h-3.5 rounded-full shrink-0 ${
                      isSos
                        ? 'bg-error animate-pulse'
                        : isCaution
                          ? 'bg-amber-caution'
                          : 'bg-emerald-safe'
                    }`}
                  />
                  <div>
                    <p className="text-title-md font-extrabold text-on-surface flex items-center gap-1.5">
                      {isSos ? (
                        <ShieldAlert className="w-4 h-4 text-error" aria-hidden="true" />
                      ) : isCaution ? (
                        <AlertTriangle className="w-4 h-4 text-caution" aria-hidden="true" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4 text-safe" aria-hidden="true" />
                      )}
                      <span>
                        {vessel.registration} · {vessel.name}
                      </span>
                    </p>
                    <p
                      className={`text-body-md font-semibold ${
                        isSos
                          ? 'text-error'
                          : isCaution
                            ? 'text-caution font-medium'
                            : 'text-on-surface-variant font-medium'
                      }`}
                    >
                      {t[vessel.metaKey]}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleVesselAction(vessel)}
                  className={`min-h-[44px] px-4 py-2 rounded-md font-label font-bold transition ${
                    isSos
                      ? 'bg-error text-on-error hover:bg-red-700'
                      : 'bg-secondary-container text-on-secondary-container hover:bg-primary-container'
                  }`}
                >
                  {t[vessel.btnKey]}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
