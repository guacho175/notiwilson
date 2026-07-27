import type { AdminClient } from "./supabase.ts";

export type GeminiTool = {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
};

type GeminiMessage = {
  role: "system" | "user";
  content: string;
};

export type GeminiSlot = {
  name: string;
  key: string;
};

export type GeminiAttempt = {
  model: string;
  keySlot: string;
  status: "success" | "failed" | "skipped";
  httpStatus?: number;
  error?: string;
  durationMs: number;
};

const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
const DEFAULT_MODELS = [
  "gemini-3.1-flash-lite",
  "gemini-3.5-flash-lite",
  "gemini-3.6-flash",
  "gemini-3.5-flash",
  "gemini-3-flash-preview",
  "gemini-2.5-flash-lite",
  "gemini-2.5-flash",
];
const CIRCUIT_COOLDOWN_MS = 15 * 60 * 1000;

// Gemini 3.6 Flash y 3.5 Flash-Lite ignoran estos parametros actualmente y
// Google anuncia que los rechazara con HTTP 400 en versiones futuras.
export function supportsSamplingParameters(model: string): boolean {
  return model !== "gemini-3.6-flash" && model !== "gemini-3.5-flash-lite";
}

export function geminiSlots(): GeminiSlot[] {
  const configured: GeminiSlot[] = [
    {
      name: "primary",
      key: Deno.env.get("GOOGLE_GENERATIVE_AI_KEY") || "",
    },
    {
      name: "backup",
      key: Deno.env.get("GOOGLE_GENERATIVE_AI_KEY_BACKUP") || "",
    },
  ];
  for (let index = 3; index <= 8; index += 1) {
    configured.push({
      name: `project-${index}`,
      key: Deno.env.get(`GOOGLE_GENERATIVE_AI_KEY_${index}`) || "",
    });
  }
  return configured.filter((slot) => Boolean(slot.key));
}

export function configuredGeminiModels(): string[] {
  const value = Deno.env.get("GOOGLE_GENERATIVE_AI_MODELS") || "";
  const models = value
    .split(",")
    .map((model) => model.trim())
    .filter(Boolean);
  return models.length > 0 ? models : DEFAULT_MODELS;
}

export async function geminiCircuitAvailable(
  supabase: AdminClient,
  provider: string,
): Promise<boolean> {
  const { data } = await supabase
    .from("circuit_breaker_status")
    .select("state,probe_after")
    .eq("provider", provider)
    .maybeSingle();
  if (!data || data.state !== "open") return true;
  return Boolean(data.probe_after && Date.now() >= new Date(data.probe_after).getTime());
}

export async function recordGeminiFailure(
  supabase: AdminClient,
  provider: string,
  status: number,
  summary: string,
) {
  const probeAfter = new Date(Date.now() + CIRCUIT_COOLDOWN_MS).toISOString();
  await supabase.from("circuit_breaker_status").upsert({
    provider,
    state: "open",
    opened_at: new Date().toISOString(),
    open_until: probeAfter,
    probe_after: probeAfter,
    last_error_code: status,
    last_error_summary: summary.slice(0, 200),
  });
}

export async function recordGeminiSuccess(supabase: AdminClient, provider: string) {
  await supabase.from("circuit_breaker_status").upsert({
    provider,
    state: "closed",
    last_success_at: new Date().toISOString(),
    open_until: null,
    probe_after: null,
    last_error_code: null,
    last_error_summary: null,
  });
}

