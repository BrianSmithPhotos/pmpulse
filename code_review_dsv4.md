# Code Review: Project Management MVP

Review date: 2026-06-13

---

## Project Overview

Full-stack Kanban board with AI chat assistant. Frontend: Next.js 16 + React 19 + TypeScript. Backend: Python FastAPI + SQLAlchemy + SQLite. AI: OpenRouter. Packaged in Docker.

---

## 1. Architecture & Structure

**Strengths:**
- Clean separation of concerns (routes, services, models, schemas, deps)
- Factory pattern `create_app()` enables clean test DB fixtures
- Type hints throughout every Python module
- Consistent use of `uuid4()` for PKs

**Issues:**

- **Missing `__init__.py`** in both `backend/` and `backend/tests/` -- Python 3.3+ namespace packages work, but explicit `__init__.py` prevents subtle import confusion
- **No `pyproject.toml`** -- no tool config (ruff, mypy, pytest), no project metadata, no build system. `requirements.txt` instead of modern packaging
- **Catch-all SPA route only registered if static dir exists** (`main.py:75-94`) -- inconsistent 404 behavior when static dir missing
- **`rename_column` response uses `column_key` as `"id"`** (`kanban_routes.py:127`) -- semantic mismatch vs. other endpoints where `id` means the UUID

---

## 2. Critical Bugs & Risks

### 2.1 `@dnd-kit` Version Mismatch (Critical)
`package.json`: `@dnd-kit/core@^6.3.1` vs. `@dnd-kit/sortable@^10.0.0` vs. `@dnd-kit/utilities@^3.2.2`. Sortable v10 likely depends on core/utilities >=10. Works due to npm hoisting but is fragile -- could break on `npm install --legacy-peer-deps`.

### 2.2 No Real Authentication
- Credentials hardcoded in client bundle (`SessionContext.tsx:17-18`) -- visible in DevTools
- Auth is a spoofable `X-User` header (`main.py:56`) with no session token or CSRF protection
- Cookie set without `httponly`/`secure` flags (`main.py:60`)
- FastAPI `/docs` endpoint exposes full API schema with no protection

### 2.3 Stale Closures in Optimistic Updates (High)
- `handleDeleteCard` (`KanbanBoard.tsx:503-523`): captures `card`/`cardIndex` at snapshot; rollback may restore to a stale position if other updates occurred
- `handleSaveCardEdit` (`KanbanBoard.tsx:530-554`): captures `previousColumns`; rollback discards any concurrent changes

### 2.4 Duplicated Card Move Logic (~80 lines)
`kanban_routes.py:145-178` and `ai_handler.py:373-426` share nearly identical card move/reorder logic. Bug fix in one won't propagate to the other.

---

## 3. Code Quality & Best Practices

### 3.1 Frontend

- **`SessionContext` state-in-effect anti-pattern** (`SessionContext.tsx:34-42`): `loadStoredUser()` is synchronous but called inside `useEffect` with an eslint suppression. Should use lazy `useState(() => loadStoredUser())` instead.
- **Unnecessary `useMemo`** (`ChatSidebar.tsx:70-72`): `canSend = Boolean(draft.trim()) && !sending` is trivial -- `useMemo` adds overhead for no benefit
- **Redundant type alias** (`ChatSidebar.tsx:18`): `type LocalMessage = ApiChatMessage` adds nothing
- **`KanbanBoard.tsx` is 978 lines** -- contains 5 inline icon components, `SortableCard`, `ColumnDropZone`, multiple helper functions. Should be split into separate files (<300 lines/component ideal)
- **`clamp` function duplicated** in `kanban.ts:221` and `KanbanBoard.tsx:970` -- identical code
- **11 separate `useState` calls** in KanbanBoard.tsx -- several tightly coupled (e.g., `editingCardId`/`editDraft`). `useReducer` would improve consistency
- **`Empty object cast as `T`**` (`api.ts:169`): `return (payload ?? {}) as T` -- if API returns 200 with null body, `{} as T` masks real type mismatches

