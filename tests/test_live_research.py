import asyncio
from collections import deque
from unittest.mock import AsyncMock, Mock

from fastapi import FastAPI
from fastapi.testclient import TestClient
import httpx
import pytest

from backend.api.routes import preview_gemini as live


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(live, "attempts", deque())
    monkeypatch.setattr(live, "quotes", {})
    monkeypatch.setattr(live, "jobs", {})
    monkeypatch.setenv("GEMINI_API_KEY", "fixture")
    monkeypatch.setattr(live, "_fetch_yf_quote", Mock(return_value=None))
    monkeypatch.setattr(live, "generate", AsyncMock(return_value={"answer": "result"}))
    app = FastAPI()
    app.include_router(live.router)
    with TestClient(app) as session:
        yield session


API = "/api/preview/gemini"
BODY = {"ticker": "2330.TW", "question": "趨勢？"}
HEADERS = {"X-Preview": "gemini"}


def test_no_quote_no_generation(client):
    assert client.post(API + "/quote", json={"ticker": "../invalid"}).status_code == 422
    assert client.post(API + "/quote", json=BODY).status_code == 503
    assert client.post(API, json=BODY, headers=HEADERS).status_code == 409
    live.generate.assert_not_called()


def test_explicit_preview_and_rate_limit(client):
    live._fetch_yf_quote.return_value = {"symbol": "2330.TW", "price": 120, "as_of": "2026-01-05"}
    assert client.post(API + "/quote", json=BODY).json()["price"] == 120
    assert client.post(API, json=BODY).status_code == 400
    live.generate.assert_not_called()
    key = client.post(API, json=BODY, headers=HEADERS).json()["id"]
    result = client.get(API + "/" + key)
    assert result.json() == {"answer": "result"}
    assert "2026-01-05" in live.generate.call_args.args[0]
    assert client.get(API + "/" + key).status_code == 404
    assert client.post(API, json=BODY, headers=HEADERS).status_code == 429
    live.generate.assert_awaited_once()


def test_overload_retries_once(monkeypatch):
    monkeypatch.setattr(live, "attempts", deque([live.monotonic()]))
    monkeypatch.setenv("GEMINI_API_KEY", "fixture")
    monkeypatch.setattr(asyncio, "sleep", AsyncMock())
    post = AsyncMock(return_value=httpx.Response(503))
    monkeypatch.setattr(httpx.AsyncClient, "post", post)
    assert "error" in asyncio.run(live.generate("test"))
    assert len(live.attempts) == post.await_count == 2
