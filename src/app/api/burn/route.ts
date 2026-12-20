import OpenAI from "openai";
import { MAX_BODY_BYTES, parseBurnBody, toMessages } from "@/lib/burn-request";
import { chunk, demoProgram, demoRefine } from "@/lib/demo-burn";
import { demoMode, gateway, modelId, systemPrompt } from "@/lib/gateway";
import { ground, groundedUtterance } from "@/lib/monid";

const NDJSON = "application/x-hotmic-ndjson";
const TEXT_HEADERS = {
  "Content-Type": "text/plain; charset=utf-8",
  "Cache-Control": "no-cache, no-transform",
  "X-Accel-Buffering": "no",
  Vary: "Accept, Origin",
};

class GenerationError extends Error {
  constructor(message: string, readonly status: number, readonly type?: string) {
    super(message);
  }
}

function failure(error: unknown): GenerationError {
  if (error instanceof GenerationError) return error;
  if (error instanceof OpenAI.APIError) {
    const type = (error.error as { type?: string } | undefined)?.type ?? error.type ?? undefined;
    return new GenerationError(error.message, error.status ?? 502, type);
  }
  if (error instanceof Error) {
    const type = (error as Error & { type?: unknown }).type;
    return new GenerationError(error.message, 502, typeof type === "string" ? type : undefined);
  }
  if (error && typeof error === "object") {
    const detail = error as { message?: unknown; type?: unknown };
    if (typeof detail.message === "string") {
      return new GenerationError(detail.message, 502, typeof detail.type === "string" ? detail.type : undefined);
    }
  }
  return new GenerationError("Gateway request failed", 502);
}

function jsonError(status: number, error: string, type?: string) {
  return Response.json({ error, type }, { status, headers: { Vary: "Accept, Origin" } });
}

/** Bound the entire generation, including initial headers and silent upstreams. */
function generation(requestSignal: AbortSignal) {
  const controller = new AbortController();
  const cancel = () => controller.abort(new GenerationError("Cancelled", 499, "aborted"));
  requestSignal.addEventListener("abort", cancel, { once: true });
  if (requestSignal.aborted) cancel();
  const total = setTimeout(() => controller.abort(new GenerationError("Generation deadline exceeded", 504, "timeout")), 60_000);
  let idle: ReturnType<typeof setTimeout>;
  const progress = () => {
    clearTimeout(idle);
    idle = setTimeout(() => controller.abort(new GenerationError("Generation stalled", 504, "idle_timeout")), 15_000);
  };
  progress();
  return {
    signal: controller.signal,
    progress,
    wait<T>(operation: () => PromiseLike<T>): Promise<T> {
      const signal = controller.signal;
      if (signal.aborted) return Promise.reject(signal.reason);
      return new Promise((resolve, reject) => {
        const aborted = () => reject(signal.reason);
        signal.addEventListener("abort", aborted, { once: true });
        Promise.resolve().then(operation).then(resolve, reject).finally(() => signal.removeEventListener("abort", aborted));
      });
    },
    close() {
      clearTimeout(total);
      clearTimeout(idle);
      requestSignal.removeEventListener("abort", cancel);
      controller.abort();
    },
  };
}

async function readBody(request: Request, scope: ReturnType<typeof generation>) {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let raw = "";
  let bytes = 0;
  try {
    for (;;) {
      const step = await scope.wait(() => reader.read());
      if (step.done) return raw + decoder.decode();
      bytes += step.value.byteLength;
      if (bytes > MAX_BODY_BYTES) throw new GenerationError("Request too large", 413);
      raw += decoder.decode(step.value, { stream: true });
      if (step.value.byteLength) scope.progress();
    }
  } finally {
    try { void reader.cancel().catch(() => {}); } catch { /* already closed */ }
    reader.releaseLock();
  }
}

function acceptsEvents(request: Request) {
  return (request.headers.get("accept") ?? "").split(",").some((entry) => {
    const [mediaType, ...params] = entry.trim().toLowerCase().split(";");
    const quality = params.find((p) => p.trim().startsWith("q="));
    const q = quality ? Number(quality.trim().slice(2)) : 1;
    return mediaType.trim() === NDJSON && q > 0 && q <= 1;
  });
}

function chunkText(value: OpenAI.Chat.Completions.ChatCompletionChunk) {
  // Some providers deliver errors/refusals as chunks rather than throwing.
  const upstreamError = (value as unknown as { error?: unknown }).error;
  if (upstreamError) throw failure(upstreamError);
  const delta = value.choices[0]?.delta;
  if (delta?.refusal) throw new GenerationError(delta.refusal, 502);
  return delta?.content ?? "";
}