### 3.2 Backend

- **`get_openrouter_client()` duplicated** across `chat_routes.py:33-37` and `ai_routes.py:14-18` -- should be in `deps.py`
- **Empty title validation duplicated** (`kanban_routes.py:49-51`, `80-84`) -- extract helper
- **`httpx.AsyncClient` created per request** (`openrouter.py:136-140`) -- connection pool churn; should be created once in `__init__`
- **`_extract_json_object` uses `find("{")`/`rfind("}")`** (`ai_handler.py:473-478`) -- may pick wrong brace pair with nested JSON in AI output
- **No input size limits** (`schemas.py`): Pydantic `min_length=1` but no `max_length` -- user can submit multi-MB strings
- **Timestamp ordering may be unreliable** (`chat_routes.py:97-99`): `user_created_at + timedelta(microseconds=1)` may not guarantee order if system clock advances

### 3.3 Scripts & Docker

- **Unused volume mount** (`docker-compose.yml:9`): `./backend:/app/backend:ro` mounts to a path not used by the running app (code is copied to `/app/`)
- **No restart policy** (`docker-compose.yml`) -- container won't recover from crash
- **`.env` sourcing fragile** (`scripts/start.sh:29`): `xargs` breaks on values with spaces/special chars
- **Legacy `docker-compose`** (hyphen) instead of `docker compose` (space) in scripts
- **Health check assumes `curl`** -- would break on `python:3.12-alpine` base

---

## 4. Testing

### 4.1 Strengths
- 28 backend tests across 6 files with good integration coverage
- Frontend unit + E2E coverage with both mocked and real backend
- Good test for card lifecycle, AI response parsing, chat flow

### 4.2 Gaps

| Area | Status | Impact |
|---|---|---|
| `ChatMessage.tsx` | No unit tests | Timestamp formatting, roles untested |
| `SessionContext.tsx` | No unit tests | Auth flow untested |
| `LoginPage.tsx` | No unit tests | Validation, error display untested |
| API failure states (KanbanBoard) | Not tested | No test for 404/500 on load, create, delete |
| API failure states (ChatSidebar) | Not tested | History load failure, send failure |
| `kanban_service.py` helpers | No direct unit tests | Only tested through integration |
| Health/echo endpoints | No tests | Trivial gap |
| SPA static serving | No tests | Catch-all route untested |
| Error boundary | Missing entirely | Any render crash = white screen |
| Low branch threshold | 35% in vitest config | Most bugs hide in branches |
| Concurrent access | Not tested | Acceptable for MVP |

### 4.3 Test Quality
- **Duplicated `ApiError` class** in 3 test files -- should extract to shared utility (`src/test-utils/apiMock.ts`)
- **`...args: unknown[]` spreads in test mocks** lose type safety -- should use typed parameters
- **Edge cases missing**: empty boards, loading states, empty chat history, rapid double-clicks

---

## 5. UI/UX Concerns

- **No error boundary** -- any render crash causes white screen
- **Toast messages not dismissible** (`KanbanBoard.tsx:372-386`) -- auto-dismiss after 3.2s; user can't read multi-line errors
- **Missing `:focus-visible`** on `.secondaryButton`, `.ghostButton`, `.dragHandle` -- keyboard users get no focus indication
- **Drag-and-drop not keyboard accessible** -- no `aria-roledescription` on sortable cards
- **`DragOverlay` missing `aria-hidden="true"`** -- duplicate content exposed to screen readers
- **Horizontal scroll area not announced** -- no `role="region"` or `aria-label`

---

## 6. Performance

- **`SortableCard` re-renders on every board state change** -- not wrapped in `React.memo`; callbacks recreated each render
- **`formatTimestamp` recomputes on every `ChatMessage` render** -- date parsing + `toLocaleTimeString` per message per render
- **`setTimeout(0)` for board loading** (`KanbanBoard.tsx:406-411`) -- unnecessary deferral; no comment explaining why

