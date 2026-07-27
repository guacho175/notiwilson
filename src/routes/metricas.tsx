import { createFileRoute } from "@tanstack/react-router";
import { useAction as useServerFn } from "@/hooks/use-action";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getRecentReportRuns } from "@/lib/report.functions";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAuth } from "@/hooks/use-auth";
import { useIsMobile } from "@/hooks/use-mobile";
import { requireSession } from "@/lib/auth-guard";
import { toast } from "sonner";
import {
  BarChart3,
  Loader2,
  TrendingUp,
  Newspaper,
  Activity,
  Star,
  ExternalLink,
} from "lucide-react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  Legend,
} from "recharts";

export const Route = createFileRoute("/metricas")({
  beforeLoad: requireSession,
  component: MetricasPage,
  head: () => ({
    meta: [
      { title: "Métricas — Tech Digest Bot" },
      { name: "description", content: "Estadísticas y análisis de noticias tecnológicas." },
    ],
  }),
});

type SentItem = {
  id: string;
  title: string;
  url: string;
  source: string;
  category: string | null;
  summary: string | null;
  sent_at: string;
};

type RunRow = { status: string; items_sent: number };

const CAT_COLORS: Record<string, string> = {
  IA: "#60a5fa",
  Cloud: "#38bdf8",
  Eventos: "#fbbf24",
  Otros: "#94a3b8",
};

const startOfDay = (d: Date) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
};

