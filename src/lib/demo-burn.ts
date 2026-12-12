/**
 * Demo mode: a tiny rule-based stand-in for the model, used when
 * HOTMIC_DEMO=1 (offline demos and end-to-end tests). It writes real
 * OpenUI Lang for the same HUD library, so the renderer path is identical.
 */

const q = (s: string) => JSON.stringify(s);

function numbers(text: string): number[] {
  const out: number[] = [];
  const re = /(\d+(?:\.\d+)?)\s*(k|lakh|lakhs|crore|crores|thousand|million)?/gi;
  for (const m of text.matchAll(re)) {
    let n = Number(m[1]);
    const unit = (m[2] ?? "").toLowerCase();
    if (unit === "k" || unit === "thousand") n *= 1_000;
    else if (unit.startsWith("lakh")) n *= 100_000;
    else if (unit.startsWith("crore")) n *= 10_000_000;
    else if (unit === "million") n *= 1_000_000;
    out.push(n);
  }
  return out;
}

function listAfter(text: string): string[] {
  const tail = text.split(/:|\boptions?\b|\bbetween\b|\bchoose\b|\bpick\b/i).pop() ?? text;
  return tail
    .split(/,|\bor\b|\band\b|\bvs\.?\b|\bversus\b/i)
    .map((s) => s.replace(/[^\p{L}\p{N}\s'-]/gu, "").trim())
    .filter((s) => s.length > 0 && s.split(/\s+/).length <= 4)
    .slice(0, 5);
}

/** Indian-style compact number: 9000000 -> "90L", 25000 -> "25K". */
export function compact(n: number): string {
  const r = (v: number) => String(Math.round(v * 10) / 10);
  if (Math.abs(n) >= 10_000_000) return `${r(n / 10_000_000)}Cr`;
  if (Math.abs(n) >= 100_000) return `${r(n / 100_000)}L`;
  if (Math.abs(n) >= 1_000) return `${r(n / 1_000)}K`;
  return r(n);
}

function title(text: string) {
  const words = text.replace(/[^\p{L}\p{N}\s]/gu, "").split(/\s+/).filter(Boolean);
  const t = words.slice(0, 4).join(" ");
  return t ? t[0].toUpperCase() + t.slice(1) : "Quick take";
}

export function demoProgram(utterance: string): string {
  const text = utterance.trim();
  const lower = text.toLowerCase();
  const nums = numbers(text);
  const refine = `next = HudButton("Refine", @ToAssistant(${q("Refine this card")}))`;

  if (/\b(budget|split|per person|each|bill)\b/.test(lower) && nums.length >= 2) {
    const [total, people] = nums[0] >= nums[1] ? [nums[0], nums[1]] : [nums[1], nums[0]];
    return [
      `root = Hud("Budget split", [split, next])`,
      `split = Split("Shared budget", ${total}, ${Math.max(1, Math.round(people))}, "₹")`,
      refine,
    ].join("\n");
  }

  if (/\b(options?|choose|pick|vote|or|vs|versus)\b/.test(lower)) {
    const opts = listAfter(text);
    if (opts.length >= 2) {
      return [
        `root = Hud(${q(title(text))}, [poll, next])`,
        `poll = Poll("demo", ${q("Which one?")}, [${opts.map(q).join(", ")}])`,
        refine,
      ].join("\n");
    }
  }

  if (/\b(first|then|after that|plan|steps?|monday|tuesday|week|day \d)\b/.test(lower)) {
    const parts = text
      .split(/,|\bthen\b|\bafter that\b|\bnext\b/i)
      .map((s) => s.replace(/^\s*(first|and)\s+/i, "").trim())
      .filter((s) => s.split(/\s+/).length >= 2)
      .slice(0, 5);
    if (parts.length >= 2) {
      return [
        `root = Hud("The plan", [plan, next])`,
        `plan = Timeline(${q(title(text))}, [${parts.map((_, i) => `s${i + 1}`).join(", ")}])`,
        ...parts.map((p, i) => `s${i + 1} = Step(${q(`Step ${i + 1}`)}, ${q(p)})`),
        refine,
      ].join("\n");
    }
  }

  if (nums.length >= 2) {
    const labels = nums.map((_, i) => (i === 0 ? "Before" : i === nums.length - 1 ? "Now" : `Point ${i + 1}`));
    const first = nums[0];
    const last = nums[nums.length - 1];
    const pct = first ? Math.round(((last - first) / first) * 100) : 0;
    return [
      `root = Hud(${q(title(text))}, [stat, bars])`,
      `stat = Stat("Now", ${q(compact(last))}, ${q(`${pct >= 0 ? "+" : ""}${pct}%`)}, ${q(pct >= 0 ? "up" : "down")})`,
      `bars = Bars("Spoken numbers", [${labels.map(q).join(", ")}], [${nums.join(", ")}])`,
    ].join("\n");
  }

  if (nums.length === 1) {
    return [`root = Hud(${q(title(text))}, [stat])`, `stat = Stat("Said", ${q(compact(nums[0]))})`].join("\n");
  }

  return [`root = Hud(${q(title(text))}, [note])`, `note = Note(${q(text.slice(0, 90))}, "info")`].join("\n");
}

/** Split a program into small chunks so demo mode streams like a model. */
export function chunk(program: string, size = 12): string[] {
  const out: string[] = [];
  for (let i = 0; i < program.length; i += size) out.push(program.slice(i, i + size));
  return out;
}

/** Demo refine: keep the previous card and pin the request on it as a note. */
export function demoRefine(previous: string, ask: string): string {
  const lines = previous.trim().split("\n").filter((l) => !/^next\s*=/.test(l));
  const root = lines[0]?.match(/^root\s*=\s*Hud\((".*?"),\s*\[(.*)\]\)\s*$/);
  if (!root) return demoProgram(ask);
  const kept = root[2]
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s && s !== "next");
  return [
    `root = Hud(${root[1]}, [${[...kept, "refined"].join(", ")}])`,
    ...lines.slice(1),
    `refined = Note(${q(ask.slice(0, 90))}, "win")`,
  ].join("\n");
}
