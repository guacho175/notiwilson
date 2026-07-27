import { createFileRoute, Link } from "@tanstack/react-router";
import { useAction as useServerFn } from "@/hooks/use-action";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getRecentReportRuns } from "@/lib/report.functions";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Loader2,
  CheckCircle2,
  AlertCircle,
  Clock,
  ExternalLink,
  Search,
  Calendar,
  BookOpen,
} from "lucide-react";
import { signalBadgeClass, signalLabel } from "@/lib/signal";
import { requireSession } from "@/lib/auth-guard";
import { toast } from "sonner";

export const Route = createFileRoute("/historial")({
  beforeLoad: requireSession,
  component: HistorialPage,
  head: () => ({
    meta: [
      { title: "Historial — Tech Digest Bot" },
      { name: "description", content: "Historial completo de ejecuciones y noticias enviadas." },
    ],
  }),
});

type RunRow = {
  id: string;
  started_at: string;
  finished_at: string | null;
  items_sent: number;
  status: string;
};

type SentItem = {
  id: string;
  title: string;
  url: string;
  source: string;
  category: string | null;
  sent_at: string;
  signal_level: string;
  signal_score: number;
};

const statusIcon = (s: string) => {
  if (s === "success") return <CheckCircle2 className="h-4 w-4 text-green-500" />;
  if (s === "failed") return <AlertCircle className="h-4 w-4 text-destructive" />;
  return <Clock className="h-4 w-4 text-amber-500" />;
};

const fmtDuration = (start: string, end: string | null) => {
  if (!end) return "—";
  const ms = new Date(end).getTime() - new Date(start).getTime();
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
  return `${(ms / 60000).toFixed(1)}min`;
};

const PAGE_SIZE = 25;

