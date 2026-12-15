import type { Request, Response } from "express";
import { z } from "zod";
import { isFalConfigured } from "../config/env.ts";
import {
  cancelAgentResponse,
  streamAgentAnswer,
  streamAgentChat,
  uploadImageToFalStorage,
} from "../services/falAgentService.ts";
import { mapFalError } from "../utils/errorMapper.ts";
import { validateAllowedMediaUrl } from "../utils/ssrfGuard.ts";

const chatBodySchema = z.object({
  prompt: z
    .string()
    .trim()
    .min(1, "Please enter a prompt before sending.")
    .max(4000, "Prompt must be 4000 characters or fewer."),
  conversationId: z.string().trim().min(1).max(200).optional(),
  imageUrl: z
    .string()
    .url()
    .refine((url) => validateAllowedMediaUrl(url) !== null, {
      message: "Reference image URL must be a valid uploaded fal storage URL.",
    })
    .optional(),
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

const answerBodySchema = z.object({
  responseId: z.string().trim().min(1).max(200),
  inputRequestId: z.string().trim().min(1).max(200),
  answer: z.union([
    z.object({
      kind: z.literal("answers"),
      answers: z
        .array(
          z.object({
            question_id: z.string().min(1),
            selected_option_ids: z.array(z.string()),
            text: z.string().max(1000).optional(),
          })
        )
        .min(1),
    }),
    z.object({
      kind: z.literal("approval"),
      decision: z.enum(["approve", "reject"]),
    }),
  ]),
});

const cancelBodySchema = z.object({
  responseId: z.string().trim().min(1).max(200),
});

function hasValidImageMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 12) return false;

  // PNG: 89 50 4E 47
  if (mimeType === "image/png") {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    );
  }

  // JPEG: FF D8 FF
  if (mimeType === "image/jpeg") {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }

  // WebP: RIFF....WEBP
  if (mimeType === "image/webp") {
    return (
      buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      buffer.subarray(8, 12).toString("ascii") === "WEBP"
    );
  }

  return false;
}

function sendMissingKeyError(res: Response): void {
  res.status(503).json({
    error: {
      code: "FAL_KEY_MISSING",
      message:
        "FAL_KEY is not configured on the server. Add your fal.ai API key (with the AGENT permission preset) to the server environment and restart.",
      retryable: false,
    },
  });
}

function initSseResponse(res: Response): void {
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();
}

function writeSseEvent(res: Response, event: string, data: unknown): void {
  if (res.writableEnded) return;
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

export function getHealth(_req: Request, res: Response): void {
  res.json({
    status: "ok",
    falConfigured: isFalConfigured(),
  });
}

export async function handleChatStream(req: Request, res: Response): Promise<void> {
  if (!isFalConfigured()) {
    sendMissingKeyError(res);
    return;
  }

  const parsed = chatBodySchema.safeParse(req.body);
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

  initSseResponse(res);

  const abortController = new AbortController();
  const handleClose = () => {
    abortController.abort();
  };
  req.on("close", handleClose);

  try {
    await streamAgentChat({
      prompt: parsed.data.prompt,
      conversationId: parsed.data.conversationId,
      imageUrl: parsed.data.imageUrl,
      preferences: parsed.data.preferences,
      signal: abortController.signal,
      onSnapshot: (snapshot) => {
        writeSseEvent(res, "snapshot", snapshot);
      },
    });

    writeSseEvent(res, "done", {});
  } catch (err) {
    if (!abortController.signal.aborted) {
      const mapped = mapFalError(err);
      writeSseEvent(res, "error", mapped);
    }
  } finally {
    req.off("close", handleClose);
    if (!res.writableEnded) {
      res.end();
    }
  }
}

export async function handleAnswerStream(req: Request, res: Response): Promise<void> {
  if (!isFalConfigured()) {
    sendMissingKeyError(res);
    return;
  }

  const parsed = answerBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: {
        code: "INVALID_REQUEST",
        message: parsed.error.issues[0]?.message ?? "Invalid answer payload.",
        retryable: false,
      },
    });
    return;
  }

  initSseResponse(res);

  const abortController = new AbortController();
  const handleClose = () => {
    abortController.abort();
  };
  req.on("close", handleClose);

  try {
    await streamAgentAnswer({
      responseId: parsed.data.responseId,
      inputRequestId: parsed.data.inputRequestId,
      answer: parsed.data.answer,
      signal: abortController.signal,
      onSnapshot: (snapshot) => {
        writeSseEvent(res, "snapshot", snapshot);
      },
    });

    writeSseEvent(res, "done", {});
  } catch (err) {
    if (!abortController.signal.aborted) {
      const mapped = mapFalError(err);
      writeSseEvent(res, "error", mapped);
    }
  } finally {
    req.off("close", handleClose);
    if (!res.writableEnded) {
      res.end();
    }
  }
}

