from pathlib import Path
from contextlib import asynccontextmanager
from uuid import uuid4

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload, sessionmaker

from database import DEFAULT_DATABASE_URL, create_db_engine
from models import Base, KanbanCard, KanbanColumn, User

DEFAULT_COLUMNS = [
    ("backlog", "Backlog", 0),
    ("todo", "To Do", 1),
    ("doing", "In Progress", 2),
    ("review", "Review", 3),
    ("done", "Done", 4),
]


class CreateCardRequest(BaseModel):
    title: str = Field(min_length=1)
    details: str = ""


class UpdateCardRequest(BaseModel):
    title: str | None = None
    details: str | None = None


class RenameColumnRequest(BaseModel):
    newName: str = Field(min_length=1)


class MoveCardRequest(BaseModel):
    toColumnId: str = Field(min_length=1)
    toIndex: int = Field(ge=0)


def clamp(value: int, min_value: int, max_value: int) -> int:
    if value < min_value:
        return min_value
    if value > max_value:
        return max_value
    return value


def serialize_card(card: KanbanCard) -> dict:
    return {
        "id": card.id,
        "title": card.title,
        "details": card.details,
    }


def serialize_column(column: KanbanColumn) -> dict:
    ordered_cards = sorted(column.cards, key=lambda card: card.card_order)
    return {
        "id": column.column_key,
        "name": column.column_name,
        "cards": [serialize_card(card) for card in ordered_cards],
    }


def ensure_user_and_columns(db: Session, username: str) -> User:
    user = db.scalar(select(User).where(User.username == username))
    created = False
    if user is None:
        user = User(id=str(uuid4()), username=username)
        db.add(user)
        db.flush()
        created = True

    existing_columns = {
        column.column_key
        for column in db.scalars(
            select(KanbanColumn).where(KanbanColumn.user_id == user.id)
        ).all()
    }
    for key, name, order in DEFAULT_COLUMNS:
        if key in existing_columns:
            continue
        db.add(
            KanbanColumn(
                id=str(uuid4()),
                user_id=user.id,
                column_key=key,
                column_name=name,
                column_order=order,
            )
        )
        created = True

    if created:
        db.commit()
        db.refresh(user)
    return user


def get_column_for_user(db: Session, user_id: str, column_key: str) -> KanbanColumn | None:
    return db.scalar(
        select(KanbanColumn).where(
            KanbanColumn.user_id == user_id, KanbanColumn.column_key == column_key
        )
    )


def get_card_for_user(db: Session, user_id: str, card_id: str) -> KanbanCard | None:
    return db.scalar(
        select(KanbanCard)
        .join(KanbanColumn, KanbanCard.column_id == KanbanColumn.id)
        .where(KanbanCard.id == card_id, KanbanColumn.user_id == user_id)
    )


