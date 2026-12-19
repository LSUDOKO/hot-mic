// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BurnError, streamBurn } from "@/lib/burn-client";

const NDJSON = "application/x-hotmic-ndjson";
const input = { utterance: "hello there everyone" };
const encoder = new TextEncoder();
const fetchMock = vi.fn();

function response(parts: (string | Uint8Array)[], contentType = NDJSON, mode?: string) {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const part of parts) controller.enqueue(typeof part === "string" ? encoder.encode(part) : part);
      controller.close();
    },
  });
  return new Response(body, { headers: { "content-type": contentType, ...(mode ? { "x-hotmic-mode": mode } : {}) } });
}
const text = (value: string) => `${JSON.stringify({ type: "text", text: value })}\n`;
const done = '{"type":"done"}\n';

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("streamBurn", () => {
  it("negotiates events, preserves its argument order and reports the response mode", async () => {
    const res = response([text("root = "), text('Note("hi")'), done], `${NDJSON}; charset=utf-8`, "gateway");
    fetchMock.mockResolvedValue(res);
    const onText = vi.fn();
    const onMode = vi.fn();
    expect(await streamBurn(input, onText, undefined, "https://backend.example", onMode)).toBe('root = Note("hi")');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("https://backend.example/api/burn");
    expect(fetchMock.mock.calls[0][1]).toMatchObject({
      method: "POST", headers: { Accept: NDJSON, "Content-Type": "application/json" }, body: JSON.stringify(input),
    });
    expect(onText.mock.calls).toEqual([["root = "], ['root = Note("hi")']]);
    expect(onMode).toHaveBeenCalledExactlyOnceWith("gateway");
    expect(res.body!.locked).toBe(false);
    expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true);
  });

  it.each(["demo", "gateway"] as const)("falls back to an old backend's plain text and reports %s", async (mode) => {
    fetchMock.mockResolvedValue(response(["root = ", 'Note("hi")'], "text/plain; charset=utf-8", mode));
    const onMode = vi.fn();
    const onText = vi.fn();
    expect(await streamBurn(input, onText, undefined, "", onMode)).toBe('root = Note("hi")');
    expect(onMode).toHaveBeenCalledExactlyOnceWith(mode);
    expect(onText).toHaveBeenLastCalledWith('root = Note("hi")');
  });

  it("does not invent a mode for an old backend with no exposed mode header", async () => {
    fetchMock.mockResolvedValue(response(["program"], "text/plain"));
    const onMode = vi.fn();
    await streamBurn(input, vi.fn(), undefined, "", onMode);
    expect(onMode).not.toHaveBeenCalled();
  });

  it.each([NDJSON, "text/plain"])("decodes multibyte UTF-8 split at every byte for %s", async (contentType) => {
    const program = 'root = Note("café 🦊 漢字")';
    const bytes = encoder.encode(contentType === NDJSON ? text(program) + done : program);
    const parts = Array.from(bytes, (byte) => new Uint8Array([byte]));
    fetchMock.mockResolvedValue(response(parts, contentType));
    const onText = vi.fn();
    expect(await streamBurn(input, onText)).toBe(program);
    expect(onText).toHaveBeenLastCalledWith(program);
    expect(onText.mock.calls.some(([p]) => p.includes("�"))).toBe(false);
  });

  it("rejects terminal failures with the real upstream message/type, without rendering them", async () => {
    const error = JSON.stringify({ type: "error", error: "Gateway quota exhausted", errorType: "quota_exceeded", status: 429 }) + "\n";
    const res = response([text("partial"), error]);
    fetchMock.mockResolvedValue(res);
    const onText = vi.fn();
    await expect(streamBurn(input, onText)).rejects.toMatchObject({ message: "Gateway quota exhausted", status: 429, type: "quota_exceeded" });
    expect(onText.mock.calls).toEqual([["partial"]]);
    expect(res.body!.locked).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not invent a type for a refusal event with only its actual message", async () => {
    fetchMock.mockResolvedValue(response(['{"type":"error","error":"Provider declined this request"}\n']));
    await expect(streamBurn(input, vi.fn())).rejects.toMatchObject({ message: "Provider declined this request", type: undefined });
  });

  it.each([
    { parts: [text("partial")], type: "truncated_stream" },
    { parts: [text("partial"), '{"type":"done"}'], type: "truncated_stream" },
    { parts: [text("partial"), '{"type":"error","error":"cut'], type: "truncated_stream" },
    { parts: [text("partial"), 'not json\n'], type: "invalid_stream" },
    { parts: ['{"type":"text","text":123}\n'], type: "invalid_stream" },
    { parts: ['null\n'], type: "invalid_stream" },
    { parts: ['{"type":"unknown"}\n'], type: "invalid_stream" },
    { parts: [text("partial") + done + text("late")], type: "invalid_stream" },
  ])("rejects invalid/truncated protocol: $parts", async ({ parts, type }) => {
    fetchMock.mockResolvedValue(response(parts));
    await expect(streamBurn(input, vi.fn())).rejects.toMatchObject({ type });
  });

  it.each([
    { parts: [], contentType: "text/plain" },
    { parts: [" \n"], contentType: "text/plain" },
    { parts: [done], contentType: NDJSON },
    { parts: [text(""), done], contentType: NDJSON },
    { parts: [text(" \n"), done], contentType: NDJSON },
  ])("rejects empty output for $contentType", async ({ parts, contentType }) => {
    fetchMock.mockResolvedValue(response(parts, contentType));
    await expect(streamBurn(input, vi.fn())).rejects.toMatchObject({ type: "empty_output" });
  });

  it("passes through the original pre-header HTTP JSON refusal", async () => {
    fetchMock.mockResolvedValue(Response.json({ error: "Out of credits", type: "insufficient_credits" }, { status: 402 }));
    const onText = vi.fn();
    await expect(streamBurn(input, onText)).rejects.toMatchObject({ message: "Out of credits", status: 402, type: "insufficient_credits" });
    expect(onText).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("never renders an HTTP error page or successful JSON error as markup", async () => {
    const onText = vi.fn();
    fetchMock.mockResolvedValueOnce(new Response("<html>Bad gateway</html>", { status: 502 }));
    await expect(streamBurn(input, onText)).rejects.toBeInstanceOf(BurnError);
    fetchMock.mockResolvedValueOnce(Response.json({ error: "Provider error", type: "provider_error" }));
    await expect(streamBurn(input, onText)).rejects.toMatchObject({ message: "Provider error", type: "provider_error" });
    fetchMock.mockResolvedValueOnce(response(["<html>Error</html>"], "text/html"));
    await expect(streamBurn(input, onText)).rejects.toMatchObject({ type: "invalid_response" });
    expect(onText).not.toHaveBeenCalled();
  });

  it("rejects transport failures without retrying or returning partial success", async () => {
    let source!: ReadableStreamDefaultController<Uint8Array>;
    const body = new ReadableStream<Uint8Array>({ start(controller) { source = controller; } });
    fetchMock.mockResolvedValue(new Response(body, { headers: { "content-type": "text/plain" } }));
    const onText = vi.fn();
    const result = streamBurn(input, onText);
    const assertion = expect(result).rejects.toThrow("Read failed");
    source.enqueue(encoder.encode("partial"));
    await vi.waitFor(() => expect(onText).toHaveBeenCalledWith("partial"));
    source.error(new Error("Read failed"));
    await assertion;
    expect(body.locked).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("bounds idle time while waiting for response headers", async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(() => new Promise(() => {}));
    const assertion = expect(streamBurn(input, vi.fn())).rejects.toMatchObject({ status: 504, type: "idle_timeout" });
    await vi.advanceTimersByTimeAsync(20_001);
    await assertion;
    expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("bounds silent streams and cancels/releases the reader even if cancellation stalls", async () => {
    vi.useFakeTimers();
    const cancel = vi.fn().mockImplementation(() => new Promise(() => {}));
    const body = new ReadableStream<Uint8Array>({ cancel });
    fetchMock.mockResolvedValue(new Response(body, { headers: { "content-type": NDJSON } }));
    const assertion = expect(streamBurn(input, vi.fn())).rejects.toMatchObject({ type: "idle_timeout" });
    await vi.advanceTimersByTimeAsync(20_001);
    await assertion;
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(body.locked).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("cleans up an idle HTTP JSON error body without swallowing the deadline", async () => {
    vi.useFakeTimers();
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({ cancel });
    fetchMock.mockResolvedValue(new Response(body, { status: 502, headers: { "content-type": "application/json" } }));
    const onText = vi.fn();
    const assertion = expect(streamBurn(input, onText)).rejects.toMatchObject({ type: "idle_timeout" });
    await vi.advanceTimersByTimeAsync(20_001);
    await assertion;
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(body.locked).toBe(false);
    expect(onText).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("applies the total deadline despite regular text progress", async () => {
    vi.useFakeTimers();
    let interval: ReturnType<typeof setInterval>;
    const body = new ReadableStream<Uint8Array>({
      start(controller) { interval = setInterval(() => controller.enqueue(encoder.encode(text("x"))), 10_000); },
      cancel() { clearInterval(interval); },
    });
    fetchMock.mockResolvedValue(new Response(body, { headers: { "content-type": NDJSON } }));
    const assertion = expect(streamBurn(input, vi.fn())).rejects.toMatchObject({ type: "timeout" });
    await vi.advanceTimersByTimeAsync(75_001);
    await assertion;
    expect(body.locked).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("rejects an already-aborted input before fetch", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(streamBurn(input, vi.fn(), controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("aborts a pending read and preserves the caller's abort reason", async () => {
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({ cancel });
    fetchMock.mockResolvedValue(new Response(body, { headers: { "content-type": NDJSON } }));
    const controller = new AbortController();
    const reason = new DOMException("User cancelled", "AbortError");
    const assertion = expect(streamBurn(input, vi.fn(), controller.signal)).rejects.toBe(reason);
    await vi.waitFor(() => expect(body.locked).toBe(true));
    controller.abort(reason);
    await assertion;
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(body.locked).toBe(false);
  });

  it("completes on done without waiting for EOF and cancels the remaining stream", async () => {
    const cancel = vi.fn().mockRejectedValue(new Error("Cleanup failed"));
    const body = new ReadableStream<Uint8Array>({
      start(controller) { controller.enqueue(encoder.encode(text("program") + done)); },
      cancel,
    });
    fetchMock.mockResolvedValue(new Response(body, { headers: { "content-type": NDJSON } }));
    expect(await streamBurn(input, vi.fn())).toBe("program");
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(body.locked).toBe(false);
  });

  it("cleans up if a rendering callback throws", async () => {
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({
      start(controller) { controller.enqueue(encoder.encode(text("program"))); }, cancel,
    });
    fetchMock.mockResolvedValue(new Response(body, { headers: { "content-type": NDJSON } }));
    await expect(streamBurn(input, () => { throw new Error("Renderer failed"); })).rejects.toThrow("Renderer failed");
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(body.locked).toBe(false);
  });
});
