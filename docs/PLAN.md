# Project Management MVP - Detailed Implementation Plan

## Part 1: Plan

**Goal**: Create a comprehensive, detailed plan for the entire MVP with substeps, checklists, and success criteria for each part. Get user approval before proceeding.

### Substeps
- [x] Review and document existing frontend code in `frontend/AGENTS.md`
- [x] Design the database schema for Kanban, users, and conversation history
- [x] Design the AI structured output schema for Kanban updates
- [x] Create detailed substeps for Parts 2-10 with checklists
- [x] Define success criteria and acceptance tests for each part
- [x] Document key technical decisions and rationale
- [x] Present complete plan to user for approval

### Success Criteria
- [x] `frontend/AGENTS.md` fully documents existing codebase structure and dependencies
- [x] Database schema is designed and documented (ready for Part 5)
- [x] AI structured output schema is defined (ready for Part 9)
- [x] All parts 2-10 have clear substeps with checkboxes
- [x] Each part has measurable success criteria
- [x] User has reviewed and approved the entire plan

### Tests
- Manual review of documentation clarity and completeness

---

## Part 2: Scaffolding

**Goal**: Set up Docker infrastructure, FastAPI backend skeleton, and start/stop scripts. Create a "hello world" example that serves static HTML and makes a test API call.

### Substeps
- [x] Create `backend/` directory structure with FastAPI app
- [x] Set up `Dockerfile` and `.dockerignore`
- [x] Create `docker-compose.yml` for local development (volumes for persistence)
- [x] Create `backend/requirements.txt` with FastAPI, Uvicorn, SQLAlchemy, and dependencies
- [x] Create `backend/main.py` with:
  - FastAPI app initialization
  - Health check endpoint (`/api/health`)
  - Simple echo endpoint (`/api/echo`) for testing
  - Static file serving for frontend at root `/`
- [x] Create start/stop scripts:
  - `scripts/start.sh` (Mac/Linux)
  - `scripts/start.bat` (Windows)
  - `scripts/stop.sh` (Mac/Linux)
  - `scripts/stop.bat` (Windows)
- [x] Test Docker build and local startup
- [x] Verify health check and echo endpoints work

### Success Criteria
- [x] Docker image builds without errors
- [x] Container starts and runs locally
- [x] Health check endpoint returns `{"status": "ok"}` on `GET /api/health`
- [x] Echo endpoint mirrors JSON payload on `POST /api/echo`
- [x] Start/stop scripts work on intended platforms
- [x] Database volume persists between container restarts
- [x] `.env` file with `OPENROUTER_API_KEY` is properly loaded

### Tests
```bash
docker build -t pm-app .
docker-compose up
# In another terminal:
curl http://localhost:8000/api/health
curl -X POST http://localhost:8000/api/echo -H "Content-Type: application/json" -d '{"test": true}'
```

---

## Part 3: Add Frontend

**Goal**: Build the Next.js frontend and serve it statically from the backend. Verify the Kanban board displays and functions correctly at `/`.

### Substeps
- [x] Update `frontend/next.config.ts` for static export (SSG)
- [x] Build frontend with `npm run build` in `frontend/`
- [x] Copy built frontend (`frontend/.next/static` and public files) into `backend/static/`
- [x] Update `backend/main.py` to serve static files at `/` and `/static/*`
- [x] Configure FastAPI to serve `index.html` for client-side routing
- [x] Test full integration: start container and verify Kanban board loads
- [x] Run existing frontend tests in container context (or confirm they still pass)

### Success Criteria
- [x] Frontend builds successfully to static files
- [x] Kanban board renders at `http://localhost:8000/`
- [x] All interactive features work (drag, drop, edit, rename, delete)
- [x] Board styling matches color scheme
- [x] Frontend unit tests pass
- [x] E2E tests pass against running backend
- [x] No console errors or warnings in browser

### Tests
```bash
# In backend/
docker-compose up
# Open browser to http://localhost:8000/
# Manually test: drag card, rename column, edit card, delete card
npm run test:e2e  # Run Playwright tests
```

---

