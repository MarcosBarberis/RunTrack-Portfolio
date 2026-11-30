import { addDaysISO, parseISO, toLocalISO, todayISO } from "../utils/runnerDates";

export type PeriodPreset = "week" | "month" | "lastMonth" | "3months" | "custom";
export type Period = { preset: PeriodPreset; from: string; to: string };

const LABELS: Record<PeriodPreset, string> = {
  week: "Esta semana",
  month: "Este mes",
  lastMonth: "Mes pasado",
  "3months": "Últimos 3 meses",
  custom: "Elegir fechas",
};

export function periodFor(preset: Exclude<PeriodPreset, "custom">): Period {
  const today = todayISO();
  const d = parseISO(today);
  if (preset === "week") return { preset, from: addDaysISO(today, -((d.getDay() + 6) % 7)), to: today };
  if (preset === "month") return { preset, from: toLocalISO(new Date(d.getFullYear(), d.getMonth(), 1, 12)), to: today };
  if (preset === "lastMonth")
    return {
      preset,
      from: toLocalISO(new Date(d.getFullYear(), d.getMonth() - 1, 1, 12)),
      to: toLocalISO(new Date(d.getFullYear(), d.getMonth(), 0, 12)),
    };
  return { preset, from: toLocalISO(new Date(d.getFullYear(), d.getMonth() - 3, d.getDate(), 12)), to: today };
}

/** Período anterior de la misma duración (para comparar). */
export function previousPeriod(p: Period): { from: string; to: string } {
  if (p.preset === "month" || p.preset === "lastMonth") {
    const f = parseISO(p.from);
    const prevFrom = new Date(f.getFullYear(), f.getMonth() - 1, 1, 12);
    const days = Math.round((parseISO(p.to).getTime() - f.getTime()) / 86_400_000);
    const prevTo = new Date(prevFrom);
    prevTo.setDate(Math.min(prevFrom.getDate() + days, new Date(prevFrom.getFullYear(), prevFrom.getMonth() + 1, 0).getDate()));
    return { from: toLocalISO(prevFrom), to: toLocalISO(prevTo) };
  }
  const days = Math.round((parseISO(p.to).getTime() - parseISO(p.from).getTime()) / 86_400_000) + 1;
  return { from: addDaysISO(p.from, -days), to: addDaysISO(p.from, -1) };
}

/** Atajos de período + fechas a elección. */
export default function PeriodFilter({ value, onChange, presets }: { value: Period; onChange: (p: Period) => void; presets?: PeriodPreset[] }) {
  const list = presets ?? (["week", "month", "lastMonth", "3months", "custom"] as PeriodPreset[]);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {list.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => onChange(p === "custom" ? { ...value, preset: "custom" } : periodFor(p))}
            aria-pressed={value.preset === p}
            className={`rounded-full border px-3 py-1.5 text-sm font-semibold transition ${
              value.preset === p
                ? "border-primary-500 bg-primary-900/40 text-primary-100"
                : "border-slate-700 bg-slate-900/60 text-slate-300 hover:bg-slate-800"
            }`}
          >
            {LABELS[p]}
          </button>
        ))}
      </div>
      {value.preset === "custom" && (
        <div className="grid max-w-md grid-cols-2 gap-2">
          {(["from", "to"] as const).map((k) => (
            <label key={k} className="rounded-xl border border-slate-700 bg-slate-900/60 px-3 py-2">
              <span className="block text-[11px] font-bold uppercase text-slate-500">{k === "from" ? "Desde" : "Hasta"}</span>
              <input
                type="date"
                value={value[k]}
                max={todayISO()}
                onChange={(e) => onChange({ ...value, [k]: e.target.value })}
                className="w-full bg-transparent text-sm font-semibold text-white [color-scheme:dark] focus:outline-none"
              />
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
