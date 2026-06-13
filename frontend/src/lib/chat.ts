import type { ChatUpdate } from "@/lib/api";
import {
  addCardToColumn,
  deleteCardFromColumn,
  findCardLocation,
  moveCard,
  renameColumn,
  type Card,
  type Column,
} from "@/lib/kanban";

function updateCard(
  columns: Column[],
  cardId: string,
  title?: string,
  details?: string,
): Column[] {
  return columns.map((column) => ({
    ...column,
    cards: column.cards.map((card) =>
      card.id === cardId
        ? {
            ...card,
            ...(title !== undefined ? { title } : {}),
            ...(details !== undefined ? { details } : {}),
          }
        : card,
    ),
  }));
}

function deleteCard(columns: Column[], cardId: string): Column[] {
  const location = findCardLocation(columns, cardId);
  if (!location) {
    return columns;
  }
  return deleteCardFromColumn(columns, location.columnId, cardId);
}

export function applyChatKanbanUpdates(
  columns: Column[],
  updates: ChatUpdate[],
): Column[] {
  let nextColumns = columns;

  for (const update of updates) {
    if (update.action === "create_card") {
      const columnId = update.target.columnId;
      const cardId = update.target.cardId;
      const title = update.data.title;
      if (!columnId || !cardId || !title) {
        continue;
      }
      const card: Card = {
        id: cardId,
        title,
        details: update.data.details ?? "",
      };
      nextColumns = addCardToColumn(nextColumns, columnId, card);
      continue;
    }

    if (update.action === "edit_card") {
      const cardId = update.target.cardId;
      if (!cardId) {
        continue;
      }
      nextColumns = updateCard(
        nextColumns,
        cardId,
        update.data.title,
        update.data.details,
      );
      continue;
    }

    if (update.action === "delete_card") {
      const cardId = update.target.cardId;
      if (!cardId) {
        continue;
      }
      nextColumns = deleteCard(nextColumns, cardId);
      continue;
    }

    if (update.action === "move_card") {
      const cardId = update.target.cardId;
      const toColumnId = update.data.toColumnId;
      if (!cardId || !toColumnId) {
        continue;
      }
      const sourceLocation = findCardLocation(nextColumns, cardId);
      if (!sourceLocation) {
        continue;
      }
      nextColumns = moveCard(nextColumns, {
        cardId,
        fromColumnId: sourceLocation.columnId,
        toColumnId,
        toIndex: update.data.toIndex ?? Number.MAX_SAFE_INTEGER,
      });
      continue;
    }

    if (update.action === "rename_column") {
      const columnId = update.target.columnId;
      const newName = update.data.newName;
      if (!columnId || !newName) {
        continue;
      }
      nextColumns = renameColumn(nextColumns, columnId, newName);
    }
  }

  return nextColumns;
}