## Part 4: Add Fake User Sign-In

**Goal**: Add a login page with hardcoded credentials ("user" / "password"). After login, user sees Kanban. After logout, user returns to login page. All state persists per session.

### Substeps
- [x] Create login page component (`src/components/LoginPage.tsx`)
  - Username and password inputs
  - Error message display
  - Submit button with validation
- [x] Create session context to manage logged-in user state
- [x] Update root layout to show LoginPage or KanbanBoard based on session
- [x] Implement login logic:
  - Validate hardcoded credentials ("user" / "password")
  - Store user session in React state
- [x] Add logout button to KanbanBoard
- [x] Style login page with project color scheme
- [x] Add tests for login/logout flow
- [x] Update E2E tests to include login flow

### Success Criteria
- [x] Login page displays on initial page load
- [x] Valid credentials ("user" / "password") grant access to Kanban
- [x] Invalid credentials show error message
- [x] After login, Kanban board is visible
- [x] Logout button appears on Kanban board
- [x] Clicking logout returns to login page
- [x] Kanban state persists during the session (before refresh)
- [x] All login/logout tests pass

### Tests
```bash
npm run test  # Unit tests for login logic
npm run test:e2e  # E2E tests: login flow, access board, logout
```

---

## Part 5: Database Schema

**Goal**: Design and document the database schema for users, Kanban columns/cards, and conversation history. Get user approval.

### Substeps
- [x] Design schema for `users` table (id, username, created_at)
- [x] Design schema for `kanban_columns` table (id, user_id, column_id, name, order)
- [x] Design schema for `kanban_cards` table (id, column_id, title, details, order)
- [x] Design schema for `conversations` table (id, user_id, timestamp, ai_model, tokens_used)
- [x] Design schema for `conversation_messages` table (id, conversation_id, role, content, structured_output)
- [x] Document schema in `docs/DATABASE.md`:
  - Entity relationship diagram (text or ASCII)
  - Table definitions with types
  - Indexes needed for performance
  - Sample queries
- [x] Define constraints: foreign keys, unique constraints, defaults
- [x] Present schema to user for approval

### Success Criteria
- [x] Schema is documented in `docs/DATABASE.md`
- [x] All relationships are clear (foreign keys, cascading)
- [x] User table supports future multi-user feature
- [x] Conversation history schema supports AI integration
- [x] Sample data/queries demonstrate usage
- [ ] User has reviewed and approved the schema

### Tests
- Schema review and manual approval (no automated tests needed)

---

## Part 6: Backend API

**Goal**: Implement FastAPI routes to read and write Kanban data for a given user. Database is created automatically on startup.

### Substeps
- [x] Set up SQLAlchemy with SQLite connection
- [x] Create database models for User, Column, Card, Conversation, Message
- [x] Implement database initialization (create tables on startup if not exist)
- [x] Implement API endpoints:
  - `GET /api/kanban` - Retrieve all columns and cards for logged-in user
  - `POST /api/kanban/columns/{columnId}/cards` - Add card to column
  - `PATCH /api/kanban/cards/{cardId}` - Edit card (title, details)
  - `DELETE /api/kanban/cards/{cardId}` - Delete card
  - `PATCH /api/kanban/columns/{columnId}` - Rename column
  - `PATCH /api/kanban/cards/{cardId}/move` - Move card between columns
- [x] Add user context middleware to extract logged-in user from session
- [x] Implement error handling and validation
- [x] Write backend unit tests for all endpoints
- [x] Write integration tests using test database

### Success Criteria
- [x] All API endpoints return correct JSON structure
- [x] Database is created automatically on first run
- [x] Card operations (create, edit, delete, move) persist to database
- [x] Column renames persist
- [x] User isolation: cards for user A don't appear for user B
- [x] Error responses are clear (400, 404, 500 with messages)
- [x] All backend unit tests pass
- [x] Integration tests pass with test database

### Tests
```bash
# In backend/
uv run --with-requirements requirements.txt python -m pytest tests/test_kanban_api.py -v  # API endpoint tests
uv run --with-requirements requirements.txt python -m pytest tests/test_database.py -v    # Database persistence tests
curl http://localhost:8000/api/kanban  # Manual API test (requires login session)
```

