import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, expect, test, type BrowserContext, type CDPSession, type Page } from "@playwright/test";

/** Real unpacked extension, fake devices and a stand-in Meet page only.
 * Closed-root controls are located via the debugger, but all activation/typing
 * uses trusted mouse/keyboard inputs. No production test backdoors or live calls.
 */
const API = "https://hot-mic.test";
const dist = path.resolve("extension/dist");
const CSP = ["require-trusted-types-for 'script'", "script-src 'nonce-meet' 'strict-dynamic' https: http:; object-src 'none'; base-uri 'self'"];
const MEET = `<!doctype html><html><body style="margin:0;background:#202124">
<video id="v" autoplay muted playsinline width="640" height="360"></video>
<video id="raw" autoplay muted playsinline style="position:absolute;width:1px;height:1px;opacity:0;pointer-events:none"></video>
<script nonce="meet">
  window.sources = [];
  const NativeProcessor = window.MediaStreamTrackProcessor;
  if (NativeProcessor) window.MediaStreamTrackProcessor = class {
    constructor(init) {
      window.sources.push(init.track);
      const raw = document.getElementById('raw');
      raw.srcObject = new MediaStream([init.track]);
      void raw.play();
      const native = new NativeProcessor(init);
      this.readable = native.readable.pipeThrough(new TransformStream({
        transform(frame, controller) {
          if (window.failPipeline) { frame.close(); throw new Error('fixture pipeline failure'); }
          controller.enqueue(frame);
        }
      }));
    }
  };
  if (location.search.includes('unsupported')) window.MediaStreamTrackGenerator = undefined;
  window.cam = navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 }, audio: true })
    .then((stream) => { document.getElementById('v').srcObject = stream; return stream; });
  window.pixels = () => {
    const v = document.getElementById('v');
    const raw = document.getElementById('raw');
    const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
    const ctx = c.getContext('2d'); ctx.drawImage(v, 0, 0);
    const outgoing = ctx.getImageData(0, 0, c.width, c.height).data;
    if (raw.videoWidth) ctx.drawImage(raw, 0, 0, c.width, c.height);
    const source = ctx.getImageData(0, 0, c.width, c.height).data;
    let left = 0, right = 0, brightness = 0, count = 0;
    for (let y = Math.floor(c.height * 0.4); y < c.height; y++) {
      for (let x = 0; x < c.width; x++) {
        const i = (y * c.width + x) * 4;
        let diff = 0;
        for (let k = 0; k < 3; k++) { diff += Math.abs(outgoing[i+k] - source[i+k]) / 3; brightness += outgoing[i+k] / 3; }
        if (x < c.width / 2) left += diff; else right += diff;
        count++;
      }
    }
    return { left: left / (count / 2), right: right / (count / 2), brightness: brightness / count };
  };
</script></body></html>`;

