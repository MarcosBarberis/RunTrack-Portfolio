import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { apiClient } from "../../services/api";

/** Lista de runners activos con buscador para elegirlos uno por uno. */
export default function RunnerPicker({ selected, onChange }: { selected: number[]; onChange: (ids: number[]) => void }) {
  const [search, setSearch] = useState("");
  const q = useQuery({ queryKey: ["runners"], queryFn: () => apiClient.getRunners() });

  const active = useMemo(
    () => (q.data ?? []).filter((r) => r.isActive).sort((a, b) => a.fullName.localeCompare(b.fullName)),
    [q.data]
  );
  const visible = useMemo(() => {
    const s = search.trim().toLowerCase();
    return s ? active.filter((r) => r.fullName.toLowerCase().includes(s) || (r.categoryName ?? "").toLowerCase().includes(s)) : active;
  }, [active, search]);

  const set = new Set(selected);
  const toggle = (id: number) => onChange(set.has(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  const allVisibleSelected = visible.length > 0 && visible.every((r) => set.has(r.id));

  return (
    <div className="rounded-xl border border-slate-700 bg-slate-900/60">
      <div className="flex items-center gap-2 border-b border-slate-800 p-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nombre o categoría"
            className="w-full rounded-lg bg-slate-800 py-2 pl-9 pr-3 text-sm text-white placeholder:text-slate-500 focus:outline-none"
          />
        </div>
        <button
          type="button"
          onClick={() =>
            onChange(
              allVisibleSelected
                ? selected.filter((id) => !visible.some((r) => r.id === id))
                : Array.from(new Set([...selected, ...visible.map((r) => r.id)]))
            )
          }
          className="shrink-0 rounded-lg px-2 py-1.5 text-xs font-semibold text-primary-400 hover:bg-slate-800"
        >
          {allVisibleSelected ? "Quitar todos" : "Elegir todos"}
        </button>
      </div>
      <ul className="max-h-60 overflow-y-auto p-1">
        {q.isLoading && <li className="px-3 py-2 text-sm text-slate-400">Cargando runners…</li>}
        {visible.map((r) => (
          <li key={r.id}>
            <label className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 hover:bg-slate-800/60">
              <input type="checkbox" checked={set.has(r.id)} onChange={() => toggle(r.id)} className="h-4 w-4 accent-emerald-500" />
              <span className="min-w-0 flex-1 truncate text-sm text-white">{r.fullName}</span>
              <span className="shrink-0 text-xs text-slate-500">{r.categoryName}</span>
            </label>
          </li>
        ))}
        {!q.isLoading && visible.length === 0 && <li className="px-3 py-2 text-sm text-slate-400">No hay runners con ese nombre.</li>}
      </ul>
      <div className="border-t border-slate-800 px-3 py-2 text-xs text-slate-400">{selected.length} elegidos</div>
    </div>
  );
}
