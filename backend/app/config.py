import os
from dataclasses import dataclass
from dotenv import load_dotenv

load_dotenv()


@dataclass(frozen=True)
class Settings:
    port: int
    fal_agent_url: str
    allowed_origins: list[str]
    agent_timeout_seconds: float
    rate_limit_per_minute: int


def _parse_int(raw: str | None, default: int, minimum: int, maximum: int) -> int:
    try:
        val = int(raw) if raw is not None else default
    except ValueError:
        return default
    return max(minimum, min(val, maximum))


def get_settings() -> Settings:
    raw_origins = os.getenv(
        "ALLOWED_ORIGINS",
        "http://localhost:3000,http://localhost:5173",
    )
    origins = [o.strip() for o in raw_origins.split(",") if o.strip()]

    return Settings(
        port=_parse_int(os.getenv("FASTAPI_PORT") or os.getenv("PORT"), 8000, 1, 65535),
        fal_agent_url=os.getenv("FAL_AGENT_URL", "http://127.0.0.1:4001").rstrip("/"),
        allowed_origins=origins,
        agent_timeout_seconds=float(
            _parse_int(os.getenv("AGENT_TIMEOUT_SECONDS"), 180, 10, 300)
        ),
        rate_limit_per_minute=_parse_int(
            os.getenv("RATE_LIMIT_PER_MINUTE"), 30, 1, 300
        ),
    )
