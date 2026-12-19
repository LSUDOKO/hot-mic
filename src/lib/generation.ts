import { createParser, type LibrarySpec } from "@openuidev/lang-core";
import spec from "@/generated/hud.spec.json";
import type { InteractionState } from "@/lib/cards";

export function parseProgram(program: string) {
  return createParser((spec as unknown as LibrarySpec).schema!, spec.root).parse(program);
}

export function validateProgram(program: string): string | null {
  const result = parseProgram(program);
  if (!result.root) return "No renderable OpenUI card was returned.";
  if (result.meta.incomplete || result.meta.unresolved.length) return "The OpenUI program ended before the card was complete.";
  if (result.meta.errors.length) return result.meta.errors.map((e) => e.message).join(" · ");
  if (result.queryStatements.length || result.mutationStatements.length) return "This card requires unsupported external tools.";
  return null;
}

type Field = { key: string; type: string; props: Record<string, unknown> };
function fields(program: string): Field[] {
  const out: Field[] = [];
  const visit = (value: unknown) => {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) { value.forEach(visit); return; }
    const node = value as Record<string, unknown>;
    if (node.type === "element") {
      const props = node.props as Record<string, unknown>;
      const type = String(node.typeName);
      if (type === "Poll") {
        out.push({ key: `poll:${props.name}`, type, props });
        out.push({ key: `poll-lock:${props.name}`, type, props });
      }
      if (type === "Checklist") out.push({ key: `check:${props.title}`, type, props });
      if (type === "Split") out.push({ key: `split:${props.label}`, type, props });
      if (type === "Timer") out.push({ key: `timer:${props.label}`, type, props });
      Object.values(props).forEach(visit);
    }
  };
  visit(parseProgram(program).root);
  return out;
}

export function compatibleState(previous: string, next: string, state: InteractionState): InteractionState {
  const oldFields = fields(previous);
  const newFields = fields(next);
  const migrate = (key: string, stored: unknown): unknown => {
    const old = oldFields.find((f) => f.key === key);
    const fresh = newFields.find((f) => f.key === key && f.type === old?.type);
    if (!old || !fresh) return undefined;
    const wrapped = stored !== null && typeof stored === "object" && "value" in stored;
    let value = wrapped ? (stored as { value: unknown }).value : stored;
    if (old.type === "Poll" && JSON.stringify(old.props.options) !== JSON.stringify(fresh.props.options)) return undefined;
    if (old.type === "Checklist" && Array.isArray(value)) value = value.filter((v) => (fresh.props.items as unknown[]).includes(v));
    if (old.type === "Split" && old.props.people !== fresh.props.people) return undefined;
    if (old.type === "Timer" && old.props.seconds !== fresh.props.seconds) return undefined;
    return wrapped ? { ...(stored as Record<string, unknown>), value } : value;
  };
  const result: InteractionState = {};
  for (const [key, stored] of Object.entries(state)) {
    if (key.startsWith("$")) {
      const before = parseProgram(previous).stateDeclarations;
      const after = parseProgram(next).stateDeclarations;
      if (Object.hasOwn(after, key) && JSON.stringify(before[key]) === JSON.stringify(after[key])) result[key] = stored;
      continue;
    }
    const value = migrate(key, stored);
    if (value !== undefined) result[key] = value;
    else if (stored && typeof stored === "object" && !Array.isArray(stored) && !("value" in stored)) {
      const group: Record<string, unknown> = {};
      for (const [field, v] of Object.entries(stored)) {
        const mapped = migrate(field, v);
        if (mapped !== undefined) group[field] = mapped;
      }
      if (Object.keys(group).length) result[key] = group;
    }
  }
  return result;
}
