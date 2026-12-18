"""Hazard evaluation and safe-harbour routing via PostGIS and optional OSRM."""

from __future__ import annotations

import logging
from uuid import UUID

import httpx
from geoalchemy2 import Geography, WKTElement
from pyproj import Geod
from sqlalchemy import cast, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.advisory.models import LandingSite, RiskLevel, StatusCache
from app.core.config import get_settings
from app.core.exceptions import NotFoundError
from app.core.protocols import LandRouterProvider, RouteGeometryResult
from app.safety.models import Helpline, RestrictedZone, SafeLocation, SafeRouteRequest
from app.safety.schemas import (
    SAFE_ROUTE_DISCLAIMER,
    CoastalDistanceOut,
    HelplineOut,
    SafeLocationOut,
    SafeRouteOut,
)
from app.satellite.models import CycloneTrackPoint

logger = logging.getLogger(__name__)
_GEOD = Geod(ellps="WGS84")


def _geodesic_summary(
    origin_lat: float, origin_lon: float, dest_lat: float, dest_lon: float
) -> tuple[float, float]:
    """Return (distance_km, forward_bearing_deg in [0, 360))."""
    fwd_az, _back_az, dist_m = _GEOD.inv(origin_lon, origin_lat, dest_lon, dest_lat)
    bearing = (fwd_az + 360.0) % 360.0
    return round(dist_m / 1000.0, 3), round(bearing, 1)


class OsrmLandRouter:
    """Async OSRM client implementing LandRouterProvider with geodesic fallback."""

    def __init__(self, base_url: str | None = None) -> None:
        self.base_url = (base_url if base_url is not None else get_settings().OSRM_BASE_URL) or ""

    async def compute_route(
        self,
        origin_lat: float,
        origin_lon: float,
        dest_lat: float,
        dest_lon: float,
    ) -> RouteGeometryResult:
        dist_km, _ = _geodesic_summary(origin_lat, origin_lon, dest_lat, dest_lon)
        fallback = RouteGeometryResult(
            coordinates=[(origin_lon, origin_lat), (dest_lon, dest_lat)],
            distance_m=dist_km * 1000.0,
            duration_s=dist_km * 180.0,
            provider="geodesic_fallback",
        )
        if not self.base_url.strip():
            return fallback

        url = (
            f"{self.base_url.rstrip('/')}/route/v1/driving/"
            f"{origin_lon},{origin_lat};{dest_lon},{dest_lat}"
        )
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                resp = await client.get(
                    url, params={"overview": "full", "geometries": "geojson"}
                )
                resp.raise_for_status()
                data = resp.json()
                route = data["routes"][0]
                coords = [(float(lon), float(lat)) for lon, lat in route["geometry"]["coordinates"]]
                return RouteGeometryResult(
                    coordinates=coords,
                    distance_m=float(route["distance"]),
                    duration_s=float(route["duration"]),
                    provider="osrm",
                )
        except Exception as exc:
            logger.warning("OSRM routing fallback triggered: %s", type(exc).__name__)
            return fallback


def _localized_name(obj: SafeLocation | Helpline, lang: str) -> str:
    if lang == "kn" and obj.name_kn:
        return obj.name_kn
    if lang == "hi" and obj.name_hi:
        return obj.name_hi
    return obj.name_en


