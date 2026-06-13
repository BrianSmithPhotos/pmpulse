"use client";

type ChatMessageProps = {
  role: "user" | "assistant" | "system";
  content: string;
  createdAt?: string | null;
};

function formatTimestamp(createdAt?: string | null): string {
  if (!createdAt) {
    return "";
  }
  const parsed = new Date(createdAt);
  if (Number.isNaN(parsed.getTime())) {
    return "";
  }
  return parsed.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

export function ChatMessage({ role, content, createdAt }: ChatMessageProps) {
  const isUser = role === "user";
  const label = role === "assistant" ? "AI" : role === "user" ? "You" : "System";
  const timeLabel = formatTimestamp(createdAt);

  return (
    <article
      className={`chatMessage ${isUser ? "chatMessageUser" : "chatMessageAssistant"}`}
      data-testid={`chat-message-${role}`}
    >
      <header className="chatMessageHeader">
        <span>{label}</span>
        {timeLabel ? <time>{timeLabel}</time> : null}
      </header>
      <p>{content}</p>
    </article>
  );
}
