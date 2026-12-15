import "dotenv/config";
import express, { type Request, type Response } from "express";
import multer from "multer";
import {
  ApiError,
  ValidationError,
  createFalClient,
  type AgentAnswer,
  type AgentGenerationSettingsOverrides,
  type AgentOperation,
  type AgentRequest,
  type AgentResponseView,
} from "@fal-ai/client";
import { z } from "zod";

const PORT = Number(process.env.FAL_AGENT_PORT ?? "4001");
const TIMEOUT_MS = Number(process.env.AGENT_TIMEOUT_MS ?? "180000");

function getFalKey(): string | null {
  const key = process.env.FAL_KEY?.trim() ?? "";
  if (!key || key === "YOUR_API_KEY" || key === "MY_FAL_KEY") return null;
  return key;
}

function getAgentClient() {
  const key = getFalKey();
  if (!key) throw new Error("FAL_KEY_MISSING");
  return createFalClient({ credentials: key });
}

function deriveStageLabel(response: AgentResponseView): string {
  if (response.status === "failed") return "Generation failed";
  if (response.status === "cancelled" || response.fal.phase === "cancelling") {
    return "Generation cancelled";
  }
  if (
    response.fal.phase === "waiting_for_input" &&
    response.pending_inputs.length > 0
  ) {
    return response.pending_inputs[0].kind === "approval"
      ? "Waiting for your approval..."
      : "Clarification needed to continue...";
  }
  if (response.status === "completed") {
    const hasImages = response.artifacts.some(
      (a) => a.media_type === "image" || (a.files && a.files.length > 0)
    );
    return hasImages ? "Your image is ready!" : "Response complete";
  }
  if (response.status === "queued" || response.fal.phase === "queued") {
    return "Understanding your request...";
  }

  const activeOp = response.output
    .filter((item): item is AgentOperation => item.type === "fal.operation")
    .find((op) => op.status === "in_progress" || op.status === "queued");

  if (activeOp) {
    if (activeOp.progress?.message) return activeOp.progress.message;
    const text = `${activeOp.kind} ${activeOp.name}`.toLowerCase();
    if (text.includes("image") || text.includes("generate") || text.includes("flux")) {
      return "Generating your image...";
    }
    return `Running ${activeOp.name}...`;
  }

  return "Working on your request...";
}

function serializeSnapshot(response: AgentResponseView) {
  return {
    responseId: response.id,
    conversationId: response.fal.conversation_id,
    status: response.status,
    phase: response.fal.phase,
    sequenceNumber: response.fal.sequence_number,
    stageLabel: deriveStageLabel(response),
    outputText: response.output_text,
    operations: response.output
      .filter((item): item is AgentOperation => item.type === "fal.operation")
      .map((op) => ({
        id: op.id,
        kind: op.kind,
        name: op.name,
        status: op.status,
        progressMessage: op.progress?.message,
      })),
    artifacts: response.artifacts.map((art) => ({
      id: art.id,
      kind: art.kind,
      mediaType: art.media_type,
      files: (art.files ?? []).map((file) => ({
        role: file.role,
        url: file.url,
        mimeType: file.mime_type,
      })),
      prompt:
        typeof art.metadata?.prompt === "string"
          ? art.metadata.prompt
          : undefined,
    })),
    pendingInputs: response.pending_inputs,
    error: response.error
      ? { code: response.error.code, message: response.error.message }
      : null,
  };
}

function mapError(err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  const lower = message.toLowerCase();
  const status =
    err && typeof err === "object" && "status" in err && typeof err.status === "number"
      ? err.status
      : undefined;

  if (status === 402 || lower.includes("credit") || lower.includes("insufficient")) {
    return {
      status: 402,
      code: "INSUFFICIENT_CREDITS",
      message: "Insufficient fal.ai credits. Please top up your account.",
      retryable: false,
    };
  }
  if (status === 401 || status === 403 || lower.includes("unauthorized")) {
    return {
      status: 401,
      code: "INVALID_API_KEY",
      message: "Invalid FAL_KEY or missing AGENT permission preset.",
      retryable: false,
    };
  }
  if (status === 429) {
    return {
      status: 429,
      code: "RATE_LIMITED",
      message: "fal.ai rate limit reached. Please retry shortly.",
      retryable: true,
    };
  }
  if (err instanceof ValidationError || status === 400 || status === 422) {
    return {
      status: 400,
      code: "VALIDATION_ERROR",
      message: "Invalid request parameters for fal Agent.",
      retryable: false,
    };
  }
  if (err instanceof ApiError && status && status >= 500) {
    return {
      status: 502,
      code: "UPSTREAM_ERROR",
      message: "Temporary fal.ai service error. Please retry.",
      retryable: true,
    };
  }
  return {
    status: 500,
    code: "AGENT_ERROR",
    message: "The creative agent encountered an error. Please try again.",
    retryable: true,
  };
}

const chatSchema = z.object({
  prompt: z.string().trim().min(1).max(4000),
  conversationId: z.string().min(1).optional(),
  imageUrl: z.string().url().optional(),
  preferences: z
    .object({
      aspectRatio: z
        .enum(["auto", "1:1", "16:9", "9:16", "4:3", "3:2", "2:3", "21:9"])
        .optional(),
      resolution: z.enum(["auto", "720p", "1080p", "2K", "4K"]).optional(),
      reviewBeforeGenerating: z.boolean().optional(),
    })
    .optional(),
});

const answerSchema = z.object({
  responseId: z.string().min(1),
  inputRequestId: z.string().min(1),
  answer: z.union([
    z.object({
      kind: z.literal("answers"),
      answers: z.array(
        z.object({
          question_id: z.string().min(1),
          selected_option_ids: z.array(z.string()),
          text: z.string().optional(),
        })
      ),
    }),
    z.object({
      kind: z.literal("approval"),
      decision: z.enum(["approve", "reject"]),
    }),
  ]),
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
});

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "1mb" }));

