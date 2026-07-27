import { decryptBotToken, encryptBotToken } from "../_shared/crypto.ts";
import { errorMessage } from "../_shared/http.ts";
import { createAdminClient, type AdminClient } from "../_shared/supabase.ts";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
};
const CHILE_TIME_ZONE = "America/Santiago";

function chileDateKey(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: CHILE_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function response(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: CORS_HEADERS });
}

async function requireAdmin(request: Request, supabase: AdminClient) {
  const authorization = request.headers.get("authorization") || "";
  const token = authorization.replace(/^Bearer\s+/i, "").trim();
  if (!token) throw new Error("Authentication required");
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) throw new Error("Invalid or expired session");
  const { data: role, error: roleError } = await supabase
    .from("admin_users")
    .select("role")
    .eq("user_id", data.user.id)
    .maybeSingle();
  if (roleError) throw new Error(roleError.message);
  if (!role) throw new Error("Administrator access required");
  return { user: data.user, role: role.role };
}

async function invokeFunction(
  name: string,
  payload: Record<string, unknown> = {},
): Promise<Record<string, unknown>> {
  const url = Deno.env.get("SUPABASE_URL");
  const serviceRole = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceRole) throw new Error("Supabase runtime credentials unavailable");
  const result = await fetch(`${url}/functions/v1/${name}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${serviceRole}`,
      apikey: serviceRole,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(55_000),
  });
  const data = (await result.json().catch(() => ({}))) as Record<string, unknown>;
  if (!result.ok) {
    throw new Error(typeof data.error === "string" ? data.error : `${name} HTTP ${result.status}`);
  }
  return data;
}

async function dashboard(supabase: AdminClient) {
  const serverDay = chileDateKey();
  const [dayMeta, runs, digests, total] = await Promise.all([
    supabase.rpc("sent_item_daily_counts", { p_days: 90 }),
    supabase
      .from("report_runs")
      .select("id,started_at,finished_at,items_sent,status")
      .order("started_at", { ascending: false })
      .limit(5),
    supabase
      .from("daily_digests")
      .select("digest_date,summary,highlights,model")
      .order("digest_date", { ascending: false })
      .limit(60),
    supabase.from("sent_items").select("id", { count: "exact", head: true }),
  ]);
  for (const result of [dayMeta, runs, digests, total]) {
    if (result.error) throw new Error(result.error.message);
  }
  return {
    serverDay,
    // Las noticias se consultan por separado desde el navegador con los límites
    // exactos de Chile; se conserva la propiedad para compatibilidad del contrato.
    items: [],
    dayMeta: dayMeta.data || [],
    runs: runs.data || [],
    digests: digests.data || [],
    totalCount: total.count || 0,
  };
}

async function reportRuns(supabase: AdminClient, input: Record<string, unknown>) {
  const limit = Math.min(Math.max(Number(input.limit) || 50, 1), 500);
  const { data, error } = await supabase
    .from("report_runs")
    .select("id,started_at,finished_at,items_sent,status,error")
    .order("started_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data || []).map((run) => ({
    ...run,
    // El esquema histórico solo persiste items_sent. Se conservan estos
    // campos en el contrato del panel para no inventar columnas en la tabla.
    items_fetched: 0,
    items_new: 0,
  }));
}

async function triggerReport() {
  const run = await invokeFunction("report-orchestrator", {
    mode: "shadow",
    idempotencyKey: `admin-report-shadow-${Date.now()}`,
  });
  const runData = (run.run || {}) as Record<string, unknown>;
  return {
    ok: true,
    queued: true,
    runId: runData.id || null,
    sent: 0,
    newItems: 0,
    fetched: 0,
  };
}

async function triggerTopic() {
  const run = await invokeFunction("topic-orchestrator", {
    mode: "shadow",
    topics: ["terremoto-venezuela", "chile-actualidad"],
    itemLimit: 4,
    idempotencyKey: `admin-topic-shadow-${Date.now()}`,
  });
  const topics = Array.isArray(run.topics) ? run.topics : [];
  return {
    ok: true,
    queued: true,
    runId: ((run.run || {}) as Record<string, unknown>).id || null,
    topicNews: {
      searches: topics.map((topic) => ({
        topic,
        fetched: 0,
        newItems: 0,
        saved: 0,
        discarded: 0,
      })),
      errors: [],
    },
  };
}

