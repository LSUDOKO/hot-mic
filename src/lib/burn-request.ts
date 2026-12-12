import { z } from "zod";

/** Largest JSON body /api/burn accepts, checked before parsing. */
export const MAX_BODY_BYTES = 16_000;

/**
 * One burn = one spoken utterance, plus (for refinements) the card's earlier
 * turns. Earlier assistant turns are sent back as the OpenUI Lang they were
 * generated as.
 */
export const BurnRequest = z.object({
  utterance: z.string().trim().min(1).max(600),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1).max(6_000),
      }),
    )
    .max(6)
    .optional(),
});

export type BurnRequest = z.infer<typeof BurnRequest>;

export type ParsedBody = { ok: true; data: BurnRequest } | { ok: false; status: number; error: string };

/** Validate a raw request body string. Pure, so it is unit tested. */
export function parseBurnBody(raw: string): ParsedBody {
  if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) {
    return { ok: false, status: 413, error: "Request too large" };
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { ok: false, status: 400, error: "Body must be JSON" };
  }
  const result = BurnRequest.safeParse(json);
  if (!result.success) {
    return { ok: false, status: 400, error: "Invalid burn request" };
  }
  return { ok: true, data: result.data };
}

/** Chat Completions messages for one burn (system prompt added by the route). */
export function toMessages(req: BurnRequest) {
  return [
    ...(req.history ?? []).map((m) => ({ role: m.role, content: m.content })),
    { role: "user" as const, content: req.utterance },
  ];
}
