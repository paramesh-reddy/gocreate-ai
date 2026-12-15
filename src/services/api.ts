import type {
  AgentAnswerPayload,
  ApiErrorPayload,
  CreativeSettings,
  SerializedAgentSnapshot,
  ServerHealth,
} from "../types/chat";

export class ApiClientError extends Error {
  readonly code: string;
  readonly retryable: boolean;
  readonly status?: number;

  constructor(payload: ApiErrorPayload, status?: number) {
    super(payload.message);
    this.name = "ApiClientError";
    this.code = payload.code;
    this.retryable = payload.retryable;
    this.status = status;
  }
}

async function parseErrorResponse(res: Response): Promise<ApiClientError> {
  try {
    const json = (await res.json()) as { error?: Partial<ApiErrorPayload> };
    if (json?.error?.message) {
      return new ApiClientError(
        {
          code: json.error.code ?? "API_ERROR",
          message: json.error.message,
          retryable: json.error.retryable ?? res.status >= 500,
        },
        res.status
      );
    }
  } catch {
    // ignore JSON parse failure
  }

  return new ApiClientError(
    {
      code: "HTTP_ERROR",
      message: `Request failed with status ${res.status}.`,
      retryable: res.status >= 500,
    },
    res.status
  );
}

async function consumeSseStream(
  res: Response,
  callbacks: {
    onSnapshot: (snapshot: SerializedAgentSnapshot) => void;
    onError: (error: ApiErrorPayload) => void;
    onDone: () => void;
  }
): Promise<void> {
  if (!res.body) {
    throw new ApiClientError({
      code: "STREAM_UNAVAILABLE",
      message: "Streaming response body is unavailable.",
      retryable: true,
    });
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const processFrame = (frame: string) => {
    const lines = frame.split("\n");
    let eventName = "message";
    const dataLines: string[] = [];

    for (const line of lines) {
      if (line.startsWith("event:")) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trim());
      }
    }

    if (dataLines.length === 0) return;
    const rawData = dataLines.join("\n");

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawData);
    } catch {
      return;
    }

    if (eventName === "snapshot") {
      callbacks.onSnapshot(parsed as SerializedAgentSnapshot);
    } else if (eventName === "error") {
      callbacks.onError(parsed as ApiErrorPayload);
    } else if (eventName === "done") {
      callbacks.onDone();
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split("\n\n");
    buffer = frames.pop() ?? "";

    for (const frame of frames) {
      if (frame.trim()) {
        processFrame(frame);
      }
    }
  }

  if (buffer.trim()) {
    processFrame(buffer);
  }
}

export async function fetchHealth(): Promise<ServerHealth> {
  const res = await fetch("/api/health");
  if (!res.ok) {
    throw await parseErrorResponse(res);
  }
  return (await res.json()) as ServerHealth;
}

export async function uploadReferenceImage(file: File): Promise<{
  url: string;
  mimeType: string;
  size: number;
  name: string;
}> {
  const formData = new FormData();
  formData.append("image", file);

  const res = await fetch("/api/agent/upload", {
    method: "POST",
    body: formData,
  });

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  return (await res.json()) as {
    url: string;
    mimeType: string;
    size: number;
    name: string;
  };
}

export async function streamChatTurn(
  params: {
    prompt: string;
    conversationId?: string;
    imageUrl?: string;
    preferences?: CreativeSettings;
    signal?: AbortSignal;
  },
  callbacks: {
    onSnapshot: (snapshot: SerializedAgentSnapshot) => void;
    onError: (error: ApiErrorPayload) => void;
    onDone: () => void;
  }
): Promise<void> {
  const res = await fetch("/api/agent/chat", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      prompt: params.prompt,
      conversationId: params.conversationId,
      imageUrl: params.imageUrl,
      preferences: params.preferences,
    }),
    signal: params.signal,
  });

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  await consumeSseStream(res, callbacks);
}

export async function streamAnswerTurn(
  params: {
    responseId: string;
    inputRequestId: string;
    answer: AgentAnswerPayload;
    signal?: AbortSignal;
  },
  callbacks: {
    onSnapshot: (snapshot: SerializedAgentSnapshot) => void;
    onError: (error: ApiErrorPayload) => void;
    onDone: () => void;
  }
): Promise<void> {
  const res = await fetch("/api/agent/answer", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      responseId: params.responseId,
      inputRequestId: params.inputRequestId,
      answer: params.answer,
    }),
    signal: params.signal,
  });

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  await consumeSseStream(res, callbacks);
}

export async function cancelAgentGeneration(responseId: string): Promise<void> {
  const res = await fetch("/api/agent/cancel", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ responseId }),
  });

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }
}

export function buildDownloadUrl(imageUrl: string): string {
  return `/api/agent/download?url=${encodeURIComponent(imageUrl)}`;
}
