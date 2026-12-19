/**
 * Trigger gate: decides which spoken utterances become cards.
 * Runs on the client so every burn costs exactly one model call.
 */

export const COOLDOWN_MS = 8_000;
export const MIN_WORDS = 5;

/** "hot mic, …" or "burn that/this/it" forces a burn. */
const WAKE = /^\s*(hey\s+)?hot\s*mic\b[\s,.:!-]*|\bburn\s+(that|this|it)\b[\s,.!]*$/i;

const NUMBER_WORDS =
  /\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|lakh|lakhs|crore|crores|million|billion|percent|half|double|triple)\b/i;

const SIGNALS: [RegExp, string][] = [
  [/\b(time[ -]?box|timer|countdown)\b/i, "timer"],
  [/\d/, "number"],
  [NUMBER_WORDS, "number"],
  [/%|\bpercent\b|\bper cent\b/i, "percent"],
  [/\b(options?|choose|pick|vote|versus|vs|either|or should we)\b/i, "choice"],
  [/\b(budget|cost|price|revenue|sales|profit|spend|split|per person|bill)\b/i, "money"],
  [/\b(plan|schedule|timeline|deadline|first|then|next week|by (monday|tuesday|wednesday|thursday|friday)|steps?)\b/i, "plan"],
  [/\b(to-?dos?|tasks?|checklist|action items?|we need to)\b/i, "tasks"],
  [/\b(decided|decision|let'?s go with|agreed)\b/i, "decision"],
];

export type GateResult =
  | { burn: true; text: string; reason: string }
  | { burn: false; reason: "empty" | "too-short" | "no-signal" | "cooldown"; waitMs?: number };

export function gate(utterance: string, now: number, lastBurnAt: number | null): GateResult {
  const raw = utterance.trim();
  if (!raw) return { burn: false, reason: "empty" };

  const woke = WAKE.test(raw);
  const text = raw.replace(WAKE, "").trim();
  const words = text.split(/\s+/).filter(Boolean).length;

  if (woke) {
    // An explicit "hot mic" skips the signal check and the cooldown.
    return words >= 2 ? { burn: true, text, reason: "wake" } : { burn: false, reason: "too-short" };
  }
  if (words < MIN_WORDS) return { burn: false, reason: "too-short" };

  const hit = SIGNALS.find(([re]) => re.test(text));
  if (!hit) return { burn: false, reason: "no-signal" };

  if (lastBurnAt != null && now - lastBurnAt < COOLDOWN_MS) {
    return { burn: false, reason: "cooldown", waitMs: COOLDOWN_MS - (now - lastBurnAt) };
  }
  return { burn: true, text, reason: hit[1] };
}
