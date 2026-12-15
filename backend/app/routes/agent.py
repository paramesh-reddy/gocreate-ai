import time
import httpx
from fastapi import APIRouter, Depends, File, HTTPException, Query, Response, UploadFile
from fastapi.responses import StreamingResponse
from app.middleware.rate_limiter import enforce_rate_limit
from app.schemas import AnswerRequest, CancelRequest, ChatRequest, HealthResponse
from app.services.fal_agent_client import (
    fetch_agent_health,
    post_fal_agent_json,
    stream_fal_agent_sse,
    upload_to_fal_agent,
)
from app.utils.image_validation import (
    ALLOWED_IMAGE_MIME_TYPES,
    MAX_IMAGE_BYTES,
    has_valid_image_magic_bytes,
)
from app.utils.ssrf_guard import validate_allowed_media_url

router = APIRouter(prefix="/api", tags=["agent"])


@router.get("/health", response_model=HealthResponse)
async def get_health() -> dict[str, object]:
    return await fetch_agent_health()


@router.post("/agent/chat", dependencies=[Depends(enforce_rate_limit)])
async def chat_stream(body: ChatRequest) -> StreamingResponse:
    payload = body.model_dump(exclude_none=True)
    return StreamingResponse(
        stream_fal_agent_sse("/chat", payload),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.post("/agent/answer", dependencies=[Depends(enforce_rate_limit)])
async def answer_stream(body: AnswerRequest) -> StreamingResponse:
    payload = body.model_dump(exclude_none=True)
    return StreamingResponse(
        stream_fal_agent_sse("/answer", payload),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.post("/agent/cancel", dependencies=[Depends(enforce_rate_limit)])
async def cancel_generation(body: CancelRequest) -> dict[str, object]:
    return await post_fal_agent_json("/cancel", body.model_dump())


@router.post("/agent/upload", dependencies=[Depends(enforce_rate_limit)])
async def upload_reference_image(image: UploadFile = File(...)) -> dict[str, object]:
    content_type = (image.content_type or "").lower()
    if content_type not in ALLOWED_IMAGE_MIME_TYPES:
        raise HTTPException(
            status_code=400,
            detail={
                "code": "INVALID_FILE_TYPE",
                "message": "Please upload a valid PNG, JPEG, or WebP image.",
                "retryable": False,
            },
        )

    data = await image.read(MAX_IMAGE_BYTES + 1)
    if len(data) > MAX_IMAGE_BYTES:
        raise HTTPException(
            status_code=400,
            detail={
                "code": "FILE_TOO_LARGE",
                "message": "Uploaded image must be 10 MB or smaller.",
                "retryable": False,
            },
        )

    if not has_valid_image_magic_bytes(data, content_type):
        raise HTTPException(
            status_code=400,
            detail={
                "code": "INVALID_FILE_CONTENT",
                "message": "The uploaded file does not match a valid PNG, JPEG, or WebP image.",
                "retryable": False,
            },
        )

    safe_name = (image.filename or "reference.png")[:120]
    return await upload_to_fal_agent(data, safe_name, content_type)


@router.get("/agent/download")
async def download_generated_image(url: str = Query(..., min_length=1)) -> Response:
    validated_url = validate_allowed_media_url(url)
    if validated_url is None:
        raise HTTPException(
            status_code=400,
            detail={
                "code": "INVALID_DOWNLOAD_URL",
                "message": "The requested image URL is invalid or not from an allowed media host.",
                "retryable": False,
            },
        )

    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            upstream = await client.get(validated_url)
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=502,
            detail={
                "code": "DOWNLOAD_FAILED",
                "message": "Failed to download the image. Please try again.",
                "retryable": True,
            },
        ) from exc

    if upstream.status_code != 200:
        raise HTTPException(
            status_code=502,
            detail={
                "code": "DOWNLOAD_FAILED",
                "message": "Could not retrieve the generated image for download.",
                "retryable": True,
            },
        )

    content_type = upstream.headers.get("content-type", "image/png")
    ext = (
        "jpg"
        if "jpeg" in content_type
        else "webp"
        if "webp" in content_type
        else "png"
    )
    filename = f"gocreate-{int(time.time() * 1000)}.{ext}"

    return Response(
        content=upstream.content,
        media_type=content_type,
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Content-Length": str(len(upstream.content)),
        },
    )
