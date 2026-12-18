"""Per-channel SOS delivery: SMS and WhatsApp are attempted independently and reported honestly."""

from __future__ import annotations

import asyncio
import logging
from typing import Any

from app.safety.schemas import SosContactDelivery
from app.services.twilio_service import normalize_e164

logger = logging.getLogger(__name__)

_SEND_TIMEOUT_S = 15.0
# A channel counts as handed over only in these states. "dry_run" sends nothing.
_HANDED_OVER = frozenset({"sent"})


def mask_phone(phone: str) -> str:
    return f"{'•' * max(len(phone) - 4, 0)}{phone[-4:]}"


async def _send_channel(twilio: Any, channel: str, phone: str, body: str) -> dict[str, Any]:
    """Send on one channel. Never raises."""
    try:
        send = twilio.send_sms if channel == "sms" else twilio.send_whatsapp
        sid = str(await asyncio.wait_for(send(phone, body), timeout=_SEND_TIMEOUT_S))
        if sid.startswith("dry-run"):
            logger.warning("SOS %s dry-run for suffix=%s (Twilio unconfigured)", channel, phone[-4:])
            return {"status": "dry_run", "sid": None, "error": "Twilio is not configured."}
        logger.info("SOS %s dispatched to suffix=%s sid=%s", channel, phone[-4:], sid)
        # Twilio can accept a message and reject it moments later (sandbox not joined,
        # unverified trial number). A failed lookup proves nothing.
        try:
            problem = await twilio.find_delivery_failure(sid)
        except Exception:  # noqa: BLE001
            problem = None
        if isinstance(problem, str):
            logger.error("SOS %s delivery rejected suffix=%s sid=%s: %s", channel, phone[-4:], sid, problem)
            return {"status": "failed", "sid": sid, "error": problem}
        return {"status": "sent", "sid": sid, "error": None}
    except Exception as exc:  # noqa: BLE001 - one channel must never break the SOS
        err_code = getattr(exc, "code", None)
        err_msg = str(getattr(exc, "msg", "") or exc)
        logger.error(
            "SOS %s failed for suffix=%s (%s code=%s): %s",
            channel,
            phone[-4:],
            type(exc).__name__,
            err_code,
            err_msg[:200],
        )
        reason = err_msg or type(exc).__name__
        return {"status": "failed", "sid": None, "error": reason[:200]}


async def deliver_to_contact(
    twilio: Any,
    raw_phone: str,
    body: str,
    *,
    name: str | None,
    source: str,
) -> SosContactDelivery:
    """Attempt SMS and WhatsApp to one number. `source` is profile, request or demo_fallback."""
    try:
        phone = normalize_e164(raw_phone)
    except ValueError:
        invalid = "Not a valid phone number."
        return SosContactDelivery(
            phone=mask_phone(raw_phone.strip()),
            name=name,
            source=source,
            sms_status="invalid_number",
            whatsapp_status="invalid_number",
            sms_error=invalid,
            whatsapp_error=invalid,
        )

    sms, whatsapp = await asyncio.gather(
        _send_channel(twilio, "sms", phone, body),
        _send_channel(twilio, "whatsapp", phone, body),
    )
    return SosContactDelivery(
        # The shared demo number is not the caller's own, so it is never shown in full.
        phone=mask_phone(phone) if source == "demo_fallback" else phone,
        name=name,
        source=source,
        sms_status=sms["status"],
        whatsapp_status=whatsapp["status"],
        sms_sid=sms["sid"],
        whatsapp_sid=whatsapp["sid"],
        sms_error=sms["error"],
        whatsapp_error=whatsapp["error"],
    )


def was_reached(delivery: SosContactDelivery) -> bool:
    return delivery.sms_status in _HANDED_OVER or delivery.whatsapp_status in _HANDED_OVER
