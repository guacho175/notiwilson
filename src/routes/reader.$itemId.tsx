import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useAction as useServerFn } from "@/hooks/use-action";
import { getReaderArticle, type ReaderArticle } from "@/lib/reader.functions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ArrowLeft, ExternalLink, Loader2 } from "lucide-react";
import { newsImageSrcSet, optimizedNewsImage } from "@/lib/news-image";

export const Route = createFileRoute("/reader/$itemId")({
  component: ReaderPage,
  head: () => ({ meta: [{ title: "Lectura limpia · NotiWilson" }] }),
});

// Cache de cliente a nivel de módulo: persiste entre montajes mientras la pestaña
// siga viva. Evita que al volver a un artículo ya visto se muestre de nuevo el spinner.
const articleCache = new Map<string, ReaderArticle>();

function ReaderPage() {
  const { itemId } = Route.useParams();
  const loadReader = useServerFn(getReaderArticle);
  const [article, setArticle] = useState<ReaderArticle | null>(
    () => articleCache.get(itemId) ?? null,
  );
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(() => !articleCache.has(itemId));

  useEffect(() => {
    const cachedArticle = articleCache.get(itemId);
    setArticle(cachedArticle ?? null);
    setLoading(!cachedArticle);
    setError(null);
    loadReader({ data: { itemId } })
      .then((res) => {
        articleCache.set(itemId, res.article);
        setArticle(res.article);
        setError(null);
      })
      .catch((e) => {
        if (!cachedArticle)
          setError(e instanceof Error ? e.message : "No se pudo cargar el articulo");
      })
      .finally(() => setLoading(false));
  }, [itemId, loadReader]);

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_top,rgba(14,165,233,.12),transparent_34%),linear-gradient(180deg,#071126,#050b18)]">
      <div className="container mx-auto max-w-3xl px-4 py-8">
        {/* Nav */}
        <div className="mb-6 flex items-center justify-between gap-3">
          <Button variant="ghost" asChild>
            <Link to="/resumen-tech">
              <ArrowLeft className="h-4 w-4" /> Volver
            </Link>
          </Button>
          {article && (
            <Button variant="outline" asChild>
              <a href={article.url} target="_blank" rel="noopener noreferrer">
                Fuente <ExternalLink className="h-4 w-4" />
              </a>
            </Button>
          )}
        </div>

        <Card className="overflow-hidden">
          {/* Imagen del artículo */}
          {article?.image_url && (
            <div className="w-full h-56 sm:h-72 overflow-hidden bg-muted">
              <img
                src={optimizedNewsImage(
                  {
                    id: itemId,
                    title: article.title,
                    category: null,
                    image_url: article.image_url,
                  },
                  1000,
                  600,
                  76,
                )}
                srcSet={newsImageSrcSet(
                  {
                    id: itemId,
                    title: article.title,
                    category: null,
                    image_url: article.image_url,
                  },
                  [560, 760, 1000],
                  0.6,
                  76,
                )}
                sizes="(max-width: 768px) 100vw, 768px"
                alt={article.title}
                width={1000}
                height={600}
                loading="eager"
                decoding="async"
                className="w-full h-full object-cover"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.display = "none";
                }}
              />
            </div>
          )}

          <CardHeader className="pb-3">
            {article?.status !== "success" && (
              <Badge variant="outline" className="w-fit mb-2">
                {article?.status === "summary" ? "Resumen disponible" : "Vista parcial"}
              </Badge>
            )}
            <CardTitle className="text-2xl leading-tight">
              {article?.title || "Lectura limpia"}
            </CardTitle>
            {article?.byline && <p className="text-sm text-muted-foreground">{article.byline}</p>}
          </CardHeader>

          <CardContent>
            {loading ? (
              <div className="flex flex-col items-center justify-center py-16 gap-3 text-muted-foreground">
                <Loader2 className="h-6 w-6 animate-spin" />
                <p className="text-sm">Cargando articulo...</p>
              </div>
            ) : error ? (
              <div className="rounded-md border border-destructive/40 bg-destructive/10 p-4">
                <p className="text-sm font-medium text-destructive">Error al cargar el articulo</p>
                <p className="mt-1 text-xs text-muted-foreground">{error}</p>
                {article?.url && (
                  <a
                    href={article.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 block text-xs text-primary underline"
                  >
                    Leer en la fuente original
                  </a>
                )}
              </div>
            ) : !article ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                No se pudo cargar el articulo.
              </p>
            ) : article.content_html ? (
              <div
                className="reader-content"
                lang="es"
                dangerouslySetInnerHTML={{ __html: article.content_html }}
              />
            ) : (article.content_text || "").trim() ? (
              <div className="space-y-6">
                <article
                  lang="es"
                  className="editorial-copy space-y-4 text-base leading-7 text-foreground"
                >
                  {(article.content_text || "")
                    .split(/\n{2,}/)
                    .map((p) => p.trim())
                    .filter(Boolean)
                    .slice(0, 80)
                    .map((p, idx) => (
                      <p key={idx}>{p}</p>
                    ))}
                </article>
                {article.status === "summary" && (
                  <p className="border-t border-border pt-4 text-sm text-muted-foreground">
                    La fuente no permitió recuperar el cuerpo completo. Este resumen conserva la
                    información disponible en NotiWilson.
                  </p>
                )}
              </div>
            ) : (
              <div className="py-8 space-y-3">
                {article.excerpt && (
                  <p lang="es" className="editorial-copy text-sm text-foreground/80">
                    {article.excerpt}
                  </p>
                )}
                <div className="text-center">
                  <p className="text-sm text-muted-foreground mb-2">
                    El texto completo no esta disponible en NotiWilson.
                  </p>
                  <a
                    href={article.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-primary underline"
                  >
                    Leer en la fuente original
                  </a>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
