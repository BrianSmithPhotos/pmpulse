import json
from datetime import UTC, datetime
from typing import Any, Literal
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field, ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from kanban_service import (
    clamp,
    get_card_for_user,
    get_column_for_user,
    get_next_card_order,
    serialize_column,
)
from models import KanbanCard, KanbanColumn, User
from openrouter import OpenRouterClient

SUPPORTED_ACTIONS = (
    "create_card",
    "edit_card",
    "delete_card",
    "move_card",
    "rename_column",
)

SYSTEM_INSTRUCTIONS = """
You are a project management assistant for a Kanban board.
Return ONLY strict JSON that matches the schema.

Required top-level fields:
- user_response: non-empty string
- kanban_updates: array

Action rules:
- create_card: target.columnId and data.title are required; data.details optional
- edit_card: target.cardId required; at least one of data.title or data.details required
- delete_card: target.cardId required
- move_card: target.cardId and data.toColumnId required; data.toIndex optional
- rename_column: target.columnId and data.newName required

If you cannot satisfy all required fields for an action, do NOT include that action.

Column IDs are: backlog, todo, doing, review, done.
Do not invent other column IDs.
If the user explicitly asks to create, edit, delete, move, or rename cards/columns,
you MUST include matching kanban_updates.

Return no markdown, no prose outside JSON.
""".strip()


class AIHandlerError(Exception):
    def __init__(self, message: str, status_code: int = 502):
        super().__init__(message)
        self.status_code = status_code


class AIUpdateTarget(BaseModel):
    model_config = ConfigDict(extra="forbid")

    columnId: str | None = None
    cardId: str | None = None


