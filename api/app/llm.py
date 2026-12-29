"""Provider-agnostic LLM access through the OpenAI-compatible API.

The same client talks to LM Studio or Ollama locally and to free hosted tiers (Groq,
Gemini's OpenAI-compatible endpoint, OpenRouter) remotely, chosen with LLM_BASE_URL,
LLM_MODEL and LLM_API_KEY.

Free tiers have per-minute token limits, and the provider reserves max_tokens up front,
so every call asks for a budget that fits its use. A short rate limit is retried once; a
long one tries LLM_FALLBACK_MODEL (its own quota) and otherwise surfaces as HTTP 429 with
the wait, never as a generic failure.
"""

import json
import re
import time
from typing import Annotated, Any, Protocol

from fastapi import Depends, HTTPException, status
from openai import OpenAI, OpenAIError, RateLimitError

from app.config import Settings, get_settings
from app.errors import DomainError

RETRY_IF_WAIT_AT_MOST = 5.0
DEFAULT_MAX_TOKENS = 2000


class LLMError(Exception):
    pass


class AIRateLimited(DomainError):
    status_code = 429

    def __init__(self, retry_after: float):
        super().__init__("AI rate limited")
        self.retry_after = max(1, round(retry_after))


class LLM(Protocol):
    def complete_json(self, system: str, user: str, max_tokens: int = ...) -> dict: ...
    def complete_text(self, system: str, user: str, max_tokens: int = ...) -> str: ...
    def chat(self, messages: list[dict[str, Any]], tools: list[dict[str, Any]], max_tokens: int = ...) -> Any: ...


def _retry_after(error: RateLimitError) -> float:
    headers = getattr(error.response, "headers", {}) or {}
    try:
        return float(headers.get("retry-after"))
    except (TypeError, ValueError):
        pass
    match = re.search(r"try again in (?:(\d+)m)?([\d.]+)s", str(error))
    if match:
        return int(match.group(1) or 0) * 60 + float(match.group(2))
    return 30.0


class OpenAICompatibleLLM:
    def __init__(self, base_url: str, model: str, api_key: str, fallback_model: str = "",
                 reasoning_effort: str = ""):
        # Local servers accept any key; hosted ones need a real one. Retries are handled here.
        self.client = OpenAI(base_url=base_url, api_key=api_key or "not-needed", timeout=120, max_retries=0)
        self.models = [model] + ([fallback_model] if fallback_model and fallback_model != model else [])
        self.reasoning_effort = reasoning_effort
        self.sleep = time.sleep

    def _create(self, max_tokens: int, **request: Any) -> Any:
        extra = {"extra_body": {"reasoning_effort": self.reasoning_effort}} if self.reasoning_effort else {}
        waits: list[float] = []
        for model in self.models:
            for attempt in range(2):
                try:
                    return self.client.chat.completions.create(
                        model=model, temperature=0, max_tokens=max_tokens, **extra, **request
                    )
                except RateLimitError as error:
                    wait = _retry_after(error)
                    if attempt == 0 and wait <= RETRY_IF_WAIT_AT_MOST:
                        self.sleep(wait)
                        continue
                    waits.append(wait)
                    break  # long wait: try the fallback model, if any
                except OpenAIError as error:
                    raise LLMError(str(error)) from error
        raise AIRateLimited(min(waits))

    def complete_text(self, system: str, user: str, max_tokens: int = DEFAULT_MAX_TOKENS) -> str:
        response = self._create(
            max_tokens, messages=[{"role": "system", "content": system}, {"role": "user", "content": user}]
        )
        try:
            return response.choices[0].message.content or ""
        except (IndexError, AttributeError) as error:
            raise LLMError(str(error)) from error

    def complete_json(self, system: str, user: str, max_tokens: int = DEFAULT_MAX_TOKENS) -> dict:
        """Asks for JSON in the prompt and parses it (no grammar-constrained output: it degrades
        reasoning models such as gpt-oss). Callers validate the result."""
        content = self.complete_text(system, user, max_tokens)
        start, end = content.find("{"), content.rfind("}")
        if start == -1 or end <= start:
            raise LLMError("The model did not return a JSON object")
        try:
            return json.loads(content[start : end + 1])
        except json.JSONDecodeError as error:
            raise LLMError(str(error)) from error

    def chat(self, messages: list[dict[str, Any]], tools: list[dict[str, Any]],
             max_tokens: int = DEFAULT_MAX_TOKENS) -> Any:
        response = self._create(max_tokens, messages=messages, tools=tools)
        try:
            return response.choices[0].message
        except (IndexError, AttributeError) as error:
            raise LLMError(str(error)) from error


def get_llm(settings: Annotated[Settings, Depends(get_settings)]) -> LLM:
    if not settings.llm_base_url or not settings.llm_model:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "AI provider is not configured")
    return OpenAICompatibleLLM(
        settings.llm_base_url,
        settings.llm_model,
        settings.llm_api_key,
        fallback_model=settings.llm_fallback_model,
        reasoning_effort=settings.llm_reasoning_effort,
    )


LLMDep = Annotated[LLM, Depends(get_llm)]
