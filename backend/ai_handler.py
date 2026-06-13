import json
import re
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

COLUMN_KEY_ALIASES = {
    "backlog": "backlog",
    "to do": "todo",
    "todo": "todo",
    "in progress": "doing",
    "doing": "doing",
    "review": "review",
    "done": "done",
}

MUTATION_INTENT_VERB_PATTERN = re.compile(
    r"\b(create|add|insert|edit|update|rename|move|delete|remove|reorder)\b",
    flags=re.IGNORECASE,
)

MUTATION_TARGET_PATTERN = re.compile(
    r"\b(card|cards|column|columns|board|backlog|todo|to do|doing|in progress|review|done)\b",
    flags=re.IGNORECASE,
)

CHANGE_CLAIM_VERB_PATTERN = re.compile(
    r"\b(created|added|inserted|edited|updated|renamed|moved|deleted|removed|reordered|applied)\b",
    flags=re.IGNORECASE,
)

NO_CHANGE_PATTERN = re.compile(
    r"\b(no changes?|did not|didn't|cannot|can't|unable|could not)\b",
    flags=re.IGNORECASE,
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

REPAIR_SYSTEM_INSTRUCTIONS = """
You repair malformed JSON for a Kanban assistant.
Return ONLY strict JSON that matches the required schema.
Do not include markdown or any extra text.
""".strip()

MUTATION_RETRY_SYSTEM_INSTRUCTIONS = """
The user requested board changes.
If the request is actionable, kanban_updates must include matching actions.
If required details are missing, user_response must ask a clarifying question
and kanban_updates must be an empty array.
Never claim a change was completed unless kanban_updates includes that change.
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

    last_validation_error: ValidationError | None = None
    for candidate_text in _iter_json_candidates(text):
        parsed_candidate = _parse_json_text(candidate_text)
        if parsed_candidate is None:
            sanitized = _sanitize_json_text(candidate_text)
            parsed_candidate = _parse_json_text(sanitized)
        if parsed_candidate is None:
            continue

        try:
            parsed = AIChatStructuredOutput.model_validate(parsed_candidate)
        except ValidationError as exc:
            last_validation_error = exc
            continue

        if not parsed.user_response.strip():
            raise AIHandlerError("AI returned an empty user_response.")

        return parsed

    if last_validation_error is not None:
        raise AIHandlerError(
            f"AI output failed schema validation: {last_validation_error}"
        ) from last_validation_error
    raise AIHandlerError("AI returned malformed JSON output.")


def build_ai_messages(
    kanban_state: list[dict[str, Any]],
    conversation_history: list[dict[str, str]],
    user_message: str,
    require_mutation_updates: bool = False,
) -> list[dict[str, str]]:
    history_messages = [
        {"role": item["role"], "content": item["content"]}
        for item in conversation_history
        if item.get("role") in ("user", "assistant") and item.get("content")
    ]
    trimmed_history = history_messages[-20:]

    messages = [
        {"role": "system", "content": SYSTEM_INSTRUCTIONS},
        {
            "role": "system",
            "content": "Current kanban board JSON:\n"
            + json.dumps(kanban_state, separators=(",", ":"), ensure_ascii=True),
        },
    ]
    if require_mutation_updates:
        messages.append({"role": "system", "content": MUTATION_RETRY_SYSTEM_INSTRUCTIONS})
    messages.extend(trimmed_history)
    messages.append({"role": "user", "content": user_message.strip()})
    return messages


async def generate_structured_chat_response(
    client: OpenRouterClient,
    kanban_state: list[dict[str, Any]],
    conversation_history: list[dict[str, str]],
    user_message: str,
    require_mutation_updates: bool = False,
) -> dict[str, Any]:
    response_format = {
        "type": "json_schema",
        "json_schema": {
            "name": "kanban_chat_output",
            "strict": True,
            "schema": get_structured_output_schema(),
        },
    }
    messages = build_ai_messages(
        kanban_state,
        conversation_history,
        user_message,
        require_mutation_updates=require_mutation_updates,
    )
    response = await client.chat(
        messages=messages,
        response_format=response_format,
        temperature=0,
    )
    raw = response.get("raw") if isinstance(response, dict) else None
    total_tokens = _extract_total_tokens(raw)

    try:
        parsed = parse_structured_ai_output(response["response"])
    except AIHandlerError:
        repaired = await client.chat(
            messages=_build_repair_messages(response.get("response", "")),
            response_format=response_format,
            temperature=0,
        )
        repaired_raw = repaired.get("raw") if isinstance(repaired, dict) else None
        total_tokens += _extract_total_tokens(repaired_raw)
        parsed = parse_structured_ai_output(repaired["response"])
        raw = {"initial": raw, "repair": repaired_raw}
        response = repaired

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
            column_key = _normalize_column_key(
                _required_text(update.target.columnId, "target.columnId")
            )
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
            column_key = _normalize_column_key(
                _required_text(update.target.columnId, "target.columnId")
            )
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
            to_column_key = _normalize_column_key(
                _required_text(update.data.toColumnId, "data.toColumnId")
            )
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


def user_message_requests_kanban_updates(user_message: str) -> bool:
    text = user_message.strip()
    if not text:
        return False
    return bool(
        MUTATION_INTENT_VERB_PATTERN.search(text)
        and MUTATION_TARGET_PATTERN.search(text)
    )


def assistant_response_claims_board_changes(assistant_response: str) -> bool:
    text = assistant_response.strip()
    if not text:
        return False
    if NO_CHANGE_PATTERN.search(text):
        return False
    return bool(
        CHANGE_CLAIM_VERB_PATTERN.search(text)
        and MUTATION_TARGET_PATTERN.search(text)
    )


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


def _extract_total_tokens(raw: Any) -> int:
    usage = raw.get("usage") if isinstance(raw, dict) else None
    total_tokens = usage.get("total_tokens") if isinstance(usage, dict) else 0
    if not isinstance(total_tokens, int) or total_tokens < 0:
        return 0
    return total_tokens


def _build_repair_messages(raw_text: str) -> list[dict[str, str]]:
    schema = json.dumps(get_structured_output_schema(), separators=(",", ":"))
    return [
        {"role": "system", "content": REPAIR_SYSTEM_INSTRUCTIONS},
        {
            "role": "user",
            "content": "Repair this output so it matches the schema exactly.\n"
            + "Schema:\n"
            + schema
            + "\nMalformed output:\n"
            + raw_text,
        },
    ]


def _iter_json_candidates(text: str) -> list[str]:
    candidates: list[str] = [text]

    fenced_matches = re.findall(r"```(?:json)?\s*([\s\S]*?)```", text, flags=re.IGNORECASE)
    candidates.extend(match.strip() for match in fenced_matches if match.strip())

    extracted = _extract_json_object(text)
    if extracted is not None:
        candidates.append(extracted)

    unique_candidates: list[str] = []
    seen: set[str] = set()
    for candidate in candidates:
        if candidate in seen:
            continue
        seen.add(candidate)
        unique_candidates.append(candidate)
    return unique_candidates


def _sanitize_json_text(text: str) -> str:
    sanitized = text.strip()
    sanitized = sanitized.replace("\ufeff", "")
    sanitized = sanitized.replace("“", '"').replace("”", '"')
    sanitized = sanitized.replace("’", "'")
    sanitized = re.sub(r",\s*([}\]])", r"\1", sanitized)
    return sanitized


def _normalize_column_key(value: str) -> str:
    normalized = " ".join(value.lower().strip().replace("-", " ").split())
    return COLUMN_KEY_ALIASES.get(normalized, normalized)
