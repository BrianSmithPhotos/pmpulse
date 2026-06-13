from pathlib import Path

from fastapi.testclient import TestClient

from main import create_app


def test_database_created_and_default_columns_seeded(tmp_path: Path):
    db_path = tmp_path / "pm_test.db"
    app = create_app(
        database_url=f"sqlite:///{db_path}",
        static_dir=tmp_path / "static-does-not-exist",
    )

    with TestClient(app) as client:
        response = client.get("/api/kanban", headers={"x-user": "user"})
        assert response.status_code == 200

    assert db_path.exists()
    data = response.json()
    assert data["user"]["username"] == "user"
    assert [column["id"] for column in data["columns"]] == [
        "backlog",
        "todo",
        "doing",
        "review",
        "done",
    ]
    assert all(column["cards"] == [] for column in data["columns"])


def test_user_isolation_between_boards(tmp_path: Path):
    db_path = tmp_path / "pm_test.db"
    app = create_app(
        database_url=f"sqlite:///{db_path}",
        static_dir=tmp_path / "static-does-not-exist",
    )

    with TestClient(app) as client:
        create_response = client.post(
            "/api/kanban/columns/backlog/cards",
            headers={"x-user": "alice"},
            json={"title": "Alice only card", "details": "private"},
        )
        assert create_response.status_code == 200

        alice_board = client.get("/api/kanban", headers={"x-user": "alice"}).json()
        bob_board = client.get("/api/kanban", headers={"x-user": "bob"}).json()

    alice_backlog = next(column for column in alice_board["columns"] if column["id"] == "backlog")
    bob_backlog = next(column for column in bob_board["columns"] if column["id"] == "backlog")

    assert len(alice_backlog["cards"]) == 1
    assert alice_backlog["cards"][0]["title"] == "Alice only card"
    assert bob_backlog["cards"] == []