export async function callGeminiTool(input: {
  supabase: AdminClient;
  messages: GeminiMessage[];
  tool: GeminiTool;
  models?: string[];
  timeoutMs?: number;
  temperature?: number;
  maxTokens?: number;
  maxAttempts?: number;
  onAttempt?: (attempt: GeminiAttempt) => void | Promise<void>;
}): Promise<{
  parsed: unknown;
  model: string;
  tag: string;
  keySlot: string;
  attempts: GeminiAttempt[];
}> {
  const configuredSlots = geminiSlots();
  if (configuredSlots.length === 0) {
    throw new Error("GOOGLE_GENERATIVE_AI_KEY is not configured");
  }

  const errors: string[] = [];
  const attempts: GeminiAttempt[] = [];
  const maxAttempts = Math.max(1, input.maxAttempts ?? Number.POSITIVE_INFINITY);
  for (const model of input.models || configuredGeminiModels()) {
    for (const slot of configuredSlots) {
      if (attempts.filter((attempt) => attempt.status !== "skipped").length >= maxAttempts) {
        throw new Error(`Gemini attempt limit reached: ${errors.join(" | ")}`);
      }
      // Las cuotas de Gemini son por proyecto y modelo. Un 429 en un modelo
      // no debe bloquear los demás modelos disponibles para la misma clave.
      const provider = `google-${slot.name}/${model}`;
      const tag = provider;
      if (!(await geminiCircuitAvailable(input.supabase, provider))) {
        errors.push(`${tag}: circuit open`);
        const attempt: GeminiAttempt = {
          model,
          keySlot: slot.name,
          status: "skipped",
          error: "circuit open",
          durationMs: 0,
        };
        attempts.push(attempt);
        await input.onAttempt?.(attempt);
        continue;
      }

      const startedAt = Date.now();
      try {
        const response = await fetch(ENDPOINT, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${slot.key}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model,
            messages: input.messages,
            ...(supportsSamplingParameters(model) ? { temperature: input.temperature ?? 0.2 } : {}),
            max_tokens: input.maxTokens ?? 2048,
            reasoning_effort: "low",
            tools: [{ type: "function", function: input.tool }],
            tool_choice: { type: "function", function: { name: input.tool.name } },
          }),
          signal: AbortSignal.timeout(input.timeoutMs ?? 45_000),
        });

        if (!response.ok) {
          const detail = (await response.text()).slice(0, 240);
          await recordGeminiFailure(
            input.supabase,
            provider,
            response.status,
            detail || "HTTP error",
          );
          errors.push(`${tag}: HTTP ${response.status}`);
          const attempt: GeminiAttempt = {
            model,
            keySlot: slot.name,
            status: "failed",
            httpStatus: response.status,
            error: `HTTP ${response.status}`,
            durationMs: Date.now() - startedAt,
          };
          attempts.push(attempt);
          await input.onAttempt?.(attempt);
          continue;
        }

        const payload = await response.json();
        const args = payload?.choices?.[0]?.message?.tool_calls?.[0]?.function?.arguments;
        if (!args) {
          errors.push(`${tag}: no tool call`);
          const attempt: GeminiAttempt = {
            model,
            keySlot: slot.name,
            status: "failed",
            error: "no tool call",
            durationMs: Date.now() - startedAt,
          };
          attempts.push(attempt);
          await input.onAttempt?.(attempt);
          continue;
        }
        await recordGeminiSuccess(input.supabase, provider);
        const attempt: GeminiAttempt = {
          model,
          keySlot: slot.name,
          status: "success",
          httpStatus: 200,
          durationMs: Date.now() - startedAt,
        };
        attempts.push(attempt);
        await input.onAttempt?.(attempt);
        return { parsed: JSON.parse(args), model, tag, keySlot: slot.name, attempts };
      } catch (error) {
        const message =
          error instanceof Error ? error.message.slice(0, 180) : String(error).slice(0, 180);
        await recordGeminiFailure(input.supabase, provider, 500, message);
        errors.push(`${tag}: ${message}`);
        const attempt: GeminiAttempt = {
          model,
          keySlot: slot.name,
          status: "failed",
          error: message,
          durationMs: Date.now() - startedAt,
        };
        attempts.push(attempt);
        await input.onAttempt?.(attempt);
      }
    }
  }

  throw new Error(errors.join(" | "));
}
