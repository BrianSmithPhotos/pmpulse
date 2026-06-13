import { describe, expect, it } from "vitest";
import { applyChatKanbanUpdates } from "./chat";
import { INITIAL_COLUMNS } from "./kanban";

describe("chat kanban updates", () => {
  it("creates, edits, moves, renames, and deletes cards", () => {
    const created = applyChatKanbanUpdates(INITIAL_COLUMNS, [
      {
        action: "create_card",
        target: { columnId: "todo", cardId: "ai-card-1" },
        data: { title: "AI task", details: "from chat" },
      },
    ]);
    expect(
      created.find((column) => column.id === "todo")?.cards.some((card) => card.id === "ai-card-1"),
    ).toBe(true);

    const edited = applyChatKanbanUpdates(created, [
      {
        action: "edit_card",
        target: { cardId: "ai-card-1" },
        data: { title: "AI task updated", details: "updated details" },
      },
    ]);
    const editedCard = edited
      .find((column) => column.id === "todo")
      ?.cards.find((card) => card.id === "ai-card-1");
    expect(editedCard?.title).toBe("AI task updated");

    const moved = applyChatKanbanUpdates(edited, [
      {
        action: "move_card",
        target: { cardId: "ai-card-1" },
        data: { toColumnId: "doing", toIndex: 0 },
      },
    ]);
    expect(
      moved.find((column) => column.id === "doing")?.cards.some((card) => card.id === "ai-card-1"),
    ).toBe(true);

    const renamed = applyChatKanbanUpdates(moved, [
      {
        action: "rename_column",
        target: { columnId: "backlog" },
        data: { newName: "Ideas" },
      },
    ]);
    expect(renamed.find((column) => column.id === "backlog")?.name).toBe("Ideas");

    const deleted = applyChatKanbanUpdates(renamed, [
      {
        action: "delete_card",
        target: { cardId: "ai-card-1" },
        data: {},
      },
    ]);
    expect(
      deleted.some((column) => column.cards.some((card) => card.id === "ai-card-1")),
    ).toBe(false);
  });
});
