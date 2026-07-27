import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Archive,
  Bot,
  Check,
  CheckCircle2,
  Clock3,
  ExternalLink,
  FileImage,
  Globe2,
  History,
  ImagePlus,
  Loader2,
  MessageSquareText,
  PanelRight,
  Paperclip,
  PenLine,
  Plus,
  RefreshCw,
  Save,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Undo2,
  UserRound,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { requireSession } from "@/lib/auth-guard";
import { supabase } from "@/integrations/supabase/client";
import {
  createEditorialConversation,
  getEditorialArticle,
  getEditorialBootstrap,
  getEditorialConversation,
  publishEditorialArticle,
  replaceEditorialImage,
  sendEditorialMessage,
  transitionEditorialArticle,
  updateEditorialArticle,
  type EditorialArticle,
  type EditorialArticlePayload,
  type EditorialAttachmentInput,
  type EditorialBootstrap,
  type EditorialConversationPayload,
  type EditorialStatus,
} from "@/lib/editorial-api";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { isLegacySupabaseStorageImage } from "@/lib/news-image";

export const Route = createFileRoute("/articulos")({
  beforeLoad: requireSession,
  component: EditorialWorkspace,
  head: () => ({
    meta: [
      { title: "Sala editorial — NotiWilson" },
      {
        name: "description",
        content: "Asistente privado para investigar, redactar, revisar e ilustrar articulos.",
      },
    ],
  }),
});

const STATUS_LABEL: Record<EditorialStatus, string> = {
  draft: "Borrador",
  in_review: "En revisión",
  approved: "Aprobado",
  scheduled: "Programado",
  published: "Publicado",
  rejected: "Rechazado",
  archived: "Archivado",
};

const STATUS_CLASS: Record<EditorialStatus, string> = {
  draft: "border-slate-400/30 bg-slate-400/10 text-slate-200",
  in_review: "border-amber-400/30 bg-amber-400/10 text-amber-200",
  approved: "border-cyan-400/30 bg-cyan-400/10 text-cyan-200",
  scheduled: "border-violet-400/30 bg-violet-400/10 text-violet-200",
  published: "border-emerald-400/30 bg-emerald-400/10 text-emerald-200",
  rejected: "border-red-400/30 bg-red-400/10 text-red-200",
  archived: "border-zinc-400/30 bg-zinc-400/10 text-zinc-300",
};

type ArticleForm = {
  title: string;
  summary: string;
  body: string;
  category: string;
  country: string;
  tone: string;
  byline: string;
  seo_title: string;
  seo_description: string;
  keywords: string;
};

const emptyForm: ArticleForm = {
  title: "",
  summary: "",
  body: "",
  category: "Tecnologia",
  country: "",
  tone: "informativo y neutral",
  byline: "Redaccion Orbynex",
  seo_title: "",
  seo_description: "",
  keywords: "",
};

function articleForm(article: EditorialArticle): ArticleForm {
  return {
    title: article.title,
    summary: article.summary,
    body: article.body,
    category: article.category,
    country: article.country || "",
    tone: article.tone,
    byline: article.byline,
    seo_title: article.seo_title,
    seo_description: article.seo_description,
    keywords: article.keywords.join(", "),
  };
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("es-CL", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Santiago",
  }).format(new Date(value));
}

function publicUrl(article: EditorialArticle) {
  return `https://notiwilson.orbynexdigital.cl/noticias/${article.slug}`;
}

