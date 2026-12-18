import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Clock,
  CloudSun,
  Compass,
  Fish,
  Languages,
  Map as MapIcon,
  MessageCircle,
  Mic,
  Navigation,
  Radio,
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useDemo } from '../context/DemoContext';
import { useLanguage } from '../context/LanguageContext';
import { DemoSimulationPanel } from '../components/DemoSimulationPanel';
import { StatusHero } from '../components/StatusHero';
import {
  extractApiError,
  fetchFishingZones,
  fetchLandingSites,
  fetchSiteStatus,
  type FishZoneOut,
  type LandingSiteOut,
  type SiteStatusResponse,
} from '../services/api';

export const HomePage: React.FC = () => {
  const { user } = useAuth();
  const { lang, bilingual, toggleBilingual, t } = useLanguage();
  const { lat, lon, coastalInfo, selectedPortName } = useDemo();
  const [sites, setSites] = useState<LandingSiteOut[]>([]);
  const [siteStatus, setSiteStatus] = useState<SiteStatusResponse | null>(null);
  const [fishingZones, setFishingZones] = useState<FishZoneOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setErrorMsg(null);
      try {
        const [loadedSites, loadedZones] = await Promise.all([
          fetchLandingSites({ lat, lon }),
          fetchFishingZones().catch(() => [] as FishZoneOut[]),
        ]);
        if (cancelled) return;
        setSites(loadedSites);
        setFishingZones(loadedZones);

        if (loadedSites.length > 0) {
          const status = await fetchSiteStatus(loadedSites[0].id, lang);
          if (!cancelled) setSiteStatus(status);
        }
      } catch (err) {
        if (!cancelled) setErrorMsg(extractApiError(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [lang, lat, lon]);

  const primarySite = sites[0];
  const zoneStatus = coastalInfo?.zone_status;
  const backendRisk = siteStatus?.current_status?.risk_level;
  const coastalRisk =
    zoneStatus === 'DANGER'
      ? ('NO_GO' as const)
      : zoneStatus === 'CAUTION'
        ? ('CAUTION' as const)
        : zoneStatus === 'SAFE' || zoneStatus === 'INLAND'
          ? ('GO' as const)
          : undefined;
  const currentRisk =
    coastalRisk === 'NO_GO'
      ? 'NO_GO'
      : coastalRisk === 'CAUTION'
        ? 'CAUTION'
        : backendRisk && backendRisk !== 'NO_DATA'
          ? backendRisk
          : coastalRisk ?? backendRisk;

  // Reasons combine active coastal/simulated advisory + backend-localized reasons without stale NO_DATA text.
  const backendReasons =
    backendRisk && backendRisk !== 'NO_DATA'
      ? siteStatus?.current_status?.reasons_localized ?? []
      : [];
  const heroReasons = [
    ...(coastalInfo?.advisory_summary ? [coastalInfo.advisory_summary] : []),
    ...backendReasons,
  ].filter((reason) => reason.trim().length > 0);
  const heroSource =
    siteStatus?.current_status?.source && siteStatus.current_status.source !== 'NONE'
      ? siteStatus.current_status.source
      : coastalInfo
        ? 'INCOIS Marine Advisory'
        : siteStatus?.current_status?.source;
  const heroIsOfficial =
    siteStatus?.current_status?.source && siteStatus.current_status.source !== 'NONE'
      ? siteStatus.current_status.is_official
      : Boolean(coastalInfo);
  const heroLastUpdated =
    siteStatus?.current_status?.last_updated ??
    siteStatus?.last_updated ??
    (coastalInfo ? new Date().toISOString() : undefined);
  const heroSiteName = primarySite?.name ?? coastalInfo?.nearest_harbour_name ?? selectedPortName;

  const vesselRiskBadge = (() => {
    if (currentRisk === 'NO_GO' || zoneStatus === 'DANGER') {
      return {
        label: 'DANGER · CYCLONE RED ZONE',
        classes: 'bg-red-600 text-white border-red-700 animate-pulse',
        dot: 'bg-white',
      };
    }
    if (zoneStatus === 'INLAND') {
      return {
        label: `INLAND (${coastalInfo?.distance_to_coast_km.toFixed(0)} km from coast)`,
        classes: 'bg-sky-100 text-sky-900 border-sky-400',
        dot: 'bg-sky-600',
      };
    }
    if (currentRisk === 'CAUTION') {
      return {
        label: 'CAUTION',
        classes: 'bg-caution-container text-on-caution-container border-amber-caution',
        dot: 'bg-amber-caution',
      };
    }
    return {
      label: t.vesselBadge,
      classes: 'bg-safe-container text-on-safe-container border-safe/30',
      dot: 'bg-emerald-safe',
    };
  })();

  const formattedCoords = `${lat.toFixed(4)}° N, ${lon.toFixed(4)}° E · ${
    coastalInfo?.nearest_harbour_name ?? primarySite?.name ?? selectedPortName
  }`;

  const cards = [
    {
      to: '/live-tracking',
      title: t.cardLiveTitle,
      desc: t.cardLiveDesc,
      sub: t.cardLiveSub,
      badge:
        coastalInfo && !coastalInfo.is_inland
          ? t.cardLiveBadge.replace('14.2', coastalInfo.nearest_border_km.toFixed(1))
          : coastalInfo
            ? `${coastalInfo.distance_to_coast_km.toFixed(0)} km`
            : t.cardLiveBadge,
      icon: MapIcon,
      containerClass:
        'bg-surface-container-lowest border-2 border-outline-variant hover:border-primary',
      iconWrapClass: 'bg-safe-container text-safe',
      badgeClass: 'bg-safe-container text-on-safe-container',
      subClass: 'text-secondary',
      titleClass: 'text-on-surface',
      descClass: 'text-on-surface-variant',
    },
    {
      to: '/sea-weather',
      title: t.cardWeatherTitle,
      desc: t.cardWeatherDesc,
      sub: t.cardWeatherSub,
      badge: currentRisk ? `${currentRisk} Advisory` : t.cardWeatherBadge,
      icon: CloudSun,
      containerClass:
        'bg-surface-container-lowest border-2 border-outline-variant hover:border-amber-caution',
      iconWrapClass: 'bg-caution-container text-caution',
      badgeClass: 'bg-caution-container text-on-caution-container',
      subClass: 'text-secondary',
      titleClass: 'text-on-surface',
      descClass: 'text-on-surface-variant',
    },
    {
      to: '/safe-route',
      title: t.cardRouteTitle,
      desc: t.cardRouteDesc,
      sub: t.cardRouteSub,
      badge: primarySite ? `${primarySite.name}` : t.cardRouteBadge,
      icon: Compass,
      containerClass:
        'bg-surface-container-lowest border-2 border-outline-variant hover:border-primary',
      iconWrapClass: 'bg-primary-container text-primary',
      badgeClass: 'bg-secondary-container text-on-secondary-container',
      subClass: 'text-secondary',
      titleClass: 'text-on-surface',
      descClass: 'text-on-surface-variant',
    },
    {
      to: '/voice-guide',
      title: t.cardVoiceTitle,
      desc: t.cardVoiceDesc,
      sub: t.cardVoiceSub,
      badge: t.cardVoiceBadge,
      icon: Mic,
      containerClass:
        'bg-surface-container-lowest border-2 border-outline-variant hover:border-primary',
      iconWrapClass: 'bg-primary text-on-primary',
      badgeClass: 'bg-primary-container text-on-primary-container',
      subClass: 'text-secondary',
      titleClass: 'text-on-surface',
      descClass: 'text-on-surface-variant',
    },
    {
      to: '/emergency-sos',
      title: t.cardSosTitle,
      desc: t.cardSosDesc,
      sub: t.cardSosSub,
      badge: t.cardSosBadge,
      icon: ShieldAlert,
      containerClass: 'bg-error-container border-2 border-error hover:bg-red-100',
      iconWrapClass: 'bg-error text-on-error',
      badgeClass: 'bg-error text-on-error',
      subClass: 'text-on-error-container',
      titleClass: 'text-on-error-container',
      descClass: 'text-on-error-container/90',
    },
    user?.role === 'coast_guard'
      ? {
          to: '/shore-monitor',
          title: t.cardShoreTitle,
          desc: t.cardShoreDesc,
          sub: t.cardShoreSub,
          badge: sites.length > 0 ? `${sites.length} Coastal Sites` : t.cardShoreBadge,
          icon: Radio,
          containerClass:
            'bg-surface-container-lowest border-2 border-outline-variant hover:border-primary',
          iconWrapClass: 'bg-secondary-container text-primary',
          badgeClass: 'bg-surface-container-low text-on-surface',
          subClass: 'text-secondary',
          titleClass: 'text-on-surface',
          descClass: 'text-on-surface-variant',
        }
      : {
          to: '/trip-timer',
          title: t.cardTripTitle,
          desc: t.cardTripDesc,
          sub: t.cardTripSub,
          badge: t.cardTripBadge,
          icon: Clock,
          containerClass:
            'bg-surface-container-lowest border-2 border-outline-variant hover:border-primary',
          iconWrapClass: 'bg-secondary-container text-primary',
          badgeClass: 'bg-surface-container-low text-on-surface',
          subClass: 'text-secondary',
          titleClass: 'text-on-surface',
          descClass: 'text-on-surface-variant',
        },
    ...(user?.role === 'coast_guard'
      ? []
      : [
          {
            to: '/fishing-zones',
            title: t.cardFishTitle,
            desc: t.cardFishDesc,
            sub: t.cardFishSub,
            badge:
              fishingZones.length > 0
                ? `${fishingZones.length} ${t.cardFishBadge}`
                : t.cardFishBadge,
            icon: Fish,
            containerClass:
              'bg-surface-container-lowest border-2 border-outline-variant hover:border-emerald-safe',
            iconWrapClass: 'bg-safe-container text-emerald-safe',
            badgeClass: 'bg-safe-container text-on-safe-container',
            subClass: 'text-secondary',
            titleClass: 'text-on-surface',
            descClass: 'text-on-surface-variant',
          },
        ]),
  ];

  return (
    <div className="max-w-5xl mx-auto px-gutter-md pt-gutter-lg space-y-gutter-lg">
      <DemoSimulationPanel />

      {zoneStatus === 'DANGER' && (
        <div
          role="alert"
          className="rounded-xl border-2 border-[#B91C1C] bg-[#DC2626] text-white p-4 shadow-lg animate-pulse flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3">
            <ShieldAlert className="w-7 h-7 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-extrabold text-sm uppercase tracking-wider">
                RED ZONE — DANGER · CYCLONE / BORDER BREACH ALERT
              </p>
              <p className="text-sm font-semibold">{coastalInfo?.advisory_summary}</p>
            </div>
          </div>
          <Link
            to="/safe-route"
            className="px-4 py-2 rounded-lg bg-white text-[#DC2626] font-extrabold text-xs shadow hover:bg-red-50"
          >
            Route to Safe Harbour →
          </Link>
        </div>
      )}

      {zoneStatus === 'CAUTION' && (
        <div
          role="status"
          className="rounded-xl border-2 border-[#C2410C] bg-[#EA580C] text-white p-4 shadow-md flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3">
            <AlertTriangle className="w-6 h-6 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-extrabold text-sm uppercase tracking-wider">
                CAUTION ZONE — OUTER SHOAL / CHOPPY BAR ADVISORY
              </p>
              <p className="text-sm font-semibold">{coastalInfo?.advisory_summary}</p>
            </div>
          </div>
          <span className="px-3 py-1 rounded-full bg-white/20 text-white font-extrabold text-xs">
            Swell {coastalInfo?.swell_height_m.toFixed(1)}m · {coastalInfo?.wind_knots.toFixed(0)} kn
          </span>
        </div>
      )}

      {zoneStatus === 'SAFE' && (
        <div
          role="status"
          className="rounded-xl border-2 border-[#15803D] bg-[#16A34A] text-white p-3.5 shadow-sm flex flex-wrap items-center justify-between gap-2"
        >
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span className="font-extrabold text-xs sm:text-sm uppercase tracking-wide">
              SAFE ZONE — {coastalInfo?.nearest_harbour_name ?? selectedPortName} · Swell{' '}
              {coastalInfo?.swell_height_m.toFixed(1)}m · Wind {coastalInfo?.wind_knots.toFixed(0)} kn WNW · Visibility Good
            </span>
          </div>
          <span className="text-xs font-bold bg-white/20 px-2.5 py-0.5 rounded-full">
            Harbor {coastalInfo?.distance_to_coast_km.toFixed(1)} km
          </span>
        </div>
      )}

      {zoneStatus === 'INLAND' && coastalInfo && (
        <div className="rounded-xl border border-sky-300 bg-sky-50 text-sky-950 p-4 flex flex-wrap items-center justify-between gap-2 text-sm font-semibold">
          <span>
            📍 Inland Position ({coastalInfo.distance_to_coast_km.toFixed(1)} km from{' '}
            {coastalInfo.nearest_harbour_name} · Marine boundary:{' '}
            {coastalInfo.nearest_border_km.toFixed(1)} km).
          </span>
          <span className="text-xs font-bold text-sky-800">{coastalInfo.advisory_summary}</span>
        </div>
      )}

      {/* Hero Banner & Bilingual Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-display-lg-mobile md:text-display-lg font-extrabold text-primary">
            {t.heroTitle}
          </h1>
          <p className="text-body-lg text-on-surface-variant mt-1">{t.heroSub}</p>
        </div>

        <button
          type="button"
          onClick={toggleBilingual}
          aria-pressed={bilingual}
          className={`flex items-center gap-2 border rounded-md px-4 py-2.5 shadow-sm text-label-md font-bold min-h-[48px] transition ${
            bilingual
              ? 'bg-primary text-on-primary border-primary'
              : 'bg-surface-container-lowest text-on-surface border-outline-variant hover:bg-surface-container-low'
          }`}
        >
          <Languages className="w-5 h-5" aria-hidden="true" />
          <span>{t.toggleSubtitles}</span>
        </button>
      </div>

      <Link
        to="/whatsapp"
        className="flex items-center justify-center gap-2 rounded-xl bg-[#005C4B] px-4 py-3 min-h-[52px] text-white font-extrabold shadow hover:bg-[#00483b]"
      >
        <MessageCircle className="w-5 h-5" aria-hidden="true" />
        Open WhatsApp Bot
      </Link>

      <StatusHero
        risk={currentRisk}
        loading={loading}
        siteName={heroSiteName}
        reasons={heroReasons}
        isOfficial={heroIsOfficial}
        source={heroSource}
        lastUpdated={heroLastUpdated}
        disclaimer={
          siteStatus?.current_status?.disclaimer ??
          siteStatus?.disclaimer ??
          'Follow official INCOIS and IMD weather warnings before departure.'
        }
        slots={siteStatus?.slots_3day}
      />

      {errorMsg && (
        <div
          role="status"
          className="flex items-center gap-3 p-3.5 rounded-lg bg-caution-container text-on-caution-container border border-amber-caution text-body-md font-semibold"
        >
          <AlertTriangle className="w-5 h-5 shrink-0" aria-hidden="true" />
          <span>{errorMsg} — showing offline coastal defaults.</span>
        </div>
      )}

      {/* Vessel Readiness Strip */}
      <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-gutter-md shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-full bg-safe-container text-safe flex items-center justify-center shrink-0">
            <Navigation className="w-6 h-6" aria-hidden="true" />
          </div>
          <div>
            <p className="text-label-md uppercase tracking-wider text-outline font-bold">
              {t.vesselStatusLabel}
            </p>
            <p className="text-title-lg font-bold text-on-surface">
              {primarySite
                ? `${primarySite.name} (${primarySite.district})`
                : t.vesselName}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-label-md font-bold border ${vesselRiskBadge.classes}`}
          >
            <span className={`w-2.5 h-2.5 rounded-full ${vesselRiskBadge.dot}`} />
            {loading ? t.loadingLabel : vesselRiskBadge.label}
          </span>
          <span className="text-body-md font-semibold tabular-nums text-on-surface-variant flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-safe" aria-hidden="true" />
            {formattedCoords}
          </span>
        </div>
      </div>

      {/* 6 Large High-Contrast Launcher Cards */}
      <section aria-label="Main Safety Modules" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-gutter-md">
        {cards.map((card) => {
          const IconComponent = card.icon;
          return (
            <Link
              key={card.to}
              to={card.to}
              className={`group rounded-xl p-6 shadow-sm transition-all flex flex-col justify-between min-h-[192px] active:scale-[0.99] ${card.containerClass}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div
                  className={`w-14 h-14 rounded-lg flex items-center justify-center shrink-0 ${card.iconWrapClass}`}
                >
                  <IconComponent className="w-8 h-8" aria-hidden="true" />
                </div>
                <span
                  className={`px-3 py-1 rounded-full text-label-sm font-bold ${card.badgeClass}`}
                >
                  {card.badge}
                </span>
              </div>

              <div className="mt-5">
                <h2 className={`font-headline text-headline-md font-bold ${card.titleClass}`}>
                  {card.title}
                </h2>
                {bilingual && (
                  <p className={`text-sm font-semibold mt-0.5 ${card.subClass}`}>{card.sub}</p>
                )}
                <p className={`text-body-md mt-1.5 ${card.descClass}`}>{card.desc}</p>
              </div>
            </Link>
          );
        })}
      </section>
    </div>
  );
};
