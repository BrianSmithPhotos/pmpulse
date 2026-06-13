import { expect, test, type Locator, type Page, type Route } from "@playwright/test";

type BoardCard = {
  id: string;
  title: string;
  details: string;
};

type BoardColumn = {
  id: string;
  name: string;
  cards: BoardCard[];
};

type BoardState = {
  user: {
    id: string;
    username: string;
  };
  columns: BoardColumn[];
};

type ChatHistoryMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
};

function cloneBoardState(board: BoardState): BoardState {
  return {
    user: { ...board.user },
    columns: board.columns.map((column) => ({
      ...column,
      cards: column.cards.map((card) => ({ ...card })),
    })),
  };
}

function createInitialBoard(username: string): BoardState {
  return {
    user: {
      id: `${username}-id`,
      username,
    },
    columns: [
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
        cards: [],
      },
      {
        id: "review",
        name: "Review",
        cards: [],
      },
      {
        id: "done",
        name: "Done",
        cards: [],
      },
    ],
  };
}

function getOrCreateBoard(
  boardsByUser: Map<string, BoardState>,
  username: string,
): BoardState {
  const board = boardsByUser.get(username);
  if (board) {
    return board;
  }

  const nextBoard = createInitialBoard(username);
  boardsByUser.set(username, nextBoard);
  return nextBoard;
}

function findCardLocation(columns: BoardColumn[], cardId: string) {
  for (const column of columns) {
    const index = column.cards.findIndex((card) => card.id === cardId);
    if (index >= 0) {
      return { column, index };
    }
  }
  return null;
}

function nextCardId(board: BoardState): string {
  let max = 0;
  for (const column of board.columns) {
    for (const card of column.cards) {
      const matches = /card-(\d+)/.exec(card.id);
      if (!matches) {
        continue;
      }
      max = Math.max(max, Number(matches[1]));
    }
  }
  return `card-${max + 1}`;
}

async function fulfillJson(route: Route, payload: unknown, status = 200) {
  await route.fulfill({
    status,
    contentType: "application/json",
    body: JSON.stringify(payload),
  });
}

