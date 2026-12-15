import { PanelLeftOpen, Plus, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ChatMessage } from "./components/ChatMessage";
import { ImageLightbox } from "./components/ImageLightbox";
import { PromptComposer } from "./components/PromptComposer";
import { SettingsModal } from "./components/SettingsModal";
import { Sidebar } from "./components/Sidebar";
import { WelcomeScreen } from "./components/WelcomeScreen";
import { useConversations } from "./hooks/useConversations";
import {
  ApiClientError,
  cancelAgentGeneration,
  fetchHealth,
  streamAnswerTurn,
  streamChatTurn,
} from "./services/api";
import type {
  AgentAnswerPayload,
  ChatMessageItem,
  SerializedAgentSnapshot,
  ServerHealth,
  UploadedImageAttachment,
} from "./types/chat";

export default function App() {
  const {
    conversations,
    activeConversation,
    activeId,
    settings,
    createId,
    createNewConversation,
    selectConversation,
    deleteConversation,
    clearConversationMessages,
    clearAllConversations,
    appendMessages,
    updateAssistantMessage,
    updateSettings,
  } = useConversations();

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [lightbox, setLightbox] = useState<{
    url: string;
    prompt?: string;
  } | null>(null);
  const [health, setHealth] = useState<ServerHealth | null>(null);

  const [streamingState, setStreamingState] = useState<{
    conversationId: string;
    messageId: string;
    responseId?: string;
  } | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const chatScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetchHealth()
      .then(setHealth)
      .catch(() => setHealth({ status: "unreachable", falConfigured: false }));
  }, []);

  useEffect(() => {
    const el = chatScrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [activeConversation?.messages.length, streamingState?.messageId]);

  const applySnapshot = (
    convId: string,
    assistantMessageId: string,
    snapshot: SerializedAgentSnapshot
  ) => {
    setStreamingState((prev) =>
      prev && prev.messageId === assistantMessageId
        ? { ...prev, responseId: snapshot.responseId }
        : prev
    );

    updateAssistantMessage(
      convId,
      assistantMessageId,
      (msg) => ({
        ...msg,
        responseId: snapshot.responseId,
        status: snapshot.status,
        phase: snapshot.phase,
        stageLabel: snapshot.stageLabel,
        text: snapshot.outputText || msg.text,
        operations: snapshot.operations,
        artifacts:
          snapshot.artifacts.length > 0 ? snapshot.artifacts : msg.artifacts,
        pendingInputs: snapshot.pendingInputs,
        error: snapshot.error
          ? {
              code: snapshot.error.code,
              message: snapshot.error.message,
              retryable: true,
            }
          : null,
      }),
      snapshot.conversationId
    );
  };

  const runPromptTurn = async (
    prompt: string,
    attachment?: { url: string; name: string },
    targetConversationId?: string
  ) => {
    if (streamingState) return;

    const convId = targetConversationId ?? activeId ?? createNewConversation();
    const currentConv = conversations.find((c) => c.id === convId);
    const falConversationId = currentConv?.falConversationId;

    const userMsg: ChatMessageItem = {
      id: createId(),
      role: "user",
      createdAt: Date.now(),
      text: prompt,
      originalPrompt: prompt,
      attachment,
    };

    const assistantMsgId = createId();
    const assistantMsg: ChatMessageItem = {
      id: assistantMsgId,
      role: "assistant",
      createdAt: Date.now(),
      text: "",
      originalPrompt: prompt,
      attachment,
      status: "queued",
      phase: "queued",
      stageLabel: "Understanding your request...",
      operations: [],
      artifacts: [],
      pendingInputs: [],
      error: null,
    };

    appendMessages(convId, [userMsg, assistantMsg], prompt);

    const controller = new AbortController();
    abortControllerRef.current = controller;
    setStreamingState({ conversationId: convId, messageId: assistantMsgId });

    try {
      await streamChatTurn(
        {
          prompt,
          conversationId: falConversationId,
          imageUrl: attachment?.url,
          preferences: settings,
          signal: controller.signal,
        },
        {
          onSnapshot: (snapshot) => {
            applySnapshot(convId, assistantMsgId, snapshot);
          },
          onError: (errPayload) => {
            updateAssistantMessage(convId, assistantMsgId, (msg) => ({
              ...msg,
              status: "failed",
              phase: "finished",
              stageLabel: "Generation failed",
              error: errPayload,
            }));
          },
          onDone: () => {
            setStreamingState(null);
          },
        }
      );
    } catch (err) {
      if (controller.signal.aborted) {
        updateAssistantMessage(convId, assistantMsgId, (msg) => ({
          ...msg,
          status: "cancelled",
          phase: "finished",
          stageLabel: "Generation cancelled",
        }));
      } else {
        const errorPayload =
          err instanceof ApiClientError
            ? {
                code: err.code,
                message: err.message,
                retryable: err.retryable,
              }
            : {
                code: "NETWORK_ERROR",
                message:
                  "Unable to reach the GoCreate server. Please verify the server is running and try again.",
                retryable: true,
              };

        updateAssistantMessage(convId, assistantMsgId, (msg) => ({
          ...msg,
          status: "failed",
          phase: "finished",
          stageLabel: "Generation failed",
          error: errorPayload,
        }));
      }
    } finally {
      abortControllerRef.current = null;
      setStreamingState(null);
    }
  };

  const handleSendFromComposer = (
    prompt: string,
    attachment?: UploadedImageAttachment
  ) => {
    void runPromptTurn(
      prompt,
      attachment ? { url: attachment.url, name: attachment.name } : undefined
    );
  };

  const handleAnswerPendingInput = async (
    message: ChatMessageItem,
    inputRequestId: string,
    answer: AgentAnswerPayload
  ) => {
    if (streamingState || !activeConversation || !message.responseId) return;

    const convId = activeConversation.id;
    updateAssistantMessage(convId, message.id, (msg) => ({
      ...msg,
      status: "in_progress",
      phase: "running",
      stageLabel: "Continuing with your input...",
      answeredInputIds: [...(msg.answeredInputIds ?? []), inputRequestId],
      error: null,
    }));

    const controller = new AbortController();
    abortControllerRef.current = controller;
    setStreamingState({
      conversationId: convId,
      messageId: message.id,
      responseId: message.responseId,
    });

    try {
      await streamAnswerTurn(
        {
          responseId: message.responseId,
          inputRequestId,
          answer,
          signal: controller.signal,
        },
        {
          onSnapshot: (snapshot) => {
            applySnapshot(convId, message.id, snapshot);
          },
          onError: (errPayload) => {
            updateAssistantMessage(convId, message.id, (msg) => ({
              ...msg,
              status: "failed",
              phase: "finished",
              stageLabel: "Generation failed",
              error: errPayload,
            }));
          },
          onDone: () => {
            setStreamingState(null);
          },
        }
      );
    } catch (err) {
      if (!controller.signal.aborted) {
        const errorPayload =
          err instanceof ApiClientError
            ? {
                code: err.code,
                message: err.message,
                retryable: err.retryable,
              }
            : {
                code: "NETWORK_ERROR",
                message: "Could not submit your answer. Please retry.",
                retryable: true,
              };

        updateAssistantMessage(convId, message.id, (msg) => ({
          ...msg,
          status: "failed",
          phase: "finished",
          error: errorPayload,
        }));
      }
    } finally {
      abortControllerRef.current = null;
      setStreamingState(null);
    }
  };

  const handleStopGeneration = async () => {
    const currentResponseId = streamingState?.responseId;
    abortControllerRef.current?.abort();
    if (currentResponseId) {
      try {
        await cancelAgentGeneration(currentResponseId);
      } catch {
        // local abort already cancelled stream
      }
    }
  };

  const handleRetryMessage = (message: ChatMessageItem) => {
    void runPromptTurn(
      message.originalPrompt,
      message.attachment,
      activeConversation?.id
    );
  };

  const messages = activeConversation?.messages ?? [];
  const isGenerating = streamingState !== null;

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[#0B0D10] text-zinc-100">
      <Sidebar
        conversations={conversations}
        activeId={activeId}
        collapsed={sidebarCollapsed}
        mobileOpen={mobileMenuOpen}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onNewChat={createNewConversation}
        onSelectChat={selectConversation}
        onDeleteChat={deleteConversation}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <div className="flex-1 flex flex-col min-w-0 h-full">
        {/* Top Workspace Header */}
        <header className="h-14 shrink-0 px-4 flex items-center justify-between gap-4 border-b border-white/[0.06] bg-[#0B0D10]/90 backdrop-blur-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="md:hidden p-2 -ml-1 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>

            {sidebarCollapsed && (
              <button
                type="button"
                onClick={() => setSidebarCollapsed(false)}
                aria-label="Expand sidebar"
                title="Expand sidebar"
                className="hidden md:inline-flex p-2 -ml-1 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                <PanelLeftOpen className="w-4 h-4" />
              </button>
            )}

            <span className="font-display text-sm font-medium text-zinc-200 truncate">
              {activeConversation?.title ?? "GoCreate AI"}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {activeConversation && messages.length > 0 && !isGenerating && (
              <button
                type="button"
                onClick={() => clearConversationMessages(activeConversation.id)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06] transition-colors cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Clear chat</span>
              </button>
            )}

            <button
              type="button"
              onClick={createNewConversation}
              aria-label="Start new chat"
              className="md:hidden inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white/[0.06] text-zinc-200 hover:bg-white/[0.1] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New</span>
            </button>
          </div>
        </header>

        {/* Main Chat Viewport */}
        <main ref={chatScrollRef} className="flex-1 overflow-y-auto">
          {messages.length === 0 ? (
            <div className="min-h-full flex flex-col">
              <WelcomeScreen
                falConfigured={health?.falConfigured ?? null}
                onSelectExample={(prompt) => {
                  void runPromptTurn(prompt);
                }}
              />
            </div>
          ) : (
            <div className="max-w-[820px] mx-auto px-4 py-6 md:py-8 space-y-8">
              {messages.map((msg) => (
                <ChatMessage
                  key={msg.id}
                  message={msg}
                  isStreaming={streamingState?.messageId === msg.id}
                  onPreviewImage={(url, prompt) => setLightbox({ url, prompt })}
                  onRegenerate={(prompt, attachment) => {
                    void runPromptTurn(prompt, attachment, activeConversation?.id);
                  }}
                  onRetry={handleRetryMessage}
                  onAnswerPendingInput={handleAnswerPendingInput}
                />
              ))}
            </div>
          )}
        </main>

        {/* Bottom Prompt Composer */}
        <PromptComposer
          isGenerating={isGenerating}
          settings={settings}
          onSend={handleSendFromComposer}
          onStop={() => {
            void handleStopGeneration();
          }}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      </div>

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        health={health}
        conversationCount={conversations.length}
        onUpdateSettings={updateSettings}
        onClearAllConversations={clearAllConversations}
        onClose={() => setSettingsOpen(false)}
      />

      {lightbox && (
        <ImageLightbox
          imageUrl={lightbox.url}
          prompt={lightbox.prompt}
          onClose={() => setLightbox(null)}
        />
      )}
    </div>
  );
}
