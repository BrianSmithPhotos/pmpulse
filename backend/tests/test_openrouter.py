import asyncio
import json

import httpx
import pytest

from openrouter import (
    DEFAULT_OPENROUTER_MODEL,
    OpenRouterClient,
    OpenRouterConfigError,
    OpenRouterRateLimitError,
    OpenRouterResponseError,
    create_openrouter_client_from_env,
)


def test_create_client_requires_api_key(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    with pytest.raises(OpenRouterConfigError, match="OPENROUTER_API_KEY is not set"):
        create_openrouter_client_from_env()


def test_create_client_uses_default_model(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    monkeypatch.delenv("OPENROUTER_MODEL", raising=False)
    client = create_openrouter_client_from_env()
    assert client.model == DEFAULT_OPENROUTER_MODEL


def test_client_parses_string_content():
    async def handler(request: httpx.Request) -> httpx.Response:
        payload = json.loads(request.content.decode("utf-8"))
        assert payload.get("provider") == {"require_parameters": True}
        return httpx.Response(
            200,
            json={
                "model": "openai/gpt-4.1-mini",
                "choices": [{"message": {"content": "4"}}],
            },
        )

    client = OpenRouterClient(
        api_key="test-key",
        transport=httpx.MockTransport(handler),
    )
    result = asyncio.run(client.ask("What is 2 + 2?"))
    assert result["response"] == "4"
    assert result["model"] == "openai/gpt-4.1-mini"


def test_client_parses_structured_list_content():
    async def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {
                            "content": [
                                {"type": "text", "text": "4"},
                            ]
                        }
                    }
                ]
            },
        )

    client = OpenRouterClient(api_key="test-key", transport=httpx.MockTransport(handler))
    result = asyncio.run(client.ask("What is 2 + 2?"))
    assert result["response"] == "4"


def test_client_raises_rate_limit_error():
    async def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            429,
            json={"error": {"message": "Rate limit reached"}},
        )

    client = OpenRouterClient(api_key="test-key", transport=httpx.MockTransport(handler))
    with pytest.raises(OpenRouterRateLimitError, match="rate limit"):
        asyncio.run(client.ask("What is 2 + 2?"))


def test_client_raises_on_unparseable_response():
    async def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"choices": []})

    client = OpenRouterClient(api_key="test-key", transport=httpx.MockTransport(handler))
    with pytest.raises(OpenRouterResponseError, match="choices"):
        asyncio.run(client.ask("What is 2 + 2?"))


def test_client_retries_without_require_parameters_after_400():
    call_count = 0

    async def handler(request: httpx.Request) -> httpx.Response:
        nonlocal call_count
        call_count += 1
        payload = json.loads(request.content.decode("utf-8"))

        if call_count == 1:
            assert payload.get("provider") == {"require_parameters": True}
            return httpx.Response(
                400,
                json={"error": {"message": "No providers satisfy required parameters."}},
            )

        assert "provider" not in payload
        return httpx.Response(
            200,
            json={
                "model": "openai/gpt-4.1-mini",
                "choices": [{"message": {"content": "fallback ok"}}],
            },
        )

    client = OpenRouterClient(api_key="test-key", transport=httpx.MockTransport(handler))
    result = asyncio.run(client.ask("hello"))
    assert result["response"] == "fallback ok"
    assert call_count == 2


def test_client_retries_without_response_format_after_400():
    call_count = 0

    async def handler(request: httpx.Request) -> httpx.Response:
        nonlocal call_count
        call_count += 1
        payload = json.loads(request.content.decode("utf-8"))

        if call_count == 1:
            assert payload.get("provider") == {"require_parameters": True}
            assert "response_format" in payload
            return httpx.Response(
                400,
                json={"error": {"message": "Provider cannot honor response_format"}},
            )

        if call_count == 2:
            assert "provider" not in payload
            assert "response_format" in payload
            return httpx.Response(
                400,
                json={"error": {"message": "response_format not supported"}},
            )

        assert "provider" not in payload
        assert "response_format" not in payload
        return httpx.Response(
            200,
            json={
                "model": "openai/gpt-4.1-mini",
                "choices": [{"message": {"content": "{\"user_response\":\"ok\",\"kanban_updates\":[]}"}}],
            },
        )

    client = OpenRouterClient(api_key="test-key", transport=httpx.MockTransport(handler))
    result = asyncio.run(
        client.chat(
            messages=[{"role": "user", "content": "hello"}],
            response_format={"type": "json_schema", "json_schema": {"name": "x", "schema": {}}},
        )
    )
    assert "user_response" in result["response"]
    assert call_count == 3
