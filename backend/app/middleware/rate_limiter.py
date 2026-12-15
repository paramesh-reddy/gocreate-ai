import asyncio
import time
from collections import defaultdict, deque
from fastapi import HTTPException, Request
from app.config import get_settings


class SlidingWindowRateLimiter:
    def __init__(self, max_requests: int, window_seconds: int = 60) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = asyncio.Lock()

    async def check(self, client_ip: str) -> None:
        now = time.monotonic()
        cutoff = now - self.window_seconds

        async with self._lock:
            bucket = self._hits[client_ip]
            while bucket and bucket[0] < cutoff:
                bucket.popleft()

            if len(bucket) >= self.max_requests:
                raise HTTPException(
                    status_code=429,
                    detail={
                        "code": "RATE_LIMITED",
                        "message": "Too many creative requests. Please wait a minute and try again.",
                        "retryable": True,
                    },
                )

            bucket.append(now)


_settings = get_settings()
_limiter = SlidingWindowRateLimiter(max_requests=_settings.rate_limit_per_minute)


async def enforce_rate_limit(request: Request) -> None:
    forwarded_for = request.headers.get("x-forwarded-for")
    if forwarded_for:
        client_ip = forwarded_for.split(",")[0].strip()
    elif request.client and request.client.host:
        client_ip = request.client.host
    else:
        client_ip = "unknown"

    await _limiter.check(client_ip)
