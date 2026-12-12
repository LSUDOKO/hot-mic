import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { systemPrompt, modelId, DEFAULT_MODEL } = await import("@/lib/gateway");

describe("Gateway system prompt", () => {
  it("ships the whole HUD library to Gateway as an openui:config block", () => {
    expect(systemPrompt).toContain("openui:config");
    const config = JSON.parse(systemPrompt.slice(systemPrompt.indexOf("{")));
    const lib = config.chatLibrary;
    expect(lib.root).toBe("Hud");
    expect(Object.keys(lib.schema.properties).sort()).toEqual(
      ["Bars", "Checklist", "Hud", "HudButton", "Note", "Poll", "Split", "Stat", "Step", "Timeline"],
    );
    expect(Object.keys(lib.actions)).toContain("LogDecision");
  });

  it("carries the live-call preamble, rules and examples", () => {
    const config = JSON.parse(systemPrompt.slice(systemPrompt.indexOf("{")));
    const opts = config.systemPromptOptions;
    expect(opts.preamble).toMatch(/^You are Hot Mic/);
    expect(opts.additionalRules.length).toBeGreaterThanOrEqual(5);
    expect(opts.examples).toHaveLength(3);
  });

  it("only accepts provider/model ids for HOTMIC_MODEL", () => {
    vi.stubEnv("HOTMIC_MODEL", "gemini");
    expect(modelId()).toBe(DEFAULT_MODEL);
    vi.stubEnv("HOTMIC_MODEL", "openai/gpt-5.5-mini");
    expect(modelId()).toBe("openai/gpt-5.5-mini");
    vi.unstubAllEnvs();
  });
});
