from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime configuration, read from environment variables (or a local .env file)."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    supabase_url: str = ""
    supabase_anon_key: str = ""
    # Direct Postgres connection (local Supabase: postgresql://postgres:postgres@127.0.0.1:54322/postgres).
    database_url: str = ""
    jwt_audience: str = "authenticated"
    # Any OpenAI-compatible provider. Local: LM Studio http://localhost:1234/v1 + openai/gpt-oss-20b.
    llm_base_url: str = ""
    llm_model: str = ""
    llm_api_key: str = ""
    # Optional: a second model with its own quota, used when the main one is rate limited.
    llm_fallback_model: str = ""
    # Optional: "low" | "medium" | "high" for reasoning models (gpt-oss); fewer tokens per call.
    llm_reasoning_effort: str = ""
    cors_origins: list[str] = ["http://localhost:3000"]

    @property
    def jwt_issuer(self) -> str:
        return f"{self.supabase_url}/auth/v1"

    @property
    def jwks_url(self) -> str:
        return f"{self.supabase_url}/auth/v1/.well-known/jwks.json"


@lru_cache
def get_settings() -> Settings:
    return Settings()