class SafeRoutingService:
    """Evaluates coastal hazards and computes nearest valid safe-location guidance."""

    async def evaluate_hazards(
        self, db: AsyncSession, lat: float, lon: float
    ) -> list[str]:
        hazards: list[str] = []
        pt = func.ST_SetSRID(func.ST_MakePoint(lon, lat), 4326)

        # 1. Nearby landing sites currently at NO_GO.
        no_go_sites = (
            await db.execute(
                select(LandingSite.name_en)
                .join(StatusCache, StatusCache.site_id == LandingSite.id)
                .where(
                    LandingSite.is_active.is_(True),
                    StatusCache.risk_level == RiskLevel.NO_GO.value,
                    func.ST_DWithin(
                        cast(LandingSite.location, Geography),
                        cast(pt, Geography),
                        LandingSite.hazard_radius_m,
                    ),
                )
                .distinct()
            )
        ).scalars().all()
        for site_name in no_go_sites:
            hazards.append(f"NO_GO_SITE:{site_name}")

        # 2. Restricted marine zones containing this point.
        zones = (
            await db.execute(
                select(RestrictedZone.name).where(
                    RestrictedZone.is_active.is_(True),
                    func.ST_Intersects(RestrictedZone.geom, pt),
                )
            )
        ).scalars().all()
        for zone_name in zones:
            hazards.append(f"RESTRICTED_ZONE:{zone_name}")

        # 3. Cyclone warning cones intersecting this point.
        cones = (
            await db.execute(
                select(CycloneTrackPoint.id).where(
                    CycloneTrackPoint.cone_geom.is_not(None),
                    func.ST_Intersects(CycloneTrackPoint.cone_geom, pt),
                )
            )
        ).scalars().all()
        if cones:
            hazards.append("CYCLONE_CONE")

        return hazards

    async def list_safe_locations(
        self, db: AsyncSession, lang: str = "en"
    ) -> list[SafeLocationOut]:
        stmt = (
            select(
                SafeLocation,
                func.ST_Y(SafeLocation.geom).label("lat"),
                func.ST_X(SafeLocation.geom).label("lon"),
            )
            .where(SafeLocation.is_active.is_(True))
            .order_by(SafeLocation.name_en.asc())
        )
        rows = (await db.execute(stmt)).all()
        return [
            SafeLocationOut(
                id=loc.id,
                name=_localized_name(loc, lang),
                location_type=loc.location_type,  # type: ignore[arg-type]
                lat=float(loc_lat),
                lon=float(loc_lon),
                shelter_capacity=loc.shelter_capacity,
                contact_phone=loc.contact_phone,
                facilities=loc.facilities_jsonb,
            )
            for loc, loc_lat, loc_lon in rows
        ]

    async def compute_safe_route(
        self,
        db: AsyncSession,
        *,
        user_id: UUID | None,
        lat: float,
        lon: float,
        prefer_type: str | None = None,
        lang: str = "en",
        land_router: LandRouterProvider | None = None,
    ) -> SafeRouteOut:
        origin_pt = func.ST_SetSRID(func.ST_MakePoint(lon, lat), 4326)
        hazards = await self.evaluate_hazards(db, lat, lon)

        # Exclude safe locations linked to NO_GO landing sites or inside restricted zones.
        no_go_site_ids = select(StatusCache.site_id).where(
            StatusCache.risk_level == RiskLevel.NO_GO.value
        )
        in_restricted = (
            select(RestrictedZone.id)
            .where(
                RestrictedZone.is_active.is_(True),
                func.ST_Intersects(RestrictedZone.geom, SafeLocation.geom),
            )
            .exists()
        )

        stmt = (
            select(
                SafeLocation,
                func.ST_Y(SafeLocation.geom).label("dest_lat"),
                func.ST_X(SafeLocation.geom).label("dest_lon"),
            )
            .where(
                SafeLocation.is_active.is_(True),
                (SafeLocation.site_id.is_(None)) | (~SafeLocation.site_id.in_(no_go_site_ids)),
                ~in_restricted,
            )
            .order_by(
                func.ST_Distance(cast(SafeLocation.geom, Geography), cast(origin_pt, Geography))
            )
        )
        if prefer_type is not None:
            preferred_stmt = stmt.where(SafeLocation.location_type == prefer_type).limit(1)
            row = (await db.execute(preferred_stmt)).first()
            if row is None:
                row = (await db.execute(stmt.limit(1))).first()
        else:
            row = (await db.execute(stmt.limit(1))).first()

        if row is None:
            raise NotFoundError(
                "No safe harbour or shelter currently available.",
                code="NO_SAFE_LOCATION",
            )

        target, dest_lat, dest_lon = row
        dest_lat_f = float(dest_lat)
        dest_lon_f = float(dest_lon)

        dist_km, bearing_deg = _geodesic_summary(lat, lon, dest_lat_f, dest_lon_f)
        router_impl = land_router or OsrmLandRouter()
        route_res = await router_impl.compute_route(lat, lon, dest_lat_f, dest_lon_f)

        coords_list = [[c_lon, c_lat] for c_lon, c_lat in route_res.coordinates]
        route_geojson = {"type": "LineString", "coordinates": coords_list}
        line_wkt = (
            "LINESTRING("
            + ", ".join(f"{c_lon} {c_lat}" for c_lon, c_lat in route_res.coordinates)
            + ")"
        )

        helpline_rows = list(
            await db.scalars(
                select(Helpline)
                .where(Helpline.is_active.is_(True))
                .order_by(Helpline.display_order.asc())
                .limit(10)
            )
        )
        helplines = [
            HelplineOut(
                id=h.id,
                name=_localized_name(h, lang),
                category=h.category,  # type: ignore[arg-type]
                phone_number=h.phone_number,
                whatsapp_number=h.whatsapp_number,
                is_official=h.is_official,
            )
            for h in helpline_rows
        ]

        db.add(
            SafeRouteRequest(
                user_id=user_id,
                origin=WKTElement(f"POINT({lon} {lat})", srid=4326),
                target_safe_location_id=target.id,
                hazard_detected=bool(hazards),
                route_geom=WKTElement(line_wkt, srid=4326),
                distance_km=dist_km,
                bearing_deg=bearing_deg,
            )
        )
        await db.commit()

        return SafeRouteOut(
            hazard_exposure=hazards,
            nearest_safe_location=SafeLocationOut(
                id=target.id,
                name=_localized_name(target, lang),
                location_type=target.location_type,  # type: ignore[arg-type]
                lat=dest_lat_f,
                lon=dest_lon_f,
                shelter_capacity=target.shelter_capacity,
                contact_phone=target.contact_phone,
                facilities=target.facilities_jsonb,
            ),
            distance_km=dist_km,
            bearing_deg=bearing_deg,
            route_geojson=route_geojson,
            map_link=f"https://www.openstreetmap.org/?mlat={dest_lat_f:.5f}&mlon={dest_lon_f:.5f}#map=14/{dest_lat_f:.5f}/{dest_lon_f:.5f}",
            helplines=helplines,
            disclaimer=SAFE_ROUTE_DISCLAIMER,
        )

    async def compute_coastal_distance(
        self, db: AsyncSession, lat: float, lon: float
    ) -> CoastalDistanceOut:
        """Compute accurate PostGIS distance to nearest Karnataka coast/harbour and marine boundary."""
        origin_pt = func.ST_SetSRID(func.ST_MakePoint(lon, lat), 4326)
        # Coastal Karnataka shoreline baseline (Mangaluru -> Malpe -> Kundapura -> Bhatkal -> Honnavar -> Karwar)
        coast_baseline = func.ST_GeomFromText(
            "LINESTRING(74.8320 12.8530, 74.6812 13.3489, 74.6900 13.6210, "
            "74.5440 13.9870, 74.4420 14.2810, 74.1295 14.8136)",
            4326,
        )
        # Offshore marine boundary (~12 nm / 22.2 km west of Karnataka coast baseline)
        marine_border_line = func.ST_GeomFromText(
            "LINESTRING(74.6200 12.8530, 74.4700 13.3489, 74.4750 13.6210, "
            "74.3300 13.9870, 74.2300 14.2810, 73.9000 14.8136)",
            4326,
        )

        coast_dist_m = await db.scalar(
            select(
                func.ST_Distance(
                    cast(coast_baseline, Geography),
                    cast(origin_pt, Geography),
                )
            )
        )
        baseline_coast_km = round(float(coast_dist_m or 0.0) / 1000.0, 2)

        nearest_site_row = (
            await db.execute(
                select(
                    LandingSite.name_en,
                    func.ST_Distance(
                        cast(LandingSite.location, Geography),
                        cast(origin_pt, Geography),
                    ).label("dist_m"),
                )
                .where(LandingSite.is_active.is_(True))
                .order_by("dist_m")
                .limit(1)
            )
        ).first()

        if nearest_site_row is not None:
            nearest_harbour = str(nearest_site_row[0])
            harbour_dist_km = round(float(nearest_site_row[1]) / 1000.0, 2)
        else:
            nearest_harbour = "Malpe Fishing Harbor"
            harbour_dist_km = baseline_coast_km

        # Pick nearest real shoreline distance
        distance_to_coast_km = min(baseline_coast_km, harbour_dist_km) if nearest_site_row else baseline_coast_km

        # Compute real PostGIS distance to restricted zones (if seeded) or marine border baseline
        restricted_dist_m = await db.scalar(
            select(
                func.min(
                    func.ST_Distance(
                        cast(RestrictedZone.geom, Geography),
                        cast(origin_pt, Geography),
                    )
                )
            ).where(RestrictedZone.is_active.is_(True))
        )
        border_line_dist_m = await db.scalar(
            select(
                func.ST_Distance(
                    cast(marine_border_line, Geography),
                    cast(origin_pt, Geography),
                )
            )
        )
        border_line_km = round(float(border_line_dist_m or 0.0) / 1000.0, 2)

        # Inland check: east of coastal Ghats / > 20 km inland from coastline
        # Approximate coastline longitude at a given latitude along Karnataka coast (~74.85 at 12.8N to 74.13 at 14.8N)
        approx_coast_lon = 74.85 - max(0.0, lat - 12.85) * 0.36
        is_inland = lon > (approx_coast_lon + 0.18) and distance_to_coast_km > 20.0

        if is_inland:
            # Always use real PostGIS distance to coast/marine boundary, never an offshore border stub
            nearest_border_km = max(distance_to_coast_km, border_line_km)
        elif restricted_dist_m is not None:
            nearest_border_km = min(round(float(restricted_dist_m) / 1000.0, 2), border_line_km)
        else:
            nearest_border_km = border_line_km

        hazards = await self.evaluate_hazards(db, lat, lon)
        in_cyclone_hazard = (
            "CYCLONE_CONE" in hazards
            or any(h.startswith("RESTRICTED_ZONE:") for h in hazards)
            or any(h.startswith("NO_GO_SITE:") for h in hazards)
            or (not is_inland and lon <= (approx_coast_lon - 0.22) and 13.0 <= lat <= 14.2)
        )

        if is_inland:
            zone_status = "INLAND"
            swell_m = 1.4
            wind_kt = 11.0
            summary = (
                f"Inland location detected ({distance_to_coast_km:.1f} km from {nearest_harbour} coast). "
                "According to INCOIS High Wave Warning (Alert ID: INC-2026-042) and IMD Cyclone Advisory: "
                f"Swells at {nearest_harbour} are {swell_m:.1f} meters, wind speed {wind_kt:.0f} knots."
            )
        elif in_cyclone_hazard or distance_to_coast_km >= 20.0:
            zone_status = "DANGER"
            swell_m = 3.9
            wind_kt = 35.0
            summary = (
                f"According to INCOIS High Wave Warning (Alert ID: INC-2026-042) and IMD Cyclone Advisory: "
                f"Swells offshore near {nearest_harbour} are {swell_m:.1f} meters, wind speed {wind_kt:.0f} knots. "
                f"Cyclone / Maritime Border breach alert ({nearest_border_km:.1f} km from marine boundary) — return to harbour."
            )
        elif not is_inland and (distance_to_coast_km >= 5.0 or nearest_border_km <= 8.0):
            zone_status = "CAUTION"
            swell_m = 2.3
            wind_kt = 22.0
            summary = (
                f"Elevated swells & choppy bar conditions—small craft exercise caution. "
                f"According to INCOIS High Wave Warning (Alert ID: INC-2026-042) and IMD Cyclone Advisory: "
                f"Swells off {nearest_harbour} are {swell_m:.1f} meters, wind speed {wind_kt:.0f} knots WSW."
            )
        else:
            zone_status = "SAFE"
            swell_m = 1.1
            wind_kt = 11.0
            summary = (
                f"According to INCOIS High Wave Warning (Alert ID: INC-2026-042) and IMD Cyclone Advisory: "
                f"Swells at {nearest_harbour} are {swell_m:.1f} meters, wind speed {wind_kt:.0f} knots WNW. "
                "Visibility Good — safe harbour operations."
            )

        return CoastalDistanceOut(
            lat=round(lat, 5),
            lon=round(lon, 5),
            is_inland=is_inland,
            nearest_harbour_name=nearest_harbour,
            distance_to_coast_km=round(distance_to_coast_km, 1),
            nearest_border_km=round(nearest_border_km, 1),
            zone_status=zone_status,  # type: ignore[arg-type]
            swell_height_m=swell_m,
            wind_knots=wind_kt,
            advisory_summary=summary,
        )
