import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CAPTURE_WIDTH, createOverlayPainter } from "../../extension/src/overlay";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function setup() {
  const ctx = { clearRect: vi.fn(), drawImage: vi.fn() };
  const canvas = document.createElement("canvas");
  vi.spyOn(canvas, "getContext").mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
  const node = document.createElement("div");
  node.append(document.createElement("div"));
  Object.defineProperty(node, "scrollHeight", { value: 9000 });
  const snapshot = vi.fn(() => Promise.resolve(image()));
  const report = vi.fn();
  const painter = createOverlayPainter(canvas, snapshot, report);
  painter.setSource(node);
  return { ctx, canvas, node, snapshot, report, painter };
}
function image() { const canvas = document.createElement("canvas"); canvas.width = 352; canvas.height = 300; return canvas; }

beforeEach(() => vi.useFakeTimers());
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe("private card snapshot publication", () => {
  it("starts off without rasterizing or publishing private cards", async () => {
    const { painter, canvas, ctx, snapshot } = setup();
    painter.request();
    await vi.advanceTimersByTimeAsync(1000);
    expect(canvas.dataset.sharing).toBe("0");
    expect(canvas.dataset.empty).toBe("1");
    expect(snapshot).not.toHaveBeenCalled();
    expect(ctx.drawImage).not.toHaveBeenCalled();
  });

  it.each(["off", "clear", "dispose"] as const)("invalidates delayed work synchronously on %s", async (action) => {
    const { painter, canvas, ctx, snapshot } = setup();
    const pending = deferred<HTMLCanvasElement>();
    snapshot.mockReturnValue(pending.promise);
    painter.setSharing(true);
    await vi.advanceTimersByTimeAsync(120);
    expect(snapshot).toHaveBeenCalledTimes(1);
    if (action === "off") painter.setSharing(false);
    else painter[action]();
    expect(canvas.dataset.empty).toBe("1");
    pending.resolve(image());
    await vi.advanceTimersByTimeAsync(1000);
    expect(ctx.drawImage).not.toHaveBeenCalled();
    expect(canvas.dataset.empty).toBe("1");
    expect(snapshot).toHaveBeenCalledTimes(1);
  });

  it("keeps a single capture in flight and coalesces arbitrarily many dirty requests", async () => {
    const { painter, snapshot, ctx, canvas } = setup();
    const old = deferred<HTMLCanvasElement>();
    snapshot.mockReturnValueOnce(old.promise);
    painter.setSharing(true);
    await vi.advanceTimersByTimeAsync(120);
    for (let i = 0; i < 100; i++) painter.request();
    await vi.advanceTimersByTimeAsync(1000);
    expect(snapshot).toHaveBeenCalledTimes(1);
    old.resolve(image());
    await vi.advanceTimersByTimeAsync(0);
    expect(ctx.drawImage).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(120);
    expect(snapshot).toHaveBeenCalledTimes(2);
    expect(ctx.drawImage).toHaveBeenCalledTimes(1);
    expect(canvas.dataset.empty).toBe("0");
  });

  it("bounds both capture dimensions independent of collapsed layout", async () => {
    const { painter, node, snapshot } = setup();
    node.style.visibility = "hidden";
    painter.setSharing(true);
    await vi.advanceTimersByTimeAsync(120);
    const options = (snapshot.mock.calls[0] as unknown as [HTMLElement, { width: number; height: number; style: Record<string, string>; filter: (node: Node) => boolean }])[1];
    expect(options.width).toBe(CAPTURE_WIDTH);
    expect(options.height).toBe(2048);
    expect(options.style.visibility).toBe("visible");
    const privateMeta = document.createElement("div");
    for (const name of ["stage-card__meta", "stage-card__said", "stage-card__refine", "stage-card__inspect"]) {
      privateMeta.className = name;
      expect(options.filter(privateMeta)).toBe(false);
    }
  });

  it("invalidates the old layout and publishes controlled outgoing settings", async () => {
    const { painter, snapshot, canvas, ctx } = setup();
    const pending = deferred<HTMLCanvasElement>();
    snapshot.mockReturnValueOnce(pending.promise);
    painter.setSharing(true);
    await vi.advanceTimersByTimeAsync(120);
    painter.setLayout("left", "small");
    expect(canvas.dataset.placement).toBe("left");
    expect(canvas.dataset.size).toBe("small");
    expect(canvas.dataset.empty).toBe("1");
    pending.resolve(image());
    await vi.advanceTimersByTimeAsync(0);
    expect(ctx.drawImage).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(120);
    expect(ctx.drawImage).toHaveBeenCalledTimes(1);
  });

  it("reports capture failure and clears pixels rather than silently keeping a stale card", async () => {
    const { painter, snapshot, canvas, report } = setup();
    snapshot.mockRejectedValueOnce(new Error("raster failed"));
    painter.setSharing(true);
    await vi.advanceTimersByTimeAsync(120);
    expect(canvas.dataset.empty).toBe("1");
    expect(report).toHaveBeenCalledWith("raster failed");
    painter.request();
    await vi.advanceTimersByTimeAsync(120);
    expect(canvas.dataset.empty).toBe("0");
    expect(report).toHaveBeenLastCalledWith(null);
  });

  it("does not publish a snapshot after the source becomes empty or is replaced", async () => {
    const { painter, snapshot, node, ctx } = setup();
    const pending = deferred<HTMLCanvasElement>();
    snapshot.mockReturnValue(pending.promise);
    painter.setSharing(true);
    await vi.advanceTimersByTimeAsync(120);
    node.replaceChildren();
    painter.setSource(node);
    pending.resolve(image());
    await vi.advanceTimersByTimeAsync(1000);
    expect(ctx.drawImage).not.toHaveBeenCalled();
  });

  it("bounds debounce latency during continuous mutations", async () => {
    const { painter, snapshot } = setup();
    painter.setSharing(true);
    for (let i = 0; i < 8; i++) { painter.request(); await vi.advanceTimersByTimeAsync(100); }
    expect(snapshot).toHaveBeenCalled();
  });
});
