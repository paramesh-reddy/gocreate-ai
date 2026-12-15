import {
  createFalClient,
  type AgentAnswer,
  type AgentArtifact,
  type AgentGenerationSettingsOverrides,
  type AgentInputRequest,
  type AgentOperation,
  type AgentRequest,
  type AgentResponseView,
  type FalClient,
} from "@fal-ai/client";
import { getEnv } from "../config/env.ts";

export interface GenerationPreferencesInput {
  aspectRatio?: "auto" | "1:1" | "16:9" | "9:16" | "4:3" | "3:2" | "2:3" | "21:9";
  resolution?: "auto" | "720p" | "1080p" | "2K" | "4K";
  reviewBeforeGenerating?: boolean;
}

export interface SerializedArtifact {
  id: string;
  kind: AgentArtifact["kind"];
  mediaType?: AgentArtifact["media_type"];
  files: Array<{
    role: string;
    url: string;
    mimeType: string;
  }>;
  prompt?: string;
}

export interface SerializedOperation {
  id: string;
  kind: string;
  name: string;
  status: AgentOperation["status"];
  progressMessage?: string;
}

export interface SerializedAgentSnapshot {
  responseId: string;
  conversationId: string;
  status: AgentResponseView["status"];
  phase: AgentResponseView["fal"]["phase"];
  sequenceNumber: number;
  stageLabel: string;
  outputText: string;
  operations: SerializedOperation[];
  artifacts: SerializedArtifact[];
  pendingInputs: AgentInputRequest[];
  error: {
    code: string;
    message: string;
  } | null;
}

function getFalClient(): FalClient {
  const env = getEnv();
  if (!env.falKey) {
    throw new Error("FAL_KEY_MISSING");
  }
  return createFalClient({
    credentials: env.falKey,
  });
}