type DOMNode = { nodeName: string; nodeId: number; backendNodeId: number; children?: DOMNode[]; shadowRoots?: DOMNode[] };
type State = { text: string; checked: boolean; value: string; disabled: boolean; x: number; y: number; width: number; height: number };
class ClosedDock {
  constructor(private page: Page, private cdp: CDPSession, private contexts: number[]) {}
  async root(contextId?: number) {
    const { root } = await this.cdp.send("DOM.getDocument", { depth: -1, pierce: true });
    function find(node: DOMNode): DOMNode | undefined {
      if (node.nodeName === "HOT-MIC-DOCK") return node;
      for (const child of [...(node.children ?? []), ...(node.shadowRoots ?? [])]) { const found = find(child); if (found) return found; }
    }
    const host = find(root as DOMNode);
    if (!host?.shadowRoots?.[0]) throw new Error("Closed Hot Mic root not mounted yet");
    const { object } = await this.cdp.send("DOM.resolveNode", { backendNodeId: host.shadowRoots[0].backendNodeId, executionContextId: contextId });
    return object.objectId!;
  }
  async state(selector: string): Promise<State | null> {
    const objectId = await this.root();
    try {
      const result = await this.cdp.send("Runtime.callFunctionOn", {
        objectId, arguments: [{ value: selector }], returnByValue: true,
        functionDeclaration: `function(selector) {
          const node = this.querySelector(selector); if (!node) return null;
          const r = node.getBoundingClientRect();
          return { text: node.textContent, checked: !!node.checked, value: node.value || '', disabled: !!node.disabled, x:r.x, y:r.y, width:r.width, height:r.height };
        }`,
      });
      return result.result.value as State | null;
    } finally { await this.cdp.send("Runtime.releaseObject", { objectId }); }
  }
  async click(selector: string) {
    await expect.poll(async () => { try { const state = await this.state(selector); return !!state && !state.disabled && state.width > 0 && state.x >= 0; } catch { return false; } }).toBe(true);
    const state = (await this.state(selector))!;
    await this.page.mouse.click(state.x + state.width / 2, state.y + state.height / 2);
  }
  async type(text: string) {
    await this.click('input[aria-label="Say something"]');
    await this.page.keyboard.press("ControlOrMeta+A");
    await this.page.keyboard.insertText(text);
  }
  async burn(text = "sales went from 40 lakh to 90 lakh this quarter") {
    await this.type(text);
    await this.click(".dock__burn");
    await expect.poll(async () => (await this.state('.stage-card[data-status="done"]'))?.text).toBeTruthy();
  }
  async text(selector: string) { return (await this.state(selector))?.text ?? ""; }
  async select(selector: string, value: "first" | "last") {
    await this.click(selector);
    await this.page.keyboard.press(value === "first" ? "Home" : "End");
    await this.page.keyboard.press("Enter");
  }
  async isolated() {
    for (const contextId of this.contexts) {
      try {
        const result = await this.cdp.send("Runtime.evaluate", { contextId, expression: "typeof chrome !== 'undefined' && !!chrome.runtime?.id", returnByValue: true });
        if (result.result.value) return contextId;
      } catch { /* Navigated execution contexts are expected to disappear. */ }
    }
    throw new Error("Extension isolated execution context not found");
  }
  async holdPaint() {
    const contextId = await this.isolated();
    await this.cdp.send("Runtime.evaluate", { contextId, expression: `
      globalThis.paintStarted = false;
      const decode = HTMLImageElement.prototype.decode;
      globalThis.paintReleased = new Promise(resolve => { globalThis.releasePaint = resolve; });
      HTMLImageElement.prototype.decode = async function() {
        await decode.call(this); globalThis.paintStarted = true; await globalThis.paintReleased;
      };
    ` });
    return {
      started: async () => (await this.cdp.send("Runtime.evaluate", { contextId, expression: "globalThis.paintStarted", returnByValue: true })).result.value,
      release: async () => { await this.cdp.send("Runtime.evaluate", { contextId, expression: "globalThis.releasePaint()" }); },
    };
  }
  async scriptedActivation(selector: string) {
    const objectId = await this.root(await this.isolated());
    try { await this.cdp.send("Runtime.callFunctionOn", {
      objectId, arguments: [{ value: selector }], functionDeclaration: "function(selector) { this.querySelector(selector).click(); }",
    }); } finally { await this.cdp.send("Runtime.releaseObject", { objectId }); }
  }
}

