"""Provider-agnostic LLM access through the OpenAI-compatible API.

The same client talks to LM Studio or Ollama locally and to free hosted tiers
(Gemini's OpenAI-compatible endpoint, Groq, OpenRouter) remotely. The provider is
chosen with LLM_BASE_URL, LLM_MODEL and LLM_API_KEY; nothing else changes.
"""

import json
from typing import Annotated, Any, Protocol

from fastapi import Depends, HTTPException, status
from openai import OpenAI, OpenAIError

from app.config import Settings, get_settings


class LLMError(Exception):
    pass


class LLM(Protocol):
    def complete_json(self, system: str, user: str) -> dict: ...
    def chat(self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]) -> Any: ...


class OpenAICompatibleLLM:
    def __init__(self, base_url: str, model: str, api_key: str):
        # Local servers accept any key; hosted ones need a real one.
        self.client = OpenAI(base_url=base_url, api_key=api_key or "not-needed", timeout=120, max_retries=0)
        self.model = model

    def complete_json(self, system: str, user: str) -> dict:
        """Asks for JSON in the prompt and parses it.

        No grammar-constrained response_format: it degrades reasoning models such as
        gpt-oss (missed deadlines, truncated output). Callers validate the result.
        """
        try:
            response = self.client.chat.completions.create(
                model=self.model,
                temperature=0,
                max_tokens=4000,  # includes reasoning tokens; bounds runaway generations
                messages=[{"role": "system", "content": system}, {"role": "user", "content": user}],
            )
            content = response.choices[0].message.content or ""
            return json.loads(content[content.index("{") : content.rindex("}") + 1])
        except (OpenAIError, json.JSONDecodeError, ValueError, IndexError) as error:
            raise LLMError(str(error)) from error

    def chat(self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]) -> Any:
        try:
            response = self.client.chat.completions.create(
                model=self.model, temperature=0, max_tokens=4000, messages=messages, tools=tools
            )
            return response.choices[0].message
        except (OpenAIError, IndexError) as error:
            raise LLMError(str(error)) from error


def get_llm(settings: Annotated[Settings, Depends(get_settings)]) -> LLM:
    if not settings.llm_base_url or not settings.llm_model:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "AI provider is not configured")
    return OpenAICompatibleLLM(settings.llm_base_url, settings.llm_model, settings.llm_api_key)


LLMDep = Annotated[LLM, Depends(get_llm)]
