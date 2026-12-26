from unittest.mock import Mock

import pytest
from fastapi.testclient import TestClient

from backend.api.routes import auth
from backend.core.email_service import email_service
from backend.data.storage import supabase_client as db
from backend.main import app


@pytest.fixture
def api(monkeypatch):
    user = auth.UserInfo(user_id="u", email="test@example.invalid")
    monkeypatch.setitem(app.dependency_overrides, auth.require_user, lambda: user)
    monkeypatch.setitem(app.dependency_overrides, auth.require_admin, lambda: user)
    rpc = Mock(return_value=None)
    monkeypatch.setattr(db, "rest_request", rpc)
    return TestClient(app), rpc


def test_replace_and_clear(api):
    client, rpc = api
    url = "/api/user/portfolio"
    row = dict(symbol=" nvda ", shares=1, avg_cost=2)
    for bad in [dict(symbol="NVDA"), dict(symbol=" "), dict(symbol="!"), dict(shares=1.5),
                dict(shares=0), dict(avg_cost=-1), dict(avg_cost="NaN")]:
        assert client.put(url, json={"holdings": [row, row | bad]}).status_code == 422
    rpc.assert_not_called()
    assert client.put(url, json={"holdings": []}).status_code == 503
    rpc.return_value = True
    assert client.put(url, json={"holdings": [row]}).status_code == 200
    rpc.assert_called_with("POST", "rpc/replace_portfolio", use_service_key=True,
                           json={"p_user_id": "u", "p_holdings": [row | {"symbol": "NVDA"}]})
    assert client.put(url, json={"holdings": []}).json()["count"] == 0


@pytest.mark.parametrize("action,status", [("approve", "approved"), ("reject", "rejected")])
def test_review_only_notifies_after_commit(api, monkeypatch, action, status):
    client, rpc = api
    approved = Mock()
    rejected = Mock()
    monkeypatch.setattr(email_service, "notify_user_upgrade_approved", approved)
    monkeypatch.setattr(email_service, "notify_user_upgrade_rejected", rejected)
    url = "/api/admin/upgrades/00000000-0000-0000-0000-000000000001"
    rpc.side_effect = [None, {"status": "missing"},
                       dict(status=status, user_id="u", plan="pro", user_name="A", user_email="a@test"),
                       {"status": "conflict"}]
    for expected in (503, 404, 200, 409):
        assert client.post(url, json={"action": action}).status_code == expected
        if expected in (503, 404):
            approved.assert_not_called()
            rejected.assert_not_called()
    sent, other = (approved, rejected) if action == "approve" else (rejected, approved)
    sent.assert_called_once_with("a@test", "A", "pro")
    other.assert_not_called()


def test_tier_offline(api):
    _, rpc = api
    assert not db.update_user_tier("u", "pro")
    assert rpc.call_count == 1


def test_submission_offline(api, monkeypatch):
    from backend.api.routes import user

    client, _ = api
    monkeypatch.setattr(user, "BETA_OPEN_ACCESS", False)
    notify = Mock()
    monkeypatch.setattr(email_service, "notify_admin_new_upgrade", notify)
    monkeypatch.setattr(email_service, "notify_user_upgrade_submitted", notify)
    assert client.post("/api/user/upgrade", json={"plan": "pro"}).status_code == 503
    notify.assert_not_called()
