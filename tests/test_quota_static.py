from contextlib import nullcontext
from types import SimpleNamespace
from unittest.mock import Mock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend import main
from backend.api.routes import analysis
from backend.core import user_rate_limiter as rates
from backend.data.storage import supabase_client as db


@pytest.fixture
def limiter(monkeypatch):
    monkeypatch.setattr(db, "SUPABASE_URL", "https://example.invalid")
    monkeypatch.setattr(db, "SUPABASE_SERVICE_KEY", "test")
    instance = rates.UserRateLimiter()
    monkeypatch.setattr(instance, "check_and_downgrade", lambda uid: "pro")
    monkeypatch.setattr(rates, "get_user_rate_limiter", lambda: instance)
    return instance


@pytest.mark.parametrize("invalid", [None, {}, 1, "true"])
def test_rpc_failure_never_retries_or_charges_minute(monkeypatch, limiter, invalid):
    rpc = Mock(return_value=invalid)
    monkeypatch.setattr(db, "rest_request", rpc)
    with pytest.raises(db.QuotaUnavailable):
        limiter.acquire_request("u")
    rpc.assert_called_once_with("POST", "rpc/consume_analysis_quota",
                                json={"p_user_id": "u", "p_daily_limit": 30, "p_minute_limit": 5},
                                use_service_key=True, silent=True)


def test_minute_and_daily_caps(monkeypatch, limiter):
    rpc = Mock(side_effect=["daily", "accepted", "minute"])
    monkeypatch.setattr(db, "rest_request", rpc)
    assert not limiter.acquire_request("u")[0]
    assert limiter.acquire_request("u")[0]
    assert "每分鐘" in limiter.acquire_request("u")[1]
    assert rpc.call_count == 3


def test_usage_read_failure_is_not_zero(monkeypatch):
    monkeypatch.setattr(db, "rest_request", Mock(side_effect=[[], [{"count": 2}], None]))
    assert db.get_ai_usage_today("u") == 0
    assert db.get_ai_usage_today("u") == 2
    with pytest.raises(db.QuotaUnavailable):
        db.get_ai_usage_today("u")


@pytest.mark.parametrize("budget_ok", [False, True])
def test_analysis_stops_before_pipeline(monkeypatch, limiter, budget_ok):
    monkeypatch.setitem(main.app.dependency_overrides, analysis.get_current_user,
                        lambda: SimpleNamespace(user_id="u"))
    guard = Mock()
    guard.reserve.side_effect = lambda calls: nullcontext((budget_ok, "budget"))
    monkeypatch.setattr(analysis, "get_budget_guard", lambda: guard)
    rpc = Mock(return_value=None)
    monkeypatch.setattr(db, "rest_request", rpc)
    client = TestClient(main.app)
    response = client.post("/api/analysis", json={"symbol": "TEST"})
    if budget_ok:
        assert response.status_code == 503
    else:
        assert response.status_code == 429
    stream = client.get("/api/analysis/stream/TEST")
    assert stream.status_code == response.status_code
    assert rpc.call_count == (2 if budget_ok else 0)


def test_unverified_credentials_do_not_become_guest(monkeypatch):
    monkeypatch.setitem(main.app.dependency_overrides, analysis.get_current_user, lambda: None)
    monkeypatch.setattr(analysis, "resolve_user_from_token", lambda token: None)
    client = TestClient(main.app)
    assert client.get("/api/analysis/stream/TEST?token=invalid").status_code == 401
    assert client.post("/api/analysis", headers={"Authorization": "Bearer invalid"},
                       json={"symbol": "TEST"}).status_code == 401


def test_database_readiness(monkeypatch):
    client = TestClient(main.app)
    monkeypatch.setattr(main, "quota_db_ready", lambda: False)
    assert client.get("/health").json()["status"] == "degraded"
    assert client.get("/ready").status_code == 503
    monkeypatch.setattr(main, "quota_db_ready", lambda: True)
    assert client.get("/ready").status_code == 200


def test_spa_boundaries(tmp_path):
    root = tmp_path / "dist"
    (root / "assets").mkdir(parents=True)
    (root / "index.html").write_text("home")
    (root / "logo.svg").write_text("logo")
    outside = tmp_path / "private"
    outside.write_text("private")
    (root / "link").symlink_to(outside)
    (root / "assets/link").symlink_to(outside)
    app = FastAPI()
    main.mount_frontend(app, root)
    client = TestClient(app)
    assert client.get("/logo.svg").text == "logo"
    assert client.get("/analysis/TEST").text == "home"
    for path in ("/%2e%2e/private", "/link", "/assets/link", "/api/missing", "/%00"):
        assert client.get(path).status_code == 404
    (root / "index.html").unlink()
    (root / "index.html").symlink_to(outside)
    assert client.get("/").status_code == 404
