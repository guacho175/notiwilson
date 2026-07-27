import { useEffect, useMemo, useState } from "react";
import {
  Newspaper,
  CheckCircle2,
  AlertCircle,
  Clock,
  CalendarClock,
  TrendingUp,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";

type Run = {
  started_at: string;
  finished_at: string | null;
  items_sent: number;
  status: string;
};

// Contador animado sin framer-motion: usa requestAnimationFrame con easing easeOutCubic.
// Reemplaza useMotionValue/useTransform/animate para no cargar framer-motion en la home.
function AnimatedNumber({ value, className }: { value: number; className?: string }) {
  const [display, setDisplay] = useState(0);
  useEffect(() => {
    let raf = 0;
    const duration = 1200;
    const start = performance.now();
    const ease = (t: number) => 1 - Math.pow(1 - t, 3);
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      setDisplay(Math.floor(value * ease(t)));
      if (t < 1) raf = requestAnimationFrame(tick);
      else setDisplay(value);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <span className={className}>{display.toLocaleString("es-ES")}</span>;
}

// Sparkline en SVG inline (antes recharts AreaChart). Misma estética: línea + relleno
// con degradado vertical. Elimina recharts (~100 kB) del bundle de la home.
function Sparkline({ data, color }: { data: number[]; color: string }) {
  const w = 100;
  const h = 48;
  const pad = 2;
  const { line, area, gid } = useMemo(() => {
    const max = Math.max(1, ...data);
    const n = data.length;
    const stepX = n > 1 ? (w - pad * 2) / (n - 1) : 0;
    const pts = data.map((v, i) => {
      const x = pad + i * stepX;
      const y = h - pad - (v / max) * (h - pad * 2);
      return [x, y] as const;
    });
    const line = pts
      .map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`)
      .join(" ");
    const lastX = pad + (n - 1) * stepX;
    const area = `${line} L${lastX.toFixed(1)} ${h - pad} L${pad} ${h - pad} Z`;
    const gid = `grad-${color.replace("#", "")}`;
    return { line, area, gid };
  }, [data, color]);

  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" height={h} preserveAspectRatio="none">
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={0.55} />
          <stop offset="100%" stopColor={color} stopOpacity={0} />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${gid})`} stroke="none" />
      <path
        d={line}
        fill="none"
        stroke={color}
        strokeWidth={2}
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

export function StatCards({
  totalCount,
  todayCount,
  last7,
  lastRun,
}: {
  totalCount: number;
  todayCount: number;
  last7: { day: string; count: number }[];
  lastRun: Run | null;
}) {
  const weekTotal = useMemo(() => last7.reduce((a, b) => a + b.count, 0), [last7]);
  const trend = useMemo(() => {
    if (last7.length < 2) return 0;
    const half = Math.floor(last7.length / 2);
    const prev = last7.slice(0, half).reduce((a, b) => a + b.count, 0) || 1;
    const curr = last7.slice(half).reduce((a, b) => a + b.count, 0);
    return Math.round(((curr - prev) / prev) * 100);
  }, [last7]);

  const lastDurationSec = lastRun?.finished_at
    ? Math.max(
        0,
        Math.round(
          (new Date(lastRun.finished_at).getTime() - new Date(lastRun.started_at).getTime()) / 1000,
        ),
      )
    : null;

  const statusMeta = (() => {
    if (!lastRun) return { label: "—", icon: Clock, color: "text-muted-foreground" };
    if (lastRun.status === "success")
      return { label: "Success", icon: CheckCircle2, color: "text-emerald-400" };
    if (lastRun.status === "failed")
      return { label: "Failed", icon: AlertCircle, color: "text-rose-400" };
    if (lastRun.status === "partial")
      return { label: "Partial", icon: AlertCircle, color: "text-amber-400" };
    return { label: lastRun.status, icon: Clock, color: "text-amber-400" };
  })();
  const StatusIcon = statusMeta.icon;

  const cards = [
    {
      key: "total",
      title: "Noticias totales",
      accent: "from-primary/30 via-primary/5 to-transparent",
      ring: "ring-primary/20",
      glow: "shadow-[0_8px_40px_-12px_hsl(var(--primary)/0.45)]",
      icon: <Newspaper className="h-4 w-4" />,
      iconBg: "bg-primary/15 text-primary",
      body: (
        <>
          <div className="flex min-w-0 flex-wrap items-end justify-between gap-3">
            <AnimatedNumber
              value={totalCount}
              className="min-w-0 break-words text-4xl font-bold tracking-tight"
            />
            <div className="flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-400">
              <Sparkles className="h-3 w-3" />
              Hoy +{todayCount}
            </div>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">Acumulado en la base</p>
        </>
      ),
    },
    {
      key: "run",
      title: "Última ejecución",
      accent: "from-emerald-500/25 via-emerald-500/5 to-transparent",
      ring: "ring-emerald-500/20",
      glow: "shadow-[0_8px_40px_-12px_rgba(16,185,129,0.4)]",
      icon: <CheckCircle2 className="h-4 w-4" />,
      iconBg: "bg-emerald-500/15 text-emerald-400",
      body: (
        <>
          <div className="flex min-w-0 items-center gap-2">
            <StatusIcon className={cn("h-6 w-6", statusMeta.color)} />
            <span className="min-w-0 truncate text-2xl font-semibold">{statusMeta.label}</span>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            {lastRun ? (
              <>
                <span>
                  {new Date(lastRun.started_at).toLocaleString("es-ES", {
                    day: "2-digit",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                    timeZone: "America/Santiago",
                  })}
                </span>
                <span>·</span>
                <span className="text-foreground/80">{lastRun.items_sent} items</span>
                {lastDurationSec !== null && (
                  <>
                    <span>·</span>
                    <span>{lastDurationSec}s</span>
                  </>
                )}
              </>
            ) : (
              <span>Sin ejecuciones aún</span>
            )}
          </div>
        </>
      ),
    },
    {
      key: "trend",
      title: "Actividad 7 días",
      accent: "from-sky-500/25 via-sky-500/5 to-transparent",
      ring: "ring-sky-500/20",
      glow: "shadow-[0_8px_40px_-12px_rgba(14,165,233,0.4)]",
      icon: <CalendarClock className="h-4 w-4" />,
      iconBg: "bg-sky-500/15 text-sky-400",
      body: (
        <>
          <div className="flex min-w-0 flex-wrap items-end justify-between gap-3">
            <AnimatedNumber
              value={weekTotal}
              className="min-w-0 break-words text-3xl font-bold tracking-tight"
            />
            <div
              className={cn(
                "flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium",
                trend >= 0 ? "bg-emerald-500/10 text-emerald-400" : "bg-rose-500/10 text-rose-400",
              )}
            >
              <TrendingUp className={cn("h-3 w-3", trend < 0 && "rotate-180")} />
              {trend >= 0 ? "+" : ""}
              {trend}%
            </div>
          </div>
          <div className="-mx-1 mt-1">
            <Sparkline data={last7.map((d) => d.count)} color="#38bdf8" />
          </div>
        </>
      ),
    },
  ];

  return (
    <>
      <style>{`@keyframes nwCardIn{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:translateY(0)}}`}</style>
      <div className="mb-6 grid min-w-0 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((c, i) => (
          <div
            key={c.key}
            style={{
              animation: "nwCardIn 0.5s cubic-bezier(0.22,1,0.36,1) both",
              animationDelay: `${i * 0.08}s`,
            }}
          >
            <div
              className={cn(
                "group relative h-full min-w-0 overflow-hidden rounded-2xl border border-border bg-card/60 p-4 ring-1 backdrop-blur-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-xl sm:p-5",
                c.ring,
                c.glow,
              )}
            >
              <div
                className={cn(
                  "pointer-events-none absolute inset-0 bg-gradient-to-br opacity-80 transition-opacity group-hover:opacity-100",
                  c.accent,
                )}
              />
              <div className="pointer-events-none absolute right-0 -top-10 h-40 w-40 rounded-full bg-white/5 blur-3xl" />
              <div className="relative">
                <div className="mb-3 flex min-w-0 items-center justify-between gap-3">
                  <span className="min-w-0 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    {c.title}
                  </span>
                  <span
                    className={cn("flex h-7 w-7 items-center justify-center rounded-lg", c.iconBg)}
                  >
                    {c.icon}
                  </span>
                </div>
                {c.body}
              </div>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
