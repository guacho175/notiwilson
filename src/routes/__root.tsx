import {
  Outlet,
  Link,
  createRootRoute,
  HeadContent,
  useRouter,
  useRouterState,
} from "@tanstack/react-router";
import { useEffect } from "react";
import { Toaster } from "@/components/ui/sonner";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/app-sidebar";
import { AuthProvider, useAuth } from "@/hooks/use-auth";
import { MouseGradient } from "@/components/mouse-gradient";
import { Button } from "@/components/ui/button";
import { Linkedin, Github, ArrowLeft, Loader2, LockKeyhole } from "lucide-react";
import logoUrl from "@/assets/notiwilson-logo.svg";
import siteVersion from "@/generated/siteVersion.json";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Resumen noticas TI" },
      {
        name: "description",
        content:
          "Automated tech news bot that collects, summarizes, and delivers reports via Telegram.",
      },
      { name: "author", content: "NotiWilson" },
      { property: "og:title", content: "Resumen noticas TI" },
      {
        property: "og:description",
        content:
          "Automated tech news bot that collects, summarizes, and delivers reports via Telegram.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:site", content: "@NotiWilson" },
      { name: "twitter:title", content: "Resumen noticas TI" },
      {
        name: "twitter:description",
        content:
          "Automated tech news bot that collects, summarizes, and delivers reports via Telegram.",
      },
    ],
  }),
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
});

function RootComponent() {
  return (
    <>
      <HeadContent />
      <AuthProvider>
        <AppShell />
      </AuthProvider>
    </>
  );
}

function AppShell() {
  const router = useRouter();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { loading, user } = useAuth();
  const isAuthPage = ["/login", "/register", "/forgot-password", "/reset-password"].includes(
    pathname,
  );
  const isPublicPage =
    pathname === "/" ||
    pathname === "/resumen-tech" ||
    pathname.startsWith("/noticias/") ||
    pathname.startsWith("/reader/");

  useEffect(() => {
    if (user && isPublicPage) {
      void router.preloadRoute({ to: "/reportes" });
    }
  }, [isPublicPage, router, user]);

  if (isAuthPage) {
    return (
      <>
        <MouseGradient />
        <main className="relative z-10 min-h-screen">
          <Outlet />
        </main>
        <Toaster />
      </>
    );
  }

  if (isPublicPage) {
    return (
      <>
        <PublicHeader isAuthenticated={Boolean(user)} />
        <main className="min-h-[calc(100vh-8rem)]">
          <Outlet />
        </main>
        <PublicFooter />
        <Toaster />
      </>
    );
  }

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-muted-foreground">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" />
        Verificando sesión…
      </div>
    );
  }

  return (
    <SidebarProvider>
      <MouseGradient />
      <div className="relative z-10 flex min-h-screen w-full min-w-0">
        <AppSidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <AppHeader />
          <main className="min-w-0 flex-1">
            <Outlet />
          </main>

          <footer className="min-w-0 border-t border-border bg-card px-4 py-3 text-center text-xs text-muted-foreground">
            <div className="mx-auto flex max-w-6xl flex-col items-center justify-center gap-2 sm:flex-row sm:flex-wrap sm:gap-x-4 sm:gap-y-2">
              <span className="min-w-0 max-w-full text-balance leading-relaxed">
                © {new Date().getFullYear()} NotiWilson · Reportes automáticos 08:00 y 18:00 (hora
                de Chile) · {siteVersion.version}
              </span>
              <div className="flex shrink-0 items-center gap-1">
                <a
                  href="https://www.linkedin.com/in/christian-galindez/"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="LinkedIn de Christian Galíndez"
                  className="flex size-11 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                >
                  <Linkedin className="h-4 w-4" />
                </a>
                <a
                  href="https://github.com/guacho175"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="GitHub de Christian Galíndez"
                  className="flex size-11 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                >
                  <Github className="h-4 w-4" />
                </a>
              </div>
            </div>
          </footer>
        </div>
      </div>
      <Toaster />
    </SidebarProvider>
  );
}

function AppHeader() {
  const router = useRouter();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const canGoBack = pathname !== "/reportes" && pathname !== "/login" && pathname !== "/register";

  return (
    <header className="sticky top-0 z-30 flex h-14 min-w-0 items-center gap-2 border-b border-border bg-background/80 px-3 backdrop-blur sm:gap-3 sm:px-4">
      <SidebarTrigger className="size-11 shrink-0" />
      {canGoBack && (
        <Button
          variant="ghost"
          size="icon"
          aria-label="Volver"
          className="size-11 shrink-0"
          onClick={() => {
            if (window.history.length > 1) router.history.back();
            else router.navigate({ to: "/reportes" });
          }}
        >
          <ArrowLeft className="h-4 w-4" />
        </Button>
      )}
      <Link
        to="/reportes"
        className="flex min-w-0 items-center gap-2 transition-opacity hover:opacity-80 md:hidden"
      >
        <img src={logoUrl} alt="NotiWilson" width={28} height={28} className="h-7 w-7" />
        <span className="truncate text-sm font-semibold tracking-tight">NotiWilson</span>
      </Link>
    </header>
  );
}

function PublicHeader({ isAuthenticated }: { isAuthenticated: boolean }) {
  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#050b18]/90 text-white backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link to="/" className="flex min-w-0 items-center gap-3">
          <img src={logoUrl} alt="NotiWilson" width={34} height={34} className="h-9 w-9" />
          <div className="min-w-0">
            <span className="block truncate text-sm font-bold tracking-tight">NotiWilson</span>
            <span className="block truncate text-[10px] uppercase tracking-[0.16em] text-sky-300">
              Inteligencia tecnológica
            </span>
          </div>
        </Link>
        <nav className="flex items-center gap-2">
          <Link
            to="/"
            className="hidden rounded-full px-3 py-2 text-sm text-slate-300 transition hover:bg-white/5 hover:text-white md:inline-flex"
          >
            Análisis
          </Link>
          <Button
            asChild
            size="sm"
            className="rounded-full bg-sky-400 text-slate-950 hover:bg-sky-300"
          >
            <Link to={isAuthenticated ? "/reportes" : "/login"}>
              <LockKeyhole className="h-3.5 w-3.5" />
              {isAuthenticated ? "Ir al panel" : "Administrar"}
            </Link>
          </Button>
        </nav>
      </div>
    </header>
  );
}

function PublicFooter() {
  return (
    <footer className="border-t border-white/10 bg-[#050b18] px-4 py-6 text-center text-xs text-slate-500">
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 sm:flex-row">
        <span>© {new Date().getFullYear()} NotiWilson · Edición tecnológica en español</span>
        <div className="flex items-center gap-2">
          <a
            href="https://www.linkedin.com/in/christian-galindez/"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="LinkedIn de Christian Galíndez"
            className="rounded-md p-2 transition hover:bg-white/5 hover:text-sky-300"
          >
            <Linkedin className="h-4 w-4" />
          </a>
          <a
            href="https://github.com/guacho175"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="GitHub de Christian Galíndez"
            className="rounded-md p-2 transition hover:bg-white/5 hover:text-sky-300"
          >
            <Github className="h-4 w-4" />
          </a>
        </div>
      </div>
    </footer>
  );
}
