import type { LanguageModelV4, LanguageModelV4CallOptions, LanguageModelV4Usage } from "@ai-sdk/provider";

const usage: LanguageModelV4Usage = {
  inputTokens: { total: 0, noCache: 0, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 0, text: 0, reasoning: 0 },
};

function lastUserText(options: LanguageModelV4CallOptions): string {
  for (let i = options.prompt.length - 1; i >= 0; i--) {
    const message = options.prompt[i];
    if (message.role !== "user") continue;
    return message.content
      .map((part) => (part.type === "text" ? part.text : ""))
      .join(" ")
      .trim();
  }
  return "";
}

/** The text the default mock model replies with (deterministic). */
export function mockReplyText(userText: string): string {
  return userText
    ? `[Demo mode — AI is not configured] You said: "${userText.slice(0, 200)}". A team member will reply soon.`
    : "[Demo mode — AI is not configured] Hello! A team member will reply soon.";
}

/**
 * Deterministic model used when no AI key is configured. It never calls tools;
 * tests that need scripted tool calls should inject `MockLanguageModelV4` from `ai/test`
 * via `setChatModelForTests()`.
 */
export function createMockChatModel(modelId = "mock-chat"): LanguageModelV4 {
  return {
    specificationVersion: "v4",
    provider: "mock",
    modelId,
    supportedUrls: {},
    async doGenerate(options) {
      return {
        content: [{ type: "text", text: mockReplyText(lastUserText(options)) }],
        finishReason: { unified: "stop", raw: "stop" },
        usage,
        warnings: [],
      };
    },
    async doStream(options) {
      const text = mockReplyText(lastUserText(options));
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue({ type: "stream-start", warnings: [] });
          controller.enqueue({ type: "text-start", id: "t1" });
          controller.enqueue({ type: "text-delta", id: "t1", delta: text });
          controller.enqueue({ type: "text-end", id: "t1" });
          controller.enqueue({ type: "finish", usage, finishReason: { unified: "stop", raw: "stop" } });
          controller.close();
        },
      });
      return { stream };
    },
  };
}
