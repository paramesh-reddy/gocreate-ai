import { AlertTriangle, ArrowRight, Image, Layers, MessageSquareText } from "lucide-react";

interface WelcomeScreenProps {
  falConfigured: boolean | null;
  onSelectExample: (prompt: string) => void;
}

const EXAMPLE_PROMPTS = [
  {
    title: "Cinematic Architecture",
    prompt:
      "Create a cinematic image of a futuristic city at night with flying cars, rain-slicked streets, and warm architectural lighting.",
    category: "Scene",
  },
  {
    title: "Editorial Product Studio",
    prompt:
      "Studio product photography of a matte obsidian espresso machine on travertine stone, soft diffused side lighting, 85mm lens.",
    category: "Product",
  },
  {
    title: "Botanical Illustration",
    prompt:
      "Detailed vintage botanical illustration of bioluminescent deep-sea flora on textured dark archival paper.",
    category: "Illustration",
  },
  {
    title: "Atmospheric Portrait",
    prompt:
      "Documentary editorial portrait of an aerospace engineer inside a dimly lit workshop, natural window shadows, 35mm film grain.",
    category: "Portrait",
  },
];

export function WelcomeScreen({
  falConfigured,
  onSelectExample,
}: WelcomeScreenProps) {
  return (
    <div className="flex-1 flex flex-col items-center justify-center px-4 py-10 md:py-16">
      <div className="w-full max-w-[760px] mx-auto">
        {falConfigured === false && (
          <div className="mb-8 flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/[0.07] px-4 py-3.5 text-sm text-amber-200">
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-amber-400" />
            <div className="space-y-1">
              <p className="font-medium text-amber-100">
                Server FAL_KEY not configured
              </p>
              <p className="text-xs text-amber-200/80 leading-relaxed">
                Add a fal.ai API key with the{" "}
                <span className="font-mono text-amber-100">AGENT</span>{" "}
                permission preset as{" "}
                <span className="font-mono text-amber-100">FAL_KEY</span> in
                your server environment and restart to enable live generation.
              </p>
            </div>
          </div>
        )}

        <div className="text-center mb-10">
          <h1
            className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-zinc-100"
            style={{ textWrap: "balance" }}
          >
            What would you like to create?
          </h1>
          <p className="mt-3 text-[15px] text-zinc-400 max-w-xl mx-auto leading-relaxed">
            Describe any scene, product shot, or visual concept. GoCreate AI
            plans your prompt, clarifies details when needed, and generates
            images right inside the conversation.
          </p>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-zinc-500">
            <span className="inline-flex items-center gap-1.5">
              <MessageSquareText className="w-3.5 h-3.5 text-zinc-400" />
              Conversational refinement
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5">
              <Image className="w-3.5 h-3.5 text-zinc-400" />
              Reference image editing
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-zinc-400" />
              fal Agent SDK
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {EXAMPLE_PROMPTS.map((item) => (
            <button
              key={item.title}
              type="button"
              onClick={() => onSelectExample(item.prompt)}
              className="group flex flex-col justify-between text-left p-4 rounded-xl bg-[#12151B] border border-white/[0.08] hover:border-white/[0.18] hover:bg-[#161A22] transition-colors cursor-pointer"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-zinc-400">
                    {item.category}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-zinc-500 opacity-0 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all" />
                </div>
                <h2 className="mt-1.5 font-display text-sm font-semibold text-zinc-100">
                  {item.title}
                </h2>
                <p className="mt-1.5 text-[13px] text-zinc-400 leading-relaxed line-clamp-2">
                  {item.prompt}
                </p>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
