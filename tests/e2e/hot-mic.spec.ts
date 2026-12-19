import { expect, test, type Page } from "@playwright/test";

async function say(page: Page, text: string) {
  const input = page.getByLabel("Say something");
  await input.fill(text);
  await input.press("Enter");
}

const completedCards = (page: Page) => page.locator('.stage-card[data-status="done"]');

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
  (page as Page & { errors: string[] }).errors = errors;
  await page.goto("/");
});

test.afterEach(async ({ page }) => {
  expect((page as Page & { errors: string[] }).errors).toEqual([]);
});

test("camera is opt-in; Start, mirror, device selection and Stop control a real local preview", async ({ page }) => {
  const camera = page.getByLabel("Your camera");
  await expect(page.locator(".stage-cam")).toHaveAttribute("data-camera-state", "idle");
  expect(await camera.evaluate((element) => (element as HTMLVideoElement).srcObject)).toBeNull();
  await expect(page.getByRole("button", { name: "Hands off" })).toBeDisabled();
  await expect(page.locator(".studio-mode")).toHaveAttribute("data-mode", "unknown");
  await page.getByRole("button", { name: "Start camera", exact: true }).click();
  await expect(page.locator(".stage-cam")).toHaveAttribute("data-camera-state", "live");
  await expect.poll(() => camera.evaluate((element) => (element as HTMLVideoElement).videoWidth)).toBeGreaterThan(0);
  await expect(page.getByLabel("Camera device", { exact: true })).toBeVisible();
  await expect(camera).toHaveAttribute("data-mirrored", "true");
  await page.getByRole("button", { name: "Mirror on", exact: true }).click();
  await expect(camera).toHaveAttribute("data-mirrored", "false");
  await page.getByRole("button", { name: "Stop camera", exact: true }).click();
  await expect(page.locator(".stage-cam")).toHaveAttribute("data-camera-state", "idle");
  expect(await camera.evaluate((element) => (element as HTMLVideoElement).srcObject)).toBeNull();
  await expect(page.getByRole("button", { name: "Hands off" })).toBeDisabled();
  await expect(page.getByText("Local camera + interactive cards. Not broadcast to a call.")).toBeVisible();
});

