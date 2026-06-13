from pathlib import Path

from fastapi.testclient import TestClient

from main import create_app


def test_kanban_card_lifecycle_and_column_rename(tmp_path: Path):
    db_path = tmp_path / "pm_test.db"
    app = create_app(
        database_url=f"sqlite:///{db_path}",
        static_dir=tmp_path / "static-does-not-exist",
    )

    with TestClient(app) as client:
        board_response = client.get("/api/kanban", headers={"x-user": "user"})
        assert board_response.status_code == 200
        board = board_response.json()
        assert len(board["columns"]) == 5

        create_response = client.post(
            "/api/kanban/columns/backlog/cards",
            headers={"x-user": "user"},
            json={"title": "Build API", "details": "Implement part 6"},
        )
        assert create_response.status_code == 200
        created_card = create_response.json()["card"]
        card_id = created_card["id"]
        assert created_card["title"] == "Build API"

        update_response = client.patch(
            f"/api/kanban/cards/{card_id}",
            headers={"x-user": "user"},
            json={"title": "Build Backend API", "details": "Done in progress"},
        )
        assert update_response.status_code == 200
        assert update_response.json()["card"]["title"] == "Build Backend API"

        rename_response = client.patch(
            "/api/kanban/columns/backlog",
            headers={"x-user": "user"},
            json={"newName": "Ideas"},
        )
        assert rename_response.status_code == 200
        assert rename_response.json()["column"]["name"] == "Ideas"

        move_response = client.patch(
            f"/api/kanban/cards/{card_id}/move",
            headers={"x-user": "user"},
            json={"toColumnId": "todo", "toIndex": 0},
        )
        assert move_response.status_code == 200
        assert move_response.json()["toColumnId"] == "todo"
        assert move_response.json()["toIndex"] == 0

        board_after_move = client.get("/api/kanban", headers={"x-user": "user"}).json()
        backlog = next(column for column in board_after_move["columns"] if column["id"] == "backlog")
        todo = next(column for column in board_after_move["columns"] if column["id"] == "todo")
        assert backlog["name"] == "Ideas"
        assert all(card["id"] != card_id for card in backlog["cards"])
        assert any(card["id"] == card_id for card in todo["cards"])

        delete_response = client.delete(
            f"/api/kanban/cards/{card_id}",
            headers={"x-user": "user"},
        )
        assert delete_response.status_code == 200
        assert delete_response.json()["deleted"] is True

        board_after_delete = client.get("/api/kanban", headers={"x-user": "user"}).json()
        todo_after_delete = next(
            column for column in board_after_delete["columns"] if column["id"] == "todo"
        )
        assert all(card["id"] != card_id for card in todo_after_delete["cards"])


def test_user_cannot_modify_another_users_card(tmp_path: Path):
    db_path = tmp_path / "pm_test.db"
    app = create_app(
        database_url=f"sqlite:///{db_path}",
        static_dir=tmp_path / "static-does-not-exist",
    )

    with TestClient(app) as client:
        create_response = client.post(
            "/api/kanban/columns/backlog/cards",
            headers={"x-user": "alice"},
            json={"title": "Protected card", "details": "only alice can edit"},
        )
        assert create_response.status_code == 200
        card_id = create_response.json()["card"]["id"]

        update_as_bob = client.patch(
            f"/api/kanban/cards/{card_id}",
            headers={"x-user": "bob"},
            json={"title": "Hacked"},
        )
        assert update_as_bob.status_code == 404

        delete_as_bob = client.delete(
            f"/api/kanban/cards/{card_id}",
            headers={"x-user": "bob"},
        )
        assert delete_as_bob.status_code == 404


def test_validation_errors_return_400(tmp_path: Path):
    db_path = tmp_path / "pm_test.db"
    app = create_app(
        database_url=f"sqlite:///{db_path}",
        static_dir=tmp_path / "static-does-not-exist",
    )

    with TestClient(app) as client:
        empty_title = client.post(
            "/api/kanban/columns/backlog/cards",
            headers={"x-user": "user"},
            json={"title": "   ", "details": ""},
        )
        assert empty_title.status_code == 400

        create_response = client.post(
            "/api/kanban/columns/backlog/cards",
            headers={"x-user": "user"},
            json={"title": "Real card", "details": "x"},
        )
        assert create_response.status_code == 200
        card_id = create_response.json()["card"]["id"]

        no_fields = client.patch(
            f"/api/kanban/cards/{card_id}",
            headers={"x-user": "user"},
            json={},
        )
        assert no_fields.status_code == 400
