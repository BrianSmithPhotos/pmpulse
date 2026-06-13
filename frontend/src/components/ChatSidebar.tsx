"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  clearChatHistory,
  fetchChatHistory,
  sendChatMessage,
  type ChatMessage as ApiChatMessage,
  type ChatUpdate,
} from "@/lib/api";
import { ChatMessage } from "@/components/ChatMessage";

type ChatSidebarProps = {
  username: string;
  onApplyKanbanUpdates: (updates: ChatUpdate[]) => void;
};

type LocalMessage = ApiChatMessage;

export function ChatSidebar({ username, onApplyKanbanUpdates }: ChatSidebarProps) {
  const [messages, setMessages] = useState<LocalMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [lastFailedMessage, setLastFailedMessage] = useState("");
  const [isCollapsed, setIsCollapsed] = useState(false);
  const listEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let canceled = false;

    const loadHistory = async () => {
      setLoading(true);
      setError("");
      try {
        const response = await fetchChatHistory(username);
        if (canceled) {
          return;
        }
        setMessages(response.messages);
      } catch (loadError) {
        if (!canceled) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Could not load chat history.",
          );
          setMessages([]);
        }
      } finally {
        if (!canceled) {
          setLoading(false);
        }
      }
    };

    void loadHistory();
    return () => {
      canceled = true;
    };
  }, [username]);

  useEffect(() => {
    if (typeof listEndRef.current?.scrollIntoView === "function") {
      listEndRef.current.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [messages]);

  const canSend = useMemo(() => {
    return Boolean(draft.trim()) && !sending;
  }, [draft, sending]);

  const sendMessage = async (userMessage: string) => {
    if (!userMessage || sending) {
      return;
    }

    const optimisticUserMessage: LocalMessage = {
      id: `local-user-${Date.now()}`,
      role: "user",
      content: userMessage,
      createdAt: new Date().toISOString(),
    };
    setDraft("");
    setSending(true);
    setError("");
    setLastFailedMessage("");
    setMessages((previous) => [...previous, optimisticUserMessage]);

    try {
      const response = await sendChatMessage(username, userMessage);
      const assistantMessage: LocalMessage = {
        id: `local-assistant-${Date.now()}`,
        role: "assistant",
        content: response.ai_response,
        createdAt: new Date().toISOString(),
      };
      setMessages((previous) => [...previous, assistantMessage]);
      if (response.kanban_updates.length > 0) {
        onApplyKanbanUpdates(response.kanban_updates);
      }
    } catch (sendError) {
      setError(
        sendError instanceof Error ? sendError.message : "Could not send message.",
      );
      setLastFailedMessage(userMessage);
    } finally {
      setSending(false);
    }
  };

  const handleSend = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const userMessage = draft.trim();
    await sendMessage(userMessage);
  };

  const handleRetry = async () => {
    if (!lastFailedMessage || sending) {
      return;
    }
    await sendMessage(lastFailedMessage);
  };

  const handleClear = async () => {
    setError("");
    try {
      await clearChatHistory(username);
      setMessages([]);
    } catch (clearError) {
      setError(
        clearError instanceof Error ? clearError.message : "Could not clear chat.",
      );
    }
  };

  return (
    <aside className="chatSidebar" aria-label="AI chat sidebar">
      <header className="chatSidebarHeader">
        <div>
          <p className="eyebrow">AI Assistant</p>
          <h2 data-testid="chat-title">Chat</h2>
        </div>
        <div className="chatSidebarActions">
          <button
            type="button"
            className="secondaryButton"
            data-testid="chat-toggle"
            onClick={() => setIsCollapsed((previous) => !previous)}
          >
            {isCollapsed ? "Show" : "Hide"}
          </button>
          <button
            type="button"
            className="secondaryButton"
            data-testid="chat-clear"
            onClick={() => {
              void handleClear();
            }}
          >
            Clear
          </button>
        </div>
      </header>

      {!isCollapsed ? (
        <>
          <section className="chatMessages" data-testid="chat-messages">
            {loading ? (
              <p className="chatInfo">Loading chat...</p>
            ) : null}
            {!loading && messages.length === 0 ? (
              <p className="chatInfo">
                Ask the AI to summarize your board or make updates.
              </p>
            ) : null}
            {messages.map((message) => (
              <ChatMessage
                key={message.id}
                role={message.role}
                content={message.content}
                createdAt={message.createdAt}
              />
            ))}
            <div ref={listEndRef} />
          </section>

          {error ? (
            <div className="chatErrorRow">
              <p className="chatError" role="alert" data-testid="chat-error">
                {error}
              </p>
              {lastFailedMessage ? (
                <button
                  type="button"
                  className="secondaryButton"
                  data-testid="chat-retry"
                  onClick={() => {
                    void handleRetry();
                  }}
                  disabled={sending}
                >
                  Retry
                </button>
              ) : null}
            </div>
          ) : null}

          <form className="chatComposer" onSubmit={(event) => void handleSend(event)}>
            <label className="srOnly" htmlFor="chat-input">
              Chat input
            </label>
            <textarea
              id="chat-input"
              rows={3}
              placeholder="Ask AI to help with your board..."
              value={draft}
              data-testid="chat-input"
              onChange={(event) => setDraft(event.target.value)}
            />
            <button
              type="submit"
              className="primaryButton"
              disabled={!canSend}
              data-testid="chat-send"
            >
              {sending ? "Sending..." : "Send"}
            </button>
          </form>
        </>
      ) : (
        <p className="chatInfo">Chat is hidden.</p>
      )}
    </aside>
  );
}
