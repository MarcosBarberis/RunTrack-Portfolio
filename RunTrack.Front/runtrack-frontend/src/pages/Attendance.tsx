import { Fragment, useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, Download, Filter } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { apiClient, type AttendanceSummary } from "../services/api";
import { exportToCSV } from "../utils/helpers";
import { dayMonth, hourMinute, shortDay } from "../utils/runnerDates";
import Loading from "../components/Loading";
import PeriodFilter, { periodFor, type Period } from "../components/PeriodFilter";
import Pagination, { usePaged } from "../components/Pagination";

const WEEKDAYS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
type Tab = "events" | "runners";

const panel = "rounded-2xl border border-slate-700/50 bg-slate-800/40 p-5";
const th = "px-3 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-400";
const td = "px-3 py-3 whitespace-nowrap text-sm";

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="rounded-2xl border border-slate-700/50 bg-slate-800/40 p-4">
      <div className="text-xs font-semibold uppercase tracking-wide text-slate-400">{label}</div>
      <div className="mt-1 text-2xl font-bold text-white">{value}</div>
      {hint && <div className="mt-0.5 text-xs text-slate-500">{hint}</div>}
    </div>
  );
}

function Mode({ withGroup }: { withGroup: boolean }) {
  return withGroup ? (
    <span className="rounded-md bg-emerald-900/60 px-2 py-0.5 text-xs font-semibold text-emerald-200">Con el grupo</span>
  ) : (
    <span className="rounded-md bg-sky-900/60 px-2 py-0.5 text-xs font-semibold text-sky-200">Solo</span>
  );
}

const km = (v: number | null | undefined) => (v == null ? "—" : `${Number(v).toLocaleString("es-AR", { maximumFractionDigits: 1 })} km`);

/**
 * Asistencia del coach: resumen de lo que los runners cargaron. No marca "Ausente" a quien no
 * cargó, porque muchos ven el plan sin cargarlo y eso no reflejaría la realidad.
 */
