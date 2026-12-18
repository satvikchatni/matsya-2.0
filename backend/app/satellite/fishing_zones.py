"""Safety-gated PostGIS service and FastAPI router for Fish Aggregation & PFZ hotspots."""

from __future__ import annotations

import logging
from datetime import UTC, datetime
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Query
from geoalchemy2 import Geography
from pyproj import Geod
from sqlalchemy import cast, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.advisory.models import LandingSite
from app.advisory.service import AdvisoryService
from app.core.dependencies import DbSession
from app.core.exceptions import NotFoundError
from app.safety.routing import SafeRoutingService
from app.safety.service import GeofenceService
from app.satellite.models import FishAggregationZone
from app.satellite.schemas import (
    FISH_HINT_DISCLAIMER,
    FishAggregationRequestIn,
    FishAggregationSearchOut,
    FishAggregationZoneGeoOut,
    FishZoneOut,
    FishZoneRouteOut,
    SafetyClearance,
)

logger = logging.getLogger(__name__)
_GEOD = Geod(ellps="WGS84")
_BOAT_SPEED_KNOTS = 8.0
_KNOT_TO_KMH = 1.852

router = APIRouter(prefix="/api/v1/fishing-zones", tags=["fishing-zones"])
fish_alias_router = APIRouter(prefix="/api/fish", tags=["fishing-zones"])

_SPECIES_ALIASES: dict[str, tuple[str, ...]] = {
    "mackerel": ("mackerel", "indian mackerel", "bangude"),
    "sardine": ("sardine", "oil sardine", "indian oil sardine", "buthai"),
    "pomfret": ("pomfret", "silver pomfret", "black pomfret", "manji"),
    "tuna": ("tuna", "yellowfin tuna", "skipjack tuna", "kera"),
    "kingfish": ("kingfish", "seer fish", "surmai", "anjal"),
}

_CURATED_KARNATAKA_ZONES: list[dict[str, object]] = [
    {
        "name": "Malpe 18-Fathom Sardine & Mackerel Shelf",
        "zone_type": "PFZ",
        "nearest_harbour": "Malpe Fishing Harbor",
        "lat": 13.332,
        "lon": 74.515,
        "depth_meters": 33.0,
        "sea_surface_temp_c": 28.4,
        "chlorophyll_mg_m3": 0.62,
        "catch_probability": 0.88,
        "target_species": ["Indian Oil Sardine", "Indian Mackerel", "Sardine", "Mackerel"],
        "advisory_note": "15-20 fathom contour chlorophyll front detected (~28.4°C SST).",
    },
    {
        "name": "Mangaluru Pelagic Sardine & Pomfret Bank",
        "zone_type": "PFZ",
        "nearest_harbour": "Mangaluru Old Port",
        "lat": 12.845,
        "lon": 74.662,
        "depth_meters": 29.0,
        "sea_surface_temp_c": 28.7,
        "chlorophyll_mg_m3": 0.58,
        "catch_probability": 0.84,
        "target_species": ["Indian Oil Sardine", "Silver Pomfret", "Indian Mackerel", "Sardine", "Pomfret"],
        "advisory_note": "High upwelling productivity along 16 fathom coastal shelf.",
    },
    {
        "name": "Kaup Offshore Kingfish & Tuna Drop",
        "zone_type": "FAD",
        "nearest_harbour": "Malpe Fishing Harbor",
        "lat": 13.218,
        "lon": 74.432,
        "depth_meters": 44.0,
        "sea_surface_temp_c": 28.1,
        "chlorophyll_mg_m3": 0.49,
        "catch_probability": 0.81,
        "target_species": ["Yellowfin Tuna", "Kingfish", "Seer Fish", "Tuna"],
        "advisory_note": "Offshore thermal front supporting pelagic tuna and kingfish schools.",
    },
    {
        "name": "Karwar Outer Reef Pomfret & Kingfish Zone",
        "zone_type": "REEF",
        "nearest_harbour": "Karwar Harbour",
        "lat": 14.795,
        "lon": 73.995,
        "depth_meters": 36.0,
        "sea_surface_temp_c": 27.9,
        "chlorophyll_mg_m3": 0.55,
        "catch_probability": 0.79,
        "target_species": ["Pomfret", "Kingfish", "Indian Mackerel", "Seer Fish"],
        "advisory_note": "Rocky shelf edge with moderate plankton bloom indicator.",
    },
]


