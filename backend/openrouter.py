import logging
import os
import time
from typing import Any

import httpx

DEFAULT_OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"
DEFAULT_OPENROUTER_MODEL = "openai/gpt-4.1-mini"

logger = logging.getLogger("uvicorn.error")


class OpenRouterError(Exception):
    def __init__(self, message: str, status_code: int = 502):
        super().__init__(message)
        self.status_code = status_code


class OpenRouterConfigError(OpenRouterError):
    def __init__(self, message: str):
        super().__init__(message, status_code=500)


class OpenRouterNetworkError(OpenRouterError):
    def __init__(self, message: str):
        super().__init__(message, status_code=502)


class OpenRouterRateLimitError(OpenRouterError):
    def __init__(self, message: str):
        super().__init__(message, status_code=429)


class OpenRouterResponseError(OpenRouterError):
    def __init__(self, message: str):
        super().__init__(message, status_code=502)


def create_openrouter_client_from_env() -> "OpenRouterClient":
    api_key = os.getenv("OPENROUTER_API_KEY", "").strip()
    if not api_key:
        raise OpenRouterConfigError("OPENROUTER_API_KEY is not set.")

    model = os.getenv("OPENROUTER_MODEL", DEFAULT_OPENROUTER_MODEL).strip()
    if not model:
        model = DEFAULT_OPENROUTER_MODEL

    return OpenRouterClient(api_key=api_key, model=model)


class OpenRouterClient:
    def __init__(
        self,
        api_key: str,
        model: str = DEFAULT_OPENROUTER_MODEL,
        base_url: str = DEFAULT_OPENROUTER_URL,
        timeout_seconds: float = 20.0,
        require_parameters: bool = True,
        transport: httpx.AsyncBaseTransport | None = None,
    ):
        self.api_key = api_key
        self.model = model
        self.base_url = base_url
        self.timeout_seconds = timeout_seconds
        self.require_parameters = require_parameters
        self.transport = transport

    async def chat(
        self,
        messages: list[dict[str, str]],
        response_format: dict[str, Any] | None = None,
        temperature: float = 0,
    ) -> dict[str, Any]:
        if not messages:
            raise OpenRouterResponseError("Messages cannot be empty.")
        payload: dict[str, Any] = {
            "model": self.model,
            "messages": messages,
            "temperature": temperature,
        }
        if response_format is not None:
            payload["response_format"] = response_format
        if self.require_parameters:
            payload["provider"] = {"require_parameters": True}
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }

        started = time.perf_counter()
        logger.info("openrouter.request model=%s", self.model)
        try:
            response = await self._post_chat_completion(headers=headers, payload=payload)
        except httpx.TimeoutException as exc:
            raise OpenRouterNetworkError("Timed out while calling OpenRouter.") from exc
        except httpx.HTTPError as exc:
            raise OpenRouterNetworkError("Network error while calling OpenRouter.") from exc

        if response.status_code == 400 and self.require_parameters and "provider" in payload:
            logger.warning(
                "openrouter.request retrying_without_require_parameters model=%s",
                self.model,
            )
            fallback_payload = {key: value for key, value in payload.items() if key != "provider"}
            try:
                response = await self._post_chat_completion(
                    headers=headers,
                    payload=fallback_payload,
                )
            except httpx.TimeoutException as exc:
                raise OpenRouterNetworkError("Timed out while calling OpenRouter.") from exc
            except httpx.HTTPError as exc:
                raise OpenRouterNetworkError("Network error while calling OpenRouter.") from exc

        elapsed_ms = int((time.perf_counter() - started) * 1000)
        error_message = _extract_error_message(response)
        if response.status_code in (401, 403):
            raise OpenRouterConfigError(
                f"OpenRouter authentication failed. {error_message}"
            )
        if response.status_code == 429:
            raise OpenRouterRateLimitError(f"OpenRouter rate limit exceeded. {error_message}")
        if response.status_code >= 400:
            raise OpenRouterError(
                f"OpenRouter request failed with status {response.status_code}. {error_message}",
                status_code=502,
            )

        try:
            data = response.json()
        except ValueError as exc:
            raise OpenRouterResponseError("OpenRouter returned a non-JSON response.") from exc

        answer = _extract_assistant_text(data)
        model = data.get("model") if isinstance(data, dict) else None
        final_model = str(model).strip() if model else self.model
        logger.info(
            "openrouter.response model=%s elapsed_ms=%s response_chars=%s",
            final_model,
            elapsed_ms,
            len(answer),
        )
        return {"response": answer, "model": final_model, "raw": data}

    async def ask(self, prompt: str) -> dict[str, Any]:
        cleaned_prompt = prompt.strip()
        if not cleaned_prompt:
            raise OpenRouterResponseError("Prompt cannot be empty.")
        return await self.chat(messages=[{"role": "user", "content": cleaned_prompt}])

    async def _post_chat_completion(
        self,
        headers: dict[str, str],
        payload: dict[str, Any],
    ) -> httpx.Response:
        async with httpx.AsyncClient(
            timeout=self.timeout_seconds,
            transport=self.transport,
        ) as client:
            return await client.post(self.base_url, headers=headers, json=payload)


def _extract_error_message(response: httpx.Response) -> str:
    try:
        payload = response.json()
    except ValueError:
        text = response.text.strip()
        return text or "Unknown error."

    if isinstance(payload, dict):
        error = payload.get("error")
        if isinstance(error, str):
            return error
        if isinstance(error, dict):
            message = error.get("message")
            if isinstance(message, str) and message.strip():
                return message.strip()
        message = payload.get("message")
        if isinstance(message, str) and message.strip():
            return message.strip()

    return "Unknown error."


def _extract_assistant_text(data: Any) -> str:
    if not isinstance(data, dict):
        raise OpenRouterResponseError("OpenRouter returned an invalid JSON payload.")

    choices = data.get("choices")
    if not isinstance(choices, list) or not choices:
        raise OpenRouterResponseError("OpenRouter response did not include choices.")

    first_choice = choices[0]
    if not isinstance(first_choice, dict):
        raise OpenRouterResponseError("OpenRouter returned an invalid choice structure.")

    message = first_choice.get("message")
    if not isinstance(message, dict):
        raise OpenRouterResponseError("OpenRouter response did not include a message.")

    content = message.get("content")
    if isinstance(content, str):
        cleaned = content.strip()
        if not cleaned:
            raise OpenRouterResponseError("OpenRouter returned an empty message.")
        return cleaned

    if isinstance(content, list):
        parts: list[str] = []
        for item in content:
            if not isinstance(item, dict):
                continue
            text = item.get("text")
            if isinstance(text, str) and text.strip():
                parts.append(text.strip())
                continue
            nested_content = item.get("content")
            if isinstance(nested_content, str) and nested_content.strip():
                parts.append(nested_content.strip())
        joined = "\n".join(parts).strip()
        if joined:
            return joined

    raise OpenRouterResponseError("OpenRouter message content was not parseable text.")
