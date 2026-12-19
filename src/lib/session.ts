import { z } from "zod";
import type { Card } from "@/lib/cards";
import { compatibleState, validateProgram } from "@/lib/generation";

export const SESSION_KEY = "hot-mic:session:v1";
export const MAX_SESSION_CARDS = 24;
export const MAX_SESSION_BYTES = 750000;
export type Decision = { id: string; text: string; slack?: boolean; delivery: "local" | "sending" | "sent" | "failed" };
export type Session = { version: 1; updatedAt: string; cards: Card[]; decisions: Decision[] };
const history = z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(6000) })).max(6);
const state = z.record(z.string().max(200), z.json()).refine((s) => JSON.stringify(s).length <= 20000);
const card = z.object({
  id: z.string().min(1).max(100), utterance: z.string().max(600), program: z.string().min(1).max(6000),
  status: z.literal("done"), history, formState: state.optional(), bookmarked: z.boolean().optional(),
  revision: z.number().int().nonnegative().optional(), lastAsk: z.string().max(600).optional(),
  versions: z.array(z.object({ program: z.string().max(6000), formState: state, history, lastAsk: z.string().max(600).optional() })).max(3).optional(),
});
const schema = z.object({
  version: z.literal(1), updatedAt: z.iso.datetime(), cards: z.array(card).max(MAX_SESSION_CARDS),
  decisions: z.array(z.object({ id: z.string().max(100), text: z.string().max(600), slack: z.boolean().optional(), delivery: z.enum(["local", "sending", "sent", "failed"]) })).max(24),
});

export function makeSession(cards: Card[], decisions: Decision[]): Session {
  return {
    version: 1, updatedAt: new Date().toISOString(),
    cards: cards.filter((c) => c.program && !validateProgram(c.program) && (c.status === "done" || c.committed)).slice(-MAX_SESSION_CARDS).map((c) => ({
      id: c.id, utterance: c.utterance, program: c.program, status: "done", history: c.history,
      formState: compatibleState(c.program, c.program, c.formState ?? {}), versions: c.versions?.slice(-3), bookmarked: c.bookmarked, revision: c.revision, lastAsk: c.lastAsk,
    })),
    decisions: decisions.slice(0, 24),
  };
}

export function readSession(storage: Pick<Storage, "getItem">): Session | null {
  try {
    const raw = storage.getItem(SESSION_KEY);
    if (!raw || new TextEncoder().encode(raw).length > MAX_SESSION_BYTES) return null;
    const result = schema.safeParse(JSON.parse(raw));
    if (!result.success) return null;
    const session = result.data as Session;
    if (new Set(session.cards.map((c) => c.id)).size !== session.cards.length || session.cards.some((c) => validateProgram(c.program))) return null;
    session.cards = session.cards.map((c) => ({ ...c, formState: compatibleState(c.program, c.program, c.formState ?? {}), versions: c.versions?.filter((v) => !validateProgram(v.program)) }));
    session.decisions = session.decisions.map((d) => ({ ...d, delivery: d.delivery === "sending" ? "failed" : d.delivery }));
    return session;
  } catch { return null; }
}

function escapeMarkdown(text: string) {
  return text.replace(/[\\`*_{}\[\]<>#|]/g, "\\$&").replace(/[\r\n]+/g, " ");
}
export function sessionMarkdown(session: Session): string {
  const lines = ["# Hot Mic session", "", `Saved: ${session.updatedAt}`, "", "## Decisions", ""];
  lines.push(...(session.decisions.length ? session.decisions.map((d) => `- ${escapeMarkdown(d.text)} (${d.delivery})`) : ["No decisions logged."]));
  lines.push("", "## Cards", "");
  for (const c of session.cards) {
    lines.push(`### ${escapeMarkdown(c.utterance)}`, "", c.bookmarked ? "Bookmarked" : "", "", ...c.program.split("\n").map((l) => `    ${l}`), "", "Interaction state:", "", ...JSON.stringify(c.formState ?? {}, null, 2).split("\n").map((l) => `    ${l}`), "");
  }
  return lines.join("\n");
}
