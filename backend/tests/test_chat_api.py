import json
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy import select

from chat_routes import get_openrouter_client
from main import create_app
from models import Conversation, ConversationMessage, User
from openrouter import OpenRouterRateLimitError


class FakeOpenRouterClient:
    def __init__(self, responses: list[dict] | None = None, error: Exception | None = None):
        self.responses = responses or []
        self.error = error
        self.calls: list[dict] = []

    async def chat(self, messages, response_format=None, temperature=0):
        self.calls.append(
            {
                "messages": messages,
                "response_format": response_format,
                "temperature": temperature,
            }
        )
        if self.error is not None:
            raise self.error
        if not self.responses:
            raise AssertionError("No fake AI responses left for this test.")
        return self.responses.pop(0)


def test_chat_applies_updates_and_persists_history(tmp_path: Path):
    db_path = tmp_path / "pm_test.db"
    app = create_app(
        database_url=f"sqlite:///{db_path}",
        static_dir=tmp_path / "static-does-not-exist",
    )

    first_response = {
        "response": json.dumps(
            {
                "user_response": "I renamed Backlog to Ideas and added a new task.",
                "kanban_updates": [
                    {
                        "action": "rename_column",
                        "target": {"columnId": "backlog", "cardId": None},
                        "data": {
                            "newName": "Ideas",
                            "title": None,
                            "details": None,
                            "toColumnId": None,
                            "toIndex": None,
                        },
                    },
                    {
                        "action": "create_card",
                        "target": {"columnId": "todo", "cardId": None},
                        "data": {
                            "title": "Run launch checklist",
                            "details": "Confirm release blockers are closed.",
                            "toColumnId": None,
                            "toIndex": None,
                            "newName": None,
                        },
                    },
                ],
            }
        ),
        "model": "openai/gpt-oss-120b:free",
        "raw": {"usage": {"total_tokens": 41}},
    }
    second_response = {
        "response": json.dumps(
            {
                "user_response": "Looks good. Keep the board as-is.",
                "kanban_updates": [],
            }
        ),
        "model": "openai/gpt-oss-120b:free",
        "raw": {"usage": {"total_tokens": 7}},
    }
    fake_client = FakeOpenRouterClient(responses=[first_response, second_response])
    app.dependency_overrides[get_openrouter_client] = lambda: fake_client

    try:
        with TestClient(app) as client:
            chat_response = client.post(
                "/api/chat",
                headers={"x-user": "user"},
                json={"user_message": "Please tidy the board."},
            )
            assert chat_response.status_code == 200
            payload = chat_response.json()
            assert payload["ai_response"].startswith("I renamed Backlog")
            assert len(payload["kanban_updates"]) == 2

            board = client.get("/api/kanban", headers={"x-user": "user"}).json()
            backlog = next(column for column in board["columns"] if column["id"] == "backlog")
            todo = next(column for column in board["columns"] if column["id"] == "todo")
            assert backlog["name"] == "Ideas"
            assert any(card["title"] == "Run launch checklist" for card in todo["cards"])

            second_chat = client.post(
                "/api/chat",
                headers={"x-user": "user"},
                json={"user_message": "Anything else?"},
            )
            assert second_chat.status_code == 200

            history_response = client.get("/api/chat/history", headers={"x-user": "user"})
            assert history_response.status_code == 200
            history_messages = history_response.json()["messages"]
            assert len(history_messages) == 4
            assert [item["role"] for item in history_messages] == [
                "user",
                "assistant",
                "user",
                "assistant",
            ]

        assert len(fake_client.calls) == 2
        second_call_messages = fake_client.calls[1]["messages"]
        assert any(
            message["role"] == "user" and message["content"] == "Please tidy the board."
            for message in second_call_messages
        )
        assert any(
            message["role"] == "assistant"
            and message["content"].startswith("I renamed Backlog")
            for message in second_call_messages
        )

        session_local = app.state.session_local
        with session_local() as db:
            conversation = db.scalar(
                select(Conversation)
                .join(User, Conversation.user_id == User.id)
                .where(User.username == "user")
            )
            assert conversation is not None
            assert conversation.tokens_used == 48
            messages = db.scalars(
                select(ConversationMessage)
                .where(ConversationMessage.conversation_id == conversation.id)
                .order_by(ConversationMessage.created_at, ConversationMessage.id)
            ).all()
            assert len(messages) == 4
            assert [message.role for message in messages] == [
                "user",
                "assistant",
                "user",
                "assistant",
            ]

        with TestClient(app) as client:
            clear_response = client.delete("/api/chat/history", headers={"x-user": "user"})
            assert clear_response.status_code == 200
            assert clear_response.json() == {"cleared": True}

            history_after_clear = client.get("/api/chat/history", headers={"x-user": "user"})
            assert history_after_clear.status_code == 200
            assert history_after_clear.json()["messages"] == []
    finally:
        app.dependency_overrides.clear()