async function installKanbanApiMock(page: Page) {
  const boardsByUser = new Map<string, BoardState>();
  const chatHistoryByUser = new Map<string, ChatHistoryMessage[]>();
  let messageCounter = 0;

  function nextMessageId(): string {
    messageCounter += 1;
    return `message-${messageCounter}`;
  }

  function appendChatMessage(
    username: string,
    role: "user" | "assistant",
    content: string,
  ): void {
    const history = chatHistoryByUser.get(username) ?? [];
    history.push({
      id: nextMessageId(),
      role,
      content,
      createdAt: new Date().toISOString(),
    });
    chatHistoryByUser.set(username, history);
  }

  await page.route("**/api/kanban**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const method = request.method();
    const username = request.headers()["x-user"] || "user";
    const board = getOrCreateBoard(boardsByUser, username);

    if (method === "GET" && path === "/api/kanban") {
      await fulfillJson(route, cloneBoardState(board));
      return;
    }

    const createMatch = path.match(/^\/api\/kanban\/columns\/([^/]+)\/cards$/);
    if (method === "POST" && createMatch) {
      const payload = request.postDataJSON() as { title?: string; details?: string };
      const targetColumn = board.columns.find((column) => column.id === createMatch[1]);
      if (!targetColumn || !payload.title?.trim()) {
        await fulfillJson(route, { detail: "Invalid request" }, 400);
        return;
      }

      const card: BoardCard = {
        id: nextCardId(board),
        title: payload.title.trim(),
        details: payload.details?.trim() ?? "",
      };
      targetColumn.cards.push(card);
      await fulfillJson(route, { columnId: targetColumn.id, card });
      return;
    }

    const renameMatch = path.match(/^\/api\/kanban\/columns\/([^/]+)$/);
    if (method === "PATCH" && renameMatch) {
      const payload = request.postDataJSON() as { newName?: string };
      const targetColumn = board.columns.find((column) => column.id === renameMatch[1]);
      if (!targetColumn || !payload.newName?.trim()) {
        await fulfillJson(route, { detail: "Invalid request" }, 400);
        return;
      }

      targetColumn.name = payload.newName.trim();
      await fulfillJson(route, {
        column: {
          id: targetColumn.id,
          name: targetColumn.name,
        },
      });
      return;
    }

    const updateCardMatch = path.match(/^\/api\/kanban\/cards\/([^/]+)$/);
    if (method === "PATCH" && updateCardMatch) {
      const payload = request.postDataJSON() as { title?: string; details?: string };
      const cardLocation = findCardLocation(board.columns, updateCardMatch[1]);
      if (!cardLocation) {
        await fulfillJson(route, { detail: "Card not found" }, 404);
        return;
      }

      if (typeof payload.title === "string") {
        cardLocation.column.cards[cardLocation.index].title = payload.title.trim();
      }
      if (typeof payload.details === "string") {
        cardLocation.column.cards[cardLocation.index].details = payload.details.trim();
      }
      await fulfillJson(route, { card: cardLocation.column.cards[cardLocation.index] });
      return;
    }

    const deleteMatch = path.match(/^\/api\/kanban\/cards\/([^/]+)$/);
    if (method === "DELETE" && deleteMatch) {
      const cardLocation = findCardLocation(board.columns, deleteMatch[1]);
      if (!cardLocation) {
        await fulfillJson(route, { detail: "Card not found" }, 404);
        return;
      }

      cardLocation.column.cards.splice(cardLocation.index, 1);
      await fulfillJson(route, { deleted: true, cardId: deleteMatch[1] });
      return;
    }

    const moveMatch = path.match(/^\/api\/kanban\/cards\/([^/]+)\/move$/);
    if (method === "PATCH" && moveMatch) {
      const payload = request.postDataJSON() as {
        toColumnId?: string;
        toIndex?: number;
      };
      const cardLocation = findCardLocation(board.columns, moveMatch[1]);
      const destination = board.columns.find((column) => column.id === payload.toColumnId);
      if (!cardLocation || !destination || typeof payload.toIndex !== "number") {
        await fulfillJson(route, { detail: "Invalid move request" }, 400);
        return;
      }

      const [card] = cardLocation.column.cards.splice(cardLocation.index, 1);
      const toIndex = Math.max(0, Math.min(payload.toIndex, destination.cards.length));
      destination.cards.splice(toIndex, 0, card);

      await fulfillJson(route, {
        cardId: card.id,
        toColumnId: destination.id,
        toIndex,
      });
      return;
    }

    await fulfillJson(route, { detail: "Not Found" }, 404);
  });

  await page.route("**/api/chat**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const method = request.method();
    const username = request.headers()["x-user"] || "user";
    const board = getOrCreateBoard(boardsByUser, username);

    if (method === "GET" && path === "/api/chat/history") {
      await fulfillJson(route, { messages: chatHistoryByUser.get(username) ?? [] });
      return;
    }

    if (method === "DELETE" && path === "/api/chat/history") {
      chatHistoryByUser.set(username, []);
      await fulfillJson(route, { cleared: true });
      return;
    }

    if (method === "POST" && path === "/api/chat") {
      const payload = request.postDataJSON() as { user_message?: string };
      const userMessage = payload.user_message?.trim() ?? "";
      if (!userMessage) {
        await fulfillJson(route, { detail: "user_message cannot be empty." }, 400);
        return;
      }

      appendChatMessage(username, "user", userMessage);

      const updates: Array<{
        action: "create_card";
        target: { columnId: string; cardId: string };
        data: { title: string; details: string };
      }> = [];
      let aiResponse = "I reviewed your board and no updates are needed.";

      if (/create/i.test(userMessage) && /(to do|todo)/i.test(userMessage)) {
        const titleMatch = userMessage.match(/(?:called|titled)\s+"([^"]+)"/i);
        const title = titleMatch?.[1] ?? "AI follow-up task";
        const details = "Created from chat assistant request.";
        const card: BoardCard = {
          id: nextCardId(board),
          title,
          details,
        };
        const todo = board.columns.find((column) => column.id === "todo");
        if (todo) {
          todo.cards.push(card);
          updates.push({
            action: "create_card",
            target: { columnId: "todo", cardId: card.id },
            data: { title, details },
          });
          aiResponse = `I created "${title}" in To Do.`;
        }
      }

      appendChatMessage(username, "assistant", aiResponse);
      await fulfillJson(route, {
        ai_response: aiResponse,
        kanban_updates: updates,
      });
      return;
    }

    await fulfillJson(route, { detail: "Not Found" }, 404);
  });
}

async function dragCard(page: Page, source: Locator, target: Locator) {
  const sourceBox = await source.boundingBox();
  const targetBox = await target.boundingBox();
  if (!sourceBox || !targetBox) {
    throw new Error("Could not resolve drag source or target coordinates.");
  }

  await page.mouse.move(
    sourceBox.x + sourceBox.width / 2,
    sourceBox.y + sourceBox.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    targetBox.x + targetBox.width / 2,
    targetBox.y + Math.min(targetBox.height - 20, targetBox.height / 2),
    { steps: 24 },
  );
  await page.mouse.up();
}

