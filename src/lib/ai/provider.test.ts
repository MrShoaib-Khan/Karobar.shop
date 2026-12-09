import { generateText } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { afterEach, describe, expect, it } from "vitest";

import { mockReplyText } from "./mock";
import { DEFAULT_AI_MODELS, getAiStatus, getChatModel, resolveAiConfig, setChatModelForTests } from "./provider";

describe("resolveAiConfig", () => {
  it("uses the mock model with no keys", () => {
    expect(resolveAiConfig({})).toEqual({ provider: "mock", model: "mock-chat", configured: false, apiKey: undefined });
  });

  it("auto-detects OpenAI", () => {
    expect(resolveAiConfig({ OPENAI_API_KEY: "sk-test" })).toMatchObject({ provider: "openai", model: DEFAULT_AI_MODELS.openai, configured: true });
  });

  it("auto-detects Gemini via either env name", () => {
    expect(resolveAiConfig({ GOOGLE_GENERATIVE_AI_API_KEY: "g" })).toMatchObject({ provider: "google", model: "gemini-2.5-flash", configured: true });
    expect(resolveAiConfig({ GEMINI_API_KEY: "g" })).toMatchObject({ provider: "google", apiKey: "g" });
  });

  it("prefers Google when both keys are set", () => {
    expect(resolveAiConfig({ OPENAI_API_KEY: "o", GEMINI_API_KEY: "g" }).provider).toBe("google");
  });

  it("honours AI_PROVIDER and AI_MODEL", () => {
    expect(resolveAiConfig({ AI_PROVIDER: "openai", OPENAI_API_KEY: "o", GEMINI_API_KEY: "g" })).toMatchObject({ provider: "openai", apiKey: "o" });
    expect(resolveAiConfig({ AI_PROVIDER: "Gemini", GEMINI_API_KEY: "g", AI_MODEL: "gemini-2.5-flash-lite" })).toMatchObject({ provider: "google", model: "gemini-2.5-flash-lite" });
    expect(resolveAiConfig({ AI_PROVIDER: "mock", OPENAI_API_KEY: "o" })).toMatchObject({ provider: "mock", configured: false });
  });

  it("falls back to mock when the chosen provider has no key", () => {
    expect(resolveAiConfig({ AI_PROVIDER: "openai", GEMINI_API_KEY: "g" })).toMatchObject({ provider: "mock", configured: false });
  });
});

describe("getChatModel", () => {
  afterEach(() => setChatModelForTests(null));

  it("returns a working deterministic mock without keys", async () => {
    const model = getChatModel();
    expect(model.provider).toBe("mock");
    expect(getAiStatus()).toEqual({ provider: "mock", model: "mock-chat", configured: false });
    const { text } = await generateText({ model, prompt: "mera order kahan hai?" });
    expect(text).toBe(mockReplyText("mera order kahan hai?"));
  });

  it("accepts an injected test model with scripted tool calls", async () => {
    const scripted = new MockLanguageModelV4({
      doGenerate: {
        content: [{ type: "text", text: "scripted" }],
        finishReason: { unified: "stop", raw: "stop" },
        usage: { inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 1, text: 1, reasoning: 0 } },
        warnings: [],
      },
    });
    setChatModelForTests(scripted);
    expect(getChatModel()).toBe(scripted);
    const { text } = await generateText({ model: getChatModel(), prompt: "hi" });
    expect(text).toBe("scripted");
  });
});
