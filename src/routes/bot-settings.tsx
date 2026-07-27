import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { useAction as useServerFn } from "@/hooks/use-action";
import { useAuth } from "@/hooks/use-auth";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { Bell, Bot, CheckCircle2, Loader2, Mail, Plus, Trash2 } from "lucide-react";
import { getMyBot, saveMyBot, validateMyBot, deleteMyBot } from "@/lib/user-bot.functions";
import {
  addAlertKeyword,
  getMyPersonalization,
  removeAlertKeyword,
  saveMyNewsletterPreferences,
} from "@/lib/personalization.functions";
import { requireSession } from "@/lib/auth-guard";

export const Route = createFileRoute("/bot-settings")({
  beforeLoad: requireSession,
  component: BotSettingsPage,
  head: () => ({ meta: [{ title: "Ajustes · Tech Digest" }] }),
});

const tokenRe = /^\d{6,12}:[A-Za-z0-9_-]{30,}$/;
const chatRe = /^-?\d{3,}$/;
const categoryOptions = ["IA", "Cloud", "Eventos", "Otros"] as const;

type Preferences = {
  email: string;
  email_enabled: boolean;
  telegram_enabled: boolean;
  frequency: "daily" | "weekly" | "both" | "none";
  categories: string[];
  min_signal_level: "high" | "medium" | "low";
};

type Keyword = {
  id: string;
  keyword: string;
  is_active: boolean;
  channels: string[];
};

type BotInfo = {
  chat_id: string;
  is_active: boolean;
  last_validated_at: string | null;
  updated_at: string;
};

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

