import type { BurnRequest } from "@/lib/burn-request";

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
 * Stream one burn from /api/burn. Calls onText with the whole program so far
 * after every chunk, so <Renderer> can re-parse and draw partial UI.
 */
export async function streamBurn(
  req: BurnRequest,
  onText: (program: string) => void,
  signal?: AbortSignal,
  apiBase = "",
): Promise<string> {
  const res = await fetch(`${apiBase}/api/burn`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(req),
    signal,
  });
  if (!res.ok || !res.body) {
    let message = `Burn failed (${res.status})`;
    let type: string | undefined;
    try {
      const j = (await res.json()) as { error?: string; type?: string };
      if (j.error) message = j.error;
      type = j.type;
    } catch {
      /* not JSON */
    }
    throw new BurnError(message, res.status, type);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let program = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    program += decoder.decode(value, { stream: true });
    onText(program);
  }
  program += decoder.decode();
  onText(program);
  return program;
}
