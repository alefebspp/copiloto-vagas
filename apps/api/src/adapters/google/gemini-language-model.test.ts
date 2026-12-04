import { GenerateContentResponse, GenerateContentResponseUsageMetadata, type Models } from "@google/genai";
import { describe, expect, it, vi } from "vitest";
import { GeminiLanguageModel } from "./gemini-language-model.js";

const request = {
  system: "system prompt",
  prompt: "user prompt",
  tool: { name: "record_analysis", description: "Records it.", inputSchema: { type: "object" } },
};

function fakeModels(fields: Partial<GenerateContentResponse>) {
  const generateContent = vi
    .fn<Models["generateContent"]>()
    .mockResolvedValue(Object.assign(new GenerateContentResponse(), fields));
  return { models: { generateContent } satisfies Pick<Models, "generateContent">, generateContent };
}

describe("GeminiLanguageModel", () => {
  it("forces the tool, sends the model id and returns the call arguments with token usage", async () => {
    const { models, generateContent } = fakeModels({
      candidates: [{ content: { role: "model", parts: [{ functionCall: { name: "record_analysis", args: { ok: true } } }] } }],
      usageMetadata: Object.assign(new GenerateContentResponseUsageMetadata(), {
        promptTokenCount: 1200,
        candidatesTokenCount: 300,
        thoughtsTokenCount: 50,
      }),
    });

    const response = await new GeminiLanguageModel(models, "gemini-model").generateStructured(request);

    expect(response).toEqual({ output: { ok: true }, usage: { inputTokens: 1200, outputTokens: 350 } });
    const sent = generateContent.mock.calls[0]?.[0];
    expect(sent?.model).toBe("gemini-model");
    expect(sent?.config?.systemInstruction).toBe("system prompt");
    expect(sent?.config?.toolConfig?.functionCallingConfig).toEqual({ mode: "ANY", allowedFunctionNames: ["record_analysis"] });
  });

  it("returns a null output when the model answers with text instead of the tool", async () => {
    const { models } = fakeModels({ candidates: [{ content: { role: "model", parts: [{ text: "Sure!" }] } }] });

    expect(await new GeminiLanguageModel(models, "gemini-model").generateStructured(request)).toEqual({
      output: null,
      usage: { inputTokens: 0, outputTokens: 0 },
    });
  });
});
