import { describe, expect, it } from "vitest";
import {
  INITIAL_COLUMNS,
  addCardToColumn,
  deleteCardFromColumn,
  findCardLocation,
  getNextCardNumber,
  moveCard,
  renameColumn,
} from "./kanban";

describe("kanban board state helpers", () => {
  it("renames a column", () => {
    const renamed = renameColumn(INITIAL_COLUMNS, "backlog", "Ideas");
    expect(renamed.find((column) => column.id === "backlog")?.name).toBe("Ideas");
  });

  it("adds and deletes cards in a column", () => {
    const added = addCardToColumn(INITIAL_COLUMNS, "todo", {
      id: "card-999",
      title: "Write acceptance checklist",
      details: "Confirm feature behavior before release.",
    });
    expect(
      added.find((column) => column.id === "todo")?.cards.at(-1)?.title,
    ).toBe("Write acceptance checklist");

    const removed = deleteCardFromColumn(added, "todo", "card-999");
    expect(
      removed.find((column) => column.id === "todo")?.cards.some((card) => card.id === "card-999"),
    ).toBe(false);
  });

  it("moves a card between different columns", () => {
    const moved = moveCard(INITIAL_COLUMNS, {
      cardId: "card-3",
      fromColumnId: "todo",
      toColumnId: "doing",
      toIndex: 1,
    });

    expect(
      moved.find((column) => column.id === "todo")?.cards.some((card) => card.id === "card-3"),
    ).toBe(false);
    expect(moved.find((column) => column.id === "doing")?.cards[1]?.id).toBe("card-3");
  });

  it("reorders cards within the same column", () => {
    const moved = moveCard(INITIAL_COLUMNS, {
      cardId: "card-2",
      fromColumnId: "backlog",
      toColumnId: "backlog",
      toIndex: 0,
    });

    expect(moved.find((column) => column.id === "backlog")?.cards[0]?.id).toBe(
      "card-2",
    );
  });

  it("finds card locations and next generated number", () => {
    expect(findCardLocation(INITIAL_COLUMNS, "card-7")).toEqual({
      columnId: "review",
      index: 0,
    });
    expect(getNextCardNumber(INITIAL_COLUMNS)).toBe(11);
  });
});
