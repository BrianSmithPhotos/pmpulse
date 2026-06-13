from pydantic import BaseModel, Field


class CreateCardRequest(BaseModel):
    title: str = Field(min_length=1)
    details: str = ""


class UpdateCardRequest(BaseModel):
    title: str | None = None
    details: str | None = None


class RenameColumnRequest(BaseModel):
    newName: str = Field(min_length=1)


class MoveCardRequest(BaseModel):
    toColumnId: str = Field(min_length=1)
    toIndex: int = Field(ge=0)


class ChatRequest(BaseModel):
    user_message: str = Field(min_length=1)