---

## Part 7: Frontend + Backend Integration

**Goal**: Connect the frontend to the backend API. Kanban board now reads from and writes to the backend database. All operations persist.

### Substeps
- [x] Create frontend API client (`src/lib/api.ts`) with functions for:
  - `fetchKanban()` - Get columns and cards
  - `createCard()` - POST new card
  - `updateCard()` - PATCH card title/details
  - `deleteCard()` - DELETE card
  - `renameColumn()` - PATCH column name
  - `moveCard()` - PATCH card position
  - Error handling and retry logic
- [x] Update `KanbanBoard.tsx` to use API client instead of local state
  - Fetch initial state on component mount
  - Call API on any state change
  - Show loading states and error handling
  - Optimistic UI updates (show change immediately, revert on API error)
- [x] Implement session/auth token management
- [x] Update tests:
  - Mock API responses in unit tests
  - Add integration-style tests for API behavior in frontend test suite
  - E2E tests verify data persists after page refresh
- [x] Add error notifications (toast messages)
- [x] Verify database persistence across sessions

### Success Criteria
- [x] Kanban board loads from backend on page load
- [x] All card operations (create, edit, delete, move) hit backend API
- [x] Database persists all changes (verified by page refresh)
- [x] User A's board is separate from User B's board
- [x] Optimistic UI updates feel responsive
- [x] Error messages display clearly when API fails
- [x] All frontend tests pass
- [x] All E2E tests pass, including multi-session persistence

### Tests
```bash
# In frontend/
npm run test  # Unit tests with mocked API
npm run test:e2e  # E2E tests: verify data persists after refresh
npm run test:e2e:real  # Real backend integration E2E (no API mocks)
# Manual: Create card, refresh page, verify it's still there
```

---

## Part 8: AI Connectivity

**Goal**: Test FastAPI's ability to call the OpenRouter API. Verify credentials and model access with a simple "2+2" test.

### Substeps
- [x] Add OpenRouter API client to `backend/`:
  - Create `backend/openrouter.py` with OpenRouter API handler
  - Use `openai/gpt-4.1-mini` model
  - Load `OPENROUTER_API_KEY` from `.env`
- [x] Implement test endpoint `POST /api/ai/test` that:
  - Sends "What is 2 + 2?" to OpenRouter
  - Returns the raw response
- [x] Add error handling for API key issues, network errors, rate limits
- [x] Test manually:
  - Verify API key is correctly set in `.env`
  - Call test endpoint and confirm correct response (4)
  - Add logging to debug any issues
- [x] Write unit tests for OpenRouter client

### Success Criteria
- [x] `POST /api/ai/test` returns correct answer to "2+2" from AI
- [x] API key is properly loaded from `.env`
- [x] Network errors are handled gracefully
- [x] Response time is acceptable (< 10 seconds)
- [x] Logging shows request/response details for debugging
- [x] Unit tests verify OpenRouter client behavior

### Tests
```bash
curl -X POST http://localhost:8000/api/ai/test
# Expected response: {"response": "4", "model": "openai/gpt-4.1-mini"}
pytest tests/test_openrouter.py -v
```

### Model Override (`.env`)
- Default model is `openai/gpt-4.1-mini`.
- To override, set `OPENROUTER_MODEL` in project-root `.env`:

```bash
OPENROUTER_API_KEY="sk-or-..."
OPENROUTER_MODEL="openai/gpt-4.1"
```

---

## Part 9: AI with Structured Outputs

**Goal**: Extend backend to always call AI with Kanban state + user question + conversation history. AI returns structured outputs with user response and optional Kanban updates.

### Substeps
- [x] Define AI structured output schema in `docs/AI_SCHEMA.md`:
  ```json
  {
    "user_response": "string (required)",
    "kanban_updates": [
      {
        "action": "create_card|edit_card|delete_card|move_card|rename_column",
        "columnId": "string",
        "card": {...}
      }
    ]
  }
  ```