async function login(page: Page) {
  await page.getByTestId("login-username").fill("user");
  await page.getByTestId("login-password").fill("password");
  await page.getByTestId("login-submit").click();
  await expect(page.getByTestId("board-title")).toHaveText("Project Pulse");
}

test.describe("Kanban MVP", () => {
  test.beforeEach(async ({ page }) => {
    await installKanbanApiMock(page);
  });

  test("rejects invalid credentials", async ({ page }) => {
    await page.goto("/");

    await page.getByTestId("login-username").fill("wrong");
    await page.getByTestId("login-password").fill("bad");
    await page.getByTestId("login-submit").click();

    await expect(page.getByTestId("login-error")).toContainText(
      "Invalid credentials",
    );
    await expect(page.getByTestId("board-title")).toHaveCount(0);
  });

  test("loads one board with five fixed columns", async ({ page }) => {
    await page.goto("/");
    await login(page);

    await expect(page.getByTestId("board-title")).toHaveText("Project Pulse");
    await expect(page.locator('article[data-testid^="column-"]')).toHaveCount(5);
    await expect(page.getByTestId("column-backlog")).toContainText(
      "Draft launch messaging",
    );
  });

  test("renames a column, adds, edits, and deletes a card", async ({ page }) => {
    await page.goto("/");
    await login(page);

    await page.getByTestId("column-name-backlog").fill("Ideas");
    await page.keyboard.press("Tab");
    await expect(page.getByTestId("column-name-backlog")).toHaveValue("Ideas");

    await page.getByTestId("add-title-backlog").fill("Prepare stakeholder update");
    await page
      .getByTestId("add-details-backlog")
      .fill("Summarize completed milestones and next milestones.");
    await page.getByTestId("add-card-backlog").click();

    const newCard = page.getByTestId("column-backlog").getByText(
      "Prepare stakeholder update",
    );
    await expect(newCard).toBeVisible();

    await page.getByTestId("edit-card-card-1").click();
    await page.getByTestId("edit-title-card-1").fill("Updated card title");
    await page.getByTestId("edit-details-card-1").fill("Updated card details");
    await page.getByTestId("save-card-card-1").click();
    await expect(page.getByTestId("column-backlog")).toContainText("Updated card title");

    await page
      .getByTestId("column-backlog")
      .getByRole("button", { name: "Delete Prepare stakeholder update" })
      .click();
    await expect(newCard).toHaveCount(0);
  });

  test("moves cards between columns with drag and drop", async ({ page }) => {
    await page.goto("/");
    await login(page);

    const sourceCard = page.getByTestId("drag-handle-card-3");
    const targetColumn = page.getByTestId("dropzone-doing");

    await expect(page.getByTestId("column-todo")).toContainText("Design hero banner");
    await dragCard(page, sourceCard, targetColumn);
    await expect(page.getByTestId("column-doing")).toContainText("Design hero banner");
    await expect(page.getByTestId("column-todo")).not.toContainText(
      "Design hero banner",
    );
  });

  test("persists data after page refresh", async ({ page }) => {
    await page.goto("/");
    await login(page);

    await page.getByTestId("add-title-backlog").fill("Persistence check");
    await page.getByTestId("add-details-backlog").fill("Should survive refresh.");
    await page.getByTestId("add-card-backlog").click();
    await expect(page.getByTestId("column-backlog")).toContainText("Persistence check");

    await page.reload();
    await expect(page.getByTestId("board-title")).toHaveText("Project Pulse");
    await expect(page.getByTestId("column-backlog")).toContainText("Persistence check");
  });

  test("sends chat message and applies AI updates in real time", async ({ page }) => {
    await page.goto("/");
    await login(page);

    await page
      .getByTestId("chat-input")
      .fill('Please create a card called "AI chat task" in To Do.');
    await page.getByTestId("chat-send").click();

    await expect(page.getByTestId("chat-messages")).toContainText(
      'I created "AI chat task" in To Do.',
    );
    await expect(page.getByTestId("column-todo")).toContainText("AI chat task");

    await page.reload();
    await expect(page.getByTestId("chat-messages")).toContainText(
      'I created "AI chat task" in To Do.',
    );
    await expect(page.getByTestId("column-todo")).toContainText("AI chat task");
  });
});
