import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

export const PAGE_SIZE = 20;

/** Números a mostrar: 1 … 4 5 [6] 7 8 … 20 */
function pageList(page: number, pages: number): (number | "…")[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const set = new Set([1, pages, page - 1, page, page + 1]);
  if (page <= 3) [2, 3, 4].forEach((n) => set.add(n));
  if (page >= pages - 2) [pages - 3, pages - 2, pages - 1].forEach((n) => set.add(n));
  const nums = [...set].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  const out: (number | "…")[] = [];
  nums.forEach((n, i) => {
    if (i > 0 && n - nums[i - 1] > 1) out.push("…");
    out.push(n);
  });
  return out;
}

type Props = {
  page: number;
  total: number;
  pageSize?: number;
  onChange: (page: number) => void;
  /** "entrenamientos", "registros", "runners"… */
  noun?: string;
};

/** Paginación numerada: "Mostrando 21–40 de 183" y botones de página. */
export default function Pagination({ page, total, pageSize = PAGE_SIZE, onChange, noun = "registros" }: Props) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);

  const btn = "min-w-9 h-9 px-2 rounded-lg text-sm font-semibold transition disabled:opacity-40";

  return (
    <div className="mt-4 flex flex-col items-center justify-between gap-3 sm:flex-row">
      <div className="text-sm text-slate-400">
        {total === 0 ? `No hay ${noun}` : `Mostrando ${from}–${to} de ${total} ${noun}`}
      </div>
      {pages > 1 && (
        <nav className="flex flex-wrap items-center gap-1" aria-label="Paginación">
          <button
            type="button"
            className={`${btn} text-slate-300 hover:bg-slate-700/50`}
            onClick={() => onChange(page - 1)}
            disabled={page <= 1}
            aria-label="Página anterior"
          >
            <ChevronLeft className="mx-auto h-4 w-4" />
          </button>
          {pageList(page, pages).map((p, i) =>
            p === "…" ? (
              <span key={`gap-${i}`} className="px-1 text-slate-500">
                …
              </span>
            ) : (
              <button
                key={p}
                type="button"
                onClick={() => onChange(p)}
                aria-current={p === page ? "page" : undefined}
                className={`${btn} ${p === page ? "bg-primary-600 text-white" : "text-slate-300 hover:bg-slate-700/50"}`}
              >
                {p}
              </button>
            )
          )}
          <button
            type="button"
            className={`${btn} text-slate-300 hover:bg-slate-700/50`}
            onClick={() => onChange(page + 1)}
            disabled={page >= pages}
            aria-label="Página siguiente"
          >
            <ChevronRight className="mx-auto h-4 w-4" />
          </button>
        </nav>
      )}
    </div>
  );
}

/**
 * Paginación en el navegador para listas que ya están cargadas (corredores, cuotas…).
 * Vuelve a la página 1 cuando cambia cualquiera de `resetOn` (por ejemplo, los filtros).
 */
export function usePaged<T>(items: T[], resetOn: unknown[] = [], pageSize = PAGE_SIZE) {
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(items.length / pageSize));

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setPage(1), resetOn);
  useEffect(() => {
    if (page > pages) setPage(pages);
  }, [page, pages]);

  const pageItems = useMemo(() => items.slice((page - 1) * pageSize, page * pageSize), [items, page, pageSize]);
  return { page, setPage, pageItems, total: items.length, pageSize };
}