function EditorialWorkspace() {
  const [bootstrap, setBootstrap] = useState<EditorialBootstrap | null>(null);
  const [conversation, setConversation] = useState<EditorialConversationPayload | null>(null);
  const [articleDetail, setArticleDetail] = useState<EditorialArticlePayload | null>(null);
  const [form, setForm] = useState<ArticleForm>(emptyForm);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [articleCount, setArticleCount] = useState("auto");
  const [channel, setChannel] = useState<"tech" | "chile" | "venezuela">("tech");
  const [category, setCategory] = useState("Tecnologia");
  const [country, setCountry] = useState("");
  const [tone, setTone] = useState("informativo y neutral");
  const [length, setLength] = useState<"short" | "medium" | "long">("medium");
  const [attachment, setAttachment] = useState<File | null>(null);
  const [reviseSelected, setReviseSelected] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const selectedArticle = articleDetail?.article || null;
  const selectedSources = articleDetail?.sources || [];
  const selectedRevisions = articleDetail?.revisions || [];
  const canReview = bootstrap?.session.permissions.includes("article:review") || false;
  const canPublish = bootstrap?.session.permissions.includes("article:publish") || false;
  const editable = Boolean(
    selectedArticle && !["published", "archived"].includes(selectedArticle.status),
  );
  const latestRun = conversation?.runs[0] || null;

  const syncArticle = (payload: EditorialArticlePayload) => {
    setArticleDetail(payload);
    setForm(articleForm(payload.article));
    setConversation((current) =>
      current
        ? {
            ...current,
            articles: current.articles.map((item) =>
              item.id === payload.article.id ? payload.article : item,
            ),
          }
        : current,
    );
    setBootstrap((current) =>
      current
        ? {
            ...current,
            articles: current.articles.map((item) =>
              item.id === payload.article.id ? payload.article : item,
            ),
          }
        : current,
    );
  };

  const openArticle = async (articleId: string, silent = false) => {
    if (!silent) setBusy("article");
    try {
      const payload = await getEditorialArticle(articleId);
      setArticleDetail(payload);
      setForm(articleForm(payload.article));
      setReviseSelected(!["published", "archived"].includes(payload.article.status));
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "No se pudo abrir el articulo");
    } finally {
      if (!silent) setBusy(null);
    }
  };

  const openConversation = async (conversationId: string) => {
    setBusy("conversation");
    try {
      const payload = await getEditorialConversation(conversationId);
      setConversation(payload);
      const preferred = payload.articles[0];
      if (preferred) await openArticle(preferred.id, true);
      else {
        setArticleDetail(null);
        setForm(emptyForm);
        setReviseSelected(false);
      }
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "No se pudo abrir la conversacion");
    } finally {
      setBusy(null);
    }
  };

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getEditorialBootstrap();
      setBootstrap(data);
      if (data.conversations[0]) {
        const payload = await getEditorialConversation(data.conversations[0].id);
        setConversation(payload);
        if (payload.articles[0]) await openArticle(payload.articles[0].id, true);
      } else {
        const created = await createEditorialConversation();
        setConversation(created);
        const refreshed = await getEditorialBootstrap();
        setBootstrap(refreshed);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo abrir la sala editorial");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // La carga inicial se ejecuta una sola vez; los refrescos posteriores son acciones explicitas.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const createConversation = async () => {
    setBusy("new-conversation");
    try {
      const payload = await createEditorialConversation();
      setConversation(payload);
      setArticleDetail(null);
      setForm(emptyForm);
      setMessage("");
      setAttachment(null);
      setReviseSelected(false);
      setBootstrap(await getEditorialBootstrap());
      toast.success("Nueva conversación lista");
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "No se pudo crear la conversación");
    } finally {
      setBusy(null);
    }
  };

  const uploadAttachment = async (): Promise<EditorialAttachmentInput[]> => {
    if (!attachment || !conversation || !bootstrap) return [];
    if (!["image/jpeg", "image/png", "image/webp"].includes(attachment.type)) {
      throw new Error("La imagen debe ser JPG, PNG o WebP");
    }
    if (attachment.size > 5 * 1024 * 1024) throw new Error("La imagen supera 5 MB");
    const extension = attachment.name.split(".").pop()?.toLowerCase() || "jpg";
    const path = `${bootstrap.session.user.id}/${conversation.conversation.id}/${crypto.randomUUID()}.${extension}`;
    const { error: uploadError } = await supabase.storage
      .from("editorial-attachments")
      .upload(path, attachment, { contentType: attachment.type, upsert: false });
    if (uploadError) throw new Error(uploadError.message);
    return [
      {
        path,
        fileName: attachment.name,
        mimeType: attachment.type as EditorialAttachmentInput["mimeType"],
        byteSize: attachment.size,
      },
    ];
  };

  const sendMessage = async () => {
    if (!conversation || !message.trim() || busy) return;
    setBusy("message");
    try {
      const attachments = await uploadAttachment();
      const payload = await sendEditorialMessage({
        conversationId: conversation.conversation.id,
        text: message.trim(),
        idempotencyKey: `editorial-${crypto.randomUUID()}`,
        ...(reviseSelected && selectedArticle && editable ? { articleId: selectedArticle.id } : {}),
        ...(articleCount !== "auto" ? { articleCount: Number(articleCount) } : {}),
        channel,
        category,
        ...(country.trim() ? { country: country.trim() } : {}),
        tone,
        length,
        attachments,
      });
      setConversation(payload);
      setMessage("");
      setAttachment(null);
      if (fileInput.current) fileInput.current.value = "";
      const preferred =
        reviseSelected && selectedArticle
          ? payload.articles.find((item) => item.id === selectedArticle.id)
          : payload.articles[0];
      if (preferred) await openArticle(preferred.id, true);
      setBootstrap(await getEditorialBootstrap());
      toast.success(preferred ? "Borrador actualizado" : "Respuesta recibida");
    } catch (cause) {
      const text = cause instanceof Error ? cause.message : "No se pudo procesar el mensaje";
      toast.error(text);
      if (conversation) {
        try {
          setConversation(await getEditorialConversation(conversation.conversation.id));
        } catch {
          // La notificación original ya conserva el error relevante.
        }
      }
    } finally {
      setBusy(null);
    }
  };

  const saveArticle = async () => {
    if (!selectedArticle || busy) return;
    setBusy("save");
    try {
      const payload = await updateEditorialArticle({
        articleId: selectedArticle.id,
        expectedRevision: selectedArticle.current_revision,
        patch: {
          ...form,
          country: form.country.trim() || null,
          keywords: form.keywords
            .split(",")
            .map((value) => value.trim())
            .filter(Boolean),
        },
        changeSummary: "Edición manual desde la sala editorial",
      });
      syncArticle(payload);
      toast.success("Revisión guardada");
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "No se pudo guardar");
    } finally {
      setBusy(null);
    }
  };

  const transition = async (
    action: "submit-review" | "request-changes" | "approve" | "reject" | "archive" | "restore",
    reason?: string,
  ) => {
    if (!selectedArticle || busy) return;
    setBusy(action);
    try {
      const payload = await transitionEditorialArticle({
        articleId: selectedArticle.id,
        expectedRevision: selectedArticle.current_revision,
        transition: action,
        reason,
      });
      syncArticle(payload);
      toast.success(`Estado actualizado: ${STATUS_LABEL[payload.article.status]}`);
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "No se pudo cambiar el estado");
    } finally {
      setBusy(null);
    }
  };

  const imageAction = async (mode: "search" | "generate") => {
    if (!selectedArticle || busy) return;
    setBusy(`image-${mode}`);
    try {
      const payload = await replaceEditorialImage({
        articleId: selectedArticle.id,
        expectedRevision: selectedArticle.current_revision,
        mode,
        query: selectedArticle.image_query || selectedArticle.title,
      });
      syncArticle(payload);
      if (payload.imageErrors?.length) {
        toast.warning(
          "Se usó el fallback de NotiWilson; algunos bancos de imágenes no respondieron",
        );
      } else {
        toast.success(
          mode === "search" ? "Imagen encontrada y guardada" : "Gráfica propia generada",
        );
      }
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "No se pudo preparar la imagen");
    } finally {
      setBusy(null);
    }
  };

  const publish = async () => {
    if (!selectedArticle || busy) return;
    setBusy("publish");
    try {
      const payload = await publishEditorialArticle({
        articleId: selectedArticle.id,
        expectedRevision: selectedArticle.current_revision,
        idempotencyKey: `publish-${selectedArticle.id}-${selectedArticle.current_revision}`,
        confirmed: true,
      });
      syncArticle(payload);
      toast.success("Artículo publicado en la proyección pública");
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "No se pudo publicar");
    } finally {
      setBusy(null);
    }
  };

  if (loading) {
    return (
      <div className="space-y-5 p-4 sm:p-6">
        <Skeleton className="h-24 rounded-2xl" />
        <div className="grid gap-4 xl:grid-cols-[260px_1fr_1fr]">
          <Skeleton className="h-[680px] rounded-2xl" />
          <Skeleton className="h-[680px] rounded-2xl" />
          <Skeleton className="h-[680px] rounded-2xl" />
        </div>
      </div>
    );
  }

  if (error || !bootstrap) {
    return (
      <div className="mx-auto flex min-h-[70vh] max-w-xl items-center px-4">
        <Alert variant="destructive" className="rounded-2xl">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>No se pudo abrir la sala editorial</AlertTitle>
          <AlertDescription className="mt-2 space-y-4">
            <p>{error || "Tu cuenta no tiene membresía editorial activa."}</p>
            <Button variant="outline" onClick={() => void load()}>
              <RefreshCw className="h-4 w-4" /> Reintentar
            </Button>
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100vh-3.5rem)] bg-[radial-gradient(circle_at_top_left,rgba(20,99,255,.12),transparent_28%),radial-gradient(circle_at_top_right,rgba(217,70,239,.08),transparent_24%)] p-3 sm:p-5">
      <div className="mx-auto max-w-[1800px] space-y-4">
        <section className="overflow-hidden rounded-2xl border border-border/70 bg-card/90 shadow-sm backdrop-blur">
          <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <div className="min-w-0 text-center sm:text-left">
              <div className="mb-2 flex items-center justify-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-primary sm:justify-start">
                <Sparkles className="h-4 w-4" /> Asistente editorial privado
              </div>
              <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Sala de artículos</h1>
              <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
                Investiga, redacta, corrige e ilustra. Ningún artículo manual se publica sin
                aprobación y confirmación explícitas.
              </p>
            </div>
            <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center">
              <Badge variant="outline" className="justify-center gap-1.5 py-2 capitalize">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" /> {bootstrap.session.role}
              </Badge>
              <Button
                className="bg-gradient-to-r from-[#1463FF] to-[#D946EF] text-white"
                onClick={() => void createConversation()}
                disabled={Boolean(busy)}
              >
                {busy === "new-conversation" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Plus className="h-4 w-4" />
                )}
                Nueva conversación
              </Button>
            </div>
          </div>
          <div className="border-t border-border/70 p-3 xl:hidden">
            <Select
              value={conversation?.conversation.id}
              onValueChange={(value) => void openConversation(value)}
            >
              <SelectTrigger className="h-11">
                <SelectValue placeholder="Selecciona una conversación" />
              </SelectTrigger>
              <SelectContent>
                {bootstrap.conversations.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </section>

        <div className="grid gap-4 xl:grid-cols-[260px_minmax(390px,0.92fr)_minmax(440px,1.08fr)]">
          <Card className="hidden min-w-0 overflow-hidden rounded-2xl xl:flex xl:h-[calc(100vh-11.5rem)] xl:flex-col">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <MessageSquareText className="h-4 w-4 text-primary" /> Conversaciones
              </CardTitle>
              <CardDescription>
                {bootstrap.conversations.length} sesiones editoriales
              </CardDescription>
            </CardHeader>
            <ScrollArea className="min-h-0 flex-1 px-3">
              <div className="space-y-2 pb-4">
                {bootstrap.conversations.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => void openConversation(item.id)}
                    className={cn(
                      "w-full rounded-xl border p-3 text-left transition",
                      conversation?.conversation.id === item.id
                        ? "border-primary/40 bg-primary/10"
                        : "border-transparent bg-muted/35 hover:border-border hover:bg-muted/60",
                    )}
                  >
                    <span className="line-clamp-2 text-sm font-medium leading-5">{item.title}</span>
                    <span className="mt-2 block text-xs text-muted-foreground">
                      {formatDate(item.updated_at)}
                    </span>
                  </button>
                ))}
              </div>
            </ScrollArea>
            <Separator />
            <div className="p-3">
              <p className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                Borradores recientes
              </p>
              <ScrollArea className="h-48">
                <div className="space-y-2 pr-2">
                  {bootstrap.articles.slice(0, 12).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className="w-full rounded-lg border border-border/60 p-2.5 text-left hover:bg-muted/50"
                      onClick={() => void openArticle(item.id)}
                    >
                      <span className="line-clamp-2 text-xs font-medium">{item.title}</span>
                      <Badge
                        variant="outline"
                        className={cn("mt-2 text-[10px]", STATUS_CLASS[item.status])}
                      >
                        {STATUS_LABEL[item.status]}
                      </Badge>
                    </button>
                  ))}
                </div>
              </ScrollArea>
            </div>
          </Card>

          <Card className="min-w-0 overflow-hidden rounded-2xl xl:h-[calc(100vh-11.5rem)]">
            <div className="flex h-full min-h-[680px] flex-col xl:min-h-0">
              <CardHeader className="border-b border-border/70 pb-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <CardTitle className="flex items-center gap-2 text-base">
                      <Bot className="h-4 w-4 text-primary" /> Conversación editorial
                    </CardTitle>
                    <CardDescription className="mt-1 truncate">
                      {conversation?.conversation.title || "Nueva conversación"}
                    </CardDescription>
                  </div>
                  {latestRun && (
                    <Badge
                      variant="outline"
                      className={cn(
                        "shrink-0 gap-1.5",
                        latestRun.status === "failed"
                          ? "border-red-400/30 text-red-500"
                          : latestRun.status === "completed"
                            ? "border-emerald-400/30 text-emerald-500"
                            : "border-amber-400/30 text-amber-500",
                      )}
                    >
                      {!["completed", "failed"].includes(latestRun.status) && (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      )}
                      {latestRun.status}
                    </Badge>
                  )}
                </div>
                {latestRun && (
                  <div className="mt-3 grid grid-cols-2 gap-2 text-[11px] text-muted-foreground">
                    <span className="truncate">
                      Modelo: {latestRun.model || latestRun.research_model || "—"}
                    </span>
                    <span className="truncate">
                      Slot: {latestRun.key_slot || latestRun.research_key_slot || "—"}
                    </span>
                  </div>
                )}
              </CardHeader>

              <ScrollArea className="h-[420px] min-h-0 flex-1 bg-muted/15 px-3 sm:px-4 xl:h-auto">
                <div className="space-y-4 py-4">
                  {busy === "conversation" && (
                    <div className="flex items-center justify-center py-12 text-sm text-muted-foreground">
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Cargando conversación…
                    </div>
                  )}
                  {conversation?.messages.map((item) => (
                    <div
                      key={item.id}
                      className={cn(
                        "flex gap-2.5",
                        item.role === "user" ? "justify-end" : "justify-start",
                      )}
                    >
                      {item.role !== "user" && (
                        <div className="mt-1 flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
                          <Bot className="h-4 w-4" />
                        </div>
                      )}
                      <div
                        className={cn(
                          "max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-6 shadow-sm",
                          item.role === "user"
                            ? "rounded-br-md bg-primary text-primary-foreground"
                            : item.status === "failed"
                              ? "rounded-bl-md border border-red-400/25 bg-red-500/5"
                              : "rounded-bl-md border border-border/70 bg-card",
                        )}
                      >
                        <p className="whitespace-pre-wrap">{item.content}</p>
                        <p className="mt-2 text-[10px] opacity-60">{formatDate(item.created_at)}</p>
                        {typeof item.metadata.model === "string" && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            <Badge variant="outline" className="text-[9px]">
                              {item.metadata.model}
                            </Badge>
                            <Badge variant="outline" className="text-[9px]">
                              slot {String(item.metadata.keySlot || "—")}
                            </Badge>
                          </div>
                        )}
                      </div>
                      {item.role === "user" && (
                        <div className="mt-1 flex size-8 shrink-0 items-center justify-center rounded-full bg-secondary text-secondary-foreground">
                          <UserRound className="h-4 w-4" />
                        </div>
                      )}
                    </div>
                  ))}
                  {busy === "message" && (
                    <div className="flex items-center gap-3 rounded-2xl border border-primary/20 bg-primary/5 p-4 text-sm text-muted-foreground">
                      <Loader2 className="h-4 w-4 animate-spin text-primary" />
                      Investigando fuentes, validando hechos y preparando el borrador…
                    </div>
                  )}
                </div>
              </ScrollArea>

              {latestRun?.status === "failed" && latestRun.error_summary && (
                <Alert variant="destructive" className="m-3 mb-0 rounded-xl">
                  <AlertCircle className="h-4 w-4" />
                  <AlertTitle>La cascada no completó la solicitud</AlertTitle>
                  <AlertDescription className="line-clamp-3 text-xs">
                    {latestRun.error_summary}
                  </AlertDescription>
                </Alert>
              )}

              <div className="border-t border-border/70 bg-card p-3 sm:p-4">
                {selectedArticle && editable && (
                  <button
                    type="button"
                    onClick={() => setReviseSelected((value) => !value)}
                    className={cn(
                      "mb-3 flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition",
                      reviseSelected
                        ? "border-primary/35 bg-primary/8 text-foreground"
                        : "border-border/70 text-muted-foreground",
                    )}
                  >
                    <span className="min-w-0 truncate">
                      {reviseSelected
                        ? `Las instrucciones revisarán: ${selectedArticle.title}`
                        : "Crear nuevos borradores con el próximo mensaje"}
                    </span>
                    {reviseSelected ? (
                      <Check className="h-4 w-4 text-primary" />
                    ) : (
                      <Plus className="h-4 w-4" />
                    )}
                  </button>
                )}
                <div className="grid gap-2 sm:grid-cols-2">
                  <Select
                    value={channel}
                    onValueChange={(value) => setChannel(value as typeof channel)}
                  >
                    <SelectTrigger aria-label="Canal editorial">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="tech">Tecnología</SelectItem>
                      <SelectItem value="chile">Chile</SelectItem>
                      <SelectItem value="venezuela">Venezuela</SelectItem>
                    </SelectContent>
                  </Select>
                  <Select
                    value={articleCount}
                    onValueChange={setArticleCount}
                    disabled={reviseSelected}
                  >
                    <SelectTrigger aria-label="Cantidad de artículos">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="auto">Cantidad: preguntar</SelectItem>
                      <SelectItem value="1">1 artículo</SelectItem>
                      <SelectItem value="2">2 artículos</SelectItem>
                      <SelectItem value="3">3 artículos</SelectItem>
                    </SelectContent>
                  </Select>
                  <Input
                    value={category}
                    onChange={(event) => setCategory(event.target.value)}
                    placeholder="Categoría"
                    aria-label="Categoría"
                  />
                  <Input
                    value={country}
                    onChange={(event) => setCountry(event.target.value)}
                    placeholder="País o enfoque"
                    aria-label="País o enfoque"
                  />
                  <Input
                    value={tone}
                    onChange={(event) => setTone(event.target.value)}
                    placeholder="Tono"
                    aria-label="Tono editorial"
                  />
                  <Select
                    value={length}
                    onValueChange={(value) => setLength(value as typeof length)}
                  >
                    <SelectTrigger aria-label="Extensión">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="short">Breve · 250–400</SelectItem>
                      <SelectItem value="medium">Media · 450–700</SelectItem>
                      <SelectItem value="long">Larga · 700–1000</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <Textarea
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.shiftKey) {
                      event.preventDefault();
                      void sendMessage();
                    }
                  }}
                  placeholder="Propón un tema, pega texto o enlaces, pide investigación o indica una corrección…"
                  className="mt-2 min-h-24 resize-none"
                  disabled={busy === "message"}
                />
                <input
                  ref={fileInput}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(event) => setAttachment(event.target.files?.[0] || null)}
                />
                <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => fileInput.current?.click()}
                      disabled={Boolean(busy)}
                    >
                      <Paperclip className="h-4 w-4" /> Adjuntar imagen
                    </Button>
                    {attachment && (
                      <button
                        type="button"
                        onClick={() => {
                          setAttachment(null);
                          if (fileInput.current) fileInput.current.value = "";
                        }}
                        className="flex min-w-0 items-center gap-1 rounded-md text-xs text-muted-foreground hover:text-foreground"
                      >
                        <span className="max-w-32 truncate">{attachment.name}</span>
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <Button
                    onClick={() => void sendMessage()}
                    disabled={!message.trim() || Boolean(busy)}
                    className="bg-gradient-to-r from-[#1463FF] to-[#D946EF] text-white"
                  >
                    {busy === "message" ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : reviseSelected ? (
                      <PenLine className="h-4 w-4" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                    {reviseSelected ? "Pedir cambios" : "Enviar"}
                  </Button>
                </div>
              </div>
            </div>
          </Card>

          <Card className="min-w-0 overflow-hidden rounded-2xl xl:h-[calc(100vh-11.5rem)]">
            {!selectedArticle ? (
              <div className="flex h-full min-h-[680px] items-center justify-center p-6 text-center xl:min-h-0">
                <div className="max-w-sm">
                  <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                    <PanelRight className="h-7 w-7" />
                  </div>
                  <h2 className="mt-5 text-xl font-semibold">El borrador aparecerá aquí</h2>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    Conversa con el agente para crear hasta tres artículos, o abre un borrador
                    reciente.
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex h-full min-h-[720px] flex-col xl:min-h-0">
                <CardHeader className="border-b border-border/70 pb-3">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <CardTitle className="line-clamp-2 text-base">
                        {selectedArticle.title}
                      </CardTitle>
                      <CardDescription className="mt-1 flex flex-wrap items-center gap-2">
                        <span>Revisión {selectedArticle.current_revision}</span>
                        <span>·</span>
                        <span>{selectedArticle.channel}</span>
                        {selectedArticle.ai_model && (
                          <>
                            <span>·</span>
                            <span className="truncate">{selectedArticle.ai_model}</span>
                          </>
                        )}
                      </CardDescription>
                    </div>
                    <Badge
                      variant="outline"
                      className={cn("shrink-0", STATUS_CLASS[selectedArticle.status])}
                    >
                      {STATUS_LABEL[selectedArticle.status]}
                    </Badge>
                  </div>
                </CardHeader>

                <Tabs defaultValue="preview" className="flex min-h-0 flex-1 flex-col">
                  <div className="border-b border-border/70 px-3 pt-3 sm:px-4">
                    <TabsList className="grid w-full grid-cols-3">
                      <TabsTrigger value="preview">Vista previa</TabsTrigger>
                      <TabsTrigger value="edit">Editar</TabsTrigger>
                      <TabsTrigger value="trace">Fuentes e historial</TabsTrigger>
                    </TabsList>
                  </div>

                  <TabsContent value="preview" className="mt-0 min-h-0 flex-1">
                    <ScrollArea className="h-[570px] xl:h-full">
                      <article className="bg-[#071A3D] text-white">
                        {selectedArticle.image_url &&
                        !isLegacySupabaseStorageImage(selectedArticle.image_url) ? (
                          <figure>
                            <img
                              src={selectedArticle.image_url}
                              alt={selectedArticle.title}
                              className="aspect-[16/9] w-full object-cover"
                            />
                            <figcaption className="border-b border-white/10 px-5 py-2 text-[11px] text-slate-300">
                              {selectedArticle.image_attribution || "Imagen editorial"}
                              {selectedArticle.image_license
                                ? ` · ${selectedArticle.image_license}`
                                : ""}
                            </figcaption>
                          </figure>
                        ) : (
                          <div className="flex aspect-[16/7] items-center justify-center bg-[radial-gradient(circle_at_20%_20%,rgba(0,212,255,.28),transparent_42%),linear-gradient(135deg,#071A3D,#4F46E5)]">
                            <FileImage className="h-12 w-12 text-white/40" />
                          </div>
                        )}
                        <div className="p-5 sm:p-7">
                          <div className="mb-4 flex flex-wrap items-center gap-2 text-[11px] uppercase tracking-[0.14em] text-cyan-200">
                            <span>{selectedArticle.category}</span>
                            <span>·</span>
                            <span>{selectedArticle.byline}</span>
                          </div>
                          <h2 className="text-balance text-3xl font-black leading-tight tracking-[-0.035em]">
                            {selectedArticle.title}
                          </h2>
                          <p className="editorial-copy mt-4 text-lg leading-8 text-slate-200">
                            {selectedArticle.summary}
                          </p>
                          <Separator className="my-7 bg-white/10" />
                          <div className="editorial-copy space-y-5 text-[1rem] leading-8 text-slate-200">
                            {selectedArticle.body
                              .split(/\n{2,}/)
                              .map((block) => block.trim())
                              .filter(Boolean)
                              .map((block, index) =>
                                /^#{1,3}\s+/.test(block) ? (
                                  <h3 key={index} className="pt-3 text-xl font-bold text-white">
                                    {block.replace(/^#{1,3}\s+/, "")}
                                  </h3>
                                ) : (
                                  <p key={index}>{block}</p>
                                ),
                              )}
                          </div>
                        </div>
                      </article>
                    </ScrollArea>
                  </TabsContent>

                  <TabsContent value="edit" className="mt-0 min-h-0 flex-1">
                    <ScrollArea className="h-[570px] xl:h-full">
                      <div className="space-y-4 p-4">
                        <div className="space-y-2">
                          <Label htmlFor="article-title">Título</Label>
                          <Input
                            id="article-title"
                            value={form.title}
                            onChange={(event) =>
                              setForm((current) => ({ ...current, title: event.target.value }))
                            }
                            disabled={!editable}
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="article-summary">Resumen</Label>
                          <Textarea
                            id="article-summary"
                            value={form.summary}
                            onChange={(event) =>
                              setForm((current) => ({ ...current, summary: event.target.value }))
                            }
                            className="min-h-28"
                            disabled={!editable}
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="article-body">Cuerpo</Label>
                          <Textarea
                            id="article-body"
                            value={form.body}
                            onChange={(event) =>
                              setForm((current) => ({ ...current, body: event.target.value }))
                            }
                            className="min-h-80 font-serif leading-7"
                            disabled={!editable}
                          />
                        </div>
                        <div className="grid gap-4 sm:grid-cols-2">
                          <div className="space-y-2">
                            <Label htmlFor="article-category">Categoría</Label>
                            <Input
                              id="article-category"
                              value={form.category}
                              onChange={(event) =>
                                setForm((current) => ({ ...current, category: event.target.value }))
                              }
                              disabled={!editable}
                            />
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor="article-country">País</Label>
                            <Input
                              id="article-country"
                              value={form.country}
                              onChange={(event) =>
                                setForm((current) => ({ ...current, country: event.target.value }))
                              }
                              disabled={!editable}
                            />
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor="article-tone">Tono</Label>
                            <Input
                              id="article-tone"
                              value={form.tone}
                              onChange={(event) =>
                                setForm((current) => ({ ...current, tone: event.target.value }))
                              }
                              disabled={!editable}
                            />
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor="article-byline">Firma</Label>
                            <Input
                              id="article-byline"
                              value={form.byline}
                              onChange={(event) =>
                                setForm((current) => ({ ...current, byline: event.target.value }))
                              }
                              disabled={!editable}
                            />
                          </div>
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="seo-title">Título SEO · {form.seo_title.length}/70</Label>
                          <Input
                            id="seo-title"
                            value={form.seo_title}
                            onChange={(event) =>
                              setForm((current) => ({ ...current, seo_title: event.target.value }))
                            }
                            disabled={!editable}
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="seo-description">
                            Descripción SEO · {form.seo_description.length}/200
                          </Label>
                          <Textarea
                            id="seo-description"
                            value={form.seo_description}
                            onChange={(event) =>
                              setForm((current) => ({
                                ...current,
                                seo_description: event.target.value,
                              }))
                            }
                            disabled={!editable}
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="article-keywords">
                            Palabras clave, separadas por coma
                          </Label>
                          <Input
                            id="article-keywords"
                            value={form.keywords}
                            onChange={(event) =>
                              setForm((current) => ({ ...current, keywords: event.target.value }))
                            }
                            disabled={!editable}
                          />
                        </div>
                        <Button
                          onClick={() => void saveArticle()}
                          disabled={!editable || Boolean(busy)}
                          className="w-full"
                        >
                          {busy === "save" ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Save className="h-4 w-4" />
                          )}
                          Guardar nueva revisión
                        </Button>
                      </div>
                    </ScrollArea>
                  </TabsContent>

                  <TabsContent value="trace" className="mt-0 min-h-0 flex-1">
                    <ScrollArea className="h-[570px] xl:h-full">
                      <div className="space-y-6 p-4">
                        <section>
                          <h3 className="flex items-center gap-2 text-sm font-semibold">
                            <Globe2 className="h-4 w-4 text-primary" /> Fuentes utilizadas
                          </h3>
                          <div className="mt-3 space-y-2">
                            {selectedSources.length ? (
                              selectedSources.map((source) => (
                                <a
                                  key={source.id}
                                  href={source.canonical_url || source.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="block rounded-xl border border-border/70 p-3 transition hover:border-primary/35 hover:bg-primary/5"
                                >
                                  <div className="flex items-start justify-between gap-3">
                                    <div className="min-w-0">
                                      <p className="line-clamp-2 text-sm font-medium">
                                        {source.title || source.publisher || source.url}
                                      </p>
                                      <p className="mt-1 truncate text-xs text-muted-foreground">
                                        {source.publisher || new URL(source.url).hostname}
                                      </p>
                                    </div>
                                    <ExternalLink className="h-4 w-4 shrink-0 text-muted-foreground" />
                                  </div>
                                </a>
                              ))
                            ) : (
                              <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
                                No hay fuentes vinculadas. No podrás publicar hasta agregar
                                investigación verificable.
                              </p>
                            )}
                          </div>
                        </section>
                        <Separator />
                        <section>
                          <h3 className="flex items-center gap-2 text-sm font-semibold">
                            <History className="h-4 w-4 text-primary" /> Historial de revisiones
                          </h3>
                          <div className="mt-3 space-y-3">
                            {selectedRevisions.map((revision) => (
                              <div
                                key={revision.id}
                                className="rounded-xl border border-border/70 p-3"
                              >
                                <div className="flex items-center justify-between gap-3">
                                  <span className="text-sm font-medium">
                                    Revisión {revision.revision_number}
                                  </span>
                                  <span className="text-xs text-muted-foreground">
                                    {formatDate(revision.created_at)}
                                  </span>
                                </div>
                                <p className="mt-1 text-xs text-muted-foreground">
                                  {revision.change_summary}
                                </p>
                                {revision.model && (
                                  <p className="mt-2 text-[10px] text-muted-foreground">
                                    {revision.model} · slot {revision.key_slot || "—"}
                                  </p>
                                )}
                              </div>
                            ))}
                          </div>
                        </section>
                      </div>
                    </ScrollArea>
                  </TabsContent>
                </Tabs>

                <div className="border-t border-border/70 bg-card p-3 sm:p-4">
                  {selectedArticle.warnings.length > 0 && (
                    <Alert className="mb-3 rounded-xl border-amber-400/30 bg-amber-400/5">
                      <AlertCircle className="h-4 w-4 text-amber-500" />
                      <AlertTitle>Advertencias editoriales</AlertTitle>
                      <AlertDescription className="line-clamp-2 text-xs">
                        {selectedArticle.warnings.join(" · ")}
                      </AlertDescription>
                    </Alert>
                  )}
                  <div className="mb-3 grid grid-cols-2 gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void imageAction("search")}
                      disabled={!editable || Boolean(busy)}
                    >
                      {busy === "image-search" ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Search className="h-4 w-4" />
                      )}
                      Buscar imagen
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void imageAction("generate")}
                      disabled={!editable || Boolean(busy)}
                    >
                      {busy === "image-generate" ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <ImagePlus className="h-4 w-4" />
                      )}
                      Gráfica propia
                    </Button>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {selectedArticle.status === "draft" && (
                      <Button
                        variant="outline"
                        onClick={() => void transition("submit-review")}
                        disabled={Boolean(busy)}
                      >
                        <Send className="h-4 w-4" /> Enviar a revisión
                      </Button>
                    )}
                    {selectedArticle.status === "in_review" && canReview && (
                      <>
                        <Button
                          variant="outline"
                          onClick={() =>
                            void transition("request-changes", "Solicita correcciones")
                          }
                          disabled={Boolean(busy)}
                        >
                          <Undo2 className="h-4 w-4" /> Pedir cambios
                        </Button>
                        <Button
                          variant="destructive"
                          onClick={() =>
                            void transition("reject", "Rechazado por revisión editorial")
                          }
                          disabled={Boolean(busy)}
                        >
                          <X className="h-4 w-4" /> Rechazar
                        </Button>
                        <Button onClick={() => void transition("approve")} disabled={Boolean(busy)}>
                          <CheckCircle2 className="h-4 w-4" /> Aprobar
                        </Button>
                      </>
                    )}
                    {selectedArticle.status === "approved" && canPublish && (
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button
                            className="bg-gradient-to-r from-[#1463FF] to-[#D946EF] text-white"
                            disabled={Boolean(busy)}
                          >
                            <Globe2 className="h-4 w-4" /> Publicar ahora
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent className="rounded-2xl">
                          <AlertDialogHeader>
                            <AlertDialogTitle>¿Confirmas la publicación?</AlertDialogTitle>
                            <AlertDialogDescription>
                              Esta acción proyectará la revisión {selectedArticle.current_revision}{" "}
                              en las APIs públicas. El agente no puede ejecutarla por sí solo.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Cancelar</AlertDialogCancel>
                            <AlertDialogAction
                              onClick={() => void publish()}
                              className="bg-gradient-to-r from-[#1463FF] to-[#D946EF] text-white"
                            >
                              Confirmar y publicar
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    )}
                    {["rejected", "archived"].includes(selectedArticle.status) && (
                      <Button
                        variant="outline"
                        onClick={() => void transition("restore")}
                        disabled={Boolean(busy)}
                      >
                        <Undo2 className="h-4 w-4" /> Restaurar borrador
                      </Button>
                    )}
                    {selectedArticle.status === "published" && (
                      <Button asChild>
                        <a
                          href={publicUrl(selectedArticle)}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Ver artículo público <ExternalLink className="h-4 w-4" />
                        </a>
                      </Button>
                    )}
                    {canPublish &&
                      ["draft", "in_review", "approved", "rejected"].includes(
                        selectedArticle.status,
                      ) && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => void transition("archive")}
                          disabled={Boolean(busy)}
                        >
                          <Archive className="h-4 w-4" /> Archivar
                        </Button>
                      )}
                  </div>
                </div>
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
