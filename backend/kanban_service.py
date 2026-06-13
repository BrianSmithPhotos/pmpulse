from uuid import uuid4

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from models import KanbanCard, KanbanColumn, User

DEFAULT_COLUMNS = [
    ("backlog", "Backlog", 0),
    ("todo", "To Do", 1),
    ("doing", "In Progress", 2),
    ("review", "Review", 3),
    ("done", "Done", 4),
]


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


def get_next_card_order(db: Session, column_id: str) -> int:
    next_order = db.scalar(
        select(func.coalesce(func.max(KanbanCard.card_order) + 1, 0)).where(
            KanbanCard.column_id == column_id
        )
    )
    return next_order or 0
