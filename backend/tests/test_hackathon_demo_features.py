"""End-to-end tests for Auth/Onboarding, Dual-Contact SOS, Mysuru PostGIS Distance, INCOIS Citations & Fish Aggregation."""

from __future__ import annotations

from unittest.mock import AsyncMock

import pytest
from geoalchemy2 import WKTElement
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.advisory.models import LandingSite
from app.safety.schemas import SosTriggerIn
from app.safety.service import SosService
from app.users.models import User
from app.voice_rag.service import VoiceRagAssistantService


@pytest.mark.asyncio
async def test_auth_signup_login_forgot_password_and_setup(
    async_client: AsyncClient,
) -> None:
    signup_resp = await async_client.post(
        "/api/auth/signup",
        json={
            "phone_number": "9876543210",
            "password": "secret-password",
            "full_name": "Ramesh Mogaveera",
            "role": "fisherman",
        },
    )
    assert signup_resp.status_code == 201
    signup_data = signup_resp.json()
    assert signup_data["setup_completed"] is False
    assert signup_data["role"] == "fisherman"
    assert signup_data["user"]["phone_number"] == "+919876543210"
    token = signup_data["access_token"]

    login_resp = await async_client.post(
        "/api/auth/login",
        json={"phone_number": "+919876543210", "password": "secret-password"},
    )
    assert login_resp.status_code == 200
    assert login_resp.json()["setup_completed"] is False

    setup_resp = await async_client.post(
        "/api/auth/complete-setup",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "preferred_language": "kn",
            "emergency_contact_1": {"name": "Sita", "phone": "9845011122"},
            "emergency_contact_2": {"name": "Mahesh", "phone": "+919845033344"},
        },
    )
    assert setup_resp.status_code == 200
    profile = setup_resp.json()
    assert profile["setup_completed"] is True
    assert profile["preferred_language"] == "kn"
    assert profile["emergency_contact_1_phone"] == "+919845011122"
    assert profile["emergency_contact_2_phone"] == "+919845033344"

    forgot_resp = await async_client.post(
        "/api/auth/forgot-password",
        json={"phone_number": "9876543210"},
    )
    assert forgot_resp.status_code == 200
    assert forgot_resp.json()["reset_token_sent"] is True


@pytest.mark.asyncio
async def test_sos_dispatches_to_both_onboarding_emergency_contacts_with_exact_format(
    db_session: AsyncSession,
) -> None:
    site = LandingSite(
        code="MALPE_TEST",
        name_en="Malpe Fishing Harbor",
        name_kn="ಮಲ್ಪೆ ಬಂದರು",
        name_hi="मल्पे बंदरगाह",
        district="Udupi",
        location=WKTElement("POINT(74.6812 13.3489)", srid=4326),
        is_active=True,
    )
    db_session.add(site)
    await db_session.flush()

    user = User(
        phone_number="+919811122233",
        display_name="Suresh Bhandari",
        fisher_id_code="KA-02-MF-108",
        role="fisherman",
        language="kn",
        emergency_contact_1_name="Asha",
        emergency_contact_1_phone="+919900112233",
        emergency_contact_2_name="Vikram",
        emergency_contact_2_phone="+919900445566",
        setup_completed=True,
    )
    db_session.add(user)
    await db_session.commit()

    mock_twilio = AsyncMock()
    mock_twilio.send_sms = AsyncMock(return_value="SM1")
    mock_twilio.send_whatsapp = AsyncMock(side_effect=RuntimeError("sandbox not joined"))
    mock_twilio.find_delivery_failure = AsyncMock(return_value=None)

    out = await SosService().trigger_sos(
        db_session,
        user,
        SosTriggerIn(lat=13.52, lon=74.35),
        twilio_service=mock_twilio,
    )

    # WhatsApp failing must not stop SMS.
    assert out.notified_contacts_count == 2
    assert [d.sms_status for d in out.contact_deliveries] == ["sent", "sent"]
    assert [d.whatsapp_status for d in out.contact_deliveries] == ["failed", "failed"]
    sent_phones = [c.args[0] for c in mock_twilio.send_sms.await_args_list]
    assert sorted(sent_phones) == ["+919900112233", "+919900445566"]
    expected_msg = (
        "🚨 EMERGENCY SOS from Suresh Bhandari (Vessel: KA-02-MF-108)! "
        "Distress triggered at Lat 13.52000, Lon 74.35000. "
        "Nearest harbor: Malpe Fishing Harbor. "
        "Live Tracking: https://maps.google.com/?q=13.52000,74.35000"
    )
    assert mock_twilio.send_sms.await_args_list[0].args[1] == expected_msg
    assert out.safety_points_awarded == 10
    assert out.safety_points_total == 10


