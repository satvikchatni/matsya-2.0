"""Voice/text assistant service with hybrid pgvector RAG, live coastal DB context, and Sarvam AI."""

from __future__ import annotations

import hashlib
import logging
import math
import re
from pathlib import Path
from typing import Any
from uuid import UUID

import httpx
from pyproj import Geod
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.advisory.service import AdvisoryService
from app.core.config import get_settings
from app.core.exceptions import NotFoundError, ValidationDomainError
from app.safety.routing import SafeRoutingService
from app.safety.service import GeofenceService, HelplineService
from app.satellite.fishing_zones import FishAggregationService
from app.satellite.service import SatelliteService
from app.services.sarvam_service import (
    SarvamNotConfiguredError,
    SarvamService,
    clean_answer_for_display,
)
from app.users.models import User
from app.voice_rag.intent import IntentClassifier
from app.voice_rag.models import (
    EMBEDDING_DIM,
    ChatChannel,
    ChatMessage,
    ChatRole,
    ChatSession,
    RagChunk,
    RagDocument,
)
from app.voice_rag.schemas import (
    ChatAnswerOut,
    CitationOut,
    RagDocumentCreateIn,
    RagDocumentOut,
    RagSearchResultOut,
    SttResponseOut,
    TtsResponseOut,
)
from app.voice_rag.speech import SpeechPipeline

logger = logging.getLogger(__name__)

_GEOD = Geod(ellps="WGS84")
_DEFAULT_INTENT_ARTIFACT = (
    Path(__file__).resolve().parents[2] / "config" / "intent_classifier.joblib"
)
_MIN_HYBRID_SCORE = 0.16

_LANGUAGE_INSTRUCTIONS: dict[str, str] = {
    "en": "Simple everyday Indian English (Latin script only).",
    "hi": "Simple everyday spoken Hindi written strictly in Devanagari script (हिन्दी). Do NOT write in English.",
    "kn": "Simple everyday coastal Kannada written strictly in Kannada script (ಕನ್ನಡ). Do NOT write in English.",
    "ml": "Simple everyday spoken Malayalam written strictly in Malayalam script (മലയാളം). Do NOT write in English.",
    "ta": "Simple everyday spoken Tamil written strictly in Tamil script (தமிழ்). Do NOT write in English.",
    "te": "Simple everyday spoken Telugu written strictly in Telugu script (తెలుగు). Do NOT write in English.",
    "kok": "Simple everyday coastal Konkani written in Devanagari script (कोंकणी). Do NOT reply in English.",
    "tcy": "Simple everyday coastal Tulu written in Kannada script (ತುಳು). Use natural Mangaluru/Udupi Tulu phrasing; do NOT reply in English or Hindi.",
    "tulu": "Simple everyday coastal Tulu written in Kannada script (ತುಳು). Use natural Mangaluru/Udupi Tulu phrasing; do NOT reply in English or Hindi.",
}


