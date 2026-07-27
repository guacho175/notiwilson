import { supabase } from "@/integrations/supabase/client";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL?.trim().replace(/\/$/, "");
const PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();

export type EditorialRole = "editor" | "reviewer" | "publisher" | "admin";
export type EditorialStatus =
  | "draft"
  | "in_review"
  | "approved"
  | "scheduled"
  | "published"
  | "rejected"
  | "archived";

export type EditorialSession = {
  user: { id: string; displayName: string };
  role: EditorialRole;
  permissions: string[];
};

export type EditorialConversation = {
  id: string;
  title: string;
  status: "active" | "completed" | "archived";
  context?: Record<string, unknown>;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type EditorialMessage = {
  id: string;
  conversation_id: string;
  role: "user" | "assistant" | "system" | "tool";
  content: string;
  status: "pending" | "completed" | "failed";
  metadata: Record<string, unknown>;
  actor_user_id: string | null;
  created_at: string;
};

export type EditorialSource = {
  id: string;
  url: string;
  canonical_url: string | null;
  title: string | null;
  publisher: string | null;
  author: string | null;
  source_type: string;
  accessed_at: string;
  position?: number;
};

export type EditorialRun = {
  id: string;
  status: "queued" | "researching" | "generating" | "saving" | "completed" | "failed";
  research_model: string | null;
  research_key_slot: string | null;
  model: string | null;
  key_slot: string | null;
  attempts: Array<{
    model: string;
    keySlot: string;
    status: "success" | "failed" | "skipped";
    httpStatus?: number;
    error?: string;
    durationMs: number;
  }>;
  error_summary: string | null;
  created_at: string;
  completed_at: string | null;
};

export type EditorialArticle = {
  id: string;
  conversation_id: string | null;
  generation_run_id: string | null;
  origin_type: "manual" | "assistant";
  channel: "tech" | "chile" | "venezuela";
  status: EditorialStatus;
  title: string;
  slug: string;
  summary: string;
  body: string;
  category: string;
  country: string | null;
  tone: string;
  byline: string;
  seo_title: string;
  seo_description: string;
  keywords: string[];
  warnings: string[];
  image_query: string | null;
  featured_media_id: string | null;
  image_url: string | null;
  image_provider: string | null;
  image_attribution: string | null;
  image_license: string | null;
  image_source_url: string | null;
  current_revision: number;
  ai_model: string | null;
  ai_key_slot: string | null;
  published_at: string | null;
  projection_table: "tech_news_items" | "topic_news_items" | null;
  projection_id: string | null;
  last_error: string | null;
  created_at: string;
  updated_at: string;
};

export type EditorialArticleSummary = Omit<EditorialArticle, "body">;

export type EditorialRevision = {
  id: string;
  revision_number: number;
  change_summary: string;
  model: string | null;
  key_slot: string | null;
  created_by: string | null;
  created_at: string;
};

export type EditorialAudit = {
  id: number;
  actor_user_id: string | null;
  action: string;
  metadata: Record<string, unknown>;
  created_at: string;
};

export type EditorialBootstrap = {
  session: EditorialSession;
  conversations: EditorialConversation[];
  articles: EditorialArticleSummary[];
};

export type EditorialConversationPayload = {
  conversation: EditorialConversation;
  messages: EditorialMessage[];
  sources: EditorialSource[];
  runs: EditorialRun[];
  articles: EditorialArticleSummary[];
};

export type EditorialArticlePayload = {
  article: EditorialArticle;
  sources: EditorialSource[];
  revisions: EditorialRevision[];
  audit: EditorialAudit[];
  imageErrors?: string[];
  publication?: {
    public_url?: string;
    projection_table?: string;
    projection_id?: string;
    idempotent?: boolean;
  };
};

export type EditorialAttachmentInput = {
  path: string;
  fileName: string;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  byteSize: number;
};

export async function editorialAction<T>(
  action: string,
  data: Record<string, unknown> = {},
): Promise<T> {
  if (!SUPABASE_URL || !PUBLISHABLE_KEY) {
    throw new Error("La configuración de Supabase para el panel está incompleta");
  }
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.access_token) throw new Error("Debes iniciar sesión");

  const response = await fetch(`${SUPABASE_URL}/functions/v1/editorial-api`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      apikey: PUBLISHABLE_KEY,
      "Content-Type": "application/json",
      "X-Request-Id": crypto.randomUUID(),
    },
    body: JSON.stringify({ action, data }),
  });
  const payload = (await response.json().catch(() => ({}))) as T & {
    ok?: boolean;
    error?: string;
    requestId?: string;
  };
  if (!response.ok || payload.ok === false) {
    const suffix = payload.requestId ? ` (solicitud ${payload.requestId})` : "";
    throw new Error(`${payload.error || `Editorial API HTTP ${response.status}`}${suffix}`);
  }
  return payload;
}

export const getEditorialSession = () => editorialAction<{ session: EditorialSession }>("session");

export const getEditorialBootstrap = () => editorialAction<EditorialBootstrap>("bootstrap");

export const createEditorialConversation = () =>
  editorialAction<EditorialConversationPayload>("conversation-create");

export const getEditorialConversation = (conversationId: string) =>
  editorialAction<EditorialConversationPayload>("conversation-get", { conversationId });

export const sendEditorialMessage = (data: {
  conversationId: string;
  text: string;
  idempotencyKey: string;
  articleId?: string;
  articleCount?: number;
  channel: "tech" | "chile" | "venezuela";
  category: string;
  country?: string;
  tone: string;
  length: "short" | "medium" | "long";
  attachments: EditorialAttachmentInput[];
}) => editorialAction<EditorialConversationPayload>("conversation-message", data);

export const getEditorialArticle = (articleId: string) =>
  editorialAction<EditorialArticlePayload>("article-get", { articleId });

export const updateEditorialArticle = (data: {
  articleId: string;
  expectedRevision: number;
  patch: Record<string, unknown>;
  changeSummary: string;
}) => editorialAction<EditorialArticlePayload>("article-update", data);

export const transitionEditorialArticle = (data: {
  articleId: string;
  expectedRevision: number;
  transition: "submit-review" | "request-changes" | "approve" | "reject" | "archive" | "restore";
  reason?: string;
}) => editorialAction<EditorialArticlePayload>("article-transition", data);

export const replaceEditorialImage = (data: {
  articleId: string;
  expectedRevision: number;
  mode: "search" | "generate";
  query?: string;
}) => editorialAction<EditorialArticlePayload>("article-image", data);

export const publishEditorialArticle = (data: {
  articleId: string;
  expectedRevision: number;
  idempotencyKey: string;
  confirmed: true;
}) => editorialAction<EditorialArticlePayload>("article-publish", data);
