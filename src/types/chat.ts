export type AspectRatioOption =
  | "auto"
  | "1:1"
  | "16:9"
  | "9:16"
  | "4:3"
  | "3:2"
  | "2:3"
  | "21:9";

export type ResolutionOption = "auto" | "720p" | "1080p" | "2K" | "4K";

export interface CreativeSettings {
  aspectRatio: AspectRatioOption;
  resolution: ResolutionOption;
  reviewBeforeGenerating: boolean;
}

export interface UploadedImageAttachment {
  url: string;
  previewUrl: string;
  name: string;
  mimeType: string;
  size: number;
}

export interface AgentQuestionOption {
  id: string;
  label: string;
  description?: string;
}

export interface AgentQuestion {
  id: string;
  text: string;
  multiple: boolean;
  options: AgentQuestionOption[];
  allow_text: boolean;
}

export type AgentInputRequest =
  | {
      id: string;
      type: "fal.input_request";
      status: "pending" | "answered" | "rejected" | "expired" | "cancelled";
      prompt: string;
      kind: "clarification";
      questions: AgentQuestion[];
    }
  | {
      id: string;
      type: "fal.input_request";
      status: "pending" | "answered" | "rejected" | "expired" | "cancelled";
      prompt: string;
      kind: "approval";
      target: {
        item_id: string;
        revision: number;
      };
      accepted_answers: Array<"approve" | "reject">;
    };

export type AgentAnswerPayload =
  | {
      kind: "answers";
      answers: Array<{
        question_id: string;
        selected_option_ids: string[];
        text?: string;
      }>;
    }
  | {
      kind: "approval";
      decision: "approve" | "reject";
    };

export interface SerializedArtifact {
  id: string;
  kind: "media" | "file" | "data" | "composition";
  mediaType?: "image" | "video" | "audio" | "3d";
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
  status: "queued" | "in_progress" | "completed" | "failed" | "cancelled";
  progressMessage?: string;
}

export type AgentRunStatus =
  | "queued"
  | "in_progress"
  | "completed"
  | "incomplete"
  | "failed"
  | "cancelled";

export type AgentPhase =
  | "queued"
  | "running"
  | "waiting_for_input"
  | "cancelling"
  | "finished";

export interface SerializedAgentSnapshot {
  responseId: string;
  conversationId: string;
  status: AgentRunStatus;
  phase: AgentPhase;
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

export interface ApiErrorPayload {
  code: string;
  message: string;
  retryable: boolean;
}

export interface ChatMessageItem {
  id: string;
  role: "user" | "assistant";
  createdAt: number;
  text: string;
  originalPrompt: string;
  attachment?: {
    url: string;
    name: string;
  };
  responseId?: string;
  status?: AgentRunStatus;
  phase?: AgentPhase;
  stageLabel?: string;
  operations?: SerializedOperation[];
  artifacts?: SerializedArtifact[];
  pendingInputs?: AgentInputRequest[];
  answeredInputIds?: string[];
  error?: ApiErrorPayload | null;
}

export interface Conversation {
  id: string;
  title: string;
  falConversationId?: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessageItem[];
}

export interface ServerHealth {
  status: string;
  falConfigured: boolean;
}
