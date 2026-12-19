import { describe, expect, it } from "vitest";
import { createParser } from "@openuidev/lang-core";
import { library } from "@/lib/hud/library";

const spec = library.toSpec();
import { promptOptions } from "@/lib/hud/prompt-options";

const parser = () => createParser(library.toJSONSchema(), spec.root);

function clean(program: string) {
  const r = parser().parse(program);
  return {
    root: r.root,
    errors: r.meta.errors,
    unresolved: r.meta.unresolved,
    orphaned: r.meta.orphaned,
    incomplete: r.meta.incomplete,
  };
}

describe("HUD library spec", () => {
  it("has Hud as root and exposes every HUD component", () => {
    expect(spec.root).toBe("Hud");
    expect(Object.keys(spec.components).sort()).toEqual(
      ["Bars", "Checklist", "HudButton", "Hud", "Note", "Poll", "Split", "Step", "Stat", "Timeline", "Timer"].sort(),
    );
  });

  it("declares the LogDecision custom action", () => {
    expect(Object.keys((spec as { actions?: object }).actions ?? {})).toContain("LogDecision");
  });

  it.each(promptOptions.examples!.map((e, i) => [i, e]))("prompt example %i parses cleanly", (_i, program) => {
    const r = clean(program as string);
    expect(r.root).not.toBeNull();
    expect(r.errors).toEqual([]);
    expect(r.unresolved).toEqual([]);
    expect(r.orphaned).toEqual([]);
    expect(r.incomplete).toBe(false);
  });

  it("registers Timer in blocks and the plans group", () => {
    expect(clean('root = Hud("Timebox", [timer])\ntimer = Timer("Discussion", 300)').errors).toEqual([]);
    expect(library.componentGroups?.find((group) => group.name === "Choices and plans")?.components).toContain("Timer");
    const timer = library.components.Timer.props;
    expect(timer.safeParse({ label: "Round", seconds: 0.5 }).success).toBe(true);
    expect(timer.safeParse({ label: "Round", seconds: 86400 }).success).toBe(true);
    for (const seconds of [0, -1, 86401, Infinity, NaN]) {
      expect(timer.safeParse({ label: "Round", seconds }).success).toBe(false);
    }
  });

  it("requires explicit duration and local host tally in prompt rules", () => {
    const rules = promptOptions.additionalRules!.join(" ");
    expect(rules).toContain("duration was explicitly said");
    expect(rules).toContain("Never guess a duration");
    expect(rules).toContain("host-operated LOCAL tally");
    expect(rules).toContain("never add a HudButton to a card that has a Poll");
  });

  it("reports unknown components instead of crashing", () => {
    const r = clean(`root = Hud("x", [a])\na = Hologram("nope")`);
    expect(r.errors.map((e) => e.code)).toContain("unknown-component");
  });

  it("accepts a custom LogDecision action on a HudButton", () => {
    const r = clean(`root = Hud("Decision", [b])\nb = HudButton("Lock Goa", @LogDecision("Offsite in Goa"))`);
    expect(r.errors).toEqual([]);
  });
});
