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
import { FormEvent, Fragment, type ReactNode, useMemo, useState } from "react";
import {
  INITIAL_COLUMNS,
  addCardToColumn,
  deleteCardFromColumn,
  findCardLocation,
  getNextCardNumber,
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

type SortableCardProps = {
  card: Card;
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

function SortableCard({ card, onDelete }: SortableCardProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({
      id: card.id,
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
        <h3>{card.title}</h3>
        <div className="kanbanCardActions">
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
        </div>
      </header>
      <p>{card.details}</p>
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

export function KanbanBoard({ onLogout, username }: KanbanBoardProps) {
  const [columns, setColumns] = useState<Column[]>(INITIAL_COLUMNS);
  const [drafts, setDrafts] = useState<DraftMap>(() =>
    Object.fromEntries(
      INITIAL_COLUMNS.map((column) => [
        column.id,
        { title: "", details: "" },
      ]),
    ),
  );
  const [nextCardNumber, setNextCardNumber] = useState<number>(() =>
    getNextCardNumber(INITIAL_COLUMNS),
  );
  const [activeCardId, setActiveCardId] = useState<string | null>(null);
  const [hoveredColumnId, setHoveredColumnId] = useState<string | null>(null);
  const [dropIndicator, setDropIndicator] = useState<{
    columnId: string;
    index: number;
  } | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
  );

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

  const handleRenameColumn = (columnId: string, name: string) => {
    setColumns((previous) => renameColumn(previous, columnId, name));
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

  const handleAddCard = (event: FormEvent<HTMLFormElement>, columnId: string) => {
    event.preventDefault();
    const draft = drafts[columnId];
    const title = draft.title.trim();
    if (!title) {
      return;
    }

    const details = draft.details.trim();
    const nextCard: Card = {
      id: `card-${nextCardNumber}`,
      title,
      details,
    };

    setColumns((previous) => addCardToColumn(previous, columnId, nextCard));
    setNextCardNumber((previous) => previous + 1);
    setDrafts((previous) => ({
      ...previous,
      [columnId]: { title: "", details: "" },
    }));
  };

  const handleDeleteCard = (columnId: string, cardId: string) => {
    setColumns((previous) => deleteCardFromColumn(previous, columnId, cardId));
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

    setColumns((previous) => {
      const sourceLocation = findCardLocation(previous, activeId);
      if (!sourceLocation) {
        return previous;
      }

      const targetColumnId = getColumnIdFromOverId(overId, previous);
      if (!targetColumnId) {
        return previous;
      }

      const targetCardLocation = findCardLocation(previous, overId);
      const targetColumn = previous.find((column) => column.id === targetColumnId);
      if (!targetColumn) {
        return previous;
      }

      const indicatedIndex =
        dropIndicator && dropIndicator.columnId === targetColumnId
          ? dropIndicator.index
          : null;

      return moveCard(previous, {
        cardId: activeId,
        fromColumnId: sourceLocation.columnId,
        toColumnId: targetColumnId,
        toIndex:
          indicatedIndex ??
          (targetCardLocation ? targetCardLocation.index : targetColumn.cards.length),
      });
    });
  };

  return (
    <main className="appShell">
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
                    handleRenameColumn(column.id, event.target.value)
                  }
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
                        onDelete={(cardId) => handleDeleteCard(column.id, cardId)}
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
                onSubmit={(event) => handleAddCard(event, column.id)}
              >
                <label className="srOnly" htmlFor={`title-${column.id}`}>
                  Card title
                </label>
                <input
                  id={`title-${column.id}`}
                  placeholder="Card title"
                  value={drafts[column.id].title}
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
                  value={drafts[column.id].details}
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
