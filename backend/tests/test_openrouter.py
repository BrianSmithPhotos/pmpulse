import asyncio

import httpx
import pytest

from openrouter import (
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


def test_client_parses_string_content():
    async def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "model": "openai/gpt-oss-120b:free",
                "choices": [{"message": {"content": "4"}}],
            },
        )

    client = OpenRouterClient(
        api_key="test-key",
        transport=httpx.MockTransport(handler),
    )
    result = asyncio.run(client.ask("What is 2 + 2?"))
    assert result["response"] == "4"
    assert result["model"] == "openai/gpt-oss-120b:free"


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
