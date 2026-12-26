import asyncio
import json
from types import SimpleNamespace
from unittest.mock import Mock

import pytest
from fastapi.testclient import TestClient

from backend import main
from backend.api.routes import analysis
from backend.core import budget_guard


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(budget_guard, "DAILY_GROUNDING_RPD_BUDGET", 10)
    guard = budget_guard.BudgetGuard()
    monkeypatch.setattr(analysis, "get_budget_guard", lambda: guard)
    monkeypatch.setattr(analysis, "get_client", lambda: None)
    monkeypatch.setattr(analysis, "_pipeline", Mock(side_effect=AssertionError("unexpected pipeline")))
    return TestClient(main.app)


def test_inputs_and_database_errors(client, monkeypatch):
    assert client.post("/api/analysis", json={"symbol": "  "}).status_code == 422
    assert client.get("/api/analysis/stream/TEST?market=bad").status_code == 422
    assert client.get("/api/analysis/latest?limit=0").status_code == 422
    assert client.get("/api/analysis/latest").status_code == 503
    assert client.get("/api/analysis/stats").status_code == 503
    monkeypatch.setitem(main.app.dependency_overrides, analysis.get_current_user,
                        lambda: SimpleNamespace(user_id="test"))
    assert client.get("/api/analysis/my-reports").status_code == 503
    db = Mock()
    db.table.return_value.upsert.return_value.execute.side_effect = RuntimeError("private")
    monkeypatch.setattr(analysis, "get_client", lambda: db)
    response = client.post("/api/analysis/test/rate", json={"rating": 4})
    assert response.status_code == 503
    assert "private" not in response.text
    analysis._pipeline.assert_not_called()


def test_sync_and_stream_agree(client, monkeypatch):
    async def pipeline(symbol, market, uid):
        assert (symbol, market, uid) == ("TEST", "US", None)
        yield {"type": "chunk", "content": "partial"}
        yield {"type": "done", "final_report": "final", "rating": "hold",
               "confidence": 0.7, "report_id": "id", "report_data": {}, "meta": {"gemini_calls": 0}}

    monkeypatch.setattr(analysis, "_pipeline", pipeline)
    response = client.post("/api/analysis", json={"symbol": " test ", "market": "us"})
    stream = client.get("/api/analysis/stream/test?market=us")
    assert response.status_code == stream.status_code == 200
    done = json.loads(stream.text.strip().split("data: ")[-1])
    assert "report_data" not in done
    for key in ("final_report", "rating", "confidence", "report_id"):
        assert response.json()[key] == done[key]
    assert done["final_report"] == "final"


@pytest.mark.parametrize("mode", ["exception", "early_end", "error"])
def test_incomplete_reports_fail(client, monkeypatch, mode):
    async def pipeline(*args):
        yield {"type": "chunk", "content": "partial"}
        if mode == "exception":
            raise RuntimeError("private")
        if mode == "error":
            yield {"type": "error", "message": "private"}

    monkeypatch.setattr(analysis, "_pipeline", pipeline)
    response = client.post("/api/analysis", json={"symbol": "TEST"})
    assert response.status_code == 502
    stream = client.get("/api/analysis/stream/TEST")
    assert json.loads(stream.text.strip().split("data: ")[-1])["type"] == "error"
    assert "private" not in response.text + stream.text


def test_disconnect_closes_pipeline_and_releases_budget(client, monkeypatch):
    async def run():
        started, closed = asyncio.Event(), asyncio.Event()

        async def pipeline(*args):
            try:
                yield {"type": "status", "stage": "data"}
                started.set()
                await asyncio.Event().wait()
            finally:
                closed.set()

        monkeypatch.setattr(analysis, "_pipeline", pipeline)
        monkeypatch.setattr(budget_guard, "DAILY_GROUNDING_RPD_BUDGET", 5)
        guard = analysis.get_budget_guard()

        async def receive():
            await started.wait()
            assert not guard.can_proceed(3)[0]
            return {"type": "http.disconnect"}

        async def send(message):
            if message["type"] == "http.response.start":
                assert message["status"] == 200

        scope = dict(type="http", method="GET", path="/api/analysis/stream/TEST",
                     headers=[], query_string=b"", http_version="1.1", scheme="http")
        await asyncio.wait_for(main.app(scope, receive, send), 3)
        assert closed.is_set()
        assert guard.can_proceed(3)[0]
        assert guard.get_status()["total_used"] == 0

    asyncio.run(run())


def test_dashboard_failures_are_not_successful_empty_data(client, monkeypatch):
    from backend.api.routes import scanner
    from backend.services import market_overview

    monkeypatch.setattr(scanner, "get_client", lambda: None)
    monkeypatch.setattr(market_overview, "get_full_overview", Mock(side_effect=RuntimeError("private")))
    for route in ("/api/scanner", "/api/scanner/top-bullish"):
        assert client.get(route).status_code == 503
        assert client.get(route + "?limit=0").status_code == 422
    response = client.get("/api/market/overview")
    assert response.status_code == 502
    assert "private" not in response.text