function deriveStageLabel(response: AgentResponseView): string {
  if (response.status === "failed") {
    return "Generation failed";
  }
  if (response.status === "cancelled" || response.fal.phase === "cancelling") {
    return "Generation cancelled";
  }
  if (response.fal.phase === "waiting_for_input" && response.pending_inputs.length > 0) {
    const firstPending = response.pending_inputs[0];
    return firstPending.kind === "approval"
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

  const operations = response.output.filter(
    (item): item is AgentOperation => item.type === "fal.operation"
  );
  const activeOp = operations.find(
    (op) => op.status === "in_progress" || op.status === "queued"
  );

  if (activeOp) {
    if (activeOp.progress?.message) {
      return activeOp.progress.message;
    }
    const lowerName = `${activeOp.kind} ${activeOp.name}`.toLowerCase();
    if (lowerName.includes("image") || lowerName.includes("generate") || lowerName.includes("flux")) {
      return "Generating your image...";
    }
    return `Running ${activeOp.name}...`;
  }

  const runningActivity = [...(response.fal.activities ?? [])]
    .reverse()
    .find((act) => act.status === "running");

  if (runningActivity) {
    if (runningActivity.kind === "reasoning") {
      return "Understanding your request...";
    }
    return runningActivity.label || "Preparing your creative prompt...";
  }

  if (response.output_text.trim().length > 0 && response.artifacts.length === 0) {
    return "Preparing your creative prompt...";
  }

  return "Working on your request...";
}

function extractPromptFromMetadata(
  metadata: Record<string, unknown> | undefined
): string | undefined {
  if (!metadata) return undefined;
  const candidate = metadata.prompt ?? metadata.input_prompt ?? metadata.text;
  return typeof candidate === "string" && candidate.trim() ? candidate.trim() : undefined;
}

export function serializeAgentSnapshot(
  response: AgentResponseView
): SerializedAgentSnapshot {
  const operations: SerializedOperation[] = response.output
    .filter((item): item is AgentOperation => item.type === "fal.operation")
    .map((op) => ({
      id: op.id,
      kind: op.kind,
      name: op.name,
      status: op.status,
      progressMessage: op.progress?.message,
    }));

  const artifacts: SerializedArtifact[] = response.artifacts.map((art) => ({
    id: art.id,
    kind: art.kind,
    mediaType: art.media_type,
    files: (art.files ?? []).map((file) => ({
      role: file.role,
      url: file.url,
      mimeType: file.mime_type,
    })),
    prompt: extractPromptFromMetadata(art.metadata),
  }));

  return {
    responseId: response.id,
    conversationId: response.fal.conversation_id,
    status: response.status,
    phase: response.fal.phase,
    sequenceNumber: response.fal.sequence_number,
    stageLabel: deriveStageLabel(response),
    outputText: response.output_text,
    operations,
    artifacts,
    pendingInputs: response.pending_inputs,
    error: response.error
      ? {
          code: response.error.code,
          message: response.error.message,
        }
      : null,
  };
}

function buildGenerationOverrides(
  prefs?: GenerationPreferencesInput
): AgentGenerationSettingsOverrides | undefined {
  if (!prefs) return undefined;

  const overrides: AgentGenerationSettingsOverrides = {};
  const preferences: NonNullable<AgentGenerationSettingsOverrides["preferences"]> = {};

  if (prefs.aspectRatio && prefs.aspectRatio !== "auto") {
    preferences.aspect_ratio = prefs.aspectRatio;
  }
  if (prefs.resolution && prefs.resolution !== "auto") {
    preferences.resolution = prefs.resolution;
  }
  if (Object.keys(preferences).length > 0) {
    overrides.preferences = preferences;
  }
  if (typeof prefs.reviewBeforeGenerating === "boolean") {
    overrides.reviewBeforeGenerating = prefs.reviewBeforeGenerating;
  }

  return Object.keys(overrides).length > 0 ? overrides : undefined;
}

export async function streamAgentChat(params: {
  prompt: string;
  conversationId?: string;
  imageUrl?: string;
  preferences?: GenerationPreferencesInput;
  signal?: AbortSignal;
  onSnapshot: (snapshot: SerializedAgentSnapshot) => void;
}): Promise<void> {
  const env = getEnv();
  const client = getFalClient();
  const overrides = buildGenerationOverrides(params.preferences);

  const input: AgentRequest["input"] = params.imageUrl
    ? [
        {
          role: "user",
          content: [
            { type: "input_text", text: params.prompt },
            { type: "input_image", image_url: params.imageUrl },
          ],
        },
      ]
    : params.prompt;

  const request: AgentRequest = {
    input,
    ...(params.conversationId ? { conversation: params.conversationId } : {}),
    fal: {
      on_ambiguity: "ask",
      ...(overrides ? { generation_settings_overrides: overrides } : {}),
    },
  };

  for await (const snapshot of client.agent.stream(request, {
    signal: params.signal,
    timeoutMs: env.agentTimeoutMs,
  })) {
    params.onSnapshot(serializeAgentSnapshot(snapshot));
  }
}

export async function streamAgentAnswer(params: {
  responseId: string;
  inputRequestId: string;
  answer: AgentAnswer;
  signal?: AbortSignal;
  onSnapshot: (snapshot: SerializedAgentSnapshot) => void;
}): Promise<void> {
  const env = getEnv();
  const client = getFalClient();

  const updated = await client.agent.responses.answer(
    params.responseId,
    {
      input_request_id: params.inputRequestId,
      answer: params.answer,
    },
    { signal: params.signal }
  );

  params.onSnapshot(serializeAgentSnapshot(updated));

  for await (const snapshot of client.agent.responses.stream(params.responseId, {
    signal: params.signal,
    timeoutMs: env.agentTimeoutMs,
  })) {
    params.onSnapshot(serializeAgentSnapshot(snapshot));
  }
}

export async function cancelAgentResponse(responseId: string): Promise<SerializedAgentSnapshot> {
  const client = getFalClient();
  const cancelled = await client.agent.responses.cancel(responseId);
  return serializeAgentSnapshot(cancelled);
}

export async function uploadImageToFalStorage(
  buffer: Buffer,
  mimeType: string
): Promise<string> {
  const client = getFalClient();
  const blob = new Blob([new Uint8Array(buffer)], { type: mimeType });
  return client.storage.upload(blob);
}
