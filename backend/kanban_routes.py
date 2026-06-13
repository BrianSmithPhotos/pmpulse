from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from deps import get_current_user, get_db
from kanban_service import (
    clamp,
    get_card_for_user,
    get_column_for_user,
    get_next_card_order,
    serialize_card,
    serialize_column,
)
from models import KanbanCard, KanbanColumn, User
from schemas import CreateCardRequest, MoveCardRequest, RenameColumnRequest, UpdateCardRequest

router = APIRouter(prefix="/api/kanban", tags=["kanban"])


@router.get("")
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


@router.post("/columns/{column_id}/cards")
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

    card = KanbanCard(
        id=str(uuid4()),
        column_id=column.id,
        title=title,
        details=payload.details.strip(),
        card_order=get_next_card_order(db, column.id),
    )
    db.add(card)
    db.commit()
    db.refresh(card)
    return {"columnId": column_id, "card": serialize_card(card)}


@router.patch("/cards/{card_id}")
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


@router.delete("/cards/{card_id}")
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


@router.patch("/columns/{column_id}")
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


@router.patch("/cards/{card_id}/move")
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
