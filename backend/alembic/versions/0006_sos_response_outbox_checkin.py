"""sos_response_outbox_checkin

Revision ID: 0006_sos_response_outbox_checkin
Revises: 0005_user_auth_onboarding
Create Date: 2026-12-17

"""
from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0006_sos_response_outbox_checkin"
down_revision: str | Sequence[str] | None = "0005_user_auth_onboarding"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Add SOS response lifecycle/outbox fields and trip auto-SOS watchdog timestamp."""
    op.drop_constraint("ck_sos_events_status", "sos_events", type_="check")
    op.create_check_constraint(
        "ck_sos_events_status",
        "sos_events",
        "status IN ('ACTIVE', 'ACKNOWLEDGED', 'RESOLVED', 'ALL_CLEAR', 'CANCELLED')",
    )

    op.add_column("sos_events", sa.Column("client_uuid", postgresql.UUID(as_uuid=True), nullable=True))
    op.add_column(
        "sos_events",
        sa.Column(
            "source",
            sa.String(length=32),
            nullable=False,
            server_default=sa.text("'manual_sos'"),
        ),
    )
    op.add_column("sos_events", sa.Column("acknowledged_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("sos_events", sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column(
        "sos_events",
        sa.Column(
            "responder_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.add_column(
        "sos_events",
        sa.Column(
            "action_history_jsonb",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            server_default=sa.text("'[]'::jsonb"),
        ),
    )
    op.create_index("ix_sos_events_client_uuid", "sos_events", ["client_uuid"], unique=True)
    op.create_index("ix_sos_events_responder_id", "sos_events", ["responder_id"], unique=False)

    op.add_column(
        "trips",
        sa.Column("auto_sos_triggered_at", sa.DateTime(timezone=True), nullable=True),
    )

    op.drop_constraint("ck_chat_sessions_language", "chat_sessions", type_="check")
    op.create_check_constraint(
        "ck_chat_sessions_language",
        "chat_sessions",
        "language IN ('kn', 'ml', 'ta', 'te', 'hi', 'en', 'kok', 'tcy', 'tulu')",
    )
    op.drop_constraint("ck_rag_documents_language", "rag_documents", type_="check")
    op.create_check_constraint(
        "ck_rag_documents_language",
        "rag_documents",
        "language IN ('kn', 'ml', 'ta', 'te', 'hi', 'en', 'kok', 'tcy', 'tulu')",
    )


def downgrade() -> None:
    """Revert SOS response lifecycle/outbox fields and trip auto-SOS watchdog timestamp."""
    op.drop_constraint("ck_rag_documents_language", "rag_documents", type_="check")
    op.create_check_constraint(
        "ck_rag_documents_language",
        "rag_documents",
        "language IN ('kn', 'ml', 'ta', 'te', 'hi', 'en')",
    )
    op.drop_constraint("ck_chat_sessions_language", "chat_sessions", type_="check")
    op.create_check_constraint(
        "ck_chat_sessions_language",
        "chat_sessions",
        "language IN ('kn', 'ml', 'ta', 'te', 'hi', 'en')",
    )
    op.drop_column("trips", "auto_sos_triggered_at")
    op.drop_index("ix_sos_events_responder_id", table_name="sos_events")
    op.drop_index("ix_sos_events_client_uuid", table_name="sos_events")
    op.drop_column("sos_events", "action_history_jsonb")
    op.drop_column("sos_events", "responder_id")
    op.drop_column("sos_events", "resolved_at")
    op.drop_column("sos_events", "acknowledged_at")
    op.drop_column("sos_events", "source")
    op.drop_column("sos_events", "client_uuid")

    op.drop_constraint("ck_sos_events_status", "sos_events", type_="check")
    op.create_check_constraint(
        "ck_sos_events_status",
        "sos_events",
        "status IN ('ACTIVE', 'CANCELLED', 'RESOLVED')",
    )