test("camera permission failure offers retry without reloading", async ({ page }) => {
  await page.addInitScript(() => {
    const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    let attempts = 0;
    navigator.mediaDevices.getUserMedia = (constraints) => {
      if (++attempts === 1) return Promise.reject(new DOMException("Denied for test", "NotAllowedError"));
      return original(constraints);
    };
  });
  await page.reload();
  await page.getByRole("button", { name: "Start camera", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Camera access is blocked" })).toBeVisible();
  await page.getByRole("button", { name: "Retry camera", exact: true }).click();
  await expect(page.locator(".stage-cam")).toHaveAttribute("data-camera-state", "live");
});

test("a number burns into a streamed Stat + Bars card without requiring a camera", async ({ page }) => {
  await say(page, "sales went from 40 lakh to 90 lakh this quarter");
  const card = page.getByTestId("hud-card");
  await expect(card).toBeVisible();
  await expect(card.getByTestId("hud-stat")).toContainText("90L");
  await expect(card.getByTestId("hud-bars")).toContainText("Before");
  await expect(completedCards(page)).toHaveCount(1);
  await expect(page.locator(".studio-mode")).toHaveAttribute("data-mode", "demo");
  await expect(page.locator(".stage-cam")).toHaveAttribute("data-camera-state", "idle");
});

test("local poll tally locks a decision into the session panel", async ({ page }) => {
  await say(page, "options for the offsite: Goa, Manali or Jaipur");
  const poll = page.getByTestId("hud-poll");
  await expect(poll).toBeVisible();
  await poll.getByRole("button", { name: /Manali/ }).click();
  await poll.getByRole("button", { name: /Manali/ }).click();
  await expect(poll.getByRole("button", { name: /Manali/ })).toContainText("2");
  await poll.getByRole("button", { name: "Lock it in" }).click();
  await expect(page.getByTestId("decision")).toContainText("Manali");
  await expect(page.getByTestId("decision")).toContainText("Local decision");
  await expect(page.getByTestId("decision")).not.toContainText("Sent to Slack");
});

test("outer Refine submits a request in place and Undo restores the previous card", async ({ page }) => {
  await say(page, "options for the offsite: Goa, Manali or Jaipur");
  await expect(completedCards(page)).toHaveCount(1);
  const card = page.locator(".stage-card");
  const originalId = await card.getAttribute("data-card-id");
  await card.getByRole("button", { name: "Goa: 0 votes", exact: true }).click();
  await card.getByRole("button", { name: "Refine", exact: true }).click();
  await card.locator(".stage-card__refine").locator("input, textarea").fill("Keep the options and add a note to confirm travel dates");
  await card.locator(".stage-card__refine").getByRole("button", { name: /apply|generate|update|refine/i }).click();
  await expect(card.getByTestId("hud-note")).toContainText("confirm travel dates");
  await expect(completedCards(page)).toHaveCount(1);
  await expect(card).toHaveAttribute("data-card-id", originalId!);
  await expect(card.getByTestId("hud-poll")).toBeVisible();
  await expect(card.getByRole("button", { name: "Goa: 1 vote", exact: true })).toBeVisible();
  await card.getByRole("button", { name: /undo/i }).click();
  await expect(card.getByTestId("hud-note")).toHaveCount(0);
  await expect(card.getByTestId("hud-poll")).toBeVisible();
  await expect(card.getByRole("button", { name: "Goa: 1 vote", exact: true })).toBeVisible();
});

test("split slider recomputes the per-person share", async ({ page }) => {
  await say(page, "budget is 50 thousand for 10 people");
  const split = page.getByTestId("hud-split");
  await expect(split).toContainText("5,000");
  await split.getByLabel("People").fill("20");
  await expect(split).toContainText("2,500");
});

test("keeps at most three cards, Esc clears, and clean stage has an explicit exit", async ({ page }) => {
  for (const utterance of ["we crossed 1200 users", "we crossed 1300 users", "we crossed 1400 users", "we crossed 1500 users"]) {
    await say(page, utterance);
    await expect(completedCards(page).last()).toContainText(utterance);
  }
  await expect(page.locator(".stage-card")).toHaveCount(3);
  await page.getByRole("button", { name: "Enter clean stage" }).click();
  await expect(page.locator(".stage-bar")).toBeHidden();
  await expect(page.getByLabel("Session panel")).toBeHidden();
  await page.getByRole("button", { name: /Exit clean stage/ }).click();
  await expect(page.locator(".stage-bar")).toBeVisible();
  await page.getByRole("heading", { name: "Hot Mic" }).click();
  await page.keyboard.press("s");
  await expect(page.locator(".stage-bar")).toBeHidden();
  await page.keyboard.press("s");
  await expect(page.locator(".stage-bar")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".stage-card")).toHaveCount(0);
  await expect(page.getByTestId("session-card")).toHaveCount(4);
});

test("starters use the normal burn path for all seven supported card kinds", async ({ page }) => {
  const kinds = [
    ["Stat", "hud-stat"], ["Poll", "hud-poll"], ["Split", "hud-split"],
    ["Checklist", "hud-check"], ["Timeline", "hud-timeline"], ["Timebox", "hud-timer"], ["Note", "hud-note"],
  ];
  for (const [kind, testId] of kinds) {
    await page.locator(".studio-starters").getByRole("button", { name: new RegExp(`^${kind}`) }).click();
    await expect(completedCards(page).last().getByTestId(testId)).toBeVisible();
    await page.getByRole("button", { name: "Clear stage", exact: true }).click();
  }
});

test("five-minute timebox counts down, pauses, resumes and resets", async ({ page }) => {
  await page.locator(".studio-starters").getByRole("button", { name: /^Timebox/ }).click();
  await expect(completedCards(page)).toHaveCount(1);
  const timer = page.getByTestId("hud-timer");
  await expect(timer.getByRole("timer")).toHaveText("5:00");
  await page.clock.install();
  await timer.getByRole("button", { name: "Start", exact: true }).click();
  await page.clock.fastForward(2000);
  await expect(timer.getByRole("timer")).toHaveText("4:58");
  await timer.getByRole("button", { name: "Pause", exact: true }).click();
  await page.clock.fastForward(5000);
  await expect(timer.getByRole("timer")).toHaveText("4:58");
  await timer.getByRole("button", { name: "Start", exact: true }).click();
  await page.clock.fastForward(1000);
  await expect(timer.getByRole("timer")).toHaveText("4:57");
  await timer.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(timer.getByRole("timer")).toHaveText("5:00");
});

test("session history, bookmarks, exports and opt-in local restore work", async ({ page }) => {
  await say(page, "we crossed 1200 users");
  await expect(completedCards(page)).toHaveCount(1);
  await page.locator(".stage-card").getByRole("button", { name: "Bookmark", exact: true }).click();
  await page.getByRole("button", { name: /^Bookmarks/ }).click();
  await expect(page.getByTestId("session-card")).toHaveCount(1);
  await page.getByRole("button", { name: "Clear stage", exact: true }).click();
  await page.getByTestId("session-card").getByRole("button", { name: "Restore", exact: true }).click();
  await expect(completedCards(page)).toHaveCount(1);

  for (const [label, extension] of [["Export JSON", /\.json$/], ["Export Markdown", /\.md$/]] as const) {
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: label, exact: true }).click();
    expect((await downloadPromise).suggestedFilename()).toMatch(extension);
  }
  const save = page.getByRole("checkbox", { name: "Save this session on this device" });
  await expect(save).not.toBeChecked();
  await save.check();
  await expect(page.getByRole("button", { name: "Restore saved session" })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Restore saved session" }).click();
  await expect(completedCards(page)).toContainText("we crossed 1200 users");
  await page.getByRole("button", { name: "Discard local save", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "Save this session on this device" })).not.toBeChecked();
  await page.reload();
  await expect(page.getByRole("button", { name: "Restore saved session" })).toHaveCount(0);
});

