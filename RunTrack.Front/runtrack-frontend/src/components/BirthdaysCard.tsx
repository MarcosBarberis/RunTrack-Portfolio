import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

const MONTHS = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];
const WEEKDAYS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];

export type BirthdayRunner = {
  id: number;
  fullName: string;
  birthDate?: string | null;
  categoryName?: string | null;
  isActive?: boolean;
};

export type BirthdayRow = {
  id: number;
  fullName: string;
  categoryName?: string | null;
  day: number;
  weekday: string;
  isToday: boolean;
  isPast: boolean;
};

function parseBirth(iso?: string | null): { y: number; m: number; d: number } | null {
  if (!iso) return null;
  const [y, m, d] = iso.split("T")[0].split("-").map(Number);
  if (!m || !d) return null;
  return { y, m, d };
}

/** Cumpleaños de un mes (0-11) de un año, ordenados por día. Solo corredores activos. */
export function birthdaysOfMonth(runners: BirthdayRunner[], year: number, month: number, now = new Date()): BirthdayRow[] {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  return runners
    .filter((r) => r.isActive !== false)
    .map((r) => ({ r, b: parseBirth(r.birthDate) }))
    .filter((x): x is { r: BirthdayRunner; b: { y: number; m: number; d: number } } => !!x.b && x.b.m - 1 === month)
    .map(({ r, b }) => {
      // 29/02 en un año no bisiesto se festeja el 28/02
      const day = Math.min(b.d, daysInMonth);
      const date = new Date(year, month, day);
      return {
        id: r.id,
        fullName: r.fullName,
        categoryName: r.categoryName,
        day,
        weekday: WEEKDAYS[date.getDay()],
        isToday: date.getTime() === today.getTime(),
        isPast: date < today,
      };
    })
    .sort((a, b) => a.day - b.day || a.fullName.localeCompare(b.fullName));
}

export function monthName(month: number) {
  return MONTHS[month];
}

export function BirthdayList({ rows, month, grid }: { rows: BirthdayRow[]; month: number; grid?: boolean }) {
  if (rows.length === 0)
    return <div className="text-sm text-slate-400">Nadie cumple años en {MONTHS[month]}.</div>;

  return (
    <ul className={grid ? "grid gap-1.5 md:grid-cols-2 xl:grid-cols-3" : "space-y-1.5"}>
      {rows.map((r) => (
        <li
          key={r.id}
          className={`flex items-center gap-3 rounded-xl px-3 py-2 ${
            r.isToday ? "bg-emerald-700/40 ring-1 ring-emerald-500/60" : "bg-slate-800/50"
          } ${r.isPast ? "opacity-60" : ""}`}
        >
          <div className="w-14 shrink-0 text-center">
            <div className="text-lg font-bold leading-none text-white">{String(r.day).padStart(2, "0")}</div>
            <div className="text-[11px] uppercase text-slate-400">{r.weekday}</div>
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate font-semibold text-white">
              {r.isToday && "🎂 "}
              {r.fullName}
            </div>
            <div className="text-xs text-slate-400">
              {r.categoryName ?? "Sin categoría"}
            </div>
          </div>
          {r.isToday && <span className="rounded-lg bg-emerald-600 px-2 py-1 text-xs font-semibold text-white">Hoy</span>}
        </li>
      ))}
    </ul>
  );
}

/** Cumpleaños agrupados por mes, con flechas para ver otros meses. */
export default function BirthdaysCard({ runners }: { runners: BirthdayRunner[] }) {
  const now = new Date();
  const [offset, setOffset] = useState(0);
  const target = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  const year = target.getFullYear();
  const month = target.getMonth();

  const rows = useMemo(() => birthdaysOfMonth(runners, year, month), [runners, year, month]);

  return (
    <div className="rounded-2xl border border-emerald-700/40 bg-emerald-900/20 p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setOffset((o) => o - 1)}
          aria-label="Mes anterior"
          className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
        >
          <ChevronLeft size={20} />
        </button>
        <div className="text-center">
          <div className="font-semibold text-white">
            🎉 Cumpleaños de {MONTHS[month]}
            {year !== now.getFullYear() ? ` ${year}` : ""}
          </div>
          <div className="text-xs text-slate-400">
            {rows.length === 1 ? "1 corredor" : `${rows.length} corredores`}
            {offset !== 0 && (
              <>
                {" · "}
                <button type="button" onClick={() => setOffset(0)} className="font-semibold text-emerald-300 hover:text-emerald-200">
                  volver a este mes
                </button>
              </>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setOffset((o) => o + 1)}
          aria-label="Mes siguiente"
          className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
        >
          <ChevronRight size={20} />
        </button>
      </div>
      <BirthdayList rows={rows} month={month} grid />
    </div>
  );
}
