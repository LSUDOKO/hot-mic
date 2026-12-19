/** Camera wrapper in Meet's world. The only card data it reads is the shared canvas.
 * DOM attributes/events are an inter-world status bridge, NOT a security boundary.
 */
const OVERLAY_ID = "hotmic-overlay";
const STATUS_EVENT = "hotmic:camera-status";
const STATUS_REQUEST = "hotmic:camera-status-request";

type Processor = { readable: ReadableStream<VideoFrame> };
type TrackGenerator = MediaStreamTrack & { writable: WritableStream<VideoFrame> };
declare const MediaStreamTrackProcessor: new (init: { track: MediaStreamTrack }) => Processor;
declare const MediaStreamTrackGenerator: new (init: { kind: "video" }) => TrackGenerator;
type CameraStatus = "idle" | "ready" | "muted" | "ended" | "unsupported" | "error";
const pipelines = new Map<MediaStreamTrack, CameraStatus>();
let fallback: CameraStatus = "idle";
function publish() {
  const values = [...pipelines.values()];
  const status = values.includes("ready") ? "ready" : values.includes("muted") ? "muted" : values.includes("error") ? "error" : values.includes("idle") ? "idle" : values.length ? "ended" : fallback;
  document.dispatchEvent(new CustomEvent(STATUS_EVENT, { detail: status }));
}
document.addEventListener(STATUS_REQUEST, publish);
window.addEventListener("pagehide", () => {
  for (const track of [...pipelines.keys()]) track.stop();
});

const realGUM = MediaDevices.prototype.getUserMedia;
MediaDevices.prototype.getUserMedia = async function (this: MediaDevices, constraints?: MediaStreamConstraints) {
  let stream: MediaStream;
  try { stream = await realGUM.call(this, constraints); }
  catch (error) {
    fallback = "error"; publish();
    console.warn("Hot Mic camera access failed", error);
    throw error;
  }
  const cameras = stream.getVideoTracks();
  if (!cameras.length) return stream; // Preserve audio-only streams verbatim.
  if (typeof MediaStreamTrackProcessor === "undefined" || typeof MediaStreamTrackGenerator === "undefined" || typeof OffscreenCanvas === "undefined" || typeof VideoFrame === "undefined") {
    fallback = "unsupported";
    publish();
    return stream;
  }
  const wrapped: MediaStreamTrack[] = [];
  try {
    for (const cam of cameras) wrapped.push(composite(cam));
    return new MediaStream([...wrapped, ...stream.getAudioTracks()]);
  } catch (error) {
    // A partial setup cannot safely return stopped source tracks as a fallback.
    for (const track of wrapped) track.stop();
    if (wrapped.length) for (const track of stream.getTracks()) track.stop();
    fallback = "error";
    publish();
    console.warn("Hot Mic camera wrapper setup failed", error);
    if (wrapped.length) throw error;
    return stream;
  }
};

