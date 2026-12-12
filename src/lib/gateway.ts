import "server-only";

import OpenAI from "openai";
import { generateSystemPrompt, type LibrarySpec } from "@openuidev/lang-core";
import spec from "@/generated/hud.spec.json";
import { promptOptions } from "@/lib/hud/prompt-options";

export const GATEWAY_BASE_URL = "https://api.thesys.dev/v1";
export const DEFAULT_MODEL = "google/gemini-3.6-flash-free";

/** Built once: a stable prefix keeps Gateway prompt caching effective. */
export const systemPrompt = generateSystemPrompt({
  cloud: true,
  library: spec as unknown as LibrarySpec,
  promptOptions,
});

let client: OpenAI | null = null;

/** OpenUI Gateway client. THESYS_API_KEY never leaves the server. */
export function gateway(): OpenAI | null {
  if (!process.env.THESYS_API_KEY) return null;
  client ??= new OpenAI({ apiKey: process.env.THESYS_API_KEY, baseURL: GATEWAY_BASE_URL });
  return client;
}

export function modelId(): string {
  const m = process.env.HOTMIC_MODEL?.trim();
  return m && m.includes("/") ? m : DEFAULT_MODEL;
}

export function demoMode(): boolean {
  return process.env.HOTMIC_DEMO === "1";
}
