"""Safe one-time reset for user login records and dependent auth/session rows only.

Preserves database schema, Alembic revisions, landing sites, weather forecasts/status cache,
fishing zones (PFZ), safe locations, helplines, and RAG knowledge documents.
"""

from __future__ import annotations

import asyncio

from sqlalchemy import text

from app.core.database import async_session_factory, dispose_engine

USER_DEPENDENT_TABLES = (
    "trip_location_pings",
    "sos_events",
    "trips",
    "safe_route_requests",
    "alert_log",
    "alert_events",
    "subscriptions",
    "whatsapp_message_log",
    "whatsapp_sessions",
    "website_login_codes",
    "number_change_requests",
    "emergency_contacts",
    "chat_messages",
    "chat_sessions",
    "users",
)


async def reset_user_accounts() -> dict[str, int]:
    """Delete all user login rows and dependent per-user sessions/incidents safely."""
    deleted_counts: dict[str, int] = {}
    async with async_session_factory() as db:
        existing_rows = await db.execute(
            text("SELECT tablename FROM pg_tables WHERE schemaname = 'public'")
        )
        existing_tables = {row[0] for row in existing_rows.all()}
        for table in USER_DEPENDENT_TABLES:
            if table not in existing_tables:
                continue
            res = await db.execute(text(f"DELETE FROM {table}"))
            deleted_counts[table] = int(res.rowcount or 0)
        await db.commit()
    await dispose_engine()
    return deleted_counts


def main() -> None:
    counts = asyncio.run(reset_user_accounts())
    users_deleted = counts.get("users", 0)
    print(f"Reset complete: deleted {users_deleted} user row(s).")
    for tbl, cnt in counts.items():
        if cnt:
            print(f"  - {tbl}: {cnt} row(s) deleted")


if __name__ == "__main__":
    main()
