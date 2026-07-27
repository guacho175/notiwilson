import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useAction as useServerFn } from "@/hooks/use-action";
import { supabase } from "@/integrations/supabase/client";
import {
  triggerReport,
  triggerTopicNewsReport,
  triggerTopicNewsImages,
  triggerTechNewsEditorial,
  triggerReportFlow,
  triggerTechFlow,
  getRecentReportRuns,
  getDashboardData,
} from "@/lib/report.functions";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import {
  Loader2,
  Send,
  ExternalLink,
  Newspaper,
  Clock,
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  BookOpen,
  Radio,
  Image as ImageIcon,
  Zap,
} from "lucide-react";
import { StatCards } from "@/components/stat-cards";
import { signalBadgeClass, signalLabel } from "@/lib/signal";
import { requireSession } from "@/lib/auth-guard";
import { fallbackNewsImage, optimizedNewsImage } from "@/lib/news-image";

export const Route = createFileRoute("/reportes")({
  beforeLoad: requireSession,
  component: Dashboard,
  head: () => ({
    meta: [
      { title: "Tech Digest Bot — Reportes" },
      {
        name: "description",
        content:
          "Dashboard del agente de reportes tecnológicos: noticias resumidas con IA, traducidas y enviadas a Telegram.",
      },
    ],
  }),
});

type SentItem = {
  id: string;
  title: string;
  url: string;
  source: string;
  summary: string | null;
  category: string | null;
  sent_at: string;
  image_url: string | null;
  signal_level: string;
  signal_score: number;
  signal_reason: string | null;
};

type RunRow = {
  id: string;
  started_at: string;
  finished_at: string | null;
  items_sent: number;
  status: string;
};

type DailyDigest = {
  digest_date: string;
  summary: string;
  highlights: string[] | null;
  model: string | null;
};

const categoryColor = (cat: string | null) => {
  switch (cat) {
    case "IA":
      return "bg-primary/15 text-primary border-primary/30";
    case "Cloud":
      return "bg-sky-500/15 text-sky-300 border-sky-500/30";
    case "Eventos":
      return "bg-amber-500/15 text-amber-300 border-amber-500/30";
    default:
      return "bg-muted text-muted-foreground border-border";
  }
};

const CHILE_TIME_ZONE = "America/Santiago";

const dateKey = (date = new Date()) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: CHILE_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);

const dateFromKey = (key: string) => new Date(`${key}T12:00:00.000Z`);

const addCalendarDay = (key: string, days: number) => {
  const date = dateFromKey(key);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

const chileMidnightUtc = (key: string) => {
  const reference = new Date(`${key}T00:00:00.000Z`);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: CHILE_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(reference);
  const value = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value || 0);
  const representedAsUtc = Date.UTC(
    value("year"),
    value("month") - 1,
    value("day"),
    value("hour"),
    value("minute"),
    value("second"),
  );
  return new Date(reference.getTime() - (representedAsUtc - reference.getTime())).toISOString();
};

const formatDay = (d: Date) =>
  d.toLocaleDateString("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: CHILE_TIME_ZONE,
  });

// Quita el título si el resumen empieza repitiéndolo
const cleanSummary = (title: string, summary: string | null) => {
  if (!summary) return "";
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
  const first = summary.split(/(?<=[.!?])\s+/)[0] ?? "";
  if (first && norm(first).startsWith(norm(title).slice(0, 50))) {
    return summary.slice(first.length).trim();
  }
  return summary;
};