class AIUpdateData(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str | None = None
    details: str | None = None
    toColumnId: str | None = None
    toIndex: int | None = None
    newName: str | None = None


class AIKanbanUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    action: Literal[
        "create_card", "edit_card", "delete_card", "move_card", "rename_column"
    ]
    target: AIUpdateTarget = Field(default_factory=AIUpdateTarget)
    data: AIUpdateData = Field(default_factory=AIUpdateData)


class AIChatStructuredOutput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    user_response: str = Field(min_length=1)
    kanban_updates: list[AIKanbanUpdate] = Field(default_factory=list)


def get_structured_output_schema() -> dict[str, Any]:
    return AIChatStructuredOutput.model_json_schema()


def parse_structured_ai_output(raw_text: str) -> AIChatStructuredOutput:
    text = raw_text.strip()
    if not text:
        raise AIHandlerError("AI returned an empty response.")

    candidate = _parse_json_text(text)
    if candidate is None:
        extracted = _extract_json_object(text)
        if extracted is None:
            raise AIHandlerError("AI returned malformed JSON output.")
        candidate = _parse_json_text(extracted)

    if candidate is None:
        raise AIHandlerError("AI returned malformed JSON output.")

    try:
        parsed = AIChatStructuredOutput.model_validate(candidate)
    except ValidationError as exc:
        raise AIHandlerError(f"AI output failed schema validation: {exc}") from exc

    if not parsed.user_response.strip():
        raise AIHandlerError("AI returned an empty user_response.")

    return parsed


def build_ai_messages(
    kanban_state: list[dict[str, Any]],
    conversation_history: list[dict[str, str]],
    user_message: str,
) -> list[dict[str, str]]:
    history_messages = [
        {"role": item["role"], "content": item["content"]}
        for item in conversation_history
        if item.get("role") in ("user", "assistant") and item.get("content")
    ]
    trimmed_history = history_messages[-20:]

    return [
        {"role": "system", "content": SYSTEM_INSTRUCTIONS},
        {
            "role": "system",
            "content": "Current kanban board JSON:\n"
            + json.dumps(kanban_state, separators=(",", ":"), ensure_ascii=True),
        },
        *trimmed_history,
        {"role": "user", "content": user_message.strip()},
    ]


async def generate_structured_chat_response(
    client: OpenRouterClient,
    kanban_state: list[dict[str, Any]],
    conversation_history: list[dict[str, str]],
    user_message: str,
) -> dict[str, Any]:
    messages = build_ai_messages(kanban_state, conversation_history, user_message)
    response = await client.chat(
        messages=messages,
        response_format={
            "type": "json_schema",
            "json_schema": {
                "name": "kanban_chat_output",
                "strict": True,
                "schema": get_structured_output_schema(),
            },
        },
        temperature=0,
    )
    parsed = parse_structured_ai_output(response["response"])
    raw = response.get("raw") if isinstance(response, dict) else None
    usage = raw.get("usage") if isinstance(raw, dict) else None
    total_tokens = usage.get("total_tokens") if isinstance(usage, dict) else 0
    if not isinstance(total_tokens, int) or total_tokens < 0:
        total_tokens = 0

    return {
        "parsed": parsed,
        "model": response.get("model"),
        "raw": raw,
        "total_tokens": total_tokens,
    }


def load_kanban_state_for_user(db: Session, user_id: str) -> list[dict[str, Any]]:
    columns = db.scalars(
        select(KanbanColumn)
        .options(selectinload(KanbanColumn.cards))
        .where(KanbanColumn.user_id == user_id)
        .order_by(KanbanColumn.column_order)
    ).all()
    return [serialize_column(column) for column in columns]


def apply_kanban_updates(
    db: Session,
    user: User,
    updates: list[AIKanbanUpdate],
) -> list[dict[str, Any]]:
    applied_updates: list[dict[str, Any]] = []
    for update in updates:
        action = update.action
        if action not in SUPPORTED_ACTIONS:
            raise AIHandlerError(f"Unsupported AI action '{action}'.")

        if action == "create_card":
            column_key = _required_text(update.target.columnId, "target.columnId")
            column = get_column_for_user(db, user.id, column_key)
            if column is None:
                raise AIHandlerError(f"Column '{column_key}' does not exist for this user.")
            title = _required_text(update.data.title, "data.title")
            details = (update.data.details or "").strip()
            card = KanbanCard(
                id=str(uuid4()),
                column_id=column.id,
                title=title,
                details=details,
                card_order=get_next_card_order(db, column.id),
            )
            db.add(card)
            db.flush()
            applied_updates.append(
                {
                    "action": action,
                    "target": {"columnId": column_key, "cardId": card.id},
                    "data": {"title": title, "details": details},
                }
            )
            continue

        if action == "edit_card":
            card_id = _required_text(update.target.cardId, "target.cardId")
            card = get_card_for_user(db, user.id, card_id)
            if card is None:
                raise AIHandlerError(f"Card '{card_id}' does not exist for this user.")

            changed = False
            next_title = update.data.title
            if next_title is not None:
                cleaned_title = next_title.strip()
                if not cleaned_title:
                    raise AIHandlerError("Edited card title cannot be empty.")
                card.title = cleaned_title
                changed = True

            next_details = update.data.details
            if next_details is not None:
                card.details = next_details.strip()
                changed = True

            if not changed:
                raise AIHandlerError("edit_card must include data.title or data.details.")

            applied_updates.append(
                {
                    "action": action,
                    "target": {"cardId": card.id},
                    "data": {"title": card.title, "details": card.details},
                }
            )
            continue

        if action == "delete_card":
            card_id = _required_text(update.target.cardId, "target.cardId")
            card = get_card_for_user(db, user.id, card_id)
            if card is None:
                raise AIHandlerError(f"Card '{card_id}' does not exist for this user.")
            db.delete(card)
            applied_updates.append({"action": action, "target": {"cardId": card_id}, "data": {}})
            continue

        if action == "rename_column":
            column_key = _required_text(update.target.columnId, "target.columnId")
            column = get_column_for_user(db, user.id, column_key)
            if column is None:
                raise AIHandlerError(f"Column '{column_key}' does not exist for this user.")
            new_name = _required_text(update.data.newName, "data.newName")
            column.column_name = new_name
            applied_updates.append(
                {
                    "action": action,
                    "target": {"columnId": column_key},
                    "data": {"newName": new_name},
                }
            )
            continue

        if action == "move_card":
            card_id = _required_text(update.target.cardId, "target.cardId")
            to_column_key = _required_text(update.data.toColumnId, "data.toColumnId")
            to_column = get_column_for_user(db, user.id, to_column_key)
            if to_column is None:
                raise AIHandlerError(f"Column '{to_column_key}' does not exist for this user.")
            card = get_card_for_user(db, user.id, card_id)
            if card is None:
                raise AIHandlerError(f"Card '{card_id}' does not exist for this user.")

            source_column_id = card.column_id
            source_cards = db.scalars(
                select(KanbanCard)
                .where(KanbanCard.column_id == source_column_id)
                .order_by(KanbanCard.card_order, KanbanCard.id)
            ).all()

            if source_column_id == to_column.id:
                reordered_cards = [item for item in source_cards if item.id != card.id]
                requested_index = (
                    update.data.toIndex
                    if update.data.toIndex is not None
                    else len(reordered_cards)
                )
                to_index = clamp(requested_index, 0, len(reordered_cards))
                reordered_cards.insert(to_index, card)
                for index, item in enumerate(reordered_cards):
                    item.card_order = index
                applied_updates.append(
                    {
                        "action": action,
                        "target": {"cardId": card.id},
                        "data": {"toColumnId": to_column_key, "toIndex": to_index},
                    }
                )
                continue

            target_cards = db.scalars(
                select(KanbanCard)
                .where(KanbanCard.column_id == to_column.id)
                .order_by(KanbanCard.card_order, KanbanCard.id)
            ).all()
            requested_index = (
                update.data.toIndex if update.data.toIndex is not None else len(target_cards)
            )
            to_index = clamp(requested_index, 0, len(target_cards))

            new_source_cards = [item for item in source_cards if item.id != card.id]
            card.column_id = to_column.id
            target_cards.insert(to_index, card)

            for index, item in enumerate(new_source_cards):
                item.card_order = index
            for index, item in enumerate(target_cards):
                item.card_order = index

            applied_updates.append(
                {
                    "action": action,
                    "target": {"cardId": card.id},
                    "data": {"toColumnId": to_column_key, "toIndex": to_index},
                }
            )
            continue

    return applied_updates


def now_utc_naive() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


def _required_text(value: str | None, field_name: str) -> str:
    if value is None:
        raise AIHandlerError(f"Missing required field '{field_name}'.")
    cleaned = value.strip()
    if not cleaned:
        raise AIHandlerError(f"Field '{field_name}' cannot be empty.")
    return cleaned


def _parse_json_text(text: str) -> Any | None:
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        return None


def _extract_json_object(text: str) -> str | None:
    start = text.find("{")
    end = text.rfind("}")
    if start < 0 or end < 0 or end <= start:
        return None
    return text[start : end + 1]
