# Project Management MVP Tutorial

This tutorial is a guided walkthrough of the app in this repository. It is written for beginners and focuses on understanding how the system works end-to-end.

## 1. What You Built

You built a local, single-container project management app with:

- A login screen (`user` / `password`)
- A Kanban board with 5 fixed columns
- Card create/edit/delete/move support
- Column rename support
- An AI chat sidebar that can update cards on your board
- Persistent storage with SQLite
- Backend + frontend packaged together for local Docker use

## 2. Technology Summary

### Core stack

- Frontend: Next.js + React + TypeScript
- Drag and drop: `@dnd-kit`
- Backend: FastAPI + SQLAlchemy
- Database: SQLite
- AI provider: OpenRouter
- Default model: `openai/gpt-4.1-mini` (can override in `.env`)
- Container runtime: Docker + docker-compose

### Why this stack is good for an MVP

- Fast iteration speed
- Simple local setup
- Strong Python API ecosystem
- Easy static frontend serving from backend
- Low operational complexity

## 3. High-Level Architecture

```text
Browser
  |
  | HTTP requests
  v
FastAPI (backend/main.py)
  |- /api/kanban         (board CRUD)
  |- /api/chat           (AI chat + structured updates)
  |- /api/ai/test        (OpenRouter connectivity test)
  |- serves frontend static files at /
  |
  +--> SQLite (users, columns, cards, conversations, messages)
  |
  +--> OpenRouter (LLM calls)
```

## 4. Run the App (Beginner Friendly)

### Prerequisites

- Docker Desktop
- Node.js + npm (for frontend build step in scripts)
- Python is not required to run via Docker, but used for local tests

### Environment file

Create a project-root `.env`:

```bash
OPENROUTER_API_KEY="sk-or-..."
# Optional override:
# OPENROUTER_MODEL="openai/gpt-4.1"
```

### Start commands

Mac/Linux:

```bash
bash scripts/start.sh
```

Windows:

```bat
scripts\start.bat
```

### Useful startup flags

- `--clean`: rebuild frontend export from scratch
- `--dummydata`: seed ~13 cards on demo user board (idempotent)

Examples:

```bash
bash scripts/start.sh --clean --dummydata
```

```bat
scripts\start.bat --clean --dummydata
```

### Stop

```bash
bash scripts/stop.sh
```

or:

```bat
scripts\stop.bat
```

## 5. User-Level Feature Walkthrough

1. Open `http://localhost:8000`
2. Log in with:
   - Username: `user`
   - Password: `password`
3. Try board actions:
   - Add a card
   - Edit a card
   - Delete a card
   - Drag cards between columns
   - Rename a column
4. Open the chat sidebar and ask:
   - "Create a card called Release checklist in To Do"
   - "Move Release checklist to Done"
5. Refresh the page and confirm state persists

## 6. Backend Code Review (Detailed)

## `backend/main.py`: app wiring and startup

This file creates the FastAPI app, middleware, router inclusion, startup logic, and static file serving.

Key idea: one process serves API and frontend.

```python
@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=app.state.engine)
    if _env_flag_enabled("DUMMY_DATA"):
        db = app.state.session_local()
        try:
            seed_dummy_cards_for_user(db, username="user")
        finally:
            db.close()
    yield
```

What this does:

- Ensures DB tables exist on startup
- Optionally seeds demo cards when `DUMMY_DATA=1`

The middleware also sets user context:

```python
@app.middleware("http")
async def add_user_context(request: Request, call_next):
    username = request.headers.get("x-user") or request.cookies.get("pm_user") or "user"
    request.state.username = username.strip() or "user"
    response = await call_next(request)
    response.set_cookie("pm_user", request.state.username, samesite="lax")
    return response
```

## `backend/models.py`: database schema in code

Important tables:

- `users`
- `kanban_columns`
- `kanban_cards`
- `conversations`
- `conversation_messages`

You enforce meaningful constraints, for example:

```python
__table_args__ = (
    CheckConstraint("column_order >= 0", name="ck_kanban_columns_order_non_negative"),
    UniqueConstraint("user_id", "column_key", name="uq_columns_user_key"),
    UniqueConstraint("user_id", "column_order", name="uq_columns_user_order"),
)
```