let context: BrowserContext;
let page: Page;
let dock: ClosedDock;
let errors: string[];
test.describe.configure({ mode: "default" });
test.beforeAll(async ({}, info) => {
  info.setTimeout(120_000);
  execFileSync("node", ["extension/build.mjs"], { env: { ...process.env, HOTMIC_API: API }, stdio: "inherit" });
  context = await chromium.launchPersistentContext(mkdtempSync(path.join(tmpdir(), "hotmic-")), {
    channel: "chromium", permissions: ["camera", "microphone"],
    args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`, "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
  });
  await context.route("https://meet.google.com/**", (route) => route.fulfill({ contentType: "text/html", headers: { "content-security-policy": CSP.join("; ") }, body: MEET }));
  await context.route(`${API}/**`, async (route) => {
    const res = await route.fetch({ url: route.request().url().replace(API, `http://localhost:${process.env.HOTMIC_TEST_PORT ?? 3200}`) });
    await route.fulfill({ response: res });
  });
});
test.beforeEach(async () => {
  page = await context.newPage();
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const cdp = await context.newCDPSession(page);
  const contexts: number[] = [];
  cdp.on("Runtime.executionContextCreated", ({ context }) => contexts.push(context.id));
  await cdp.send("Runtime.enable");
  dock = new ClosedDock(page, cdp, contexts);
});
test.afterEach(async () => { await page.close(); expect(errors).toEqual([]); });
test.afterAll(async () => context?.close());

async function open(query = "") {
  await page.goto(`https://meet.google.com/abc-defg-hij${query}`);
  await page.waitForFunction(() => (document.getElementById("v") as HTMLVideoElement).videoWidth > 0);
  if (!query) await page.waitForFunction(() => {
    const raw = document.getElementById("raw") as HTMLVideoElement;
    return !raw.paused && raw.currentTime > 0;
  });
  await expect.poll(async () => { try { return await dock.text(".dock__camera-status"); } catch { return ""; } }).toContain(query ? "unsupported" : "ready");
}
async function pixels() {
  return page.evaluate(() => (window as unknown as { pixels: () => { left: number; right: number; brightness: number } }).pixels());
}
async function enable() { await dock.click('input[type="checkbox"]'); await expect(page.locator("#hotmic-overlay")).toHaveAttribute("data-empty", "0"); }

test("sharing is initially off, closed-root private, and only trusted activation can opt in or submit", async () => {
  await open();
  expect(await page.evaluate(() => document.querySelector("hot-mic-dock")?.shadowRoot)).toBeNull();
  expect(await page.evaluate(() => document.querySelector('[aria-label="Say something"]'))).toBeNull();
  await dock.scriptedActivation('input[type="checkbox"]');
  await dock.scriptedActivation(".dock__mic");
  expect((await dock.state('input[type="checkbox"]'))?.checked).toBe(false);
  expect((await dock.state(".dock__mic"))?.text).toBe("Mic");
  await dock.type("sales went from 40 lakh to 90 lakh this quarter");
  await dock.scriptedActivation(".dock__burn");
  expect(await dock.state(".stage-card")).toBeNull();
  await dock.click(".dock__burn");
  await expect.poll(() => dock.text('[data-testid="hud-stat"]')).toContain("90L");
  await expect(page.locator("#hotmic-overlay")).toHaveAttribute("data-sharing", "0");
  await expect(page.locator("#hotmic-overlay")).toHaveAttribute("data-empty", "1");
  await expect.poll(async () => (await pixels()).right).toBeLessThan(5);
  await enable();
  await expect.poll(async () => (await pixels()).right).toBeGreaterThan(8);
  await expect.poll(() => dock.text(".dock__camera-status")).toContain("Remote delivery is not verified");
  await dock.click('input[type="checkbox"]');
  await expect(page.locator("#hotmic-overlay")).toHaveAttribute("data-empty", "1");
  await expect.poll(async () => (await pixels()).right).toBeLessThan(5);
});

test("the dock reports its real backend mode and exports in-memory cards", async () => {
  await open();
  await expect.poll(() => dock.text(".dock__mode")).toContain("Backend not checked");
  await dock.burn("timebox five minutes");
  await expect.poll(() => dock.text(".dock__mode")).toContain("Demo mode");
  const download = page.waitForEvent("download");
  await dock.click('button[aria-label="Export session JSON"]');
  const artifact = await download;
  expect(artifact.suggestedFilename()).toBe("hot-mic-session.json");
  const session = JSON.parse(readFileSync((await artifact.path())!, "utf8"));
  expect(session.cards[0].program).toContain('Timer("Discussion", 300)');
  expect(await page.evaluate(() => localStorage.getItem("hot-mic:session:v1"))).toBeNull();
  await expect(page.locator("#hotmic-overlay")).toHaveAttribute("data-sharing", "0");
});

test("left/right placement and small/standard sizes alter outgoing frame pixels", async () => {
  await open(); await dock.burn(); await enable();
  await expect.poll(async () => (await pixels()).right).toBeGreaterThan(8);
  const standard = (await pixels()).right;
  await dock.select('select[aria-label="Card size"]', "first");
  await expect(page.locator("#hotmic-overlay")).toHaveAttribute("data-size", "small");
  await expect.poll(async () => (await pixels()).right).toBeLessThan(standard * 0.85);
  await dock.select('select[aria-label="Frame placement"]', "first");
  await expect(page.locator("#hotmic-overlay")).toHaveAttribute("data-placement", "left");
  await expect.poll(async () => (await pixels()).left).toBeGreaterThan(5);
  await expect.poll(async () => (await pixels()).right).toBeLessThan(5);
});

test("collapse preserves mounted poll state and the shared overlay", async () => {
  await open(); await dock.burn("vote: Monday or Friday");
  await expect.poll(() => dock.text('[data-testid="hud-poll"]')).toContain("Monday");
  await dock.click(".hud-poll__option");
  await expect.poll(() => dock.text(".hud-poll__count")).toBe("1");
  await enable();
  const width = (await dock.state(".dock__cards"))?.width;
  await dock.click(".dock__brand");
  await expect.poll(() => dock.text(".hud-poll__count")).toBe("1");
  expect((await dock.state(".dock__cards"))?.width).toBe(width);
  await expect(page.locator("#hotmic-overlay")).toHaveAttribute("data-empty", "0");
  await expect.poll(async () => (await pixels()).right).toBeGreaterThan(8);
  expect(await dock.state(".dock__notice[role='alert']")).toBeNull();
  await dock.click(".dock__brand");
  await expect.poll(() => dock.text(".hud-poll__count")).toBe("1");
  await dock.click(".hud-poll__option");
  await expect.poll(() => dock.text(".hud-poll__count")).toBe("2");
});

for (const action of ["off", "clear"] as const) {
  test(`a delayed raster cannot restore pixels after sharing ${action}`, async () => {
    await open(); await dock.burn();
    const pending = await dock.holdPaint();
    await dock.click('input[type="checkbox"]');
    await expect.poll(pending.started).toBe(true);
    await dock.click(action === "off" ? 'input[type="checkbox"]' : ".dock__clear");
    await expect(page.locator("#hotmic-overlay")).toHaveAttribute("data-empty", "1");
    await pending.release();
    // Wait for multiple actual outgoing frames, not an arbitrary sleep.
    await page.evaluate(() => new Promise<void>((resolve) => {
      const video = document.getElementById("v") as HTMLVideoElement;
      let count = 0;
      const frame = () => { if (++count === 12) resolve(); else video.requestVideoFrameCallback(frame); };
      video.requestVideoFrameCallback(frame);
    }));
    await expect(page.locator("#hotmic-overlay")).toHaveAttribute("data-empty", "1");
    await expect.poll(async () => (await pixels()).right).toBeLessThan(5);
  });
}

test("native generator mute is black including cards, unmute restores, stop releases source but not audio", async () => {
  await open(); await dock.burn(); await enable();
  const track = await page.evaluate(async () => {
    const stream = await (window as unknown as { cam: Promise<MediaStream> }).cam;
    const video = stream.getVideoTracks()[0];
    video.enabled = false;
    return { ctor: video.constructor.name, enabled: video.enabled, width: video.getSettings().width, audio: stream.getAudioTracks().length };
  });
  expect(track).toEqual({ ctor: "MediaStreamTrackGenerator", enabled: false, width: 1280, audio: 1 });
  await expect.poll(async () => (await pixels()).brightness).toBeLessThan(1);
  await expect.poll(() => dock.text(".dock__camera-status")).toContain("Camera muted");
  await page.evaluate(async () => { (await (window as unknown as { cam: Promise<MediaStream> }).cam).getVideoTracks()[0].enabled = true; });
  await expect.poll(async () => (await pixels()).right).toBeGreaterThan(8);
  const stopped = await page.evaluate(async () => {
    const w = window as unknown as { cam: Promise<MediaStream>; sources: MediaStreamTrack[] };
    const stream = await w.cam; stream.getVideoTracks()[0].stop();
    return { output: stream.getVideoTracks()[0].readyState, source: w.sources[0].readyState, audio: stream.getAudioTracks()[0].readyState };
  });
  expect(stopped).toEqual({ output: "ended", source: "ended", audio: "live" });
  await expect.poll(() => dock.text(".dock__camera-status")).toContain("Camera stopped");
});

test("source-ended and asynchronous pipeline failures release the camera with visible status", async () => {
  await open();
  await page.evaluate(() => (window as unknown as { sources: MediaStreamTrack[] }).sources[0].dispatchEvent(new Event("ended")));
  await expect.poll(() => dock.text(".dock__camera-status")).toContain("Camera stopped");
  await open();
  await page.evaluate(() => { (window as unknown as { failPipeline: boolean }).failPipeline = true; });
  await expect.poll(() => dock.text(".dock__camera-status")).toContain("Camera wrapper failed");
  await expect.poll(() => page.evaluate(async () => {
    const w = window as unknown as { cam: Promise<MediaStream>; sources: MediaStreamTrack[] };
    return { source: w.sources[0].readyState, output: (await w.cam).getVideoTracks()[0].readyState };
  })).toEqual({ source: "ended", output: "ended" });
});

test("unsupported wrapping returns the original camera, and audio-only capture is untouched", async () => {
  await open("?unsupported");
  const tracks = await page.evaluate(async () => {
    const stream = await (window as unknown as { cam: Promise<MediaStream> }).cam;
    const audio = await navigator.mediaDevices.getUserMedia({ audio: true });
    const result = { generated: stream.getVideoTracks()[0].constructor.name === "MediaStreamTrackGenerator", audio: stream.getAudioTracks().length, onlyAudio: audio.getVideoTracks().length === 0 && audio.getAudioTracks().length === 1 };
    audio.getTracks().forEach((track) => track.stop()); return result;
  });
  expect(tracks).toEqual({ generated: false, audio: 1, onlyAudio: true });
});
