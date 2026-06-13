import { expect, test, type Locator, type Page } from "@playwright/test";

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

  test("loads with one board and five fixed columns", async ({ page }) => {
    await page.goto("/");
    await login(page);

    await expect(page.getByTestId("board-title")).toHaveText("Project Pulse");
    await expect(page.locator('article[data-testid^="column-"]')).toHaveCount(5);
    await expect(page.getByTestId("column-backlog")).toContainText(
      "Draft launch messaging",
    );
  });

  test("renames a column and adds then deletes a card", async ({ page }) => {
    await page.goto("/");
    await login(page);

    await page.getByTestId("column-name-backlog").fill("Ideas");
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
});
