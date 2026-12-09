/**
 * Chat model selection. Works with an OpenAI key, a Gemini key, or neither (mock).
 *
 *   AI_PROVIDER=openai|google|mock   explicit choice (optional)
 *   OPENAI_API_KEY                   → openai
 *   GOOGLE_GENERATIVE_AI_API_KEY / GEMINI_API_KEY → google
 *   both keys, no AI_PROVIDER        → google (cheapest)
 *   no key                           → deterministic mock model
 *   AI_MODEL                         overrides the default model id
 *
 * Keys are never logged or returned.
 */
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import type { LanguageModelV4 } from "@ai-sdk/provider";

import { createMockChatModel } from "./mock";

export type AiProvider = "openai" | "google" | "mock";

/** Default (cheap, tool-calling capable) model per provider. Change here. */
export const DEFAULT_AI_MODELS: Record<AiProvider, string> = {
  google: "gemini-2.5-flash",
  openai: "gpt-5.4-mini",
  mock: "mock-chat",
};

export interface AiStatus {
  provider: AiProvider;
  model: string;
  /** false when running on the mock model (no key) — show "AI not configured" in the UI. */
  configured: boolean;
}

interface ResolvedAiConfig extends AiStatus {
  apiKey?: string;
}

type Env = Record<string, string | undefined>;

function clean(value: string | undefined): string | undefined {
  const v = value?.trim();
  return v ? v : undefined;
}

/** Pure env → provider/model resolution (exported for tests). */
export function resolveAiConfig(env: Env = process.env): ResolvedAiConfig {
  const openaiKey = clean(env.OPENAI_API_KEY);
  const googleKey = clean(env.GOOGLE_GENERATIVE_AI_API_KEY) ?? clean(env.GEMINI_API_KEY);
  const explicit = clean(env.AI_PROVIDER)?.toLowerCase();

  let provider: AiProvider;
  if (explicit === "openai" || explicit === "google" || explicit === "mock") {
    provider = explicit;
  } else if (explicit === "gemini") {
    provider = "google";
  } else if (googleKey) {
    provider = "google";
  } else if (openaiKey) {
    provider = "openai";
  } else {
    provider = "mock";
  }

  const apiKey = provider === "openai" ? openaiKey : provider === "google" ? googleKey : undefined;
  if (provider !== "mock" && !apiKey) {
    // Explicit provider without its key → mock, reported as not configured.
    return { provider: "mock", model: DEFAULT_AI_MODELS.mock, configured: false };
  }

  const model = provider === "mock" ? DEFAULT_AI_MODELS.mock : clean(env.AI_MODEL) ?? DEFAULT_AI_MODELS[provider];
  return { provider, model, configured: provider !== "mock", apiKey };
}

let testModel: LanguageModelV4 | null = null;
let cached: { key: string; model: LanguageModelV4 } | null = null;

/** Which provider/model is in use. Never includes the key. */
export function getAiStatus(): AiStatus {
  if (testModel) return { provider: "mock", model: testModel.modelId, configured: true };
  const { provider, model, configured } = resolveAiConfig();
  return { provider, model, configured };
}

/** The language model for chat / agent calls (`generateText({ model: getChatModel(), ... })`). */
export function getChatModel(): LanguageModelV4 {
  if (testModel) return testModel;
  const config = resolveAiConfig();
  const key = `${config.provider}:${config.model}:${config.apiKey ? config.apiKey.length : 0}:${config.apiKey?.slice(-4) ?? ""}`;
  if (cached?.key === key) return cached.model;

  let model: LanguageModelV4;
  if (config.provider === "openai") {
    model = createOpenAI({ apiKey: config.apiKey })(config.model);
  } else if (config.provider === "google") {
    model = createGoogleGenerativeAI({ apiKey: config.apiKey })(config.model);
  } else {
    model = createMockChatModel();
  }
  cached = { key, model };
  return model;
}

/**
 * Test hook: force a model (e.g. `new MockLanguageModelV4({...})` from `ai/test` with scripted
 * tool calls). Pass null to restore normal selection. Not available in production.
 */
export function setChatModelForTests(model: LanguageModelV4 | null): void {
  if (process.env.NODE_ENV === "production") throw new Error("setChatModelForTests is not available in production");
  testModel = model;
}
