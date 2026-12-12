import { describe, expect, it } from "vitest";
import { COOLDOWN_MS, gate } from "@/lib/trigger";

describe("trigger gate", () => {
  it("burns utterances that carry numbers, choices, money or plans", () => {
    for (const u of [
      "our sales went from 40 to 90 this quarter",
      "we have three options for the offsite trip",
      "the budget for the team dinner is fifty thousand",
      "first we freeze features then we ship it",
    ]) {
      expect(gate(u, 0, null)).toMatchObject({ burn: true });
    }
  });
  it("skips small talk and short fragments", () => {
    expect(gate("yeah I think that sounds good to me", 0, null)).toMatchObject({ burn: false, reason: "no-signal" });
    expect(gate("ninety", 0, null)).toMatchObject({ burn: false, reason: "too-short" });
    expect(gate("   ", 0, null)).toMatchObject({ burn: false, reason: "empty" });
  });
  it("enforces the cooldown between automatic burns", () => {
    const u = "revenue grew to 90 lakh this year";
    expect(gate(u, 1_000, 0)).toMatchObject({ burn: false, reason: "cooldown", waitMs: COOLDOWN_MS - 1_000 });
    expect(gate(u, COOLDOWN_MS + 1, 0)).toMatchObject({ burn: true });
  });
  it("lets the wake phrase skip signals and cooldown, and strips it", () => {
    expect(gate("hot mic, make this a checklist", 100, 50)).toEqual({ burn: true, text: "make this a checklist", reason: "wake" });
    expect(gate("we should hire two designers, burn that", 100, 50)).toMatchObject({
      burn: true,
      text: "we should hire two designers,",
    });
  });
});
