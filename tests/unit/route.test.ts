// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import OpenAI from "openai";

const create = vi.fn();
let hasKey = true;
let demo = false;

vi.mock("@/lib/gateway", () => ({
  demoMode: () => demo,
  gateway: () => (hasKey ? { chat: { completions: { create } } } : null),
  modelId: () => "google/gemini-3.6-flash-free",
  systemPrompt: "SYSTEM",
}));

const { POST } = await import("@/app/api/burn/route");

const req = (body: unknown, accept?: string, signal?: AbortSignal) =>
  new Request("http://x/api/burn", {
    method: "POST",
    headers: { "content-type": "application/json", ...(accept ? { accept } : {}) },
    body: JSON.stringify(body),
    signal,
  });

const NDJSON = "application/x-hotmic-ndjson";
const input = { utterance: "hello there everyone" };
const events = async (res: Response) => (await res.text()).trim().split("\n").map((line) => JSON.parse(line));

async function* chunks(parts: string[]) {
  for (const p of parts) yield { choices: [{ delta: { content: p } }] };
}

beforeEach(() => {
  create.mockReset();
  hasKey = true;
  demo = false;
});
afterEach(() => vi.useRealTimers());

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
    expect(opts.maxRetries).toBe(0);
    expect(create).toHaveBeenCalledTimes(1);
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

