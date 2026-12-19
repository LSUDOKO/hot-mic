/**
 * Offline demo mode writes real OpenUI Lang for the same HUD library.
 * It only uses supplied facts (or arithmetic on supplied numbers).
 */
const q = (s: string) => JSON.stringify(s);

const SMALL: Record<string, number> = Object.fromEntries(
  "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen"
    .split(" ").map((word, n) => [word, n]),
);
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

function digitWords(text: string): string {
  const small = Object.keys(SMALL).join("|");
  const tens = Object.keys(TENS).join("|");
  return text.replace(new RegExp(`\\b(${tens})(?:[ -]+(${small}))?\\b|\\b(${small})\\b`, "gi"), (_match, ten, one, single) =>
    String(ten ? TENS[ten.toLowerCase()] + (one ? SMALL[one.toLowerCase()] : 0) : SMALL[single.toLowerCase()]),
  );
}

function numbers(text: string): number[] {
  const out: number[] = [];
  const re = /(?<![\w.])(-?\d+(?:\.\d+)?)\s*(k\b|lakh\b|lakhs\b|crore\b|crores\b|thousand\b|million\b)?/gi;
  for (const m of digitWords(text).matchAll(re)) {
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

function duration(text: string): number | null {
  const normalized = digitWords(text).replace(/\bhalf\s+(?:an?\s+)?hour\b/gi, "30 minutes");
  let total = 0;
  let found = false;
  for (const m of normalized.matchAll(/(?<![\w.])(-?\d+(?:\.\d+)?)[ -]*(seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h)\b/gi)) {
    const n = Number(m[1]);
    if (n <= 0) return null;
    total += n * (/^(h|hour|hr)/i.test(m[2]) ? 3600 : /^(m|min)/i.test(m[2]) ? 60 : 1);
    found = true;
  }
  return found && Number.isFinite(total) && total > 0 && total <= 86400 ? total : null;
}

function listAfter(text: string): string[] {
  const tail = text.split(/:|\boptions?\b|\bbetween\b|\bchoose\b|\bpick\b/i).pop() ?? text;
  return tail.split(/,|\bor\b|\band\b|\bvs\.?\b|\bversus\b/i)
    .map((s) => s.replace(/[^\p{L}\p{N}\s'-]/gu, "").trim())
    .filter((s) => s.length > 0 && s.split(/\s+/).length <= 4).slice(0, 5);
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

  if (/\b(time[ -]?box|timer|countdown)\b/i.test(text)) {
    const seconds = duration(text);
    return seconds == null
      ? 'root = Hud("Timebox duration", [note])\nnote = Note("Please supply a positive duration of at most 24 hours.", "warn")'
      : `root = Hud("Discussion timebox", [timer])\ntimer = Timer("Discussion", ${seconds})`;
  }

  if (/\b(checklist|to-?dos?|tasks?|action items?|we need to)\b/i.test(text)) {
    const tail = text.includes(":") ? text.slice(text.indexOf(":") + 1) : text.replace(/^.*?\b(checklist|to-?dos?|tasks?|action items?|we need to)\b\s*/i, "");
    const items = tail.split(/,|;|\band\b/i).map((item) => item.trim()).filter(Boolean).slice(0, 7);
    return items.length
      ? `root = Hud("Action checklist", [tasks])\ntasks = Checklist("Action items", [${items.map(q).join(", ")}])`
      : 'root = Hud("Action checklist", [note])\nnote = Note("Which tasks should the checklist include?", "warn")';
  }

  if (/\b(budget|split|per person|each|bill)\b/.test(lower) && nums.length >= 2) {
    const [total, people] = nums[0] >= nums[1] ? [nums[0], nums[1]] : [nums[1], nums[0]];
    const currency = /₹|\brupees?\b/i.test(text) ? "₹" : /\$|\bdollars?\b/i.test(text) ? "$" : /€|\beuros?\b/i.test(text) ? "€" : "";
    return `root = Hud("Budget split", [split])\nsplit = Split("Shared budget", ${total}, ${Math.max(1, Math.round(people))}, ${q(currency)})`;
  }

  if (/\b(options?|choose|pick|vote|or|vs|versus)\b/.test(lower)) {
    const opts = listAfter(text);
    if (opts.length >= 2 && nums.length < 2) {
      return `root = Hud(${q(title(text))}, [poll])\npoll = Poll("demo", "Which one?", [${opts.map(q).join(", ")}])`;
    }
  }

  if (/\b(first|then|after that|plan|steps?|monday|tuesday|week|day \d)\b/.test(lower)) {
    const parts = text.split(/,|\bthen\b|\bafter that\b|\bnext\b/i)
      .map((s) => s.replace(/^\s*(first|and)\s+/i, "").trim())
      .filter((s) => s.split(/\s+/).length >= 2).slice(0, 5);
    if (parts.length >= 2) {
      return [
        'root = Hud("The plan", [plan])',
        `plan = Timeline(${q(title(text))}, [${parts.map((_, i) => `s${i + 1}`).join(", ")}])`,
        ...parts.map((p, i) => `s${i + 1} = Step(${q(`Step ${i + 1}`)}, ${q(p)})`),
      ].join("\n");
    }
  }

  if (/\b(we decided|we agreed|let'?s go with)\b/i.test(text)) {
    return `root = Hud("Stated decision", [note, pin])\nnote = Note(${q(text)}, "info")\npin = HudButton("Pin decision", @LogDecision(${q(text)}))`;
  }

  if (nums.length >= 2) {
    const temporal = /\bfrom\b.+\bto\b/i.test(text);
    const labels = nums.map((_, i) => temporal && i === 0 ? "Before" : temporal && i === nums.length - 1 ? "Now" : `Point ${i + 1}`);
    const first = nums[0];
    const last = nums[nums.length - 1];
    const pct = first !== 0 ? Math.round(((last - first) / Math.abs(first)) * 100) : null;
    return [
      `root = Hud(${q(title(text))}, [${temporal ? "stat, " : ""}bars])`,
      ...(temporal ? [`stat = Stat("Now", ${q(compact(last))}${pct == null ? "" : `, ${q(`${pct >= 0 ? "+" : ""}${pct}%`)}, ${q(pct >= 0 ? "up" : "down")}`})`] : []),
      `bars = Bars("Spoken numbers", [${labels.map(q).join(", ")}], [${nums.join(", ")}])`,
    ].join("\n");
  }

  if (nums.length === 1) {
    return `root = Hud(${q(title(text))}, [stat])\nstat = Stat("Said", ${q(compact(nums[0]))})`;
  }
  return `root = Hud(${q(title(text))}, [note])\nnote = Note(${q(text.slice(0, 90))}, "info")`;
}

/** Split a program into small chunks so demo mode streams like a model. */
export function chunk(program: string, size = 12): string[] {
  const out: string[] = [];
  for (let i = 0; i < program.length; i += size) out.push(program.slice(i, i + size));
  return out;
}

const STRING = '"(?:[^"\\\\]|\\\\.)*"';

/** Change only supplied, supported fields; unsupported requests ask for information. */
export function demoRefine(previous: string, ask: string): string {
  const lines = previous.trim().split("\n");
  const root = lines[0]?.match(new RegExp(`^root\\s*=\\s*Hud\\((${STRING}),\\s*\\[([^\\]]*)\\]\\)\\s*$`));
  if (!root) return 'root = Hud("Refinement needs context", [missing])\nmissing = Note("Please supply the previous card to refine.", "warn")';

  const normalized = digitWords(ask);
  const headcount = normalized.match(/\b(?:headcount|people|persons?|participants?|attendees?)\s*(?:(?:to|is|of|=|should be)\s*)?(\d+)\b/i)
    ?? normalized.match(/\b(?:for|to|make (?:it|that))\s+(\d+)\s+(?:people|persons?|participants?|attendees?)\b/i);
  if (headcount && Number(headcount[1]) > 0) {
    let changed = false;
    const split = new RegExp(`^(\\w+\\s*=\\s*Split\\(${STRING},\\s*-?\\d+(?:\\.\\d+)?,\\s*)\\d+(?:\\.\\d+)?(.*)$`);
    const next = lines.map((line) => line.replace(split, (_all, prefix, suffix) => {
      changed = true;
      return `${prefix}${Number(headcount[1])}${suffix}`;
    }));
    if (changed) return next.join("\n");
  }

  const newTitle = ask.match(/\b(?:title|rename(?:\s+(?:it|card))?)\s*(?:(?:to|as|is|=)\s*)?(.+?)\s*$/i);
  if (newTitle) {
    const value = newTitle[1].trim().replace(/^["']|["']$/g, "");
    if (value && !/^(change|update|different|new|better)$/i.test(value)) {
      lines[0] = `root = Hud(${q(value)}, [${root[2]}])`;
      return lines.join("\n");
    }
  }

  const note = ask.match(/\badd\s+(?:a\s+)?note\s*(?::|to|saying|that)?\s+(.+?)\s*$/i);
  if (note && note[1].trim()) {
    const blocks = root[2].split(",").map((s) => s.trim()).filter(Boolean);
    let id = "suppliedNote";
    while (lines.some((line) => new RegExp(`^${id}\\s*=`).test(line))) id += "Next";
    return [`root = Hud(${root[1]}, [${[...blocks, id].join(", ")}])`, ...lines.slice(1), `${id} = Note(${q(note[1].trim())}, "info")`].join("\n");
  }

  const add = ask.match(/\badd\s+(?:(?:a\s+)?(?:checklist\s+)?(?:item|task)\s*:?\s*)?(.+?)(?:\s+to\s+(?:the\s+)?checklist)?\s*$/i);
  if (add) {
    const item = add[1].trim().replace(/^["']|["']$/g, "");
    const checklist = new RegExp(`^(\\w+\\s*=\\s*Checklist\\(${STRING},\\s*)(\\[.*\\])(\\)\\s*)$`);
    let changed = false;
    const next = lines.map((line) => line.replace(checklist, (all, prefix, json, suffix) => {
      if (changed || !item || /^(?:an?\s+)?(?:items?|tasks?|checklist|owners?|budget)$/i.test(item)) return all;
      try {
        const items: unknown = JSON.parse(json);
        if (!Array.isArray(items) || !items.every((entry) => typeof entry === "string") || items.length >= 7) return all;
        changed = true;
        return `${prefix}${JSON.stringify([...items, item])}${suffix}`;
      } catch {
        return all;
      }
    }));
    if (changed) return next.join("\n");
  }

  const timerSeconds = /\b(timer|time[ -]?box|countdown|duration)\b/i.test(ask) ? duration(ask) : null;
  if (timerSeconds != null) {
    const timer = new RegExp(`^(\\w+\\s*=\\s*Timer\\(${STRING},\\s*)\\d+(?:\\.\\d+)?(\\)\\s*)$`);
    let changed = false;
    const next = lines.map((line) => line.replace(timer, (_all, prefix, suffix) => {
      changed = true;
      return `${prefix}${timerSeconds}${suffix}`;
    }));
    if (changed) return next.join("\n");
  }

  const blocks = root[2].split(",").map((s) => s.trim()).filter(Boolean);
  let id = "missing";
  while (lines.some((line) => new RegExp(`^${id}\\s*=`).test(line))) id += "Info";
  const missing = /\b(budget|cost|price)\b/i.test(ask) ? "Please supply the budget amount and currency."
    : /\bowners?\b/i.test(ask) ? "Please supply an owner for each item."
    : "Please supply the missing details or a supported edit (title, headcount, checklist item, timer duration).";
  return [
    `root = Hud(${root[1]}, [${[...blocks, id].join(", ")}])`,
    ...lines.slice(1),
    `${id} = Note(${q(missing)}, "warn")`,
  ].join("\n");
}
