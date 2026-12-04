import { FunctionCallingConfigMode, type Models } from "@google/genai";
import type { LanguageModel, StructuredRequest, StructuredResponse } from "../../domain/ports/language-model.js";

export class GeminiLanguageModel implements LanguageModel {
  constructor(
    private readonly models: Pick<Models, "generateContent">,
    private readonly modelId: string,
  ) {}

  async generateStructured(request: StructuredRequest): Promise<StructuredResponse> {
    const response = await this.models.generateContent({
      model: this.modelId,
      contents: request.prompt,
      config: {
        systemInstruction: request.system,
        tools: [
          {
            functionDeclarations: [
              {
                name: request.tool.name,
                description: request.tool.description,
                parametersJsonSchema: request.tool.inputSchema,
              },
            ],
          },
        ],
        // Forces the model to answer through the tool instead of free text.
        toolConfig: {
          functionCallingConfig: { mode: FunctionCallingConfigMode.ANY, allowedFunctionNames: [request.tool.name] },
        },
        temperature: 0,
        // Thinking models spend part of this budget before answering.
        maxOutputTokens: 4000,
      },
    });

    const usage = response.usageMetadata;
    return {
      output: response.functionCalls?.find((call) => call.name === request.tool.name)?.args ?? null,
      usage: {
        inputTokens: usage?.promptTokenCount ?? 0,
        outputTokens: (usage?.candidatesTokenCount ?? 0) + (usage?.thoughtsTokenCount ?? 0),
      },
    };
  }
}
