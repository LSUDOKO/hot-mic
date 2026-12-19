/** Single-flight rasterization. Only the explicitly shared pixels leave the shadow root. */
export const OVERLAY_WIDTH = 480;
export const OVERLAY_HEIGHT = 720;
export const CAPTURE_WIDTH = 352;
const MAX_CAPTURE_HEIGHT = 2048;

export type Placement = "left" | "right";
export type OverlaySize = "small" | "standard";
type Snapshot = (node: HTMLElement, options: {
  width: number; height: number; pixelRatio: number; skipFonts: boolean;
  style: Record<string, string>; filter: (node: Node) => boolean;
}) => Promise<HTMLCanvasElement>;

export function createOverlayPainter(canvas: HTMLCanvasElement, snapshot: Snapshot, report: (error: string | null) => void) {
  const ctx = canvas.getContext("2d");
  let source: HTMLElement | null = null;
  let sharing = false;
  let revision = 0;
  let busy = false;
  let dirty = false;
  let disposed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let deadline: ReturnType<typeof setTimeout> | undefined;
  canvas.width = OVERLAY_WIDTH;
  canvas.height = OVERLAY_HEIGHT;
  canvas.dataset.sharing = "0";
  canvas.dataset.placement = "right";
  canvas.dataset.size = "standard";

  function clearPixels() {
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
    canvas.dataset.empty = "1";
  }
  function invalidate(clear = false) {
    revision++;
    dirty = true;
    if (clear) clearPixels();
  }
  function cancelTimers() {
    clearTimeout(timer);
    clearTimeout(deadline);
    timer = deadline = undefined;
  }
  function schedule() {
    if (disposed || !sharing || !source?.childElementCount) return;
    clearTimeout(timer);
    timer = setTimeout(() => void flush(), 120);
    // Continuous streaming cannot postpone a snapshot forever.
    deadline ??= setTimeout(() => void flush(), 750);
  }
  async function flush() {
    cancelTimers();
    if (busy || disposed || !dirty || !sharing || !source?.childElementCount) return;
    const node = source;
    const version = revision;
    dirty = false;
    busy = true;
    try {
      if (!ctx) throw new Error("Canvas capture is unavailable");
      const snap = await snapshot(node, {
        width: CAPTURE_WIDTH,
        height: Math.max(1, Math.min(MAX_CAPTURE_HEIGHT, node.scrollHeight)),
        pixelRatio: 1.5,
        skipFonts: true,
        style: { width: `${CAPTURE_WIDTH}px`, maxHeight: "none", overflow: "hidden", visibility: "visible", position: "static", transform: "none" },
        filter: (n) => !(n instanceof HTMLElement && ["stage-card__meta", "stage-card__said", "stage-card__refine", "stage-card__inspect"].some((name) => n.classList.contains(name))),
      });
      // A completed promise is NOT permission to publish an old card or layout.
      if (disposed || !sharing || version !== revision || source !== node || !node.childElementCount) return;
      if (!snap.width || !snap.height) throw new Error("Card capture returned an empty image");
      const pad = 22;
      const scale = Math.min((canvas.width - pad * 2) / snap.width, (canvas.height - pad * 2) / snap.height);
      const w = snap.width * scale;
      const h = snap.height * scale;
      clearPixels();
      ctx.drawImage(snap, canvas.width - pad - w, canvas.height - pad - h, w, h);
      canvas.dataset.empty = "0";
      report(null);
    } catch (error) {
      if (!disposed && sharing && version === revision) {
        clearPixels();
        report(error instanceof Error ? error.message : "Card capture failed");
      }
    } finally {
      busy = false;
      if (dirty) schedule();
    }
  }
  clearPixels();
  return {
    setSource(node: HTMLElement | null) {
      source = node;
      invalidate(!node?.childElementCount);
      schedule();
    },
    request() { invalidate(); schedule(); },
    setSharing(value: boolean) {
      sharing = value;
      canvas.dataset.sharing = value ? "1" : "0";
      invalidate(true);
      cancelTimers();
      if (value) schedule();
    },
    setLayout(placement: Placement, size: OverlaySize) {
      canvas.dataset.placement = placement;
      canvas.dataset.size = size;
      invalidate(true);
      schedule();
    },
    clear() { source = null; invalidate(true); cancelTimers(); },
    dispose() { disposed = true; sharing = false; canvas.dataset.sharing = "0"; invalidate(true); cancelTimers(); },
  };
}
