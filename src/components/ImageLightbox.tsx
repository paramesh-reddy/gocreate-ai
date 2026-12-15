import { Check, Copy, Download, X } from "lucide-react";
import { useEffect, useState } from "react";
import { buildDownloadUrl } from "../services/api";

interface ImageLightboxProps {
  imageUrl: string;
  prompt?: string;
  onClose: () => void;
}

export function ImageLightbox({
  imageUrl,
  prompt,
  onClose,
}: ImageLightboxProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);

  const handleCopy = async () => {
    if (!prompt) return;
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard failures
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4 md:p-8"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Generated image preview"
    >
      <div
        className="relative max-w-5xl w-full flex flex-col max-h-[92vh] rounded-2xl bg-[#101318] border border-white/[0.1] overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-white/[0.08]">
          <span className="text-sm font-medium text-zinc-200 truncate">
            Generated Image Preview
          </span>
          <div className="flex items-center gap-2 shrink-0">
            {prompt && (
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-300 hover:text-white bg-white/[0.05] hover:bg-white/[0.1] transition-colors cursor-pointer"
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
            )}
            <a
              href={buildDownloadUrl(imageUrl)}
              download
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-zinc-100 text-zinc-950 hover:bg-white transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download</span>
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview"
              className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 flex items-center justify-center bg-[#090B0E] p-4 overflow-auto">
          <img
            src={imageUrl}
            alt={prompt ?? "Generated creative image"}
            referrerPolicy="no-referrer"
            className="max-h-[72vh] w-auto object-contain rounded-lg"
          />
        </div>

        {prompt && (
          <div className="px-5 py-3 border-t border-white/[0.08] bg-[#101318]">
            <p className="text-xs text-zinc-400 leading-relaxed line-clamp-3">
              {prompt}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