- [x] Create `backend/ai_handler.py` to:
  - Format Kanban state as JSON
  - Include user's question and conversation history
  - Call OpenRouter with structured output format
  - Parse and validate response
- [x] Implement `POST /api/chat` endpoint:
  - Accept `{ "user_message": string }`
  - Retrieve current Kanban and conversation history
  - Call AI handler
  - Store message in conversation history
  - Apply any Kanban updates from AI
  - Return `{ "ai_response": string, "kanban_updates": [] }`
- [x] Add database tables for conversation storage
- [x] Write comprehensive tests:
  - Test AI response parsing
  - Test Kanban update application
  - Test conversation history persistence
  - Test edge cases (invalid AI output, network errors)

### Success Criteria
- [x] `POST /api/chat` endpoint works end-to-end
- [x] AI receives full Kanban context + conversation history
- [x] AI can respond to user queries about the board
- [x] Structured output is correctly parsed and validated
- [x] Any Kanban updates from AI are applied to database
- [x] Conversation history is persisted
- [x] Error handling for malformed AI responses
- [x] All tests pass (unit, integration, E2E)

### Tests
```bash
curl -X POST http://localhost:8000/api/chat \
  -H "Content-Type: application/json" \
  -d '{"user_message": "Create a card called Test in Backlog"}'

pytest tests/test_ai_handler.py tests/test_chat_api.py -v  # parsing, updates, persistence, edge cases
npm run test:e2e  # E2E tests: chat triggers AI, board updates if AI decides
```

---

## Part 10: Beautiful Chat Sidebar & Real-Time Updates

**Goal**: Build a beautiful chat sidebar widget in the UI. Full AI chat support with real-time Kanban board updates based on AI decisions.

### Substeps
- [x] Create chat sidebar component (`src/components/ChatSidebar.tsx`):
  - Message display area (scrollable conversation history)
  - Input field for user messages
  - Send button with loading state
  - Visual distinction between user/AI messages
  - Beautiful styling with project color scheme
- [x] Create message component (`src/components/ChatMessage.tsx`):
  - Display sender (User/AI)
  - Format text with markdown support (optional)
  - Timestamp
- [x] Integrate chat sidebar into KanbanBoard layout:
  - Add flexbox layout: board on left, chat on right
  - Responsive design (sidebar collapses on mobile)
- [x] Implement chat logic:
  - Send user message to `POST /api/chat`
  - Display AI response in chat
  - If AI returns Kanban updates, apply them to board
  - Board updates in real-time without page refresh
  - Optimistic UI: show message immediately, update board as AI responds
- [x] Add conversation history:
  - Load previous messages on component mount
  - Store new messages persistently
  - Implement "clear chat" option
- [x] Add error handling:
  - Network errors display in chat
  - Show retry button for failed messages
- [x] Write comprehensive tests:
  - Component rendering and interaction
  - Message sending and receiving
  - Kanban board updates from AI
  - E2E tests with full chat flow

### Success Criteria
- [x] Chat sidebar displays beautifully next to Kanban board
- [x] User can type and send messages
- [x] AI responses appear in chat in real-time
- [x] Kanban board updates when AI decides to modify it
- [x] Updates happen without page refresh (real-time feel)
- [x] Conversation history persists across sessions
- [x] Mobile layout is responsive
- [x] Color scheme matches project spec
- [x] All interactions are smooth and responsive
- [x] All tests pass (unit, integration, E2E)
- [x] MVP is complete and production-ready

### Tests
```bash
npm run test  # Unit tests for chat components and logic
npm run test:e2e  # E2E: Full user flow: chat, AI updates board
# Manual: Send message, watch AI respond, see board update live
```

---

## Database Schema (Part 5 Details)

### Entity Relationship Diagram
```
Users (1) ---- (N) KanbanColumns
  |
  ├---- (N) KanbanCards
  |
  └---- (N) Conversations
         |
         └---- (N) ConversationMessages
```

### Tables

#### users
```sql
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
)
```

