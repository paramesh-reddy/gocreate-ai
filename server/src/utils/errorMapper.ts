import { ApiError, ValidationError } from "@fal-ai/client";

export interface MappedAppError {
  status: number;
  code: string;
  message: string;
  retryable: boolean;
}

function extractHttpStatus(err: unknown): number | undefined {
  if (!err || typeof err !== "object") return undefined;
  const record = err as Record<string, unknown>;
  if (typeof record.status === "number") return record.status;
  if (record.cause && typeof record.cause === "object") {
    const causeRecord = record.cause as Record<string, unknown>;
    if (typeof causeRecord.status === "number") return causeRecord.status;
  }
  return undefined;
}

function extractMessage(err: unknown): string {
  if (err instanceof Error) {
    if (err.cause instanceof Error && err.cause.message) {
      return `${err.message} (${err.cause.message})`;
    }
    return err.message;
  }
  if (typeof err === "string") return err;
  return "An unexpected error occurred.";
}

export function mapFalError(err: unknown): MappedAppError {
  const status = extractHttpStatus(err);
  const rawMessage = extractMessage(err);
  const lower = rawMessage.toLowerCase();

  if (
    err instanceof Error &&
    (err.name === "TimeoutError" || lower.includes("timed out"))
  ) {
    return {
      status: 504,
      code: "TIMEOUT",
      message:
        "The creative agent timed out while processing your request. Please try again.",
      retryable: true,
    };
  }

  if (
    err instanceof Error &&
    (err.name === "AbortError" || lower.includes("aborted"))
  ) {
    return {
      status: 499,
      code: "ABORTED",
      message: "The request was cancelled.",
      retryable: true,
    };
  }

  if (
    status === 402 ||
    lower.includes("insufficient") ||
    lower.includes("credit") ||
    lower.includes("balance") ||
    lower.includes("exhausted") ||
    lower.includes("billing")
  ) {
    return {
      status: 402,
      code: "INSUFFICIENT_CREDITS",
      message:
        "Your fal.ai account does not have enough credits to complete this generation. Please top up your balance at fal.ai/dashboard/billing.",
      retryable: false,
    };
  }

  if (
    status === 401 ||
    status === 403 ||
    lower.includes("unauthorized") ||
    lower.includes("invalid api key") ||
    lower.includes("invalid key") ||
    lower.includes("permission") ||
    lower.includes("forbidden")
  ) {
    return {
      status: 401,
      code: "INVALID_API_KEY",
      message:
        "Authentication with fal.ai failed. Verify that FAL_KEY is valid and created with the AGENT permission preset.",
      retryable: false,
    };
  }

  if (status === 429 || lower.includes("rate limit") || lower.includes("too many requests")) {
    return {
      status: 429,
      code: "RATE_LIMITED",
      message:
        "fal.ai rate limit reached. Please wait a few seconds and retry.",
      retryable: true,
    };
  }

  if (err instanceof ValidationError || status === 400 || status === 422) {
    return {
      status: 400,
      code: "VALIDATION_ERROR",
      message:
        "The agent could not accept this input. Please check your prompt or attachment and try again.",
      retryable: false,
    };
  }

  if (
    err instanceof ApiError &&
    status !== undefined &&
    status >= 500
  ) {
    return {
      status: 502,
      code: "UPSTREAM_ERROR",
      message:
        "fal.ai encountered a temporary service error. Please retry in a moment.",
      retryable: true,
    };
  }

  if (
    lower.includes("fetch failed") ||
    lower.includes("econnrefused") ||
    lower.includes("enotfound") ||
    lower.includes("network")
  ) {
    return {
      status: 502,
      code: "NETWORK_ERROR",
      message:
        "Unable to connect to fal.ai services. Please check network connectivity and try again.",
      retryable: true,
    };
  }

  return {
    status: status && status >= 400 && status < 600 ? status : 500,
    code: "AGENT_ERROR",
    message:
      "The creative agent encountered an issue while generating your image. Please try again.",
    retryable: true,
  };
}
