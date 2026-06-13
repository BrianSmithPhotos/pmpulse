import type { Card, Column } from "@/lib/kanban";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, "") ?? "";
const RETRY_DELAY_MS = 300;

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export type KanbanResponse = {
  user: {
    id: string;
    username: string;
  };
  columns: Column[];
};

export type CreateCardInput = {
  title: string;
  details: string;
};

export type UpdateCardInput = {
  title?: string;
  details?: string;
};

export type ChatUpdate = {
  action: "create_card" | "edit_card" | "delete_card" | "move_card" | "rename_column";
  target: {
    columnId?: string;
    cardId?: string;
  };
  data: {
    title?: string;
    details?: string;
    toColumnId?: string;
    toIndex?: number;
    newName?: string;
  };
};

export type ChatMessage = {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  createdAt: string | null;
};

type ApiRequestOptions = {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  username: string;
  body?: unknown;
  retries?: number;
  retryOnServerError?: boolean;
  timeoutMs?: number;
};

type CreateCardResponse = {
  columnId: string;
  card: Card;
};

type UpdateCardResponse = {
  card: Card;
};

type RenameColumnResponse = {
  column: {
    id: string;
    name: string;
  };
};

type MoveCardResponse = {
  cardId: string;
  toColumnId: string;
  toIndex: number;
};

type ChatResponse = {
  ai_response: string;
  kanban_updates: ChatUpdate[];
};

type ChatHistoryResponse = {
  messages: ChatMessage[];
};

function isRetryableStatus(status: number): boolean {
  return status >= 500 && status < 600;
}

function getErrorMessage(payload: unknown, fallback: string): string {
  if (
    payload &&
    typeof payload === "object" &&
    "detail" in payload &&
    typeof payload.detail === "string"
  ) {
    return payload.detail;
  }
  return fallback;
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function apiRequest<T>(
  path: string,
  {
    method = "GET",
    username,
    body,
    retries = 0,
    retryOnServerError = false,
    timeoutMs = 0,
  }: ApiRequestOptions,
): Promise<T> {
  let attempt = 0;
  while (true) {
    const canAbort = typeof AbortController !== "undefined" && timeoutMs > 0;
    const controller = canAbort ? new AbortController() : null;
    const timeoutId =
      controller !== null ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      const response = await fetch(`${API_BASE_URL}${path}`, {
        method,
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          "x-user": username,
        },
        signal: controller?.signal,
        body: body ? JSON.stringify(body) : undefined,
      });
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
      }

      const hasJsonBody = response.headers.get("content-type")?.includes("application/json");
      const payload = hasJsonBody ? await response.json() : null;

      if (!response.ok) {
        if (
          retryOnServerError &&
          attempt < retries &&
          isRetryableStatus(response.status)
        ) {
          attempt += 1;
          await wait(RETRY_DELAY_MS * attempt);
          continue;
        }
        throw new ApiError(
          getErrorMessage(payload, `Request failed with status ${response.status}`),
          response.status,
        );
      }

      return (payload ?? {}) as T;
    } catch (error) {
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
      }
      if (error instanceof ApiError) {
        throw error;
      }
      if (error instanceof DOMException && error.name === "AbortError") {
        throw new ApiError("Request timed out while contacting the backend.", 0);
      }

      if (attempt < retries) {
        attempt += 1;
        await wait(RETRY_DELAY_MS * attempt);
        continue;
      }

      throw new ApiError("Network error while contacting the backend.", 0);
    }
  }
}

export async function fetchKanban(username: string): Promise<KanbanResponse> {
  return apiRequest<KanbanResponse>("/api/kanban", {
    username,
    retries: 2,
    retryOnServerError: true,
  });
}

export async function createCard(
  username: string,
  columnId: string,
  input: CreateCardInput,
): Promise<CreateCardResponse> {
  return apiRequest<CreateCardResponse>(`/api/kanban/columns/${columnId}/cards`, {
    method: "POST",
    username,
    body: input,
  });
}

export async function updateCard(
  username: string,
  cardId: string,
  input: UpdateCardInput,
): Promise<UpdateCardResponse> {
  return apiRequest<UpdateCardResponse>(`/api/kanban/cards/${cardId}`, {
    method: "PATCH",
    username,
    body: input,
  });
}

export async function deleteCard(username: string, cardId: string): Promise<void> {
  await apiRequest(`/api/kanban/cards/${cardId}`, {
    method: "DELETE",
    username,
  });
}

export async function renameColumn(
  username: string,
  columnId: string,
  newName: string,
): Promise<RenameColumnResponse> {
  return apiRequest<RenameColumnResponse>(`/api/kanban/columns/${columnId}`, {
    method: "PATCH",
    username,
    body: { newName },
  });
}

export async function moveCard(
  username: string,
  cardId: string,
  toColumnId: string,
  toIndex: number,
): Promise<MoveCardResponse> {
  return apiRequest<MoveCardResponse>(`/api/kanban/cards/${cardId}/move`, {
    method: "PATCH",
    username,
    body: { toColumnId, toIndex },
  });
}

export async function sendChatMessage(
  username: string,
  userMessage: string,
): Promise<ChatResponse> {
  return apiRequest<ChatResponse>("/api/chat", {
    method: "POST",
    username,
    body: { user_message: userMessage },
    timeoutMs: 45000,
  });
}

export async function fetchChatHistory(username: string): Promise<ChatHistoryResponse> {
  return apiRequest<ChatHistoryResponse>("/api/chat/history", {
    method: "GET",
    username,
  });
}

export async function clearChatHistory(username: string): Promise<void> {
  await apiRequest("/api/chat/history", {
    method: "DELETE",
    username,
  });
}
