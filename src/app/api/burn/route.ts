import OpenAI from "openai";
import { parseBurnBody, toMessages } from "@/lib/burn-request";
import { chunk, demoProgram, demoRefine } from "@/lib/demo-burn";
import { demoMode, gateway, modelId, systemPrompt } from "@/lib/gateway";

const TEXT_HEADERS = {
  "Content-Type": "text/plain; charset=utf-8",
  "Cache-Control": "no-cache, no-transform",
  "X-Accel-Buffering": "no",
};

function jsonError(status: number, error: string, type?: string) {
  return Response.json({ error, type }, { status });
}

/**
 * POST /api/burn  { utterance, history? }  ->  streamed OpenUI Lang (plain text deltas)
 *
 * One spoken utterance becomes one HUD card. The system prompt is generated
 * from the HUD library spec with cloud: true, so OpenUI Gateway validates and
 * corrects the program against the same library the browser renders.
 */
export async function POST(request: Request) {
  if (!request.headers.get("content-type")?.includes("application/json")) {
    return jsonError(415, "Send JSON");
  }
  const parsed = parseBurnBody(await request.text());
  if (!parsed.ok) return jsonError(parsed.status, parsed.error);

  const encoder = new TextEncoder();

  if (demoMode()) {
    const previous = parsed.data.history?.findLast((m) => m.role === "assistant")?.content;
    const program = previous ? demoRefine(previous, parsed.data.utterance) : demoProgram(parsed.data.utterance);
    const parts = chunk(program);
    const body = new ReadableStream({
      async start(controller) {
        for (const part of parts) {
          if (request.signal.aborted) break;
          controller.enqueue(encoder.encode(part));
          await new Promise((r) => setTimeout(r, 25));
        }
        controller.close();
      },
    });
    return new Response(body, { headers: { ...TEXT_HEADERS, "X-Hotmic-Mode": "demo" } });
  }

  const client = gateway();
  if (!client) {
    return jsonError(
      503,
      "THESYS_API_KEY is not set. Run `npx @openuidev/cli@latest generate-api-key`, or start with HOTMIC_DEMO=1.",
      "missing_key",
    );
  }

  let iterator: AsyncIterator<OpenAI.Chat.Completions.ChatCompletionChunk>;
  let first: IteratorResult<OpenAI.Chat.Completions.ChatCompletionChunk>;
  try {
    const completion = await client.chat.completions.create(
      {
        model: modelId(),
        messages: [{ role: "system", content: systemPrompt }, ...toMessages(parsed.data)],
        stream: true,
      },
      { signal: request.signal },
    );
    iterator = completion[Symbol.asyncIterator]();
    // Read the first chunk before answering, so refusals become a JSON error
    // with Gateway's own message instead of a broken stream.
    first = await iterator.next();
  } catch (error) {
    if (error instanceof OpenAI.APIError) {
      const type = (error.error as { type?: string } | undefined)?.type ?? error.type ?? undefined;
      return jsonError(error.status ?? 502, error.message, type);
    }
    if (request.signal.aborted) return jsonError(499, "Cancelled");
    return jsonError(502, "Gateway request failed");
  }

  const body = new ReadableStream({
    async start(controller) {
      try {
        let step = first;
        while (!step.done) {
          const text = step.value.choices[0]?.delta?.content;
          if (text) controller.enqueue(encoder.encode(text));
          step = await iterator.next();
        }
        controller.close();
      } catch (error) {
        controller.error(error);
      }
    },
    async cancel() {
      await iterator.return?.();
    },
  });

  return new Response(body, { headers: { ...TEXT_HEADERS, "X-Hotmic-Mode": "gateway" } });
}