def create_app(database_url: str | None = None, static_dir: Path | None = None) -> FastAPI:
    engine = create_db_engine(database_url or DEFAULT_DATABASE_URL)
    session_local = sessionmaker(bind=engine, autoflush=False, autocommit=False, future=True)

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        Base.metadata.create_all(bind=_app.state.engine)
        yield

    app = FastAPI(title="Project Management API", lifespan=lifespan)
    app.state.engine = engine
    app.state.session_local = session_local

    def get_db() -> Session:
        db = app.state.session_local()
        try:
            yield db
        finally:
            db.close()

    @app.middleware("http")
    async def add_user_context(request: Request, call_next):
        username = request.headers.get("x-user") or request.cookies.get("pm_user") or "user"
        username = username.strip() or "user"
        request.state.username = username
        response = await call_next(request)
        response.set_cookie("pm_user", username, samesite="lax")
        return response

    def get_current_user(request: Request, db: Session = Depends(get_db)) -> User:
        return ensure_user_and_columns(db, request.state.username)

    @app.get("/api/health")
    async def health():
        return JSONResponse({"status": "ok"})

    @app.post("/api/echo")
    async def echo(data: dict):
        return JSONResponse(data)

    @app.get("/api/kanban")
    def get_kanban(
        db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
    ):
        columns = db.scalars(
            select(KanbanColumn)
            .options(selectinload(KanbanColumn.cards))
            .where(KanbanColumn.user_id == current_user.id)
            .order_by(KanbanColumn.column_order)
        ).all()
        return {
            "user": {"id": current_user.id, "username": current_user.username},
            "columns": [serialize_column(column) for column in columns],
        }

    @app.post("/api/kanban/columns/{column_id}/cards")
    def create_card(
        column_id: str,
        payload: CreateCardRequest,
        db: Session = Depends(get_db),
        current_user: User = Depends(get_current_user),
    ):
        column = get_column_for_user(db, current_user.id, column_id)
        if column is None:
            raise HTTPException(status_code=404, detail="Column not found")

        title = payload.title.strip()
        if not title:
            raise HTTPException(status_code=400, detail="Card title cannot be empty")

        details = payload.details.strip()
        next_order = db.scalar(
            select(func.coalesce(func.max(KanbanCard.card_order) + 1, 0)).where(
                KanbanCard.column_id == column.id
            )
        )
        card = KanbanCard(
            id=str(uuid4()),
            column_id=column.id,
            title=title,
            details=details,
            card_order=next_order or 0,
        )
        db.add(card)
        db.commit()
        db.refresh(card)
        return {"columnId": column_id, "card": serialize_card(card)}

    @app.patch("/api/kanban/cards/{card_id}")
    def update_card(
        card_id: str,
        payload: UpdateCardRequest,
        db: Session = Depends(get_db),
        current_user: User = Depends(get_current_user),
    ):
        card = get_card_for_user(db, current_user.id, card_id)
        if card is None:
            raise HTTPException(status_code=404, detail="Card not found")

        if payload.title is None and payload.details is None:
            raise HTTPException(status_code=400, detail="No fields provided to update")

        if payload.title is not None:
            title = payload.title.strip()
            if not title:
                raise HTTPException(status_code=400, detail="Card title cannot be empty")
            card.title = title
        if payload.details is not None:
            card.details = payload.details.strip()

        db.commit()
        db.refresh(card)
        return {"card": serialize_card(card)}

    @app.delete("/api/kanban/cards/{card_id}")
    def delete_card(
        card_id: str,
        db: Session = Depends(get_db),
        current_user: User = Depends(get_current_user),
    ):
        card = get_card_for_user(db, current_user.id, card_id)
        if card is None:
            raise HTTPException(status_code=404, detail="Card not found")

        db.delete(card)
        db.commit()
        return {"deleted": True, "cardId": card_id}

    @app.patch("/api/kanban/columns/{column_id}")
    def rename_column(
        column_id: str,
        payload: RenameColumnRequest,
        db: Session = Depends(get_db),
        current_user: User = Depends(get_current_user),
    ):
        column = get_column_for_user(db, current_user.id, column_id)
        if column is None:
            raise HTTPException(status_code=404, detail="Column not found")

        new_name = payload.newName.strip()
        if not new_name:
            raise HTTPException(status_code=400, detail="Column name cannot be empty")

        column.column_name = new_name
        db.commit()
        db.refresh(column)
        return {"column": {"id": column.column_key, "name": column.column_name}}

    @app.patch("/api/kanban/cards/{card_id}/move")
    def move_card(
        card_id: str,
        payload: MoveCardRequest,
        db: Session = Depends(get_db),
        current_user: User = Depends(get_current_user),
    ):
        card = get_card_for_user(db, current_user.id, card_id)
        if card is None:
            raise HTTPException(status_code=404, detail="Card not found")

        target_column = get_column_for_user(db, current_user.id, payload.toColumnId)
        if target_column is None:
            raise HTTPException(status_code=404, detail="Target column not found")

        source_column_id = card.column_id
        source_cards = db.scalars(
            select(KanbanCard)
            .where(KanbanCard.column_id == source_column_id)
            .order_by(KanbanCard.card_order, KanbanCard.id)
        ).all()

        if source_column_id == target_column.id:
            reordered_cards = [item for item in source_cards if item.id != card.id]
            to_index = clamp(payload.toIndex, 0, len(reordered_cards))
            reordered_cards.insert(to_index, card)
            for index, item in enumerate(reordered_cards):
                item.card_order = index
            db.commit()
            return {"cardId": card.id, "toColumnId": payload.toColumnId, "toIndex": to_index}

        target_cards = db.scalars(
            select(KanbanCard)
            .where(KanbanCard.column_id == target_column.id)
            .order_by(KanbanCard.card_order, KanbanCard.id)
        ).all()

        new_source_cards = [item for item in source_cards if item.id != card.id]
        to_index = clamp(payload.toIndex, 0, len(target_cards))
        card.column_id = target_column.id
        target_cards.insert(to_index, card)

        for index, item in enumerate(new_source_cards):
            item.card_order = index
        for index, item in enumerate(target_cards):
            item.card_order = index

        db.commit()
        return {"cardId": card.id, "toColumnId": payload.toColumnId, "toIndex": to_index}

    resolved_static_dir = static_dir if static_dir is not None else Path(__file__).parent / "static"
    if resolved_static_dir.exists():
        if (resolved_static_dir / "_next").exists():
            app.mount("/_next", StaticFiles(directory=resolved_static_dir / "_next"), name="next")

        @app.get("/{full_path:path}")
        async def serve_spa(full_path: str):
            if full_path.startswith("api/"):
                return JSONResponse({"detail": "Not Found"}, status_code=404)

            index_path = resolved_static_dir / "index.html"
            if full_path:
                requested_path = (resolved_static_dir / full_path).resolve()
                static_root = resolved_static_dir.resolve()
                if static_root in requested_path.parents and requested_path.is_file():
                    return FileResponse(requested_path)

            if index_path.exists():
                return FileResponse(index_path)
            return JSONResponse({"detail": "Not Found"}, status_code=404)

    return app


app = create_app()


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=8000)
