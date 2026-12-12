import { expect, test, type Page } from "@playwright/test";

async function say(page: Page, text: string) {
  const input = page.getByLabel("Say something");
  await input.fill(text);
  await input.press("Enter");
}

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  (page as Page & { errors: string[] }).errors = errors;
  await page.goto("/");
});

test.afterEach(async ({ page }) => {
  expect((page as Page & { errors: string[] }).errors).toEqual([]);
});

test("a spoken number burns into a streamed Stat + Bars card over the webcam", async ({ page }) => {
  await expect(page.getByLabel("Your camera")).toBeVisible();
  await say(page, "sales went from 40 lakh to 90 lakh this quarter");
  const card = page.getByTestId("hud-card");
  await expect(card).toBeVisible();
  await expect(card.getByTestId("hud-stat")).toContainText("90L");
  await expect(card.getByTestId("hud-bars")).toContainText("Before");
  await expect(page.locator(".stage-card")).toHaveAttribute("data-status", "done");
});

test("poll votes, lock it in, and the decision lands on the rail", async ({ page }) => {
  await say(page, "options for the offsite: Goa, Manali or Jaipur");
  const poll = page.getByTestId("hud-poll");
  await expect(poll).toBeVisible();
  await poll.getByRole("button", { name: /Manali/ }).click();
  await poll.getByRole("button", { name: /Manali/ }).click();
  await expect(poll.getByRole("button", { name: /Manali/ })).toContainText("2");
  await poll.getByRole("button", { name: "Lock it in" }).click();
  await expect(page.getByTestId("decision")).toContainText("Manali");
});

test("refine replaces the card in place via @ToAssistant", async ({ page }) => {
  await say(page, "options for the offsite: Goa, Manali or Jaipur");
  await expect(page.getByTestId("hud-poll")).toBeVisible();
  await page.getByRole("button", { name: "Refine" }).click();
  await expect(page.getByTestId("hud-note")).toBeVisible();
  await expect(page.locator(".stage-card")).toHaveCount(1);
  await expect(page.getByTestId("hud-poll")).toBeVisible();
});

test("split slider recomputes the per-person share", async ({ page }) => {
  await say(page, "budget is 50 thousand for 10 people");
  const split = page.getByTestId("hud-split");
  await expect(split).toContainText("5,000");
  await split.getByLabel("People").fill("20");
  await expect(split).toContainText("2,500");
});

test("keeps at most three cards, Esc clears, S toggles stage mode", async ({ page }) => {
  for (const u of ["we crossed 1200 users", "we crossed 1300 users", "we crossed 1400 users", "we crossed 1500 users"]) {
    await say(page, u);
    await expect(page.locator('.stage-card[data-status="done"]').last()).toContainText(u);
  }
  await expect(page.locator(".stage-card")).toHaveCount(3);

  await page.locator("body").click({ position: { x: 300, y: 300 } });
  await page.keyboard.press("s");
  await expect(page.locator(".stage-bar")).toBeHidden();
  await page.keyboard.press("s");
  await expect(page.locator(".stage-bar")).toBeVisible();

  await page.locator("body").click({ position: { x: 300, y: 300 } });
  await page.keyboard.press("Escape");
  await expect(page.locator(".stage-card")).toHaveCount(0);
});

test("burn API rejects bad requests", async ({ request }) => {
  expect((await request.post("/api/burn", { data: "x", headers: { "content-type": "text/plain" } })).status()).toBe(415);
  expect((await request.post("/api/burn", { data: { utterance: "" } })).status()).toBe(400);
  const ok = await request.post("/api/burn", { data: { utterance: "we crossed 1200 users" } });
  expect(ok.status()).toBe(200);
  expect(await ok.text()).toMatch(/^root = Hud\(/);
});