export async function handleCancelResponse(req: Request, res: Response): Promise<void> {
  if (!isFalConfigured()) {
    sendMissingKeyError(res);
    return;
  }

  const parsed = cancelBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: {
        code: "INVALID_REQUEST",
        message: "A valid responseId is required.",
        retryable: false,
      },
    });
    return;
  }

  try {
    const snapshot = await cancelAgentResponse(parsed.data.responseId);
    res.json({ snapshot });
  } catch (err) {
    const mapped = mapFalError(err);
    res.status(mapped.status).json({ error: mapped });
  }
}

export async function handleImageUpload(req: Request, res: Response): Promise<void> {
  if (!isFalConfigured()) {
    sendMissingKeyError(res);
    return;
  }

  const file = req.file;
  if (!file) {
    res.status(400).json({
      error: {
        code: "MISSING_FILE",
        message: "Please select an image file to upload.",
        retryable: false,
      },
    });
    return;
  }

  if (!hasValidImageMagicBytes(file.buffer, file.mimetype)) {
    res.status(400).json({
      error: {
        code: "INVALID_FILE_CONTENT",
        message: "The uploaded file does not match a valid PNG, JPEG, or WebP image.",
        retryable: false,
      },
    });
    return;
  }

  try {
    const url = await uploadImageToFalStorage(file.buffer, file.mimetype);
    res.json({
      url,
      mimeType: file.mimetype,
      size: file.size,
      name: file.originalname,
    });
  } catch (err) {
    const mapped = mapFalError(err);
    res.status(mapped.status).json({ error: mapped });
  }
}

export async function handleImageDownload(req: Request, res: Response): Promise<void> {
  const rawUrl = typeof req.query.url === "string" ? req.query.url : "";
  const validatedUrl = validateAllowedMediaUrl(rawUrl);

  if (!validatedUrl) {
    res.status(400).json({
      error: {
        code: "INVALID_DOWNLOAD_URL",
        message: "The requested image URL is invalid or not from an allowed media host.",
        retryable: false,
      },
    });
    return;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);

  try {
    const upstream = await fetch(validatedUrl.toString(), {
      signal: controller.signal,
    });

    if (!upstream.ok) {
      res.status(502).json({
        error: {
          code: "DOWNLOAD_FAILED",
          message: "Could not retrieve the generated image for download.",
          retryable: true,
        },
      });
      return;
    }

    const contentType = upstream.headers.get("content-type") ?? "image/png";
    const ext = contentType.includes("jpeg")
      ? "jpg"
      : contentType.includes("webp")
        ? "webp"
        : "png";

    const arrayBuffer = await upstream.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    res.setHeader("Content-Type", contentType);
    res.setHeader("Content-Length", String(buffer.length));
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="gocreate-${Date.now()}.${ext}"`
    );
    res.send(buffer);
  } catch {
    res.status(502).json({
      error: {
        code: "DOWNLOAD_FAILED",
        message: "Failed to download the image. You can retry or open the preview directly.",
        retryable: true,
      },
    });
  } finally {
    clearTimeout(timeout);
  }
}
