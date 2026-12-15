ALLOWED_IMAGE_MIME_TYPES = {"image/png", "image/jpeg", "image/webp"}
MAX_IMAGE_BYTES = 10 * 1024 * 1024  # 10 MB


def has_valid_image_magic_bytes(data: bytes, mime_type: str) -> bool:
    if len(data) < 12:
        return False

    if mime_type == "image/png":
        return data[:4] == b"\x89PNG"

    if mime_type == "image/jpeg":
        return data[:3] == b"\xff\xd8\xff"

    if mime_type == "image/webp":
        return data[:4] == b"RIFF" and data[8:12] == b"WEBP"

    return False
