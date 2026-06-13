"use client";

import {
  DndContext,
  DragEndEvent,
  DragOverlay,
  DragMoveEvent,
  DragOverEvent,
  DragStartEvent,
  PointerSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  FormEvent,
  Fragment,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  ApiError,
  type ChatUpdate,
  createCard,
  deleteCard,
  fetchKanban,
  moveCard as moveCardRequest,
  renameColumn as renameColumnRequest,
  updateCard as updateCardRequest,
} from "@/lib/api";
import { ChatSidebar } from "@/components/ChatSidebar";
import { applyChatKanbanUpdates } from "@/lib/chat";
import {
  addCardToColumn,
  deleteCardFromColumn,
  findCardLocation,
  moveCard,
  renameColumn,
  type Card,
  type Column,
} from "@/lib/kanban";

type DraftMap = Record<
  string,
  {
    title: string;
    details: string;
  }
>;

type EditDraft = {
  title: string;
  details: string;
};

type SortableCardProps = {
  card: Card;
  isEditing: boolean;
  editDraft: EditDraft | null;
  onStartEdit: (card: Card) => void;
  onEditDraftChange: (field: "title" | "details", value: string) => void;
  onSaveEdit: (cardId: string) => Promise<void>;
  onCancelEdit: () => void;
  onDelete: (cardId: string) => void;
};

function DragGripIcon() {
  return (
    <svg
      className="iconGlyph"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="5" cy="4" r="1.2" fill="currentColor" />
      <circle cx="11" cy="4" r="1.2" fill="currentColor" />
      <circle cx="5" cy="8" r="1.2" fill="currentColor" />
      <circle cx="11" cy="8" r="1.2" fill="currentColor" />
      <circle cx="5" cy="12" r="1.2" fill="currentColor" />
      <circle cx="11" cy="12" r="1.2" fill="currentColor" />
    </svg>
  );
}

function DeleteIcon() {
  return (
    <svg
      className="iconGlyph"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M3.5 4.5h9M6.5 2.5h3M5.2 4.5l.5 8h4.6l.5-8M7 6.5v4M9 6.5v4"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function EditIcon() {
  return (
    <svg
      className="iconGlyph"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M3 11.7V13h1.3l7.6-7.6-1.3-1.3L3 11.7Zm9.6-6.1a.92.92 0 0 0 0-1.3l-.9-.9a.92.92 0 0 0-1.3 0l-.7.7 2.2 2.2.7-.7Z"
        fill="currentColor"
      />
    </svg>
  );
}

function SortableCard({
  card,
  isEditing,
  editDraft,
  onStartEdit,
  onEditDraftChange,
  onSaveEdit,
  onCancelEdit,
  onDelete,
}: SortableCardProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({
      id: card.id,
      disabled: isEditing,
    });

  return (
    <article
      ref={setNodeRef}
      className="kanbanCard"
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.35 : 1,
      }}
      data-testid={`card-${card.id}`}
    >
      <header className="kanbanCardHeader">
        {isEditing ? (
          <p className="editLabel">Editing card</p>
        ) : (
          <h3>{card.title}</h3>
        )}
        <div className="kanbanCardActions">
          {!isEditing ? (
            <>
              <button
                type="button"
                className="ghostButton"
                aria-label={`Edit ${card.title}`}
                data-testid={`edit-card-${card.id}`}
                onClick={() => onStartEdit(card)}
              >
                <EditIcon />
              </button>
              <button
                type="button"
                className="dragHandle"
                aria-label={`Drag ${card.title}`}
                data-testid={`drag-handle-${card.id}`}
                {...attributes}
                {...listeners}
              >
                <DragGripIcon />
              </button>
              <button
                type="button"
                className="ghostButton"
                aria-label={`Delete ${card.title}`}
                data-testid={`delete-card-${card.id}`}
                onClick={() => onDelete(card.id)}
              >
                <DeleteIcon />
              </button>
            </>
          ) : null}
        </div>
      </header>
      {isEditing && editDraft ? (
        <form
          className="cardEditForm"
          onSubmit={(event) => {
            event.preventDefault();
            void onSaveEdit(card.id);
          }}
        >
          <label className="srOnly" htmlFor={`edit-title-${card.id}`}>
            Edit title
          </label>
          <input
            id={`edit-title-${card.id}`}
            value={editDraft.title}
            data-testid={`edit-title-${card.id}`}
            onChange={(event) => onEditDraftChange("title", event.target.value)}
          />
          <label className="srOnly" htmlFor={`edit-details-${card.id}`}>
            Edit details
          </label>
          <textarea
            id={`edit-details-${card.id}`}
            rows={2}
            value={editDraft.details}
            data-testid={`edit-details-${card.id}`}
            onChange={(event) => onEditDraftChange("details", event.target.value)}
          />
          <div className="cardEditActions">
            <button
              type="submit"
              className="primaryButton"
              data-testid={`save-card-${card.id}`}
            >
              Save
            </button>
            <button
              type="button"
              className="secondaryButton"
              data-testid={`cancel-edit-${card.id}`}
              onClick={onCancelEdit}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <p>{card.details}</p>
      )}
    </article>
  );
}

