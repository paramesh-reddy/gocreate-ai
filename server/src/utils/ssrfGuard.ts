const ALLOWED_EXACT_HOSTS = new Set([
  "fal.media",
  "fal.ai",
  "storage.googleapis.com",
]);

const ALLOWED_HOST_SUFFIXES = [".fal.media", ".fal.ai"];

function isBlockedHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === "localhost" ||
    lower === "0.0.0.0" ||
    lower === "::1" ||
    lower.endsWith(".local") ||
    lower.endsWith(".internal")
  ) {
    return true;
  }

  // Block private IPv4 ranges
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(lower);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      return true;
    }
  }

  return false;
}

export function validateAllowedMediaUrl(rawUrl: string): URL | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:") {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (isBlockedHostname(host)) {
    return null;
  }

  const isExactAllowed = ALLOWED_EXACT_HOSTS.has(host);
  const isSuffixAllowed = ALLOWED_HOST_SUFFIXES.some((suffix) =>
    host.endsWith(suffix)
  );

  if (!isExactAllowed && !isSuffixAllowed) {
    return null;
  }

  if (
    host === "storage.googleapis.com" &&
    !parsed.pathname.toLowerCase().startsWith("/fal")
  ) {
    return null;
  }

  return parsed;
}
