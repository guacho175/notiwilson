import type { AdminClient } from "./supabase.ts";
import {
  configuredGeminiModels,
  geminiCircuitAvailable,
  geminiSlots,
  recordGeminiFailure,
  recordGeminiSuccess,
  supportsSamplingParameters,
  type GeminiAttempt,
} from "./gemini.ts";

export type GroundedSource = {
  url: string;
  title: string;
};

export type NativeGeminiResult = {
  text: string;
  model: string;
  keySlot: string;
  attempts: GeminiAttempt[];
  sources: GroundedSource[];
  searchQueries: string[];
};

type NativePart = { text: string } | { inline_data: { mime_type: string; data: string } };

function responseText(payload: Record<string, unknown>): string {
  const candidates = Array.isArray(payload.candidates) ? payload.candidates : [];
  const candidate = (candidates[0] || {}) as Record<string, unknown>;
  const content = (candidate.content || {}) as Record<string, unknown>;
  const parts = Array.isArray(content.parts) ? content.parts : [];
  return parts
    .map((part) => String((part as Record<string, unknown>).text || ""))
    .join("\n")
    .trim();
}

function grounding(payload: Record<string, unknown>) {
  const candidates = Array.isArray(payload.candidates) ? payload.candidates : [];
  const candidate = (candidates[0] || {}) as Record<string, unknown>;
  const metadata = (candidate.groundingMetadata || {}) as Record<string, unknown>;
  const chunks = Array.isArray(metadata.groundingChunks) ? metadata.groundingChunks : [];
  const sourceMap = new Map<string, GroundedSource>();
  for (const chunk of chunks) {
    const web = ((chunk as Record<string, unknown>).web || {}) as Record<string, unknown>;
    const url = String(web.uri || "").trim();
    if (!/^https?:\/\//i.test(url)) continue;
    sourceMap.set(url, {
      url,
      title: String(web.title || url)
        .trim()
        .slice(0, 300),
    });
  }
  const searchQueries = Array.isArray(metadata.webSearchQueries)
    ? metadata.webSearchQueries.map((value) => String(value).slice(0, 300))
    : [];
  return { sources: [...sourceMap.values()], searchQueries };
}

async function callNative(input: {
  supabase: AdminClient;
  parts: NativePart[];
  useGoogleSearch?: boolean;
  capability?: "search" | "vision" | "text";
  maxAttempts?: number;
  timeoutMs?: number;
  maxOutputTokens?: number;
  temperature?: number;
}): Promise<NativeGeminiResult> {
  const slots = geminiSlots();
  if (slots.length === 0) throw new Error("Google Gemini is not configured");
  const attempts: GeminiAttempt[] = [];
  const errors: string[] = [];
  const maxAttempts = Math.max(1, input.maxAttempts ?? 8);

  for (const model of configuredGeminiModels()) {
    for (const slot of slots) {
      if (attempts.filter((attempt) => attempt.status !== "skipped").length >= maxAttempts) {
        const failure = new Error(
          `Gemini attempt limit reached: ${errors.join(" | ")}`,
        ) as Error & {
          attempts?: GeminiAttempt[];
        };
        failure.attempts = attempts;
        throw failure;
      }
      const capability = input.capability || (input.useGoogleSearch ? "search" : "text");
      const provider = `google-${capability}-${slot.name}/${model}`;
      if (!(await geminiCircuitAvailable(input.supabase, provider))) {
        attempts.push({
          model,
          keySlot: slot.name,
          status: "skipped",
          error: "circuit open",
          durationMs: 0,
        });
        continue;
      }

      const startedAt = Date.now();
      try {
        const response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
          {
            method: "POST",
            headers: {
              "x-goog-api-key": slot.key,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              contents: [{ role: "user", parts: input.parts }],
              ...(input.useGoogleSearch ? { tools: [{ google_search: {} }] } : {}),
              generationConfig: {
                ...(supportsSamplingParameters(model)
                  ? { temperature: input.temperature ?? 0.15 }
                  : {}),
                maxOutputTokens: input.maxOutputTokens ?? 3000,
              },
            }),
            signal: AbortSignal.timeout(input.timeoutMs ?? 45_000),
          },
        );

        if (!response.ok) {
          const detail = (await response.text()).slice(0, 240);
          await recordGeminiFailure(
            input.supabase,
            provider,
            response.status,
            detail || "HTTP error",
          );
          const attempt: GeminiAttempt = {
            model,
            keySlot: slot.name,
            status: "failed",
            httpStatus: response.status,
            error: `HTTP ${response.status}`,
            durationMs: Date.now() - startedAt,
          };
          attempts.push(attempt);
          errors.push(`${provider}: HTTP ${response.status}`);
          continue;
        }

        const payload = (await response.json()) as Record<string, unknown>;
        const text = responseText(payload);
        if (!text) {
          const attempt: GeminiAttempt = {
            model,
            keySlot: slot.name,
            status: "failed",
            error: "empty model response",
            durationMs: Date.now() - startedAt,
          };
          attempts.push(attempt);
          errors.push(`${provider}: empty model response`);
          continue;
        }

        await recordGeminiSuccess(input.supabase, provider);
        attempts.push({
          model,
          keySlot: slot.name,
          status: "success",
          httpStatus: 200,
          durationMs: Date.now() - startedAt,
        });
        return { text, model, keySlot: slot.name, attempts, ...grounding(payload) };
      } catch (error) {
        const message =
          error instanceof Error ? error.message.slice(0, 180) : String(error).slice(0, 180);
        await recordGeminiFailure(input.supabase, provider, 500, message);
        attempts.push({
          model,
          keySlot: slot.name,
          status: "failed",
          error: message,
          durationMs: Date.now() - startedAt,
        });
        errors.push(`${provider}: ${message}`);
      }
    }
  }
  const failure = new Error(errors.join(" | ")) as Error & { attempts?: GeminiAttempt[] };
  failure.attempts = attempts;
  throw failure;
}

export async function researchWithGemini(input: {
  supabase: AdminClient;
  prompt: string;
  maxAttempts?: number;
}): Promise<NativeGeminiResult> {
  return await callNative({
    supabase: input.supabase,
    parts: [{ text: input.prompt }],
    useGoogleSearch: true,
    capability: "search",
    maxAttempts: input.maxAttempts,
    maxOutputTokens: 3500,
    temperature: 0.1,
  });
}

export async function analyzeImageWithGemini(input: {
  supabase: AdminClient;
  prompt: string;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  base64: string;
  maxAttempts?: number;
}): Promise<NativeGeminiResult> {
  return await callNative({
    supabase: input.supabase,
    parts: [
      { text: input.prompt },
      { inline_data: { mime_type: input.mimeType, data: input.base64 } },
    ],
    capability: "vision",
    maxAttempts: input.maxAttempts,
    maxOutputTokens: 1200,
    temperature: 0.1,
  });
}

export async function synthesizeWithGemini(input: {
  supabase: AdminClient;
  prompt: string;
  maxAttempts?: number;
}): Promise<NativeGeminiResult> {
  return await callNative({
    supabase: input.supabase,
    parts: [{ text: input.prompt }],
    capability: "text",
    maxAttempts: input.maxAttempts,
    maxOutputTokens: 3000,
    temperature: 0.1,
  });
}
