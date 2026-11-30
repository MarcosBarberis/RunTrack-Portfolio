// Fechas del plan del runner. Trabaja con strings "YYYY-MM-DD" en la hora local del
// navegador, para que "hoy", "ayer" y los días de la semana coincidan con lo que ve el runner.

export function toLocalISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Fecha local a mediodía (evita saltos de día por zona horaria). */
export function parseISO(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
}

export function todayISO(): string {
  return toLocalISO(new Date());
}

export function addDaysISO(iso: string, days: number): string {
  const d = parseISO(iso);
  d.setDate(d.getDate() + days);
  return toLocalISO(d);
}

/** Días entre dos fechas (b - a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((parseISO(b).getTime() - parseISO(a).getTime()) / 86_400_000);
}

const WEEKDAY_SHORT = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const WEEKDAY_LONG = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

/** "25/10" */
export function dayMonth(iso: string): string {
  const [, m, d] = iso.split("-");
  return `${d}/${m}`;
}

/** "dom 25/10" */
export function shortDay(iso: string): string {
  return `${WEEKDAY_SHORT[parseISO(iso).getDay()]} ${dayMonth(iso)}`;
}

/** "domingo 25/10" */
export function longDay(iso: string): string {
  return `${WEEKDAY_LONG[parseISO(iso).getDay()]} ${dayMonth(iso)}`;
}

/** "20:00" a partir de "20:00:00" */
export function hourMinute(time?: string | null): string {
  return time ? time.substring(0, 5) : "";
}

/** "1 h 32 min" / "45 min" */
export function formatDuration(min: number): string {
  const total = Math.round(min);
  if (total < 60) return `${total} min`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/** "10 km · 55 min · RPE 4" */
export function resultLine(r: { distanceKm: number; durationMin: number; rpe: number; hadPain?: boolean }): string {
  const km = Number(r.distanceKm).toLocaleString("es-AR", { maximumFractionDigits: 2 });
  return `${km} km · ${formatDuration(Number(r.durationMin))} · RPE ${r.rpe}${r.hadPain ? " · Tuvo dolor" : ""}`;
}
