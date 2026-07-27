import {
  claimDelivery,
  completeDelivery,
  retryDelivery,
  type DeliveryItem,
} from "../_shared/delivery.ts";
import { decryptBotToken } from "../_shared/crypto.ts";
import { errorMessage, json, requireServiceRole } from "../_shared/http.ts";
import { createAdminClient, type AdminClient } from "../_shared/supabase.ts";

async function validateTelegram(token: string): Promise<Record<string, unknown>> {
  const response = await fetch(`https://api.telegram.org/bot${token}/getMe`, {
    signal: AbortSignal.timeout(15_000),
  });
  const data = (await response.json().catch(() => ({}))) as {
    ok?: boolean;
    result?: { id?: number; username?: string };
    description?: string;
  };
  if (!response.ok || !data.ok) {
    throw new Error(data.description || `Telegram validation HTTP ${response.status}`);
  }
  return {
    providerConfigured: true,
    botId: data.result?.id || null,
    botUsername: data.result?.username || null,
  };
}

async function sendTelegram(
  token: string,
  chatId: string,
  text: string,
): Promise<Record<string, unknown>> {
  const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      parse_mode: "HTML",
      disable_web_page_preview: true,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const data = (await response.json().catch(() => ({}))) as {
    ok?: boolean;
    result?: { message_id?: number };
    description?: string;
  };
  if (!response.ok || !data.ok) {
    throw new Error(data.description || `Telegram HTTP ${response.status}`);
  }
  return { providerConfigured: true, messageId: data.result?.message_id || null };
}

async function processDelivery(supabase: AdminClient, item: DeliveryItem) {
  const requestedMode = item.payload.mode === "active" ? "active" : "shadow";
  const deliveryMode = Deno.env.get("DELIVERY_MODE") || "shadow";
  const userId = typeof item.payload.userId === "string" ? item.payload.userId : "";
  let token = Deno.env.get("TELEGRAM_API_KEY") || "";
  let credentialSource = "global";
  let chatId =
    typeof item.payload.chatId === "string" && item.payload.chatId
      ? item.payload.chatId
      : Deno.env.get("TELEGRAM_CHAT_ID") || "";
  const text = typeof item.payload.text === "string" ? item.payload.text : "";
  if (!text) throw new Error("Telegram delivery has no text");

  if (userId && requestedMode === "active" && deliveryMode === "active") {
    const { data: bot, error } = await supabase
      .from("user_bots")
      .select("encrypted_bot_token,chat_id")
      .eq("user_id", userId)
      .eq("is_active", true)
      .maybeSingle();
    if (error) throw new Error(`User bot lookup: ${error.message}`);
    if (bot) {
      const encryptionKey = Deno.env.get("BOT_TOKEN_ENCRYPTION_KEY") || "";
      if (!encryptionKey) throw new Error("BOT_TOKEN_ENCRYPTION_KEY is not configured");
      token = await decryptBotToken(bot.encrypted_bot_token, encryptionKey);
      chatId = bot.chat_id;
      credentialSource = "user";
    }
  }

  if (requestedMode !== "active" || deliveryMode !== "active") {
    if (userId) {
      const { count } = await supabase
        .from("user_bots")
        .select("user_id", { count: "exact", head: true })
        .eq("user_id", userId)
        .eq("is_active", true);
      return {
        status: "simulated" as const,
        result: {
          deliveryMode,
          providerConfigured: false,
          userBotConfigured: Boolean(count),
          encryptionConfigured: Boolean(Deno.env.get("BOT_TOKEN_ENCRYPTION_KEY")),
          textLength: text.length,
        },
      };
    }
    if (!token) {
      return {
        status: "simulated" as const,
        result: {
          deliveryMode,
          providerConfigured: false,
          chatConfigured: Boolean(chatId),
          reason: "TELEGRAM_API_KEY is not configured",
          textLength: text.length,
        },
      };
    }
    const validation = await validateTelegram(token);
    return {
      status: "simulated" as const,
      result: {
        deliveryMode,
        ...validation,
        chatConfigured: Boolean(chatId),
        textLength: text.length,
      },
    };
  }

  if (!token) throw new Error("TELEGRAM_API_KEY is not configured");
  if (!chatId) throw new Error("TELEGRAM_CHAT_ID is not configured");
  const result = await sendTelegram(token, chatId, text);
  return { status: "sent" as const, result: { ...result, credentialSource } };
}

Deno.serve(async (request) => {
  if (request.method !== "POST") {
    return json({ ok: false, error: "Method not allowed" }, 405);
  }
  const unauthorized = requireServiceRole(request);
  if (unauthorized) return unauthorized;

  const started = Date.now();
  const supabase = createAdminClient();
  const worker = `telegram-worker:${crypto.randomUUID()}`;
  let item: DeliveryItem | null = null;
  try {
    item = await claimDelivery(supabase, worker, ["telegram"]);
    if (!item) return json({ ok: true, claimed: false });
    const completed = await processDelivery(supabase, item);
    await completeDelivery(supabase, worker, item.id, completed.status, completed.result);
    return json({
      ok: true,
      claimed: true,
      deliveryId: item.id,
      status: completed.status,
      result: completed.result,
      wallTimeMs: Date.now() - started,
    });
  } catch (error) {
    const message = errorMessage(error).slice(0, 1_000);
    let state = "unclaimed";
    if (item) {
      state = await retryDelivery(supabase, worker, item.id, message, true).catch(
        () => "retry_failed",
      );
    }
    return json(
      {
        ok: false,
        deliveryId: item?.id,
        state,
        error: message,
        wallTimeMs: Date.now() - started,
      },
      500,
    );
  }
});
