# Backend - FastAPI Application

## Overview
FastAPI backend for the Project Management MVP. It serves:
- API routes under `/api/*`
- Exported Next.js static site at `/`

The backend now includes:
- SQLite + SQLAlchemy models
- User-scoped Kanban CRUD API
- Conversation models for later AI features
- Test suite for database and API behavior

## Current Architecture (Post Part 6 Cleanup)

### Entry Point
- **File**: `backend/main.py`
- Purpose: app wiring only (lifespan, middleware, health/echo routes, static serving, router inclusion)

### Modules
- `backend/main.py`
  - `create_app(...)`
  - lifespan startup table creation
  - user context middleware (`x-user` header / `pm_user` cookie)
  - `/api/health`, `/api/echo`
  - static asset + SPA fallback serving
- `backend/database.py`
  - SQLAlchemy engine creation
  - SQLite foreign key pragma setup
- `backend/models.py`
  - ORM models: `User`, `KanbanColumn`, `KanbanCard`, `Conversation`, `ConversationMessage`
- `backend/schemas.py`
  - Pydantic request schemas for Kanban endpoints
- `backend/kanban_service.py`
  - Kanban business/data helper functions (user seeding, serialization, ownership lookups)
- `backend/deps.py`
  - shared FastAPI dependencies: `get_db`, `get_current_user`
- `backend/kanban_routes.py`
  - Kanban API endpoints mounted at `/api/kanban`

## API Endpoints (Part 6)
- `GET /api/health`
- `POST /api/echo`
- `GET /api/kanban`
- `POST /api/kanban/columns/{columnId}/cards`
- `PATCH /api/kanban/cards/{cardId}`
- `DELETE /api/kanban/cards/{cardId}`
- `PATCH /api/kanban/columns/{columnId}`
- `PATCH /api/kanban/cards/{cardId}/move`

## Data Behavior
- Tables are created automatically on app startup.
- Missing user is auto-created.
- Default fixed columns are auto-seeded per user (`backlog`, `todo`, `doing`, `review`, `done`).
- All card/column operations are constrained to current user scope.

## Python Environment and Dependency Policy
- Use `uv` for backend Python workflows.
- Docker uses `uv pip install --system` for dependency installation.
- Local test command:
  - `cd backend && uv run --with-requirements requirements.txt python -m pytest tests -v`

## Docker Notes
- Dockerfile copies all backend Python modules via `COPY backend/*.py .`
- Static frontend is copied from `backend/static/`
- Database path defaults to `/app/db/pm.db` in container

## Test Files
- `backend/tests/test_database.py`
- `backend/tests/test_kanban_api.py`

## Next (Part 7)
- Connect frontend state to backend Kanban API
- Replace local-only board state with API-backed persistence
