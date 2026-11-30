import { useMemo } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { AlertTriangle, HeartPulse, TrendingUp } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { apiClient } from "../../services/api";
import { addDaysISO, dayMonth, todayISO, parseISO, toLocalISO } from "../../utils/runnerDates";

type Log = {
  workoutLogId: number;
  date: string;
  runnerId: number;
  runnerName: string;
  categoryName: string;
  distanceKm: number;
  durationMin: number;
  paceMinPerKm: number;
  rpe: number;
  hadPain: boolean;
  notes: string | null;
};

const card = "rounded-2xl border border-slate-700/50 bg-slate-800/40 p-5";
const tooltipStyle = { background: "#0f172a", border: "1px solid #334155", borderRadius: 12, color: "#e2e8f0" };
const RPE_COLORS = ["#22c55e", "#84cc16", "#eab308", "#f97316", "#ef4444"];
const RPE_LABELS = ["Muy suave", "Suave", "Moderado", "Duro", "Máximo"];

const paceLabel = (p: number) => {
  const s = Math.round(p * 60);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
const weekStart = (iso: string) => {
  const d = parseISO(iso);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return toLocalISO(d);
};

/** Alertas (dolor y subidas bruscas de carga) y gráficos extra del período. */
export default function PeriodInsights({ from, to, runnerId, categoryId }: { from: string; to: string; runnerId?: number; categoryId?: number }) {
  const scope = runnerId ? { runnerId: String(runnerId) } : categoryId ? { categoryId: String(categoryId) } : {};

  const periodQ = useQuery({
    queryKey: ["reports", "insights-period", from, to, runnerId ?? null, categoryId ?? null],
    queryFn: () => apiClient.getWorkoutLogs({ from, to, ...scope }) as unknown as Promise<Log[]>,
    placeholderData: keepPreviousData,
    enabled: !!from && !!to,
  });

  // Alertas: siempre sobre las últimas 4 semanas, sin depender del período elegido.
  const today = todayISO();
  const alertsQ = useQuery({
    queryKey: ["reports", "insights-alerts", today, runnerId ?? null, categoryId ?? null],
    queryFn: () => apiClient.getWorkoutLogs({ from: addDaysISO(weekStart(today), -21), to: today, ...scope }) as unknown as Promise<Log[]>,
    placeholderData: keepPreviousData,
  });

  const alerts = useMemo(() => {
    const logs = alertsQ.data ?? [];
    const since14 = addDaysISO(today, -13);
    const byRunner = new Map<number, Log[]>();
    for (const l of logs) byRunner.set(l.runnerId, [...(byRunner.get(l.runnerId) ?? []), l]);

    const pain: { name: string; count: number; last: string; note: string | null }[] = [];
    const load: { name: string; thisWeek: number; avg: number; pct: number }[] = [];
    const thisWeek = weekStart(today);

    for (const list of byRunner.values()) {
      const name = list[0].runnerName;
      const painLogs = list.filter((l) => l.hadPain && l.date >= since14).sort((a, b) => b.date.localeCompare(a.date));
      if (painLogs.length >= 2)
        pain.push({ name, count: painLogs.length, last: painLogs[0].date, note: painLogs.find((l) => (l.notes ?? "").trim())?.notes ?? null });

      // Carga = km × esfuerzo. Compara esta semana con el promedio de las 3 anteriores.
      const weekly = new Map<string, number>();
      for (const l of list) weekly.set(weekStart(l.date), (weekly.get(weekStart(l.date)) ?? 0) + Number(l.distanceKm) * l.rpe);
      const prev = [1, 2, 3].map((i) => weekly.get(addDaysISO(thisWeek, -7 * i)) ?? 0);
      const avg = prev.reduce((a, b) => a + b, 0) / 3;
      const cur = weekly.get(thisWeek) ?? 0;
      if (avg > 0 && cur > avg * 1.3 && cur - avg >= 20) load.push({ name, thisWeek: cur, avg, pct: Math.round((cur / avg - 1) * 100) });
    }
    pain.sort((a, b) => b.count - a.count);
    load.sort((a, b) => b.pct - a.pct);
    return { pain, load };
  }, [alertsQ.data, today]);

  const logs = periodQ.data ?? [];

  const rpeDist = useMemo(
    () => [1, 2, 3, 4, 5].map((v) => ({ name: `${v} ${RPE_LABELS[v - 1]}`, value: logs.filter((l) => l.rpe === v).length })),
    [logs]
  );

  const kmByCategory = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of logs) m.set(l.categoryName, (m.get(l.categoryName) ?? 0) + Number(l.distanceKm));
    return [...m.entries()].map(([name, km]) => ({ name, km: Math.round(km) })).sort((a, b) => b.km - a.km);
  }, [logs]);

  const paceSeries = useMemo(
    () =>
      logs
        .filter((l) => l.paceMinPerKm > 0)
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((l) => ({ date: dayMonth(l.date), pace: Number(l.paceMinPerKm), km: Number(l.distanceKm) })),
    [logs]
  );

  return (
    <div className="space-y-6">
      {/* Alertas */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className={card}>
          <div className="mb-3 flex items-center gap-2">
            <HeartPulse className="h-5 w-5 text-rose-400" />
            <h3 className="font-display text-lg font-bold text-white">Dolor repetido</h3>
          </div>
          <p className="mb-3 text-sm text-slate-400">Runners que marcaron dolor 2 o más veces en los últimos 14 días.</p>
          {alerts.pain.length === 0 ? (
            <p className="rounded-xl bg-slate-900/50 px-3 py-3 text-sm text-slate-400">Nadie marcó dolor repetido. 👍</p>
          ) : (
            <ul className="space-y-2">
              {alerts.pain.map((p) => (
                <li key={p.name} className="rounded-xl border border-rose-900/60 bg-rose-950/30 px-3 py-2.5">
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="font-semibold text-white">{p.name}</span>
                    <span className="shrink-0 text-rose-300">
                      {p.count} veces · último {dayMonth(p.last)}
                    </span>
                  </div>
                  {p.note && <p className="mt-1 line-clamp-2 text-xs text-slate-300">“{p.note}”</p>}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className={card}>
          <div className="mb-3 flex items-center gap-2">
            <TrendingUp className="h-5 w-5 text-amber-400" />
            <h3 className="font-display text-lg font-bold text-white">Subidas bruscas de carga</h3>
          </div>
          <p className="mb-3 text-sm text-slate-400">
            Esta semana cargaron más de 30 % que su promedio de las 3 anteriores (carga = km × esfuerzo).
          </p>
          {alerts.load.length === 0 ? (
            <p className="rounded-xl bg-slate-900/50 px-3 py-3 text-sm text-slate-400">Ninguna subida fuera de lo normal esta semana.</p>
          ) : (
            <ul className="space-y-2">
              {alerts.load.map((l) => (
                <li key={l.name} className="flex items-center justify-between gap-3 rounded-xl border border-amber-900/60 bg-amber-950/30 px-3 py-2.5 text-sm">
                  <span className="flex items-center gap-2 font-semibold text-white">
                    <AlertTriangle className="h-4 w-4 text-amber-400" />
                    {l.name}
                  </span>
                  <span className="shrink-0 text-amber-200">+{l.pct} %</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Gráficos extra */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className={card}>
          <h3 className="font-display text-lg font-bold text-white">Cómo se sintieron</h3>
          <p className="mb-3 text-sm text-slate-400">Entrenamientos del período según el esfuerzo que marcaron.</p>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={rpeDist}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" vertical={false} />
                <XAxis dataKey="name" stroke="#94a3b8" tickLine={false} style={{ fontSize: 11 }} interval={0} />
                <YAxis stroke="#94a3b8" allowDecimals={false} tickLine={false} width={30} />
                <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => [v, "Entrenamientos"]} />
                <Bar dataKey="value" radius={[8, 8, 0, 0]}>
                  {rpeDist.map((_, i) => (
                    <Cell key={i} fill={RPE_COLORS[i]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {runnerId ? (
          <div className={card}>
            <h3 className="font-display text-lg font-bold text-white">Ritmo de cada entrenamiento</h3>
            <p className="mb-3 text-sm text-slate-400">Más abajo es más rápido.</p>
            <div className="h-60">
              {paceSeries.length === 0 ? (
                <p className="text-sm text-slate-400">Sin entrenamientos cargados en el período.</p>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={paceSeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
                    <XAxis dataKey="date" stroke="#94a3b8" style={{ fontSize: 11 }} />
                    <YAxis stroke="#94a3b8" tickFormatter={paceLabel} domain={["dataMin - 0.3", "dataMax + 0.3"]} width={44} />
                    <Tooltip contentStyle={tooltipStyle} formatter={(v: number, n) => (n === "pace" ? [`${paceLabel(v)} /km`, "Ritmo"] : [v, n])} />
                    <Line type="monotone" dataKey="pace" stroke="#10b981" strokeWidth={2.5} dot={{ r: 3 }} />
                  </LineChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>
        ) : (
          <div className={card}>
            <h3 className="font-display text-lg font-bold text-white">Kilómetros por categoría</h3>
            <p className="mb-3 text-sm text-slate-400">Total de km cargados en el período.</p>
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={kmByCategory} layout="vertical" margin={{ left: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#334155" horizontal={false} />
                  <XAxis type="number" stroke="#94a3b8" tickLine={false} />
                  <YAxis type="category" dataKey="name" stroke="#94a3b8" width={95} tickLine={false} style={{ fontSize: 12 }} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => [`${v} km`, "Distancia"]} />
                  <Bar dataKey="km" fill="#3b82f6" radius={[0, 8, 8, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
