from unittest.mock import Mock
from types import SimpleNamespace

import pytest
from backend.gemini import client


@pytest.fixture
def models(monkeypatch):
    api = Mock()
    monkeypatch.setattr(client, "_key_pool", ["fixture"])
    monkeypatch.setattr(client, "_key_exhausted", {})
    monkeypatch.setattr(client, "_key_index", 0)
    monkeypatch.setattr(client, "_key_usage_counts", {})
    monkeypatch.setattr(client, "_get_client", lambda key: SimpleNamespace(models=api))
    monkeypatch.setattr(client, "log_gemini_call", Mock())
    monkeypatch.setattr(client, "_rate_limiter", Mock())
    return api


def test_free_text_and_stream(models):
    models.generate_content.return_value.text = "ok"
    models.generate_content_stream.return_value = [SimpleNamespace(text="ok")]
    assert client.call_gemini("arbitrator", "test")["output"] == "ok"
    assert list(client.call_gemini_streaming("chief_analyst", "test")) == ["ok"]
    for call in (models.generate_content, models.generate_content_stream):
        args = call.call_args.kwargs
        assert args["model"] == "gemini-4-hydrogen"
        assert args["config"].tools is None
        assert args["config"].temperature is None


def test_free_search_never_falls_back_to_paid_tool(models):
    models.generate_content.return_value.text = "{}"
    client.call_gemini("batch_grounding", "test", use_grounding=True)
    args = models.generate_content.call_args.kwargs
    assert args["model"] == "gemini-2.5-flash-lite"
    assert args["config"].tools[0].google_search is not None
    assert args["config"].response_mime_type is None
    client._rate_limiter.can_call.side_effect = lambda model: model == "gemini-3.8-flash"
    assert client._resolve_model("batch_grounding", True) is None
    assert client._resolve_model("chief_analyst", False) == "gemini-3.8-flash"


def test_grounding_limit_is_independent_of_text_quota(models):
    models.generate_content.side_effect = RuntimeError("429 RESOURCE_EXHAUSTED")
    result = client.call_gemini("batch_grounding", "test", use_grounding=True)
    assert result["status"] == "rate_limited"
    assert client._resolve_model("batch_grounding", True) is None
    assert client._resolve_model("chief_analyst", False) == "gemini-4-hydrogen"
    client._mark_key_exhausted(0, "gemini-4-hydrogen")
    assert client._resolve_model("chief_analyst", False) == "gemini-3.8-flash"
    assert client.get_key_usage_stats()["usage_counts"] == {"key-1": 1}
