/**
 * Fixed-window limits for /api/burn: per IP, plus a global daily cap.
 * ponytail: in-memory, so each server instance counts on its own; move to a
 * shared store (Upstash Redis via the Vercel Marketplace) if abuse ever matters.
 */
const WINDOW_MS = 10 * 60_000;
const hits = new Map<string, { n: number; reset: number }>();
let day = { n: 0, reset: 0 };

export const PER_IP = Number(process.env.HOTMIC_RATE_PER_IP ?? 40);
export const DAILY = Number(process.env.HOTMIC_DAILY_CAP ?? 3000);

export function allow(ip: string, now = Date.now()): { ok: true } | { ok: false; error: string } {
  if (now > day.reset) day = { n: 0, reset: now + 86_400_000 };
  if (day.n >= DAILY) return { ok: false, error: "Hot Mic hit its daily limit. Try again tomorrow." };
  const h = hits.get(ip);
  if (!h || now > h.reset) {
    if (hits.size > 10_000) hits.clear();
    hits.set(ip, { n: 1, reset: now + WINDOW_MS });
  } else if (++h.n > PER_IP) {
    return { ok: false, error: `Slow down: ${PER_IP} cards per 10 minutes.` };
  }
  day.n++;
  return { ok: true };
}

export function resetLimits() {
  hits.clear();
  day = { n: 0, reset: 0 };
}
