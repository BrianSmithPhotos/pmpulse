# Comprehensive Code Review (gpt‑120b)

---

## Overall Health
- **Backend tests**: 32 passed.
- **Frontend unit tests**: 19 passed, overall coverage ~68%.
- **ESLint**: clean – no linting errors in the frontend code.

## Critical Observations (excluding the OpenRouter key issue)
| Area | Finding |
|------|---------|
| **Backend import layout** | Tests succeed only when `PYTHONPATH=$(pwd)/backend` is set. Running `pytest` from the repository root without that variable raises `ModuleNotFoundError`. |
| **FastAPI deprecation warning** | Runtime warning about `asyncio.iscoroutinefunction`; will become an error in Python 3.16+. No functional impact now, but worth tracking. |
| **Frontend coverage** | `KanbanBoard.tsx` shows ~52 % statement and 40 % branch coverage – UI drag‑and‑drop logic is under‑tested. |
| **API retry handling** | `apiRequest` retries only on server errors (5xx) when the flag is set; timeouts are not retried. Tests cover transient 500s but not network‑timeout scenarios. |
| **Database schema creation** | `Base.metadata.create_all` runs on every startup, fine for MVP but will need a migration strategy as the schema evolves. |

## Recommendations (implementation‑free)
1. **Improve import ergonomics**
   - Add an empty `backend/__init__.py` or restructure the backend into a proper package (`pm/`). This lets imports work without manually adjusting `PYTHONPATH`.
   - Update documentation to reflect the new import style.

2. **Track FastAPI deprecation**
   - Keep dependencies current; when FastAPI releases a version that removes the deprecated behaviour, update accordingly.

3. **Boost frontend test coverage**
   - Add unit/E2E tests for drag‑and‑drop edge cases (drag onto empty column, drop between cards, rapid successive drags).
   - Verify column rename persistence after blur events and page reloads.

4. **Extend API retry logic**
   - Consider adding optional retry on abort/timeout errors (`status === 0` or `DOMException` with name “AbortError”).
   - Implement exponential back‑off to avoid hammering the server.

5. **Introduce migration tooling (future work)**
   - For non‑MVP stages, integrate Alembic (or another migration tool) so schema changes can be applied without recreating tables on each start.

6. **Static analysis for Python**
   - Run `mypy --strict` in CI to catch type inconsistencies early.

7. **Documentation updates**
   - Clarify the required environment variable setup (`OPENROUTER_API_KEY`) and any necessary `PYTHONPATH` adjustments for developers.

## Next Steps (if you decide to act)
1. Create `backend/__init__.py`.
2. Update README/DEV docs with import guidance and optional `PYTHONPATH` note.
3. Add the suggested frontend tests covering drag‑and‑drop scenarios.
4. Extend `apiRequest` to accept a `retryOnTimeout` flag and implement exponential back‑off.
5. (Later) Set up Alembic for migrations and add a CI step running `mypy`.

These actions will solidify the codebase, improve developer experience, and increase confidence in both backend stability and frontend UI correctness while keeping the current MVP functional.