export default function Attendance() {
  const [period, setPeriod] = useState<Period>(() => periodFor("month"));
  const [categoryId, setCategoryId] = useState<number | "">("");
  const [tab, setTab] = useState<Tab>("events");
  const [open, setOpen] = useState<number | null>(null);

  const categoriesQ = useQuery({ queryKey: ["categories"], queryFn: () => apiClient.getCategories() });
  const validRange = !!period.from && !!period.to && period.from <= period.to;

  const q = useQuery({
    queryKey: ["attendance-summary", period.from, period.to, categoryId],
    queryFn: () => apiClient.getAttendanceSummary({ from: period.from, to: period.to, categoryId }),
    enabled: validRange,
    placeholderData: keepPreviousData,
  });
  const data: AttendanceSummary | undefined = q.data;

  const events = usePaged(data?.byEvent ?? [], [period.from, period.to, categoryId, tab]);
  const runners = usePaged(data?.byRunner ?? [], [period.from, period.to, categoryId, tab]);

  const weekday = useMemo(
    () =>
      (data?.byWeekday ?? []).map((d) => ({
        day: WEEKDAYS[d.weekday],
        promedio: d.events ? Math.round((d.loads / d.events) * 10) / 10 : 0,
        entrenamientos: d.events,
      })),
    [data]
  );

  function exportCsv() {
    if (!data) return;
    const rows = data.byEvent.flatMap((e) =>
      e.runners.map((r) => ({
        Fecha: e.date,
        Entrenamiento: e.title,
        Categoría: e.categoryName,
        Runner: r.runnerName,
        Modalidad: r.withGroup ? "Con el grupo" : "Solo",
        "Distancia (km)": r.distanceKm ?? "",
        "Duración (min)": r.durationMin ?? "",
        RPE: r.rpe ?? "",
        Dolor: r.hadPain ? "Sí" : "No",
      }))
    );
    exportToCSV(rows, `asistencia-${period.from}-a-${period.to}.csv`);
  }

  const t = data?.totals;
  const groupPct = t && t.loads ? Math.round((t.withGroup / t.loads) * 100) : 0;

  return (
    <div className="space-y-6 animate-fadeIn">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-bold bg-gradient-to-r from-primary-400 via-accent-500 to-highlight-400 bg-clip-text text-transparent">
            Asistencia
          </h1>
          <p className="mt-2 font-body text-slate-400">
            Lo que cargaron los runners en cada entrenamiento.
            {q.isFetching && !q.isLoading && <span className="ml-2 animate-pulse text-xs text-primary-400">Actualizando…</span>}
          </p>
        </div>
        <button
          onClick={exportCsv}
          disabled={!data}
          className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-primary-500 to-accent-500 px-5 py-3 font-semibold text-white transition hover:shadow-lg hover:shadow-primary-500/50 disabled:opacity-50"
        >
          <Download className="h-5 w-5" />
          Exportar CSV
        </button>
      </div>

      <div className={`${panel} space-y-4`}>
        <PeriodFilter value={period} onChange={setPeriod} />
        <div className="relative max-w-xs">
          <Filter className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <select
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value ? Number(e.target.value) : "")}
            className="w-full appearance-none rounded-xl border border-slate-700 bg-slate-900/50 py-2.5 pl-9 pr-4 text-sm text-white focus:outline-none focus:ring-2 focus:ring-primary-500"
          >
            <option value="">Todas las categorías</option>
            {(categoriesQ.data ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        {!validRange && <p className="text-sm text-amber-300">Elegí un período válido.</p>}
      </div>

      {q.isLoading || !data ? (
        q.isError ? <div className="text-red-300">No se pudo cargar la asistencia.</div> : <Loading />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Stat label="Entrenamientos" value={t!.events} hint={`${dayMonth(period.from)} al ${dayMonth(period.to)}`} />
            <Stat label="Cargas" value={t!.loads} />
            <Stat label="Runners que cargaron" value={t!.runners} />
            <Stat label="Promedio por entrenamiento" value={t!.avgPerEvent.toLocaleString("es-AR")} hint="runners que lo cargaron" />
            <Stat label="Con el grupo / solo" value={`${groupPct} % / ${t!.loads ? 100 - groupPct : 0} %`} hint={`${t!.withGroup} con el grupo · ${t!.solo} solos`} />
          </div>

          <div className={panel}>
            <h3 className="font-display text-lg font-bold text-white">Qué días cargan más</h3>
            <p className="mb-3 text-sm text-slate-400">Promedio de runners que cargaron cada entrenamiento, según el día de la semana.</p>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={weekday}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#334155" vertical={false} />
                  <XAxis dataKey="day" stroke="#94a3b8" tickLine={false} />
                  <YAxis stroke="#94a3b8" allowDecimals={false} tickLine={false} width={30} />
                  <Tooltip
                    contentStyle={{ background: "#0f172a", border: "1px solid #334155", borderRadius: 12, color: "#e2e8f0" }}
                    formatter={(v: number, _n, p) => [`${v} por entrenamiento (${p.payload.entrenamientos} entrenamientos)`, "Promedio"]}
                  />
                  <Bar dataKey="promedio" fill="#22c55e" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className={panel}>
            <div className="mb-4 flex w-full max-w-sm gap-1 rounded-xl border border-slate-700 bg-slate-900/60 p-1" role="tablist">
              {(["events", "runners"] as Tab[]).map((x) => (
                <button
                  key={x}
                  role="tab"
                  aria-selected={tab === x}
                  type="button"
                  onClick={() => {
                    setTab(x);
                    setOpen(null);
                  }}
                  className={`flex-1 rounded-lg py-2 text-sm font-semibold ${tab === x ? "bg-primary-600 text-white" : "text-slate-400 hover:text-white"}`}
                >
                  {x === "events" ? "Por entrenamiento" : "Por runner"}
                </button>
              ))}
            </div>

            <div className="overflow-x-auto">
              {tab === "events" ? (
                <table className="min-w-full divide-y divide-slate-700">
                  <thead>
                    <tr>
                      <th className={th} />
                      <th className={th}>Fecha</th>
                      <th className={th}>Entrenamiento</th>
                      <th className={th}>Categoría</th>
                      <th className={th}>Cargaron</th>
                      <th className={th}>Con el grupo / solo</th>
                      <th className={th}>Km promedio</th>
                      <th className={th}>Dolor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-700/50">
                    {events.pageItems.map((e) => (
                      <Fragment key={e.eventId}>
                        <tr
                          className={`hover:bg-slate-700/20 ${e.loaded ? "cursor-pointer" : ""}`}
                          onClick={() => e.loaded && setOpen(open === e.eventId ? null : e.eventId)}
                        >
                          <td className={`${td} w-8 text-slate-500`}>
                            {e.loaded ? open === e.eventId ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" /> : null}
                          </td>
                          <td className={`${td} font-mono text-primary-400`}>
                            {shortDay(e.date)} {hourMinute(e.time)}
                          </td>
                          <td className={`${td} text-white`}>{e.title}</td>
                          <td className={`${td} text-slate-300`}>{e.categoryName}</td>
                          <td className={`${td} font-bold text-white`}>{e.loaded}</td>
                          <td className={`${td} text-slate-300`}>
                            {e.withGroup} / {e.solo}
                          </td>
                          <td className={`${td} text-slate-300`}>{km(e.avgKm)}</td>
                          <td className={td}>{e.pain ? <span className="font-semibold text-rose-300">{e.pain}</span> : <span className="text-slate-500">—</span>}</td>
                        </tr>
                        {open === e.eventId && (
                          <tr>
                            <td colSpan={8} className="bg-slate-900/50 px-4 py-3">
                              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                                {e.runners.map((r) => (
                                  <div key={r.runnerId} className="flex items-center justify-between gap-2 rounded-xl border border-slate-700/60 px-3 py-2 text-sm">
                                    <div className="min-w-0">
                                      <div className="truncate font-medium text-white">{r.runnerName}</div>
                                      <div className="text-xs text-slate-400">
                                        {km(r.distanceKm)} · RPE {r.rpe ?? "—"}
                                        {r.hadPain && <span className="ml-1 text-rose-300">· dolor</span>}
                                      </div>
                                    </div>
                                    <Mode withGroup={r.withGroup} />
                                  </div>
                                ))}
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              ) : (
                <table className="min-w-full divide-y divide-slate-700">
                  <thead>
                    <tr>
                      <th className={th} />
                      <th className={th}>Runner</th>
                      <th className={th}>Cargas</th>
                      <th className={th}>Con el grupo / solo</th>
                      <th className={th}>Km totales</th>
                      <th className={th}>Dolor</th>
                      <th className={th}>Última carga</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-700/50">
                    {runners.pageItems.map((r) => (
                      <Fragment key={r.runnerId}>
                        <tr className="cursor-pointer hover:bg-slate-700/20" onClick={() => setOpen(open === r.runnerId ? null : r.runnerId)}>
                          <td className={`${td} w-8 text-slate-500`}>
                            {open === r.runnerId ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                          </td>
                          <td className={td}>
                            <div className="font-medium text-white">{r.runnerName}</div>
                            <div className="text-xs text-slate-400">{r.categoryName}</div>
                          </td>
                          <td className={`${td} font-bold text-white`}>{r.loaded}</td>
                          <td className={`${td} text-slate-300`}>
                            {r.withGroup} / {r.solo}
                          </td>
                          <td className={`${td} text-slate-300`}>{km(r.totalKm)}</td>
                          <td className={td}>{r.pain ? <span className="font-semibold text-rose-300">{r.pain}</span> : <span className="text-slate-500">—</span>}</td>
                          <td className={`${td} text-slate-300`}>{shortDay(r.lastDate)}</td>
                        </tr>
                        {open === r.runnerId && (
                          <tr>
                            <td colSpan={7} className="bg-slate-900/50 px-4 py-3">
                              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                                {r.trainings.map((x) => (
                                  <div key={x.eventId} className="flex items-center justify-between gap-2 rounded-xl border border-slate-700/60 px-3 py-2 text-sm">
                                    <div className="min-w-0">
                                      <div className="truncate font-medium text-white">{x.eventTitle}</div>
                                      <div className="text-xs text-slate-400">
                                        {shortDay(x.date)} · {km(x.distanceKm)}
                                        {x.hadPain && <span className="ml-1 text-rose-300">· dolor</span>}
                                      </div>
                                    </div>
                                    <Mode withGroup={x.withGroup} />
                                  </div>
                                ))}
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            {tab === "events" ? (
              <Pagination page={events.page} total={events.total} onChange={events.setPage} noun="entrenamientos" />
            ) : (
              <Pagination page={runners.page} total={runners.total} onChange={runners.setPage} noun="runners" />
            )}
          </div>
        </>
      )}
    </div>
  );
}