app.get("/health", (_req: Request, res: Response) => {
  res.json({ status: "ok", falConfigured: getFalKey() !== null });
});

app.post("/chat", async (req: Request, res: Response) => {
  if (!getFalKey()) {
    res.status(503).json({
      error: {
        code: "FAL_KEY_MISSING",
        message: "FAL_KEY is not configured in fal-agent environment.",
        retryable: false,
      },
    });
    return;
  }

  const parsed = chatSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: {
        code: "INVALID_REQUEST",
        message: parsed.error.issues[0]?.message ?? "Invalid chat request.",
        retryable: false,
      },
    });
    return;
  }

  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  const controller = new AbortController();
  req.on("close", () => controller.abort());

  try {
    const client = getAgentClient();
    const prefs = parsed.data.preferences;
    const overrides: AgentGenerationSettingsOverrides = {};
    if (prefs) {
      overrides.preferences = {};
      if (prefs.aspectRatio && prefs.aspectRatio !== "auto") {
        overrides.preferences.aspect_ratio = prefs.aspectRatio;
      }
      if (prefs.resolution && prefs.resolution !== "auto") {
        overrides.preferences.resolution = prefs.resolution;
      }
      if (typeof prefs.reviewBeforeGenerating === "boolean") {
        overrides.reviewBeforeGenerating = prefs.reviewBeforeGenerating;
      }
    }

    const input: AgentRequest["input"] = parsed.data.imageUrl
      ? [
          {
            role: "user",
            content: [
              { type: "input_text", text: parsed.data.prompt },
              { type: "input_image", image_url: parsed.data.imageUrl },
            ],
          },
        ]
      : parsed.data.prompt;

    const request: AgentRequest = {
      input,
      ...(parsed.data.conversationId
        ? { conversation: parsed.data.conversationId }
        : {}),
      fal: {
        on_ambiguity: "ask",
        ...(Object.keys(overrides).length > 0
          ? { generation_settings_overrides: overrides }
          : {}),
      },
    };

    for await (const snapshot of client.agent.stream(request, {
      signal: controller.signal,
      timeoutMs: TIMEOUT_MS,
    })) {
      res.write(`event: snapshot\ndata: ${JSON.stringify(serializeSnapshot(snapshot))}\n\n`);
    }
    res.write(`event: done\ndata: {}\n\n`);
  } catch (err) {
    if (!controller.signal.aborted) {
      res.write(`event: error\ndata: ${JSON.stringify(mapError(err))}\n\n`);
    }
  } finally {
    if (!res.writableEnded) res.end();
  }
});

app.post("/answer", async (req: Request, res: Response) => {
  if (!getFalKey()) {
    res.status(503).json({
      error: {
        code: "FAL_KEY_MISSING",
        message: "FAL_KEY is not configured in fal-agent environment.",
        retryable: false,
      },
    });
    return;
  }

  const parsed = answerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: {
        code: "INVALID_REQUEST",
        message: "Invalid answer payload.",
        retryable: false,
      },
    });
    return;
  }

  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  const controller = new AbortController();
  req.on("close", () => controller.abort());

  try {
    const client = getAgentClient();
    const updated = await client.agent.responses.answer(
      parsed.data.responseId,
      {
        input_request_id: parsed.data.inputRequestId,
        answer: parsed.data.answer as AgentAnswer,
      },
      { signal: controller.signal }
    );
    res.write(`event: snapshot\ndata: ${JSON.stringify(serializeSnapshot(updated))}\n\n`);

    for await (const snapshot of client.agent.responses.stream(
      parsed.data.responseId,
      { signal: controller.signal, timeoutMs: TIMEOUT_MS }
    )) {
      res.write(`event: snapshot\ndata: ${JSON.stringify(serializeSnapshot(snapshot))}\n\n`);
    }
    res.write(`event: done\ndata: {}\n\n`);
  } catch (err) {
    if (!controller.signal.aborted) {
      res.write(`event: error\ndata: ${JSON.stringify(mapError(err))}\n\n`);
    }
  } finally {
    if (!res.writableEnded) res.end();
  }
});

app.post("/cancel", async (req: Request, res: Response) => {
  const responseId = typeof req.body?.responseId === "string" ? req.body.responseId : "";
  if (!responseId) {
    res.status(400).json({
      error: { code: "INVALID_REQUEST", message: "responseId is required.", retryable: false },
    });
    return;
  }
  try {
    const client = getAgentClient();
    const cancelled = await client.agent.responses.cancel(responseId);
    res.json({ snapshot: serializeSnapshot(cancelled) });
  } catch (err) {
    const mapped = mapError(err);
    res.status(mapped.status).json({ error: mapped });
  }
});

app.post("/upload", upload.single("image"), async (req: Request, res: Response) => {
  if (!req.file) {
    res.status(400).json({
      error: { code: "MISSING_FILE", message: "Image file is required.", retryable: false },
    });
    return;
  }
  try {
    const client = getAgentClient();
    const blob = new Blob([new Uint8Array(req.file.buffer)], {
      type: req.file.mimetype,
    });
    const url = await client.storage.upload(blob);
    res.json({
      url,
      mimeType: req.file.mimetype,
      size: req.file.size,
      name: req.file.originalname,
    });
  } catch (err) {
    const mapped = mapError(err);
    res.status(mapped.status).json({ error: mapped });
  }
});

app.listen(PORT, "127.0.0.1", () => {
  console.log(`fal-agent SDK service listening on http://127.0.0.1:${PORT}`);
});
