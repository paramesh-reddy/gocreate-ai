import ipaddress
from urllib.parse import urlparse

ALLOWED_EXACT_HOSTS = {"fal.media", "fal.ai", "storage.googleapis.com"}
ALLOWED_HOST_SUFFIXES = (".fal.media", ".fal.ai")


def _is_blocked_hostname(hostname: str) -> bool:
    lower = hostname.lower()
    if (
        lower in {"localhost", "0.0.0.0", "::1"}
        or lower.endswith(".local")
        or lower.endswith(".internal")
    ):
        return True

    try:
        ip = ipaddress.ip_address(lower)
        if (
            ip.is_private
            or ip.is_loopback
            or ip.is_link_local
            or ip.is_multicast
            or ip.is_reserved
            or ip.is_unspecified
        ):
            return True
    except ValueError:
        pass

    return False


def validate_allowed_media_url(raw_url: str) -> str | None:
    try:
        parsed = urlparse(raw_url)
    except ValueError:
        return None

    if parsed.scheme != "https" or not parsed.hostname:
        return None

    host = parsed.hostname.lower()
    if _is_blocked_hostname(host):
        return None

    is_exact = host in ALLOWED_EXACT_HOSTS
    is_suffix = any(host.endswith(suffix) for suffix in ALLOWED_HOST_SUFFIXES)

    if not is_exact and not is_suffix:
        return None

    if host == "storage.googleapis.com" and not parsed.path.lower().startswith("/fal"):
        return None

    return parsed.geturl()
