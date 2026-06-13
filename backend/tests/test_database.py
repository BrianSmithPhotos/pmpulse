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


def test_dummy_data_seeded_when_flag_enabled(tmp_path: Path, monkeypatch):
    monkeypatch.setenv("DUMMY_DATA", "1")

    db_path = tmp_path / "pm_test.db"
    app = create_app(
        database_url=f"sqlite:///{db_path}",
        static_dir=tmp_path / "static-does-not-exist",
    )

    with TestClient(app) as client:
        response = client.get("/api/kanban", headers={"x-user": "user"})
        assert response.status_code == 200
        board = response.json()

    total_cards = sum(len(column["cards"]) for column in board["columns"])
    assert 12 <= total_cards <= 15
    assert any(len(column["cards"]) > 0 for column in board["columns"])


def test_dummy_data_not_duplicated_on_restart(tmp_path: Path, monkeypatch):
    monkeypatch.setenv("DUMMY_DATA", "1")
    db_path = tmp_path / "pm_test.db"
    database_url = f"sqlite:///{db_path}"

    app_first = create_app(
        database_url=database_url,
        static_dir=tmp_path / "static-does-not-exist",
    )
    with TestClient(app_first) as client:
        board_first = client.get("/api/kanban", headers={"x-user": "user"}).json()

    app_second = create_app(
        database_url=database_url,
        static_dir=tmp_path / "static-does-not-exist",
    )
    with TestClient(app_second) as client:
        board_second = client.get("/api/kanban", headers={"x-user": "user"}).json()

    total_first = sum(len(column["cards"]) for column in board_first["columns"])
    total_second = sum(len(column["cards"]) for column in board_second["columns"])
    assert total_first == total_second