type ColumnDropZoneProps = {
  columnId: string;
  children: ReactNode;
};

function ColumnDropZone({ columnId, children }: ColumnDropZoneProps) {
  const { setNodeRef, isOver } = useDroppable({ id: columnId });

  return (
    <div
      ref={setNodeRef}
      className={`cardStack ${isOver ? "cardStackOver" : ""}`}
      data-testid={`dropzone-${columnId}`}
    >
      {children}
    </div>
  );
}

type KanbanBoardProps = {
  onLogout?: () => void;
  username?: string;
};

function getFriendlyErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    return error.message;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return fallback;
}

function upsertDrafts(
  previous: DraftMap,
  columns: Column[],
): DraftMap {
  const next: DraftMap = {};
  for (const column of columns) {
    next[column.id] = previous[column.id] ?? { title: "", details: "" };
  }
  return next;
}

function replaceCard(
  columns: Column[],
  cardId: string,
  nextCard: Card,
): Column[] {
  return columns.map((column) => ({
    ...column,
    cards: column.cards.map((card) => (card.id === cardId ? nextCard : card)),
  }));
}

function updateCardInColumns(
  columns: Column[],
  cardId: string,
  title: string,
  details: string,
): Column[] {
  return columns.map((column) => ({
    ...column,
    cards: column.cards.map((card) =>
      card.id === cardId ? { ...card, title, details } : card,
    ),
  }));
}

function removeCardById(columns: Column[], cardId: string): Column[] {
  return columns.map((column) => ({
    ...column,
    cards: column.cards.filter((card) => card.id !== cardId),
  }));
}

function insertCardAt(
  columns: Column[],
  columnId: string,
  card: Card,
  index: number,
): Column[] {
  return columns.map((column) => {
    if (column.id !== columnId) {
      return column;
    }
    const cards = [...column.cards];
    const insertIndex = clamp(index, 0, cards.length);
    cards.splice(insertIndex, 0, card);
    return { ...column, cards };
  });
}

