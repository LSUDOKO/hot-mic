import { describe, expect, it } from "vitest";
import { createParser, type LibrarySpec } from "@openuidev/lang-core";
import spec from "@/generated/hud.spec.json";
import { promptOptions } from "@/lib/hud/prompt-options";

const parser = () => createParser((spec as unknown as LibrarySpec).schema!, spec.root);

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
      ["Bars", "Checklist", "HudButton", "Hud", "Note", "Poll", "Split", "Step", "Stat", "Timeline"].sort(),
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

  it("reports unknown components instead of crashing", () => {
    const r = clean(`root = Hud("x", [a])\na = Hologram("nope")`);
    expect(r.errors.map((e) => e.code)).toContain("unknown-component");
  });

  it("accepts a custom LogDecision action on a HudButton", () => {
    const r = clean(`root = Hud("Decision", [b])\nb = HudButton("Lock Goa", @LogDecision("Offsite in Goa"))`);
    expect(r.errors).toEqual([]);
  });
});