async function triggerTechEditorial() {
  const run = await invokeFunction("tech-editorial-orchestrator", {
    mode: "shadow",
    itemLimit: 8,
    idempotencyKey: `admin-tech-editorial-shadow-${Date.now()}`,
  });
  const selected = Number(run.selected || 0);
  return {
    ok: true,
    queued: true,
    runId: ((run.run || {}) as Record<string, unknown>).id || null,
    techNews: {
      candidates: Number(run.candidatePool || 0),
      processed: selected,
      ready: 0,
      scrapeFailed: 0,
      aiFailed: 0,
      rejected: 0,
      errors: [],
    },
    techImages: { ok: true, processed: 0, ready: 0, failed: 0, errors: [] },
  };
}

async function triggerImages() {
  const image = await invokeFunction("image-worker");
  const promotion = image.claimed
    ? await invokeFunction("promotion-worker").catch(() => ({ ok: false }))
    : { ok: true, claimed: false };
  const result = (image.result || {}) as Record<string, unknown>;
  return {
    ok: true,
    images: {
      candidates: image.claimed ? 1 : 0,
      processed: image.claimed ? 1 : 0,
      ready: result.status === "ready" ? 1 : 0,
      failed: result.status === "failed" ? 1 : 0,
      errors: Array.isArray(result.errors) ? result.errors : [],
    },
    promotion,
  };
}

async function reader(supabase: AdminClient, itemId: string) {
  const { data: item, error } = await supabase
    .from("sent_items")
    .select("id,title,url,summary,image_url")
    .eq("id", itemId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!item) throw new Error("Noticia no encontrada");
  const { data: editorial } = await supabase
    .from("tech_news_items")
    .select("article_title,article_body,article_summary,image_url,source,source_canonical_url,url")
    .eq("source_sent_item_id", item.id)
    .maybeSingle();
  return {
    article: editorial
      ? {
          title: editorial.article_title || item.title,
          byline: editorial.source,
          excerpt: editorial.article_summary,
          content_html: null,
          content_text: editorial.article_body,
          image_url: editorial.image_url || item.image_url,
          status: "success",
          error: null,
          url: editorial.source_canonical_url || editorial.url || item.url,
          translated: true,
        }
      : {
          title: item.title,
          byline: null,
          excerpt: item.summary,
          content_html: null,
          content_text: null,
          image_url: item.image_url,
          status: "fallback",
          error: null,
          url: item.url,
          translated: null,
        },
  };
}

