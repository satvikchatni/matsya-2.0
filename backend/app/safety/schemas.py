"""Pydantic v2 request and response schemas for safety, SOS, trips, and routing."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

SOS_DISCLAIMER = (
    "Cellular/WhatsApp SOS is an emergency aid only, not an EPIRB or marine VHF substitute."
)
SAFE_ROUTE_DISCLAIMER = (
    "Distance and bearing guidance only, not marine navigation. Follow official warnings."
)
CELLULAR_WARNING = "Requires cellular or internet connectivity at sea."


class _InputBase(BaseModel):
    model_config = ConfigDict(extra="forbid", hide_input_in_errors=True)


class _OutputBase(BaseModel):
    model_config = ConfigDict(from_attributes=True, hide_input_in_errors=True)


class HelplineOut(_OutputBase):
    id: UUID
    name: str
    category: Literal[
        "COAST_GUARD",
        "COASTAL_POLICE",
        "DISASTER_CONTROL",
        "FISHERIES_DEPT",
        "AMBULANCE",
    ]
    phone_number: str
    whatsapp_number: str | None = None
    is_official: bool = True


class HelplineAdminIn(_InputBase):
    name_en: str = Field(min_length=1, max_length=150)
    name_kn: str | None = Field(default=None, max_length=150)
    name_hi: str | None = Field(default=None, max_length=150)
    category: Literal[
        "COAST_GUARD",
        "COASTAL_POLICE",
        "DISASTER_CONTROL",
        "FISHERIES_DEPT",
        "AMBULANCE",
    ]
    phone_number: str = Field(min_length=3, max_length=32)
    whatsapp_number: str | None = Field(default=None, max_length=32)
    display_order: int = 0
    is_official: bool = True
    is_active: bool = True


class SosTriggerIn(_InputBase):
    """`lat`/`lon` are omitted when the phone has no GPS fix. Never send a placeholder."""

    lat: float | None = Field(default=None, ge=-90.0, le=90.0)
    lon: float | None = Field(default=None, ge=-180.0, le=180.0)
    trip_id: UUID | None = None
    note: str | None = Field(default=None, max_length=1000)
    # Optional client-generated UUID for offline outbox idempotency.
    client_uuid: UUID | None = None
    # Origin marker (e.g. manual_sos, offline_outbox, auto_overdue_timer).
    source: str = Field(default="manual_sos", max_length=32)
    # Used only when the account has no stored emergency contacts.
    contacts: list[str] | None = Field(default=None, max_length=2)

    @model_validator(mode="after")
    def _both_or_neither(self) -> SosTriggerIn:
        if (self.lat is None) != (self.lon is None):
            raise ValueError("Provide both lat and lon, or neither.")
        return self


class SosContactDelivery(_OutputBase):
    phone: str
    name: str | None = None
    source: Literal["profile", "request", "demo_fallback"]
    sms_status: Literal["sent", "failed", "dry_run", "invalid_number"]
    whatsapp_status: Literal["sent", "failed", "dry_run", "invalid_number"]
    sms_sid: str | None = None
    whatsapp_sid: str | None = None
    sms_error: str | None = None
    whatsapp_error: str | None = None


class SosEventOut(_OutputBase):
    id: UUID
    status: Literal["ACTIVE", "ACKNOWLEDGED", "ANSWERED", "RESOLVED", "ALL_CLEAR", "CANCELLED"]
    lat: float | None = Field(default=None, ge=-90.0, le=90.0)
    lon: float | None = Field(default=None, ge=-180.0, le=180.0)
    notified_contacts_count: int
    cancel_notified_contacts_count: int | None = None
    nearest_harbour: str | None = None
    alert_message: str | None = None
    triggered_at: datetime
    cancelled_at: datetime | None = None
    acknowledged_at: datetime | None = None
    resolved_at: datetime | None = None
    responder_id: UUID | None = None
    client_uuid: UUID | None = None
    source: str = "manual_sos"
    dismissed_by_guard: bool = False
    action_history: list[dict[str, Any]] = Field(default_factory=list)
    latest_hail_message: str | None = None
    latest_hail_at: datetime | None = None
    cellular_warning: str = CELLULAR_WARNING
    disclaimer: str = SOS_DISCLAIMER
    contact_deliveries: list[SosContactDelivery] = Field(default_factory=list)
    incident_logged: bool = True
    safety_points_awarded: int = 0
    safety_points_total: int = 0


class ActiveSosOut(_OutputBase):
    id: UUID
    user_id: UUID | None = None
    status: Literal["ACTIVE", "ACKNOWLEDGED", "ANSWERED", "RESOLVED", "ALL_CLEAR", "CANCELLED"] = "ACTIVE"
    source: str = "manual_sos"
    dismissed_by_guard: bool = False
    lat: float | None = None
    lon: float | None = None
    triggered_at: datetime
    acknowledged_at: datetime | None = None
    resolved_at: datetime | None = None
    responder_id: UUID | None = None
    display_name: str | None = None
    fisher_phone: str | None = None
    vessel_id: str | None = None
    note: str | None = None
    action_history: list[dict[str, Any]] = Field(default_factory=list)


class SosRespondIn(_InputBase):
    status: Literal["ACKNOWLEDGED", "ANSWERED", "RESOLVED", "ALL_CLEAR"]
    note: str | None = Field(default=None, max_length=500)


class SosHailIn(_InputBase):
    message: str = Field(min_length=1, max_length=1000)


class SosHailOut(_OutputBase):
    sos_id: UUID
    dispatched_to: str | None = None
    sms_status: str
    whatsapp_status: str
    action_history: list[dict[str, Any]] = Field(default_factory=list)
    sent_at: datetime


class CoastalDistanceOut(_OutputBase):
    lat: float
    lon: float
    is_inland: bool
    nearest_harbour_name: str
    distance_to_coast_km: float
    nearest_border_km: float
    zone_status: Literal["SAFE", "CAUTION", "DANGER", "INLAND"]
    swell_height_m: float
    wind_knots: float
    advisory_summary: str


class SafeRouteIn(_InputBase):
    lat: float = Field(ge=-90.0, le=90.0)
    lon: float = Field(ge=-180.0, le=180.0)
    prefer_type: Literal["HARBOUR", "LANDING_SITE", "RELIEF_SHELTER"] | None = None


class SafeLocationOut(_OutputBase):
    id: UUID
    name: str
    location_type: Literal["HARBOUR", "LANDING_SITE", "RELIEF_SHELTER"]
    lat: float = Field(ge=-90.0, le=90.0)
    lon: float = Field(ge=-180.0, le=180.0)
    shelter_capacity: int | None = None
    contact_phone: str | None = None
    facilities: dict[str, Any] = Field(default_factory=dict)


class SafeRouteOut(_OutputBase):
    hazard_exposure: list[str] = Field(default_factory=list)
    nearest_safe_location: SafeLocationOut
    distance_km: float
    bearing_deg: float
    route_geojson: dict[str, Any] | None = None
    map_link: str
    helplines: list[HelplineOut] = Field(default_factory=list)
    disclaimer: str = SAFE_ROUTE_DISCLAIMER


class TripStartIn(_InputBase):
    site_id: UUID | None = None
    expected_return_site_id: UUID | None = None
    expected_return_at: datetime
    crew_count: int | None = Field(default=None, ge=1, le=200)
    vessel_info: str | None = Field(default=None, max_length=150)


class TripExtendIn(_InputBase):
    new_expected_return_at: datetime


class TripDemoOverrideIn(_InputBase):
    seconds_remaining: int = Field(ge=0, le=86400)


class TripOut(_OutputBase):
    id: UUID
    user_id: UUID
    site_id: UUID | None = None
    expected_return_site_id: UUID | None = None
    crew_count: int | None = None
    vessel_info: str | None = None
    status: Literal[
        "ACTIVE",
        "EXTENDED",
        "SAFE",
        "COMPLETED",
        "OVERDUE",
        "OVERDUE_REMINDED",
        "ESCALATED",
        "SOS",
    ]
    started_at: datetime
    expected_return_at: datetime
    extended_until: datetime | None = None
    checked_in_at: datetime | None = None


class TripLocationPingIn(_InputBase):
    lat: float = Field(ge=-90.0, le=90.0)
    lon: float = Field(ge=-180.0, le=180.0)
    speed_knots: float | None = Field(default=None, ge=0.0, le=100.0)
    heading_deg: float | None = Field(default=None, ge=0.0, le=360.0)
    metadata_jsonb: dict[str, Any] = Field(default_factory=dict)
    recorded_at: datetime | None = None


class TripLocationPingOut(_OutputBase):
    id: UUID
    trip_id: UUID
    lat: float = Field(ge=-90.0, le=90.0)
    lon: float = Field(ge=-180.0, le=180.0)
    speed_knots: float | None = None
    heading_deg: float | None = None
    metadata_jsonb: dict[str, Any] = Field(default_factory=dict)
    recorded_at: datetime


class OverdueCheckOut(_OutputBase):
    checked_at: datetime
    reminded_trip_ids: list[UUID] = Field(default_factory=list)
    escalated_trip_ids: list[UUID] = Field(default_factory=list)


class GeofenceCheckOut(_OutputBase):
    in_restricted_zone: bool
    zones: list[dict[str, Any]] = Field(default_factory=list)
    dataset_populated: bool


class ShoreTripOut(_OutputBase):
    id: UUID
    user_id: UUID
    fisherman_name: str | None = None
    fisherman_phone: str | None = None
    vessel_id: str | None = None
    vessel_info: str | None = None
    crew_count: int | None = None
    harbour_name: str | None = None
    lat: float | None = None
    lon: float | None = None
    status: Literal[
        "ACTIVE",
        "EXTENDED",
        "SAFE",
        "COMPLETED",
        "OVERDUE",
        "OVERDUE_REMINDED",
        "ESCALATED",
        "SOS",
    ]
    started_at: datetime
    expected_return_at: datetime
    extended_until: datetime | None = None
    checked_in_at: datetime | None = None
    last_ping_at: datetime | None = None