function composite(cam: MediaStreamTrack): MediaStreamTrack {
  // Keep the real native enabled setter: muting only the source leaves overlays live.
  const enabled = Object.getOwnPropertyDescriptor(MediaStreamTrack.prototype, "enabled");
  if (!enabled?.get || !enabled.set) throw new Error("Native camera mute is unavailable");
  const canvas = new OffscreenCanvas(1, 1);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Camera compositor canvas is unavailable");
  const processor = new MediaStreamTrackProcessor({ track: cam });
  let generator: TrackGenerator;
  try { generator = new MediaStreamTrackGenerator({ kind: "video" }); }
  catch (error) { void processor.readable.cancel().catch((reason) => console.warn("Hot Mic processor cleanup failed", reason)); throw error; }
  let reader: ReadableStreamDefaultReader<VideoFrame>;
  let writer: WritableStreamDefaultWriter<VideoFrame>;
  try {
    reader = processor.readable.getReader();
    try { writer = generator.writable.getWriter(); }
    catch (error) {
      void reader.cancel().finally(() => reader.releaseLock()).catch((reason) => console.warn("Hot Mic reader cleanup failed", reason));
      throw error;
    }
  } catch (error) { generator.stop(); throw error; }
  const nativeStop = generator.stop.bind(generator);
  let stopped = false;
  let working = false;
  let initial = true;
  function status(value: CameraStatus) {
    pipelines.set(generator, value);
    publish();
  }
  function finish(value: CameraStatus) {
    if (stopped) return;
    stopped = true;
    cam.removeEventListener("ended", sourceEnded);
    cam.removeEventListener("mute", sourceMuteChanged);
    cam.removeEventListener("unmute", sourceMuteChanged);
    cam.stop();
    nativeStop();
    pipelines.delete(generator);
    fallback = value;
    publish();
    // Cancellation unblocks a pending read/write; no frames survive ownership loss.
    void Promise.allSettled([reader.cancel(), writer.abort()]).then(() => {
      if (!working) { reader.releaseLock(); writer.releaseLock(); }
    });
  }
  function sourceEnded() { finish("ended"); }
  function sourceMuteChanged() {
    if (!stopped && !initial) status(generator.enabled && cam.enabled && !cam.muted ? "ready" : "muted");
  }
  cam.addEventListener("ended", sourceEnded);
  cam.addEventListener("mute", sourceMuteChanged);
  cam.addEventListener("unmute", sourceMuteChanged);
  generator.stop = () => finish("ended");
  Object.defineProperty(generator, "enabled", {
    configurable: true,
    get: () => enabled.get!.call(generator) as boolean,
    set: (value: boolean) => {
      enabled.set!.call(generator, value);
      cam.enabled = Boolean(value);
      if (!stopped && !initial) status(cam.enabled && !cam.muted ? "ready" : "muted");
    },
  });
  generator.enabled = cam.enabled;
  generator.getSettings = () => cam.getSettings();
  generator.getCapabilities = () => cam.getCapabilities();
  generator.getConstraints = () => cam.getConstraints();
  generator.applyConstraints = (c?: MediaTrackConstraints) => cam.applyConstraints(c);

  status("idle");
  working = true;
  void (async () => {
    try {
      while (!stopped) {
        const result = await reader.read();
        if (result.done) { finish("ended"); break; }
        const frame = result.value;
        let next: VideoFrame | null = null;
        try {
          if (stopped) break;
          const overlay = document.getElementById(OVERLAY_ID);
          const sharing = generator.enabled && cam.enabled && !cam.muted && overlay instanceof HTMLCanvasElement && overlay.dataset.sharing === "1" && overlay.dataset.empty === "0" && overlay.width > 0 && overlay.height > 0;
          if (sharing) {
            const w = frame.displayWidth;
            const h = frame.displayHeight;
            if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
            ctx.drawImage(frame, 0, 0, w, h);
            // Layout settings deliberately affect outgoing pixels, not dock placement.
            const scale = Math.min(h / overlay.height, w / overlay.width) * (overlay.dataset.size === "small" ? 0.72 : 1);
            const dw = overlay.width * scale;
            const dh = overlay.height * scale;
            ctx.drawImage(overlay, overlay.dataset.placement === "left" ? 0 : w - dw, h - dh, dw, dh);
            next = new VideoFrame(canvas, { timestamp: frame.timestamp, duration: frame.duration ?? undefined });
          }
          await writer.write(next ?? frame);
          if (initial && !stopped) { initial = false; status(generator.enabled && cam.enabled && !cam.muted ? "ready" : "muted"); }
        } finally {
          next?.close();
          frame.close();
        }
      }
    } catch (error) {
      if (!stopped) {
        console.warn("Hot Mic camera pipeline failed; camera released", error);
        finish("error");
      }
    } finally {
      working = false;
      // finish() cancels in-flight operations before these locks are released.
      await Promise.allSettled([reader.cancel(), writer.abort()]);
      reader.releaseLock();
      writer.releaseLock();
    }
  })();
  return generator;
}
