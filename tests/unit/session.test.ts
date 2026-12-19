import { describe, expect, it } from "vitest";
import { compatibleState, validateProgram } from "@/lib/generation";
import { makeSession, readSession, sessionMarkdown } from "@/lib/session";
import type { Card } from "@/lib/cards";

const poll = `root = Hud("Offsite", [p])\np = Poll("offsite", "Where?", ["Goa", "Manali"])`;
const card: Card = { id: "a", utterance: "Goa or Manali", program: poll, status: "done", history: [], formState: { "poll:offsite": { value: { Goa: 2 }, componentType: undefined } } };
describe("generation validation and state compatibility", () => {
  it("requires a complete valid card", () => {
    expect(validateProgram(poll)).toBeNull();
    expect(validateProgram(`root = Hud("Hi", [missing])`)).toContain("complete");
    expect(validateProgram(`root = Hud("Hi", [x])\nx = Unknown("no")`)).not.toBeNull();
  });
  it("preserves matching poll state but drops changed choices", () => {
    expect(compatibleState(poll, poll.replace("Offsite", "Retreat"), card.formState!)).toEqual(card.formState);
    expect(compatibleState(poll, poll.replace("Manali", "Jaipur"), card.formState!)).toEqual({});
  });
  it("keeps checked tasks still present and respects requested headcount changes", () => {
    const check = `root = Hud("Tasks", [c])\nc = Checklist("Plan", ["Book", "Invite"])`;
    expect(compatibleState(check, check.replace('"Invite"', '"Food"'), { "check:Plan": { value: ["Book", "Invite"] } })).toEqual({ "check:Plan": { value: ["Book"] } });
    const split = `root = Hud("Budget", [s])\ns = Split("Budget", 5000, 10, "INR")`;
    expect(compatibleState(split, split.replace("10,", "14,"), { "split:Budget": { value: 12 } })).toEqual({});
  });
});
describe("versioned local session", () => {
  it("roundtrips committed programs, interactions and delivery states", () => {
    const session = makeSession([{ ...card, lastAsk: "Add travel note" }], [{ id: "d", text: "Goa", delivery: "sending" }]);
    const restored = readSession({ getItem: () => JSON.stringify(session) });
    expect(restored?.cards[0].formState).toMatchObject({ "poll:offsite": { value: { Goa: 2 } } });
    expect(restored?.decisions[0].delivery).toBe("failed");
    expect(restored?.cards[0].lastAsk).toBe("Add travel note");
  });
  it("rejects bad versions, malformed JSON, duplicate ids and corrupt programs", () => {
    for (const raw of ["broken", JSON.stringify({ ...makeSession([card], []), version: 99 }), JSON.stringify(makeSession([card, card], [])), JSON.stringify({ ...makeSession([card], []), cards: [{ ...card, program: "invalid" }] })]) expect(readSession({ getItem: () => raw })).toBeNull();
  });
  it("caps history and exports actual programs and states without transcript capture", () => {
    const session = makeSession(Array.from({ length: 30 }, (_, i) => ({ ...card, id: String(i) })), []);
    expect(session.cards).toHaveLength(24);
    expect(sessionMarkdown(session)).toContain("Poll(");
    expect(sessionMarkdown(session)).toContain("Interaction state:");
  });
});