describe("negotiated burn streams", () => {
  it("emits text followed by exactly one done event", async () => {
    create.mockResolvedValue(chunks(['root = Note("café 🦊")', "\n"]));
    const res = await POST(req(input, `${NDJSON}, text/plain;q=0.5`));
    expect(res.headers.get("content-type")).toContain(NDJSON);
    expect(res.headers.get("vary")).toBe("Accept, Origin");
    expect(await events(res)).toEqual([
      { type: "text", text: 'root = Note("café 🦊")' },
      { type: "text", text: "\n" },
      { type: "done" },
    ]);
  });

  it.each(["*/*", "application/json", `${NDJSON};q=0`])("keeps legacy plain text for %s", async (accept) => {
    create.mockResolvedValue(chunks(["program"]));
    const res = await POST(req(input, accept));
    expect(res.headers.get("content-type")).toContain("text/plain");
    expect(await res.text()).toBe("program");
  });

  it("keeps the first Gateway refusal as its original JSON error", async () => {
    const refusal = new OpenAI.APIError(402, { type: "insufficient_credits", message: "Credits exhausted" }, "Credits exhausted", new Headers());
    create.mockResolvedValue((async function* () { throw refusal; })());
    const res = await POST(req(input, NDJSON));
    expect(res.status).toBe(402);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(await res.json()).toEqual({ error: refusal.message, type: "insufficient_credits" });
  });

  it("emits a terminal error with the actual upstream message and type after partial output", async () => {
    const error = new OpenAI.APIError(429, { type: "quota_exceeded", message: "Gateway quota exhausted" }, "Gateway quota exhausted", new Headers());
    create.mockResolvedValue((async function* () {
      yield { choices: [{ delta: { content: "partial" } }] };
      throw error;
    })());
    expect(await events(await POST(req(input, NDJSON)))).toEqual([
      { type: "text", text: "partial" },
      { type: "error", error: error.message, errorType: "quota_exceeded", status: 429 },
    ]);
  });

  it("does not append legacy stream failures as markup", async () => {
    create.mockResolvedValue((async function* () {
      yield { choices: [{ delta: { content: "partial" } }] };
      throw new Error("Socket disconnected");
    })());
    const res = await POST(req(input));
    await expect(res.text()).rejects.toThrow("Socket disconnected");
  });

  it("retains provider refusal text without inventing a refusal code", async () => {
    create.mockResolvedValue((async function* () {
      yield { choices: [{ delta: { content: "partial" } }] };
      yield { choices: [{ delta: { refusal: "Provider cannot fulfill this request" } }] };
    })());
    expect((await events(await POST(req(input, NDJSON)))).at(-1)).toEqual({
      type: "error", error: "Provider cannot fulfill this request", status: 502,
    });
  });

  it("handles a provider error chunk instead of silently succeeding", async () => {
    create.mockResolvedValue((async function* () {
      yield { choices: [{ delta: { content: "partial" } }] };
      yield { error: { message: "Provider validation failed", type: "validation_error" }, choices: [] };
    })());
    expect((await events(await POST(req(input, NDJSON)))).at(-1)).toMatchObject({
      type: "error", error: "Provider validation failed", errorType: "validation_error",
    });
  });

  it.each([{ parts: [] }, { parts: ["", "  "] }])("rejects an empty Gateway output $parts", async ({ parts }) => {
    create.mockResolvedValue(chunks(parts));
    expect((await events(await POST(req(input, NDJSON)))).at(-1)).toMatchObject({ type: "error", errorType: "empty_output" });
  });

  it("bounds a stalled initial Gateway request and aborts it without retries", async () => {
    vi.useFakeTimers();
    create.mockImplementation(() => new Promise(() => {}));
    const response = POST(req(input, NDJSON));
    await vi.advanceTimersByTimeAsync(15_001);
    const res = await response;
    expect(res.status).toBe(504);
    expect(await res.json()).toMatchObject({ type: "idle_timeout" });
    expect(create.mock.calls[0][1].signal.aborted).toBe(true);
    expect(create).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("bounds a stream that goes idle after its first text", async () => {
    vi.useFakeTimers();
    const iterator = {
      next: vi.fn().mockResolvedValueOnce({ done: false, value: { choices: [{ delta: { content: "partial" } }] } }).mockImplementation(() => new Promise(() => {})),
      return: vi.fn().mockResolvedValue({ done: true }),
      [Symbol.asyncIterator]() { return this; },
    };
    create.mockResolvedValue(iterator);
    const res = await POST(req(input, NDJSON));
    const result = events(res);
    await vi.advanceTimersByTimeAsync(15_001);
    expect((await result).at(-1)).toMatchObject({ type: "error", errorType: "idle_timeout", status: 504 });
    expect(iterator.return).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("bounds total generation even when text keeps arriving", async () => {
    vi.useFakeTimers();
    create.mockResolvedValue((async function* () {
      for (;;) {
        yield { choices: [{ delta: { content: "x" } }] };
        await new Promise((resolve) => setTimeout(resolve, 10_000));
      }
    })());
    const res = await POST(req(input, NDJSON));
    const result = events(res);
    await vi.advanceTimersByTimeAsync(60_001);
    expect((await result).at(-1)).toMatchObject({ type: "error", errorType: "timeout", status: 504 });
    expect(create.mock.calls[0][1].signal.aborted).toBe(true);
  });

  it("handles an already-aborted request before contacting Gateway", async () => {
    const controller = new AbortController();
    controller.abort();
    const res = await POST(req(input, NDJSON, controller.signal));
    expect(res.status).toBe(499);
    expect(create).not.toHaveBeenCalled();
  });

  it("aborts and releases upstream when the downstream reader cancels", async () => {
    const iterator = {
      next: vi.fn().mockResolvedValueOnce({ done: false, value: { choices: [{ delta: { content: "partial" } }] } }).mockImplementation(() => new Promise(() => {})),
      return: vi.fn().mockImplementation(() => new Promise(() => {})),
      [Symbol.asyncIterator]() { return this; },
    };
    create.mockResolvedValue(iterator);
    const res = await POST(req(input, NDJSON));
    const reader = res.body!.getReader();
    await reader.read();
    await reader.cancel();
    expect(create.mock.calls[0][1].signal.aborted).toBe(true);
    expect(iterator.return).toHaveBeenCalledTimes(1);
    reader.releaseLock();
  });

  it("rejects empty input and malformed JSON without contacting Gateway", async () => {
    expect((await POST(req({ utterance: " " }, NDJSON))).status).toBe(400);
    const res = await POST(new Request("http://x/api/burn", { method: "POST", headers: { "content-type": "application/json" }, body: "{" }));
    expect(res.status).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });

  it("cancels and releases a stalled request body", async () => {
    vi.useFakeTimers();
    const cancel = vi.fn().mockImplementation(() => new Promise(() => {}));
    const body = new ReadableStream<Uint8Array>({ cancel });
    const request = new Request("http://x/api/burn", Object.assign({
      method: "POST", headers: { "content-type": "application/json", accept: NDJSON }, body,
    }, { duplex: "half" }));
    const response = POST(request);
    await vi.advanceTimersByTimeAsync(15_001);
    const res = await response;
    expect(res.status).toBe(504);
    expect(await res.json()).toMatchObject({ type: "idle_timeout" });
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(request.body!.locked).toBe(false);
    expect(create).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("rejects oversized input without waiting for its end", async () => {
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({
      start(controller) { controller.enqueue(new Uint8Array(16_001)); }, cancel,
    });
    const request = new Request("http://x/api/burn", Object.assign({
      method: "POST", headers: { "content-type": "application/json" }, body,
    }, { duplex: "half" }));
    const res = await POST(request);
    expect(res.status).toBe(413);
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(request.body!.locked).toBe(false);
    expect(create).not.toHaveBeenCalled();
  });

  it("decodes request JSON across UTF-8 byte boundaries", async () => {
    const utterance = "café 🦊 漢字";
    const bytes = new TextEncoder().encode(JSON.stringify({ utterance }));
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const byte of bytes) controller.enqueue(new Uint8Array([byte]));
        controller.close();
      },
    });
    create.mockResolvedValue(chunks(["program"]));
    const res = await POST(new Request("http://x/api/burn", Object.assign({
      method: "POST", headers: { "content-type": "application/json" }, body,
    }, { duplex: "half" })));
    expect(await res.text()).toBe("program");
    expect(create.mock.calls[0][0].messages.at(-1).content).toBe(utterance);
  });

  it("emits cancellation as a terminal error and aborts/releases Gateway", async () => {
    const controller = new AbortController();
    const iterator = {
      next: vi.fn().mockResolvedValueOnce({ done: false, value: { choices: [{ delta: { content: "partial" } }] } }).mockImplementation(() => new Promise(() => {})),
      return: vi.fn().mockResolvedValue({ done: true }),
      [Symbol.asyncIterator]() { return this; },
    };
    create.mockResolvedValue(iterator);
    const res = await POST(req(input, NDJSON, controller.signal));
    const reader = res.body!.getReader();
    await reader.read();
    controller.abort();
    const error = await reader.read();
    expect(JSON.parse(new TextDecoder().decode(error.value))).toMatchObject({ type: "error", errorType: "aborted", status: 499 });
    expect((await reader.read()).done).toBe(true);
    reader.releaseLock();
    expect(create.mock.calls[0][1].signal.aborted).toBe(true);
    expect(iterator.return).toHaveBeenCalledTimes(1);
  });

  it("preserves a thrown error's actual type as well as its message", async () => {
    create.mockResolvedValue((async function* () {
      yield { choices: [{ delta: { content: "partial" } }] };
      throw Object.assign(new Error("Upstream validation failed"), { type: "validation_error" });
    })());
    expect((await events(await POST(req(input, NDJSON)))).at(-1)).toMatchObject({
      type: "error", error: "Upstream validation failed", errorType: "validation_error",
    });
  });

  it.each([undefined, NDJSON])("retains demo streaming for accept %s", async (accept) => {
    vi.useFakeTimers();
    demo = true;
    const res = await POST(req(input, accept));
    expect(res.headers.get("x-hotmic-mode")).toBe("demo");
    const text = res.text();
    await vi.runAllTimersAsync();
    const output = await text;
    if (accept) {
      const parsed = output.trim().split("\n").map((line) => JSON.parse(line));
      expect(parsed.at(-1)).toEqual({ type: "done" });
      expect(parsed.filter((e) => e.type === "text").map((e) => e.text).join("")).toContain("root = Hud");
    } else {
      expect(output).toContain("root = Hud");
    }
    expect(create).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});
