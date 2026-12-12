import { describe, expect, it } from "vitest";
import { PINCH_OFF, PINCH_ON, nextPinch, pinchRatio, smooth, toScreen, type Pt } from "@/lib/pinch";

function hand(gap: number): Pt[] {
  const h: Pt[] = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5 }));
  h[0] = { x: 0.5, y: 0.8 }; // wrist
  h[9] = { x: 0.5, y: 0.6 }; // middle knuckle: hand size 0.2
  h[4] = { x: 0.5, y: 0.5 };
  h[8] = { x: 0.5 + gap, y: 0.5 };
  return h;
}

describe("air pinch math", () => {
  it("normalises the pinch gap by hand size", () => {
    expect(pinchRatio(hand(0.02))).toBeCloseTo(0.1);
    expect(pinchRatio(hand(0.1))).toBeCloseTo(0.5);
  });
  it("uses hysteresis so a borderline hand does not flicker", () => {
    const mid = (PINCH_ON + PINCH_OFF) / 2;
    expect(nextPinch(false, mid)).toBe(false);
    expect(nextPinch(true, mid)).toBe(true);
    expect(nextPinch(false, PINCH_ON - 0.01)).toBe(true);
    expect(nextPinch(true, PINCH_OFF + 0.01)).toBe(false);
  });
  it("maps mirrored, cover-fitted video coordinates to the page", () => {
    const box = { left: 0, top: 0, width: 1280, height: 720 };
    const video = { width: 640, height: 480 }; // 4:3 into 16:9: cropped top/bottom
    // Left edge of the camera image is the right edge on screen (mirror).
    expect(toScreen({ x: 0, y: 0.5 }, video, box)).toEqual({ x: 1280, y: 360 });
    const top = toScreen({ x: 0.5, y: 0 }, video, box);
    expect(top.x).toBe(640);
    expect(top.y).toBe(-120); // 960px tall image, 120px cropped above
  });
  it("smooths the cursor toward the new point", () => {
    expect(smooth(null, { x: 10, y: 10 })).toEqual({ x: 10, y: 10 });
    expect(smooth({ x: 0, y: 0 }, { x: 100, y: 0 }, 0.5)).toEqual({ x: 50, y: 0 });
  });
});