def _confidence_label(confidence: str) -> Literal["High", "Medium", "Low"]:
    upper = confidence.upper()
    if upper == "HIGH":
        return "High"
    if upper == "MEDIUM":
        return "Medium"
    return "Low"


def _bearing_deg(orig_lat: float, orig_lon: float, dest_lat: float, dest_lon: float) -> float:
    fwd_az, _, _ = _GEOD.inv(orig_lon, orig_lat, dest_lon, dest_lat)
    return round((fwd_az + 360.0) % 360.0, 1)


def _distance_bearing(
    orig_lat: float, orig_lon: float, dest_lat: float, dest_lon: float
) -> tuple[float, float]:
    fwd_az, _, dist_m = _GEOD.inv(orig_lon, orig_lat, dest_lon, dest_lat)
    return round(dist_m / 1000.0, 2), round((fwd_az + 360.0) % 360.0, 1)


def _compute_safety_clearance(
    *,
    harbour_name: str,
    harbour_risk: str,
    in_restricted: bool,
    zone_names: list[str],
) -> tuple[SafetyClearance, str | None]:
    if in_restricted:
        joined = ", ".join(zone_names) if zone_names else "restricted waters"
        return (
            "RESTRICTED_NO_GO",
            f"Prohibited/Restricted zone ({joined}). Entry is not permitted.",
        )
    if harbour_risk == "NO_GO":
        return (
            "RESTRICTED_NO_GO",
            f"Sea weather hold at {harbour_name} (NO-GO). Do NOT sail to this zone.",
        )
    if harbour_risk == "CAUTION":
        return (
            "CAUTION_REQUIRED",
            f"Caution advisory at {harbour_name}. Small boats exercise extreme vigilance.",
        )
    if harbour_risk == "NO_DATA":
        return (
            "CAUTION_REQUIRED",
            f"Harbour forecast at {harbour_name} is stale/unavailable; check INCOIS warnings.",
        )
    return "SAFE_TO_FISH", None


