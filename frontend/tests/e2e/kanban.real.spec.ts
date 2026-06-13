import { expect, test } from "@playwright/test";

async function login(page: import("@playwright/test").Page) {
  await page.getByTestId("login-username").fill("user");
  await page.getByTestId("login-password").fill("password");
  await page.getByTestId("login-submit").click();
  await expect(page.getByTestId("board-title")).toHaveText("Project Pulse");
}

test.describe("Kanban Real Backend Flow", () => {
  test("persists card changes after page refresh", async ({ page }) => {
    const title = `E2E persistence ${Date.now()}`;
    const details = "Created in real backend integration test.";

    await page.goto("/");
    await login(page);

    await page.getByTestId("add-title-backlog").fill(title);
    await page.getByTestId("add-details-backlog").fill(details);
    await page.getByTestId("add-card-backlog").click();
    await expect(page.getByTestId("column-backlog")).toContainText(title);

    await page.reload();
    await expect(page.getByTestId("board-title")).toHaveText("Project Pulse");
    await expect(page.getByTestId("column-backlog")).toContainText(title);
  });

  test("keeps separate boards for different users at the API layer", async ({ request }) => {
    const suffix = Date.now();
    const alice = `alice-${suffix}`;
    const bob = `bob-${suffix}`;
    const aliceTitle = `Alice card ${suffix}`;
    const bobTitle = `Bob card ${suffix}`;

    const createAlice = await request.post("http://127.0.0.1:8000/api/kanban/columns/backlog/cards", {
      headers: {
        "x-user": alice,
      },
      data: {
        title: aliceTitle,
        details: "alice details",
      },
    });
    expect(createAlice.ok()).toBeTruthy();

    const createBob = await request.post("http://127.0.0.1:8000/api/kanban/columns/backlog/cards", {
      headers: {
        "x-user": bob,
      },
      data: {
        title: bobTitle,
        details: "bob details",
      },
    });
    expect(createBob.ok()).toBeTruthy();

    const aliceBoardResponse = await request.get("http://127.0.0.1:8000/api/kanban", {
      headers: {
        "x-user": alice,
      },
    });
    const bobBoardResponse = await request.get("http://127.0.0.1:8000/api/kanban", {
      headers: {
        "x-user": bob,
      },
    });
    expect(aliceBoardResponse.ok()).toBeTruthy();
    expect(bobBoardResponse.ok()).toBeTruthy();

    const aliceBoard = await aliceBoardResponse.json();
    const bobBoard = await bobBoardResponse.json();

    const aliceBacklog = aliceBoard.columns.find(
      (column: { id: string; cards: { title: string }[] }) => column.id === "backlog",
    );
    const bobBacklog = bobBoard.columns.find(
      (column: { id: string; cards: { title: string }[] }) => column.id === "backlog",
    );

    expect(aliceBacklog.cards.some((card: { title: string }) => card.title === aliceTitle)).toBe(
      true,
    );
    expect(aliceBacklog.cards.some((card: { title: string }) => card.title === bobTitle)).toBe(
      false,
    );
    expect(bobBacklog.cards.some((card: { title: string }) => card.title === bobTitle)).toBe(
      true,
    );
    expect(bobBacklog.cards.some((card: { title: string }) => card.title === aliceTitle)).toBe(
      false,
    );
  });
});
