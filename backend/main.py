from contextlib import asynccontextmanager
import os
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy.orm import sessionmaker

from ai_routes import router as ai_router
from chat_routes import router as chat_router
from database import DEFAULT_DATABASE_URL, create_db_engine
from kanban_service import seed_dummy_cards_for_user
from kanban_routes import router as kanban_router
from models import Base


def _env_flag_enabled(name: str) -> bool:
    value = os.getenv(name, "").strip().lower()
    return value in {"1", "true", "yes", "on"}


def create_app(database_url: str | None = None, static_dir: Path | None = None) -> FastAPI:
    engine = create_db_engine(database_url or DEFAULT_DATABASE_URL)
    session_local = sessionmaker(bind=engine, autoflush=False, autocommit=False, future=True)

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

    app = FastAPI(title="Project Management API", lifespan=lifespan)
    app.state.engine = engine
    app.state.session_local = session_local

    cors_origins_raw = os.getenv("CORS_ORIGINS", "")
    cors_origins = [origin.strip() for origin in cors_origins_raw.split(",") if origin.strip()]
    if cors_origins:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=cors_origins,
            allow_credentials=True,
            allow_methods=["*"],
            allow_headers=["*"],
        )

    @app.middleware("http")
    async def add_user_context(request: Request, call_next):
        username = request.headers.get("x-user") or request.cookies.get("pm_user") or "user"
        username = username.strip() or "user"
        request.state.username = username
        response = await call_next(request)
        response.set_cookie("pm_user", username, samesite="lax")
        return response

    @app.get("/api/health")
    async def health():
        return JSONResponse({"status": "ok"})

    @app.post("/api/echo")
    async def echo(data: dict):
        return JSONResponse(data)

    app.include_router(kanban_router)
    app.include_router(ai_router)
    app.include_router(chat_router)

    resolved_static_dir = static_dir if static_dir is not None else Path(__file__).parent / "static"
    if resolved_static_dir.exists():
        if (resolved_static_dir / "_next").exists():
            app.mount("/_next", StaticFiles(directory=resolved_static_dir / "_next"), name="next")

        @app.get("/{full_path:path}")
        async def serve_spa(full_path: str):
            if full_path.startswith("api/"):
                return JSONResponse({"detail": "Not Found"}, status_code=404)

            index_path = resolved_static_dir / "index.html"
            if full_path:
                requested_path = (resolved_static_dir / full_path).resolve()
                static_root = resolved_static_dir.resolve()
                if static_root in requested_path.parents and requested_path.is_file():
                    return FileResponse(requested_path)

            if index_path.exists():
                return FileResponse(index_path)
            return JSONResponse({"detail": "Not Found"}, status_code=404)

    return app


app = create_app()


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=8000)
