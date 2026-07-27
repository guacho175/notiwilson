import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { getPublicArticle, type PublicTechNewsArticle } from "@/lib/public-news";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { newsImageSrcSet, optimizedNewsImage } from "@/lib/news-image";

export const Route = createFileRoute("/noticias/$slug")({
  loader: ({ params }) => getPublicArticle(params.slug),
  component: PublicArticlePage,
  head: ({ loaderData }) => articleHead(loaderData),
});

const formatDate = (value: string | null, includeTime = false) => {
  if (!value) return null;
  return new Intl.DateTimeFormat("es-CL", {
    day: "numeric",
    month: "long",
    year: "numeric",
    ...(includeTime ? { hour: "2-digit", minute: "2-digit" } : {}),
    timeZone: "America/Santiago",
  }).format(new Date(value));
};

function articleHead(article: PublicTechNewsArticle | undefined) {
  if (!article) return { meta: [{ title: "Análisis tecnológico — NotiWilson" }] };
  const title = article.seo_title || article.title;
  const description = article.seo_description || article.summary || "";
  const canonical =
    article.canonical_url || `https://noticias-orby-nexdigital.vercel.app/noticias/${article.slug}`;
  const image = article.image_url || undefined;
  const structuredData = {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    headline: article.title,
    description,
    image: image ? [image] : undefined,
    datePublished: article.published_at || article.generated_at || undefined,
    dateModified: article.updated_at || article.generated_at || undefined,
    author: {
      "@type": "Organization",
      name: article.byline || "Redacción Orbynex",
    },
    publisher: {
      "@type": "Organization",
      name: "NotiWilson",
      url: "https://noticias-orby-nexdigital.vercel.app",
    },
    mainEntityOfPage: canonical,
    keywords: article.tags?.length ? article.tags.join(", ") : undefined,
  };

  return {
    meta: [
      { title },
      { name: "description", content: description },
      { name: "author", content: article.byline || "Redacción Orbynex" },
      { property: "og:type", content: "article" },
      { property: "og:title", content: article.og_title || title },
      { property: "og:description", content: article.og_description || description },
      ...(image ? [{ property: "og:image", content: image }] : []),
      { property: "og:url", content: canonical },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: article.og_title || title },
      { name: "twitter:description", content: article.og_description || description },
      ...(image ? [{ name: "twitter:image", content: image }] : []),
    ],
    links: [{ rel: "canonical", href: canonical }],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify(structuredData),
      },
    ],
  };
}

function ArticleBody({ body }: { body: string | null }) {
  if (!body?.trim()) {
    return <p className="text-slate-300">Este análisis todavía no tiene contenido disponible.</p>;
  }

  return (
    <div className="editorial-copy space-y-6 text-[1.05rem] leading-8 text-slate-200">
      {body
        .split(/\n{2,}/)
        .map((block) => block.trim())
        .filter(Boolean)
        .map((block, index) => {
          if (/^#{1,3}\s+/.test(block)) {
            return (
              <h2 key={index} className="pt-5 text-2xl font-bold tracking-tight text-white">
                {block.replace(/^#{1,3}\s+/, "")}
              </h2>
            );
          }
          return <p key={index}>{block}</p>;
        })}
    </div>
  );
}

function PublicArticlePage() {
  const article = Route.useLoaderData();
  const published = formatDate(article.published_at || article.generated_at);
  const updated = formatDate(article.updated_at || article.generated_at, true);

  return (
    <div className="min-h-screen bg-[#050b18] text-white">
      <article lang="es">
        <header className="relative isolate overflow-hidden border-b border-white/10">
          <div className="absolute inset-0 -z-20 bg-[radial-gradient(circle_at_top_right,rgba(14,165,233,.2),transparent_38%)]" />
          <div className="absolute inset-0 -z-10 bg-gradient-to-b from-[#050b18]/65 via-[#050b18]/85 to-[#050b18]" />
          <div className="mx-auto max-w-4xl px-4 pb-12 pt-8 sm:px-6 sm:pb-16 sm:pt-12">
            <Button variant="ghost" asChild className="mb-8 -ml-3 text-slate-300 hover:text-white">
              <Link to="/">
                <ArrowLeft className="h-4 w-4" /> Volver a noticias
              </Link>
            </Button>
            <div className="mb-5 flex flex-wrap items-center gap-3 text-xs uppercase tracking-[0.16em] text-sky-200">
              <Badge className="border-sky-300/25 bg-sky-400/10 text-sky-200">
                {article.category || "Tecnología"}
              </Badge>
              {published && <span>{published}</span>}
              {article.byline && <span>{article.byline}</span>}
            </div>
            <h1 className="text-balance text-4xl font-black leading-[1.04] tracking-[-0.04em] sm:text-6xl">
              {article.title}
            </h1>
            {article.summary && (
              <p className="editorial-copy mt-6 max-w-3xl text-lg leading-8 text-slate-200 sm:text-xl">
                {article.summary}
              </p>
            )}
          </div>
        </header>

        <div className="mx-auto grid max-w-5xl gap-10 px-4 py-10 sm:px-6 sm:py-14 lg:grid-cols-[minmax(0,1fr)_220px]">
          <div>
            {article.image_url && (
              <img
                src={optimizedNewsImage(article, 1400, 875, 78)}
                srcSet={newsImageSrcSet(article, [720, 1000, 1400], 0.625, 78)}
                sizes="(max-width: 1024px) 100vw, 780px"
                alt={article.image_alt || article.title}
                width={1000}
                height={620}
                loading="eager"
                decoding="async"
                className="mb-10 aspect-[16/10] w-full rounded-2xl border border-white/10 object-cover shadow-2xl shadow-sky-950/40"
              />
            )}
            <ArticleBody body={article.body || article.article_body} />
            {article.tags?.length > 0 && (
              <div className="mt-10 flex flex-wrap gap-2" aria-label="Etiquetas">
                {article.tags.map((tag: string) => (
                  <Badge key={tag} className="border-white/10 bg-white/5 text-slate-300">
                    {tag}
                  </Badge>
                ))}
              </div>
            )}
            {article.related_articles?.length > 0 && (
              <section className="mt-12 border-t border-white/10 pt-8">
                <h2 className="text-2xl font-bold text-white">Noticias y análisis relacionados</h2>
                <ul className="mt-5 space-y-3">
                  {article.related_articles.map((related: { slug: string; title: string }) => (
                    <li key={related.slug}>
                      <Link
                        to="/noticias/$slug"
                        params={{ slug: related.slug }}
                        className="text-sky-300 underline-offset-4 hover:underline"
                      >
                        {related.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>

          <aside className="h-fit rounded-2xl border border-white/10 bg-white/[0.04] p-5 lg:sticky lg:top-24">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-sky-300">
              Fuentes
            </p>
            <div className="mt-3 space-y-4">
              {(article.sources?.length
                ? article.sources
                : [{ label: article.source, url: article.source_url }]
              ).map((source: { label: string; url: string }) => (
                <a
                  key={source.url}
                  href={source.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block text-sm font-medium text-white transition hover:text-sky-300"
                >
                  {source.label} <ExternalLink className="ml-1 inline h-3.5 w-3.5" />
                </a>
              ))}
            </div>
            {updated && (
              <p className="mt-6 border-t border-white/10 pt-4 text-xs leading-5 text-slate-400">
                Actualizada el {updated}, hora de Chile.
              </p>
            )}
          </aside>
        </div>
      </article>
    </div>
  );
}