function MetricasPage() {
  const { user } = useAuth();
  const isMobile = useIsMobile();
  const fetchReportRuns = useServerFn(getRecentReportRuns);
  const [items, setItems] = useState<SentItem[]>([]);
  const [totalAvailable, setTotalAvailable] = useState(0);
  const [runs, setRuns] = useState<RunRow[]>([]);
  const [keywords, setKeywords] = useState<string[]>([]);
  const [activeTopic, setActiveTopic] = useState("OpenAI");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const since = new Date(Date.now() - 30 * 86400000).toISOString();
        const [itemsResult, totalResult, r] = await Promise.all([
          supabase
            .from("sent_items")
            .select("id,title,url,source,category,summary,sent_at")
            .gte("sent_at", since)
            .order("sent_at", { ascending: false })
            .limit(500),
          supabase.from("sent_items").select("id", { count: "exact", head: true }),
          fetchReportRuns({ data: { limit: 100 } }),
        ]);
        if (itemsResult.error) throw itemsResult.error;
        if (totalResult.error) throw totalResult.error;
        setItems((itemsResult.data as SentItem[]) || []);
        setTotalAvailable(totalResult.count || 0);
        setRuns((r as RunRow[]) || []);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "No se pudieron cargar las métricas");
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!user) {
      setKeywords([]);
      return;
    }
    supabase
      .from("user_alert_keywords")
      .select("keyword")
      .eq("is_active", true)
      .then(({ data, error }) => {
        if (error) {
          toast.error(error.message);
          return;
        }
        setKeywords((data || []).map((k) => k.keyword));
      });
  }, [user]);

  const topics = useMemo(() => {
    const base = ["OpenAI", "AWS", "Python", "Kubernetes", "Ciberseguridad"];
    return Array.from(new Set([...base, ...keywords])).slice(0, 16);
  }, [keywords]);

  const trendData = useMemo(() => {
    const now = startOfDay(new Date());
    const weeks = [3, 2, 1, 0].map((offset) => {
      const end = new Date(now.getTime() - offset * 7 * 86400000);
      const start = new Date(end.getTime() - 6 * 86400000);
      return { start, end, label: `${start.getDate()}/${start.getMonth() + 1}` };
    });
    const needle = activeTopic.toLowerCase();
    return weeks.map((w) => ({
      week: w.label,
      count: items.filter((it) => {
        const t = new Date(it.sent_at).getTime();
        const text = `${it.title} ${it.summary || ""} ${it.category || ""}`.toLowerCase();
        return t >= w.start.getTime() && t <= w.end.getTime() && text.includes(needle);
      }).length,
    }));
  }, [items, activeTopic]);

  const stats = useMemo(() => {
    const total = totalAvailable;
    const now = startOfDay(new Date()).getTime();
    const days30 = now - 29 * 86400000;
    const last30 = items.filter((i) => new Date(i.sent_at).getTime() >= days30);
    const avgDaily = last30.length / 30;

    // por día (30d)
    const byDay = new Map<number, number>();
    for (let i = 0; i < 30; i++) byDay.set(days30 + i * 86400000, 0);
    for (const it of last30) {
      const k = startOfDay(new Date(it.sent_at)).getTime();
      byDay.set(k, (byDay.get(k) || 0) + 1);
    }
    const daily = Array.from(byDay.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([t, v]) => ({
        date: new Date(t).toLocaleDateString("es-ES", { day: "2-digit", month: "short" }),
        count: v,
      }));

    // categorías
    const catMap = new Map<string, number>();
    for (const it of items) {
      const c = it.category || "Otros";
      catMap.set(c, (catMap.get(c) || 0) + 1);
    }
    const cats = Array.from(catMap.entries())
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);

    const dominant = cats[0]?.name || "—";

    // fuentes
    const srcMap = new Map<string, number>();
    for (const it of items) srcMap.set(it.source, (srcMap.get(it.source) || 0) + 1);
    const topSources = Array.from(srcMap.entries())
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 10);

    // estados de ejecución
    const runStatus = new Map<string, number>();
    for (const r of runs) runStatus.set(r.status, (runStatus.get(r.status) || 0) + 1);
    const statusData = Array.from(runStatus.entries()).map(([name, value]) => ({ name, value }));
    const successCount = runStatus.get("success") || 0;
    const successRate = runs.length ? Math.round((successCount / runs.length) * 100) : 0;

    // día más activo
    const allByDay = new Map<string, number>();
    for (const it of items) {
      const k = startOfDay(new Date(it.sent_at)).toLocaleDateString("es-ES");
      allByDay.set(k, (allByDay.get(k) || 0) + 1);
    }
    let busiestDay = "—";
    let busiestCount = 0;
    for (const [k, v] of allByDay) {
      if (v > busiestCount) {
        busiestCount = v;
        busiestDay = k;
      }
    }

    // top noticias relevantes: categorías prioritarias + con resumen, más recientes
    const priority: Record<string, number> = { IA: 3, Cloud: 2, Eventos: 1 };
    const relevant = [...items]
      .filter((i) => i.summary && i.summary.length > 40)
      .map((i) => ({
        ...i,
        score: (priority[i.category || ""] || 0) * 1000 + new Date(i.sent_at).getTime() / 1e10,
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);

    return {
      total,
      avgDaily,
      dominant,
      successRate,
      busiestDay,
      busiestCount,
      daily,
      cats,
      topSources,
      statusData,
      relevant,
    };
  }, [items, runs, totalAvailable]);

  if (loading) {
    return (
      <div className="container mx-auto flex max-w-6xl items-center justify-center px-4 py-20 text-muted-foreground">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Cargando métricas…
      </div>
    );
  }

  return (
    <div className="min-w-0 bg-gradient-to-b from-background to-muted/40">
      <div className="container mx-auto max-w-6xl space-y-6 px-4 py-6 sm:py-8">
        <header className="min-w-0">
          <h1 className="text-3xl font-bold tracking-tight">Métricas</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Análisis del flujo de noticias y desempeño del agente.
          </p>
        </header>

        {/* KPIs */}
        <div className="grid min-w-0 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <Kpi
            icon={<Newspaper className="h-4 w-4" />}
            label="Total noticias"
            value={stats.total}
          />
          <Kpi
            icon={<TrendingUp className="h-4 w-4" />}
            label="Promedio diario (30d)"
            value={stats.avgDaily.toFixed(1)}
          />
          <Kpi
            icon={<BarChart3 className="h-4 w-4" />}
            label="Categoría líder"
            value={stats.dominant}
          />
          <Kpi
            icon={<Activity className="h-4 w-4" />}
            label="Tasa de éxito"
            value={`${stats.successRate}%`}
          />
          <Kpi
            icon={<Star className="h-4 w-4" />}
            label="Día más activo"
            value={stats.busiestDay}
            sub={`${stats.busiestCount} noticias`}
          />
        </div>

        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <CardTitle>Tendencias por tema</CardTitle>
              <CardDescription>Apariciones en las ultimas 4 semanas.</CardDescription>
            </div>
            <Select value={activeTopic} onValueChange={setActiveTopic}>
              <SelectTrigger className="w-full sm:w-56">
                <SelectValue placeholder="Tema" />
              </SelectTrigger>
              <SelectContent>
                {topics.map((topic) => (
                  <SelectItem key={topic} value={topic}>
                    {topic}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </CardHeader>
          <CardContent className="h-72 min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trendData}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="week" stroke="hsl(var(--muted-foreground))" fontSize={11} />
                <YAxis stroke="hsl(var(--muted-foreground))" fontSize={11} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    background: "hsl(var(--card))",
                    border: "1px solid hsl(var(--border))",
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="count"
                  name={activeTopic}
                  stroke="#5eead4"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                  activeDot={{ r: 5 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <div className="grid min-w-0 gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Noticias por día (30 días)</CardTitle>
              <CardDescription>Volumen diario procesado.</CardDescription>
            </CardHeader>
            <CardContent className="h-72 min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={stats.daily}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="date" stroke="hsl(var(--muted-foreground))" fontSize={11} />
                  <YAxis
                    stroke="hsl(var(--muted-foreground))"
                    fontSize={11}
                    allowDecimals={false}
                  />
                  <Tooltip
                    contentStyle={{
                      background: "hsl(var(--card))",
                      border: "1px solid hsl(var(--border))",
                      borderRadius: 8,
                      fontSize: 12,
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="count"
                    stroke="#60a5fa"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                    activeDot={{ r: 5 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Distribución por categoría</CardTitle>
              <CardDescription>Sobre el total histórico.</CardDescription>
            </CardHeader>
            <CardContent className="h-72 min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={stats.cats}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={isMobile ? 38 : 50}
                    outerRadius={isMobile ? 68 : 90}
                    paddingAngle={2}
                  >
                    {stats.cats.map((c) => (
                      <Cell key={c.name} fill={CAT_COLORS[c.name] || "#94a3b8"} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      background: "hsl(var(--card))",
                      border: "1px solid hsl(var(--border))",
                      borderRadius: 8,
                      fontSize: 12,
                    }}
                  />
                  <Legend wrapperStyle={{ maxWidth: "100%", fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Top 10 fuentes</CardTitle>
              <CardDescription>Fuentes con más publicaciones.</CardDescription>
            </CardHeader>
            <CardContent className="h-80 min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={stats.topSources}
                  layout="vertical"
                  margin={{ left: isMobile ? 0 : 30, right: isMobile ? 8 : 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis type="number" stroke="hsl(var(--muted-foreground))" fontSize={11} />
                  <YAxis
                    type="category"
                    dataKey="name"
                    stroke="hsl(var(--muted-foreground))"
                    fontSize={11}
                    width={isMobile ? 72 : 110}
                  />
                  <Tooltip
                    contentStyle={{
                      background: "hsl(var(--card))",
                      border: "1px solid hsl(var(--border))",
                      borderRadius: 8,
                      fontSize: 12,
                    }}
                  />
                  <Bar dataKey="value" fill="#38bdf8" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Estado de ejecuciones</CardTitle>
              <CardDescription>Resumen de corridas del agente.</CardDescription>
            </CardHeader>
            <CardContent className="h-80 min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stats.statusData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="name" stroke="hsl(var(--muted-foreground))" fontSize={11} />
                  <YAxis
                    stroke="hsl(var(--muted-foreground))"
                    fontSize={11}
                    allowDecimals={false}
                  />
                  <Tooltip
                    contentStyle={{
                      background: "hsl(var(--card))",
                      border: "1px solid hsl(var(--border))",
                      borderRadius: 8,
                      fontSize: 12,
                    }}
                  />
                  <Bar dataKey="value" fill="#fbbf24" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Star className="h-5 w-5 text-amber-400" /> Noticias más relevantes
            </CardTitle>
            <CardDescription>Selección por prioridad de categoría y recencia.</CardDescription>
          </CardHeader>
          <CardContent>
            {stats.relevant.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">Sin noticias.</p>
            ) : (
              <ul className="divide-y divide-border">
                {stats.relevant.map((it) => (
                  <li
                    key={it.id}
                    className="flex min-w-0 flex-col gap-3 py-3 sm:flex-row sm:items-start sm:justify-between"
                  >
                    <div className="min-w-0 flex-1">
                      <a
                        href={it.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="line-clamp-2 break-words text-sm font-semibold text-sky-300 hover:underline sm:line-clamp-1"
                      >
                        {it.title}
                      </a>
                      {it.summary && (
                        <p className="editorial-copy mt-1 line-clamp-2 break-words text-xs text-muted-foreground">
                          {it.summary}
                        </p>
                      )}
                      <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
                        <span className="min-w-0 break-words">{it.source}</span>
                        <span>·</span>
                        <span>{new Date(it.sent_at).toLocaleDateString("es-ES")}</span>
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <Badge variant="outline" className="text-[10px]">
                        {it.category || "Otros"}
                      </Badge>
                      <a
                        href={it.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex size-11 items-center justify-center rounded-md text-muted-foreground hover:text-primary focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Kpi({
  icon,
  label,
  value,
  sub,
}: {
  icon: React.ReactNode;
  label: string;
  value: React.ReactNode;
  sub?: string;
}) {
  return (
    <Card className="min-w-0">
      <CardHeader className="pb-2">
        <CardDescription className="flex min-w-0 items-center gap-1.5">
          <span className="shrink-0">{icon}</span>
          <span className="min-w-0 truncate">{label}</span>
        </CardDescription>
        <CardTitle className="break-words text-2xl">{value}</CardTitle>
      </CardHeader>
      {sub && <CardContent className="text-xs text-muted-foreground">{sub}</CardContent>}
    </Card>
  );
}