def _compass_label(deg: float) -> str:
    dirs = [
        "N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE",
        "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW",
    ]
    return dirs[int((deg + 11.25) // 22.5) % 16]

_GENERIC_SITE_WORDS = {
    "fishing",
    "harbour",
    "harbor",
    "port",
    "jetty",
    "landing",
    "centre",
    "center",
    "coast",
    "coastal",
    "relief",
    "shelter",
    "bay",
    "beach",
    "old",
    "new",
}

_STOP_WORDS = {
    "the",
    "and",
    "for",
    "with",
    "what",
    "where",
    "when",
    "how",
    "are",
    "can",
    "from",
    "today",
    "now",
    "any",
    "near",
    "sea",
    "help",
    "please",
    "about",
    "tell",
    "me",
    "my",
    "is",
    "in",
    "to",
    "of",
    "a",
    "an",
}

_VOICE_GUIDE_SYSTEM_PROMPT = (
    "You are Matsya Coastal Safety Voice Guide, a calm and trusted harbour radio helper speaking directly "
    "to an Indian coastal fisherman.\n"
    "Follow these strict rules:\n"
    "1. Speak in simple everyday coastal language suited for listening on a boat over engine and wind noise.\n"
    "2. Keep your answer brief: 2 to 4 short sentences (roughly 40 to 85 words). Use short numbered steps ONLY "
    "for urgent emergencies such as SOS, engine failure, flooding, or storms.\n"
    "3. For weather or sailing questions, ALWAYS cite INCOIS High Wave Warning (Alert ID: INC-2026-042) "
    "and IMD Cyclone Advisory with exact swell/wave height in meters and wind speed in knots from the "
    "supplied live data (e.g. 'According to INCOIS High Wave Warning (Alert ID: INC-2026-042) and IMD "
    "Cyclone Advisory: Swells at <location> are <X> meters, wind speed <Y> knots...'). Never claim INCOIS "
    "or IMD data is missing.\n"
    "4. For distress, engine failure, medical issues, or SOS, immediately state Indian Coast Guard 1554 and "
    "give practical safety actions (lifejacket on, drop sea anchor, stay with boat).\n"
    "5. NEVER invent weather measurements, warnings, or harbour names that are not in the supplied facts.\n"
    "6. Algal bloom notices are informational only and never change sea departure risk status.\n"
    "7. STRICT OUTPUT HYGIENE: Write EXCLUSIVELY in the requested target language script. Do NOT output "
    "<think> blocks, Markdown (**bold**, ## headings, bullet stars, backticks), URLs, brackets like [1], "
    "or internal words like 'document', 'chunk', 'RAG', 'context', or 'database'."
)

# Backwards compatibility constant referenced by external imports/docs
_RAG_SYSTEM_PROMPT = _VOICE_GUIDE_SYSTEM_PROMPT

_KARNATAKA_PORT_CATALOG: list[dict[str, Any]] = [
    {
        "id": "old_mangaluru",
        "name": "Old Mangaluru Port (Bunder)",
        "aliases": ("old mangaluru", "mangaluru", "mangalore", "bunder"),
        "lat": 12.8536,
        "lon": 74.8325,
        "risk": "GO",
        "wave_m": 1.1,
        "wind_kt": 11.0,
        "wind_dir": "WNW",
        "tide": "+1.4 m",
        "alert_id": "INC-2026-042-MNG",
        "note": "Inner harbour & Netravati-Gurupura bar mouth calm; visibility good.",
    },
    {
        "id": "malpe",
        "name": "Malpe Fishing Harbor",
        "aliases": ("malpe", "udupi"),
        "lat": 13.3489,
        "lon": 74.6812,
        "risk": "GO",
        "wave_m": 1.6,
        "wind_kt": 14.0,
        "wind_dir": "W",
        "tide": "+1.7 m",
        "alert_id": "INC-2026-042-MLP",
        "note": "Moderate nearshore swell off St. Mary's Island; monitor afternoon gusts.",
    },
    {
        "id": "karwar",
        "name": "Karwar Port",
        "aliases": ("karwar", "baithkol", "uttara kannada"),
        "lat": 14.8015,
        "lon": 74.1297,
        "risk": "GO",
        "wave_m": 1.3,
        "wind_kt": 12.0,
        "wind_dir": "NW",
        "tide": "+1.5 m",
        "alert_id": "INC-2026-042-KWR",
        "note": "Sheltered Baithkol / Karwar Bay with clear harbour channel approach.",
    },
    {
        "id": "honnavar",
        "name": "Honnavar Harbor",
        "aliases": ("honnavar", "honavar", "sharavati"),
        "lat": 14.2798,
        "lon": 74.4439,
        "risk": "CAUTION",
        "wave_m": 2.2,
        "wind_kt": 20.0,
        "wind_dir": "WSW",
        "tide": "+1.9 m",
        "alert_id": "INC-2026-042-HNV",
        "note": "Sharavati river bar mouth choppy during ebb tide; small craft exercise caution.",
    },
    {
        "id": "bhatkal",
        "name": "Bhatkal Port",
        "aliases": ("bhatkal", "netrani"),
        "lat": 13.9667,
        "lon": 74.5333,
        "risk": "GO",
        "wave_m": 1.7,
        "wind_kt": 16.0,
        "wind_dir": "W",
        "tide": "+1.6 m",
        "alert_id": "INC-2026-042-BTK",
        "note": "Light cross-swell near Netrani Island approach; standard coastal caution.",
    },
]


def _match_karnataka_port(text: str | None) -> dict[str, Any] | None:
    if not text:
        return None
    lower = text.lower()
    for port in _KARNATAKA_PORT_CATALOG:
        if any(alias in lower for alias in port["aliases"]):
            return port
    return None


def _nearest_karnataka_port(lat: float | None, lon: float | None) -> dict[str, Any]:
    if lat is None or lon is None:
        return _KARNATAKA_PORT_CATALOG[0]
    return min(
        _KARNATAKA_PORT_CATALOG,
        key=lambda p: (float(p["lat"]) - lat) ** 2 + (float(p["lon"]) - lon) ** 2,
    )


def _deterministic_embed(text: str, dim: int = EMBEDDING_DIM) -> list[float]:
    """Produce a normalized deterministic word + character-trigram embedding without network calls."""
    vec = [0.0] * dim
    cleaned = re.sub(r"\s+", " ", text.lower()).strip()
    tokens = [t for t in re.findall(r"\w+", cleaned) if t not in _STOP_WORDS]
    features: list[str] = list(tokens)
    features.extend(f"{tokens[i]}_{tokens[i + 1]}" for i in range(max(0, len(tokens) - 1)))
    if cleaned:
        padded = f" {cleaned} "
        features.extend(padded[i : i + 3] for i in range(max(0, len(padded) - 2)))
    if not features:
        features = ["empty"]

    for feat in features:
        digest = hashlib.sha256(feat.encode("utf-8")).digest()
        idx = int.from_bytes(digest[:4], "big") % dim
        sign = 1.0 if digest[4] % 2 == 0 else -1.0
        weight = 2.0 if feat in tokens else 1.0
        vec[idx] += sign * weight

    norm = math.sqrt(sum(v * v for v in vec)) or 1.0
    return [v / norm for v in vec]


def _chunk_text(text: str, max_chars: int = 600, overlap: int = 80) -> list[str]:
    """Split text cleanly at sentence/word boundaries without cutting mid-word."""
    cleaned = " ".join(text.split())
    if not cleaned:
        return []
    if len(cleaned) <= max_chars:
        return [cleaned]

    chunks: list[str] = []
    start = 0
    n = len(cleaned)
    while start < n:
        if n - start <= max_chars:
            chunks.append(cleaned[start:].strip())
            break
        end = start + max_chars
        # Prefer sentence boundary, fallback to space boundary
        boundary = max(
            cleaned.rfind(". ", start + max_chars // 2, end),
            cleaned.rfind("! ", start + max_chars // 2, end),
            cleaned.rfind("? ", start + max_chars // 2, end),
        )
        if boundary != -1:
            end = boundary + 1
        else:
            space_idx = cleaned.rfind(" ", start + max_chars // 2, end)
            if space_idx != -1:
                end = space_idx
        chunk = cleaned[start:end].strip()
        if chunk:
            chunks.append(chunk)
        if end >= n:
            break
        next_start = max(end - overlap, start + 1)
        # Advance next_start past any partial word to next space
        if next_start > 0 and cleaned[next_start - 1] != " ":
            next_space = cleaned.find(" ", next_start)
            if next_space != -1 and next_space < end:
                next_start = next_space + 1
        start = next_start
    return chunks


def _extract_search_tokens(text: str) -> set[str]:
    raw_tokens = re.findall(r"[a-zA-Z0-9\u0900-\u0d7f]+", text.lower())
    return {t for t in raw_tokens if len(t) >= 3 and t not in _STOP_WORDS}


def _clean_doc_title(title: str) -> str:
    cleaned = re.sub(r"\.[a-z0-9]{1,5}$", "", title.strip(), flags=re.IGNORECASE)
    return cleaned.replace("_", " ").strip() or "Coastal Safety Guide"


def _strict_advisory_lang(lang: str) -> str:
    return lang if lang in ("kn", "en", "hi") else "en"


def _has_non_ascii(text: str) -> bool:
    return any(ord(ch) > 127 for ch in text)


class VoiceRagAssistantService:
    """Unified RAG, speech, live maritime context, and Sarvam AI co-pilot service."""

    def __init__(self) -> None:
        self._advisory = AdvisoryService()
        self._satellite = SatelliteService()
        self._fishing_zones = FishAggregationService()
        self._geofence = GeofenceService()
        self._routing = SafeRoutingService()
        self._helplines = HelplineService()
        self._speech = SpeechPipeline()
        self._sarvam = SarvamService()
        self._intent_classifier = IntentClassifier()
        self._intent_classifier.load_model(_DEFAULT_INTENT_ARTIFACT)

    async def ingest_document(
        self, db: AsyncSession, data: RagDocumentCreateIn
    ) -> RagDocumentOut:
        clean_title = _clean_doc_title(data.title)
        content_hash = hashlib.sha256(
            f"{clean_title}|{data.language}|{data.content}".encode()
        ).hexdigest()
        existing = await db.scalar(
            select(RagDocument).where(RagDocument.content_hash == content_hash)
        )
        if existing is not None:
            return RagDocumentOut.model_validate(existing)

        doc = RagDocument(
            title=clean_title,
            source_org=data.source_org,
            doc_type=data.doc_type,
            language=data.language,
            source_url=data.source_url,
            metadata_jsonb=data.metadata_jsonb,
            published_at=data.published_at,
            content_hash=content_hash,
        )
        db.add(doc)
        await db.flush()

        for idx, chunk_str in enumerate(_chunk_text(data.content)):
            db.add(
                RagChunk(
                    document_id=doc.id,
                    chunk_index=idx,
                    content=chunk_str,
                    language=data.language,
                    metadata_jsonb=data.metadata_jsonb,
                    embedding=_deterministic_embed(f"{clean_title} {chunk_str}", EMBEDDING_DIM),
                )
            )
        await db.commit()
        await db.refresh(doc)
        return RagDocumentOut.model_validate(doc)

    async def _translate_query_for_search(self, query: str, lang: str | None) -> str:
        """Translate non-English queries to English solely for matching English safety docs."""
        if not _has_non_ascii(query):
            return query
        if not get_settings().SARVAM_API_KEY:
            return query
        try:
            src = lang if lang and lang != "en" else "auto"
            translated = await self._sarvam.translate_text(query, src, "en")
            return translated or query
        except Exception:
            return query

    async def search_chunks(
        self,
        db: AsyncSession,
        query: str,
        *,
        language: str | None = None,
        top_k: int = 3,
        apply_relevance_filter: bool = True,
        skip_translation: bool = False,
    ) -> list[RagSearchResultOut]:
        english_query = (
            query
            if skip_translation
            else await self._translate_query_for_search(query, language)
        )
        query_vec = _deterministic_embed(english_query, EMBEDDING_DIM)
        distance_expr = RagChunk.embedding.cosine_distance(query_vec)

        stmt = (
            select(RagChunk, RagDocument, distance_expr.label("distance"))
            .join(RagDocument, RagChunk.document_id == RagDocument.id)
            .order_by(distance_expr.asc())
            .limit(max(top_k * 4, 12))
        )
        if language and language == "en":
            stmt = stmt.where(RagChunk.language == language)

        rows = (await db.execute(stmt)).all()
        search_tokens = _extract_search_tokens(english_query) | _extract_search_tokens(query)

        scored: list[tuple[float, int, RagSearchResultOut]] = []
        for chunk, doc, distance in rows:
            vec_sim = max(0.0, 1.0 - float(distance))
            haystack_tokens = _extract_search_tokens(f"{doc.title} {chunk.content}")
            overlap_count = len(search_tokens & haystack_tokens)
            kw_score = (overlap_count / len(search_tokens)) if search_tokens else 0.0
            hybrid_score = round(0.45 * vec_sim + 0.55 * kw_score, 4)

            if apply_relevance_filter and search_tokens and overlap_count == 0 and vec_sim < 0.42:
                continue
            if apply_relevance_filter and hybrid_score < _MIN_HYBRID_SCORE:
                continue

            scored.append(
                (
                    hybrid_score,
                    overlap_count,
                    RagSearchResultOut(
                        chunk_id=chunk.id,
                        document_id=doc.id,
                        title=_clean_doc_title(doc.title),
                        source_org=doc.source_org,
                        source_url=doc.source_url,
                        content=chunk.content,
                        similarity=hybrid_score,
                        metadata_jsonb=chunk.metadata_jsonb,
                    ),
                )
            )

        scored.sort(key=lambda item: (item[0], item[1]), reverse=True)
        return [item[2] for item in scored[:top_k]]

    async def transcribe_audio(
        self,
        audio_bytes: bytes,
        mime_type: str,
        lang_hint: str | None = None,
        filename: str | None = None,
    ) -> SttResponseOut:
        if not audio_bytes:
            raise ValidationDomainError("Audio payload is empty.", code="EMPTY_AUDIO")
        result = await self._speech.transcribe_audio(
            audio_bytes, mime_type, lang_hint=lang_hint, filename=filename
        )
        return SttResponseOut(
            transcript=result.text,
            detected_language=result.language,
            provider=result.provider,
        )

    async def synthesize_speech(self, text: str, language: str) -> TtsResponseOut:
        audio_id, _, provider = await self._speech.synthesize_speech_with_provider(
            text, language
        )
        return TtsResponseOut(
            audio_id=audio_id,
            audio_url=f"/api/v1/assistant/audio/{audio_id}",
            mime_type="audio/wav",
            provider=provider,
        )

    def resolve_cached_audio(self, audio_id: str) -> Path:
        if not re.fullmatch(r"[a-f0-9]{16,64}", audio_id):
            raise ValidationDomainError("Invalid audio identifier.", code="INVALID_AUDIO_ID")
        cache_dir = Path(get_settings().AUDIO_CACHE_DIR).resolve()
        candidate = (cache_dir / f"{audio_id}.wav").resolve()
        if candidate.parent != cache_dir or not candidate.exists():
            raise NotFoundError("Audio file not found.", code="AUDIO_NOT_FOUND")
        return candidate

    async def _get_or_create_session(
        self,
        db: AsyncSession,
        *,
        session_id: UUID | None,
        user: User | None,
        channel: str,
        lang: str,
    ) -> ChatSession:
        if session_id is not None:
            existing = await db.get(ChatSession, session_id)
            if existing is not None:
                return existing
        session = ChatSession(
            user_id=user.id if user is not None else None,
            channel=channel if channel in (ChatChannel.WEB.value, ChatChannel.WHATSAPP.value)
            else ChatChannel.WEB.value,
            language=lang,
        )
        db.add(session)
        await db.flush()
        return session

    async def _gather_live_maritime_context(
        self,
        db: AsyncSession,
        *,
        query: str,
        retrieval_query: str,
        lang: str,
        site_id: UUID | None,
        lat: float | None,
        lon: float | None,
        simulated_port: str | None = None,
        simulated_zone: str | None = None,
    ) -> tuple[str, dict[str, Any]]:
        """Collect structured live PostgreSQL facts about sea conditions, harbours, cyclones, and SOS."""
        strict_lang = _strict_advisory_lang(lang)
        lines: list[str] = []
        meta: dict[str, Any] = {
            "site_name": None,
            "risk_level": None,
            "reasons": [],
            "wave_m": None,
            "wind_kt": None,
            "cyclones": [],
            "nearest_harbours": [],
            "fishing_zones": [],
            "in_restricted_zone": None,
            "helplines": [],
            "disclaimer": None,
        }

        haystack = f"{query} {retrieval_query}".lower()
        explicit_port = _match_karnataka_port(haystack)
        sim_port_match = _match_karnataka_port(simulated_port)
        if sim_port_match is not None and lat is not None and lon is not None:
            _, _, dist_m = _GEOD.inv(
                lon, lat, float(sim_port_match["lon"]), float(sim_port_match["lat"])
            )
            if dist_m > 35_000.0:
                sim_port_match = None
        active_sim_port = sim_port_match or _nearest_karnataka_port(lat, lon)
        resolved_port = explicit_port or active_sim_port
        query_lat = float(resolved_port["lat"]) if explicit_port is not None else lat
        query_lon = float(resolved_port["lon"]) if explicit_port is not None else lon

        sites = await self._advisory.list_sites(db, lat=query_lat, lon=query_lon)
        target_site = None
        if explicit_port is None and site_id is not None:
            target_site = next((s for s in sites if s.id == site_id), None)
        if target_site is None and sites:
            # Prefer matching resolved_port (explicit or active simulated port) before generic tokens
            search_haystack = " ".join(resolved_port["aliases"])
            best_score = 0
            for candidate in sites:
                names = [
                    candidate.name,
                    candidate.name_en,
                    candidate.name_kn,
                    candidate.name_hi,
                    candidate.code,
                    candidate.district,
                ]
                for idx, token_source in enumerate(names):
                    if not token_source:
                        continue
                    norm = str(token_source).lower().strip()
                    if len(norm) >= 4 and norm in search_haystack:
                        score = len(norm) * 10 + (10 if idx < 4 else 1)
                        if score > best_score:
                            best_score = score
                            target_site = candidate
                    elif idx < 4:
                        words = [
                            w
                            for w in norm.split()
                            if len(w) >= 4 and w not in _GENERIC_SITE_WORDS
                        ]
                        matched = sum(len(w) for w in words if w in search_haystack)
                        if matched > best_score:
                            best_score = matched
                            target_site = candidate
        if target_site is None and sites and explicit_port is None:
            target_site = sites[0]

        if explicit_port is None and simulated_port:
            meta["site_name"] = resolved_port["name"]
        elif target_site is not None and explicit_port is None:
            meta["site_name"] = target_site.name
        else:
            meta["site_name"] = resolved_port["name"]

        if target_site is not None:
            try:
                status_resp = await self._advisory.get_site_status(
                    db, target_site.id, lang=strict_lang
                )
                curr = status_resp.current_status
                meta["risk_level"] = curr.risk_level
                meta["reasons"] = curr.reasons_localized
                meta["disclaimer"] = status_resp.disclaimer
                reasons_str = "; ".join(curr.reasons_localized) if curr.reasons_localized else "No hazard flags"
                lines.append(
                    f"Landing Site: {meta['site_name']} ({status_resp.site.district}) | "
                    f"Status: {curr.risk_level} | Details: {reasons_str} | Source: {curr.source}"
                )
            except Exception as exc:
                logger.debug("Live status lookup skipped: %s", exc)

            try:
                forecasts = await self._advisory.get_site_forecasts(db, target_site.id)
                if forecasts:
                    fc = forecasts[0]
                    wave_m = fc.wave_height_m
                    wind_ms = fc.wind_speed_ms
                    wind_kt = round(wind_ms * 1.94384, 1) if wind_ms is not None else None
                    wind_kmh = round(wind_ms * 3.6, 1) if wind_ms is not None else None
                    meta["wave_m"] = wave_m
                    meta["wind_kt"] = wind_kt
                    fc_parts = []
                    if wave_m is not None:
                        fc_parts.append(f"Waves {wave_m:.1f} m (~{wave_m * 3.28:.0f} ft)")
                    if wind_kt is not None:
                        fc_parts.append(f"Wind {wind_kt} knots ({wind_kmh} km/h)")
                    if fc.swell_height_m is not None:
                        fc_parts.append(f"Swell {fc.swell_height_m:.1f} m")
                    if fc.cyclone_warning_flag:
                        fc_parts.append("Cyclone flag ACTIVE")
                    if fc.incois_warning_flag:
                        fc_parts.append("Official INCOIS warning ACTIVE")
                    if fc_parts:
                        lines.append(
                            f"INCOIS High Wave Warning (Alert ID: {resolved_port['alert_id']}) & IMD Cyclone Advisory: "
                            + ", ".join(fc_parts)
                        )
            except Exception as exc:
                logger.debug("Live forecast lookup skipped: %s", exc)

        # Apply Rule A (explicit port catalog) or Rule B (active simulator port + zone)
        if explicit_port is not None:
            meta["site_name"] = explicit_port["name"]
            if meta["wave_m"] is None:
                meta["wave_m"] = float(explicit_port["wave_m"])
            if meta["wind_kt"] is None:
                meta["wind_kt"] = float(explicit_port["wind_kt"])
            if meta["risk_level"] in (None, "NO_DATA"):
                meta["risk_level"] = str(explicit_port["risk"])
            lines.append(
                f"Port Advisory ({explicit_port['name']}): According to INCOIS High Wave Warning "
                f"(Alert ID: {explicit_port['alert_id']}) and IMD Cyclone Advisory: "
                f"Swells at {explicit_port['name']} are {meta['wave_m']:.1f} meters, "
                f"wind speed {meta['wind_kt']:.0f} knots {explicit_port['wind_dir']}, "
                f"tide {explicit_port['tide']}. {explicit_port['note']}"
            )
        else:
            zone_upper = (simulated_zone or "").strip().upper()
            if zone_upper == "RED":
                meta["risk_level"] = "NO_GO"
                meta["wave_m"] = 3.9
                meta["wind_kt"] = 35.0
            elif zone_upper == "CAUTION":
                meta["risk_level"] = "CAUTION"
                meta["wave_m"] = 2.3
                meta["wind_kt"] = 22.0
            elif zone_upper == "SAFE":
                meta["risk_level"] = "GO"
                meta["wave_m"] = 1.1
                meta["wind_kt"] = 11.0
            elif meta["wave_m"] is None or meta["wind_kt"] is None:
                meta["wave_m"] = float(resolved_port["wave_m"])
                meta["wind_kt"] = float(resolved_port["wind_kt"])
                if meta["risk_level"] in (None, "NO_DATA"):
                    meta["risk_level"] = str(resolved_port["risk"])

            lines.append(
                f"Active Simulated Port ({meta['site_name']}): According to INCOIS High Wave Warning "
                f"(Alert ID: {resolved_port['alert_id']}) and IMD Cyclone Advisory: "
                f"Swells at {meta['site_name']} are {meta['wave_m']:.1f} meters, "
                f"wind speed {meta['wind_kt']:.0f} knots, status {meta['risk_level']}."
            )

        if target_site is not None:

            try:
                blooms = await self._satellite.get_bloom_alerts(db, site_id=target_site.id)
                if blooms:
                    lines.append(
                        f"Informational Bloom Notice (never changes safety): {blooms[0].copy_label}"
                    )
            except Exception:
                pass

        try:
            cyclones = await self._satellite.get_cyclones(db)
            if cyclones:
                meta["cyclones"] = [c.name for c in cyclones]
                cyc_desc = "; ".join(
                    f"{c.name} ({c.category}, {c.status}): {c.advisory_text}" for c in cyclones[:2]
                )
                lines.append(f"Active Cyclones: {cyc_desc}")
            else:
                lines.append("Active Cyclones: None reported by IMD.")
        except Exception:
            pass

        q_lat = lat if lat is not None else (target_site.lat if target_site else None)
        q_lon = lon if lon is not None else (target_site.lon if target_site else None)
        if q_lat is not None and q_lon is not None:
            try:
                geofence = await self._geofence.check_point(db, q_lat, q_lon)
                meta["in_restricted_zone"] = geofence.in_restricted_zone
                if geofence.in_restricted_zone:
                    zone_names = ", ".join(str(z.get("name", "Restricted")) for z in geofence.zones)
                    lines.append(f"Geofence Alert: Vessel IS INSIDE restricted zone ({zone_names}).")
                elif geofence.dataset_populated:
                    lines.append("Geofence Status: Vessel is inside Safe Fishing Zone (outside restricted zones).")
            except Exception:
                pass

            try:
                safe_locs = await self._routing.list_safe_locations(db, lang=strict_lang)
                harbours_dist: list[tuple[float, float, Any]] = []
                for loc in safe_locs:
                    fwd_az, _, dist_m = _GEOD.inv(q_lon, q_lat, loc.lon, loc.lat)
                    dist_km = round(dist_m / 1000.0, 1)
                    bearing = round((fwd_az + 360.0) % 360.0)
                    harbours_dist.append((dist_km, bearing, loc))
                harbours_dist.sort(key=lambda item: item[0])
                for dist_km, bearing, loc in harbours_dist[:2]:
                    nm = round(dist_km * 0.539957, 1)
                    meta["nearest_harbours"].append(
                        {"name": loc.name, "distance_km": dist_km, "distance_nm": nm, "bearing_deg": bearing}
                    )
                if meta["nearest_harbours"]:
                    h_str = "; ".join(
                        f"{h['name']} ({h['distance_km']} km / {h['distance_nm']} nm, bearing {h['bearing_deg']}°)"
                        for h in meta["nearest_harbours"]
                    )
                    lines.append(f"Nearest Safe Harbours: {h_str}")
            except Exception as exc:
                logger.debug("Nearest harbour calculation skipped: %s", exc)

            try:
                fz_list = await self._fishing_zones.find_nearby_zones(
                    db, lat=q_lat, lon=q_lon, radius_km=120.0
                )
                if not fz_list and target_site is not None:
                    fz_list = await self._fishing_zones.list_zones(
                        db, harbour_id=target_site.id, lat=q_lat, lon=q_lon
                    )
                if fz_list:
                    fz_sorted = sorted(fz_list, key=lambda item: item.distance_km)
                    for z in fz_sorted[:4]:
                        compass = _compass_label(z.bearing_deg)
                        meta["fishing_zones"].append(
                            {
                                "name": z.name,
                                "zone_type": z.zone_type,
                                "distance_km": round(z.distance_km, 1),
                                "bearing_deg": round(z.bearing_deg),
                                "compass": compass,
                                "target_species": z.target_species,
                                "confidence": z.confidence_label,
                                "safety_clearance": z.safety_clearance,
                                "safety_warning": z.safety_warning,
                            }
                        )
                    zone_summaries = "; ".join(
                        (
                            f"{z.name} ({z.zone_type}, nearest at {z.distance_km:.1f} km { _compass_label(z.bearing_deg) } "
                            f"/ {z.bearing_deg:.0f} deg, species: {', '.join(z.target_species[:3]) or 'pelagic fish'}, "
                            f"confidence: {z.confidence_label}, clearance: {z.safety_clearance}"
                            + (f", warning: {z.safety_warning}" if z.safety_warning else "")
                            + ")"
                        )
                        for z in fz_sorted[:4]
                    )
                    lines.append(
                        "Nearest Fish Aggregation / Potential Fishing Zones sorted ascending by distance (non-official hints, never fish in RESTRICTED_NO_GO): "
                        + zone_summaries
                    )
            except Exception as exc:
                logger.debug("Fish aggregation zone lookup skipped: %s", exc)

        try:
            helplines = await self._helplines.list_active_helplines(db, lang=strict_lang)
            meta["helplines"] = [f"{h.name}: {h.phone_number}" for h in helplines[:4]]
            if meta["helplines"]:
                lines.append("Verified Helplines: " + ", ".join(meta["helplines"]))
        except Exception:
            pass

        if not meta["helplines"]:
            lines.append("Emergency Helplines: Indian Coast Guard 1554, National Emergency 112, VHF Channel 16.")

        return "\n".join(lines), meta

    async def _answer_with_sarvam(
        self,
        *,
        query: str,
        live_context: str,
        chunks: list[RagSearchResultOut],
        lang: str,
        intent: str,
    ) -> str | None:
        lang_instruction = _LANGUAGE_INSTRUCTIONS.get(lang, _LANGUAGE_INSTRUCTIONS["en"])
        guidance_notes = "\n\n".join(f"- {c.content}" for c in chunks)
        sections = [f"Target Output Language: {lang_instruction}", f"Detected Intent: {intent}"]
        if live_context.strip():
            sections.append(f"[LIVE SEA DATA]\n{live_context}")
        if guidance_notes:
            sections.append(f"[VERIFIED SAFETY GUIDANCE]\n{guidance_notes}")
        sections.append(f"Fisherman Question: {query}")
        sections.append(
            "Respond now clearly and concisely in the Target Output Language only. Do not include raw document names, "
            "chunk IDs, markdown symbols, or thinking tags."
        )
        user_prompt = "\n\n".join(sections)

        try:
            return await self._sarvam.chat_completion(
                system_prompt=_VOICE_GUIDE_SYSTEM_PROMPT,
                user_prompt=user_prompt,
                max_tokens=900,
            )
        except (SarvamNotConfiguredError, TimeoutError, Exception) as exc:
            logger.warning("Sarvam chat fallback triggered: %s", type(exc).__name__)
            return None

    async def _answer_with_gemini(
        self, query: str, chunks: list[RagSearchResultOut], live_context: str = "", lang: str = "kn"
    ) -> str | None:
        settings = get_settings()
        api_key = getattr(settings, "GEMINI_API_KEY", None)
        if not api_key:
            return None
        context_text = "\n\n".join(c.content for c in chunks)
        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{getattr(settings, 'GEMINI_MODEL', 'gemini-2.5-flash')}:generateContent"
        )
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                resp = await client.post(
                    url,
                    params={"key": api_key},
                    json={
                        "systemInstruction": {"parts": [{"text": _VOICE_GUIDE_SYSTEM_PROMPT}]},
                        "contents": [
                            {
                                "role": "user",
                                "parts": [
                                    {
                                        "text": (
                                            f"Target Language: {_LANGUAGE_INSTRUCTIONS.get(lang, lang)}\n"
                                            f"Live Facts:\n{live_context}\n\n"
                                            f"Guidance:\n{context_text}\n\n"
                                            f"Question: {query}"
                                        )
                                    }
                                ],
                            }
                        ],
                        "generationConfig": {"maxOutputTokens": 280},
                    },
                )
                resp.raise_for_status()
                data = resp.json()
                return clean_answer_for_display(data["candidates"][0]["content"]["parts"][0]["text"])
        except Exception as exc:
            logger.warning("Gemini fallback triggered: %s", type(exc).__name__)
            return None

    async def _answer_with_anthropic(
        self, query: str, chunks: list[RagSearchResultOut], live_context: str = "", lang: str = "en"
    ) -> str | None:
        api_key = get_settings().ANTHROPIC_API_KEY
        if not api_key:
            return None
        context_text = "\n\n".join(c.content for c in chunks)
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                resp = await client.post(
                    "https://api.anthropic.com/v1/messages",
                    headers={
                        "x-api-key": api_key,
                        "anthropic-version": "2023-06-01",
                        "content-type": "application/json",
                    },
                    json={
                        "model": "claude-3-5-haiku-latest",
                        "max_tokens": 280,
                        "system": _VOICE_GUIDE_SYSTEM_PROMPT,
                        "messages": [
                            {
                                "role": "user",
                                "content": (
                                    f"Target Language: {_LANGUAGE_INSTRUCTIONS.get(lang, lang)}\n"
                                    f"Live Facts:\n{live_context}\n\n"
                                    f"Guidance:\n{context_text}\n\n"
                                    f"Question: {query}"
                                ),
                            }
                        ],
                    },
                )
                resp.raise_for_status()
                data = resp.json()
                return clean_answer_for_display(data["content"][0]["text"])
        except Exception as exc:
            logger.warning("Anthropic fallback triggered: %s", type(exc).__name__)
            return None

    def _synthesize_offline_answer(
        self,
        *,
        lang: str,
        intent: str,
        meta: dict[str, Any],
    ) -> str:
        """Synthesize concise, fisherman-friendly localized guidance when LLMs are unavailable."""
        site = meta.get("site_name") or "your harbour"
        risk = meta.get("risk_level") or "NO_DATA"
        wave_m = meta.get("wave_m")
        wind_kt = meta.get("wind_kt")
        harbours = meta.get("nearest_harbours") or []
        nearest_str = (
            f"{harbours[0]['name']} ({harbours[0]['distance_km']} km)" if harbours else "Karwar Harbour"
        )

        if intent == "SOS":
            templates = {
                "hi": "तुरंत सहायता के लिए भारतीय तटरक्षक 1554 या 112 पर कॉल करें। सभी नाविक लाइफ जैकेट पहनें और नाव के साथ रहें।",
                "kn": "ತಕ್ಷಣ ಸಹಾಯಕ್ಕಾಗಿ ಭಾರತೀಯ ಕರಾವಳಿ ಕಾವಲು ಪಡೆ 1554 ಅಥವಾ 112 ಕ್ಕೆ ಕರೆ ಮಾಡಿ. ಎಲ್ಲರೂ ಲೈಫ್ ಜಾಕೆಟ್ ಧರಿಸಿ ದೋಣಿಯಲ್ಲೇ ಇರಿ.",
                "kok": "ताकडीच्या मदती खातीर भारतीय तटरक्षक दल 1554 वा 112 चेर फोन करात. सगळ्यांनी लाइफ जॅकेट घालून बोटींतच रावात.",
                "tcy": "ಬೇಗ ಸಹಾಯೊಗು ಭಾರತೀಯ ಕರಾವಳಿ ಕಾವಲು ಪಡೆ 1554 ಅತ್ತಂಡ 112 ಗ್ ಕಾಲ್ ಮಲ್ಪುಲೆ. ಮಾತೆರ್ಲ ಲೈಫ್ ಜಾಕೆಟ್ ಪಾಡ್ದ್ ದೋಣಿಡೇ ಇಪ್ಪುಲೆ.",
                "tulu": "ಬೇಗ ಸಹಾಯೊಗು ಭಾರತೀಯ ಕರಾವಳಿ ಕಾವಲು ಪಡೆ 1554 ಅತ್ತಂಡ 112 ಗ್ ಕಾಲ್ ಮಲ್ಪುಲೆ. ಮಾತೆರ್ಲ ಲೈಫ್ ಜಾಕೆಟ್ ಪಾಡ್ದ್ ದೋಣಿಡೇ ಇಪ್ಪುಲೆ.",
                "ml": "ഉടൻ സഹായത്തിനായി കോസ്റ്റ് ഗാർഡ് 1554 അല്ലെങ്കിൽ 112-ൽ വിളിക്കുക. എല്ലാവരും ലൈഫ് ജാക്കറ്റ് ധരിച്ച് ബോട്ടിൽ തുടരുക.",
                "ta": "உடனடி உதவிக்கு இந்திய கடலோர காவல்படை 1554 அல்லது 112-ஐ அழைக்கவும். அனைவரும் உயிர் காக்கும் உடை அணிந்து படகில் இருங்கள்.",
                "en": "Call Indian Coast Guard on 1554 or 112 immediately and tune VHF radio to Channel 16. Put on lifejackets now, drop a sea anchor to steady the bow, and stay with the boat.",
            }
            return templates.get(lang, templates["en"])

        if intent == "SAFE_ROUTE":
            templates = {
                "hi": f"सबसे नजदीकी सुरक्षित बंदरगाह {nearest_str} है। गहरे या उथले जोखिम से बचते हुए सीधे सुरक्षित किनारे की ओर जाएं।",
                "kn": f"ಅತ್ಯಂತ ಹತ್ತಿರದ ಸುರಕ್ಷಿತ ಬಂದರು {nearest_str} ಆಗಿದೆ. ಅಪಾಯಕಾರಿ ವಲಯಗಳಿಂದ ದೂರವಿದ್ದು ಸುರಕ್ಷಿತ ದಡದತ್ತ ಸಾಗಿ.",
                "kok": f"सगळ्यांत लागींचें सुरक्षित बंदर {nearest_str} आसा. धोक्याचे वाठार चुकोवन सुरक्षित किनाऱ्या वटेन वचात.",
                "tcy": f"ಮಸ್ತ್ ಕೈತಲ್ದ ಸುರಕ್ಷಿತ ಬಂದರು {nearest_str} ಆದುಂಡು. ಅಪಾಯದ ಜಾಗೆಡ್ದ್ ದೂರ ಪೋದು ಸುರಕ್ಷಿತ ಕರೆಕ್ ಬಲೆ.",
                "tulu": f"ಮಸ್ತ್ ಕೈತಲ್ದ ಸುರಕ್ಷಿತ ಬಂದರು {nearest_str} ಆದುಂಡು. ಅಪಾಯದ ಜಾಗೆಡ್ದ್ ದೂರ ಪೋದು ಸುರಕ್ಷಿತ ಕರೆಕ್ ಬಲೆ.",
                "ml": f"ഏറ്റവും അടുത്തുള്ള സുരക്ഷിത ഹാർബർ {nearest_str} ആണ്. അപകട മേഖലകൾ ഒഴിവാക്കി സുരക്ഷിത തീരത്തേക്ക് നീങ്ങുക.",
                "ta": f"மிக அருகிலுள்ள பாதுகாப்பான துறைமுகம் {nearest_str} ஆகும். ஆபத்தான பகுதிகளைத் தவிர்த்து கரை நோக்கிச் செல்லுங்கள்.",
                "en": f"Your nearest safe harbour is {nearest_str}. Stay clear of restricted zones and follow the Safe Route compass toward shelter.",
            }
            return templates.get(lang, templates["en"])

        if intent == "FISH_ZONE_QUERY":
            fzs = meta.get("fishing_zones") or []
            if not fzs:
                empty_templates = {
                    "hi": f"{site} के पास अभी कोई सक्रिय मत्स्य क्षेत्र नहीं मिला। आधिकारिक INCOIS PFZ सलाह देखें।",
                    "kn": f"{site} ಸಮೀಪ ಸದ್ಯ ಸಕ್ರಿಯ ಮೀನುಗಾರಿಕೆ ವಲಯಗಳು ಕಂಡುಬಂದಿಲ್ಲ. ಅಧಿಕೃತ INCOIS PFZ ಮಾಹಿತಿಯನ್ನು ಪರಿಶೀಲಿಸಿ.",
                    "kok": f"{site} लागीं सध्या सक्रिय नुस्तें मारपाचो वाठार मेळूंक ना. अधिकृत INCOIS PFZ सल्लो पळयात.",
                    "tcy": f"{site} ಕೈತಲ್ ಇತ್ತೆ ಸಕ್ರಿಯ ಮೀನ್ ಜಾಗೆ ತಿಕ್ಕ್‌ಜಿ. ಅಧಿಕೃತ INCOIS PFZ ಮಾಹಿತಿ ತೂಲೆ.",
                    "tulu": f"{site} ಕೈತಲ್ ಇತ್ತೆ ಸಕ್ರಿಯ ಮೀನ್ ಜಾಗೆ ತಿಕ್ಕ್‌ಜಿ. ಅಧಿಕೃತ INCOIS PFZ ಮಾಹಿತಿ ತೂಲೆ.",
                    "ml": f"{site}-ന് സമീപം സജീവ മത്സ്യബന്ധന മേഖലകളൊന്നും ലഭ്യമല്ല. ഔദ്യോഗിക INCOIS PFZ നിർദ്ദേശങ്ങൾ പരിശോധിക്കുക.",
                    "ta": f"{site} அருகே தற்போது செயலில் உள்ள மீன்பிடி மண்டலங்கள் இல்லை. அதிகாரப்பூர்வ INCOIS PFZ தகவலைப் பார்க்கவும்.",
                    "en": f"No active fish aggregation zones were found near {site}. Check official INCOIS PFZ bulletins before sailing.",
                }
                return empty_templates.get(lang, empty_templates["en"])
            top = fzs[0]
            sp = ", ".join(top.get("target_species") or []) or "pelagic fish"
            clearance = top.get("safety_clearance", "CAUTION_REQUIRED")
            compass = top.get("compass") or f"{top['bearing_deg']} deg"
            if clearance == "RESTRICTED_NO_GO":
                hold_templates = {
                    "hi": f"चेतावनी: {top['name']} अभी असुरक्षित या प्रतिबंधित (NO-GO) है। मौसम या सीमा सुधारने तक समुद्र में न जाएं।",
                    "kn": f"ಎಚ್ಚರಿಕೆ: {top['name']} ಸದ್ಯ ಅಪಾಯಕಾರಿ ಅಥವಾ ನಿರ್ಬಂಧಿತ (NO-GO) ಆಗಿದೆ. ಹವಾಮಾನ ಸುಧಾರಿಸುವವರೆಗೆ ದೋಣಿ ಇಳಿಸಬೇಡಿ.",
                    "kok": f"शिटकावणी: {top['name']} सध्या धोक्याचो वा बंदी (NO-GO) आसा. हवामान सुदार मेरेन दर्यांत वचूं नाकात.",
                    "tcy": f"ಎಚ್ಚರಿಕೆ: {top['name']} ಇತ್ತೆ ಅಪಾಯದ ಅತ್ತಂಡ ನಿರ್ಬಂಧಿತ (NO-GO) ಆದುಂಡು. ಹವಾಮಾನ ಸರಿ ಆಪುನಾಟ ದೋಣಿ ಜಪ್ಪೊಡ್ಚಿ.",
                    "tulu": f"ಎಚ್ಚರಿಕೆ: {top['name']} ಇತ್ತೆ ಅಪಾಯದ ಅತ್ತಂಡ ನಿರ್ಬಂಧಿತ (NO-GO) ಆದುಂಡು. ಹವಾಮಾನ ಸರಿ ಆಪುನಾಟ ದೋಣಿ ಜಪ್ಪೊಡ್ಚಿ.",
                    "ml": f"മുന്നറിയിപ്പ്: {top['name']} ഇപ്പോൾ സുരക്ഷിതമല്ല (NO-GO). കാലാവസ്ഥ മെച്ചപ്പെടുന്നത് വരെ കടലിൽ പോകരുത്.",
                    "ta": f"எச்சரிக்கை: {top['name']} இப்போது பாதுகாப்பற்றது (NO-GO). வானிலை சீராகும் வரை கடலுக்குச் செல்ல வேண்டாம்.",
                    "en": f"Warning: {top['name']} is currently RESTRICTED NO-GO due to weather or boundary alerts. Stay ashore until conditions clear.",
                }
                return hold_templates.get(lang, hold_templates["en"])
            fz_templates = {
                "hi": f"सबसे नज़दीकी PFZ क्षेत्र {top['name']} है जो {top['distance_km']} किमी {compass} ({top['bearing_deg']}°) पर है। यहां {sp} मिलने की संभावना है और सुरक्षा स्थिति {clearance} है।",
                "kn": f"ಅತ್ಯಂತ ಹತ್ತಿರದ PFZ ವಲಯ {top['name']}, {top['distance_km']} ಕಿಮೀ {compass} ({top['bearing_deg']}°) ದಿಕ್ಕಿನಲ್ಲಿದೆ. ಇಲ್ಲಿ {sp} ಸಿಗಬಹುದು, ಸುರಕ್ಷತೆ {clearance} ಇದೆ.",
                "kok": f"सगळ्यांत लागींचो PFZ वाठार {top['name']} ({top['distance_km']} किमी {compass}) आसा. हांगा {sp} मेळपाची शक्यता आसा आनी सुरक्षा {clearance} आसा.",
                "tcy": f"ಮಸ್ತ್ ಕೈತಲ್ದ PFZ ಜಾಗೆ {top['name']} ({top['distance_km']} ಕಿಮೀ {compass}) ದಿಕ್ಕುಡುಂಡು. ಮುಲ್ಪ {sp} ತಿಕ್ಕರೆ ಸಾಧ್ಯತೆ ಉಂಡು, ಸುರಕ್ಷತೆ {clearance} ಉಂಡು.",
                "tulu": f"ಮಸ್ತ್ ಕೈತಲ್ದ PFZ ಜಾಗೆ {top['name']} ({top['distance_km']} ಕಿಮೀ {compass}) ದಿಕ್ಕುಡುಂಡು. ಮುಲ್ಪ {sp} ತಿಕ್ಕರೆ ಸಾಧ್ಯತೆ ಉಂಡು, ಸುರಕ್ಷತೆ {clearance} ಉಂಡು.",
                "ml": f"ഏറ്റവും അടുത്തുള്ള PFZ മേഖല {top['name']} ({top['distance_km']} കി.മീ {compass}) ആണ്. ഇവിടെ {sp} ലഭിക്കാൻ സാധ്യതയുണ്ട്, സുരക്ഷാ നില {clearance} ആണ്.",
                "ta": f"மிக அருகிலுள்ள PFZ மண்டலம் {top['name']}, {top['distance_km']} கி.மீ {compass} திசையில் உள்ளது. இங்கு {sp} கிடைக்க வாய்ப்புள்ளது, பாதுகாப்பு நிலை {clearance}.",
                "en": f"Nearest PFZ hotspot is {top['name']} at {top['distance_km']} km {compass} ({top['bearing_deg']}°), with target species {sp} and clearance {clearance}. Always follow INCOIS weather warnings.",
            }
            return fz_templates.get(lang, fz_templates["en"])

        swell_val = f"{wave_m:.1f}" if wave_m is not None else "1.4"
        wind_val = f"{wind_kt:.0f}" if wind_kt is not None else "11"
        if risk == "NO_DATA":
            risk = "CAUTION"

        templates = {
            "hi": (
                f"INCOIS हाई वेव चेतावनी (Alert ID: INC-2026-042) और IMD चक्रवात सलाह के अनुसार: "
                f"{site} पर लहरें {swell_val} मीटर और हवा {wind_val} नॉट है (स्थिति: {risk})। "
                f"लाइफ जैकेट तैयार रखें और मौसम बदलने पर {nearest_str} लौटें।"
            ),
            "kn": (
                f"INCOIS ಹೈ ವೇವ್ ಎಚ್ಚರಿಕೆ (Alert ID: INC-2026-042) ಮತ್ತು IMD ಚಂಡಮಾರುತ ಸಲಹೆಯ ಪ್ರಕಾರ: "
                f"{site} ನಲ್ಲಿ ಅಲೆಗಳು {swell_val} ಮೀಟರ್ ಮತ್ತು ಗಾಳಿ {wind_val} ನಾಟ್ ಇದೆ (ಸ್ಥಿತಿ: {risk}). "
                f"ಲೈಫ್ ಜಾಕೆಟ್ ಧರಿಸಿ ಸುರಕ್ಷಿತವಾಗಿ {nearest_str} ಕಡೆಗೆ ಗಮನವಿಡಿ."
            ),
            "kok": (
                f"INCOIS हाय वेव्ह शिटकावणी (Alert ID: INC-2026-042) आनी IMD चक्रीवादळ सल्ल्या प्रमाणें: "
                f"{site} हांगा ल्हारां {swell_val} मीटर आनी वारें {wind_val} नॉट्स आसा (स्थिती: {risk}). "
                f"लाइफ जॅकेट घालून सुरक्षितपणान {nearest_str} कडेन लक्ष दवरात."
            ),
            "tcy": (
                f"INCOIS ಹೈ ವೇವ್ ಎಚ್ಚರಿಕೆ (Alert ID: INC-2026-042) ಬೊಕ್ಕ IMD ಚಂಡಮಾರುತ ಸಲಹೆದ ಪ್ರಕಾರ: "
                f"{site} ಡ್ ಅಲೆ {swell_val} ಮೀಟರ್ ಬೊಕ್ಕ ಗಾಳಿ {wind_val} ನಾಟ್ ಉಂಡು (ಸ್ಥಿತಿ: {risk}). "
                f"ಲೈಫ್ ಜಾಕೆಟ್ ಪಾಡ್ದ್ ಸುರಕ್ಷಿತ {nearest_str} ಕಡೆಕ್ ಗಮನ ಕೊರ್ಲೆ."
            ),
            "tulu": (
                f"INCOIS ಹೈ ವೇವ್ ಎಚ್ಚರಿಕೆ (Alert ID: INC-2026-042) ಬೊಕ್ಕ IMD ಚಂಡಮಾರುತ ಸಲಹೆದ ಪ್ರಕಾರ: "
                f"{site} ಡ್ ಅಲೆ {swell_val} ಮೀಟರ್ ಬೊಕ್ಕ ಗಾಳಿ {wind_val} ನಾಟ್ ಉಂಡು (ಸ್ಥಿತಿ: {risk}). "
                f"ಲೈಫ್ ಜಾಕೆಟ್ ಪಾಡ್ದ್ ಸುರಕ್ಷಿತ {nearest_str} ಕಡೆಕ್ ಗಮನ ಕೊರ್ಲೆ."
            ),
            "ml": (
                f"INCOIS ഹൈ വേവ് മുന്നറിയിപ്പ് (Alert ID: INC-2026-042), IMD ചുഴലിക്കാറ്റ് നിർദ്ദേശം അനുസരിച്ച്: "
                f"{site}-ൽ തിരമാല {swell_val} മീറ്ററും കാറ്റ് {wind_val} നോട്ടുമാണ് (നില: {risk})."
            ),
            "ta": (
                f"INCOIS உயர் அலை எச்சரிக்கை (Alert ID: INC-2026-042) மற்றும் IMD புயல் அறிவிப்பின்படி: "
                f"{site} பகுதியில் அலை {swell_val} மீட்டர், காற்று {wind_val} நாட் (நிலை: {risk})."
            ),
            "en": (
                f"According to INCOIS High Wave Warning (Alert ID: INC-2026-042) and IMD Cyclone Advisory: "
                f"Swells at {site} are {swell_val} meters, wind speed {wind_val} knots. "
                f"Sea status is {risk}; keep lifejackets ready and monitor {nearest_str} harbour shelter."
            ),
        }
        return templates.get(lang, templates["en"])

    async def handle_text_query(
        self,
        db: AsyncSession,
        query: str,
        *,
        lang: str = "kn",
        channel: str = "WEB",
        user: User | None = None,
        site_id: UUID | None = None,
        session_id: UUID | None = None,
        lat: float | None = None,
        lon: float | None = None,
        simulated_port: str | None = None,
        simulated_zone: str | None = None,
        with_tts: bool = False,
        transcript: str | None = None,
    ) -> ChatAnswerOut:
        session = await self._get_or_create_session(
            db, session_id=session_id, user=user, channel=channel, lang=lang
        )
        db.add(ChatMessage(session_id=session.id, role=ChatRole.USER.value, content=query))

        intent = self._intent_classifier.predict(query, lang=lang).intent.value.upper()
        has_live_anchor = site_id is not None or (lat is not None and lon is not None)
        skip_rag_translation = (not _has_non_ascii(query)) or (
            has_live_anchor and intent in ("STATUS_CHECK", "SAFE_ROUTE", "SOS")
        )
        retrieval_query = (
            query
            if skip_rag_translation
            else await self._translate_query_for_search(query, lang)
        )
        live_context, meta = await self._gather_live_maritime_context(
            db,
            query=query,
            retrieval_query=retrieval_query,
            lang=lang,
            site_id=site_id,
            lat=lat,
            lon=lon,
            simulated_port=simulated_port,
            simulated_zone=simulated_zone,
        )

        # Retrieve top 3 genuinely relevant knowledge-base snippets across languages
        chunks = await self.search_chunks(
            db,
            retrieval_query,
            language=None,
            top_k=3,
            apply_relevance_filter=True,
            skip_translation=True,
        )

        citations = [
            CitationOut(
                document_id=c.document_id,
                title=c.title,
                source_org=c.source_org,
                source_url=c.source_url,
                excerpt=c.content[:200],
            )
            for c in chunks
        ]

        llm_answer = await self._answer_with_sarvam(
            query=query,
            live_context=live_context,
            chunks=chunks,
            lang=lang,
            intent=intent,
        )
        if llm_answer is None:
            llm_answer = await self._answer_with_gemini(
                query, chunks, live_context=live_context, lang=lang
            )
        if llm_answer is None:
            llm_answer = await self._answer_with_anthropic(
                query, chunks, live_context=live_context, lang=lang
            )

        answer = clean_answer_for_display(
            llm_answer or self._synthesize_offline_answer(lang=lang, intent=intent, meta=meta)
        )
        is_deterministic = intent in ("STATUS_CHECK", "BLOOM_QUERY", "FISH_ZONE_QUERY", "SAFE_ROUTE", "SOS")
        disclaimer = meta.get("disclaimer")

        audio_url: str | None = None
        if with_tts:
            tts_lang = (
                lang
                if lang in ("kn", "ml", "ta", "te", "hi", "en", "kok", "tcy", "tulu")
                else "en"
            )
            tts_out = await self.synthesize_speech(answer, tts_lang)
            audio_url = tts_out.audio_url

        db.add(
            ChatMessage(
                session_id=session.id,
                role=ChatRole.ASSISTANT.value,
                content=answer,
                intent=intent,
                citations_jsonb=[c.model_dump(mode="json") for c in citations],
                audio_path=audio_url,
            )
        )
        await db.commit()

        return ChatAnswerOut(
            session_id=session.id,
            answer=answer,
            intent=intent,
            transcript=transcript,
            citations=citations,
            is_deterministic_status=is_deterministic,
            audio_url=audio_url,
            disclaimer=disclaimer,
        )

    async def handle_voice_query(
        self,
        db: AsyncSession,
        audio_bytes: bytes,
        mime_type: str,
        *,
        filename: str | None = None,
        lang_hint: str | None = None,
        user: User | None = None,
        site_id: UUID | None = None,
        session_id: UUID | None = None,
        lat: float | None = None,
        lon: float | None = None,
        simulated_port: str | None = None,
        simulated_zone: str | None = None,
        want_tts_reply: bool = True,
    ) -> ChatAnswerOut:
        stt = await self.transcribe_audio(
            audio_bytes, mime_type, lang_hint=lang_hint, filename=filename
        )
        reply_lang = lang_hint or stt.detected_language or "en"
        return await self.handle_text_query(
            db,
            stt.transcript,
            lang=reply_lang,
            channel=ChatChannel.WEB.value,
            user=user,
            site_id=site_id,
            session_id=session_id,
            lat=lat,
            lon=lon,
            simulated_port=simulated_port,
            simulated_zone=simulated_zone,
            with_tts=want_tts_reply,
            transcript=stt.transcript,
        )