def test_chat_history_is_user_scoped(tmp_path: Path):
    db_path = tmp_path / "pm_test.db"
    app = create_app(
        database_url=f"sqlite:///{db_path}",
        static_dir=tmp_path / "static-does-not-exist",
    )
    fake_client = FakeOpenRouterClient(
        responses=[
            {
                "response": json.dumps(
                    {"user_response": "Alice update", "kanban_updates": []}
                ),
                "model": "openai/gpt-oss-120b:free",
                "raw": {"usage": {"total_tokens": 3}},
            },
            {
                "response": json.dumps({"user_response": "Bob update", "kanban_updates": []}),
                "model": "openai/gpt-oss-120b:free",
                "raw": {"usage": {"total_tokens": 3}},
            },
        ]
    )
    app.dependency_overrides[get_openrouter_client] = lambda: fake_client

    try:
        with TestClient(app) as client:
            alice_chat = client.post(
                "/api/chat",
                headers={"x-user": "alice"},
                json={"user_message": "hello from alice"},
            )
            bob_chat = client.post(
                "/api/chat",
                headers={"x-user": "bob"},
                json={"user_message": "hello from bob"},
            )
            assert alice_chat.status_code == 200
            assert bob_chat.status_code == 200

            alice_history = client.get("/api/chat/history", headers={"x-user": "alice"})
            bob_history = client.get("/api/chat/history", headers={"x-user": "bob"})
            assert alice_history.status_code == 200
            assert bob_history.status_code == 200

            alice_messages = alice_history.json()["messages"]
            bob_messages = bob_history.json()["messages"]

            assert any(message["content"] == "hello from alice" for message in alice_messages)
            assert all(message["content"] != "hello from bob" for message in alice_messages)
            assert any(message["content"] == "hello from bob" for message in bob_messages)
            assert all(message["content"] != "hello from alice" for message in bob_messages)
    finally:
        app.dependency_overrides.clear()


def test_chat_rejects_malformed_ai_output(tmp_path: Path):
    db_path = tmp_path / "pm_test.db"
    app = create_app(
        database_url=f"sqlite:///{db_path}",
        static_dir=tmp_path / "static-does-not-exist",
    )
    fake_client = FakeOpenRouterClient(
        responses=[
            {
                "response": "not-json",
                "model": "openai/gpt-oss-120b:free",
                "raw": {"usage": {"total_tokens": 4}},
            },
            {
                "response": "still-not-json",
                "model": "openai/gpt-oss-120b:free",
                "raw": {"usage": {"total_tokens": 2}},
            }
        ]
    )
    app.dependency_overrides[get_openrouter_client] = lambda: fake_client

    try:
        with TestClient(app) as client:
            response = client.post(
                "/api/chat",
                headers={"x-user": "user"},
                json={"user_message": "Do something"},
            )
            assert response.status_code == 502
            assert "malformed" in response.json()["detail"].lower()
    finally:
        app.dependency_overrides.clear()


def test_chat_recovers_from_malformed_ai_output_with_repair(tmp_path: Path):
    db_path = tmp_path / "pm_test.db"
    app = create_app(
        database_url=f"sqlite:///{db_path}",
        static_dir=tmp_path / "static-does-not-exist",
    )
    fake_client = FakeOpenRouterClient(
        responses=[
            {
                "response": '{"user_response":"I added it","kanban_updates":[}',
                "model": "openai/gpt-oss-120b:free",
                "raw": {"usage": {"total_tokens": 4}},
            },
            {
                "response": json.dumps(
                    {
                        "user_response": "I added a card to To Do.",
                        "kanban_updates": [
                            {
                                "action": "create_card",
                                "target": {"columnId": "todo", "cardId": None},
                                "data": {
                                    "title": "Recovered update",
                                    "details": "repair pass",
                                    "toColumnId": None,
                                    "toIndex": None,
                                    "newName": None,
                                },
                            }
                        ],
                    }
                ),
                "model": "openai/gpt-oss-120b:free",
                "raw": {"usage": {"total_tokens": 5}},
            },
        ]
    )
    app.dependency_overrides[get_openrouter_client] = lambda: fake_client

    try:
        with TestClient(app) as client:
            response = client.post(
                "/api/chat",
                headers={"x-user": "user"},
                json={"user_message": "Create a card called Recovered update in To Do"},
            )
            assert response.status_code == 200
            payload = response.json()
            assert payload["kanban_updates"][0]["action"] == "create_card"

            board = client.get("/api/kanban", headers={"x-user": "user"})
            assert board.status_code == 200
            todo = next(column for column in board.json()["columns"] if column["id"] == "todo")
            assert any(card["title"] == "Recovered update" for card in todo["cards"])

        assert len(fake_client.calls) == 2
    finally:
        app.dependency_overrides.clear()


