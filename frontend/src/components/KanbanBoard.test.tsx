import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { KanbanBoard } from "./KanbanBoard";

describe("KanbanBoard", () => {
  it("renders one board with five fixed columns and seeded data", () => {
    render(<KanbanBoard />);

    expect(screen.getByTestId("board-title")).toHaveTextContent("Project Pulse");
    expect(
      screen.getAllByTestId(/^column-(backlog|todo|doing|review|done)$/),
    ).toHaveLength(5);
    expect(screen.getByText("Draft launch messaging")).toBeInTheDocument();
  });

  it("renames a column", async () => {
    const user = userEvent.setup();
    render(<KanbanBoard />);

    const backlogName = screen.getByTestId("column-name-backlog");
    await user.clear(backlogName);
    await user.type(backlogName, "Ideas");

    expect(backlogName).toHaveValue("Ideas");
  });

  it("adds and deletes a card", async () => {
    const user = userEvent.setup();
    render(<KanbanBoard />);

    await user.type(screen.getByTestId("add-title-backlog"), "Prep release demo");
    await user.type(
      screen.getByTestId("add-details-backlog"),
      "Outline talking points for Monday's walkthrough.",
    );
    await user.click(screen.getByTestId("add-card-backlog"));

    const backlogColumn = screen.getByTestId("column-backlog");
    expect(within(backlogColumn).getByText("Prep release demo")).toBeInTheDocument();

    await user.click(screen.getByTestId("delete-card-card-1"));
    expect(screen.queryByText("Draft launch messaging")).not.toBeInTheDocument();
  });
});
