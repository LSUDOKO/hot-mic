import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, expect, test, type BrowserContext, type Page } from "@playwright/test";

/**
 * Loads the real extension into Chromium and opens a stand-in for Google Meet
 * at https://meet.google.com with Meet's own CSP (Trusted Types + nonce
 * scripts). The page calls getUserMedia like Meet does; we check that the
 * camera track it gets carries the card column.
 */
const API = "https://hot-mic.test";
const dist = path.resolve("extension/dist");

const CSP = [
  "require-trusted-types-for 'script'",
  "script-src 'nonce-meet' 'strict-dynamic' https: http:; object-src 'none'; base-uri 'self'",
];

const MEET = `<!doctype html><html><body style="margin:0;background:#202124">
<video id="v" autoplay muted playsinline width="640" height="480"></video>
<script nonce="meet">
  window.cam = navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 }, audio: true })
    .then((s) => { document.getElementById("v").srcObject = s; return s; });
  // Mean brightness of the bottom of the right-hand column, where cards land.
  window.cardRegion = () => {
    const v = document.getElementById("v");
    const c = document.createElement("canvas");
    c.width = v.videoWidth; c.height = v.videoHeight;
    const x = c.getContext("2d");
    x.drawImage(v, 0, 0);
    const d = x.getImageData(c.width * 0.75, c.height * 0.55, c.width * 0.2, c.height * 0.35).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += (d[i] + d[i + 1] + d[i + 2]) / 3;
    return sum / (d.length / 4);
  };
</script></body></html>`;

let context: BrowserContext;
let page: Page;

test.beforeAll(async ({}, info) => {
  info.setTimeout(120_000);
  execFileSync("node", ["extension/build.mjs"], { env: { ...process.env, HOTMIC_API: API }, stdio: "inherit" });
  context = await chromium.launchPersistentContext(mkdtempSync(path.join(tmpdir(), "hotmic-")), {
    channel: "chromium",
    permissions: ["camera", "microphone"],
    args: [
      `--disable-extensions-except=${dist}`,
      `--load-extension=${dist}`,
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
    ],
  });
  await context.route("https://meet.google.com/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      headers: { "content-security-policy": CSP.join(", ") },
      body: MEET,
    }),
  );
  // The extension talks to API; serve it from the local demo-mode build.
  await context.route(`${API}/**`, async (route) => {
    const url = route.request().url().replace(API, "http://localhost:3200");
    const res = await route.fetch({ url });
    await route.fulfill({ response: res });
  });
  page = await context.newPage();
});

test.afterAll(async () => context?.close());

test("the Meet camera track carries the OpenUI card column", async () => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("https://meet.google.com/abc-defg-hij");
  await page.waitForFunction(() => (document.getElementById("v") as HTMLVideoElement).videoWidth > 0);

  // Meet got a generated track, not the raw camera, and its size is the camera's.
  const track = await page.evaluate(async () => {
    const s = await (window as unknown as { cam: Promise<MediaStream> }).cam;
    const t = s.getVideoTracks()[0];
    return { ctor: t.constructor.name, width: t.getSettings().width, audio: s.getAudioTracks().length };
  });
  expect(track).toEqual({ ctor: "MediaStreamTrackGenerator", width: 1280, audio: 1 });

  const dock = page.locator("hot-mic-dock");
  await expect(dock.getByText("Hot Mic", { exact: true })).toBeVisible();
  const before = await page.evaluate(() => (window as unknown as { cardRegion: () => number }).cardRegion());

  await dock.getByLabel("Say something").fill("sales went from 40 lakh to 90 lakh this quarter");
  await dock.getByRole("button", { name: "Burn" }).click();
  await expect(dock.getByTestId("hud-stat")).toContainText("90L");
  await expect(page.locator("#hotmic-overlay")).toHaveAttribute("data-empty", "0");

  // The dark glass card now covers the bottom of the right column in the video.
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { cardRegion: () => number }).cardRegion()))
    .toBeLessThan(before * 0.85);

  await dock.getByRole("button", { name: "Clear" }).click();
  await expect(page.locator("#hotmic-overlay")).toHaveAttribute("data-empty", "1");
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { cardRegion: () => number }).cardRegion()))
    .toBeGreaterThan(before * 0.95);

  // Meet stopping its track releases the real camera.
  const ended = await page.evaluate(async () => {
    const s = await (window as unknown as { cam: Promise<MediaStream> }).cam;
    s.getVideoTracks()[0].stop();
    return s.getVideoTracks()[0].readyState;
  });
  expect(ended).toBe("ended");
  expect(errors).toEqual([]);
});