export function KanbanBoard({ onLogout, username }: KanbanBoardProps) {
  const currentUsername = username ?? "user";
  const [columns, setColumns] = useState<Column[]>([]);
  const [drafts, setDrafts] = useState<DraftMap>({});
  const [columnNames, setColumnNames] = useState<Record<string, string>>({});
  const [activeCardId, setActiveCardId] = useState<string | null>(null);
  const [hoveredColumnId, setHoveredColumnId] = useState<string | null>(null);
  const [dropIndicator, setDropIndicator] = useState<{
    columnId: string;
    index: number;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [toastMessage, setToastMessage] = useState("");
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<EditDraft | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
  );

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
  }, []);

  useEffect(() => {
    if (!toastMessage) {
      return;
    }

    const timeout = window.setTimeout(() => {
      setToastMessage("");
    }, 3200);

    return () => window.clearTimeout(timeout);
  }, [toastMessage]);

  const loadBoard = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const response = await fetchKanban(currentUsername);
      setColumns(response.columns);
      setColumnNames(
        Object.fromEntries(response.columns.map((column) => [column.id, column.name])),
      );
      setDrafts((previous) => upsertDrafts(previous, response.columns));
    } catch (error) {
      setLoadError(getFriendlyErrorMessage(error, "Failed to load Kanban board."));
      setColumns([]);
    } finally {
      setLoading(false);
    }
  }, [currentUsername]);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      void loadBoard();
    }, 0);
    return () => window.clearTimeout(timeout);
  }, [loadBoard]);

  const activeCard = useMemo(() => {
    if (!activeCardId) {
      return null;
    }
    for (const column of columns) {
      const card = column.cards.find((item) => item.id === activeCardId);
      if (card) {
        return card;
      }
    }
    return null;
  }, [activeCardId, columns]);

  const handleRenameColumnInput = (columnId: string, name: string) => {
    setColumns((previous) => renameColumn(previous, columnId, name));
  };

  const handlePersistColumnRename = async (columnId: string) => {
    const column = columns.find((item) => item.id === columnId);
    if (!column) {
      return;
    }

    const nextName = column.name.trim();
    const persistedName = columnNames[columnId] ?? column.name;
    if (nextName === persistedName) {
      return;
    }

    if (!nextName) {
      setColumns((previous) => renameColumn(previous, columnId, persistedName));
      showToast("Column name cannot be empty.");
      return;
    }

    setColumns((previous) => renameColumn(previous, columnId, nextName));
    try {
      await renameColumnRequest(currentUsername, columnId, nextName);
      setColumnNames((previous) => ({ ...previous, [columnId]: nextName }));
    } catch (error) {
      setColumns((previous) => renameColumn(previous, columnId, persistedName));
      showToast(getFriendlyErrorMessage(error, "Could not rename column."));
    }
  };

  const handleDraftChange = (
    columnId: string,
    field: "title" | "details",
    value: string,
  ) => {
    setDrafts((previous) => ({
      ...previous,
      [columnId]: {
        ...previous[columnId],
        [field]: value,
      },
    }));
  };

  const handleAddCard = async (event: FormEvent<HTMLFormElement>, columnId: string) => {
    event.preventDefault();
    const draft = drafts[columnId];
    if (!draft) {
      return;
    }

    const title = draft.title.trim();
    if (!title) {
      return;
    }

    const details = draft.details.trim();
    const tempId = `temp-${Date.now()}-${Math.round(Math.random() * 1000)}`;
    const optimisticCard: Card = { id: tempId, title, details };

    setColumns((previous) => addCardToColumn(previous, columnId, optimisticCard));
    setDrafts((previous) => ({
      ...previous,
      [columnId]: { title: "", details: "" },
    }));

    try {
      const response = await createCard(currentUsername, columnId, { title, details });
      setColumns((previous) => replaceCard(previous, tempId, response.card));
    } catch (error) {
      setColumns((previous) => removeCardById(previous, tempId));
      showToast(getFriendlyErrorMessage(error, "Could not create card."));
    }
  };

  const handleDeleteCard = async (columnId: string, cardId: string) => {
    const column = columns.find((item) => item.id === columnId);
    const cardIndex = column?.cards.findIndex((card) => card.id === cardId) ?? -1;
    const card = cardIndex >= 0 && column ? column.cards[cardIndex] : null;
    if (!card || !column) {
      return;
    }

    setColumns((previous) => deleteCardFromColumn(previous, columnId, cardId));
    if (editingCardId === cardId) {
      setEditingCardId(null);
      setEditDraft(null);
    }

    try {
      await deleteCard(currentUsername, cardId);
    } catch (error) {
      setColumns((previous) => insertCardAt(previous, columnId, card, cardIndex));
      showToast(getFriendlyErrorMessage(error, "Could not delete card."));
    }
  };

  const handleStartEditCard = (card: Card) => {
    setEditingCardId(card.id);
    setEditDraft({ title: card.title, details: card.details });
  };

  const handleSaveCardEdit = async (cardId: string) => {
    if (!editDraft) {
      return;
    }

    const title = editDraft.title.trim();
    if (!title) {
      showToast("Card title cannot be empty.");
      return;
    }

    const details = editDraft.details.trim();
    const previousColumns = columns;

    setColumns((previous) => updateCardInColumns(previous, cardId, title, details));
    setEditingCardId(null);
    setEditDraft(null);

    try {
      await updateCardRequest(currentUsername, cardId, { title, details });
    } catch (error) {
      setColumns(previousColumns);
      showToast(getFriendlyErrorMessage(error, "Could not update card."));
    }
  };

  const handleApplyChatUpdates = (updates: ChatUpdate[]) => {
    if (updates.length === 0) {
      return;
    }
    setColumns((previous) => applyChatKanbanUpdates(previous, updates));
    setColumnNames((previous) => {
      const next = { ...previous };
      for (const update of updates) {
        if (update.action !== "rename_column") {
          continue;
        }
        const columnId = update.target.columnId;
        const newName = update.data.newName?.trim();
        if (!columnId || !newName) {
          continue;
        }
        next[columnId] = newName;
      }
      return next;
    });
  };

  const handleDragStart = (event: DragStartEvent) => {
    setActiveCardId(String(event.active.id));
    setDropIndicator(null);
  };

  const getColumnIdFromOverId = (
    overId: string,
    currentColumns: Column[],
  ): string | null => {
    const exactColumn = currentColumns.find((column) => column.id === overId);
    if (exactColumn) {
      return exactColumn.id;
    }

    const location = findCardLocation(currentColumns, overId);
    return location ? location.columnId : null;
  };

  const getDropIndicatorFromOver = (
    overId: string,
    currentColumns: Column[],
    activeReferenceY: number | null,
    overTop: number,
    overHeight: number,
  ): { columnId: string; index: number } | null => {
    const targetColumnId = getColumnIdFromOverId(overId, currentColumns);
    if (!targetColumnId) {
      return null;
    }

    const targetColumn = currentColumns.find((column) => column.id === targetColumnId);
    if (!targetColumn) {
      return null;
    }

    const targetCardLocation = findCardLocation(currentColumns, overId);
    if (!targetCardLocation) {
      if (targetColumn.cards.length === 0 || activeReferenceY === null) {
        return { columnId: targetColumnId, index: targetColumn.cards.length };
      }

      const relativeY = clamp(activeReferenceY - overTop, 0, overHeight);
      const projectedIndex = Math.round(
        (relativeY / overHeight) * targetColumn.cards.length,
      );
      return {
        columnId: targetColumnId,
        index: clamp(projectedIndex, 0, targetColumn.cards.length),
      };
    }

    const targetMidpointY = overTop + overHeight / 2;
    const insertAfter =
      activeReferenceY !== null && activeReferenceY > targetMidpointY;
    const rawIndex = targetCardLocation.index + (insertAfter ? 1 : 0);

    return {
      columnId: targetColumnId,
      index: clamp(rawIndex, 0, targetColumn.cards.length),
    };
  };

  const updateDropIndicator = (
    over: DragOverEvent["over"] | DragMoveEvent["over"],
    active: DragOverEvent["active"] | DragMoveEvent["active"],
  ) => {
    if (!over) {
      setHoveredColumnId(null);
      setDropIndicator(null);
      return;
    }

    const nextHoveredColumnId = getColumnIdFromOverId(String(over.id), columns);
    setHoveredColumnId(nextHoveredColumnId);

    const activeRect = active.rect.current.translated;
    const activeReferenceY = activeRect
      ? activeRect.top + Math.min(activeRect.height * 0.25, 24)
      : null;
    const nextDropIndicator = getDropIndicatorFromOver(
      String(over.id),
      columns,
      activeReferenceY,
      over.rect.top,
      over.rect.height,
    );
    setDropIndicator(nextDropIndicator);
  };

  const handleDragOver = ({ over, active }: DragOverEvent) => {
    updateDropIndicator(over, active);
  };

  const handleDragMove = ({ over, active }: DragMoveEvent) => {
    updateDropIndicator(over, active);
  };

  const renderDropSlot = (columnId: string, index: number) => {
    const isActiveSlot =
      dropIndicator?.columnId === columnId && dropIndicator.index === index;
    const showAllSlots = Boolean(activeCardId) && hoveredColumnId === columnId;
    if (!showAllSlots && !isActiveSlot) {
      return null;
    }

    return (
      <div
        className={`dropIndicatorLine ${
          isActiveSlot ? "dropIndicatorLineActive" : "dropIndicatorLineGhost"
        }`}
      />
    );
  };

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    setActiveCardId(null);
    setHoveredColumnId(null);
    setDropIndicator(null);
    if (!over) {
      return;
    }

    const activeId = String(active.id);
    const overId = String(over.id);
    if (activeId === overId) {
      return;
    }

    const sourceLocation = findCardLocation(columns, activeId);
    if (!sourceLocation) {
      return;
    }

    const targetColumnId = getColumnIdFromOverId(overId, columns);
    if (!targetColumnId) {
      return;
    }

    const targetCardLocation = findCardLocation(columns, overId);
    const targetColumn = columns.find((column) => column.id === targetColumnId);
    if (!targetColumn) {
      return;
    }

    const indicatedIndex =
      dropIndicator && dropIndicator.columnId === targetColumnId
        ? dropIndicator.index
        : null;
    const toIndex =
      indicatedIndex ??
      (targetCardLocation ? targetCardLocation.index : targetColumn.cards.length);

    const previousColumns = columns;
    const nextColumns = moveCard(columns, {
      cardId: activeId,
      fromColumnId: sourceLocation.columnId,
      toColumnId: targetColumnId,
      toIndex,
    });
    const persistedLocation = findCardLocation(nextColumns, activeId);
    if (!persistedLocation) {
      return;
    }
    if (
      persistedLocation.columnId === sourceLocation.columnId &&
      persistedLocation.index === sourceLocation.index
    ) {
      return;
    }

    setColumns(nextColumns);

    if (editingCardId === activeId) {
      setEditingCardId(null);
      setEditDraft(null);
    }

    void moveCardRequest(
      currentUsername,
      activeId,
      persistedLocation.columnId,
      persistedLocation.index,
    ).catch((error) => {
      setColumns(previousColumns);
      showToast(getFriendlyErrorMessage(error, "Could not move card."));
    });
  };

  return (
    <main className="appShell">
      <div className="boardLayout">
        <section className="boardMain">
          <section className="boardHeader">
            <div className="boardHeaderTop">
              <p className="eyebrow">
                Single Board MVP
                {username ? ` · ${username}` : ""}
              </p>
              {onLogout ? (
                <button
                  type="button"
                  className="secondaryButton"
                  data-testid="logout-button"
                  onClick={onLogout}
                >
                  Log out
                </button>
              ) : null}
            </div>
            <h1 data-testid="board-title">Project Pulse</h1>
            <p>
              A focused, one-board Kanban with five fixed workflow columns and
              smooth card movement.
            </p>
          </section>

          {toastMessage ? (
            <p className="toastMessage" role="status" data-testid="board-toast">
              {toastMessage}
            </p>
          ) : null}

          {loadError ? (
            <section className="boardError" data-testid="board-load-error">
              <p>{loadError}</p>
              <button
                type="button"
                className="secondaryButton"
                data-testid="board-retry"
                onClick={() => {
                  void loadBoard();
                }}
              >
                Retry
              </button>
            </section>
          ) : null}

          {loading ? (
            <section className="boardLoading" data-testid="board-loading">
              Loading board...
            </section>
          ) : null}

          {!loading && !loadError ? (
            <DndContext
              sensors={sensors}
              collisionDetection={closestCorners}
              onDragStart={handleDragStart}
              onDragOver={handleDragOver}
              onDragMove={handleDragMove}
              onDragEnd={handleDragEnd}
              onDragCancel={() => {
                setActiveCardId(null);
                setHoveredColumnId(null);
                setDropIndicator(null);
              }}
            >
              <section className="boardGrid" aria-label="Kanban board">
                {columns.map((column) => (
                  <article
                    key={column.id}
                    className={`kanbanColumn ${
                      activeCardId ? "kanbanColumnDropCandidate" : ""
                    } ${
                      hoveredColumnId === column.id ? "kanbanColumnDropTarget" : ""
                    }`}
                    data-testid={`column-${column.id}`}
                  >
                    <header className="columnHeader">
                      <input
                        className="columnNameInput"
                        value={column.name}
                        data-testid={`column-name-${column.id}`}
                        onChange={(event) =>
                          handleRenameColumnInput(column.id, event.target.value)
                        }
                        onBlur={() => {
                          void handlePersistColumnRename(column.id);
                        }}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault();
                            event.currentTarget.blur();
                          }
                        }}
                      />
                      <p className="columnMeta">
                        <span>{column.cards.length}</span> cards
                      </p>
                    </header>

                    <SortableContext
                      items={column.cards.map((card) => card.id)}
                      strategy={verticalListSortingStrategy}
                    >
                      <ColumnDropZone columnId={column.id}>
                        {column.cards.map((card, index) => (
                          <Fragment key={card.id}>
                            {renderDropSlot(column.id, index)}
                            <SortableCard
                              card={card}
                              isEditing={editingCardId === card.id}
                              editDraft={editingCardId === card.id ? editDraft : null}
                              onStartEdit={handleStartEditCard}
                              onEditDraftChange={(field, value) => {
                                setEditDraft((previous) =>
                                  previous ? { ...previous, [field]: value } : previous,
                                );
                              }}
                              onSaveEdit={handleSaveCardEdit}
                              onCancelEdit={() => {
                                setEditingCardId(null);
                                setEditDraft(null);
                              }}
                              onDelete={(cardId) => void handleDeleteCard(column.id, cardId)}
                            />
                          </Fragment>
                        ))}
                        {renderDropSlot(column.id, column.cards.length)}
                        {column.cards.length === 0 ? (
                          <p className="emptyState">Drop cards here</p>
                        ) : null}
                      </ColumnDropZone>
                    </SortableContext>

                    <form
                      className="cardComposer"
                      onSubmit={(event) => {
                        void handleAddCard(event, column.id);
                      }}
                    >
                      <label className="srOnly" htmlFor={`title-${column.id}`}>
                        Card title
                      </label>
                      <input
                        id={`title-${column.id}`}
                        placeholder="Card title"
                        value={drafts[column.id]?.title ?? ""}
                        data-testid={`add-title-${column.id}`}
                        onChange={(event) =>
                          handleDraftChange(column.id, "title", event.target.value)
                        }
                      />
                      <label className="srOnly" htmlFor={`details-${column.id}`}>
                        Card details
                      </label>
                      <textarea
                        id={`details-${column.id}`}
                        rows={2}
                        placeholder="Card details"
                        value={drafts[column.id]?.details ?? ""}
                        data-testid={`add-details-${column.id}`}
                        onChange={(event) =>
                          handleDraftChange(column.id, "details", event.target.value)
                        }
                      />
                      <button
                        type="submit"
                        className="primaryButton"
                        data-testid={`add-card-${column.id}`}
                      >
                        Add card
                      </button>
                    </form>
                  </article>
                ))}
              </section>

              <DragOverlay>
                {activeCard ? (
                  <article className="kanbanCard overlayCard">
                    <header className="kanbanCardHeader">
                      <h3>{activeCard.title}</h3>
                    </header>
                    <p>{activeCard.details}</p>
                  </article>
                ) : null}
              </DragOverlay>
            </DndContext>
          ) : null}
        </section>

        <ChatSidebar
          username={currentUsername}
          onApplyKanbanUpdates={handleApplyChatUpdates}
        />
      </div>
    </main>
  );
}

function clamp(value: number, min: number, max: number): number {
  if (value < min) {
    return min;
  }
  if (value > max) {
    return max;
  }
  return value;
}
