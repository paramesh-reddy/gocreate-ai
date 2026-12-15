import { useCallback, useEffect, useState } from "react";
import type { ChatMessageItem, Conversation, CreativeSettings } from "../types/chat";

const CONVERSATIONS_STORAGE_KEY = "gocreate_conversations_v1";
const SETTINGS_STORAGE_KEY = "gocreate_settings_v1";

const DEFAULT_SETTINGS: CreativeSettings = {
  aspectRatio: "auto",
  resolution: "auto",
  reviewBeforeGenerating: false,
};

function createId(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function generateTitleFromPrompt(prompt: string): string {
  const cleaned = prompt.replace(/\s+/g, " ").trim();
  if (!cleaned) return "New Creation";
  if (cleaned.length <= 44) return cleaned;
  const sliced = cleaned.slice(0, 44);
  const lastSpace = sliced.lastIndexOf(" ");
  return `${lastSpace > 20 ? sliced.slice(0, lastSpace) : sliced}...`;
}

function loadConversations(): Conversation[] {
  try {
    const raw = localStorage.getItem(CONVERSATIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed;
  } catch {
    return [];
  }
}

function loadSettings(): CreativeSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<CreativeSettings>;
    return {
      aspectRatio: parsed.aspectRatio ?? DEFAULT_SETTINGS.aspectRatio,
      resolution: parsed.resolution ?? DEFAULT_SETTINGS.resolution,
      reviewBeforeGenerating:
        parsed.reviewBeforeGenerating ?? DEFAULT_SETTINGS.reviewBeforeGenerating,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function useConversations() {
  const [conversations, setConversations] = useState<Conversation[]>(() =>
    loadConversations()
  );
  const [activeId, setActiveId] = useState<string | null>(() => {
    const initial = loadConversations();
    return initial[0]?.id ?? null;
  });
  const [settings, setSettings] = useState<CreativeSettings>(() => loadSettings());

  useEffect(() => {
    try {
      localStorage.setItem(
        CONVERSATIONS_STORAGE_KEY,
        JSON.stringify(conversations)
      );
    } catch {
      // ignore quota errors gracefully
    }
  }, [conversations]);

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // ignore quota errors gracefully
    }
  }, [settings]);

  const activeConversation =
    conversations.find((c) => c.id === activeId) ?? null;

  const createNewConversation = useCallback((): string => {
    const existingEmpty = conversations.find((c) => c.messages.length === 0);
    if (existingEmpty) {
      setActiveId(existingEmpty.id);
      return existingEmpty.id;
    }

    const now = Date.now();
    const newConv: Conversation = {
      id: createId(),
      title: "New Creation",
      createdAt: now,
      updatedAt: now,
      messages: [],
    };
    setConversations((prev) => [newConv, ...prev]);
    setActiveId(newConv.id);
    return newConv.id;
  }, [conversations]);

  const selectConversation = useCallback((id: string) => {
    setActiveId(id);
  }, []);

  const deleteConversation = useCallback(
    (id: string) => {
      setConversations((prev) => {
        const next = prev.filter((c) => c.id !== id);
        if (activeId === id) {
          setActiveId(next[0]?.id ?? null);
        }
        return next;
      });
    },
    [activeId]
  );

  const clearConversationMessages = useCallback((id: string) => {
    setConversations((prev) =>
      prev.map((c) =>
        c.id === id
          ? {
              ...c,
              title: "New Creation",
              falConversationId: undefined,
              updatedAt: Date.now(),
              messages: [],
            }
          : c
      )
    );
  }, []);

  const clearAllConversations = useCallback(() => {
    setConversations([]);
    setActiveId(null);
  }, []);

  const appendMessages = useCallback(
    (
      conversationId: string,
      newMessages: ChatMessageItem[],
      firstPromptForTitle?: string
    ) => {
      setConversations((prev) => {
        const exists = prev.some((c) => c.id === conversationId);
        const now = Date.now();
        if (!exists) {
          const created: Conversation = {
            id: conversationId,
            title: firstPromptForTitle
              ? generateTitleFromPrompt(firstPromptForTitle)
              : "New Creation",
            createdAt: now,
            updatedAt: now,
            messages: newMessages,
          };
          return [created, ...prev];
        }

        const updated = prev.map((c) => {
          if (c.id !== conversationId) return c;
          const shouldSetTitle =
            c.messages.length === 0 &&
            c.title === "New Creation" &&
            firstPromptForTitle;
          return {
            ...c,
            title: shouldSetTitle
              ? generateTitleFromPrompt(firstPromptForTitle)
              : c.title,
            updatedAt: now,
            messages: [...c.messages, ...newMessages],
          };
        });

        return updated.sort((a, b) => b.updatedAt - a.updatedAt);
      });
    },
    []
  );

  const updateAssistantMessage = useCallback(
    (
      conversationId: string,
      messageId: string,
      updater: (msg: ChatMessageItem) => ChatMessageItem,
      falConversationId?: string
    ) => {
      setConversations((prev) =>
        prev.map((c) => {
          if (c.id !== conversationId) return c;
          return {
            ...c,
            falConversationId: falConversationId ?? c.falConversationId,
            updatedAt: Date.now(),
            messages: c.messages.map((m) =>
              m.id === messageId ? updater(m) : m
            ),
          };
        })
      );
    },
    []
  );

  const updateSettings = useCallback((next: Partial<CreativeSettings>) => {
    setSettings((prev) => ({ ...prev, ...next }));
  }, []);

  return {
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
  };
}
