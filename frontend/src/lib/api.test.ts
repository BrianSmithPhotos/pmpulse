import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ApiError,
  clearChatHistory,
  createCard,
  fetchChatHistory,
  fetchKanban,
  moveCard,
  renameColumn,
  sendChatMessage,
} from "./api";

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json",
    },
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("api client", () => {
  it("fetches Kanban data and includes x-user header", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        user: { id: "u1", username: "user" },
        columns: [{ id: "backlog", name: "Backlog", cards: [] }],
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await fetchKanban("user");

    expect(result.columns).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/kanban",
      expect.objectContaining({
        headers: expect.objectContaining({
          "x-user": "user",
        }),
      }),
    );
  });

  it("retries fetchKanban on transient 500 errors", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ detail: "temporary" }, 500))
      .mockResolvedValueOnce(
        jsonResponse({
          user: { id: "u1", username: "user" },
          columns: [],
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const result = await fetchKanban("user");

    expect(result.user.username).toBe("user");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("sends mutation requests with the expected payload", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          columnId: "backlog",
          card: { id: "c1", title: "Task", details: "Details" },
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ column: { id: "backlog", name: "Ideas" } }))
      .mockResolvedValueOnce(jsonResponse({ cardId: "c1", toColumnId: "todo", toIndex: 0 }));
    vi.stubGlobal("fetch", fetchMock);

    await createCard("user", "backlog", { title: "Task", details: "Details" });
    await renameColumn("user", "backlog", "Ideas");
    await moveCard("user", "c1", "todo", 0);

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "/api/kanban/columns/backlog/cards",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ title: "Task", details: "Details" }),
      }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/api/kanban/columns/backlog",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ newName: "Ideas" }),
      }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      3,
      "/api/kanban/cards/c1/move",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ toColumnId: "todo", toIndex: 0 }),
      }),
    );
  });

  it("returns ApiError when network fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new Error("connection dropped")),
    );

    await expect(fetchKanban("user")).rejects.toBeInstanceOf(ApiError);
    await expect(fetchKanban("user")).rejects.toMatchObject({ status: 0 });
  });

  it("calls chat endpoints with expected payload", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          ai_response: "Done.",
          kanban_updates: [],
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          messages: [{ id: "m1", role: "assistant", content: "Hello", createdAt: null }],
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ cleared: true }));
    vi.stubGlobal("fetch", fetchMock);

    const chatResponse = await sendChatMessage("user", "Hello");
    const historyResponse = await fetchChatHistory("user");
    await clearChatHistory("user");

    expect(chatResponse.ai_response).toBe("Done.");
    expect(historyResponse.messages).toHaveLength(1);
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "/api/chat",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ user_message: "Hello" }),
      }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/api/chat/history",
      expect.objectContaining({
        method: "GET",
      }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      3,
      "/api/chat/history",
      expect.objectContaining({
        method: "DELETE",
      }),
    );
  });
});