async function personalization(supabase: AdminClient, userId: string, email: string) {
  const [{ data: preferences }, { data: keywords }] = await Promise.all([
    supabase
      .from("user_newsletter_preferences")
      .select("email,email_enabled,telegram_enabled,frequency,categories,min_signal_level")
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("user_alert_keywords")
      .select("id,keyword,is_active,channels,created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false }),
  ]);
  return {
    preferences: preferences || {
      email,
      email_enabled: false,
      telegram_enabled: true,
      frequency: "daily",
      categories: ["IA", "Cloud", "Eventos", "Otros"],
      min_signal_level: "low",
    },
    keywords: keywords || [],
  };
}

async function savePreferences(
  supabase: AdminClient,
  userId: string,
  input: Record<string, unknown>,
) {
  const categories = Array.isArray(input.categories)
    ? input.categories.filter((value): value is string => typeof value === "string")
    : [];
  const { error } = await supabase.from("user_newsletter_preferences").upsert(
    {
      user_id: userId,
      email: String(input.email || ""),
      email_enabled: Boolean(input.email_enabled),
      telegram_enabled: Boolean(input.telegram_enabled),
      frequency: String(input.frequency || "daily"),
      categories,
      min_signal_level: String(input.min_signal_level || "low"),
    },
    { onConflict: "user_id" },
  );
  if (error) throw new Error(error.message);
  return { ok: true };
}

async function addKeyword(supabase: AdminClient, userId: string, input: Record<string, unknown>) {
  const keyword = String(input.keyword || "")
    .trim()
    .slice(0, 80);
  if (keyword.length < 2) throw new Error("La palabra clave es demasiado corta");
  const channels = Array.isArray(input.channels) ? input.channels : ["telegram", "email"];
  const { error } = await supabase.from("user_alert_keywords").insert({
    user_id: userId,
    keyword,
    channels,
    is_active: true,
  });
  if (error) throw new Error(error.message);
  return { ok: true };
}

async function botAction(
  supabase: AdminClient,
  action: string,
  userId: string,
  input: Record<string, unknown>,
) {
  if (action === "bot-get") {
    const { data, error } = await supabase
      .from("user_bots")
      .select("chat_id,is_active,last_validated_at,updated_at")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return { bot: data };
  }
  if (action === "bot-delete") {
    const { error } = await supabase.from("user_bots").delete().eq("user_id", userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  }

  const secret = Deno.env.get("BOT_TOKEN_ENCRYPTION_KEY") || "";
  if (!secret) throw new Error("BOT_TOKEN_ENCRYPTION_KEY no configurada");
  if (action === "bot-save") {
    const botToken = String(input.botToken || "");
    const chatId = String(input.chatId || "");
    if (!/^\d{6,12}:[A-Za-z0-9_-]{30,}$/.test(botToken)) {
      throw new Error("Formato de token inválido");
    }
    if (!/^-?\d{3,}$/.test(chatId)) throw new Error("Chat ID inválido");
    const { error } = await supabase.from("user_bots").upsert(
      {
        user_id: userId,
        encrypted_bot_token: await encryptBotToken(botToken, secret),
        chat_id: chatId,
        is_active: true,
      },
      { onConflict: "user_id" },
    );
    if (error) throw new Error(error.message);
    return { ok: true };
  }

  const { data: bot, error } = await supabase
    .from("user_bots")
    .select("encrypted_bot_token")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!bot) return { ok: false, error: "No tienes un bot configurado" };
  const token = await decryptBotToken(bot.encrypted_bot_token, secret);
  const validation = await fetch(`https://api.telegram.org/bot${token}/getMe`, {
    signal: AbortSignal.timeout(15_000),
  });
  if (!validation.ok) throw new Error(`Telegram HTTP ${validation.status}`);
  await supabase
    .from("user_bots")
    .update({ last_validated_at: new Date().toISOString() })
    .eq("user_id", userId);
  return { ok: true, simulated: true };
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { headers: CORS_HEADERS });
  if (request.method !== "POST") {
    return response({ ok: false, error: "Method not allowed" }, 405);
  }

  const supabase = createAdminClient();
  try {
    const admin = await requireAdmin(request, supabase);
    const body = (await request.json().catch(() => ({}))) as {
      action?: string;
      data?: Record<string, unknown>;
    };
    const action = body.action || "";
    const input = body.data || {};

    if (action === "dashboard") return response(await dashboard(supabase));
    if (action === "report-runs") return response(await reportRuns(supabase, input));
    if (action === "trigger-report") return response(await triggerReport());
    if (action === "trigger-topic") return response(await triggerTopic());
    if (action === "trigger-images") return response(await triggerImages());
    if (action === "trigger-tech-editorial") {
      return response(await triggerTechEditorial());
    }
    if (action === "trigger-report-flow") {
      const [report, topic] = await Promise.all([triggerReport(), triggerTopic()]);
      return response({
        ok: true,
        steps: {
          report: { ok: true, sent: 0, runId: report.runId },
          topic: { ok: true, saved: 0, runId: topic.runId },
          topicImages: { ok: true, ready: 0, queued: true },
        },
        errors: [],
      });
    }
    if (action === "trigger-tech-flow") {
      const tech = await triggerTechEditorial();
      return response({
        ok: true,
        steps: {
          tech: { ok: true, ready: 0, processed: tech.techNews.processed },
          techImages: { ok: true, ready: 0, queued: true },
        },
        errors: [],
      });
    }
    if (action === "reader") {
      return response(await reader(supabase, String(input.itemId || "")));
    }
    if (action === "personalization-get") {
      return response(await personalization(supabase, admin.user.id, admin.user.email || ""));
    }
    if (action === "personalization-save") {
      return response(await savePreferences(supabase, admin.user.id, input));
    }
    if (action === "keyword-add") {
      return response(await addKeyword(supabase, admin.user.id, input));
    }
    if (action === "keyword-remove") {
      const { error } = await supabase
        .from("user_alert_keywords")
        .delete()
        .eq("id", String(input.id || ""))
        .eq("user_id", admin.user.id);
      if (error) throw new Error(error.message);
      return response({ ok: true });
    }
    if (["bot-get", "bot-save", "bot-delete", "bot-validate"].includes(action)) {
      return response(await botAction(supabase, action, admin.user.id, input));
    }
    return response({ ok: false, error: "Unknown action" }, 404);
  } catch (error) {
    const message = errorMessage(error);
    const status = /Authentication|required|session/i.test(message)
      ? 401
      : /Administrator access/i.test(message)
        ? 403
        : 400;
    return response({ ok: false, error: message }, status);
  }
});
