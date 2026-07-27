export type SignalLevel = "high" | "medium" | "low";

export const signalLabel = (level: string | null | undefined) => {
  if (level === "high") return "Senal alta";
  if (level === "medium") return "Senal media";
  return "Senal baja";
};

export const signalBadgeClass = (level: string | null | undefined) => {
  if (level === "high") return "border-emerald-500/40 bg-emerald-500/15 text-emerald-300";
  if (level === "medium") return "border-amber-500/40 bg-amber-500/15 text-amber-300";
  return "border-slate-500/40 bg-slate-500/15 text-slate-300";
};
