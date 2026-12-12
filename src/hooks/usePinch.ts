"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { nextPinch, pinchRatio, smooth, toScreen, type Pt } from "@/lib/pinch";

// ponytail: pinned CDN for wasm + model; self-host under /public if the venue blocks CDNs.
const WASM = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/wasm";
const MODEL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

export type PinchStatus = "off" | "loading" | "tracking" | "error";
export type Cursor = { x: number; y: number; pinched: boolean } | null;

const TARGET = "[data-pinchable], button, input[type=range]";

/** Set a React-controlled range input from a page x coordinate. */
function dragRange(input: HTMLInputElement, x: number) {
  const r = input.getBoundingClientRect();
  const min = Number(input.min || 0);
  const max = Number(input.max || 100);
  const t = Math.min(1, Math.max(0, (x - r.left) / r.width));
  const value = String(Math.round(min + t * (max - min)));
  if (value === input.value) return;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

/**
 * Air pinch: MediaPipe HandLandmarker on the webcam <video>. The midpoint of
 * thumb and index tip is a cursor; pinching clicks whatever HUD control is
 * under it, and pinch-dragging moves sliders.
 */
export function usePinch(video: RefObject<HTMLVideoElement | null>, enabled: boolean) {
  const [status, setStatus] = useState<PinchStatus>("off");
  const [cursor, setCursor] = useState<Cursor>(null);
  const state = useRef({ pinched: false, pos: null as { x: number; y: number } | null, hover: null as Element | null, drag: null as HTMLInputElement | null });

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let raf = 0;
    let landmarker: { detectForVideo: (v: HTMLVideoElement, t: number) => { landmarks: Pt[][] }; close: () => void } | null = null;
    const s = state.current;

    const setHover = (el: Element | null) => {
      if (s.hover === el) return;
      s.hover?.removeAttribute("data-pinch-hover");
      el?.setAttribute("data-pinch-hover", "true");
      s.hover = el;
    };

    const loop = () => {
      raf = requestAnimationFrame(loop);
      const v = video.current;
      if (!landmarker || !v || v.readyState < 2 || !v.videoWidth) return;
      const hand = landmarker.detectForVideo(v, performance.now()).landmarks[0];
      if (!hand) {
        s.pinched = false;
        s.drag = null;
        s.pos = null;
        setHover(null);
        setCursor(null);
        return;
      }
      const mid = { x: (hand[4].x + hand[8].x) / 2, y: (hand[4].y + hand[8].y) / 2 };
      const box = v.getBoundingClientRect();
      s.pos = smooth(s.pos, toScreen(mid, { width: v.videoWidth, height: v.videoHeight }, box));
      const pinched = nextPinch(s.pinched, pinchRatio(hand));
      const el = document.elementFromPoint(s.pos.x, s.pos.y)?.closest(TARGET) ?? null;
      setHover(el);

      if (pinched && !s.pinched && el) {
        if (el instanceof HTMLInputElement && el.type === "range") s.drag = el;
        else if (!(el as HTMLButtonElement).disabled) (el as HTMLElement).click();
      }
      if (!pinched) s.drag = null;
      if (s.drag) dragRange(s.drag, s.pos.x);
      s.pinched = pinched;
      setCursor({ x: s.pos.x, y: s.pos.y, pinched });
    };

    (async () => {
      setStatus("loading");
      try {
        const { FilesetResolver, HandLandmarker } = await import("@mediapipe/tasks-vision");
        const fileset = await FilesetResolver.forVisionTasks(WASM);
        const make = (delegate: "GPU" | "CPU") =>
          HandLandmarker.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: MODEL, delegate },
            runningMode: "VIDEO",
            numHands: 1,
          });
        const lm = await make("GPU").catch(() => make("CPU"));
        if (cancelled) {
          lm.close();
          return;
        }
        landmarker = lm as unknown as typeof landmarker;
        setStatus("tracking");
        loop();
      } catch {
        if (!cancelled) setStatus("error");
      }
    })();

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      landmarker?.close();
      setHover(null);
      s.pinched = false;
      s.drag = null;
      s.pos = null;
      setCursor(null);
      setStatus("off");
    };
  }, [enabled, video]);

  return { status, cursor };
}