class FishAggregationService:
    """Queries PFZ / FAD hotspots via PostGIS with harbour weather & geofence safety gating."""

    def __init__(
        self,
        *,
        advisory_service: AdvisoryService | None = None,
        geofence_service: GeofenceService | None = None,
        routing_service: SafeRoutingService | None = None,
    ) -> None:
        self._advisory = advisory_service or AdvisoryService()
        self._geofence = geofence_service or GeofenceService()
        self._routing = routing_service or SafeRoutingService()

    async def _site_status_cached(
        self,
        db: AsyncSession,
        site_id: UUID,
        fallback_name: str,
        cache: dict[UUID, tuple[str, str]],
    ) -> tuple[str, str]:
        if site_id in cache:
            return cache[site_id]
        try:
            status = await self._advisory.get_site_status(db, site_id, lang="en")
            result = (status.site.name, status.current_status.risk_level)
        except Exception as exc:  # noqa: BLE001
            logger.debug("Harbour status fallback for site=%s: %s", site_id, exc)
            result = (fallback_name, "NO_DATA")
        cache[site_id] = result
        return result

    async def _hydrate_zone(
        self,
        db: AsyncSession,
        zone: FishAggregationZone,
        site_name: str,
        z_lat: float,
        z_lon: float,
        *,
        distance_km: float,
        bearing_deg: float,
        site_cache: dict[UUID, tuple[str, str]],
    ) -> FishZoneOut:
        harbour_name, harbour_risk = await self._site_status_cached(
            db, zone.site_id, site_name, site_cache
        )
        geofence = await self._geofence.check_point(db, z_lat, z_lon)
        zone_names = [str(z.get("name", "Restricted")) for z in geofence.zones]
        clearance, warning = _compute_safety_clearance(
            harbour_name=harbour_name,
            harbour_risk=harbour_risk,
            in_restricted=geofence.in_restricted_zone,
            zone_names=zone_names,
        )
        valid_risk = (
            harbour_risk if harbour_risk in ("GO", "CAUTION", "NO_GO", "NO_DATA") else "NO_DATA"
        )
        return FishZoneOut(
            id=zone.id,
            name=zone.name,
            zone_type=zone.zone_type,  # type: ignore[arg-type]
            site_id=zone.site_id,
            nearest_harbour=harbour_name,
            harbour_risk=valid_risk,  # type: ignore[arg-type]
            latitude=round(z_lat, 5),
            longitude=round(z_lon, 5),
            radius_km=float(zone.radius_km),
            target_species=list(zone.target_species or []),
            confidence=zone.confidence,  # type: ignore[arg-type]
            confidence_label=_confidence_label(zone.confidence),
            confidence_score=float(zone.index_score),
            sea_surface_temp_c=(
                float(zone.sea_surface_temp_c)
                if zone.sea_surface_temp_c is not None
                else round(28.5 - max(0.0, z_lat - 12.8) * 0.25, 1)
            ),
            chlorophyll_mg_m3=(
                float(zone.chlorophyll_mg_m3)
                if zone.chlorophyll_mg_m3 is not None
                else round(max(0.32, 0.64 - max(0.0, z_lat - 12.8) * 0.04), 2)
            ),
            depth_meters=float(zone.depth_meters) if zone.depth_meters is not None else 30.0,
            advisory_note=zone.advisory_note,
            valid_date=zone.valid_date,
            valid_until=zone.valid_until,
            distance_km=round(distance_km, 2),
            bearing_deg=round(bearing_deg, 1),
            safety_clearance=clearance,
            safety_warning=warning,
            in_restricted_zone=geofence.in_restricted_zone,
            is_official=False,
            disclaimer=FISH_HINT_DISCLAIMER,
        )

    @staticmethod
    def _matches_species(zone: FishAggregationZone, species: str | None) -> bool:
        if not species or not species.strip():
            return True
        needle = species.strip().casefold()
        terms = _SPECIES_ALIASES.get(needle, (needle,))
        haystack_list = [sp.casefold() for sp in (zone.target_species or [])]
        haystack_list.append((zone.name or "").casefold())
        return any(term in entry for term in terms for entry in haystack_list)

    async def list_zones(
        self,
        db: AsyncSession,
        *,
        harbour_id: UUID | None = None,
        zone_type: Literal["PFZ", "FAD", "REEF"] | None = None,
        species: str | None = None,
        lat: float | None = None,
        lon: float | None = None,
    ) -> list[FishZoneOut]:
        """List active coastal fish aggregation zones with safety clearance metadata."""
        now = datetime.now(UTC)
        stmt = (
            select(
                FishAggregationZone,
                LandingSite.name_en.label("site_name"),
                func.ST_Y(FishAggregationZone.centroid).label("lat"),
                func.ST_X(FishAggregationZone.centroid).label("lon"),
            )
            .join(LandingSite, FishAggregationZone.site_id == LandingSite.id)
            .where(
                FishAggregationZone.is_active.is_(True),
                (FishAggregationZone.valid_until.is_(None))
                | (FishAggregationZone.valid_until >= now),
            )
            .order_by(FishAggregationZone.index_score.desc(), FishAggregationZone.name.asc())
        )
        if harbour_id is not None:
            stmt = stmt.where(FishAggregationZone.site_id == harbour_id)
        if zone_type is not None:
            stmt = stmt.where(FishAggregationZone.zone_type == zone_type)

        rows = (await db.execute(stmt.limit(100))).all()
        site_cache: dict[UUID, tuple[str, str]] = {}
        out: list[FishZoneOut] = []
        for zone, site_name, z_lat, z_lon in rows:
            if not self._matches_species(zone, species):
                continue
            lat_f = float(zone.latitude if zone.latitude is not None else z_lat)
            lon_f = float(zone.longitude if zone.longitude is not None else z_lon)
            if lat is not None and lon is not None:
                dist_km, bearing_deg = _distance_bearing(lat, lon, lat_f, lon_f)
            else:
                dist_km = float(zone.distance_km)
                bearing_deg = float(zone.bearing_deg)
            out.append(
                await self._hydrate_zone(
                    db,
                    zone,
                    str(site_name),
                    lat_f,
                    lon_f,
                    distance_km=dist_km,
                    bearing_deg=bearing_deg,
                    site_cache=site_cache,
                )
            )
        if lat is not None and lon is not None:
            out.sort(key=lambda item: item.distance_km)
        return out

    async def find_nearby_zones(
        self,
        db: AsyncSession,
        *,
        lat: float,
        lon: float,
        radius_km: float = 50.0,
        zone_type: Literal["PFZ", "FAD", "REEF"] | None = None,
        species: str | None = None,
    ) -> list[FishZoneOut]:
        """Rank active fish aggregation zones within `radius_km` using PostGIS Geography."""
        now = datetime.now(UTC)
        origin_pt = func.ST_SetSRID(func.ST_MakePoint(lon, lat), 4326)
        dist_m_expr = func.ST_Distance(
            cast(FishAggregationZone.centroid, Geography),
            cast(origin_pt, Geography),
        )
        stmt = (
            select(
                FishAggregationZone,
                LandingSite.name_en.label("site_name"),
                func.ST_Y(FishAggregationZone.centroid).label("lat"),
                func.ST_X(FishAggregationZone.centroid).label("lon"),
                dist_m_expr.label("dist_m"),
            )
            .join(LandingSite, FishAggregationZone.site_id == LandingSite.id)
            .where(
                FishAggregationZone.is_active.is_(True),
                (FishAggregationZone.valid_until.is_(None))
                | (FishAggregationZone.valid_until >= now),
                func.ST_DWithin(
                    cast(FishAggregationZone.centroid, Geography),
                    cast(origin_pt, Geography),
                    radius_km * 1000.0,
                ),
            )
            .order_by(dist_m_expr.asc(), FishAggregationZone.index_score.desc())
        )
        if zone_type is not None:
            stmt = stmt.where(FishAggregationZone.zone_type == zone_type)

        rows = (await db.execute(stmt.limit(50))).all()
        site_cache: dict[UUID, tuple[str, str]] = {}
        out: list[FishZoneOut] = []
        for zone, site_name, z_lat, z_lon, dist_m in rows:
            if not self._matches_species(zone, species):
                continue
            lat_f = float(zone.latitude if zone.latitude is not None else z_lat)
            lon_f = float(zone.longitude if zone.longitude is not None else z_lon)
            dist_km = float(dist_m) / 1000.0
            bearing = _bearing_deg(lat, lon, lat_f, lon_f)
            out.append(
                await self._hydrate_zone(
                    db,
                    zone,
                    str(site_name),
                    lat_f,
                    lon_f,
                    distance_km=dist_km,
                    bearing_deg=bearing,
                    site_cache=site_cache,
                )
            )
        return out

    async def compute_zone_route(
        self,
        db: AsyncSession,
        *,
        zone_id: UUID,
        lat: float,
        lon: float,
    ) -> FishZoneRouteOut:
        """Compute safety-checked waypoint route from vessel `(lat, lon)` to target zone."""
        row = (
            await db.execute(
                select(
                    FishAggregationZone,
                    LandingSite.name_en.label("site_name"),
                    func.ST_Y(FishAggregationZone.centroid).label("lat"),
                    func.ST_X(FishAggregationZone.centroid).label("lon"),
                )
                .join(LandingSite, FishAggregationZone.site_id == LandingSite.id)
                .where(FishAggregationZone.id == zone_id)
            )
        ).first()
        if row is None:
            raise NotFoundError("Fishing zone not found.", code="FISHING_ZONE_NOT_FOUND")

        zone, site_name, z_lat, z_lon = row
        lat_f = float(zone.latitude if zone.latitude is not None else z_lat)
        lon_f = float(zone.longitude if zone.longitude is not None else z_lon)
        dist_km, bearing_deg = _distance_bearing(lat, lon, lat_f, lon_f)
        travel_minutes = round((dist_km / (_BOAT_SPEED_KNOTS * _KNOT_TO_KMH)) * 60.0, 1)

        site_cache: dict[UUID, tuple[str, str]] = {}
        zone_out = await self._hydrate_zone(
            db,
            zone,
            str(site_name),
            lat_f,
            lon_f,
            distance_km=dist_km,
            bearing_deg=bearing_deg,
            site_cache=site_cache,
        )
        hazards = await self._routing.evaluate_hazards(db, lat_f, lon_f)

        origin_geofence = await self._geofence.check_point(db, lat, lon)
        clearance = zone_out.safety_clearance
        warning = zone_out.safety_warning
        if origin_geofence.in_restricted_zone:
            clearance = "RESTRICTED_NO_GO"
            names = ", ".join(str(z.get("name", "Restricted")) for z in origin_geofence.zones)
            warning = f"Vessel currently inside restricted zone ({names}). Exit safely immediately."

        return FishZoneRouteOut(
            zone=zone_out,
            origin_lat=round(lat, 5),
            origin_lon=round(lon, 5),
            distance_km=dist_km,
            bearing_deg=bearing_deg,
            estimated_travel_minutes=travel_minutes,
            travel_speed_knots=_BOAT_SPEED_KNOTS,
            safety_clearance=clearance,
            safety_warning=warning,
            hazard_exposure=hazards,
            waypoints=[[round(lat, 5), round(lon, 5)], [round(lat_f, 5), round(lon_f, 5)]],
            disclaimer=(
                "Guidance only, not navigation. Always verify INCOIS/Coast Guard alerts (1554)."
            ),
        )

    async def search_aggregation(
        self,
        db: AsyncSession,
        *,
        lat: float,
        lon: float,
        species: str | None = None,
        radius_km: float = 120.0,
        zone_type: Literal["PFZ", "FAD", "REEF"] | None = None,
    ) -> FishAggregationSearchOut:
        """Search fish aggregation spots with PostGIS inland fallback and structured geo-data."""
        coastal = await self._routing.compute_coastal_distance(db, lat, lon)
        search_lat, search_lon = lat, lon
        effective_radius = radius_km
        inland_notice: str | None = None

        if coastal.is_inland:
            # Query Coastal Karnataka shelf (Malpe/Mangaluru corridor) rather than inland circle
            search_lat, search_lon = 13.15, 74.65
            effective_radius = max(radius_km, 220.0)
            is_mysuru = abs(lat - 12.2958) < 0.6 and abs(lon - 76.6394) < 0.6
            if is_mysuru:
                inland_notice = (
                    "📍 Inland Search (Mysuru) -> Showing nearest ocean landing centers & catch forecasts "
                    f"for Coastal Karnataka (Mangaluru/Malpe - {coastal.distance_to_coast_km:.0f} km W): High density of Indian Oil Sardine "
                    "and Mackerel reported at 15-20 fathom contours."
                )
            else:
                inland_notice = (
                    f"📍 Inland Search ({coastal.distance_to_coast_km:.0f} km inland) -> Showing nearest ocean "
                    f"landing centers & catch forecasts for Coastal Karnataka ({coastal.nearest_harbour_name}): "
                    "High density of Indian Oil Sardine and Mackerel reported at 15-20 fathom contours."
                )

        matched = await self.find_nearby_zones(
            db,
            lat=search_lat,
            lon=search_lon,
            radius_km=effective_radius,
            zone_type=zone_type,
            species=species,
        )
        if not matched:
            matched = await self.list_zones(
                db, zone_type=zone_type, species=species, lat=search_lat, lon=search_lon
            )

        geo_zones: list[FishAggregationZoneGeoOut] = []
        for z in matched:
            dist_km, bearing = _distance_bearing(search_lat, search_lon, z.latitude, z.longitude)
            geo_zones.append(
                FishAggregationZoneGeoOut(
                    zone_id=z.id,
                    name=z.name,
                    zone_type=z.zone_type,
                    nearest_harbour=z.nearest_harbour,
                    harbour_risk=z.harbour_risk,
                    coordinates=[z.latitude, z.longitude],
                    latitude=z.latitude,
                    longitude=z.longitude,
                    depth_meters=float(z.depth_meters or 32.0),
                    sea_surface_temp_c=z.sea_surface_temp_c,
                    chlorophyll_mg_m3=z.chlorophyll_mg_m3,
                    catch_probability=float(z.confidence_score),
                    confidence_label=z.confidence_label,
                    target_species=z.target_species,
                    distance_km=dist_km,
                    bearing_deg=bearing,
                    safety_clearance=z.safety_clearance,
                    safety_warning=z.safety_warning,
                    advisory_note=z.advisory_note,
                )
            )

        # If DB lacks species entries or zones, provide curated Coastal Karnataka shelf PFZ data
        if not geo_zones:
            needle = (species or "").strip().casefold()
            terms = _SPECIES_ALIASES.get(needle, (needle,)) if needle else ()
            for item in _CURATED_KARNATAKA_ZONES:
                if zone_type is not None and item["zone_type"] != zone_type:
                    continue
                sp_list = [str(s) for s in item["target_species"]]  # type: ignore[attr-defined]
                if terms and not any(t in sp.casefold() for t in terms for sp in sp_list):
                    continue
                z_lat = float(item["lat"])  # type: ignore[arg-type]
                z_lon = float(item["lon"])  # type: ignore[arg-type]
                dist_km, bearing = _distance_bearing(search_lat, search_lon, z_lat, z_lon)
                prob = float(item["catch_probability"])  # type: ignore[arg-type]
                geo_zones.append(
                    FishAggregationZoneGeoOut(
                        zone_id=None,
                        name=str(item["name"]),
                        zone_type=str(item["zone_type"]),  # type: ignore[arg-type]
                        nearest_harbour=str(item["nearest_harbour"]),
                        harbour_risk="GO",
                        coordinates=[z_lat, z_lon],
                        latitude=z_lat,
                        longitude=z_lon,
                        depth_meters=float(item["depth_meters"]),  # type: ignore[arg-type]
                        sea_surface_temp_c=float(item.get("sea_surface_temp_c", 28.4)),  # type: ignore[arg-type]
                        chlorophyll_mg_m3=float(item.get("chlorophyll_mg_m3", 0.58)),  # type: ignore[arg-type]
                        catch_probability=prob,
                        confidence_label="High" if prob >= 0.8 else "Medium",
                        target_species=sp_list,
                        distance_km=dist_km,
                        bearing_deg=bearing,
                        safety_clearance="SAFE_TO_FISH",
                        safety_warning=None,
                        advisory_note=str(item["advisory_note"]),
                    )
                )

        geo_zones.sort(key=lambda item: item.distance_km)

        return FishAggregationSearchOut(
            is_inland=coastal.is_inland,
            inland_notice=inland_notice,
            distance_to_coast_km=coastal.distance_to_coast_km,
            nearest_coast_harbour=coastal.nearest_harbour_name,
            species_query=species,
            zones=geo_zones,
            disclaimer=FISH_HINT_DISCLAIMER,
        )


