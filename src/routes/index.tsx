import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  ExternalLink,
  Loader2,
  Mail,
  Radio,
  Sparkles,
} from "lucide-react";
import {
  getPublicDailyNews,
  type PublicDigestItem,
  type PublicDailyDigest,
} from "@/lib/public-digest";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { fallbackNewsImage, newsImageSrcSet, optimizedNewsImage } from "@/lib/news-image";
import { subscribeToNewsletter } from "@/lib/newsletter-subscriptions";
import { toast } from "sonner";

type PublicNewsSearch = { date?: string };

export const Route = createFileRoute("/")({
  validateSearch: (search: Record<string, unknown>): PublicNewsSearch => ({
    date:
      typeof search.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(search.date)
        ? search.date
        : undefined,
  }),
  loaderDeps: ({ search }) => ({ date: search.date }),
  loader: ({ deps }) => getPublicDailyNews(deps.date),
  component: PublicNewsPage,
  head: () => ({
    meta: [
      { title: "NotiWilson — Noticias relevantes de tecnología" },
      {
        name: "description",
        content:
          "Noticias relevantes de tecnología clasificadas por nivel de señal, con resumen diario y archivo por fecha.",
      },
    ],
  }),
});

const formatDate = (dateKey: string) =>
  new Intl.DateTimeFormat("es-CL", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "America/Santiago",
  }).format(new Date(`${dateKey}T12:00:00-04:00`));

const formatTime = (value: string) =>
  new Intl.DateTimeFormat("es-CL", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Santiago",
  }).format(new Date(value));

const chileDateKey = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Santiago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

