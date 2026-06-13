from fastapi import APIRouter, Depends, HTTPException

from openrouter import (
    OpenRouterClient,
    OpenRouterError,
    create_openrouter_client_from_env,
)

router = APIRouter(prefix="/api/ai", tags=["ai"])

TEST_PROMPT = "What is 2 + 2? Reply with only the number."


def get_openrouter_client() -> OpenRouterClient:
    try:
        return create_openrouter_client_from_env()
    except OpenRouterError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc


@router.post("/test")
async def ai_test(client: OpenRouterClient = Depends(get_openrouter_client)):
    try:
        result = await client.ask(TEST_PROMPT)
        return {
            "response": result["response"],
            "model": result["model"],
            "raw_response": result["raw"],
        }
    except OpenRouterError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
