import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CalendarDays,
  Clock3,
  ExternalLink,
  Loader2,
  Radio,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getPublicDigest, type PublicDigestItem } from "@/lib/public-digest";
import { signalBadgeClass, signalLabel } from "@/lib/signal";
import { fallbackNewsImage, newsImageSrcSet, optimizedNewsImage } from "@/lib/news-image";
import { toast } from "sonner";

export const Route = createFileRoute("/resumen-tech")({
  loader: async () => await getPublicDigest(1, 18),
  component: PublicDigestPage,
  head: () => ({
    meta: [
      { title: "Resumen tecnológico diario · NotiWilson" },
      {
        name: "description",
        content: "Noticias diarias de IA, cloud y tecnología seleccionadas por NotiWilson.",
      },
    ],
  }),
});

const formatter = new Intl.DateTimeFormat("es-CL", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "America/Santiago",
});

function chileDateKey(value: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "America/Santiago",
  }).formatToParts(new Date(value));
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value || "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function formatDay(key: string) {
  return formatter.format(new Date(`${key}T12:00:00-04:00`));
}

function categoryClass(category: string | null) {
  switch (category) {
    case "IA":
      return "border-violet-300/25 bg-violet-400/10 text-violet-200";
    case "Cloud":
      return "border-sky-300/25 bg-sky-400/10 text-sky-200";
    case "Eventos":
      return "border-amber-300/25 bg-amber-400/10 text-amber-200";
    default:
      return "border-white/15 bg-white/5 text-slate-300";
  }
}

function cleanSummary(title: string, summary: string | null) {
  if (!summary) return "";
  const normalize = (text: string) =>
    text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
  const first = summary.split(/(?<=[.!?])\s+/)[0] || "";
  return first && normalize(first).startsWith(normalize(title).slice(0, 50))
    ? summary.slice(first.length).trim()
    : summary;
}

