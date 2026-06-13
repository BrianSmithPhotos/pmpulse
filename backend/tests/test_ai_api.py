from pathlib import Path

from fastapi.testclient import TestClient

from ai_routes import get_openrouter_client
from main import create_app
from openrouter import OpenRouterRateLimitError


def test_ai_test_endpoint_returns_response(tmp_path: Path):
    db_path = tmp_path / "pm_test.db"
    app = create_app(
        database_url=f"sqlite:///{db_path}",
        static_dir=tmp_path / "static-does-not-exist",
    )

    class FakeClient:
        async def ask(self, prompt: str):
            assert "2 + 2" in prompt
            return {
                "response": "4",
                "model": "openai/gpt-oss-120b:free",
                "raw": {"id": "mock-id"},
            }

    app.dependency_overrides[get_openrouter_client] = lambda: FakeClient()
    try:
        with TestClient(app) as client:
            response = client.post("/api/ai/test")
            assert response.status_code == 200
            payload = response.json()
            assert payload["response"] == "4"
            assert payload["model"] == "openai/gpt-oss-120b:free"
            assert payload["raw_response"]["id"] == "mock-id"
    finally:
        app.dependency_overrides.clear()


def test_ai_test_endpoint_propagates_openrouter_errors(tmp_path: Path):
    db_path = tmp_path / "pm_test.db"
    app = create_app(
        database_url=f"sqlite:///{db_path}",
        static_dir=tmp_path / "static-does-not-exist",
    )

    class RateLimitedClient:
        async def ask(self, _prompt: str):
            raise OpenRouterRateLimitError("OpenRouter rate limit exceeded.")

    app.dependency_overrides[get_openrouter_client] = lambda: RateLimitedClient()
    try:
        with TestClient(app) as client:
            response = client.post("/api/ai/test")
            assert response.status_code == 429
            assert "rate limit" in response.json()["detail"].lower()
    finally:
        app.dependency_overrides.clear()
