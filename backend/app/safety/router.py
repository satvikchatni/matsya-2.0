"""FastAPI router for SOS, safe-harbour routing, trips, geofence checks, and helplines."""

from __future__ import annotations

from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.core.config import get_settings
from app.core.dependencies import (
    DbSession,
    bearer_scheme,
    get_current_user,
    get_optional_user,
)
from app.core.protocols import MessagingProvider
from app.safety.routing import SafeRoutingService
from app.safety.schemas import (
    ActiveSosOut,
    CoastalDistanceOut,
    GeofenceCheckOut,
    HelplineOut,
    OverdueCheckOut,
    SafeLocationOut,
    SafeRouteIn,
    SafeRouteOut,
    ShoreTripOut,
    SosEventOut,
    SosHailIn,
    SosHailOut,
    SosRespondIn,
    SosTriggerIn,
    TripDemoOverrideIn,
    TripExtendIn,
    TripLocationPingIn,
    TripLocationPingOut,
    TripOut,
    TripStartIn,
)
from app.safety.service import (
    GeofenceService,
    HelplineService,
    SosService,
    TripService,
)
from app.users.models import User

router = APIRouter(prefix="/api/v1/safety", tags=["safety"])
safety_alias_router = APIRouter(prefix="/api", tags=["safety"])

CurrentUser = Annotated[User, Depends(get_current_user)]
OptionalUser = Annotated[User | None, Depends(get_optional_user)]


async def require_coast_guard(user: CurrentUser) -> User:
    """Enforce Coast Guard RBAC on Shore Monitor & SOS command response routes."""
    if (user.role or "fisherman").lower() != "coast_guard":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Coast Guard privileges required for Shore Monitor access.",
        )
    return user


CoastGuardUser = Annotated[User, Depends(require_coast_guard)]

# Reserved number that owns anonymous demo incidents; it is never messaged.
DEMO_GUEST_PHONE = "+910000000000"

routing_service = SafeRoutingService()
geofence_service = GeofenceService()
helpline_service = HelplineService()
trip_service = TripService()
sos_service = SosService()


