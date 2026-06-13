import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ChatSidebar } from "./ChatSidebar";

const fetchChatHistoryMock = vi.fn();
const sendChatMessageMock = vi.fn();
const clearChatHistoryMock = vi.fn();

vi.mock("@/lib/api", () => ({
  fetchChatHistory: (...args: unknown[]) => fetchChatHistoryMock(...args),
  sendChatMessage: (...args: unknown[]) => sendChatMessageMock(...args),
  clearChatHistory: (...args: unknown[]) => clearChatHistoryMock(...args),
}));

beforeEach(() => {
  fetchChatHistoryMock.mockReset();
  sendChatMessageMock.mockReset();
  clearChatHistoryMock.mockReset();

  fetchChatHistoryMock.mockResolvedValue({
    messages: [
      {
        id: "m1",
        role: "assistant",
        content: "Welcome to chat.",
        createdAt: new Date().toISOString(),
      },
    ],
  });
  sendChatMessageMock.mockResolvedValue({
    ai_response: "Sure, done.",
    kanban_updates: [],
  });
  clearChatHistoryMock.mockResolvedValue({ cleared: true });
});

describe("ChatSidebar", () => {
  it("loads history and sends messages", async () => {
    const onApplyUpdates = vi.fn();
    const user = userEvent.setup();

    render(<ChatSidebar username="user" onApplyKanbanUpdates={onApplyUpdates} />);

    expect(fetchChatHistoryMock).toHaveBeenCalledWith("user");
    expect(await screen.findByText("Welcome to chat.")).toBeInTheDocument();

    await user.type(screen.getByTestId("chat-input"), "hello ai");
    await user.click(screen.getByTestId("chat-send"));

    await waitFor(() => {
      expect(sendChatMessageMock).toHaveBeenCalledWith("user", "hello ai");
    });
    expect(await screen.findByText("Sure, done.")).toBeInTheDocument();
    expect(onApplyUpdates).not.toHaveBeenCalled();
  });

  it("clears history and toggles visibility", async () => {
    const user = userEvent.setup();
    render(<ChatSidebar username="user" onApplyKanbanUpdates={vi.fn()} />);

    await screen.findByText("Welcome to chat.");
    await user.click(screen.getByTestId("chat-clear"));
    await waitFor(() => {
      expect(clearChatHistoryMock).toHaveBeenCalledWith("user");
    });
    expect(screen.queryByText("Welcome to chat.")).not.toBeInTheDocument();

    await user.click(screen.getByTestId("chat-toggle"));
    expect(screen.getByText("Chat is hidden.")).toBeInTheDocument();
  });
});