This prevents duplicate column keys per user and invalid ordering.

## `backend/deps.py`: dependency injection

Two central dependencies:

- `get_db`: opens/closes SQLAlchemy session per request
- `get_current_user`: uses request username and ensures user + default columns exist

```python
def get_current_user(request: Request, db: Session = Depends(get_db)) -> User:
    username = getattr(request.state, "username", "user")
    return ensure_user_and_columns(db, username)
```

## `backend/kanban_service.py`: board logic helpers

This is where board seeding and utility logic lives.

Default board columns:

```python
DEFAULT_COLUMNS = [
    ("backlog", "Backlog", 0),
    ("todo", "To Do", 1),
    ("doing", "In Progress", 2),
    ("review", "Review", 3),
    ("done", "Done", 4),
]
```

Dummy-data seed (new):

```python
def seed_dummy_cards_for_user(db: Session, username: str = "user") -> bool:
    user = ensure_user_and_columns(db, username)
    existing_cards = db.scalar(
        select(func.count(KanbanCard.id))
        .join(KanbanColumn, KanbanCard.column_id == KanbanColumn.id)
        .where(KanbanColumn.user_id == user.id)
    )
    if (existing_cards or 0) > 0:
        return False
    ...
    db.commit()
    return True
```

This is idempotent: no duplicate dummy cards if board already has cards.

## `backend/kanban_routes.py`: REST API for board actions

Endpoints:

- `GET /api/kanban`
- `POST /api/kanban/columns/{column_id}/cards`
- `PATCH /api/kanban/cards/{card_id}`
- `DELETE /api/kanban/cards/{card_id}`
- `PATCH /api/kanban/columns/{column_id}`
- `PATCH /api/kanban/cards/{card_id}/move`

Move logic supports in-column reorder and cross-column moves:

```python
to_index = clamp(payload.toIndex, 0, len(target_cards))
card.column_id = target_column.id
target_cards.insert(to_index, card)
```

## `backend/openrouter.py`: AI client + resilience

This file handles:

- API key/model loading from env
- request execution
- response parsing
- robust fallback behavior for provider 400s

Default model:

```python
DEFAULT_OPENROUTER_MODEL = "openai/gpt-4.1-mini"
```

Fallback sequence for `400`:

1. Original request
2. Retry without provider constraints
3. Retry without `response_format`

```python
attempts = _build_fallback_attempts(payload)
for candidate in attempts:
    response = await self._post_chat_completion(...)
    if response.status_code != 400:
        return response
```

## `backend/ai_handler.py`: structured output orchestration

This file is the "AI brain adapter." It:

- Builds AI prompt/messages with board context + history
- Defines schema via Pydantic
- Parses/sanitizes malformed JSON
- Applies validated updates to DB objects

Schema contract:

```python
class AIChatStructuredOutput(BaseModel):
    user_response: str = Field(min_length=1)
    kanban_updates: list[AIKanbanUpdate] = Field(default_factory=list)
```

Robust parser behavior:

- tries direct JSON parse
- tries fenced/embedded JSON extraction
- sanitizes common formatting issues
- validates against schema

## `backend/chat_routes.py`: AI chat API + persistence

`POST /api/chat` flow:

1. Load latest conversation + board state
2. Ask AI for structured response
3. If mutation intent but no updates, retry with stricter mutation instruction
4. Apply updates
5. Save user + assistant messages
6. Return AI text + applied updates

Core guard:

```python
if requested_updates and not parsed.kanban_updates and assistant_response_claims_board_changes(
    parsed.user_response
):
    raise AIHandlerError("AI claimed board changes but returned no kanban_updates.")
```

This prevents "AI says it changed board but nothing changed" inconsistencies.

## 7. Frontend Code Review (Detailed)

## `frontend/src/app/page.tsx`

Routes everything through session state:

- no user -> `LoginPage`
- logged in user -> `KanbanBoard`

## `frontend/src/components/SessionContext.tsx`

Simple demo auth:

- valid credentials are hardcoded
- session stored in `sessionStorage`
- provides `login` and `logout` actions

## `frontend/src/components/LoginPage.tsx`

Beginner-friendly form behavior:

- validates empty fields
- shows inline error messages
- calls `onLogin(username, password)`

## `frontend/src/lib/api.ts`

Single place for HTTP calls and error handling.

Highlights:

- central `apiRequest<T>()`
- retries for transient 5xx when configured
- abort timeout support (chat uses 45s)
- consistent `ApiError` object

```ts
export async function sendChatMessage(username: string, userMessage: string) {
  return apiRequest<ChatResponse>("/api/chat", {
    method: "POST",
    username,
    body: { user_message: userMessage },
    timeoutMs: 45000,
  });
}
```

## `frontend/src/components/KanbanBoard.tsx`

This is the largest UI file and coordinates:

- initial board load (`fetchKanban`)
- optimistic create/edit/delete
- drag/drop with `@dnd-kit`
- rollback on API failure
- applying AI updates in real time

Example optimistic create:

```ts
setColumns((previous) => addCardToColumn(previous, columnId, optimisticCard));
try {
  const response = await createCard(currentUsername, columnId, { title, details });
  setColumns((previous) => replaceCard(previous, tempId, response.card));
} catch (error) {
  setColumns((previous) => removeCardById(previous, tempId));
}
```

## `frontend/src/components/ChatSidebar.tsx`

Handles the chat UI lifecycle:

- loads persisted chat history on mount
- optimistic user message append
- assistant response append
- applies returned board updates
- retry button for failed messages
- clear chat history

```ts
if (response.kanban_updates.length > 0) {
  onApplyKanbanUpdates(response.kanban_updates);
}
```

## `frontend/src/lib/chat.ts`

Pure board-transform helper for AI updates. Keeps update application deterministic and testable.

Supported actions:

- `create_card`
- `edit_card`
- `delete_card`
- `move_card`
- `rename_column`

## 8. Example End-to-End Request Flow

User asks:

> "Move card abc to Done"

Flow:

1. Frontend `ChatSidebar` calls `POST /api/chat`
2. Backend builds AI message set with board + conversation context
3. OpenRouter returns structured response
4. `ai_handler.apply_kanban_updates` mutates DB
5. Backend returns:
   - `ai_response`
   - `kanban_updates`
6. Frontend applies `kanban_updates` immediately to local state
7. Chat + board both reflect result without page refresh

## 9. Testing Strategy

### Backend

- Unit/integration tests in `backend/tests`
- Covers:
  - DB creation and default column seeding
  - user isolation
  - chat structured output parsing
  - malformed output recovery
  - OpenRouter fallback behavior
  - dummy-data seeding and idempotency

Run:

```bash
cd backend
UV_CACHE_DIR=/tmp/uv-cache uv run --with-requirements requirements.txt python -m pytest tests -q
```

### Frontend

- Unit tests with Vitest
- E2E tests with Playwright
- Mocked API and real-backend integration coverage

Run:

```bash
cd frontend
npm test
npm run test:e2e
npm run test:e2e:real
```

## 10. Practical Troubleshooting Notes

- If frontend looks stale, start with:
  - `--clean`
- If you want demo board content, add:
  - `--dummydata`
- If AI behavior changes unexpectedly:
  - verify `.env` model settings
  - inspect backend OpenRouter logs
  - check chat history endpoint and structured outputs in DB

## 11. Self-Review: 5 Improvement Suggestions

1. Split `KanbanBoard.tsx` into smaller components and hooks. It currently mixes presentation, DnD logic, optimistic state logic, and API coordination in one large file.
2. Add migration tooling (Alembic) instead of relying only on `Base.metadata.create_all()`. This will make schema evolution safer as features grow.
3. Add stricter auth/session handling on the backend. Current auth is intentionally MVP-simple and should move to real user auth before production use.
4. Improve observability with structured logs and request IDs for chat/AI flows. This would speed up debugging when provider/model behavior is inconsistent.
5. Add a background job/retry queue for AI operations if future workloads increase. Right now all chat operations are request-response synchronous.