async def get_sos_user(
    db: DbSession,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> User:
    """The signed-in user, or the shared demo guest when no token is sent outside production.

    A bad or expired token is rejected rather than treated as a guest, because a guest SOS
    would not reach that fisher's own contacts.
    """
    if credentials is not None or get_settings().APP_ENV == "production":
        return await get_current_user(credentials, db)
    guest = await db.scalar(select(User).where(User.phone_number == DEMO_GUEST_PHONE))
    if guest is None:
        guest = User(phone_number=DEMO_GUEST_PHONE, display_name="Demo Guest", language="en")
        db.add(guest)
        try:
            await db.commit()
        except IntegrityError:
            await db.rollback()
            guest = await db.scalar(select(User).where(User.phone_number == DEMO_GUEST_PHONE))
    return guest


SosUser = Annotated[User, Depends(get_sos_user)]


def _optional_messaging(request: Request) -> MessagingProvider | None:
    return getattr(request.app.state, "messaging", None)


@router.post("/sos", response_model=SosEventOut, status_code=201)
async def trigger_sos(
    body: SosTriggerIn,
    user: CurrentUser,
    db: DbSession,
    request: Request,
) -> SosEventOut:
    """Trigger one-tap SOS broadcast to emergency contacts via Twilio SMS/WhatsApp."""
    return await sos_service.trigger_sos(
        db, user, body, messaging=_optional_messaging(request)
    )


@safety_alias_router.post("/sos", response_model=SosEventOut, status_code=200)
async def trigger_sos_web(
    body: SosTriggerIn,
    user: SosUser,
    db: DbSession,
    request: Request,
) -> SosEventOut:
    """SOS for the web app and bot simulator. Outside production, anonymous demo use is allowed."""
    if user.phone_number == DEMO_GUEST_PHONE and not get_settings().SOS_GUEST_CONTACTS_ENABLED:
        # Anonymous callers must not be able to choose who receives a paid message.
        body = body.model_copy(update={"contacts": None})
    return await sos_service.trigger_sos(
        db, user, body, messaging=_optional_messaging(request)
    )


@safety_alias_router.post("/sos/{sos_id}/resolve", response_model=SosEventOut)
async def resolve_sos(sos_id: UUID, user: SosUser, db: DbSession) -> SosEventOut:
    """Mark an active SOS resolved and send an all-clear."""
    return await sos_service.resolve_sos(db, user, sos_id)


@safety_alias_router.get("/sos/active", response_model=list[ActiveSosOut])
async def list_active_sos(user: CoastGuardUser, db: DbSession) -> list[ActiveSosOut]:
    """Open SOS beacons for the Coast Guard shore monitor."""
    del user
    return await sos_service.list_active_sos(db)


@router.get("/shore/sos", response_model=list[ActiveSosOut])
@safety_alias_router.get("/sos/shore", response_model=list[ActiveSosOut])
async def list_shore_sos(user: CoastGuardUser, db: DbSession) -> list[ActiveSosOut]:
    """Full 24h SOS queue (ACTIVE -> ACKNOWLEDGED -> RESOLVED -> ALL_CLEAR) for Coast Guard."""
    del user
    return await sos_service.list_shore_sos(db)


@router.get("/shore/trips", response_model=list[ShoreTripOut])
@safety_alias_router.get("/trips/shore", response_model=list[ShoreTripOut])
async def list_shore_trips(user: CoastGuardUser, db: DbSession) -> list[ShoreTripOut]:
    """Live checked-in fisherman trips & recent returns for Coast Guard Shore Monitor."""
    del user
    return await trip_service.list_shore_trips(db)


@router.post("/sos/{sos_id}/respond", response_model=SosEventOut)
@safety_alias_router.post("/sos/{sos_id}/respond", response_model=SosEventOut)
async def respond_to_sos(
    sos_id: UUID,
    body: SosRespondIn,
    user: CoastGuardUser,
    db: DbSession,
) -> SosEventOut:
    """Coast Guard triage status transition (ACKNOWLEDGED, RESOLVED, ALL_CLEAR)."""
    return await sos_service.respond_to_sos(
        db, user, sos_id, new_status=body.status, note=body.note
    )


@router.post("/sos/{sos_id}/hail", response_model=SosHailOut)
@safety_alias_router.post("/sos/{sos_id}/hail", response_model=SosHailOut)
async def hail_sos_vessel(
    sos_id: UUID,
    body: SosHailIn,
    user: CoastGuardUser,
    db: DbSession,
) -> SosHailOut:
    """Coast Guard dispatch hail / message directly to distressed fisherman via Twilio."""
    return await sos_service.hail_vessel(db, user, sos_id, message=body.message)


@router.patch("/sos/{sos_id}/dismiss", response_model=SosEventOut)
@safety_alias_router.patch("/sos/{sos_id}/dismiss", response_model=SosEventOut)
async def dismiss_sos_card(
    sos_id: UUID,
    user: CoastGuardUser,
    db: DbSession,
) -> SosEventOut:
    """Persist Shore Monitor dismissal for a resolved/answered SOS without deleting DB audit."""
    return await sos_service.dismiss_sos(db, user, sos_id)


@router.get("/sos/my-latest", response_model=SosEventOut | None)
@safety_alias_router.get("/sos/my-latest", response_model=SosEventOut | None)
async def get_my_latest_sos(user: CurrentUser, db: DbSession) -> SosEventOut | None:
    """Fetch the logged-in fisherman's latest 24h SOS status and Coast Guard hail message."""
    return await sos_service.get_latest_user_sos(db, user.id)


@router.get("/coastal-distance", response_model=CoastalDistanceOut)
@safety_alias_router.get("/safety/coastal-distance", response_model=CoastalDistanceOut)
async def get_coastal_distance(
    db: DbSession,
    lat: float = Query(ge=-90.0, le=90.0),
    lon: float = Query(ge=-180.0, le=180.0),
) -> CoastalDistanceOut:
    """Compute PostGIS ST_Distance to nearest coastal harbour, marine boundary, and hazard status."""
    return await routing_service.compute_coastal_distance(db, lat, lon)


@router.post("/sos/{sos_id}/cancel", response_model=SosEventOut)
async def cancel_sos(
    sos_id: UUID,
    user: CurrentUser,
    db: DbSession,
    request: Request,
) -> SosEventOut:
    """Cancel an active SOS and notify ACTIVE opted-in emergency contacts."""
    return await sos_service.cancel_sos(
        db, user, sos_id, messaging=_optional_messaging(request)
    )


@router.post("/route", response_model=SafeRouteOut)
async def compute_safe_route(
    body: SafeRouteIn,
    db: DbSession,
    user: OptionalUser,
) -> SafeRouteOut:
    """Compute distance, bearing, and route guidance to the nearest safe harbour/shelter."""
    return await routing_service.compute_safe_route(
        db,
        user_id=user.id if user is not None else None,
        lat=body.lat,
        lon=body.lon,
        prefer_type=body.prefer_type,
        lang=user.language if user is not None else "en",
    )


@router.get("/safe-locations", response_model=list[SafeLocationOut])
async def list_safe_locations(
    db: DbSession,
    lang: Literal["kn", "en", "hi"] = "en",
) -> list[SafeLocationOut]:
    """List active sheltered harbours, landing sites, and relief shelters."""
    return await routing_service.list_safe_locations(db, lang=lang)


@router.post("/trips", response_model=TripOut, status_code=201)
async def start_trip(
    body: TripStartIn,
    user: CurrentUser,
    db: DbSession,
) -> TripOut:
    """Start a sea trip / float-plan check-in timer."""
    return await trip_service.start_trip(db, user, body)


@router.get("/trips/active", response_model=TripOut | None)
async def get_active_trip(user: CurrentUser, db: DbSession) -> TripOut | None:
    """Return the authenticated user's active trip, if any."""
    return await trip_service.get_active_trip(db, user.id)


@router.post("/trips/{trip_id}/pings", response_model=TripLocationPingOut, status_code=201)
async def record_trip_ping(
    trip_id: UUID,
    body: TripLocationPingIn,
    user: CurrentUser,
    db: DbSession,
) -> TripLocationPingOut:
    """Record a GPS telemetry breadcrumb ping for an active trip."""
    return await trip_service.record_ping(db, user, trip_id, body)


@router.post("/trips/{trip_id}/extend", response_model=TripOut)
async def extend_trip(
    trip_id: UUID,
    body: TripExtendIn,
    user: CurrentUser,
    db: DbSession,
) -> TripOut:
    """Extend a trip's expected return time."""
    return await trip_service.extend_trip(db, user, trip_id, body.new_expected_return_at)


@router.post("/trips/demo-override", response_model=TripOut)
async def demo_override_trip_timer(
    body: TripDemoOverrideIn,
    user: CurrentUser,
    db: DbSession,
) -> TripOut:
    """Demo simulator control: update backend expected_return_at for the active trip."""
    return await trip_service.override_active_trip_timer(db, user, body.seconds_remaining)


@router.post("/trips/{trip_id}/checkin", response_model=TripOut)
async def checkin_trip(
    trip_id: UUID,
    user: CurrentUser,
    db: DbSession,
) -> TripOut:
    """Mark a trip as safely returned."""
    return await trip_service.checkin_safe(db, user, trip_id)


@router.post("/trips/check-overdue", response_model=OverdueCheckOut)
async def check_overdue_trips(
    user: CurrentUser,
    db: DbSession,
    request: Request,
) -> OverdueCheckOut:
    """Evaluate overdue trips and run reminder/escalation state transitions."""
    del user
    return await trip_service.process_overdue_trips(
        db, messaging=_optional_messaging(request)
    )


@router.get("/geofence/check", response_model=GeofenceCheckOut)
async def check_geofence(
    db: DbSession,
    lat: float = Query(ge=-90.0, le=90.0),
    lon: float = Query(ge=-180.0, le=180.0),
) -> GeofenceCheckOut:
    """Check whether coordinates fall inside an active restricted marine zone."""
    return await geofence_service.check_point(db, lat, lon)


@router.get("/helplines", response_model=list[HelplineOut])
async def list_helplines(
    db: DbSession,
    lang: Literal["kn", "en", "hi"] = "en",
) -> list[HelplineOut]:
    """List verified official emergency helpline numbers."""
    return await helpline_service.list_active_helplines(db, lang=lang)


@router.post("/broadcast")
async def broadcast_coastal_alert(
    message: str = Query(min_length=1, max_length=1000),
    phone_numbers: list[str] = Query(default=[]),
) -> dict[str, object]:
    """Dispatch coastal advisory broadcast via TwilioMessagingService (WhatsApp + SMS fallback)."""
    from app.services.twilio_service import TwilioMessagingService

    twilio_svc = TwilioMessagingService()
    results = []
    for phone in phone_numbers:
        res = await twilio_svc.send_alert(phone, message, channel="both")
        results.append({"phone_suffix": phone[-4:], **res})
    return {"dispatched_count": len(results), "results": results}