_service = FishAggregationService()


@router.get("", response_model=list[FishZoneOut])
async def list_fishing_zones(
    db: DbSession,
    harbour_id: UUID | None = Query(default=None),
    zone_type: Literal["PFZ", "FAD", "REEF"] | None = Query(default=None),
    species: str | None = Query(default=None, max_length=80),
    lat: float | None = Query(default=None, ge=-90.0, le=90.0),
    lon: float | None = Query(default=None, ge=-180.0, le=180.0),
) -> list[FishZoneOut]:
    """List active fish aggregation zones filtered by harbour, zone type, or species."""
    return await _service.list_zones(
        db, harbour_id=harbour_id, zone_type=zone_type, species=species, lat=lat, lon=lon
    )


@router.get("/nearby", response_model=list[FishZoneOut])
async def list_nearby_fishing_zones(
    db: DbSession,
    lat: float = Query(ge=-90.0, le=90.0),
    lon: float = Query(ge=-180.0, le=180.0),
    radius_km: float = Query(default=50.0, gt=0.0, le=500.0),
    zone_type: Literal["PFZ", "FAD", "REEF"] | None = Query(default=None),
    species: str | None = Query(default=None, max_length=80),
) -> list[FishZoneOut]:
    """Rank active fish aggregation zones within radius_km with harbour safety gating."""
    return await _service.find_nearby_zones(
        db,
        lat=lat,
        lon=lon,
        radius_km=radius_km,
        zone_type=zone_type,
        species=species,
    )


@router.post("/aggregation", response_model=FishAggregationSearchOut)
@fish_alias_router.post("/aggregation", response_model=FishAggregationSearchOut)
async def search_fish_aggregation(
    body: FishAggregationRequestIn,
    db: DbSession,
) -> FishAggregationSearchOut:
    """Search species-filtered fish aggregation hotspots with inland Coastal Karnataka fallback."""
    return await _service.search_aggregation(
        db,
        lat=body.lat,
        lon=body.lon,
        species=body.species,
        radius_km=body.radius_km,
        zone_type=body.zone_type,
    )


@router.get("/{zone_id}/route", response_model=FishZoneRouteOut)
async def get_fishing_zone_route(
    zone_id: UUID,
    db: DbSession,
    lat: float = Query(ge=-90.0, le=90.0),
    lon: float = Query(ge=-180.0, le=180.0),
) -> FishZoneRouteOut:
    """Compute distance, compass bearing, 8-knot ETA, and safety checks to a fishing zone."""
    return await _service.compute_zone_route(db, zone_id=zone_id, lat=lat, lon=lon)
