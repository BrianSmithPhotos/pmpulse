import json
import logging
from datetime import timedelta
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from ai_handler import (
    AIHandlerError,
    assistant_response_claims_board_changes,
    apply_kanban_updates,
    generate_structured_chat_response,
    load_kanban_state_for_user,
    now_utc_naive,
    user_message_requests_kanban_updates,
)
from deps import get_current_user, get_db
from models import Conversation, ConversationMessage, User
from openrouter import (
    DEFAULT_OPENROUTER_MODEL,
    OpenRouterClient,
    OpenRouterError,
    create_openrouter_client_from_env,
)
from schemas import ChatRequest

router = APIRouter(prefix="/api", tags=["chat"])
logger = logging.getLogger("uvicorn.error")


def get_openrouter_client() -> OpenRouterClient:
    try:
        return create_openrouter_client_from_env()
    except OpenRouterError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc


@router.post("/chat")
async def chat(
    payload: ChatRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    client: OpenRouterClient = Depends(get_openrouter_client),
):
    user_message = payload.user_message.strip()
    if not user_message:
        raise HTTPException(status_code=400, detail="user_message cannot be empty.")

    try:
        conversation = _get_or_create_conversation(db, current_user)
        history = _load_conversation_history(db, conversation.id)
        kanban_state = load_kanban_state_for_user(db, current_user.id)
        ai_result = await generate_structured_chat_response(
            client=client,
            kanban_state=kanban_state,
            conversation_history=history,
            user_message=user_message,
        )
        total_tokens = int(ai_result.get("total_tokens", 0))
        parsed = ai_result["parsed"]
        requested_updates = user_message_requests_kanban_updates(user_message)
        if requested_updates and not parsed.kanban_updates:
            logger.warning(
                "chat.missing_updates_first_pass user=%s message=%s response=%s",
                current_user.username,
                user_message[:200],
                parsed.user_response[:200],
            )
            retry_result = await generate_structured_chat_response(
                client=client,
                kanban_state=kanban_state,
                conversation_history=history,
                user_message=user_message,
                require_mutation_updates=True,
            )
            ai_result = retry_result
            total_tokens += int(retry_result.get("total_tokens", 0))
            parsed = retry_result["parsed"]

        if requested_updates and not parsed.kanban_updates and assistant_response_claims_board_changes(
            parsed.user_response
        ):
            logger.warning(
                "chat.claimed_change_without_updates user=%s message=%s response=%s",
                current_user.username,
                user_message[:200],
                parsed.user_response[:200],
            )
            raise AIHandlerError(
                "AI claimed board changes but returned no kanban_updates."
            )

        applied_updates = apply_kanban_updates(db, current_user, parsed.kanban_updates)

        user_created_at = now_utc_naive()
        assistant_created_at = user_created_at + timedelta(microseconds=1)

        db.add(
            ConversationMessage(
                id=str(uuid4()),
                conversation_id=conversation.id,
                role="user",
                content=user_message,
                structured_output=None,
                created_at=user_created_at,
            )
        )
        db.add(
            ConversationMessage(
                id=str(uuid4()),
                conversation_id=conversation.id,
                role="assistant",
                content=parsed.user_response,
                structured_output=json.dumps(
                    parsed.model_dump(), separators=(",", ":"), ensure_ascii=True
                ),
                created_at=assistant_created_at,
            )
        )

        conversation.ai_model = str(ai_result.get("model") or DEFAULT_OPENROUTER_MODEL)
        conversation.tokens_used += total_tokens
        conversation.updated_at = now_utc_naive()

        db.commit()
        return {"ai_response": parsed.user_response, "kanban_updates": applied_updates}
    except OpenRouterError as exc:
        db.rollback()
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
    except AIHandlerError as exc:
        db.rollback()
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc


@router.get("/chat/history")
def get_chat_history(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    conversation = _get_latest_conversation(db, current_user)
    if conversation is None:
        return {"messages": []}

    messages = db.scalars(
        select(ConversationMessage)
        .where(ConversationMessage.conversation_id == conversation.id)
        .order_by(ConversationMessage.created_at, ConversationMessage.id)
    ).all()
    return {
        "messages": [
            {
                "id": message.id,
                "role": message.role,
                "content": message.content,
                "createdAt": message.created_at.isoformat()
                if message.created_at is not None
                else None,
            }
            for message in messages
        ]
    }


@router.delete("/chat/history")
def clear_chat_history(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    conversations = db.scalars(
        select(Conversation).where(Conversation.user_id == current_user.id)
    ).all()
    for conversation in conversations:
        db.delete(conversation)
    db.commit()
    return {"cleared": True}


def _get_or_create_conversation(db: Session, user: User) -> Conversation:
    conversation = _get_latest_conversation(db, user)
    if conversation is not None:
        return conversation

    conversation = Conversation(
        id=str(uuid4()),
        user_id=user.id,
        ai_model=DEFAULT_OPENROUTER_MODEL,
        tokens_used=0,
    )
    db.add(conversation)
    db.flush()
    return conversation


def _load_conversation_history(db: Session, conversation_id: str) -> list[dict[str, str]]:
    messages = db.scalars(
        select(ConversationMessage)
        .where(ConversationMessage.conversation_id == conversation_id)
        .order_by(ConversationMessage.created_at, ConversationMessage.id)
    ).all()
    return [{"role": message.role, "content": message.content} for message in messages]


def _get_latest_conversation(db: Session, user: User) -> Conversation | None:
    return db.scalar(
        select(Conversation)
        .where(Conversation.user_id == user.id)
        .order_by(Conversation.updated_at.desc(), Conversation.created_at.desc())
    )
