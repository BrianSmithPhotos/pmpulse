from collections.abc import Generator

from fastapi import Depends, HTTPException, Request
from sqlalchemy.orm import Session

from kanban_service import ensure_user_and_columns
from models import User


def get_db(request: Request) -> Generator[Session, None, None]:
    session_local = getattr(request.app.state, "session_local", None)
    if session_local is None:
        raise HTTPException(status_code=500, detail="Database session is not configured")

    db = session_local()
    try:
        yield db
    finally:
        db.close()


def get_current_user(request: Request, db: Session = Depends(get_db)) -> User:
    username = getattr(request.state, "username", "user")
    return ensure_user_and_columns(db, username)
