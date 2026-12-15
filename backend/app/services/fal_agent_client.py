import json
from collections.abc import AsyncIterator
import httpx
from fastapi import HTTPException
from app.config import get_settings


def _error_detail(code: str, message: str, retryable: bool) -> dict[str, object]:
    return {"code": code, "message": message, "retryable": retryable}


def _extract_upstream_error(body: bytes, fallback_status: int) -> tuple[int, dict[str, object]]:
    try:
        parsed = json.loads(body.decode("utf-8"))
        err = parsed.get("error")
        if isinstance(err, dict) and isinstance(err.get("message"), str):
            return fallback_status, {
                "code": str(err.get("code", "AGENT_ERROR")),
                "message": err["message"],
                "retryable": bool(err.get("retryable", fallback_status >= 500)),
            }
    except Exception:
        pass

    return fallback_status, _error_detail(
        "AGENT_ERROR",
        "The fal-agent service returned an error.",
        fallback_status >= 500,
    )


async def fetch_agent_health() -> dict[str, object]:
    settings = get_settings()
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.get(f"{settings.fal_agent_url}/health")
            if resp.status_code == 200:
                data = resp.json()
                return {
                    "status": "ok",
                    "falConfigured": bool(data.get("falConfigured", False)),
                    "backend": "fastapi",
                }
    except httpx.HTTPError:
        pass

    return {
        "status": "degraded",
        "falConfigured": False,
        "backend": "fastapi",
    }


async def stream_fal_agent_sse(
    path: str,
    payload: dict[str, object],
) -> AsyncIterator[bytes]:
    settings = get_settings()
    timeout = httpx.Timeout(
        connect=10.0,
        read=settings.agent_timeout_seconds,
        write=15.0,
        pool=10.0,
    )

    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            async with client.stream(
                "POST",
                f"{settings.fal_agent_url}{path}",
                json=payload,
                headers={"Accept": "text/event-stream"},
            ) as resp:
                if resp.status_code >= 400:
                    raw_body = await resp.aread()
                    status, detail = _extract_upstream_error(raw_body, resp.status_code)
                    error_event = json.dumps(detail)
                    yield f"event: error\ndata: {error_event}\n\n".encode("utf-8")
                    return

                async for chunk in resp.aiter_raw():
                    if chunk:
                        yield chunk
    except httpx.TimeoutException:
        detail = _error_detail(
            "TIMEOUT",
            "The creative agent timed out while processing your request. Please try again.",
            True,
        )
        yield f"event: error\ndata: {json.dumps(detail)}\n\n".encode("utf-8")
    except httpx.HTTPError:
        detail = _error_detail(
            "FAL_AGENT_UNAVAILABLE",
            "Could not reach the fal-agent TypeScript service. Ensure it is running on FAL_AGENT_URL.",
            True,
        )
        yield f"event: error\ndata: {json.dumps(detail)}\n\n".encode("utf-8")


async def post_fal_agent_json(
    path: str,
    payload: dict[str, object],
) -> dict[str, object]:
    settings = get_settings()
    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.post(
                f"{settings.fal_agent_url}{path}",
                json=payload,
            )
    except httpx.TimeoutException as exc:
        raise HTTPException(
            status_code=504,
            detail=_error_detail(
                "TIMEOUT",
                "Timed out communicating with the fal-agent service.",
                True,
            ),
        ) from exc
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=502,
            detail=_error_detail(
                "FAL_AGENT_UNAVAILABLE",
                "Could not reach the fal-agent TypeScript service.",
                True,
            ),
        ) from exc

    if resp.status_code >= 400:
        status, detail = _extract_upstream_error(resp.content, resp.status_code)
        raise HTTPException(status_code=status, detail=detail)

    return resp.json()


async def upload_to_fal_agent(
    file_bytes: bytes,
    filename: str,
    mime_type: str,
) -> dict[str, object]:
    settings = get_settings()
    files = {"image": (filename, file_bytes, mime_type)}

    try:
        async with httpx.AsyncClient(timeout=45.0) as client:
            resp = await client.post(
                f"{settings.fal_agent_url}/upload",
                files=files,
            )
    except httpx.TimeoutException as exc:
        raise HTTPException(
            status_code=504,
            detail=_error_detail(
                "UPLOAD_TIMEOUT",
                "Image upload timed out. Please try again.",
                True,
            ),
        ) from exc
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=502,
            detail=_error_detail(
                "FAL_AGENT_UNAVAILABLE",
                "Could not reach the fal-agent service to upload the image.",
                True,
            ),
        ) from exc

    if resp.status_code >= 400:
        status, detail = _extract_upstream_error(resp.content, resp.status_code)
        raise HTTPException(status_code=status, detail=detail)

    return resp.json()
