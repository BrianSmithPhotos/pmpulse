import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Home from "./page";

const fetchKanbanMock = vi.fn();

vi.mock("@/lib/api", () => ({
  ApiError: class ApiError extends Error {
    status: number;

    constructor(message: string, status: number) {
      super(message);
      this.status = status;
    }
  },
  fetchKanban: (...args: unknown[]) => fetchKanbanMock(...args),
  createCard: vi.fn(),
  updateCard: vi.fn(),
  deleteCard: vi.fn(),
  renameColumn: vi.fn(),
  moveCard: vi.fn(),
  fetchChatHistory: vi.fn().mockResolvedValue({ messages: [] }),
  sendChatMessage: vi.fn(),
  clearChatHistory: vi.fn(),
}));

beforeEach(() => {
  window.sessionStorage.clear();
  fetchKanbanMock.mockReset();
  fetchKanbanMock.mockResolvedValue({
    user: { id: "u1", username: "user" },
    columns: [
      { id: "backlog", name: "Backlog", cards: [] },
      { id: "todo", name: "To Do", cards: [] },
      { id: "doing", name: "In Progress", cards: [] },
      { id: "review", name: "Review", cards: [] },
      { id: "done", name: "Done", cards: [] },
    ],
  });
});

describe("Home login flow", () => {
  it("shows login on first load and validates credentials", async () => {
    const user = userEvent.setup();
    render(<Home />);

    expect(screen.getByTestId("login-title")).toHaveTextContent("Sign In");

    await user.type(screen.getByTestId("login-username"), "wrong");
    await user.type(screen.getByTestId("login-password"), "bad");
    await user.click(screen.getByTestId("login-submit"));

    expect(screen.getByTestId("login-error")).toHaveTextContent(
      "Invalid credentials. Use user / password.",
    );
    expect(screen.queryByTestId("board-title")).not.toBeInTheDocument();
  });

  it("logs in and logs out with the expected UI transitions", async () => {
    const user = userEvent.setup();
    render(<Home />);

    await user.type(screen.getByTestId("login-username"), "user");
    await user.type(screen.getByTestId("login-password"), "password");
    await user.click(screen.getByTestId("login-submit"));

    expect(await screen.findByTestId("board-title")).toHaveTextContent(
      "Project Pulse",
    );
    expect(screen.getByTestId("logout-button")).toBeInTheDocument();

    await user.click(screen.getByTestId("logout-button"));

    expect(screen.getByTestId("login-title")).toHaveTextContent("Sign In");
    expect(screen.queryByTestId("board-title")).not.toBeInTheDocument();
  });
});