@pytest.mark.asyncio
async def test_coastal_distance_mysuru_inland_and_malpe_scenarios(
    async_client: AsyncClient,
) -> None:
    mysuru = await async_client.get(
        "/api/v1/safety/coastal-distance", params={"lat": 12.2958, "lon": 76.6394}
    )
    assert mysuru.status_code == 200
    m_data = mysuru.json()
    assert m_data["is_inland"] is True
    assert m_data["zone_status"] == "INLAND"
    assert m_data["distance_to_coast_km"] >= 150.0
    assert m_data["nearest_border_km"] >= 150.0

    malpe = await async_client.get(
        "/api/v1/safety/coastal-distance", params={"lat": 13.3489, "lon": 74.6812}
    )
    assert malpe.status_code == 200
    assert malpe.json()["is_inland"] is False
    assert malpe.json()["zone_status"] == "SAFE"

    hazard = await async_client.get(
        "/api/v1/safety/coastal-distance", params={"lat": 13.52, "lon": 74.35}
    )
    assert hazard.status_code == 200
    h_data = hazard.json()
    assert h_data["zone_status"] == "DANGER"
    assert h_data["swell_height_m"] >= 3.5


@pytest.mark.asyncio
async def test_fish_aggregation_search_species_and_mysuru_inland_fallback(
    async_client: AsyncClient,
) -> None:
    resp = await async_client.post(
        "/api/fish/aggregation",
        json={"lat": 12.2958, "lon": 76.6394, "species": "Sardine"},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["is_inland"] is True
    assert "Inland Search (Mysuru)" in data["inland_notice"]
    assert "Mangaluru/Malpe" in data["inland_notice"]
    assert len(data["zones"]) >= 1
    first = data["zones"][0]
    assert len(first["coordinates"]) == 2
    assert first["depth_meters"] > 0
    assert 0.0 <= first["catch_probability"] <= 1.0


def test_weather_citation_removes_missing_data_placeholder() -> None:
    svc = VoiceRagAssistantService()
    reply = svc._synthesize_offline_answer(
        lang="en",
        intent="STATUS_CHECK",
        meta={
            "site_name": "Malpe Fishing Harbor",
            "risk_level": "NO_DATA",
            "wave_m": 2.6,
            "wind_kt": 21.0,
            "nearest_harbours": [{"name": "Malpe Fishing Harbor", "distance_km": 3.0}],
        },
    )
    assert "Alert ID: INC-2026-042" in reply
    assert "IMD Cyclone Advisory" in reply
    assert "not available" not in reply.lower()


def test_cors_preflight_options_auth_signup_allows_dev_origins() -> None:
    from fastapi.testclient import TestClient

    from app.main import create_app

    client = TestClient(create_app())
    for origin in (
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://[::1]:5173",
        "http://localhost:5174",
        "http://192.168.1.42:5173",
    ):
        resp = client.options(
            "/api/auth/signup",
            headers={
                "Origin": origin,
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "Authorization, Content-Type",
            },
        )
        assert resp.status_code == 200, f"{origin} failed: {resp.status_code} {resp.text}"
        assert resp.headers.get("access-control-allow-origin") == origin
        assert resp.headers.get("access-control-allow-credentials") == "true"
        assert "POST" in resp.headers.get("access-control-allow-methods", "")
        assert "OPTIONS" in resp.headers.get("access-control-allow-methods", "")


@pytest.mark.asyncio
async def test_old_mangaluru_three_tier_zones_and_dynamic_rag_port_resolution(
    async_client: AsyncClient,
) -> None:
    # 1. Verify 3-tier coastal-distance telemetry around Old Mangaluru Port
    safe = await async_client.get(
        "/api/v1/safety/coastal-distance", params={"lat": 12.8536, "lon": 74.8325}
    )
    assert safe.status_code == 200
    assert safe.json()["zone_status"] == "SAFE"
    assert safe.json()["swell_height_m"] == 1.1
    assert safe.json()["wind_knots"] == 11.0

    caution = await async_client.get(
        "/api/v1/safety/coastal-distance", params={"lat": 12.845, "lon": 74.76}
    )
    assert caution.status_code == 200
    assert caution.json()["zone_status"] == "CAUTION"
    assert caution.json()["swell_height_m"] == 2.3
    assert caution.json()["wind_knots"] == 22.0

    red = await async_client.get(
        "/api/v1/safety/coastal-distance", params={"lat": 12.82, "lon": 74.58}
    )
    assert red.status_code == 200
    assert red.json()["zone_status"] == "DANGER"
    assert red.json()["swell_height_m"] == 3.9
    assert red.json()["wind_knots"] == 35.0

    # 2. Rule A: Explicit port asked ("Karwar") overrides simulated Old Mangaluru Port
    karwar_chat = await async_client.post(
        "/api/v1/assistant/chat",
        json={
            "query": "What are the conditions at Karwar port?",
            "language": "en",
            "lat": 12.8536,
            "lon": 74.8325,
            "simulated_port": "Old Mangaluru Port (Bunder)",
            "simulated_zone": "SAFE",
        },
    )
    assert karwar_chat.status_code == 200
    assert "Karwar" in karwar_chat.json()["answer"]

    # 3. Rule B: Implicit query uses active simulated port ("Malpe") and zone ("CAUTION")
    malpe_chat = await async_client.post(
        "/api/v1/assistant/chat",
        json={
            "query": "Is it safe right now?",
            "language": "en",
            "lat": 13.3489,
            "lon": 74.6812,
            "simulated_port": "Malpe Fishing Harbor",
            "simulated_zone": "CAUTION",
        },
    )
    assert malpe_chat.status_code == 200
    ans = malpe_chat.json()["answer"]
    assert "Malpe" in ans
    assert "2.3" in ans or "CAUTION" in ans
