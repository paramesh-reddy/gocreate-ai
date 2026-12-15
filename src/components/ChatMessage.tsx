import {
  AlertCircle,
  Check,
  Copy,
  Download,
  ImageOff,
  Loader2,
  Maximize2,
  RotateCcw,
  SendHorizontal,
} from "lucide-react";
import { useState } from "react";
import { buildDownloadUrl } from "../services/api";
import type {
  AgentAnswerPayload,
  AgentInputRequest,
  ChatMessageItem,
} from "../types/chat";

interface ChatMessageProps {
  message: ChatMessageItem;
  isStreaming: boolean;
  onPreviewImage: (url: string, prompt?: string) => void;
  onRegenerate: (
    prompt: string,
    attachment?: { url: string; name: string }
  ) => void;
  onRetry: (message: ChatMessageItem) => void;
  onAnswerPendingInput: (
    message: ChatMessageItem,
    inputRequestId: string,
    answer: AgentAnswerPayload
  ) => void;
}

function formatTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function AgentAvatar() {
  return (
    <div
      className="w-7 h-7 rounded-lg bg-[#161B24] border border-white/[0.1] flex items-center justify-center shrink-0"
      aria-hidden="true"
    >
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
        <path
          d="M12 3L20 12L12 21L4 12L12 3Z"
          className="stroke-zinc-200"
          strokeWidth="2"
        />
        <circle cx="12" cy="12" r="2.5" className="fill-blue-400" />
      </svg>
    </div>
  );
}

