import { z } from "zod";

export const Decision = z.object({
  decision: z.string().trim().min(1).max(280),
  card: z.string().trim().max(120).optional(),
});
export type Decision = z.infer<typeof Decision>;

/** Slack message body. Slack mrkdwn control characters are escaped. */
export function slackPayload(d: Decision) {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const text = `:fire: *Decided on the call:* ${esc(d.decision)}${d.card ? `\n_from “${esc(d.card)}”_` : ""}`;
  return { text };
}
