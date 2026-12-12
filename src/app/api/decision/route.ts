import { Decision, slackPayload } from "@/lib/decision";

/**
 * POST /api/decision { decision, card? }
 * Posts a locked-in decision to Slack when SLACK_WEBHOOK_URL is set.
 * Without it the decision still lives on the in-app rail: 204, nothing sent.
 */
export async function POST(request: Request) {
  const raw = await request.text();
  if (raw.length > 2_000) return Response.json({ error: "Request too large" }, { status: 413 });
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return Response.json({ error: "Body must be JSON" }, { status: 400 });
  }
  const parsed = Decision.safeParse(json);
  if (!parsed.success) return Response.json({ error: "Invalid decision" }, { status: 400 });

  const hook = process.env.SLACK_WEBHOOK_URL;
  if (!hook) return new Response(null, { status: 204 });

  const res = await fetch(hook, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(slackPayload(parsed.data)),
    signal: AbortSignal.timeout(5_000),
  }).catch(() => null);
  if (!res?.ok) return Response.json({ error: "Slack did not accept the decision" }, { status: 502 });
  return Response.json({ sent: "slack" });
}
