"""JSON endpoint behind the in-app `/whatsapp` simulator.

Returns data only; the web client words it in the user's language (and can do the same
offline). Nothing here sends a Twilio message. SOS goes through `POST /api/sos`.
"""

from __future__ import annotations

import logging
from typing import Any, Literal

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field

from app.core.dependencies import DbSession
from app.safety.router import SosUser, routing_service
from app.voice_rag.service import VoiceRagAssistantService

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/whatsapp", tags=["whatsapp-simulator"])
_assistant = VoiceRagAssistantService()


class SimulateIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    action: Literal["weather", "route", "ask"]
    message: str = Field(default="", max_length=1000)
    lang: Literal["en", "hi", "kn"] = "en"
    lat: float = Field(ge=-90.0, le=90.0)
    lon: float = Field(ge=-180.0, le=180.0)


class SimulateOut(BaseModel):
    action: str
    data: dict[str, Any]


@router.post("/simulate", response_model=SimulateOut)
async def simulate(body: SimulateIn, user: SosUser, db: DbSession) -> SimulateOut:
    """Run one bot action against the same services the rest of the app uses."""
    if body.action == "weather":
        info = await routing_service.compute_coastal_distance(db, body.lat, body.lon)
        data: dict[str, Any] = info.model_dump()
    elif body.action == "route":
        route = await routing_service.compute_safe_route(
            db, user_id=user.id, lat=body.lat, lon=body.lon, lang=body.lang
        )
        dest = route.nearest_safe_location
        data = {
            "harbour": dest.name,
            "distance_km": route.distance_km,
            "bearing_deg": route.bearing_deg,
            "map_link": f"https://maps.google.com/?q={dest.lat},{dest.lon}",
        }
    else:
        answer = await _assistant.handle_text_query(
            db,
            body.message,
            lang=body.lang,
            channel="WEB",
            user=user,
            site_id=user.home_site_id,
            session_id=None,
            lat=body.lat,
            lon=body.lon,
            with_tts=False,
        )
        data = {"answer": answer.answer}
    return SimulateOut(action=body.action, data=data)
