import { beforeEach, describe, expect, it, vi } from "vitest";
import OpenAI from "openai";

const create = vi.fn();
let hasKey = true;

vi.mock("@/lib/gateway", () => ({
  demoMode: () => false,
  gateway: () => (hasKey ? { chat: { completions: { create } } } : null),
  modelId: () => "google/gemini-3.6-flash-free",
  systemPrompt: "SYSTEM",
}));

const { POST } = await import("@/app/api/burn/route");

const req = (body: unknown) =>
  new Request("http://x/api/burn", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

async function* chunks(parts: string[]) {
  for (const p of parts) yield { choices: [{ delta: { content: p } }] };
}

beforeEach(() => {
  create.mockReset();
  hasKey = true;
});

describe("POST /api/burn (Gateway path)", () => {
  it("streams Gateway deltas as plain text with the system prompt first", async () => {
    create.mockResolvedValue(chunks(['root = Hud("A", [n])\n', 'n = Note("hi")']));
    const res = await POST(req({ utterance: "hello there everyone" }));
    expect(res.status).toBe(200);
    expect(res.headers.get("x-hotmic-mode")).toBe("gateway");
    expect(await res.text()).toBe('root = Hud("A", [n])\nn = Note("hi")');
    const [body, opts] = create.mock.calls[0];
    expect(body).toMatchObject({ model: "google/gemini-3.6-flash-free", stream: true });
    expect(body.messages[0]).toEqual({ role: "system", content: "SYSTEM" });
    expect(body.messages.at(-1)).toEqual({ role: "user", content: "hello there everyone" });
    expect(opts.signal).toBeInstanceOf(AbortSignal);
  });

  it("passes Gateway errors through with their own message and status", async () => {
    create.mockRejectedValue(
      new OpenAI.APIError(402, { type: "insufficient_credits", message: "Out of credits" }, "Out of credits", new Headers()),
    );
    const res = await POST(req({ utterance: "hello there everyone" }));
    expect(res.status).toBe(402);
    const json = await res.json();
    expect(json.error).toContain("Out of credits");
  });

  it("explains how to get a key when THESYS_API_KEY is missing", async () => {
    hasKey = false;
    const res = await POST(req({ utterance: "hello there everyone" }));
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ type: "missing_key" });
  });
});
