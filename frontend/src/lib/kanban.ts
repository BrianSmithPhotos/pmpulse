export type Card = {
  id: string;
  title: string;
  details: string;
};

export type Column = {
  id: string;
  name: string;
  cards: Card[];
};

export const INITIAL_COLUMNS: Column[] = [
  {
    id: "backlog",
    name: "Backlog",
    cards: [
      {
        id: "card-1",
        title: "Draft launch messaging",
        details: "Shape core positioning for the first onboarding email.",
      },
      {
        id: "card-2",
        title: "Gather customer quotes",
        details: "Collect three testimonials from pilot users.",
      },
    ],
  },
  {
    id: "todo",
    name: "To Do",
    cards: [
      {
        id: "card-3",
        title: "Design hero banner",
        details: "Finalize desktop and mobile variants in Figma.",
      },
      {
        id: "card-4",
        title: "Plan release notes",
        details: "Summarize MVP scope and key user value.",
      },
    ],
  },
  {
    id: "doing",
    name: "In Progress",
    cards: [
      {
        id: "card-5",
        title: "Implement board interactions",
        details: "Enable smooth card movement between workflow stages.",
      },
      {
        id: "card-6",
        title: "Polish visual hierarchy",
        details: "Tune spacing, typography, and card depth cues.",
      },
    ],
  },
  {
    id: "review",
    name: "Review",
    cards: [
      {
        id: "card-7",
        title: "QA keyboard states",
        details: "Check focus rings and button accessibility behavior.",
      },
      {
        id: "card-8",
        title: "Verify copy consistency",
        details: "Align card language with product tone guidelines.",
      },
    ],
  },
  {
    id: "done",
    name: "Done",
    cards: [
      {
        id: "card-9",
        title: "Project kickoff",
        details: "Shared MVP plan and success criteria with team.",
      },
      {
        id: "card-10",
        title: "Set visual direction",
        details: "Confirmed palette and motion approach for the board.",
      },
    ],
  },
];

type MoveCardInput = {
  cardId: string;
  fromColumnId: string;
  toColumnId: string;
  toIndex: number;
};

type CardLocation = {
  columnId: string;
  index: number;
};

export function renameColumn(
  columns: Column[],
  columnId: string,
  nextName: string,
): Column[] {
  return columns.map((column) =>
    column.id === columnId ? { ...column, name: nextName } : column,
  );
}

export function addCardToColumn(
  columns: Column[],
  columnId: string,
  card: Card,
): Column[] {
  return columns.map((column) =>
    column.id === columnId
      ? { ...column, cards: [...column.cards, card] }
      : column,
  );
}

export function deleteCardFromColumn(
  columns: Column[],
  columnId: string,
  cardId: string,
): Column[] {
  return columns.map((column) =>
    column.id === columnId
      ? { ...column, cards: column.cards.filter((card) => card.id !== cardId) }
      : column,
  );
}

export function findCardLocation(
  columns: Column[],
  cardId: string,
): CardLocation | null {
  for (const column of columns) {
    const index = column.cards.findIndex((card) => card.id === cardId);
    if (index >= 0) {
      return { columnId: column.id, index };
    }
  }

  return null;
}

export function moveCard(columns: Column[], input: MoveCardInput): Column[] {
  const fromColumn = columns.find((column) => column.id === input.fromColumnId);
  const toColumn = columns.find((column) => column.id === input.toColumnId);

  if (!fromColumn || !toColumn) {
    return columns;
  }

  const sourceIndex = fromColumn.cards.findIndex(
    (card) => card.id === input.cardId,
  );
  if (sourceIndex < 0) {
    return columns;
  }

  const card = fromColumn.cards[sourceIndex];
  const sourceWithoutCard = fromColumn.cards.filter(
    (item) => item.id !== input.cardId,
  );

  if (input.fromColumnId === input.toColumnId) {
    const adjustedIndex =
      sourceIndex < input.toIndex ? input.toIndex - 1 : input.toIndex;
    const destinationIndex = clamp(adjustedIndex, 0, sourceWithoutCard.length);
    const reorderedCards = [...sourceWithoutCard];
    reorderedCards.splice(destinationIndex, 0, card);

    return columns.map((column) =>
      column.id === input.fromColumnId
        ? { ...column, cards: reorderedCards }
        : column,
    );
  }

  const destinationIndex = clamp(input.toIndex, 0, toColumn.cards.length);
  const destinationCards = [...toColumn.cards];
  destinationCards.splice(destinationIndex, 0, card);

  return columns.map((column) => {
    if (column.id === input.fromColumnId) {
      return { ...column, cards: sourceWithoutCard };
    }
    if (column.id === input.toColumnId) {
      return { ...column, cards: destinationCards };
    }
    return column;
  });
}

export function getNextCardNumber(columns: Column[]): number {
  let maxCardNumber = 0;

  for (const column of columns) {
    for (const card of column.cards) {
      const matches = /card-(\d+)/.exec(card.id);
      if (!matches) {
        continue;
      }
      maxCardNumber = Math.max(maxCardNumber, Number(matches[1]));
    }
  }

  return maxCardNumber + 1;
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