const addDateKey = (dateKey: string, days: number) => {
  const date = new Date(`${dateKey}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

const fallbackDigest = (items: PublicDigestItem[], date: string): PublicDailyDigest | null => {
  if (!items.length) return null;
  const highlights = items.slice(0, 3).map((item) => item.title);
  return {
    digest_date: date,
    summary:
      items.length === 1
        ? `La noticia tecnológica más relevante de la jornada es: ${highlights[0]}.`
        : `La jornada tecnológica está marcada por ${highlights.join("; ")}.`,
    highlights,
    model: "fallback",
    generated_at: null,
  };
};

function NewsCard({ item }: { item: PublicDigestItem }) {
  return (
    <Link
      to="/reader/$itemId"
      params={{ itemId: item.id }}
      aria-label={`Leer ${item.title}`}
      className="group block min-w-0 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 focus-visible:ring-offset-4 focus-visible:ring-offset-[#050b18]"
    >
      <article className="flex h-full min-w-0 flex-col overflow-hidden rounded-2xl border border-white/10 bg-slate-950/55 shadow-[0_20px_80px_-40px_rgba(14,165,233,0.45)] backdrop-blur transition duration-300 group-hover:-translate-y-1 group-hover:border-sky-400/50 group-hover:shadow-sky-950/60">
        <div className="relative aspect-[16/10] overflow-hidden bg-slate-900">
          <img
            src={optimizedNewsImage(item, 720, 450)}
            srcSet={newsImageSrcSet(item, [400, 560, 720])}
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
            alt=""
            width={720}
            height={450}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.04]"
            onError={(event) => {
              const fallback = fallbackNewsImage(item);
              if (event.currentTarget.src !== fallback) event.currentTarget.src = fallback;
            }}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-transparent to-transparent" />
          <Badge className="absolute left-4 top-4 border-sky-300/25 bg-slate-950/75 text-sky-200 backdrop-blur">
            {item.category || "Tecnología"}
          </Badge>
        </div>
        <div className="flex flex-1 flex-col p-5">
          <div className="mb-3 flex min-w-0 items-center gap-2 text-[11px] uppercase tracking-[0.14em] text-slate-400">
            <Clock3 className="h-3.5 w-3.5 shrink-0 text-sky-300" />
            <span>{formatTime(item.sent_at)}</span>
            <span className="h-1 w-1 shrink-0 rounded-full bg-sky-400" />
            <span className="truncate">{item.source}</span>
          </div>
          <h3 className="text-xl font-semibold leading-tight text-white transition-colors group-hover:text-sky-300">
            {item.title}
          </h3>
          {item.summary && (
            <p className="editorial-copy mt-3 line-clamp-3 flex-1 text-sm leading-6 text-slate-300/80">
              {item.summary}
            </p>
          )}
          <div className="mt-5 flex items-center justify-between border-t border-white/10 pt-4 text-sm">
            <span className="text-slate-400">Señal {item.signal_score}/100</span>
            <span className="inline-flex items-center gap-1.5 font-medium text-sky-300">
              Leer <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </span>
          </div>
        </div>
      </article>
    </Link>
  );
}

function NewsletterSignup() {
  const [email, setEmail] = useState("");
  const [frequency, setFrequency] = useState<"once_daily" | "twice_daily">("twice_daily");
  const [company, setCompany] = useState("");
  const [state, setState] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [message, setMessage] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setState("loading");
    setMessage("");
    try {
      const result = await subscribeToNewsletter({ email, frequency, company });
      setMessage(result.message || "Suscripción guardada.");
      setState("success");
      setEmail("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo guardar la suscripción.");
      setState("error");
    }
  }

  return (
    <section id="suscribirse" className="mx-auto max-w-7xl px-4 pt-12 sm:px-6 sm:pt-16 lg:px-8">
      <div className="overflow-hidden rounded-3xl border border-sky-300/20 bg-[radial-gradient(circle_at_top_right,rgba(217,70,239,.14),transparent_38%),linear-gradient(135deg,rgba(14,165,233,.14),rgba(15,23,42,.82))] p-5 shadow-2xl shadow-sky-950/30 sm:p-8 lg:p-10">
        <div className="grid gap-8 lg:grid-cols-[0.8fr_1.2fr] lg:items-center">
          <div className="text-center lg:text-left">
            <span className="inline-flex items-center gap-2 rounded-full border border-sky-300/20 bg-sky-400/10 px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.18em] text-sky-200">
              <Mail className="h-3.5 w-3.5" /> Resumen por correo
            </span>
            <h2 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">
              Lo importante de Tech, directo a tu bandeja.
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-slate-300 sm:text-base lg:mx-0">
              Recibe solo noticias tecnológicas relevantes, priorizadas por nivel de señal. Sin
              cuenta y con cancelación en un clic.
            </p>
          </div>

          <form
            onSubmit={submit}
            className="rounded-2xl border border-white/10 bg-[#050b18]/70 p-4 sm:p-6"
          >
            <label className="block text-sm font-medium text-slate-200" htmlFor="newsletter-email">
              Tu correo
            </label>
            <div className="mt-2 flex flex-col gap-3 sm:flex-row">
              <input
                id="newsletter-email"
                type="email"
                required
                maxLength={254}
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="nombre@empresa.cl"
                className="min-h-12 min-w-0 flex-1 rounded-xl border border-white/15 bg-slate-950 px-4 text-white outline-none transition placeholder:text-slate-600 focus:border-sky-300 focus:ring-2 focus:ring-sky-300/20"
              />
              <Button
                type="submit"
                disabled={state === "loading"}
                className="min-h-12 bg-gradient-to-r from-sky-400 to-fuchsia-500 px-6 text-slate-950 hover:from-sky-300 hover:to-fuchsia-400"
              >
                {state === "loading" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Mail className="h-4 w-4" />
                )}
                Suscribirme
              </Button>
            </div>

            <fieldset className="mt-4">
              <legend className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-400">
                Frecuencia
              </legend>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-4 text-sm text-slate-200 transition has-[:checked]:border-sky-300/60 has-[:checked]:bg-sky-400/10">
                  <input
                    type="radio"
                    name="newsletter-frequency"
                    value="once_daily"
                    checked={frequency === "once_daily"}
                    onChange={() => setFrequency("once_daily")}
                    className="accent-sky-400"
                  />
                  Una vez, en la mañana
                </label>
                <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-4 text-sm text-slate-200 transition has-[:checked]:border-sky-300/60 has-[:checked]:bg-sky-400/10">
                  <input
                    type="radio"
                    name="newsletter-frequency"
                    value="twice_daily"
                    checked={frequency === "twice_daily"}
                    onChange={() => setFrequency("twice_daily")}
                    className="accent-sky-400"
                  />
                  Mañana y tarde
                </label>
              </div>
            </fieldset>

            <div className="absolute -left-[9999px]" aria-hidden="true">
              <label htmlFor="newsletter-company">Empresa</label>
              <input
                id="newsletter-company"
                name="company"
                tabIndex={-1}
                autoComplete="off"
                value={company}
                onChange={(event) => setCompany(event.target.value)}
              />
            </div>

            {message && (
              <p
                role="status"
                className={`mt-4 flex items-start gap-2 text-sm ${
                  state === "success" ? "text-emerald-300" : "text-rose-300"
                }`}
              >
                {state === "success" && <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />}
                {message}
              </p>
            )}
            <p className="mt-3 text-xs leading-5 text-slate-500">
              No enviamos correos si no hay noticias nuevas en la edición.
            </p>
          </form>
        </div>
      </div>
    </section>
  );
}

function PublicNewsPage() {
  const response = Route.useLoaderData() as Awaited<ReturnType<typeof getPublicDailyNews>>;
  const {
    date,
    items: initialItems,
    digest: storedDigest,
    availableDates,
    pagination: initialPagination,
  } = response.data;
  const [items, setItems] = useState(initialItems);
  const [pagination, setPagination] = useState(initialPagination);
  const [loadingMore, setLoadingMore] = useState(false);
  const [category, setCategory] = useState("all");
  const digest = storedDigest || fallbackDigest(items, date);
  const featured = items[0];
  const categories = useMemo(
    () => Array.from(new Set(items.map((item) => item.category || "Otros"))).sort(),
    [items],
  );
  const selectedIndex = availableDates.indexOf(date);
  const olderDate =
    selectedIndex >= 0
      ? availableDates[selectedIndex + 1] || null
      : availableDates.find((availableDate) => availableDate < date) || null;
  const newerDate = date < chileDateKey() ? addDateKey(date, 1) : null;
  const filtered = items.filter(
    (item) => category === "all" || (item.category || "Otros") === category,
  );
  const gridItems = category === "all" ? filtered.slice(1) : filtered;

  useEffect(() => {
    setItems(initialItems);
    setPagination(initialPagination);
    setCategory("all");
  }, [date, initialItems, initialPagination]);

  const loadMore = async () => {
    if (loadingMore || !pagination.hasMore) return;
    setLoadingMore(true);
    try {
      const next = await getPublicDailyNews(date, pagination.page + 1, pagination.limit);
      setItems((current) => {
        const known = new Set(current.map((item) => item.id));
        return [...current, ...next.data.items.filter((item) => !known.has(item.id))];
      });
      setPagination(next.data.pagination);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudieron cargar más noticias");
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <div className="min-h-screen overflow-hidden bg-[#050b18] text-white">
      <section className="relative isolate border-b border-white/10">
        <div className="absolute inset-0 -z-20 bg-[radial-gradient(circle_at_14%_18%,rgba(14,165,233,.22),transparent_30%),radial-gradient(circle_at_82%_15%,rgba(139,92,246,.18),transparent_32%),linear-gradient(180deg,#071126,#050b18)]" />
        <div className="absolute inset-x-0 bottom-0 -z-10 h-40 bg-gradient-to-t from-[#050b18] to-transparent" />
        <div className="mx-auto grid max-w-7xl gap-10 px-4 pb-14 pt-12 sm:px-6 sm:pb-20 sm:pt-16 lg:grid-cols-[0.82fr_1.18fr] lg:items-end lg:px-8 lg:pt-20">
          <div className="max-w-xl text-center lg:text-left">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-sky-300/20 bg-sky-400/10 px-3 py-1.5 text-xs font-medium uppercase tracking-[0.18em] text-sky-200">
              <Radio className="h-3.5 w-3.5" /> Selección relevante
            </div>
            <h1 className="text-balance text-4xl font-black leading-[0.98] tracking-[-0.045em] sm:text-6xl lg:text-7xl">
              Tecnología que merece tu atención.
            </h1>
            <p className="mx-auto mt-6 max-w-lg text-base leading-7 text-slate-300 sm:text-lg lg:mx-0">
              Noticias de tecnología clasificadas por relevancia y nivel de señal para separar lo
              importante del ruido.
            </p>
            <div className="mt-7 flex flex-wrap items-center justify-center gap-3 text-sm text-slate-400 lg:justify-start">
              <span className="inline-flex items-center gap-2">
                <Clock3 className="h-4 w-4 text-sky-300" /> Actualización automática
              </span>
              <span className="h-1 w-1 rounded-full bg-slate-600" />
              <span>Lectura pública, sin registro</span>
            </div>
          </div>

          {featured && (
            <Link
              to="/reader/$itemId"
              params={{ itemId: featured.id }}
              aria-label={`Leer noticia destacada: ${featured.title}`}
              className="group relative block min-h-[360px] overflow-hidden rounded-[1.75rem] border border-white/15 bg-slate-900 shadow-2xl shadow-sky-950/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 sm:min-h-[460px]"
            >
              <img
                src={optimizedNewsImage(featured, 1000, 650)}
                srcSet={newsImageSrcSet(featured, [720, 1000, 1400], 0.65, 76)}
                sizes="(max-width: 1024px) 100vw, 58vw"
                alt=""
                width={1000}
                height={650}
                loading="eager"
                decoding="async"
                fetchPriority="high"
                className="absolute inset-0 h-full w-full object-cover transition duration-700 group-hover:scale-[1.03]"
                onError={(event) => {
                  const fallback = fallbackNewsImage(featured);
                  if (event.currentTarget.src !== fallback) event.currentTarget.src = fallback;
                }}
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#050b18] via-[#050b18]/45 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 p-6 sm:p-9">
                <div className="mb-4 flex flex-wrap items-center gap-2 text-xs uppercase tracking-[0.15em] text-sky-200">
                  <span>Destacada</span>
                  <span className="h-1 w-1 rounded-full bg-sky-300" />
                  <span>{featured.category || "Tecnología"}</span>
                </div>
                <h2 className="max-w-3xl text-balance text-2xl font-bold leading-tight text-white transition-colors group-hover:text-sky-200 sm:text-4xl">
                  {featured.title}
                </h2>
                {featured.summary && (
                  <p className="editorial-copy mt-4 line-clamp-2 max-w-2xl text-sm leading-6 text-slate-200 sm:text-base">
                    {featured.summary}
                  </p>
                )}
                <span className="mt-6 inline-flex items-center gap-2 rounded-full bg-sky-400 px-5 py-2.5 text-sm font-medium text-slate-950 transition group-hover:bg-sky-300">
                  Leer noticia <BookOpen className="h-4 w-4" />
                </span>
              </div>
            </Link>
          )}
        </div>
      </section>

      <NewsletterSignup />

      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
        <div className="grid gap-6 border-b border-white/10 pb-8 lg:grid-cols-[280px_minmax(0,1fr)] lg:items-stretch">
          <div className="flex flex-col justify-between rounded-2xl border border-white/10 bg-white/[0.03] p-5">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-sky-300">
                Archivo diario
              </p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight">Noticias del día</h2>
              <p className="mt-2 capitalize text-sm leading-6 text-slate-400">{formatDate(date)}</p>
            </div>
            <div className="mt-6 grid grid-cols-2 gap-2">
              {olderDate ? (
                <Button
                  asChild
                  variant="outline"
                  className="border-white/15 bg-white/5 text-white hover:bg-white/10"
                >
                  <Link to="/" search={{ date: olderDate }}>
                    <ChevronLeft className="h-4 w-4" /> Anterior
                  </Link>
                </Button>
              ) : (
                <Button disabled variant="outline" className="border-white/10 bg-white/[0.02]">
                  <ChevronLeft className="h-4 w-4" /> Anterior
                </Button>
              )}
              {newerDate ? (
                <Button
                  asChild
                  variant="outline"
                  className="border-white/15 bg-white/5 text-white hover:bg-white/10"
                >
                  <Link to="/" search={{ date: newerDate }}>
                    Siguiente <ChevronRight className="h-4 w-4" />
                  </Link>
                </Button>
              ) : (
                <Button disabled variant="outline" className="border-white/10 bg-white/[0.02]">
                  Siguiente <ChevronRight className="h-4 w-4" />
                </Button>
              )}
            </div>
          </div>

          <article
            id="resumen"
            className="scroll-mt-24 rounded-2xl border border-sky-300/20 bg-[linear-gradient(135deg,rgba(14,165,233,.12),rgba(79,70,229,.10))] p-5 sm:p-7"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-sky-200">
                <Sparkles className="h-4 w-4" /> Resumen de la jornada
              </p>
              {digest && (
                <span className="text-xs text-slate-400">
                  {digest.model === "fallback" ? "Resumen automático" : "Generado con IA"}
                </span>
              )}
            </div>
            {digest ? (
              <>
                <p className="editorial-copy mt-4 text-base leading-7 text-slate-100 sm:text-lg">
                  {digest.summary}
                </p>
                {digest.highlights && digest.highlights.length > 0 && (
                  <ul className="mt-5 grid gap-2 text-sm text-slate-300 sm:grid-cols-2">
                    {digest.highlights.slice(0, 4).map((highlight) => (
                      <li key={highlight} className="flex min-w-0 gap-2">
                        <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-sky-300" />
                        <span className="line-clamp-2">{highlight}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            ) : (
              <p className="mt-4 text-sm leading-6 text-slate-400">
                No hay noticias suficientes para resumir esta fecha.
              </p>
            )}
          </article>
        </div>

        <div className="my-7 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="inline-flex items-center gap-2 text-sm text-slate-400">
            <CalendarDays className="h-4 w-4 text-sky-300" /> {items.length} noticias cargadas
          </p>
          <label className="flex items-center gap-3 text-sm text-slate-300">
            <span>Filtrar categoría</span>
            <select
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              className="min-h-11 rounded-xl border border-white/15 bg-slate-950 px-3 text-sm text-white outline-none transition focus:border-sky-300 focus:ring-2 focus:ring-sky-300/20"
            >
              <option value="all">Todas</option>
              {categories.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
        </div>

        {gridItems.length ? (
          <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
            {gridItems.map((item) => (
              <NewsCard key={item.id} item={item} />
            ))}
          </div>
        ) : featured && category === "all" ? null : (
          <div className="rounded-2xl border border-dashed border-white/15 px-6 py-16 text-center text-slate-400">
            No hay noticias disponibles para esta selección.
          </div>
        )}

        {pagination.hasMore && (
          <div className="mt-8 flex justify-center">
            <Button
              type="button"
              variant="outline"
              disabled={loadingMore}
              onClick={() => void loadMore()}
              className="border-sky-300/30 bg-sky-400/10 text-sky-100 hover:bg-sky-400/20"
            >
              {loadingMore && <Loader2 className="h-4 w-4 animate-spin" />}
              Cargar más noticias
            </Button>
          </div>
        )}

        <div className="mt-12 flex justify-center">
          <Button
            variant="outline"
            asChild
            className="border-white/15 bg-white/5 text-white hover:bg-white/10"
          >
            <a href="https://t.me/wilson_noticia_bot" target="_blank" rel="noopener noreferrer">
              Seguir NotiWilson en Telegram <ExternalLink className="h-4 w-4" />
            </a>
          </Button>
        </div>
      </section>
    </div>
  );
}
