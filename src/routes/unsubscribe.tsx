import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { CheckCircle2, Loader2, MailX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { unsubscribeFromNewsletter } from "@/lib/newsletter-subscriptions";

type UnsubscribeSearch = { token?: string };

export const Route = createFileRoute("/unsubscribe")({
  validateSearch: (search: Record<string, unknown>): UnsubscribeSearch => ({
    token: typeof search.token === "string" ? search.token : undefined,
  }),
  component: UnsubscribePage,
  head: () => ({ meta: [{ title: "Cancelar suscripción · NotiWilson" }] }),
});

function UnsubscribePage() {
  const { token } = Route.useSearch();
  const [state, setState] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [message, setMessage] = useState("");

  async function unsubscribe() {
    if (!token) return;
    setState("loading");
    try {
      const result = await unsubscribeFromNewsletter(token);
      setMessage(result.message || "Tu suscripción fue cancelada.");
      setState("success");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo cancelar la suscripción.");
      setState("error");
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-[#050b18] px-4 py-16 text-white">
      <section className="w-full max-w-lg rounded-3xl border border-white/10 bg-slate-950/70 p-6 text-center shadow-2xl shadow-sky-950/40 sm:p-10">
        {state === "success" ? (
          <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-400" />
        ) : (
          <MailX className="mx-auto h-12 w-12 text-sky-300" />
        )}
        <h1 className="mt-5 text-3xl font-bold tracking-tight">
          {state === "success" ? "Suscripción cancelada" : "Cancelar resumen Tech"}
        </h1>
        <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-slate-300">
          {message ||
            (token
              ? "Confirma que quieres dejar de recibir los correos de noticias de NotiWilson."
              : "Este enlace no contiene un identificador de suscripción válido.")}
        </p>
        <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
          {state !== "success" && token && (
            <Button onClick={unsubscribe} disabled={state === "loading"} className="min-h-11">
              {state === "loading" && <Loader2 className="h-4 w-4 animate-spin" />}
              Cancelar suscripción
            </Button>
          )}
          <Button
            asChild
            variant="outline"
            className="min-h-11 border-white/15 bg-white/5 text-white"
          >
            <Link to="/">Volver a las noticias</Link>
          </Button>
        </div>
      </section>
    </main>
  );
}