function ClarificationForm({
  request,
  disabled,
  onSubmit,
}: {
  request: Extract<AgentInputRequest, { kind: "clarification" }>;
  disabled: boolean;
  onSubmit: (answer: AgentAnswerPayload) => void;
}) {
  const [selectedByQ, setSelectedByQ] = useState<Record<string, string[]>>({});
  const [textByQ, setTextByQ] = useState<Record<string, string>>({});

  const toggleOption = (qId: string, optId: string, multiple: boolean) => {
    setSelectedByQ((prev) => {
      const current = prev[qId] ?? [];
      if (multiple) {
        return {
          ...prev,
          [qId]: current.includes(optId)
            ? current.filter((id) => id !== optId)
            : [...current, optId],
        };
      }
      return {
        ...prev,
        [qId]: current.includes(optId) ? [] : [optId],
      };
    });
  };

  const hasAnySelection = request.questions.every((q) => {
    const selected = selectedByQ[q.id] ?? [];
    const text = (textByQ[q.id] ?? "").trim();
    return selected.length > 0 || text.length > 0;
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasAnySelection || disabled) return;

    onSubmit({
      kind: "answers",
      answers: request.questions.map((q) => ({
        question_id: q.id,
        selected_option_ids: selectedByQ[q.id] ?? [],
        ...(textByQ[q.id]?.trim() ? { text: textByQ[q.id].trim() } : {}),
      })),
    });
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="mt-3 rounded-xl bg-[#12151B] border border-white/[0.1] p-4 space-y-4"
    >
      {request.prompt && (
        <p className="text-sm font-medium text-zinc-200">{request.prompt}</p>
      )}

      {request.questions.map((q) => {
        const selected = selectedByQ[q.id] ?? [];
        return (
          <div key={q.id} className="space-y-2.5">
            <p className="text-[13.5px] text-zinc-300 font-medium">{q.text}</p>
            {q.options.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {q.options.map((opt) => {
                  const isSelected = selected.includes(opt.id);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => toggleOption(q.id, opt.id, q.multiple)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border text-left transition-colors cursor-pointer ${
                        isSelected
                          ? "bg-zinc-100 text-zinc-950 border-zinc-100"
                          : "bg-[#0B0D10] text-zinc-300 border-white/[0.1] hover:border-white/[0.22]"
                      }`}
                    >
                      <span>{opt.label}</span>
                      {opt.description && (
                        <span
                          className={`block text-[11px] font-normal mt-0.5 ${
                            isSelected ? "text-zinc-700" : "text-zinc-500"
                          }`}
                        >
                          {opt.description}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {q.allow_text && (
              <input
                type="text"
                disabled={disabled}
                value={textByQ[q.id] ?? ""}
                onChange={(e) =>
                  setTextByQ((prev) => ({ ...prev, [q.id]: e.target.value }))
                }
                placeholder="Or enter a custom answer..."
                className="w-full px-3 py-2 rounded-lg bg-[#0B0D10] border border-white/[0.1] text-xs text-zinc-200 placeholder:text-zinc-500 focus:outline-none focus:border-zinc-500"
              />
            )}
          </div>
        );
      })}

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={!hasAnySelection || disabled}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium bg-zinc-100 text-zinc-950 hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
        >
          <SendHorizontal className="w-3.5 h-3.5" />
          <span>Continue</span>
        </button>
      </div>
    </form>
  );
}

function GeneratedImageCard({
  url,
  prompt,
  statusLabel,
  onPreview,
  onRegenerate,
}: {
  url: string;
  prompt: string;
  statusLabel: string;
  onPreview: () => void;
  onRegenerate: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="rounded-xl bg-[#12151B] border border-white/[0.08] overflow-hidden">
      <div className="relative bg-[#090B0E] group">
        {!loaded && !loadFailed && (
          <div className="aspect-square sm:aspect-[4/3] w-full flex items-center justify-center bg-[#0D1015]">
            <Loader2 className="w-5 h-5 animate-spin text-zinc-500" />
          </div>
        )}

        {loadFailed ? (
          <div className="aspect-[4/3] w-full flex flex-col items-center justify-center gap-2 p-6 text-center bg-[#0D1015]">
            <ImageOff className="w-6 h-6 text-zinc-500" />
            <p className="text-xs text-zinc-400">
              Preview unavailable in browser. Try downloading directly.
            </p>
          </div>
        ) : (
          <img
            src={url}
            alt={prompt}
            referrerPolicy="no-referrer"
            onLoad={() => setLoaded(true)}
            onError={() => setLoadFailed(true)}
            onClick={onPreview}
            className={`w-full max-h-[520px] object-contain cursor-zoom-in transition-opacity duration-200 ${
              loaded ? "opacity-100" : "opacity-0 absolute inset-0"
            }`}
          />
        )}

        {loaded && !loadFailed && (
          <button
            type="button"
            onClick={onPreview}
            aria-label="Expand image preview"
            className="absolute top-3 right-3 p-2 rounded-lg bg-black/70 text-zinc-200 hover:text-white border border-white/10 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="p-3.5 space-y-3 border-t border-white/[0.06]">
        <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
          <span className="text-emerald-400 font-medium">{statusLabel}</span>
          <span aria-hidden="true">·</span>
          <span>Image result</span>
        </div>

        <p className="text-xs text-zinc-300 leading-relaxed line-clamp-2">
          {prompt}
        </p>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <a
            href={buildDownloadUrl(url)}
            download
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-zinc-100 text-zinc-950 hover:bg-white transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download</span>
          </a>

          <button
            type="button"
            onClick={onRegenerate}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-300 hover:text-white bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Regenerate</span>
          </button>

          <button
            type="button"
            onClick={handleCopyPrompt}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-300 hover:text-white bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] transition-colors cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copy prompt</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

export function ChatMessage({
  message,
  isStreaming,
  onPreviewImage,
  onRegenerate,
  onRetry,
  onAnswerPendingInput,
}: ChatMessageProps) {
  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] sm:max-w-[75%] space-y-2">
          {message.attachment && (
            <div className="flex justify-end">
              <div className="rounded-xl overflow-hidden border border-white/[0.1] bg-[#12151B] max-w-[220px]">
                <img
                  src={message.attachment.url}
                  alt={message.attachment.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-36 object-cover"
                />
                <div className="px-2.5 py-1.5 text-[11px] text-zinc-400 truncate">
                  Reference · {message.attachment.name}
                </div>
              </div>
            </div>
          )}

          <div className="rounded-2xl rounded-tr-sm bg-[#1B202A] border border-white/[0.08] px-4 py-3 text-[15px] text-zinc-100 leading-relaxed whitespace-pre-wrap break-words">
            {message.text}
          </div>
          <div className="text-right text-[11px] text-zinc-500 tabular-nums pr-1">
            {formatTime(message.createdAt)}
          </div>
        </div>
      </div>
    );
  }

  const imageArtifacts = (message.artifacts ?? []).flatMap((art) =>
    art.files
      .filter((f) => f.mimeType.startsWith("image/") || art.mediaType === "image")
      .map((f, index) => ({
        key: `${art.id}-${index}`,
        url: f.url,
        prompt: art.prompt ?? message.originalPrompt,
      }))
  );

  const isActiveRun =
    isStreaming ||
    message.status === "queued" ||
    message.status === "in_progress";

  const unansweredInputs = (message.pendingInputs ?? []).filter(
    (req) =>
      req.status === "pending" &&
      !(message.answeredInputIds ?? []).includes(req.id)
  );

  return (
    <div className="flex items-start gap-3.5">
      <AgentAvatar />

      <div className="flex-1 min-w-0 space-y-3">
        <div className="flex items-center gap-2 text-xs text-zinc-500">
          <span className="font-medium text-zinc-200">GoCreate</span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">{formatTime(message.createdAt)}</span>
          {message.status === "completed" && imageArtifacts.length > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-emerald-400">Ready</span>
            </>
          )}
          {message.status === "cancelled" && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-zinc-400">Cancelled</span>
            </>
          )}
        </div>

        {/* Live Progress Indicator */}
        {isActiveRun && message.phase !== "waiting_for_input" && (
          <div className="inline-flex items-center gap-2.5 text-sm text-zinc-300 bg-[#12151B] border border-white/[0.08] rounded-xl px-3.5 py-2.5">
            <Loader2 className="w-4 h-4 animate-spin text-blue-400 shrink-0" />
            <span>{message.stageLabel ?? "Understanding your request..."}</span>
          </div>
        )}

        {/* Active / Completed Operation Steps from SDK */}
        {isActiveRun &&
          message.operations &&
          message.operations.length > 0 && (
            <div className="space-y-1.5 pl-1">
              {message.operations.map((op) => (
                <div
                  key={op.id}
                  className="flex items-center gap-2 text-xs text-zinc-400"
                >
                  {op.status === "completed" ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  ) : op.status === "failed" ? (
                    <AlertCircle className="w-3.5 h-3.5 text-red-400 shrink-0" />
                  ) : (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-zinc-400 shrink-0" />
                  )}
                  <span className="truncate">
                    {op.progressMessage ?? op.name}
                  </span>
                </div>
              ))}
            </div>
          )}

        {/* Agent Text Output */}
        {message.text.trim().length > 0 && (
          <div className="text-[15px] text-zinc-200 leading-relaxed whitespace-pre-wrap break-words max-w-[70ch]">
            {message.text}
          </div>
        )}

        {/* Pending Clarification / Approval Prompts */}
        {unansweredInputs.map((req) => {
          if (req.kind === "clarification") {
            return (
              <ClarificationForm
                key={req.id}
                request={req}
                disabled={isStreaming}
                onSubmit={(answer) =>
                  onAnswerPendingInput(message, req.id, answer)
                }
              />
            );
          }

          return (
            <div
              key={req.id}
              className="mt-2 rounded-xl bg-[#12151B] border border-white/[0.1] p-4 space-y-3 max-w-lg"
            >
              <p className="text-sm text-zinc-200">
                {req.prompt || "Ready to proceed with image generation?"}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isStreaming}
                  onClick={() =>
                    onAnswerPendingInput(message, req.id, {
                      kind: "approval",
                      decision: "approve",
                    })
                  }
                  className="px-3.5 py-2 rounded-lg text-xs font-medium bg-zinc-100 text-zinc-950 hover:bg-white transition-colors cursor-pointer"
                >
                  Approve & Generate
                </button>
                <button
                  type="button"
                  disabled={isStreaming}
                  onClick={() =>
                    onAnswerPendingInput(message, req.id, {
                      kind: "approval",
                      decision: "reject",
                    })
                  }
                  className="px-3.5 py-2 rounded-lg text-xs font-medium text-zinc-300 hover:text-white bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] transition-colors cursor-pointer"
                >
                  Reject
                </button>
              </div>
            </div>
          );
        })}

        {/* Generated Images */}
        {imageArtifacts.length > 0 && (
          <div
            className={`grid gap-4 pt-1 ${
              imageArtifacts.length > 1
                ? "grid-cols-1 sm:grid-cols-2"
                : "grid-cols-1 max-w-[560px]"
            }`}
          >
            {imageArtifacts.map((img) => (
              <GeneratedImageCard
                key={img.key}
                url={img.url}
                prompt={img.prompt}
                statusLabel={
                  message.status === "completed" ? "Completed" : "Generated"
                }
                onPreview={() => onPreviewImage(img.url, img.prompt)}
                onRegenerate={() =>
                  onRegenerate(message.originalPrompt, message.attachment)
                }
              />
            ))}
          </div>
        )}

        {/* Error Display */}
        {message.error && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/[0.07] p-4 max-w-xl space-y-3">
            <div className="flex items-start gap-2.5 text-sm text-red-200">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-400" />
              <div className="space-y-1">
                <p className="font-medium text-red-100">
                  Generation could not be completed
                </p>
                <p className="text-xs text-red-200/85 leading-relaxed">
                  {message.error.message}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onRetry(message)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white/10 hover:bg-white/15 text-zinc-100 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
