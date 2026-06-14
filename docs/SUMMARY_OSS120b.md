# Project‑Management MVP – High‑Level Summary (gpt‑oss‑120b)

**What this repository does**

This project is a **minimal “Project‑Management MVP”** that combines three main pieces:

| Piece | Technology | What it provides |
|------|------------|------------------|
| **Backend** | FastAPI (Python) + SQLAlchemy + SQLite | • REST API for Kanban CRUD (`/api/kanban/*`)  <br>• AI‑driven chat endpoint (`POST /api/chat`) that can read the board state, run an LLM on OpenRouter, and apply structured updates to the board. <br>• Simple health (`/api/health`) & echo endpoints for debugging. |
| **Frontend** | Next.js (React + TypeScript) | • A static SPA built with `next export`.  <br>• Login page (hard‑coded credentials: `user / password`). <br>• Kanban board UI with drag‑and‑drop, column rename, card create/edit/delete/move. <br>• Chat sidebar that talks to the backend AI endpoint and can mutate the board in real time. |
| **Infrastructure** | Docker + docker‑compose | • One container runs the FastAPI app (exposes port 8000).  <br>• The built Next.js static files are served from `backend/static/`. <br>• A persistent SQLite volume stores users, columns, cards and chat history. <br>• Helper scripts (`scripts/start.sh`, `scripts/stop.sh`) spin the whole stack up/down, optionally seeding demo cards with `--dummydata` or forcing a clean rebuild with `--clean`. |

---

### How the code fits together

| File / Directory | Role |
|-------------------|------|
| **`backend/main.py`** | Creates the FastAPI app, mounts static files, registers routers (`kanban_routes`, `ai_routes`, `chat_routes`). The app’s lifespan hook creates DB tables and (optionally) seeds dummy data. |
| **`backend/models.py`** | SQLAlchemy ORM definitions: <br>• `User` – simple auth placeholder.<br>• `KanbanColumn`, `KanbanCard` – board structure.<br>• `Conversation`, `ConversationMessage` – chat persistence. |
| **`backend/kanban_service.py`** | CRUD helpers (`get_column_for_user`, `seed_dummy_cards_for_user`, order‑clamping, etc.) used by the API routes and the AI handler. |
| **`backend/ai_routes.py`** | A tiny test endpoint that just asks “2 + 2?” to OpenRouter – useful for confirming API key / model configuration. |
| **`backend/chat_routes.py`** | Implements `POST /api/chat`. It:<br>1️⃣ Loads the user’s board state (`load_kanban_state_for_user`).<br>2️⃣ Pulls recent conversation history.<br>3️⃣ Calls `generate_structured_chat_response` in *ai_handler* (LLM with a strict JSON schema).<br>4️⃣ Validates and applies any `kanban_updates` returned by the model (`apply_kanban_updates`).<br>5️⃣ Persists both user & assistant messages. |
| **`backend/ai_handler.py`** | Core LLM orchestration:<br>• Defines a strict JSON schema (`AIChatStructuredOutput`) that the model must obey.<br>• Sends system prompts describing the board, mutation rules, and (optionally) retry instructions when the user explicitly asks for changes but the model omitted them.<br>• Parses the model’s raw response, repairs malformed JSON if needed, extracts token usage, and returns a parsed `AIChatStructuredOutput`. |
| **`frontend/src/components/**`** | React components: <br>• `LoginPage.tsx` – simple credential form. <br>• `KanbanBoard.tsx` – renders columns & cards, wires drag‑and‑drop to the API (`src/lib/api.ts`). <br>• `ChatSidebar.tsx` + `ChatMessage.tsx` – UI for the AI chat; sends messages to `/api/chat`, displays assistant replies, and triggers board updates when `kanban_updates` are present. |
| **`frontend/src/lib/api.ts`** | Thin wrapper around fetch‑calls for: <br>• Board operations (`fetchKanban`, `createCard`, `updateCard`, …).<br>• Chat calls (`postChat`). |
| **`docker-compose.yml` / `Dockerfile`** | Build the FastAPI image, copy the compiled Next.js static assets into `/backend/static/`, expose port 8000. |
| **`scripts/start.sh`** | Runs `docker compose up --build`; loads `.env` (OpenRouter API key, optional model override). |
| **`README.md`** | High‑level description you just read; lists quick‑start steps and tech stack. |
| **`docs/PLAN.md`, `docs/DATABASE.md`, `docs/AI_SCHEMA.md`** | Design docs – architecture overview, DB schema, AI JSON schema. |
| **`backend/tests/**`** | Pytest suites covering the API routes, DB layer, OpenRouter client wrapper and AI handler logic. |

---

### What you can do with it

1. **Run locally** (`bash scripts/start.sh`) → open `http://localhost:8000`. Log in as `user/password`.
2. **Use the Kanban board** – create, edit, move, delete cards; rename columns.
3. **Talk to the AI** via the chat sidebar. Example messages it understands:
   - “Create a card called *Fix login bug* in **To Do**.”
   - “Move the *Bug #42* card to **Done**.”
   - “Rename the backlog column to *Ideas*.”
4. The AI will respond with natural language **and** return a structured `kanban_updates` array; the backend applies those updates atomically, so the UI reflects the change instantly.
5. All interactions are persisted in SQLite, so refreshing the page shows the same board and chat history.

---

### Why it exists

- It is an educational implementation of the **“AI‑assisted project management”** concept from Ed Donner’s AI Coder course (Week 1).
- Shows how to:
  * Combine a traditional CRUD API with LLM‑driven commands.
  * Enforce strict JSON schemas on LLM output (`response_format: json_schema`).
  * Repair malformed model responses automatically.
  * Keep chat history and board state in sync.

---

### TL;DR
> **Purpose:** A full‑stack, Docker‑containerized demo app that lets a user manage a Kanban board via a regular UI **and** an AI chat assistant. The backend (FastAPI + SQLite) provides REST endpoints and interprets LLM responses using a strict JSON schema, while the frontend (Next.js/React) renders the board, handles drag‑and‑drop, and displays the conversational side‑panel.

Feel free to ask for deeper details on any specific module (e.g., how `ai_handler` parses structured output, or how the drag‑and‑drop logic works).