function BotSettingsPage() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const fetchBot = useServerFn(getMyBot);
  const save = useServerFn(saveMyBot);
  const validate = useServerFn(validateMyBot);
  const del = useServerFn(deleteMyBot);
  const fetchPersonalization = useServerFn(getMyPersonalization);
  const savePrefs = useServerFn(saveMyNewsletterPreferences);
  const addKeyword = useServerFn(addAlertKeyword);
  const removeKeyword = useServerFn(removeAlertKeyword);

  const [token, setToken] = useState("");
  const [chatId, setChatId] = useState("");
  const [existing, setExisting] = useState<BotInfo | null>(null);
  const [busy, setBusy] = useState<"save" | "validate" | "delete" | "prefs" | "keyword" | null>(
    null,
  );
  const [prefs, setPrefs] = useState<Preferences>({
    email: "",
    email_enabled: false,
    telegram_enabled: true,
    frequency: "daily",
    categories: [...categoryOptions],
    min_signal_level: "low",
  });
  const [keywords, setKeywords] = useState<Keyword[]>([]);
  const [newKeyword, setNewKeyword] = useState("");

  useEffect(() => {
    if (!loading && !user) navigate({ to: "/login" });
  }, [user, loading, navigate]);

  const reloadPersonalization = useCallback(async () => {
    const r = await fetchPersonalization();
    setPrefs(r.preferences as Preferences);
    setKeywords((r.keywords as Keyword[]) || []);
  }, [fetchPersonalization]);

  useEffect(() => {
    if (!user) return;
    fetchBot()
      .then((r) => setExisting(r.bot))
      .catch(() => {});
    reloadPersonalization().catch(() => {});
  }, [user, fetchBot, reloadPersonalization]);

  const tokenValid = tokenRe.test(token);
  const chatValid = chatRe.test(chatId);

  async function onSaveBot(e: React.FormEvent) {
    e.preventDefault();
    if (!tokenValid || !chatValid) return;
    setBusy("save");
    try {
      await save({ data: { botToken: token, chatId } });
      toast.success("Configuracion guardada");
      setToken("");
      const r = await fetchBot();
      setExisting(r.bot);
    } catch (e: unknown) {
      toast.error(errorMessage(e, "Error al guardar"));
    } finally {
      setBusy(null);
    }
  }

  async function onValidate() {
    setBusy("validate");
    try {
      const r = await validate();
      if (r.ok) toast.success("Mensaje de prueba enviado");
      else toast.error(r.error || "Fallo la validacion");
      const fresh = await fetchBot();
      setExisting(fresh.bot);
    } finally {
      setBusy(null);
    }
  }

  async function onDelete() {
    if (!confirm("Eliminar tu configuracion de bot?")) return;
    setBusy("delete");
    try {
      await del();
      setExisting(null);
      toast.success("Configuracion eliminada");
    } finally {
      setBusy(null);
    }
  }

  async function onSavePrefs() {
    setBusy("prefs");
    try {
      await savePrefs({ data: prefs });
      toast.success("Preferencias guardadas");
      await reloadPersonalization();
    } catch (e: unknown) {
      toast.error(errorMessage(e, "Error al guardar preferencias"));
    } finally {
      setBusy(null);
    }
  }

  async function onAddKeyword(e: React.FormEvent) {
    e.preventDefault();
    const keyword = newKeyword.trim();
    if (keyword.length < 2) return;
    setBusy("keyword");
    try {
      await addKeyword({ data: { keyword, channels: ["telegram", "email"] } });
      setNewKeyword("");
      await reloadPersonalization();
    } catch (e: unknown) {
      toast.error(errorMessage(e, "No se pudo agregar keyword"));
    } finally {
      setBusy(null);
    }
  }

  async function onRemoveKeyword(id: string) {
    setBusy("keyword");
    try {
      await removeKeyword({ data: { id } });
      await reloadPersonalization();
    } finally {
      setBusy(null);
    }
  }

  function toggleCategory(category: string, checked: boolean) {
    setPrefs((p) => ({
      ...p,
      categories: checked
        ? Array.from(new Set([...p.categories, category]))
        : p.categories.filter((c) => c !== category),
    }));
  }

  if (loading || !user) return null;

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 px-3 py-4 sm:px-4 md:p-6">
      <div className="flex min-w-0 items-center gap-2">
        <Bot className="h-5 w-5 text-primary" />
        <h1 className="text-xl font-semibold">Ajustes</h1>
      </div>

      <Tabs defaultValue="telegram" className="min-w-0 space-y-4">
        <TabsList className="grid h-auto w-full grid-cols-3">
          <TabsTrigger value="telegram" className="min-h-11 px-2 text-xs sm:text-sm">
            Telegram
          </TabsTrigger>
          <TabsTrigger value="newsletter" className="min-h-11 px-2 text-xs sm:text-sm">
            Newsletter
          </TabsTrigger>
          <TabsTrigger value="alerts" className="min-h-11 px-2 text-xs sm:text-sm">
            Alertas
          </TabsTrigger>
        </TabsList>

        <TabsContent value="telegram">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                Mi bot
                {existing && (
                  <Badge variant="secondary">
                    <CheckCircle2 className="mr-1 h-3 w-3 text-emerald-500" /> Configurado
                  </Badge>
                )}
              </CardTitle>
              {existing && (
                <CardDescription>
                  Chat ID:{" "}
                  <code className="break-all rounded bg-muted px-1">{existing.chat_id}</code>
                  {existing.last_validated_at && (
                    <>
                      {" "}
                      · Ultimo envio valido: {new Date(existing.last_validated_at).toLocaleString()}
                    </>
                  )}
                </CardDescription>
              )}
            </CardHeader>
            <CardContent>
              <form onSubmit={onSaveBot} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="token">Bot Token</Label>
                  <Input
                    id="token"
                    type="password"
                    placeholder="123456789:ABCdef..."
                    value={token}
                    onChange={(e) => setToken(e.target.value)}
                    autoComplete="off"
                  />
                  {token && !tokenValid && (
                    <p className="text-xs text-destructive">Formato invalido.</p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="chat">Chat ID</Label>
                  <Input
                    id="chat"
                    inputMode="numeric"
                    placeholder="123456789"
                    value={chatId}
                    onChange={(e) => setChatId(e.target.value)}
                  />
                  {chatId && !chatValid && (
                    <p className="text-xs text-destructive">Chat ID invalido.</p>
                  )}
                </div>
                <div className="flex flex-col gap-2 min-[380px]:flex-row min-[380px]:flex-wrap">
                  <Button
                    className="min-h-11"
                    type="submit"
                    disabled={!tokenValid || !chatValid || busy !== null}
                  >
                    {busy === "save" && <Loader2 className="h-4 w-4 animate-spin" />}
                    Guardar
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11"
                    onClick={onValidate}
                    disabled={!existing || busy !== null}
                  >
                    {busy === "validate" && <Loader2 className="h-4 w-4 animate-spin" />}
                    Validar
                  </Button>
                  {existing && (
                    <Button
                      type="button"
                      variant="ghost"
                      className="min-h-11"
                      onClick={onDelete}
                      disabled={busy !== null}
                    >
                      <Trash2 className="h-4 w-4" /> Eliminar
                    </Button>
                  )}
                </div>
              </form>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="newsletter">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Mail className="h-4 w-4 text-primary" /> Newsletter
              </CardTitle>
              <CardDescription>
                El resumen diario por correo llega en la mañana y en la tarde; Telegram conserva un
                envío diario. También puedes elegir el resumen semanal.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="email">Correo</Label>
                  <Input
                    id="email"
                    type="email"
                    value={prefs.email}
                    onChange={(e) => setPrefs((p) => ({ ...p, email: e.target.value }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Frecuencia</Label>
                  <Select
                    value={prefs.frequency}
                    onValueChange={(v) =>
                      setPrefs((p) => ({ ...p, frequency: v as Preferences["frequency"] }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="daily">Diaria (mañana y tarde por correo)</SelectItem>
                      <SelectItem value="weekly">Semanal</SelectItem>
                      <SelectItem value="both">Diaria y semanal</SelectItem>
                      <SelectItem value="none">Desactivada</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <label className="flex min-h-11 items-center justify-between gap-3 rounded-md border border-border p-3 text-sm">
                  Email
                  <Switch
                    checked={prefs.email_enabled}
                    onCheckedChange={(checked) =>
                      setPrefs((p) => ({ ...p, email_enabled: checked }))
                    }
                  />
                </label>
                <label className="flex min-h-11 items-center justify-between gap-3 rounded-md border border-border p-3 text-sm">
                  Telegram
                  <Switch
                    checked={prefs.telegram_enabled}
                    onCheckedChange={(checked) =>
                      setPrefs((p) => ({ ...p, telegram_enabled: checked }))
                    }
                  />
                </label>
                <div className="space-y-1.5">
                  <Label>Senal minima</Label>
                  <Select
                    value={prefs.min_signal_level}
                    onValueChange={(v) =>
                      setPrefs((p) => ({
                        ...p,
                        min_signal_level: v as Preferences["min_signal_level"],
                      }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="low">Baja</SelectItem>
                      <SelectItem value="medium">Media</SelectItem>
                      <SelectItem value="high">Alta</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-2">
                <Label>Categorias</Label>
                <div className="flex flex-wrap gap-3">
                  {categoryOptions.map((category) => (
                    <label
                      key={category}
                      className="flex min-h-11 items-center gap-2 rounded-md border border-border px-3 py-2 text-sm"
                    >
                      <Checkbox
                        checked={prefs.categories.includes(category)}
                        onCheckedChange={(checked) => toggleCategory(category, checked === true)}
                      />
                      {category}
                    </label>
                  ))}
                </div>
              </div>

              <Button
                className="min-h-11 w-full min-[380px]:w-auto"
                onClick={onSavePrefs}
                disabled={busy !== null || prefs.categories.length === 0}
              >
                {busy === "prefs" && <Loader2 className="h-4 w-4 animate-spin" />}
                Guardar preferencias
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="alerts">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Bell className="h-4 w-4 text-primary" /> Palabras clave
              </CardTitle>
              <CardDescription>Coincidencias sobre titulo, resumen y categoria.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={onAddKeyword} className="flex flex-col gap-2 min-[420px]:flex-row">
                <Input
                  placeholder="Python, AWS, ciberseguridad..."
                  value={newKeyword}
                  onChange={(e) => setNewKeyword(e.target.value)}
                />
                <Button
                  className="min-h-11"
                  type="submit"
                  disabled={busy !== null || newKeyword.trim().length < 2}
                >
                  {busy === "keyword" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Plus className="h-4 w-4" />
                  )}
                  Agregar
                </Button>
              </form>

              {keywords.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  Sin alertas configuradas.
                </p>
              ) : (
                <ul className="divide-y divide-border rounded-md border border-border">
                  {keywords.map((kw) => (
                    <li key={kw.id} className="flex min-w-0 items-center justify-between gap-3 p-3">
                      <div className="min-w-0">
                        <div className="break-words font-medium">{kw.keyword}</div>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {kw.channels.map((ch) => (
                            <Badge key={ch} variant="outline" className="text-[10px]">
                              {ch}
                            </Badge>
                          ))}
                        </div>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="size-11 shrink-0"
                        onClick={() => onRemoveKeyword(kw.id)}
                        disabled={busy !== null}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
