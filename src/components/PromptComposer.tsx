import {
  AlertCircle,
  ArrowUp,
  Image as ImageIcon,
  ImagePlus,
  Loader2,
  Square,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ApiClientError, uploadReferenceImage } from "../services/api";
import type { CreativeSettings, UploadedImageAttachment } from "../types/chat";

interface PromptComposerProps {
  isGenerating: boolean;
  settings: CreativeSettings;
  onSend: (prompt: string, attachment?: UploadedImageAttachment) => void;
  onStop: () => void;
  onOpenSettings: () => void;
}

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

export function PromptComposer({
  isGenerating,
  settings,
  onSend,
  onStop,
  onOpenSettings,
}: PromptComposerProps) {
  const [prompt, setPrompt] = useState("");
  const [attachment, setAttachment] = useState<UploadedImageAttachment | null>(
    null
  );
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [prompt]);

  useEffect(() => {
    return () => {
      if (attachment?.previewUrl) {
        URL.revokeObjectURL(attachment.previewUrl);
      }
    };
  }, [attachment?.previewUrl]);

  const clearAttachment = () => {
    if (attachment?.previewUrl) {
      URL.revokeObjectURL(attachment.previewUrl);
    }
    setAttachment(null);
    setUploadError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleFileSelected = async (file: File) => {
    setUploadError(null);

    if (!ALLOWED_TYPES.has(file.type)) {
      setUploadError("Please select a PNG, JPEG, or WebP image.");
      return;
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      setUploadError("Image must be 10 MB or smaller.");
      return;
    }

    const previewUrl = URL.createObjectURL(file);
    setIsUploading(true);

    try {
      const uploaded = await uploadReferenceImage(file);
      setAttachment({
        url: uploaded.url,
        previewUrl,
        name: uploaded.name || file.name,
        mimeType: uploaded.mimeType,
        size: uploaded.size,
      });
    } catch (err) {
      URL.revokeObjectURL(previewUrl);
      if (err instanceof ApiClientError) {
        setUploadError(err.message);
      } else {
        setUploadError("Failed to upload image. Please try again.");
      }
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const canSend =
    prompt.trim().length > 0 && !isGenerating && !isUploading;

  const submitPrompt = () => {
    if (!canSend) return;
    const text = prompt.trim();
    const attached = attachment ?? undefined;
    setPrompt("");
    setAttachment(null);
    setUploadError(null);
    onSend(text, attached);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submitPrompt();
    }
  };

  const modeSummary = [
    "Image Generation",
    settings.aspectRatio !== "auto" ? settings.aspectRatio : null,
    settings.resolution !== "auto" ? settings.resolution : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="px-4 pb-4 pt-2 bg-gradient-to-t from-[#0B0D10] via-[#0B0D10]/95 to-transparent">
      <div className="max-w-[820px] mx-auto">
        {uploadError && (
          <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2 text-xs text-red-200">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-3.5 h-3.5 text-red-400 shrink-0" />
              <span>{uploadError}</span>
            </div>
            <button
              type="button"
              onClick={() => setUploadError(null)}
              aria-label="Dismiss upload error"
              className="text-red-300 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className="rounded-2xl bg-[#12151B] border border-white/[0.1] focus-within:border-white/[0.24] shadow-lg transition-colors">
          {/* Attached Reference Preview */}
          {(attachment || isUploading) && (
            <div className="px-4 pt-3 flex items-center gap-3">
              <div className="relative inline-flex items-center gap-2.5 rounded-xl bg-[#0B0D10] border border-white/[0.08] p-1.5 pr-8">
                {isUploading ? (
                  <div className="w-10 h-10 rounded-lg bg-[#161A22] flex items-center justify-center">
                    <Loader2 className="w-4 h-4 animate-spin text-zinc-400" />
                  </div>
                ) : (
                  attachment && (
                    <img
                      src={attachment.previewUrl}
                      alt={attachment.name}
                      className="w-10 h-10 rounded-lg object-cover"
                    />
                  )
                )}
                <div className="min-w-0 max-w-[180px]">
                  <div className="text-xs font-medium text-zinc-200 truncate">
                    {isUploading ? "Uploading reference..." : attachment?.name}
                  </div>
                  <div className="text-[11px] text-zinc-500">
                    Reference image
                  </div>
                </div>
                {!isUploading && (
                  <button
                    type="button"
                    onClick={clearAttachment}
                    aria-label="Remove reference image"
                    className="absolute right-1.5 top-1.5 p-1 rounded-md text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Prompt Textarea */}
          <textarea
            ref={textareaRef}
            rows={1}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Describe the image you want to create..."
            aria-label="Prompt input"
            className="w-full resize-none bg-transparent px-4 pt-3.5 pb-2 text-[15px] text-zinc-100 placeholder:text-zinc-500 focus:outline-none leading-relaxed max-h-[180px]"
          />

          {/* Composer Toolbar */}
          <div className="flex items-center justify-between gap-3 px-3 pb-3 pt-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    void handleFileSelected(file);
                  }
                }}
              />

              <button
                type="button"
                disabled={isGenerating || isUploading}
                onClick={() => fileInputRef.current?.click()}
                title="Upload reference image"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-zinc-300 hover:text-white hover:bg-white/[0.06] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <ImagePlus className="w-4 h-4 text-zinc-400" />
                <span className="hidden sm:inline">Upload image</span>
              </button>

              <span className="text-zinc-700 select-none" aria-hidden="true">
                ·
              </span>

              <button
                type="button"
                onClick={onOpenSettings}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.05] transition-colors cursor-pointer truncate"
                title="Configure generation preferences"
              >
                <ImageIcon className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                <span className="truncate">{modeSummary}</span>
              </button>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {isGenerating ? (
                <button
                  type="button"
                  onClick={onStop}
                  aria-label="Stop generation"
                  title="Stop generation"
                  className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-zinc-200 text-zinc-950 hover:bg-white transition-colors cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!canSend}
                  onClick={submitPrompt}
                  aria-label="Send prompt"
                  title="Send (Enter)"
                  className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-zinc-100 text-zinc-950 hover:bg-white disabled:bg-zinc-800 disabled:text-zinc-500 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  <ArrowUp className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>

        <p className="mt-2 text-center text-[11px] text-zinc-500">
          Enter to send · Shift + Enter for new line · Conversations saved locally
        </p>
      </div>
    </div>
  );
}
