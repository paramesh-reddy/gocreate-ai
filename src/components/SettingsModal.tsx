import { CheckCircle2, AlertCircle, Trash2, X } from "lucide-react";
import { useState } from "react";
import type {
  AspectRatioOption,
  CreativeSettings,
  ResolutionOption,
  ServerHealth,
} from "../types/chat";

interface SettingsModalProps {
  open: boolean;
  settings: CreativeSettings;
  health: ServerHealth | null;
  conversationCount: number;
  onUpdateSettings: (next: Partial<CreativeSettings>) => void;
  onClearAllConversations: () => void;
  onClose: () => void;
}

const ASPECT_RATIOS: Array<{ value: AspectRatioOption; label: string }> = [
  { value: "auto", label: "Auto" },
  { value: "1:1", label: "1:1 Square" },
  { value: "16:9", label: "16:9 Wide" },
  { value: "9:16", label: "9:16 Portrait" },
  { value: "4:3", label: "4:3 Classic" },
  { value: "3:2", label: "3:2 Photo" },
];

const RESOLUTIONS: Array<{ value: ResolutionOption; label: string }> = [
  { value: "auto", label: "Auto" },
  { value: "720p", label: "720p" },
  { value: "1080p", label: "1080p" },
  { value: "2K", label: "2K" },
];

export function SettingsModal({
  open,
  settings,
  health,
  conversationCount,
  onUpdateSettings,
  onClearAllConversations,
  onClose,
}: SettingsModalProps) {
  const [confirmClear, setConfirmClear] = useState(false);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Creative agent settings"
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-[#12151B] border border-white/[0.1] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.08]">
          <h2 className="font-display text-base font-semibold text-zinc-100">
            Settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-6 max-h-[80vh] overflow-y-auto">
          {/* Aspect Ratio */}
          <div>
            <label className="block text-sm font-medium text-zinc-200 mb-2">
              Default aspect ratio
            </label>
            <div className="grid grid-cols-3 gap-2">
              {ASPECT_RATIOS.map((opt) => {
                const active = settings.aspectRatio === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onUpdateSettings({ aspectRatio: opt.value })}
                    className={`px-3 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? "bg-zinc-100 text-zinc-950 border-zinc-100"
                        : "bg-[#0B0D10] text-zinc-300 border-white/[0.08] hover:border-white/[0.2]"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Resolution */}
          <div>
            <label className="block text-sm font-medium text-zinc-200 mb-2">
              Preferred resolution
            </label>
            <div className="grid grid-cols-4 gap-2">
              {RESOLUTIONS.map((opt) => {
                const active = settings.resolution === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onUpdateSettings({ resolution: opt.value })}
                    className={`px-3 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? "bg-zinc-100 text-zinc-950 border-zinc-100"
                        : "bg-[#0B0D10] text-zinc-300 border-white/[0.08] hover:border-white/[0.2]"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Review toggle */}
          <div className="flex items-start justify-between gap-4 pt-2 border-t border-white/[0.06]">
            <div>
              <div className="text-sm font-medium text-zinc-200">
                Review plan before generating
              </div>
              <p className="mt-0.5 text-xs text-zinc-400 leading-relaxed">
                Ask for confirmation before running image generation tools.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.reviewBeforeGenerating}
              onClick={() =>
                onUpdateSettings({
                  reviewBeforeGenerating: !settings.reviewBeforeGenerating,
                })
              }
              className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors cursor-pointer ${
                settings.reviewBeforeGenerating ? "bg-blue-500" : "bg-zinc-700"
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-sm transform transition-transform ${
                  settings.reviewBeforeGenerating
                    ? "translate-x-5"
                    : "translate-x-0"
                }`}
              />
            </button>
          </div>

          {/* SDK Connection Status */}
          <div className="pt-4 border-t border-white/[0.06] space-y-2">
            <div className="text-sm font-medium text-zinc-200">
              fal Agent SDK Connection
            </div>
            <div className="flex items-center gap-2 text-xs">
              {health?.falConfigured ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="text-zinc-300">
                    Connected · Server FAL_KEY is configured
                  </span>
                </>
              ) : (
                <>
                  <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                  <span className="text-amber-200">
                    FAL_KEY is missing in server environment variables
                  </span>
                </>
              )}
            </div>
            <p className="text-xs text-zinc-500 leading-relaxed">
              API credentials stay strictly on the Express backend.
              Conversations in Version 1 are stored locally in your browser.
            </p>
          </div>

          {/* Clear local history */}
          <div className="pt-4 border-t border-white/[0.06] flex items-center justify-between gap-4">
            <div>
              <div className="text-sm font-medium text-zinc-200">
                Local conversation history
              </div>
              <p className="text-xs text-zinc-500 tabular-nums">
                {conversationCount}{" "}
                {conversationCount === 1 ? "conversation" : "conversations"}{" "}
                saved in this browser
              </p>
            </div>
            {!confirmClear ? (
              <button
                type="button"
                disabled={conversationCount === 0}
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-red-400 border border-red-500/25 hover:bg-red-500/10 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear all</span>
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="px-2.5 py-1.5 rounded-lg text-xs text-zinc-400 hover:text-zinc-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClearAllConversations();
                    setConfirmClear(false);
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-red-600 text-white hover:bg-red-500 cursor-pointer"
                >
                  Confirm clear
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
