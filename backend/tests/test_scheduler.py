"""The forecast refresh must not wait a full interval after a restart."""

from __future__ import annotations

from datetime import datetime, timedelta

from apscheduler.schedulers.asyncio import AsyncIOScheduler

from app.jobs.scheduler import register_jobs


def test_forecast_pipeline_runs_at_boot() -> None:
    sched = AsyncIOScheduler(timezone="Asia/Kolkata")
    register_jobs(sched)
    job = next(j for j in sched.get_jobs() if j.id == "forecast_pipeline_job")
    assert job.next_run_time <= datetime.now(sched.timezone) + timedelta(seconds=5)