---

## 7. Security

| Finding | Severity | File |
|---|---|---|
| Credentials in client JS bundle | High (by design for MVP) | `SessionContext.tsx:17-18` |
| No `.env.example` (API key format hidden) | Medium | `.env` at project root |
| No auth token / CSRF | High | `main.py:56` |
| Cookie without httponly/secure | Medium | `main.py:60` |
| No input size limits | Medium | `schemas.py` |
| Pydantic errors leak schema details | Low | `ai_handler.py:168-172` |
| OpenRouter errors propagate to client | Low | `chat_routes.py:131` |
| `Math.random()` for temp IDs | Low | `KanbanBoard.tsx:485` (use `crypto.randomUUID()`) |

---

## 8. Database & API Design

- **No migration system (Alembic)** -- any schema change requires drop+recreate (documented limitation)
- **Path param `column_id` is semantically `column_key`** (`kanban_routes.py:38,110`) -- misleading name
- **Redundant `default=""` and `server_default=""`** on `details` field (`models.py:79`)
- **No `updated_at` on `User` model** -- inconsistent with other models
- **No API versioning prefix** -- acceptable for MVP

---

## 9. Quick Wins (<5 min each)

1. Export `clamp` from `kanban.ts`, delete duplicate in `KanbanBoard.tsx`
2. Remove unnecessary `useMemo` from `ChatSidebar.tsx:70`
3. Remove redundant `LocalMessage` type alias in `ChatSidebar.tsx:18`
4. Replace `SessionContext` effect with lazy `useState(() => loadStoredUser())`
5. Extract toast duration `3200` to named constant
6. Add `:focus-visible` styles to `.secondaryButton`, `.ghostButton`, `.dragHandle`
7. Replace `Math.random()` with `crypto.randomUUID()` in `KanbanBoard.tsx:485`
8. Add empty `__init__.py` to `backend/` and `backend/tests/`
9. Extract `get_openrouter_client()` into `deps.py`, remove duplicates
10. Create `.env.example`

---

## 10. Consistency with AGENTS.md Standards

| Standard | Status | Notes |
|---|---|---|
| "Use latest libraries" | Concern | `@dnd-kit` version mismatch |
| "Keep it simple, never over-engineer" | Mostly pass | A few exceptions (`useMemo`, `SessionContext` effect) |
| "No emojis ever" | Pass | Zero emojis in code or docs |
| "Concise, minimal README" | Pass | 66 lines |
| Color scheme compliance | Pass | All 5 colors match exactly |
| "Use uv for Python" | Pass | Dockerfile uses uv |
| Use OpenRouter | Pass | `openrouter.py` implements it |
| Use SQLite | Pass | `database.py` |

---

## Priority Recommendations

**Critical (fix now):**
1. Align `@dnd-kit/*` package versions
2. Add `.env.example` (avoid leaking key format)

**High (fix soon):**
3. Extract shared `move_card_to_column()` into `kanban_service.py`
4. Extract `get_openrouter_client()` into `deps.py`
5. Add `pyproject.toml` with ruff config
6. Add input size limits to Pydantic schemas
7. Fix unused volume mount in docker-compose.yml
8. Add React error boundary
9. Initialize `httpx.AsyncClient` once in OpenRouter client

**Medium (next sprint):**
10. Split `KanbanBoard.tsx` into smaller components
11. Add `:focus-visible` keyboard focus styles
12. Extract shared test mock utilities
13. Add `__init__.py` files
14. Increase branch coverage threshold from 35%
15. Add direct tests for `kanban_service.py` helpers

**Low (tech debt):**
16. Replace `docker-compose` with `docker compose` in scripts
17. Fix fragile `.env` sourcing in start.sh
18. Add `restart: unless-stopped` to docker-compose.yml
19. Remove redundant `useMemo` and `setTimeout(0)` patterns
20. Unify duplicate utility functions (`replaceCard`/`updateCardInColumns`)
