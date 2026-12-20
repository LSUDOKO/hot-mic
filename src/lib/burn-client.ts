import type { BurnRequest } from "@/lib/burn-request";

const NDJSON = "application/x-hotmic-ndjson";

export class BurnError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly type?: string,
  ) {
    super(message);
  }
}

/**
 * Stream one burn, reporting only program text (never protocol/error payloads).
 * Old deployed backends can ignore Accept and continue returning plain text.
 */
export async function streamBurn(
  req: BurnRequest,
  onText: (program: string) => void,
  signal?: AbortSignal,
  apiBase = "",
  onMode?: (mode: "demo" | "gateway") => void,
  onSource?: (source: string) => void,
): Promise<string> {
  const controller = new AbortController();
  const abort = () => controller.abort(signal?.reason ?? new DOMException("Cancelled", "AbortError"));
  signal?.addEventListener("abort", abort, { once: true });
  if (signal?.aborted) abort();
  // Client limits include connection/headers; the server has shorter limits.
  const total = setTimeout(() => controller.abort(new BurnError("Generation deadline exceeded", 504, "timeout")), 75_000);
  let idle: ReturnType<typeof setTimeout> | undefined;
  const progress = () => {
    clearTimeout(idle);
    idle = setTimeout(() => controller.abort(new BurnError("Generation stalled", 504, "idle_timeout")), 20_000);
  };
  const wait = <T>(operation: () => PromiseLike<T>): Promise<T> => {
    const ownSignal = controller.signal;
    if (ownSignal.aborted) return Promise.reject(ownSignal.reason);
    return new Promise((resolve, reject) => {
      const aborted = () => reject(ownSignal.reason);
      ownSignal.addEventListener("abort", aborted, { once: true });
      Promise.resolve().then(operation).then(resolve, reject).finally(() => ownSignal.removeEventListener("abort", aborted));
    });
  };
  progress();
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  let responseBody: ReadableStream<Uint8Array> | null | undefined;
  try {
    const res = await wait(() => fetch(`${apiBase}/api/burn`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: NDJSON },
      body: JSON.stringify(req),
      signal: controller.signal,
    }));
    responseBody = res.body;
    const mode = res.headers.get("x-hotmic-mode");
    if (mode === "demo" || mode === "gateway") onMode?.(mode);
    const source = res.headers.get("x-hotmic-source");
    if (source) onSource?.(source.slice(0, 60));
    const contentType = res.headers.get("content-type")?.split(";")[0].trim().toLowerCase() ?? "";
    if (res.body) reader = res.body.getReader();
    if (!res.ok || !res.body || contentType === "application/json") {
      let message = `Burn failed (${res.status})`;
      let type: string | undefined;
      try {
        const decoder = new TextDecoder();
        let raw = "";
        while (reader) {
          const step = await wait(() => reader!.read());
          if (step.done) { raw += decoder.decode(); break; }
          raw += decoder.decode(step.value, { stream: true });
          if (raw.length > 1_048_576) break;
        }
        const j = JSON.parse(raw) as { error?: unknown; type?: unknown };
        if (j && typeof j.error === "string") message = j.error;
        if (j && typeof j.type === "string") type = j.type;
      } catch {
        if (controller.signal.aborted) throw controller.signal.reason;
        /* not JSON */
      }
      throw new BurnError(message, res.status, type);
    }
    if (contentType && contentType !== NDJSON && contentType !== "text/plain") {
      throw new BurnError("Unexpected burn response format", 502, "invalid_response");
    }
    const events = contentType === NDJSON;
    const decoder = new TextDecoder();
    let program = "";
    let pending = "";
    let terminal = false;
    const append = (text: string) => {
      if (!text) return;
      program += text;
      progress();
      onText(program);
    };
    const consume = (text: string) => {
      if (!events) { append(text); return; }
      pending += text;
      if (pending.length > 1_048_576) throw new BurnError("Burn event too large", 502, "invalid_stream");
      let newline: number;
      while ((newline = pending.indexOf("\n")) !== -1) {
        const line = pending.slice(0, newline).trim();
        pending = pending.slice(newline + 1);
        if (!line) continue;
        if (terminal) throw new BurnError("Event after burn completion", 502, "invalid_stream");
        let event: { type?: unknown; text?: unknown; error?: unknown; errorType?: unknown; status?: unknown };
        try {
          event = JSON.parse(line);
          if (!event || typeof event !== "object") throw new Error();
        } catch {
          throw new BurnError("Invalid burn event", 502, "invalid_stream");
        }
        if (event.type === "text" && typeof event.text === "string") {
          append(event.text);
        } else if (event.type === "done") {
          terminal = true;
        } else if (event.type === "error" && typeof event.error === "string") {
          throw new BurnError(
            event.error,
            typeof event.status === "number" ? event.status : 502,
            typeof event.errorType === "string" ? event.errorType : undefined,
          );
        } else {
          throw new BurnError("Invalid burn event", 502, "invalid_stream");
        }
      }
      if (terminal && pending.trim()) throw new BurnError("Truncated burn event", 502, "truncated_stream");
    };
    for (;;) {
      const { done, value } = await wait(() => reader!.read());
      if (done) {
        consume(decoder.decode());
        if (events && (!terminal || pending.trim())) {
          throw new BurnError("Burn stream ended before completion", 502, "truncated_stream");
        }
        break;
      }
      consume(decoder.decode(value, { stream: true }));
      if (terminal) break;
    }
    if (controller.signal.aborted) throw controller.signal.reason;
    if (!program.trim()) throw new BurnError("Burn returned no text", 502, "empty_output");
    return program;
  } finally {
    clearTimeout(total);
    clearTimeout(idle);
    signal?.removeEventListener("abort", abort);
    controller.abort();
    // Cleanup is best effort and must not hang or mask the original error.
    if (reader) {
      try { void reader.cancel().catch(() => {}); } catch { /* already closed */ }
      reader.releaseLock();
    } else if (responseBody && !responseBody.locked) {
      try { void responseBody.cancel().catch(() => {}); } catch { /* already closed */ }
    }
  }
}