function PublicDigestPage() {
  const response = Route.useLoaderData() as Awaited<ReturnType<typeof getPublicDigest>>;
  const [items, setItems] = useState(response.data);
  const [pagination, setPagination] = useState(response.pagination);
  const [loadingMore, setLoadingMore] = useState(false);
  const days = useMemo(
    () => Array.from(new Set(items.map((item) => chileDateKey(item.sent_at)))),
    [items],
  );
  const [dayIndex, setDayIndex] = useState(0);
  const [category, setCategory] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(9);
  const selectedDay = days[dayIndex] || null;
  const dayItems = items.filter((item) => chileDateKey(item.sent_at) === selectedDay);
  const categories = Array.from(new Set(dayItems.map((item) => item.category || "Otros"))).sort();
  const filteredItems = dayItems.filter(
    (item) => !category || (item.category || "Otros") === category,
  );
  const visibleItems = filteredItems.slice(0, visibleCount);

  useEffect(() => {
    setCategory(null);
    setVisibleCount(9);
  }, [dayIndex]);

  useEffect(() => setVisibleCount(9), [category]);

  const loadMoreEditions = async () => {
    if (loadingMore || !pagination.hasMore) return;
    setLoadingMore(true);
    try {
      const next = await getPublicDigest(pagination.page + 1, pagination.limit);
      setItems((current) => {
        const known = new Set(current.map((item) => item.id));
        return [...current, ...next.data.filter((item) => !known.has(item.id))];
      });
      setPagination(next.pagination);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudieron cargar más ediciones");
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <div className="min-h-screen overflow-hidden bg-[#050b18] text-white">
      <section className="relative isolate border-b border-white/10">
        <div className="absolute inset-0 -z-20 bg-[radial-gradient(circle_at_10%_20%,rgba(14,165,233,.2),transparent_32%),radial-gradient(circle_at_90%_0%,rgba(124,58,237,.2),transparent_30%),linear-gradient(180deg,#071126,#050b18)]" />
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
          <div className="max-w-3xl">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-sky-300/20 bg-sky-400/10 px-3 py-1.5 text-xs font-medium uppercase tracking-[0.18em] text-sky-200">
              <Radio className="h-3.5 w-3.5" /> Señal diaria
            </div>
            <h1 className="text-balance text-4xl font-black leading-[0.98] tracking-[-0.045em] sm:text-6xl">
              Lo importante del día, sin ruido.
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-7 text-slate-300 sm:text-lg">
              El mismo flujo tecnológico de NotiWilson, publicado en modo lectura: IA, cloud,
              software y eventos ordenados por fecha y relevancia.
            </p>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <div className="mb-7 flex flex-col gap-5 border-b border-white/10 pb-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-sky-300">
              <CalendarDays className="h-4 w-4" /> Noticias del día
            </p>
            <h2 className="mt-2 text-2xl font-bold capitalize tracking-tight sm:text-3xl">
              {selectedDay ? formatDay(selectedDay) : "Sin publicaciones"}
            </h2>
            <p className="mt-2 text-sm text-slate-400">
              {dayItems.length}{" "}
              {dayItems.length === 1 ? "noticia publicada" : "noticias publicadas"}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <Button
              type="button"
              variant="outline"
              disabled={dayIndex >= days.length - 1}
              onClick={() => setDayIndex((index) => Math.min(index + 1, days.length - 1))}
              className="border-white/15 bg-white/5 text-white hover:bg-white/10"
            >
              <ArrowLeft className="h-4 w-4" /> Día anterior
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={dayIndex === 0}
              onClick={() => setDayIndex((index) => Math.max(index - 1, 0))}
              className="border-white/15 bg-white/5 text-white hover:bg-white/10"
            >
              Día siguiente <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {categories.length > 0 && (
          <div className="mb-7 flex flex-wrap gap-2" aria-label="Filtrar noticias por categoría">
            <button
              type="button"
              onClick={() => setCategory(null)}
              className={`rounded-full border px-4 py-2 text-sm transition ${
                category === null
                  ? "border-sky-300 bg-sky-300 text-slate-950"
                  : "border-white/15 text-slate-300 hover:border-sky-300/50 hover:text-white"
              }`}
            >
              Todas ({dayItems.length})
            </button>
            {categories.map((item) => {
              const count = dayItems.filter(
                (newsItem) => (newsItem.category || "Otros") === item,
              ).length;
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => setCategory(category === item ? null : item)}
                  className={`rounded-full border px-4 py-2 text-sm transition ${
                    category === item
                      ? "border-sky-300 bg-sky-300 text-slate-950"
                      : categoryClass(item)
                  }`}
                >
                  {item} ({count})
                </button>
              );
            })}
          </div>
        )}

        {visibleItems.length > 0 ? (
          <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
            {visibleItems.map((item, index) => {
              const summary = cleanSummary(item.title, item.summary);
              const image = optimizedNewsImage(item, 720, 405);
              return (
                <article
                  key={item.id}
                  className="group flex min-w-0 flex-col overflow-hidden rounded-2xl border border-white/10 bg-slate-950/55 shadow-[0_20px_80px_-40px_rgba(14,165,233,0.45)] backdrop-blur transition duration-300 hover:-translate-y-1 hover:border-sky-400/40"
                >
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="relative block aspect-video overflow-hidden bg-slate-900"
                  >
                    <img
                      src={image}
                      srcSet={newsImageSrcSet(item, [400, 560, 720], 9 / 16)}
                      sizes="(max-width: 768px) 100vw, (max-width: 1280px) 50vw, 33vw"
                      alt={item.title}
                      width={720}
                      height={405}
                      loading={index === 0 ? "eager" : "lazy"}
                      decoding="async"
                      className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.04]"
                      onError={(event) => {
                        const fallback = fallbackNewsImage(item);
                        if (event.currentTarget.src !== fallback)
                          event.currentTarget.src = fallback;
                        else event.currentTarget.style.display = "none";
                      }}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-transparent to-transparent" />
                    <Badge className={`absolute left-4 top-4 ${categoryClass(item.category)}`}>
                      {item.category || "Otros"}
                    </Badge>
                  </a>
                  <div className="flex flex-1 flex-col p-5">
                    <div className="mb-3 flex items-center gap-2 text-[11px] uppercase tracking-[0.14em] text-slate-400">
                      <Clock3 className="h-3.5 w-3.5 text-sky-300" />
                      <span>
                        {new Date(item.sent_at).toLocaleTimeString("es-CL", {
                          hour: "2-digit",
                          minute: "2-digit",
                          timeZone: "America/Santiago",
                        })}
                      </span>
                      <span className="h-1 w-1 rounded-full bg-slate-600" />
                      <span className="truncate">{item.source}</span>
                    </div>
                    <h3 className="text-xl font-semibold leading-tight text-white">{item.title}</h3>
                    {summary && (
                      <p className="editorial-copy mt-3 line-clamp-4 flex-1 text-sm leading-6 text-slate-300/80">
                        {summary}
                      </p>
                    )}
                    <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
                      <Badge
                        variant="outline"
                        title={item.signal_reason || undefined}
                        className={`${signalBadgeClass(item.signal_level)} text-[10px]`}
                      >
                        {signalLabel(item.signal_level)} · {item.signal_score}
                      </Badge>
                      <div className="flex items-center gap-2">
                        <Button
                          asChild
                          size="sm"
                          className="rounded-full bg-sky-400 text-slate-950 hover:bg-sky-300"
                        >
                          <Link to="/reader/$itemId" params={{ itemId: item.id }}>
                            <BookOpen className="h-3.5 w-3.5" /> Lectura limpia
                          </Link>
                        </Button>
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Abrir fuente de ${item.title}`}
                          className="inline-flex size-9 items-center justify-center rounded-full border border-white/15 text-slate-300 transition hover:border-sky-300/50 hover:text-white"
                        >
                          <ExternalLink className="h-4 w-4" />
                        </a>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-white/15 px-6 py-16 text-center text-slate-400">
            No hay noticias disponibles para este día.
          </div>
        )}

        {visibleCount < filteredItems.length && (
          <div className="mt-8 flex justify-center">
            <Button
              variant="outline"
              onClick={() => setVisibleCount((count) => count + 9)}
              className="border-white/15 bg-white/5 text-white hover:bg-white/10"
            >
              Ver más ({filteredItems.length - visibleCount} restantes)
            </Button>
          </div>
        )}
        {pagination.hasMore && (
          <div className="mt-5 flex justify-center">
            <Button
              variant="outline"
              disabled={loadingMore}
              onClick={() => void loadMoreEditions()}
              className="border-sky-300/30 bg-sky-400/10 text-sky-100 hover:bg-sky-400/20"
            >
              {loadingMore && <Loader2 className="h-4 w-4 animate-spin" />}
              Cargar ediciones anteriores
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}