function HistorialPage() {
  const fetchReportRuns = useServerFn(getRecentReportRuns);
  const [runs, setRuns] = useState<RunRow[]>([]);
  const [items, setItems] = useState<SentItem[]>([]);
  const [loadingRuns, setLoadingRuns] = useState(true);
  const [loadingItems, setLoadingItems] = useState(true);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [category, setCategory] = useState<string>("all");
  const [categoryOptions, setCategoryOptions] = useState<string[]>([]);
  const [signal, setSignal] = useState<string>("all");
  const [page, setPage] = useState(0);
  const [totalItems, setTotalItems] = useState(0);

  useEffect(() => {
    (async () => {
      try {
        const r = await fetchReportRuns({ data: { limit: 50 } });
        setRuns((r as RunRow[]) || []);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "No se pudo cargar el historial");
      } finally {
        setLoadingRuns(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoadingItems(true);
      try {
        let query = supabase
          .from("sent_items")
          .select("id,title,url,source,category,sent_at,signal_level,signal_score", {
            count: "exact",
          })
          .order("sent_at", { ascending: false })
          .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
        if (category !== "all") {
          query =
            category === "Otros"
              ? query.or("category.is.null,category.eq.Otros")
              : query.eq("category", category);
        }
        if (signal !== "all") query = query.eq("signal_level", signal);
        if (debouncedSearch) {
          const safeSearch = debouncedSearch
            .replace(/[^\p{L}\p{N}\s._-]/gu, " ")
            .replace(/\s+/g, " ")
            .slice(0, 80);
          if (safeSearch) {
            query = query.or(`title.ilike.%${safeSearch}%,source.ilike.%${safeSearch}%`);
          }
        }
        const result = await query;
        if (result.error) throw result.error;
        if (cancelled) return;
        const nextItems = (result.data || []) as SentItem[];
        setItems(nextItems);
        setTotalItems(result.count || 0);
        setCategoryOptions((current) =>
          Array.from(
            new Set([...current, ...nextItems.map((item) => item.category || "Otros")]),
          ).sort(),
        );
      } catch (error) {
        if (!cancelled) {
          toast.error(error instanceof Error ? error.message : "No se pudo cargar el archivo");
        }
      } finally {
        if (!cancelled) setLoadingItems(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [page, category, signal, debouncedSearch]);

  const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));

  return (
    <div className="min-w-0 bg-gradient-to-b from-background to-muted/40">
      <div className="container mx-auto max-w-6xl space-y-6 px-4 py-6 sm:py-8">
        <header className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Historial</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Ejecuciones del agente y archivo completo de noticias enviadas.
          </p>
        </header>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Calendar className="h-5 w-5 text-primary" /> Últimas ejecuciones
            </CardTitle>
            <CardDescription>Estado, duración e items enviados por corrida.</CardDescription>
          </CardHeader>
          <CardContent>
            {loadingRuns ? (
              <div className="flex items-center justify-center py-10 text-muted-foreground">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Cargando…
              </div>
            ) : runs.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">Sin ejecuciones.</p>
            ) : (
              <div className="overflow-x-auto">
                <Table className="min-w-[520px]">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Estado</TableHead>
                      <TableHead>Inicio</TableHead>
                      <TableHead>Duración</TableHead>
                      <TableHead className="text-right">Items</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {runs.map((r) => (
                      <TableRow key={r.id}>
                        <TableCell>
                          <span className="inline-flex items-center gap-1.5 capitalize">
                            {statusIcon(r.status)} {r.status}
                          </span>
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {new Date(r.started_at).toLocaleString("es-ES")}
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {fmtDuration(r.started_at, r.finished_at)}
                        </TableCell>
                        <TableCell className="text-right font-medium">{r.items_sent}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
            <div className="min-w-0">
              <CardTitle>Archivo de noticias</CardTitle>
              <CardDescription>{totalItems} resultados</CardDescription>
            </div>
            <div className="flex w-full min-w-0 flex-col gap-3 lg:w-auto">
              <div className="relative w-full lg:max-w-xs">
                <Search className="absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Buscar título o fuente…"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(0);
                  }}
                  className="min-h-11 w-full pl-8"
                />
              </div>
              <div className="flex min-w-0 flex-wrap gap-1.5">
                <button
                  onClick={() => {
                    setCategory("all");
                    setPage(0);
                  }}
                  className={`min-h-8 rounded-full border px-3 py-1 text-xs ${
                    category === "all"
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card hover:bg-accent"
                  }`}
                >
                  Todas
                </button>
                {categoryOptions.map((c) => (
                  <button
                    key={c}
                    onClick={() => {
                      setCategory(c);
                      setPage(0);
                    }}
                    className={`min-h-8 max-w-full rounded-full border px-3 py-1 text-xs ${
                      category === c
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card hover:bg-accent"
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
              <div className="flex min-w-0 flex-wrap gap-1.5">
                {[
                  ["all", "Todas senales"],
                  ["high", "Alta"],
                  ["medium", "Media"],
                  ["low", "Baja"],
                ].map(([value, label]) => (
                  <button
                    key={value}
                    onClick={() => {
                      setSignal(value);
                      setPage(0);
                    }}
                    className={`min-h-8 rounded-full border px-3 py-1 text-xs ${
                      signal === value
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card hover:bg-accent"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {loadingItems ? (
              <div className="flex items-center justify-center py-10 text-muted-foreground">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Cargando…
              </div>
            ) : items.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">Sin resultados.</p>
            ) : (
              <>
                <ul className="divide-y divide-border">
                  {items.map((it) => (
                    <li
                      key={it.id}
                      className="flex min-w-0 flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 flex-1">
                        <a
                          href={it.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="line-clamp-2 break-words text-sm font-medium text-sky-300 hover:underline sm:line-clamp-1"
                        >
                          {it.title}
                        </a>
                        <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
                          <span>{new Date(it.sent_at).toLocaleString("es-ES")}</span>
                          <span>·</span>
                          <span className="min-w-0 break-words">{it.source}</span>
                        </div>
                      </div>
                      <Badge variant="outline" className="w-fit text-[10px] sm:shrink-0">
                        {it.category || "Otros"}
                      </Badge>
                      <Badge
                        variant="outline"
                        className={`w-fit text-[10px] sm:shrink-0 ${signalBadgeClass(it.signal_level)}`}
                      >
                        {signalLabel(it.signal_level)} · {it.signal_score}
                      </Badge>
                      <Link
                        to="/reader/$itemId"
                        params={{ itemId: it.id }}
                        className="flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:text-primary focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                        title="Leer limpio"
                      >
                        <BookOpen className="h-3.5 w-3.5" />
                      </Link>
                      <a
                        href={it.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:text-primary focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </li>
                  ))}
                </ul>
                <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <span className="text-xs text-muted-foreground">
                    Página {page + 1} de {totalPages}
                  </span>
                  <div className="grid grid-cols-2 gap-2 sm:flex">
                    <Button
                      variant="outline"
                      size="sm"
                      className="min-h-11"
                      disabled={page === 0}
                      onClick={() => setPage((p) => Math.max(0, p - 1))}
                    >
                      Anterior
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="min-h-11"
                      disabled={page >= totalPages - 1}
                      onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                    >
                      Siguiente
                    </Button>
                  </div>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
