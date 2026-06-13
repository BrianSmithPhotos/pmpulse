import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { KanbanBoard } from "./KanbanBoard";

const fetchKanbanMock = vi.fn();
const createCardMock = vi.fn();
const updateCardMock = vi.fn();
const deleteCardMock = vi.fn();
const renameColumnMock = vi.fn();
const moveCardMock = vi.fn();
const fetchChatHistoryMock = vi.fn();
const sendChatMessageMock = vi.fn();
const clearChatHistoryMock = vi.fn();

vi.mock("@/lib/api", () => ({
  ApiError: class ApiError extends Error {
    status: number;

    constructor(message: string, status: number) {
      super(message);
      this.status = status;
    }
  },
  fetchKanban: (...args: unknown[]) => fetchKanbanMock(...args),
  createCard: (...args: unknown[]) => createCardMock(...args),
  updateCard: (...args: unknown[]) => updateCardMock(...args),
  deleteCard: (...args: unknown[]) => deleteCardMock(...args),
  renameColumn: (...args: unknown[]) => renameColumnMock(...args),
  moveCard: (...args: unknown[]) => moveCardMock(...args),
  fetchChatHistory: (...args: unknown[]) => fetchChatHistoryMock(...args),
  sendChatMessage: (...args: unknown[]) => sendChatMessageMock(...args),
  clearChatHistory: (...args: unknown[]) => clearChatHistoryMock(...args),
}));

function buildColumns() {
  return [
    {
      id: "backlog",
      name: "Backlog",
      cards: [
        {
          id: "card-1",
          title: "Draft launch messaging",
          details: "Shape core positioning for the first onboarding email.",
        },
      ],
    },
    { id: "todo", name: "To Do", cards: [] },
    { id: "doing", name: "In Progress", cards: [] },
    { id: "review", name: "Review", cards: [] },
    { id: "done", name: "Done", cards: [] },
  ];
}

beforeEach(() => {
  fetchKanbanMock.mockReset();
  createCardMock.mockReset();
  updateCardMock.mockReset();
  deleteCardMock.mockReset();
  renameColumnMock.mockReset();
  moveCardMock.mockReset();
  fetchChatHistoryMock.mockReset();
  sendChatMessageMock.mockReset();
  clearChatHistoryMock.mockReset();

  fetchKanbanMock.mockResolvedValue({
    user: { id: "u1", username: "user" },
    columns: buildColumns(),
  });
  createCardMock.mockResolvedValue({
    columnId: "backlog",
    card: {
      id: "card-99",
      title: "Prep release demo",
      details: "Outline talking points for Monday's walkthrough.",
    },
  });
  updateCardMock.mockResolvedValue({
    card: {
      id: "card-1",
      title: "Updated title",
      details: "Updated details",
    },
  });
  deleteCardMock.mockResolvedValue({ deleted: true });
  renameColumnMock.mockResolvedValue({
    column: {
      id: "backlog",
      name: "Ideas",
    },
  });
  moveCardMock.mockResolvedValue({
    cardId: "card-1",
    toColumnId: "todo",
    toIndex: 0,
  });
  fetchChatHistoryMock.mockResolvedValue({ messages: [] });
  sendChatMessageMock.mockResolvedValue({
    ai_response: "No updates needed.",
    kanban_updates: [],
  });
  clearChatHistoryMock.mockResolvedValue({ cleared: true });
});

describe("KanbanBoard", () => {
  it("loads board state from backend", async () => {
    render(<KanbanBoard username="user" />);

    expect(screen.getByTestId("board-title")).toHaveTextContent("Project Pulse");
    expect(screen.getByTestId("board-loading")).toHaveTextContent("Loading board...");

    await screen.findByText("Draft launch messaging");
    expect(
      screen.getAllByTestId(/^column-(backlog|todo|doing|review|done)$/),
    ).toHaveLength(5);
    expect(fetchKanbanMock).toHaveBeenCalledWith("user");
    expect(fetchChatHistoryMock).toHaveBeenCalledWith("user");
  });

  it("renames a column and persists on blur", async () => {
    const user = userEvent.setup();
    render(<KanbanBoard username="user" />);

    const backlogName = (await screen.findByTestId(
      "column-name-backlog",
    )) as HTMLInputElement;

    await user.clear(backlogName);
    await user.type(backlogName, "Ideas");
    backlogName.blur();

    await waitFor(() => {
      expect(renameColumnMock).toHaveBeenCalledWith("user", "backlog", "Ideas");
    });
    expect(backlogName).toHaveValue("Ideas");
  });

  it("adds, edits, and deletes a card through API calls", async () => {
    const user = userEvent.setup();
    render(<KanbanBoard username="user" />);

    await screen.findByTestId("column-backlog");

    await user.type(screen.getByTestId("add-title-backlog"), "Prep release demo");
    await user.type(
      screen.getByTestId("add-details-backlog"),
      "Outline talking points for Monday's walkthrough.",
    );
    await user.click(screen.getByTestId("add-card-backlog"));

    expect(createCardMock).toHaveBeenCalledWith("user", "backlog", {
      title: "Prep release demo",
      details: "Outline talking points for Monday's walkthrough.",
    });
    await screen.findByText("Prep release demo");

    await user.click(screen.getByTestId("edit-card-card-1"));
    await user.clear(screen.getByTestId("edit-title-card-1"));
    await user.type(screen.getByTestId("edit-title-card-1"), "Updated title");
    await user.clear(screen.getByTestId("edit-details-card-1"));
    await user.type(screen.getByTestId("edit-details-card-1"), "Updated details");
    await user.click(screen.getByTestId("save-card-card-1"));

    await waitFor(() => {
      expect(updateCardMock).toHaveBeenCalledWith("user", "card-1", {
        title: "Updated title",
        details: "Updated details",
      });
    });

    const backlogColumn = screen.getByTestId("column-backlog");
    const backlogScope = within(backlogColumn);
    await user.click(backlogScope.getByTestId("delete-card-card-1"));
    await waitFor(() => {
      expect(deleteCardMock).toHaveBeenCalledWith("user", "card-1");
    });
    expect(screen.queryByText("Updated title")).not.toBeInTheDocument();
  });

  it("sends a chat message and applies AI board updates", async () => {
    const user = userEvent.setup();
    sendChatMessageMock.mockResolvedValueOnce({
      ai_response: "I added a card in To Do.",
      kanban_updates: [
        {
          action: "create_card",
          target: { columnId: "todo", cardId: "ai-card-1" },
          data: { title: "AI generated task", details: "From chat assistant" },
        },
      ],
    });

    render(<KanbanBoard username="user" />);
    await screen.findByTestId("column-todo");

    await user.type(screen.getByTestId("chat-input"), "Create a task");
    await user.click(screen.getByTestId("chat-send"));

    await waitFor(() => {
      expect(sendChatMessageMock).toHaveBeenCalledWith("user", "Create a task");
    });
    expect(await screen.findByText("I added a card in To Do.")).toBeInTheDocument();
    expect(screen.getByTestId("column-todo")).toHaveTextContent("AI generated task");
  });
});