/** POST /api/burn: plain text by default, explicit NDJSON negotiation for new clients. */
export async function POST(request: Request) {
  if (!request.headers.get("content-type")?.includes("application/json")) {
    return jsonError(415, "Send JSON");
  }
  const scope = generation(request.signal);
  let handedOff = false;
  let upstream: AsyncIterator<OpenAI.Chat.Completions.ChatCompletionChunk> | undefined;
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    scope.close();
    // Never let a failed or stalled iterator cleanup replace the real failure.
    try { void Promise.resolve(upstream?.return?.()).catch(() => {}); } catch { /* already closed */ }
  };
  try {
    const parsed = parseBurnBody(await readBody(request, scope));
    if (!parsed.ok) return jsonError(parsed.status, parsed.error);
    scope.progress();
    let mode: "demo" | "gateway";
    let source: string | undefined;
    let parts: AsyncIterator<string>;
    if (demoMode()) {
      mode = "demo";
      const previous = parsed.data.history?.findLast((m) => m.role === "assistant")?.content;
      const program = previous ? demoRefine(previous, parsed.data.utterance) : demoProgram(parsed.data.utterance);
      parts = (async function* () {
        for (const part of chunk(program)) {
          yield part;
          await scope.wait(() => new Promise<void>((resolve) => setTimeout(resolve, 25)));
        }
      })();
    } else {
      mode = "gateway";
      const client = gateway();
      if (!client) {
        return jsonError(
          503,
          "THESYS_API_KEY is not set. Run `npx @openuidev/cli@latest generate-api-key`, or start with HOTMIC_DEMO=1.",
          "missing_key",
        );
      }
      // New cards only: a live fact asked on the call is fetched through Monid first.
      const live = parsed.data.history?.length ? null : await scope.wait(() => ground(parsed.data.utterance, { signal: scope.signal }));
      scope.progress();
      source = live?.source; // ASCII only: HTTP headers are Latin-1
      const turn = live ? { ...parsed.data, utterance: groundedUtterance(parsed.data.utterance, live) } : parsed.data;
      const completion = await scope.wait(() => client.chat.completions.create(
        {
          model: modelId(),
          messages: [{ role: "system", content: systemPrompt }, ...toMessages(turn)],
          stream: true,
        },
        { signal: scope.signal, maxRetries: 0 },
      ));
      upstream = completion[Symbol.asyncIterator]();
      const iterator = upstream;
      // Keep the first Gateway refusal as JSON before committing response headers.
      const first = await scope.wait(() => iterator.next());
      if (!first.done) chunkText(first.value);
      parts = (async function* () {
        let step = first;
        while (!step.done) {
          yield chunkText(step.value);
          step = await iterator.next();
        }
      })();
    }

    const events = acceptsEvents(request);
    const encoder = new TextEncoder();
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({
      async start(controller) {
        let output = "";
        const emit = (event: object) => controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        try {
          for (;;) {
            const step = await scope.wait(() => parts.next());
            if (step.done) break;
            if (!step.value) continue;
            output += step.value;
            scope.progress();
            if (events) emit({ type: "text", text: step.value });
            else controller.enqueue(encoder.encode(step.value));
          }
          if (!output.trim()) throw new GenerationError("Gateway returned no text", 502, "empty_output");
          if (events) emit({ type: "done" });
          controller.close();
        } catch (error) {
          if (!cancelled) {
            const detail = failure(error);
            if (events) {
              emit({ type: "error", error: detail.message, status: detail.status, errorType: detail.type });
              controller.close();
            } else {
              controller.error(detail);
            }
          }
        } finally {
          release();
          try { void Promise.resolve(parts.return?.()).catch(() => {}); } catch { /* already closed */ }
        }
      },
      cancel() {
        cancelled = true;
        release();
      },
    });
    handedOff = true;
    return new Response(body, {
      headers: {
        ...TEXT_HEADERS,
        "Content-Type": events ? `${NDJSON}; charset=utf-8` : TEXT_HEADERS["Content-Type"],
        "X-Hotmic-Mode": mode,
        ...(source ? { "X-Hotmic-Source": source } : {}),
      },
    });
  } catch (error) {
    const detail = failure(error);
    return jsonError(detail.status, detail.message, detail.type);
  } finally {
    if (!handedOff) release();
  }
}