#### kanban_columns
```sql
CREATE TABLE kanban_columns (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  column_key TEXT NOT NULL,  -- e.g. "backlog", "todo", "doing", "review", "done"
  column_name TEXT NOT NULL,
  column_order INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE(user_id, column_key)
)
```

#### kanban_cards
```sql
CREATE TABLE kanban_cards (
  id TEXT PRIMARY KEY,
  column_id TEXT NOT NULL,
  title TEXT NOT NULL,
  details TEXT,
  card_order INTEGER NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (column_id) REFERENCES kanban_columns(id) ON DELETE CASCADE
)
```

#### conversations
```sql
CREATE TABLE conversations (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
)
```

#### conversation_messages
```sql
CREATE TABLE conversation_messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL,
  role TEXT NOT NULL,  -- "user" or "assistant"
  content TEXT NOT NULL,
  structured_output JSON,  -- AI response with optional Kanban updates
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
)
```

---

## AI Structured Output Schema (Part 9 Details)

### Schema
```json
{
  "user_response": "string (required, the AI's response to the user's question)",
  "kanban_updates": [
    {
      "action": "create_card|edit_card|delete_card|move_card|rename_column",
      "target": {
        "columnId": "string (required for all actions)",
        "cardId": "string (required for edit_card, delete_card, move_card)"
      },
      "data": {
        "title": "string (for create_card and edit_card)",
        "details": "string (for create_card and edit_card)",
        "toColumnId": "string (for move_card)",
        "toIndex": "number (for move_card)",
        "newName": "string (for rename_column)"
      }
    }
  ]
}
```

### Example Response
```json
{
  "user_response": "I've created a new card 'Fix login bug' in the To Do column.",
  "kanban_updates": [
    {
      "action": "create_card",
      "target": {
        "columnId": "todo"
      },
      "data": {
        "title": "Fix login bug",
        "details": "Address the session persistence issue reported in #42"
      }
    }
  ]
}
```

---

## Technical Notes

### Architecture Overview
```
Docker Container:
  ├── FastAPI Backend (port 8000)
  │   ├── Static file serving (frontend build)
  │   ├── API routes (/api/*)
  │   ├── OpenRouter AI integration
  │   └── SQLite database
  └── SQLite Database (persistent volume)

Frontend:
  ├── Next.js (built to static files)
  ├── React components (login, kanban, chat)
  ├── API client (calls backend)
  └── Session management

External:
  └── OpenRouter API (AI calls)
```

### Key Files by Part
- Part 2: `Dockerfile`, `docker-compose.yml`, `backend/main.py`, `scripts/start.*`
- Part 3: `frontend/next.config.ts`, `backend/main.py` (static serving)
- Part 4: `src/components/LoginPage.tsx`, session context
- Part 5: `docs/DATABASE.md`, `docs/AI_SCHEMA.md`
- Part 6: `backend/models.py`, `backend/api.py`, database initialization
- Part 7: `src/lib/api.ts`, updated `KanbanBoard.tsx`
- Part 8: `backend/openrouter.py`, test endpoint
- Part 9: `backend/ai_handler.py`, `POST /api/chat` endpoint
- Part 10: `src/components/ChatSidebar.tsx`, integration into main layout

### Post-MVP Hardening (June 2026)
- Start scripts support `--clean` for deterministic rebuilds:
  - `bash scripts/start.sh --clean`
  - `scripts\\start.bat --clean`
- Start scripts support `--dummydata` to seed demo cards (about 13 cards) for the `user` board:
  - `bash scripts/start.sh --dummydata`
  - `scripts\\start.bat --dummydata`
  - seeding is idempotent (skips if cards already exist for that user)
- Structured output parsing is more fault-tolerant:
  - JSON candidate extraction/sanitization
  - repair pass for malformed AI output
- Chat mutation safety:
  - retries with stricter mutation instructions when a board-change request returns no updates
  - rejects responses that claim board changes without returning `kanban_updates`
- OpenRouter resiliency:
  - default model is `openai/gpt-4.1-mini`
  - requests use `provider.require_parameters=true` by default
  - on `400` responses, backend retries with fallback stages:
    1. retry without provider constraints
    2. retry without `response_format`
