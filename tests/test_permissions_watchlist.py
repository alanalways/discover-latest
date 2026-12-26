from types import SimpleNamespace
from unittest.mock import Mock

import pytest
from fastapi.testclient import TestClient

from backend.api.routes import auth, watchlist
from backend.core import user_rate_limiter
from backend.main import app


@pytest.mark.parametrize("claims", [{"is_admin": True}, {"role": "owner"}, {"roles": ["admin"]}])
def test_permissions_require_managed_claims(claims):
    assert not auth._is_admin_user({"user_metadata": claims})
    assert auth._is_admin_user({"app_metadata": claims})


def test_verified_admin_email(monkeypatch):
    monkeypatch.setattr(auth, "_collect_admin_emails", lambda: {"owner@example.invalid"})
    user = {"email": "Owner@example.invalid", "app_metadata": {"is_admin": "false"}}
    assert not auth._is_admin_user(user)
    assert auth._is_admin_user({**user, "email_confirmed_at": "2026-01-01"})


@pytest.fixture
def session(monkeypatch):
    db = Mock()
    monkeypatch.setattr(watchlist, "get_client", lambda: db)
    monkeypatch.setitem(app.dependency_overrides, auth.require_user,
                        lambda: SimpleNamespace(user_id="test"))
    limiter = Mock()
    limiter.get_user_tier_info.return_value = {"effective_tier": "free"}
    monkeypatch.setattr(user_rate_limiter, "get_user_rate_limiter", lambda: limiter)
    return TestClient(app), db.table.return_value


def test_read_failure_never_overwrites_watchlist(session):
    client, table = session
    table.select.side_effect = RuntimeError("internal")
    res = client.post("/api/watchlist/add", json={"symbol": "2330"})
    assert res.status_code == 503
    assert "internal" not in res.text
    table.upsert.assert_not_called()


def test_write_failure_is_visible(session):
    client, table = session
    table.select.return_value.eq.return_value.limit.return_value.execute.return_value.data = [{"watchlist": []}]
    table.upsert.return_value.execute.side_effect = RuntimeError("internal")
    res = client.post("/api/watchlist/add", json={"symbol": "2330"})
    assert res.status_code == 503
    assert "internal" not in res.text


def test_batch_update_respects_same_limit(session):
    client, table = session
    items = [{"symbol": str(i)} for i in range(11)]
    assert client.put("/api/watchlist", json={"items": items}).status_code == 403
    table.upsert.assert_not_called()
    assert client.put("/api/watchlist", json={"items": items[:10]}).status_code == 200
