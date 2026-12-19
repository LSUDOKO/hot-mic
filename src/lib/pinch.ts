/** Pure hand-tracking math for air pinch. No MediaPipe import, so it is unit tested. */

export type Pt = { x: number; y: number; z?: number };

/** Below this (thumb–index gap / hand size) a pinch starts. */
export const PINCH_ON = 0.28;
/** Above this a pinch ends. The gap between the two stops flicker. */
export const PINCH_OFF = 0.42;

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

/** Thumb-tip to index-tip distance, normalised by wrist to middle knuckle. */
export function pinchRatio(hand: Pt[]): number {
  const size = dist(hand[0], hand[9]) || 1e-6;
  return dist(hand[4], hand[8]) / size;
}

/** Hysteresis: returns the new pinched state. */
export function nextPinch(wasPinched: boolean, ratio: number): boolean {
  return wasPinched ? ratio < PINCH_OFF : ratio < PINCH_ON;
}

/**
 * Map a normalised landmark to page pixels for a mirrored video drawn with
 * object-fit: cover inside a box.
 */
export function toScreen(
  p: Pt,
  video: { width: number; height: number },
  box: { left: number; top: number; width: number; height: number },
  mirrored = true,
): { x: number; y: number } {
  const scale = Math.max(box.width / video.width, box.height / video.height);
  const w = video.width * scale;
  const h = video.height * scale;
  const ox = (box.width - w) / 2;
  const oy = (box.height - h) / 2;
  return { x: box.left + ox + (mirrored ? 1 - p.x : p.x) * w, y: box.top + oy + p.y * h };
}

/** Exponential smoothing for a jitter-free cursor. */
export function smooth(prev: { x: number; y: number } | null, next: { x: number; y: number }, a = 0.45) {
  if (!prev) return next;
  return { x: prev.x + (next.x - prev.x) * a, y: prev.y + (next.y - prev.y) * a };
}
