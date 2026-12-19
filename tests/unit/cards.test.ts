import { describe, expect, it } from "vitest";
import { cardsReducer, type Card } from "@/lib/cards";

const ready: Card = { id: "a", utterance: "budget", program: "original", status: "done", committed: true, history: [], formState: { people: 12 } };
describe("transactional card revisions", () => {
  it("keeps the stable identity and working program during refinement", () => {
    let cards = cardsReducer([ready], { type: "start", id: "unused", requestId: "r", replaces: "a", utterance: "14 people" });
    cards = cardsReducer(cards, { type: "text", id: "a", requestId: "r", program: "candidate" });
    expect(cards[0]).toMatchObject({ id: "a", program: "original", candidate: { program: "candidate" }, formState: ready.formState });
    cards = cardsReducer(cards, { type: "done", id: "a", requestId: "r", formState: {} });
    expect(cards[0]).toMatchObject({ program: "candidate", formState: {}, versions: [{ program: "original" }] });
    expect(cards[0].lastAsk).toBe("14 people");
    const undone = cardsReducer(cards, { type: "undo", id: "a" })[0];
    expect(undone).toMatchObject({ program: "original", formState: ready.formState });
    expect(undone.lastAsk).toBeUndefined();
  });
  it("ignores late chunks and completions from superseded requests", () => {
    const cards = cardsReducer([ready], { type: "start", id: "a", requestId: "new", replaces: "a", utterance: "new" });
    expect(cardsReducer(cards, { type: "text", id: "a", requestId: "old", program: "stale" })).toEqual(cards);
    expect(cardsReducer(cards, { type: "done", id: "a", requestId: "old" })).toEqual(cards);
  });
  it.each(["error", "cancel"] as const)("retains committed state on %s", (type) => {
    const cards = cardsReducer([ready], { type: "start", id: "a", requestId: "r", replaces: "a", utterance: "new" });
    const action = type === "error" ? { type, id: "a", error: "failed" } : { type, id: "a" };
    expect(cardsReducer(cards, action)[0]).toMatchObject({ program: "original", formState: ready.formState, candidate: undefined });
  });
  it("bounds mounted cards and saved revisions", () => {
    let cards = [ready];
    for (let i = 0; i < 6; i++) {
      cards = cardsReducer(cards, { type: "start", id: "a", replaces: "a", utterance: "new" });
      cards = cardsReducer(cards, { type: "text", id: "a", program: `revision${i}` });
      cards = cardsReducer(cards, { type: "done", id: "a" });
    }
    expect(cards[0].versions).toHaveLength(3);
    for (let i = 0; i < 5; i++) cards = cardsReducer(cards, { type: "start", id: String(i), utterance: "new" });
    expect(cards).toHaveLength(3);
  });
});