def test_chat_rejects_update_request_when_ai_returns_no_updates(tmp_path: Path):
    db_path = tmp_path / "pm_test.db"
    app = create_app(
        database_url=f"sqlite:///{db_path}",
        static_dir=tmp_path / "static-does-not-exist",
    )
    fake_client = FakeOpenRouterClient(
        responses=[
            {
                "response": json.dumps(
                    {
                        "user_response": "Done, I created that card for you.",
                        "kanban_updates": [],
                    }
                ),
                "model": "openai/gpt-oss-120b:free",
                "raw": {"usage": {"total_tokens": 4}},
            },
            {
                "response": json.dumps(
                    {
                        "user_response": "I added the card to To Do.",
                        "kanban_updates": [],
                    }
                ),
                "model": "openai/gpt-oss-120b:free",
                "raw": {"usage": {"total_tokens": 4}},
            }
        ]
    )
    app.dependency_overrides[get_openrouter_client] = lambda: fake_client

    try:
        with TestClient(app) as client:
            response = client.post(
                "/api/chat",
                headers={"x-user": "user"},
                json={"user_message": "Create a card called Missing update in To Do"},
            )
            assert response.status_code == 502
            assert "claimed board changes" in response.json()["detail"].lower()
    finally:
        app.dependency_overrides.clear()


def test_chat_allows_clarifying_response_without_updates(tmp_path: Path):
    db_path = tmp_path / "pm_test.db"
    app = create_app(
        database_url=f"sqlite:///{db_path}",
        static_dir=tmp_path / "static-does-not-exist",
    )
    fake_client = FakeOpenRouterClient(
        responses=[
            {
                "response": json.dumps(
                    {
                        "user_response": "I need the card title before I can create it.",
                        "kanban_updates": [],
                    }
                ),
                "model": "openai/gpt-oss-120b:free",
                "raw": {"usage": {"total_tokens": 4}},
            },
            {
                "response": json.dumps(
                    {
                        "user_response": "What title should I use for the new card?",
                        "kanban_updates": [],
                    }
                ),
                "model": "openai/gpt-oss-120b:free",
                "raw": {"usage": {"total_tokens": 5}},
            },
        ]
    )
    app.dependency_overrides[get_openrouter_client] = lambda: fake_client

    try:
        with TestClient(app) as client:
            response = client.post(
                "/api/chat",
                headers={"x-user": "user"},
                json={"user_message": "Create a card in To Do"},
            )
            assert response.status_code == 200
            payload = response.json()
            assert payload["kanban_updates"] == []
            assert "title" in payload["ai_response"].lower()
    finally:
        app.dependency_overrides.clear()


def test_chat_retries_and_applies_updates_after_empty_first_pass(tmp_path: Path):
    db_path = tmp_path / "pm_test.db"
    app = create_app(
        database_url=f"sqlite:///{db_path}",
        static_dir=tmp_path / "static-does-not-exist",
    )
    fake_client = FakeOpenRouterClient(
        responses=[
            {
                "response": json.dumps(
                    {
                        "user_response": "Sure, working on it.",
                        "kanban_updates": [],
                    }
                ),
                "model": "openai/gpt-oss-120b:free",
                "raw": {"usage": {"total_tokens": 4}},
            },
            {
                "response": json.dumps(
                    {
                        "user_response": "Created the card in To Do.",
                        "kanban_updates": [
                            {
                                "action": "create_card",
                                "target": {"columnId": "todo", "cardId": None},
                                "data": {
                                    "title": "Retry success",
                                    "details": "",
                                    "toColumnId": None,
                                    "toIndex": None,
                                    "newName": None,
                                },
                            }
                        ],
                    }
                ),
                "model": "openai/gpt-oss-120b:free",
                "raw": {"usage": {"total_tokens": 6}},
            },
        ]
    )
    app.dependency_overrides[get_openrouter_client] = lambda: fake_client

    try:
        with TestClient(app) as client:
            response = client.post(
                "/api/chat",
                headers={"x-user": "user"},
                json={"user_message": "Create a card called Retry success in To Do"},
            )
            assert response.status_code == 200
            payload = response.json()
            assert payload["kanban_updates"]
            assert payload["kanban_updates"][0]["action"] == "create_card"
    finally:
        app.dependency_overrides.clear()


def test_chat_propagates_rate_limit_errors(tmp_path: Path):
    db_path = tmp_path / "pm_test.db"
    app = create_app(
        database_url=f"sqlite:///{db_path}",
        static_dir=tmp_path / "static-does-not-exist",
    )
    fake_client = FakeOpenRouterClient(
        error=OpenRouterRateLimitError("OpenRouter rate limit exceeded.")
    )
    app.dependency_overrides[get_openrouter_client] = lambda: fake_client

    try:
        with TestClient(app) as client:
            response = client.post(
                "/api/chat",
                headers={"x-user": "user"},
                json={"user_message": "Do something"},
            )
            assert response.status_code == 429
            assert "rate limit" in response.json()["detail"].lower()
    finally:
        app.dependency_overrides.clear()
