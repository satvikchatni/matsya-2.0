"""sos_dismissed_by_guard

Revision ID: 0007_sos_dismissed_by_guard
Revises: 0006_sos_response_outbox_checkin
Create Date: 2026-12-17

"""
from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0007_sos_dismissed_by_guard"
down_revision: str | Sequence[str] | None = "0006_sos_response_outbox_checkin"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Add persistent Shore Monitor dismiss flag and allow ANSWERED SOS status."""
    op.add_column(
        "sos_events",
        sa.Column(
            "dismissed_by_guard",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("false"),
        ),
    )
    op.drop_constraint("ck_sos_events_status", "sos_events", type_="check")
    op.create_check_constraint(
        "ck_sos_events_status",
        "sos_events",
        "status IN ('ACTIVE', 'ACKNOWLEDGED', 'ANSWERED', 'RESOLVED', 'ALL_CLEAR', 'CANCELLED')",
    )


def downgrade() -> None:
    """Revert persistent Shore Monitor dismiss flag and ANSWERED status."""
    op.drop_constraint("ck_sos_events_status", "sos_events", type_="check")
    op.create_check_constraint(
        "ck_sos_events_status",
        "sos_events",
        "status IN ('ACTIVE', 'ACKNOWLEDGED', 'RESOLVED', 'ALL_CLEAR', 'CANCELLED')",
    )
    op.drop_column("sos_events", "dismissed_by_guard")