test("mobile composer, field-safe shortcuts, placement and focused card navigation work", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await say(page, "we crossed 1200 users");
  await expect(completedCards(page)).toHaveCount(1);
  const input = page.getByLabel("Say something");
  await input.fill("b s");
  await input.press("Escape");
  await expect(page.locator(".stage")).not.toHaveClass(/is-stage/);
  await expect(completedCards(page)).toHaveCount(1);
  await expect(input).toHaveValue("b s");
  await page.getByLabel("Card placement", { exact: true }).selectOption("left");
  await page.getByLabel("Card placement", { exact: true }).press("s");
  await expect(page.locator(".stage")).not.toHaveClass(/is-stage/);
  await expect(page.locator(".stage")).toHaveAttribute("data-placement", "left");
  await page.getByLabel("Card size", { exact: true }).selectOption("large");
  await say(page, "we crossed 1300 users");
  await expect(completedCards(page).last()).toContainText("1300");
  await expect(page.locator(".stage-card:visible")).toHaveCount(1);
  await page.getByRole("button", { name: "Previous card", exact: true }).click();
  await expect(page.locator(".stage-card:visible")).toContainText("1200");
  await page.getByRole("button", { name: "Next card", exact: true }).click();
  await expect(page.locator(".stage-card:visible")).toContainText("1300");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expect(page.getByText("Speech recognition may process audio using your browser’s service. Typing works without a mic.")).toBeVisible();
  await page.getByRole("button", { name: "Enter clean stage" }).click();
  await page.getByRole("button", { name: /Exit clean stage/ }).click();
  await expect(input).toBeVisible();
});

test("chrome follows system theme while broadcast cards retain contrast", async ({ page }) => {
  await say(page, "we crossed 1200 users");
  await expect(completedCards(page)).toHaveCount(1);
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  for (const selector of [".stage-brand h1", ".studio-compose h2", ".studio-panel-heading h2", ".studio-save__toggle"]) {
    await expect(page.locator(selector)).toHaveCSS("color", "rgb(36, 38, 38)");
  }
  const light = await page.locator(".hud-card").evaluate((element) => getComputedStyle(element).backgroundColor);
  const chromeLight = await page.locator(".studio-compose").evaluate((element) => getComputedStyle(element).backgroundColor);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator(".studio-compose h2")).toHaveCSS("color", "rgb(241, 241, 236)");
  expect(await page.locator(".hud-card").evaluate((element) => getComputedStyle(element).backgroundColor)).toBe(light);
  expect(await page.locator(".studio-compose").evaluate((element) => getComputedStyle(element).backgroundColor)).not.toBe(chromeLight);
});

test("burn API rejects bad requests", async ({ request }) => {
  expect((await request.post("/api/burn", { data: "x", headers: { "content-type": "text/plain" } })).status()).toBe(415);
  expect((await request.post("/api/burn", { data: { utterance: "" } })).status()).toBe(400);
  const response = await request.post("/api/burn", { data: { utterance: "we crossed 1200 users" } });
  expect(response.status()).toBe(200);
  expect(await response.text()).toMatch(/^root = Hud\(/);
});
