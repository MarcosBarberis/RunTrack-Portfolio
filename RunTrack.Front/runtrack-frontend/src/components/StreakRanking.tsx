import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { apiClient, type StreakRankingRow } from "../services/api";
import Card from "./Card";
import Pagination, { usePaged } from "./Pagination";

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

function weekTag(r: StreakRankingRow) {
  const w = r.thisWeek;
  if (w.status === "met") return { text: "Cumplida", cls: "bg-emerald-900/70 text-emerald-200" };
  if (w.status === "empty") return { text: "Sin entrenamientos", cls: "bg-slate-800 text-slate-400" };
  if (w.done === 0) return { text: "Sin cargas", cls: "bg-stone-800 text-stone-300" };
  const missing = w.needed - w.done;
  return { text: `Falta ${missing}`, cls: "bg-amber-900/70 text-amber-200" };
}

const medal = (i: number) => (i === 0 ? "🥇" : i === 1 ? "🥈" : i === 2 ? "🥉" : `${i + 1}`);

/** Ranking de rachas por semana para el panel del coach. */
export default function StreakRanking() {
  const [search, setSearch] = useState("");
  const q = useQuery({ queryKey: ["streak-ranking"], queryFn: () => apiClient.getStreakRanking() });

  const ranked = useMemo(() => (q.data ?? []).map((r, i) => ({ ...r, position: i })), [q.data]);
  const filtered = useMemo(() => {
    const s = search.trim().toLowerCase();
    return s ? ranked.filter((r) => r.fullName.toLowerCase().includes(s) || r.categoryName.toLowerCase().includes(s)) : ranked;
  }, [ranked, search]);
  const paged = usePaged(filtered, [search], 10);

  const month = MONTHS[new Date().getMonth()];

  return (
    <Card gradient className="hover:scale-100">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="font-display text-xl font-bold text-white">🔥 Rachas por semana</h3>
          <p className="mt-1 text-sm text-slate-400">
            Una semana suma si el runner cargó 2 de cada 3 entrenamientos de su categoría. Todas las categorías compiten igual.
          </p>
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar runner o categoría"
            className="w-full rounded-xl border border-slate-700 bg-slate-900/60 py-2 pl-9 pr-3 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-primary-500/40"
          />
        </div>
      </div>

      {q.isLoading ? (
        <div className="py-8 text-center text-sm text-slate-400">Calculando rachas…</div>
      ) : q.isError ? (
        <div className="py-8 text-center text-sm text-red-300">No se pudieron cargar las rachas.</div>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-700 text-sm">
              <thead>
                <tr className="text-left text-xs font-semibold uppercase tracking-wider text-slate-400">
                  <th className="px-3 py-3">#</th>
                  <th className="px-3 py-3">Runner</th>
                  <th className="px-3 py-3">Racha actual</th>
                  <th className="px-3 py-3">Mejor</th>
                  <th className="px-3 py-3" title="Entrenamientos cargados sobre los programados, últimas 8 semanas">Asistencia 8 sem.</th>
                  <th className="px-3 py-3">Protector {month}</th>
                  <th className="px-3 py-3">Esta semana</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-700/50">
                {paged.pageItems.map((r) => {
                  const tag = weekTag(r);
                  return (
                    <tr key={r.runnerId} className="hover:bg-slate-700/20">
                      <td className="whitespace-nowrap px-3 py-3 font-semibold text-slate-300">{medal(r.position)}</td>
                      <td className="whitespace-nowrap px-3 py-3">
                        <div className="font-medium text-white">{r.fullName}</div>
                        <div className="text-xs text-slate-400">{r.categoryName}</div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3">
                        {r.current > 0 ? (
                          <span className="font-bold text-amber-400">
                            🔥 {r.current} <span className="font-normal text-slate-400">sem.</span>
                          </span>
                        ) : (
                          <span className="text-slate-500">💤 0</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-slate-300">{r.best}</td>
                      <td className="whitespace-nowrap px-3 py-3 text-slate-300">{r.attendancePercent == null ? "—" : `${r.attendancePercent} %`}</td>
                      <td className="whitespace-nowrap px-3 py-3">
                        <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${r.shieldUsedThisMonth ? "bg-blue-900/70 text-blue-200" : "bg-emerald-900/60 text-emerald-200"}`}>
                          {r.shieldUsedThisMonth ? "Usado" : "Disponible"}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3">
                        <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${tag.cls}`}>{tag.text}</span>
                        {r.thisWeek.offered > 0 && (
                          <span className="ml-2 text-xs text-slate-500">
                            {r.thisWeek.done}/{r.thisWeek.offered}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination page={paged.page} total={paged.total} pageSize={10} onChange={paged.setPage} noun="runners" />
        </>
      )}
    </Card>
  );
}
