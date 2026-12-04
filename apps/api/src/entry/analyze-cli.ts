// Composition root for the local script: the only place that knows which
// adapter backs each port. Usage: pnpm analyze <job.txt> <resume.txt>
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { BedrockRuntimeClient } from "@aws-sdk/client-bedrock-runtime";
import { GoogleGenAI } from "@google/genai";
import { BedrockLanguageModel } from "../adapters/aws/bedrock-language-model.js";
import { GeminiLanguageModel } from "../adapters/google/gemini-language-model.js";
import { analyzeJob } from "../application/analyze-job.js";
import type { LanguageModel } from "../domain/ports/language-model.js";

const USAGE = `Usage:
  GEMINI_API_KEY=<key> GEMINI_MODEL_ID=<model id> pnpm analyze <job.txt> <resume.txt>
  LLM_PROVIDER=bedrock BEDROCK_MODEL_ID=<model or inference profile id> pnpm analyze <job.txt> <resume.txt>`;

function fail(message: string): never {
  console.error(`${message}\n\n${USAGE}`);
  process.exit(1);
}

function languageModelFromEnv(): LanguageModel {
  const provider = process.env.LLM_PROVIDER ?? "gemini";
  if (provider === "gemini") {
    const apiKey = process.env.GEMINI_API_KEY;
    const modelId = process.env.GEMINI_MODEL_ID;
    if (!apiKey || !modelId) fail("GEMINI_API_KEY and GEMINI_MODEL_ID are required.");
    // Retries 429 and 5xx with exponential backoff; same budget as the Bedrock client (ADR-004).
    const ai = new GoogleGenAI({ apiKey, httpOptions: { retryOptions: { attempts: 3 } } });
    return new GeminiLanguageModel(ai.models, modelId);
  }
  if (provider === "bedrock") {
    const modelId = process.env.BEDROCK_MODEL_ID;
    if (!modelId) fail("BEDROCK_MODEL_ID is required.");
    // No keys in code: the SDK finds credentials through its default chain (AWS_PROFILE, aws login session).
    const client = new BedrockRuntimeClient({ region: process.env.AWS_REGION ?? "us-east-2", maxAttempts: 3 });
    return new BedrockLanguageModel(client, modelId);
  }
  return fail(`Unknown LLM_PROVIDER "${provider}".`);
}

const [jobPath, resumePath] = process.argv.slice(2);
if (!jobPath || !resumePath) fail("Missing the job post or the resume file.");
const model = languageModelFromEnv();

// pnpm runs the script inside apps/api; INIT_CWD is where the user typed the command.
const fromUserDir = (path: string) => resolve(process.env.INIT_CWD ?? process.cwd(), path);
const [jobText, resumeText] = await Promise.all([
  readFile(fromUserDir(jobPath), "utf8"),
  readFile(fromUserDir(resumePath), "utf8"),
]);

try {
  const result = await analyzeJob(model, { jobText, resumeText });
  console.log(JSON.stringify(result, null, 2));
  if (result.status === "ERROR") process.exit(2);
} catch (error) {
  // Infrastructure errors (permissions, quota, throttling after the SDK retries) end here.
  console.error(error instanceof Error ? `${error.name}: ${error.message}` : error);
  process.exit(3);
}
