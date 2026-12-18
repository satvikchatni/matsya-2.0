"""user_auth_onboarding_fields

Revision ID: 0005_user_auth_onboarding
Revises: 0004_sos_location_optional
Create Date: 2026-12-11

"""
from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0005_user_auth_onboarding"
down_revision: str | Sequence[str] | None = "0004_sos_location_optional"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Add auth credentials, role, preferred language, and dual emergency contact fields to users."""
    op.add_column("users", sa.Column("password_hash", sa.String(length=255), nullable=True))
    op.add_column(
        "users",
        sa.Column("role", sa.String(length=20), nullable=False, server_default="fisherman"),
    )
    op.add_column("users", sa.Column("preferred_language", sa.String(length=10), nullable=True))
    op.add_column(
        "users", sa.Column("emergency_contact_1_name", sa.String(length=100), nullable=True)
    )
    op.add_column(
        "users", sa.Column("emergency_contact_1_phone", sa.String(length=20), nullable=True)
    )
    op.add_column(
        "users", sa.Column("emergency_contact_2_name", sa.String(length=100), nullable=True)
    )
    op.add_column(
        "users", sa.Column("emergency_contact_2_phone", sa.String(length=20), nullable=True)
    )
    op.add_column(
        "users",
        sa.Column("setup_completed", sa.Boolean(), nullable=False, server_default=sa.text("false")),
    )
    op.create_index("ix_users_phone_number", "users", ["phone_number"], unique=False)
    op.create_check_constraint(
        "ck_users_role",
        "users",
        "role IN ('fisherman', 'coast_guard')",
    )


def downgrade() -> None:
    """Remove auth/onboarding columns from users."""
    op.drop_constraint("ck_users_role", "users", type_="check")
    op.drop_index("ix_users_phone_number", table_name="users")
    op.drop_column("users", "setup_completed")
    op.drop_column("users", "emergency_contact_2_phone")
    op.drop_column("users", "emergency_contact_2_name")
    op.drop_column("users", "emergency_contact_1_phone")
    op.drop_column("users", "emergency_contact_1_name")
    op.drop_column("users", "preferred_language")
    op.drop_column("users", "role")
    op.drop_column("users", "password_hash")