function Dashboard() {
  const { user } = useAuth();
  const trigger = useServerFn(triggerReport);
  const triggerTopic = useServerFn(triggerTopicNewsReport);
  const triggerImages = useServerFn(triggerTopicNewsImages);
  const triggerTechEditorial = useServerFn(triggerTechNewsEditorial);
  const triggerReportStep = useServerFn(triggerReportFlow);
  const fetchReportRuns = useServerFn(getRecentReportRuns);
  const triggerTechStep = useServerFn(triggerTechFlow);
  const [items, setItems] = useState<SentItem[]>([]);
  const [dayMeta, setDayMeta] = useState<{ date_key: string; item_count: number }[]>([]);
  const [runs, setRuns] = useState<RunRow[]>([]);
  const [digests, setDigests] = useState<DailyDigest[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [serverDay, setServerDay] = useState(dateKey(new Date()));
  const [loading, setLoading] = useState(true);
  const [runningTech, setRunningTech] = useState(false);
  const [runningTopic, setRunningTopic] = useState(false);
  const [runningImages, setRunningImages] = useState(false);
  const [runningTechEditorial, setRunningTechEditorial] = useState(false);
  const [runningAll, setRunningAll] = useState(false);
  const [currentDate, setCurrentDate] = useState<Date | null>(null);

  const dayColumns =
    "id,title,url,source,summary,category,sent_at,image_url,signal_level,signal_score,signal_reason";

  // Trae las noticias con columnas completas SOLO del día indicado (rango [00:00, 24:00)).
  // Antes se traían hasta 1000 filas y se filtraban en el cliente; ahora se pide a la BD
  // únicamente el día visible, que es lo único que se muestra. Reduce mucho el JSON transferido.
  const loadDay = async (date: Date) => {
    setLoading(true);
    try {
      const key = dateKey(date);
      const startIso = chileMidnightUtc(key);
      const endIso = chileMidnightUtc(addCalendarDay(key, 1));
      const res = await supabase
        .from("sent_items")
        .select(dayColumns)
        .gte("sent_at", startIso)
        .lt("sent_at", endIso)
        .order("sent_at", { ascending: false });

      let data = res.data;
      let queryError = res.error;
      if (res.error && /signal_level|schema cache/i.test(res.error.message)) {
        const fallback = await supabase
          .from("sent_items")
          .select("id,title,url,source,summary,category,sent_at,image_url")
          .gte("sent_at", startIso)
          .lt("sent_at", endIso)
          .order("sent_at", { ascending: false });
        queryError = fallback.error;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        data = ((fallback.data || []) as any[]).map((it) => ({
          ...it,
          signal_level: "medium",
          signal_score: 50,
          signal_reason: null,
        }));
      }
      if (queryError) throw queryError;
      setItems((data as SentItem[]) || []);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudieron cargar las noticias");
    } finally {
      setLoading(false);
    }
  };

  // Metadatos livianos: solo timestamps (para la navegación por día y el gráfico de 7 días),
  // últimas ejecuciones, digests y total. No trae el cuerpo de las noticias.
  const loadMeta = async () => {
    const [metaRes, runsData, { data: digestData }, { count }] = await Promise.all([
      supabase.rpc("sent_item_daily_counts", { p_days: 90 }),
      fetchReportRuns({ data: { limit: 5 } }),
      supabase
        .from("daily_digests")
        .select("digest_date,summary,highlights,model")
        .order("digest_date", { ascending: false })
        .limit(60),
      supabase.from("sent_items").select("id", { count: "exact", head: true }),
    ]);

    if (metaRes.error) throw metaRes.error;
    setDayMeta((metaRes.data as { date_key: string; item_count: number }[]) || []);
    setRuns((runsData as RunRow[]) || []);
    setDigests((digestData as DailyDigest[]) || []);
    setTotalCount(count ?? 0);
  };

  // Refresca todo (metadatos + día actual). Se usa tras ejecutar reportes.
  const load = async () => {
    await Promise.all([loadMeta(), loadDay(currentDate ?? dateFromKey(dateKey()))]);
  };

  // La ruta entra de inmediato y el panel carga sus datos sin bloquear la navegación.
  // Esto evita mantener la portada visible varios segundos mientras espera la API administrativa.
  useEffect(() => {
    let active = true;
    setCurrentDate(dateFromKey(dateKey()));
    getDashboardData()
      .then((data) => {
        if (!active) return;
        setDayMeta(data.dayMeta);
        setRuns(data.runs as RunRow[]);
        setDigests(data.digests as DailyDigest[]);
        setTotalCount(data.totalCount);
        setServerDay(data.serverDay);
      })
      .catch((error) => {
        if (!active) return;
        toast.error(error instanceof Error ? error.message : "No se pudo cargar el panel");
      });
    return () => {
      active = false;
    };
  }, []);

  // La consulta del día es independiente de las métricas administrativas. Así una
  // respuesta lenta o vacía del dashboard nunca puede ocultar noticias existentes.
  useEffect(() => {
    if (!currentDate) return;
    loadDay(currentDate);
  }, [currentDate]);

  const onRunTech = async () => {
    setRunningTech(true);
    toast.info("Ejecutando reporte tech… esto puede tardar 30-60s");
    try {
      const res = await trigger();
      if (res.ok) {
        toast.success(
          `Listo: ${res.sent ?? 0} tech enviados (${res.newItems ?? 0} nuevos de ${
            res.fetched ?? 0
          } recolectados)`,
        );
        setCurrentDate(dateFromKey(dateKey()));
      } else {
        toast.error(res.error || "Error desconocido");
      }
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error de red");
    } finally {
      setRunningTech(false);
    }
  };

  const onRunTopic = async () => {
    setRunningTopic(true);
    toast.info("Buscando actualizaciones del terremoto en Venezuela… esto puede tardar 30-60s");
    try {
      const res = await triggerTopic();
      if (res.ok) {
        const metrics = res.topicNews.searches.reduce(
          (
            acc: { fetched: number; newItems: number; saved: number; discarded: number },
            search: {
              fetched: number;
              newItems: number;
              saved: number;
              discarded: number;
            },
          ) => ({
            fetched: acc.fetched + search.fetched,
            newItems: acc.newItems + search.newItems,
            saved: acc.saved + search.saved,
            discarded: acc.discarded + search.discarded,
          }),
          { fetched: 0, newItems: 0, saved: 0, discarded: 0 },
        );
        toast.success(
          `Terremoto Venezuela: ${metrics.saved} guardadas, ${metrics.newItems} nuevas, ${
            metrics.fetched
          } encontradas, ${metrics.discarded} descartadas`,
        );
        if (res.topicNews.errors.length) {
          const firstError = res.topicNews.errors[0];
          console.warn("Topic news warnings", res.topicNews.errors);
          toast.warning(`Aviso terremoto Venezuela: ${firstError.slice(0, 180)}`);
        }
      } else {
        console.error("Topic news manual run failed", res.error);
        toast.error(res.error || "Error desconocido");
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error de red");
    } finally {
      setRunningTopic(false);
    }
  };

  const onRunImages = async () => {
    setRunningImages(true);
    toast.info(
      "Buscando imágenes (Venezuela + Tech) para los artículos sin foto… esto puede tardar 30-90s",
    );
    try {
      const res = await triggerImages();
      if (res.ok) {
        const i = res.images;
        toast.success(
          `Imágenes: ${i.ready} listas, ${i.failed} sin match, de ${i.processed} procesadas (Venezuela + Tech).`,
        );
        if (i.errors.length) {
          console.warn("Topic news images warnings", i.errors);
          toast.warning(`Aviso imágenes: ${i.errors[0].slice(0, 180)}`);
        }
        await load();
      } else {
        console.error("Topic news images manual run failed", res.error);
        toast.error(res.error || "Error desconocido");
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error de red");
    } finally {
      setRunningImages(false);
    }
  };

  const onRunTechEditorial = async () => {
    setRunningTechEditorial(true);
    toast.info("Generando artículos tech desde sent_items… esto puede tardar 30-90s");
    try {
      const res = await triggerTechEditorial();
      if (res.ok) {
        const t = res.techNews;
        toast.success(
          `Tech editorial: ${t.ready} listos, ${t.rejected} rechazados, ${t.scrapeFailed} sin scrape, ${t.aiFailed} fallo IA (de ${t.processed} procesados).`,
        );
        if (t.errors.length) {
          console.warn("Tech editorial warnings", t.errors);
          toast.warning(`Aviso tech: ${t.errors[0].slice(0, 180)}`);
        }
      } else {
        console.error("Tech editorial manual run failed", res.error);
        toast.error(res.error || "Error desconocido");
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error de red");
    } finally {
      setRunningTechEditorial(false);
    }
  };

  // Botón único ESCALONADO: ejecuta el flujo igual que los crons, en DOS peticiones
  // separadas y en secuencia (paso 1 reporte+Venezuela, paso 2 tech), NUNCA las dos
  // cargas en un mismo request. Espera a que termine el paso 1 antes de lanzar el 2,
  // así sent_items ya tiene los candidatos que tech consume. Si algo se corta, los
  // crons y los botones individuales siguen disponibles como respaldo.
  const part = (label: string, ok: boolean, detail: string) =>
    `${ok ? "✓" : "✗"} ${label}${ok ? `: ${detail}` : ""}`;
  const onRunAll = async () => {
    setRunningAll(true);
    const resumen: string[] = [];
    let avisos = 0;
    try {
      // Paso 1/2 — reporte principal + Venezuela + imágenes Venezuela.
      toast.info("Paso 1/2: reporte + Venezuela… (puede tardar ~30-60s)");
      const r = await triggerReportStep();
      if (r.ok) {
        const s = r.steps;
        resumen.push(part("Reporte", !!s.report?.ok, `${s.report?.sent ?? 0} enviados`));
        resumen.push(part("Venezuela", !!s.topic?.ok, `${s.topic?.saved ?? 0} guardadas`));
        avisos += r.errors.length;
        if (r.errors.length) console.warn("Paso 1 avisos", r.errors);
      } else {
        toast.error(r.error || "Falló el paso 1 (reporte)");
      }
      await load();

      // Paso 2/2 — tech editorial + imágenes tech (recién ahora, no en paralelo).
      toast.info("Paso 2/2: tech editorial + imágenes tech… (puede tardar ~30-60s)");
      const t = await triggerTechStep();
      if (t.ok) {
        const s = t.steps;
        resumen.push(part("Tech", !!s.tech?.ok, `${s.tech?.ready ?? 0} listos`));
        resumen.push(
          part("Imágenes tech", !!s.techImages?.ok, `${s.techImages?.ready ?? 0} nuevas`),
        );
        avisos += t.errors.length;
        if (t.errors.length) console.warn("Paso 2 avisos", t.errors);
      }

      const linea = resumen.join(" · ");
      if (avisos) toast.warning(`Flujo completo con avisos — ${linea}`);
      else toast.success(`Flujo completo listo — ${linea}`);
      setCurrentDate(dateFromKey(dateKey()));
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error de red");
    } finally {
      setRunningAll(false);
    }
  };

  // Fechas con contenido (ordenadas desc)
  const dayKeys = useMemo(() => {
    const set = new Set<number>();
    for (const it of dayMeta) set.add(dateFromKey(it.date_key).getTime());
    return Array.from(set).sort((a, b) => b - a);
  }, [dayMeta]);

  // `items` contiene únicamente las noticias del día mostrado.
  const todayItems = items;

  const oldestDay = dayKeys.length ? dayKeys[dayKeys.length - 1] : null;
  const today0 = currentDate ? dateFromKey(dateKey()).getTime() : 0;
  const canGoNext = !!currentDate && currentDate.getTime() < today0;
  const canGoPrev = !!currentDate && oldestDay !== null && currentDate.getTime() > oldestDay;

  const goPrev = () => setCurrentDate((d) => (d ? dateFromKey(addCalendarDay(dateKey(d), -1)) : d));
  const goNext = () => setCurrentDate((d) => (d ? dateFromKey(addCalendarDay(dateKey(d), 1)) : d));

  const lastRun = runs[0];
  const currentDigest = useMemo(() => {
    if (!currentDate) return null;
    return digests.find((d) => d.digest_date === dateKey(currentDate)) || null;
  }, [digests, currentDate]);

  // Determinista: se basa en el día informado por la API y en aritmética UTC.
  const last7Days = useMemo(() => {
    const ref = Date.parse(`${serverDay}T00:00:00.000Z`);
    const buckets: { day: string; count: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(ref - i * 86400000);
      buckets.push({
        day: d.toLocaleDateString("es-ES", { weekday: "short", timeZone: "UTC" }),
        count: 0,
      });
    }
    for (const it of dayMeta) {
      const dayUTC = Date.parse(`${it.date_key}T00:00:00.000Z`);
      const diff = Math.round((ref - dayUTC) / 86400000);
      if (diff >= 0 && diff <= 6) buckets[6 - diff].count += Number(it.item_count);
    }
    return buckets;
  }, [dayMeta, serverDay]);

  const configuredAdminUsername = import.meta.env.VITE_ADMIN_USERNAME?.trim();
  const configuredAdminEmail = import.meta.env.VITE_ADMIN_EMAIL?.trim().toLowerCase();
  const isAdmin =
    !!user &&
    ((!!configuredAdminUsername &&
      (user.user_metadata?.username as string) === configuredAdminUsername) ||
      (!!configuredAdminEmail && user.email?.toLowerCase() === configuredAdminEmail));

  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const it of todayItems) set.add(it.category || "Otros");
    return Array.from(set);
  }, [todayItems]);
  const filteredItems = useMemo(
    () =>
      activeCategory
        ? todayItems.filter((it) => (it.category || "Otros") === activeCategory)
        : todayItems,
    [todayItems, activeCategory],
  );

  const [visibleCount, setVisibleCount] = useState(6);
  useEffect(() => {
    setVisibleCount(6);
  }, [activeCategory, currentDate]);
  const visibleItems = useMemo(
    () => filteredItems.slice(0, visibleCount),
    [filteredItems, visibleCount],
  );

  return (
    <div className="min-w-0 bg-gradient-to-b from-background to-muted/40">
      <div className="container mx-auto max-w-6xl px-4 py-6 sm:py-8">
        <header className="mb-8 flex min-w-0 flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div className="min-w-0">
            <div className="mb-2 inline-flex max-w-full items-center gap-2 rounded-full border border-primary/20 bg-primary/5 px-3 py-1 text-xs font-medium text-primary">
              <Newspaper className="h-3.5 w-3.5" />
              Agente activo
            </div>
            <h1 className="text-3xl font-bold tracking-tight md:text-4xl">Reportes Tecnológicos</h1>
            <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted-foreground md:text-base">
              Noticias de IA, Cloud y eventos — este dashboard sigue mostrando solo tecnología. La
              búsqueda del terremoto en Venezuela se guarda aparte para la API externa.
            </p>
          </div>
          {isAdmin && (
            <div className="flex w-full min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap md:w-auto md:justify-end">
              <Button
                onClick={onRunAll}
                disabled={
                  runningAll || runningTech || runningTopic || runningImages || runningTechEditorial
                }
                size="lg"
                className="min-h-11 w-full whitespace-normal bg-primary font-semibold sm:w-auto"
              >
                {runningAll ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Ejecutando todo…
                  </>
                ) : (
                  <>
                    <Zap className="mr-2 h-4 w-4" /> Ejecutar todo el flujo
                  </>
                )}
              </Button>
              <Button
                onClick={onRunTech}
                disabled={runningTech || runningAll}
                size="lg"
                variant="outline"
                className="min-h-11 w-full whitespace-normal sm:w-auto"
              >
                {runningTech ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Ejecutando tech…
                  </>
                ) : (
                  <>
                    <Send className="mr-2 h-4 w-4" /> Ejecutar tech
                  </>
                )}
              </Button>
              <Button
                onClick={onRunTopic}
                disabled={runningTopic || runningAll}
                size="lg"
                variant="outline"
                className="min-h-11 w-full whitespace-normal sm:w-auto"
              >
                {runningTopic ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Buscando terremoto…
                  </>
                ) : (
                  <>
                    <Send className="mr-2 h-4 w-4" /> Buscar terremoto VE
                  </>
                )}
              </Button>
              <Button
                onClick={onRunImages}
                disabled={runningImages || runningAll}
                size="lg"
                variant="outline"
                className="min-h-11 w-full whitespace-normal sm:w-auto"
              >
                {runningImages ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Buscando imágenes…
                  </>
                ) : (
                  <>
                    <ImageIcon className="mr-2 h-4 w-4" /> Buscar imágenes
                  </>
                )}
              </Button>
              <Button
                onClick={onRunTechEditorial}
                disabled={runningTechEditorial || runningAll}
                size="lg"
                variant="outline"
                className="min-h-11 w-full whitespace-normal sm:w-auto"
              >
                {runningTechEditorial ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Generando tech…
                  </>
                ) : (
                  <>
                    <Newspaper className="mr-2 h-4 w-4" /> Generar tech editorial
                  </>
                )}
              </Button>
            </div>
          )}
        </header>

        <StatCards
          totalCount={totalCount}
          todayCount={todayItems.length}
          last7={last7Days}
          lastRun={lastRun ?? null}
        />

        {currentDigest && (
          <Card className="mb-6 border-primary/20 bg-primary/5">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Radio className="h-4 w-4 text-primary" />
                Resumen ejecutivo del dia
              </CardTitle>
              <CardDescription>
                {currentDigest.model === "fallback"
                  ? "Generado con fallback local"
                  : "Generado con IA"}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="editorial-copy text-sm leading-relaxed text-foreground">
                {currentDigest.summary}
              </p>
              {Array.isArray(currentDigest.highlights) && currentDigest.highlights.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {currentDigest.highlights.map((h) => (
                    <Badge
                      key={h}
                      variant="outline"
                      className="max-w-full whitespace-normal break-words"
                    >
                      {h}
                    </Badge>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <CardTitle className="flex min-w-0 items-center gap-2">
                <CalendarDays className="h-5 w-5 text-primary" />
                Noticias del día
              </CardTitle>
              <CardDescription className="mt-1 capitalize leading-relaxed">
                {currentDate ? formatDay(currentDate) : "\u00A0"}
              </CardDescription>
            </div>
            <div className="grid w-full grid-cols-1 gap-2 min-[380px]:grid-cols-2 sm:flex sm:w-auto sm:items-center">
              <Button
                variant="outline"
                size="sm"
                onClick={goPrev}
                disabled={!canGoPrev}
                className="min-h-11 whitespace-normal"
              >
                <ChevronLeft className="mr-1 h-4 w-4" /> Día anterior
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={goNext}
                disabled={!canGoNext}
                className="min-h-11 whitespace-normal"
              >
                Día siguiente <ChevronRight className="ml-1 h-4 w-4" />
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {categories.length > 0 && (
              <div className="mb-3 flex flex-wrap gap-2">
                <button
                  onClick={() => setActiveCategory(null)}
                  className={`min-h-8 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                    activeCategory === null
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card hover:bg-accent"
                  }`}
                >
                  Todas ({todayItems.length})
                </button>
                {categories.map((cat) => {
                  const count = todayItems.filter((it) => (it.category || "Otros") === cat).length;
                  const active = activeCategory === cat;
                  return (
                    <button
                      key={cat}
                      onClick={() => setActiveCategory(active ? null : cat)}
                      className={`min-h-8 max-w-full rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : categoryColor(cat) + " hover:opacity-80"
                      }`}
                    >
                      {cat} ({count})
                    </button>
                  );
                })}
              </div>
            )}
            <div className="min-h-[320px]">
              {loading ? (
                <div className="flex items-center justify-center py-16 text-muted-foreground">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Cargando…
                </div>
              ) : filteredItems.length === 0 ? (
                <div className="py-16 text-center text-muted-foreground">
                  No hay noticias para este día.
                </div>
              ) : (
                <>
                  <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {visibleItems.map((it, idx) => {
                      const cleaned = cleanSummary(it.title, it.summary);
                      const eager = idx < 1;
                      return (
                        <article
                          key={it.id}
                          className="group flex min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-card transition-all hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-lg hover:shadow-primary/10"
                        >
                          <a
                            href={it.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="relative block aspect-[16/9] overflow-hidden bg-muted"
                          >
                            <img
                              src={optimizedNewsImage(it, 600, 360, 65)}
                              alt={it.title}
                              width={600}
                              height={360}
                              loading={eager ? "eager" : "lazy"}
                              decoding="async"
                              // @ts-expect-error non-standard but supported
                              fetchpriority={eager ? "high" : "low"}
                              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                              onError={(e) => {
                                const img = e.currentTarget as HTMLImageElement;
                                const fallback = fallbackNewsImage(it);
                                if (img.src !== fallback) img.src = fallback;
                                else img.style.display = "none";
                              }}
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-card/90 via-card/20 to-transparent" />
                            <Badge
                              variant="outline"
                              className={`absolute left-3 top-3 ${categoryColor(it.category)} backdrop-blur-sm`}
                            >
                              {(it.source || "").toUpperCase().slice(0, 18) ||
                                (it.category ?? "Otros")}
                            </Badge>
                          </a>
                          <div className="flex min-w-0 flex-1 flex-col p-4">
                            <div className="mb-2 flex min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground">
                              <Clock className="h-3 w-3" />
                              {new Date(it.sent_at).toLocaleTimeString("es-ES", {
                                hour: "2-digit",
                                minute: "2-digit",
                                timeZone: "America/Santiago",
                              })}
                              <span>·</span>
                              <span className="min-w-0 truncate">{it.source}</span>
                            </div>
                            <a
                              href={it.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="line-clamp-2 min-w-0 break-words text-base font-semibold leading-snug text-sky-300 hover:underline"
                            >
                              {it.title}
                            </a>
                            {cleaned && (
                              <p className="editorial-copy mt-2 line-clamp-3 flex-1 text-xs leading-relaxed text-muted-foreground">
                                {cleaned}
                              </p>
                            )}
                            <div className="mt-3 flex min-w-0 flex-col gap-3 border-t border-border pt-3 min-[380px]:flex-row min-[380px]:items-center min-[380px]:justify-between">
                              <div className="flex min-w-0 flex-wrap gap-1.5">
                                <Badge
                                  variant="outline"
                                  className={`${categoryColor(it.category)} text-[10px]`}
                                >
                                  {it.category || "Otros"}
                                </Badge>
                                <Badge
                                  variant="outline"
                                  title={it.signal_reason || undefined}
                                  className={`${signalBadgeClass(it.signal_level)} text-[10px]`}
                                >
                                  {signalLabel(it.signal_level)} · {it.signal_score}
                                </Badge>
                              </div>
                              <div className="flex shrink-0 flex-wrap items-center gap-2">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  asChild
                                  className="min-h-9 px-2 text-xs"
                                >
                                  <Link to="/reader/$itemId" params={{ itemId: it.id }}>
                                    <BookOpen className="h-3.5 w-3.5" /> Limpio
                                  </Link>
                                </Button>
                                <a
                                  href={it.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex min-h-9 items-center gap-1 rounded-md px-2 text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                                >
                                  Fuente <ExternalLink className="h-3 w-3" />
                                </a>
                              </div>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                  {visibleCount < filteredItems.length && (
                    <div className="mt-6 flex justify-center">
                      <Button
                        variant="outline"
                        className="min-h-11 whitespace-normal"
                        onClick={() => setVisibleCount((c) => c + 6)}
                      >
                        Ver más ({filteredItems.length - visibleCount} restantes)
                      </Button>
                    </div>
                  )}
                </>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
