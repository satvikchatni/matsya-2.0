"""`/api/sos`: demo guest use, honest delivery status and resolve."""

from __future__ import annotations

import pytest
from fastapi import FastAPI
from httpx import AsyncClient

from app.services.twilio_service import TwilioMessagingService, normalize_e164
from app.whatsapp.simulate import router as simulate_router


def test_indian_numbers_are_normalized() -> None:
    for raw in ("98450 33344", "098450-33344", "919845033344", "whatsapp:+91 9845033344"):
        assert normalize_e164(raw) == "+919845033344"


@pytest.mark.asyncio
async def test_guest_sos_is_logged_and_never_uses_request_contacts(
    async_client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def dry(self: TwilioMessagingService, to: str, body: str) -> str:
        return "dry-run-test"

    monkeypatch.setattr(TwilioMessagingService, "send_sms", dry)
    monkeypatch.setattr(TwilioMessagingService, "send_whatsapp", dry)

    resp = await async_client.post(
        "/api/sos", json={"lat": 13.35, "lon": 74.68, "contacts": ["9845000000"]}
    )

    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ACTIVE" and data["incident_logged"] is True
    assert data["notified_contacts_count"] == 0
    for delivery in data["contact_deliveries"]:
        assert delivery["source"] == "demo_fallback"
        assert delivery["sms_status"] == "dry_run"

    resolved = await async_client.post(f"/api/sos/{data['id']}/resolve")
    assert resolved.status_code == 200
    assert resolved.json()["status"] == "RESOLVED"


@pytest.mark.asyncio
async def test_sos_with_bad_token_is_not_downgraded_to_guest(async_client: AsyncClient) -> None:
    resp = await async_client.post(
        "/api/sos", json={}, headers={"Authorization": "Bearer not-a-token"}
    )
    assert resp.status_code == 401


@pytest.mark.asyncio
async def test_whatsapp_simulator_weather_and_route_and_rejects_timer(
    app: FastAPI, async_client: AsyncClient
) -> None:
    app.include_router(simulate_router)
    here = {"lat": 13.3489, "lon": 74.6812}

    weather = await async_client.post("/api/whatsapp/simulate", json={"action": "weather", **here})
    assert weather.status_code == 200
    assert weather.json()["data"]["zone_status"] == "SAFE"

    route = await async_client.post("/api/whatsapp/simulate", json={"action": "route", **here})
    assert route.status_code == 200
    assert "harbour" in route.json()["data"]

    timer = await async_client.post("/api/whatsapp/simulate", json={"action": "timer", **here})
    assert timer.status_code == 422
