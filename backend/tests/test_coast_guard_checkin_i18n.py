"""Verification tests for Shore RBAC, SOS response/outbox, overdue auto-SOS, nearest PFZ, and kok/tcy."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token
from app.safety.models import SosEvent, Trip, TripStatus
from app.safety.schemas import TripLocationPingIn, TripStartIn
from app.safety.service import TripService
from app.services.sarvam_service import to_sarvam_lang
from app.services.twilio_service import TwilioMessagingService
from app.users.models import User


def _auth_header(user: User) -> dict[str, str]:
    token = create_access_token(str(user.id))
    return {"Authorization": f"Bearer {token}"}


@pytest.mark.asyncio
async def test_shore_monitor_rbac_and_sos_lifecycle(
    async_client: AsyncClient,
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def dry(self: TwilioMessagingService, to: str, body: str) -> str:
        return "dry-run-ok"

    monkeypatch.setattr(TwilioMessagingService, "send_sms", dry)
    monkeypatch.setattr(TwilioMessagingService, "send_whatsapp", dry)

    fisher = User(
        phone_number="+919845111111",
        display_name="Ramesh Naik",
        role="fisherman",
        language="kn",
        setup_completed=True,
    )
    cg = User(
        phone_number="+919845222222",
        display_name="Inspector Rao",
        role="coast_guard",
        language="en",
        setup_completed=True,
    )
    db_session.add_all([fisher, cg])
    await db_session.commit()
    await db_session.refresh(fisher)
    await db_session.refresh(cg)

    # 1. Non-coast-guard user is blocked (403)
    forbid_resp = await async_client.get(
        "/api/v1/safety/shore/sos", headers=_auth_header(fisher)
    )
    assert forbid_resp.status_code == 403
    assert (
        await async_client.get("/api/sos/active", headers=_auth_header(fisher))
    ).status_code == 403

    # 2. Offline outbox client_uuid deduplication
    client_uuid = str(uuid.uuid4())
    sos1 = await async_client.post(
        "/api/sos",
        headers=_auth_header(fisher),
        json={
            "lat": 12.8536,
            "lon": 74.8325,
            "note": "Engine stalled",
            "client_uuid": client_uuid,
            "source": "offline_outbox",
        },
    )
    assert sos1.status_code == 200
    sos1_data = sos1.json()
    sos2 = await async_client.post(
        "/api/sos",
        headers=_auth_header(fisher),
        json={
            "lat": 12.8536,
            "lon": 74.8325,
            "note": "Engine stalled",
            "client_uuid": client_uuid,
            "source": "offline_outbox",
        },
    )
    assert sos2.status_code == 200
    assert sos2.json()["id"] == sos1_data["id"]

    # 3. Coast Guard lists, hails, acknowledges, resolves, and sends all clear + dismiss
    shore_list = await async_client.get("/api/v1/safety/shore/sos", headers=_auth_header(cg))
    assert shore_list.status_code == 200
    assert any(item["id"] == sos1_data["id"] for item in shore_list.json())

    # Active unresolved SOS cannot be dismissed
    cant_dismiss = await async_client.patch(
        f"/api/sos/{sos1_data['id']}/dismiss", headers=_auth_header(cg)
    )
    assert cant_dismiss.status_code == 422

    hail_resp = await async_client.post(
        f"/api/v1/safety/sos/{sos1_data['id']}/hail",
        headers=_auth_header(cg),
        json={"message": "Coast Guard vessel dispatched — ETA 15 min, hold position"},
    )
    assert hail_resp.status_code == 200
    assert len(hail_resp.json()["action_history"]) >= 2

    latest_fisher_sos = await async_client.get(
        "/api/v1/safety/sos/my-latest", headers=_auth_header(fisher)
    )
    assert latest_fisher_sos.status_code == 200
    assert (
        latest_fisher_sos.json()["latest_hail_message"]
        == "Coast Guard vessel dispatched — ETA 15 min, hold position"
    )

    for next_status in ("ACKNOWLEDGED", "RESOLVED", "ALL_CLEAR"):
        upd = await async_client.post(
            f"/api/v1/safety/sos/{sos1_data['id']}/respond",
            headers=_auth_header(cg),
            json={"status": next_status, "note": f"Coast Guard {next_status} dispatch"},
        )
        assert upd.status_code == 200
        upd_json = upd.json()
        assert upd_json["status"] == next_status
        assert len(upd_json["contact_deliveries"]) == 1

    # Dismissing a resolved/all-clear card removes it from Shore Monitor while keeping DB row
    dismiss_resp = await async_client.patch(
        f"/api/sos/{sos1_data['id']}/dismiss", headers=_auth_header(cg)
    )
    assert dismiss_resp.status_code == 200
    assert dismiss_resp.json()["dismissed_by_guard"] is True
    shore_after_dismiss = await async_client.get(
        "/api/v1/safety/shore/sos", headers=_auth_header(cg)
    )
    assert shore_after_dismiss.status_code == 200
    assert not any(item["id"] == sos1_data["id"] for item in shore_after_dismiss.json())
    kept_row = await db_session.get(SosEvent, uuid.UUID(sos1_data["id"]))
    assert kept_row is not None and kept_row.dismissed_by_guard is True

    # 4. Fisherman Trip Check-In syncs live to Coast Guard Shore Trips endpoint (RBAC gated)
    assert (
        await async_client.get("/api/v1/safety/shore/trips", headers=_auth_header(fisher))
    ).status_code == 403

    future_return = (datetime.now(UTC) + timedelta(hours=4)).isoformat()
    trip_resp = await async_client.post(
        "/api/v1/safety/trips",
        headers=_auth_header(fisher),
        json={"expected_return_at": future_return, "vessel_info": "Malpe Pride", "crew_count": 4},
    )
    assert trip_resp.status_code == 201

    cg_trips = await async_client.get("/api/v1/safety/shore/trips", headers=_auth_header(cg))
    assert cg_trips.status_code == 200
    assert any(t["vessel_info"] == "Malpe Pride" for t in cg_trips.json())

    # Demo override sets expected_return_at to 0s remaining & fires auto_overdue_timer SOS
    override_resp = await async_client.post(
        "/api/v1/safety/trips/demo-override",
        headers=_auth_header(fisher),
        json={"seconds_remaining": 0},
    )
    assert override_resp.status_code == 200
    assert override_resp.json()["status"] == "SOS"


@pytest.mark.asyncio
async def test_overdue_trip_watchdog_triggers_auto_sos_once(
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def dry(self: TwilioMessagingService, to: str, body: str) -> str:
        return "dry-run-ok"

    monkeypatch.setattr(TwilioMessagingService, "send_sms", dry)
    monkeypatch.setattr(TwilioMessagingService, "send_whatsapp", dry)

    fisher = User(
        phone_number="+919845333333",
        display_name="Suresh Kotian",
        role="fisherman",
        language="kn",
        emergency_contact_1_name="Kavitha",
        emergency_contact_1_phone="+919845444444",
    )
    db_session.add(fisher)
    await db_session.commit()
    await db_session.refresh(fisher)

    trip_svc = TripService()
    past_due = datetime.now(UTC) - timedelta(minutes=10)
    trip = await trip_svc.start_trip(
        db_session,
        fisher,
        TripStartIn(expected_return_at=past_due, vessel_info="Matsya-7", crew_count=2),
    )
    await trip_svc.record_ping(
        db_session,
        fisher,
        trip.id,
        TripLocationPingIn(lat=13.351, lon=74.682),
    )

    first_run = await trip_svc.trigger_overdue_auto_sos(db_session, now=datetime.now(UTC))
    assert trip.id in first_run

    # Idempotent second run must not fire duplicate auto-SOS
    second_run = await trip_svc.trigger_overdue_auto_sos(db_session, now=datetime.now(UTC))
    assert trip.id not in second_run

    refreshed_trip = await db_session.get(Trip, trip.id)
    assert refreshed_trip is not None
    assert refreshed_trip.status == TripStatus.SOS.value
    assert refreshed_trip.auto_sos_triggered_at is not None

    auto_events = list(
        await db_session.scalars(
            select(SosEvent).where(
                SosEvent.trip_id == trip.id,
                SosEvent.source == "auto_overdue_timer",
            )
        )
    )
    assert len(auto_events) == 1


@pytest.mark.asyncio
async def test_nearest_pfz_sorted_ascending_and_konkani_tulu_languages(
    async_client: AsyncClient,
) -> None:
    resp = await async_client.post(
        "/api/fish/aggregation",
        json={"lat": 14.8015, "lon": 74.1297, "radius_km": 200.0},
    )
    assert resp.status_code == 200
    zones = resp.json()["zones"]
    assert len(zones) >= 2
    distances = [z["distance_km"] for z in zones]
    assert distances == sorted(distances)
    for z in zones:
        assert z["sea_surface_temp_c"] is not None
        assert z["chlorophyll_mg_m3"] is not None

    assert to_sarvam_lang("kok") == "kok-IN"
    assert to_sarvam_lang("tcy") == "kn-IN"
    assert to_sarvam_lang("tulu") == "kn-IN"

    for lang_code in ("kok", "tcy"):
        chat = await async_client.post(
            "/api/v1/assistant/chat",
            json={
                "query": "Is it safe to go fishing today?",
                "language": lang_code,
                "lat": 12.8536,
                "lon": 74.8325,
                "simulated_port": "Old Mangaluru Port",
                "simulated_zone": "SAFE",
            },
        )
        assert chat.status_code == 200
        assert len(chat.json()["answer"].strip()) > 0
