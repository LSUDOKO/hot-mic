/**
 * Runs in Meet's own JS world before Meet does. Wraps getUserMedia so every
 * camera track Meet gets is the real camera with the Hot Mic card column
 * drawn on top. The column is a <canvas id="hotmic-overlay"> that the
 * extension's content script paints; this file only composites it.
 *
 * Insertable streams (MediaStreamTrackProcessor/TrackGenerator) run per camera
 * frame, so the video keeps flowing when the Meet tab is in the background.
 */
const OVERLAY_ID = "hotmic-overlay";

type Processor = { readable: ReadableStream<VideoFrame> };
type TrackGenerator = MediaStreamTrack & { writable: WritableStream<VideoFrame> };
declare const MediaStreamTrackProcessor: new (init: { track: MediaStreamTrack }) => Processor;
declare const MediaStreamTrackGenerator: new (init: { kind: "video" }) => TrackGenerator;

const realGUM = MediaDevices.prototype.getUserMedia;

MediaDevices.prototype.getUserMedia = async function (this: MediaDevices, constraints?: MediaStreamConstraints) {
  const stream = await realGUM.call(this, constraints);
  const cam = stream.getVideoTracks()[0];
  if (!cam || typeof MediaStreamTrackProcessor === "undefined") return stream;
  try {
    return new MediaStream([composite(cam), ...stream.getAudioTracks()]);
  } catch {
    return stream;
  }
};

function composite(cam: MediaStreamTrack): MediaStreamTrack {
  const processor = new MediaStreamTrackProcessor({ track: cam });
  const generator = new MediaStreamTrackGenerator({ kind: "video" });
  let canvas: OffscreenCanvas | null = null;
  let ctx: OffscreenCanvasRenderingContext2D | null = null;

  const transform = new TransformStream<VideoFrame, VideoFrame>({
    transform(frame, out) {
      const overlay = document.getElementById(OVERLAY_ID) as HTMLCanvasElement | null;
      if (!overlay || overlay.dataset.empty !== "0") {
        out.enqueue(frame); // nothing on screen: pass the camera through untouched
        return;
      }
      const w = frame.displayWidth;
      const h = frame.displayHeight;
      if (!canvas || canvas.width !== w || canvas.height !== h) {
        canvas = new OffscreenCanvas(w, h);
        ctx = canvas.getContext("2d");
      }
      if (!ctx) {
        out.enqueue(frame);
        return;
      }
      ctx.drawImage(frame, 0, 0, w, h);
      // The column is drawn at full frame height on the right edge.
      const scale = h / overlay.height;
      const dw = overlay.width * scale;
      ctx.drawImage(overlay, w - dw, 0, dw, h);
      const next = new VideoFrame(canvas, { timestamp: frame.timestamp, duration: frame.duration ?? undefined });
      frame.close();
      out.enqueue(next);
    },
  });
  processor.readable.pipeThrough(transform).pipeTo(generator.writable).catch(() => {});

  // Meet stops the track it was given; stop the real camera with it so the
  // camera light goes off. Mute/unmute (enabled) is forwarded the same way.
  const stop = generator.stop.bind(generator);
  generator.stop = () => {
    cam.stop();
    stop();
  };
  Object.defineProperty(generator, "enabled", {
    get: () => cam.enabled,
    set: (v: boolean) => {
      cam.enabled = v;
    },
  });
  // Meet reads the settings to size its tiles.
  generator.getSettings = () => cam.getSettings();
  generator.getCapabilities = () => cam.getCapabilities();
  generator.getConstraints = () => cam.getConstraints();
  generator.applyConstraints = (c?: MediaTrackConstraints) => cam.applyConstraints(c);
  return generator;
}
