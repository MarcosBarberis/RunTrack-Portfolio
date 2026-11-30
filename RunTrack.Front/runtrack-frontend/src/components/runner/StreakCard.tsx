import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { apiClient, type MyStreak } from "../../services/api";
import { addDaysISO, dayMonth, hourMinute, todayISO } from "../../utils/runnerDates";

const WEEKDAYS = ["LUN", "MAR", "MIÉ", "JUE", "VIE", "SÁB", "DOM"];
const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const WEEKDAY_LONG = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

const weeks = (n: number) => (n === 1 ? "semana" : "semanas");
const trainings = (n: number) => (n === 1 ? "entrenamiento" : "entrenamientos");

function longDate(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return `${WEEKDAY_LONG[new Date(y, m - 1, d, 12).getDay()]} ${dayMonth(iso)}`;
}

function monthOf(iso: string) {
  return MONTHS[Number(iso.split("-")[1]) - 1];
}

type Tone = "good" | "warn" | "shield" | "lost" | "info";
const toneClass: Record<Tone, string> = {
  good: "border-emerald-700/60 bg-emerald-950/40 text-emerald-200",
  warn: "border-amber-600/60 bg-amber-950/40 text-amber-100",
  shield: "border-blue-700/60 bg-blue-950/40 text-blue-100",
  lost: "border-stone-700 bg-stone-900/60 text-stone-300",
  info: "border-slate-700 bg-slate-900/60 text-slate-300",
};

/** Mensajes según cómo viene la semana y cómo terminó la anterior. */
function messages(s: MyStreak): { tone: Tone; text: string }[] {
  const out: { tone: Tone; text: string }[] = [];
  const w = s.thisWeek;
  const last = s.lastWeek;

  if (last?.status === "pending") {
    const missing = last.needed - last.done;
    out.push({
      tone: "warn",
      text: `⏳ La semana pasada vas ${last.done} de ${last.offered}: te ${missing === 1 ? "falta" : "faltan"} ${missing} para sumarla. Podés cargar hasta el ${longDate(last.closesOn)}.`,
    });
  } else if (last?.status === "shielded" && s.shield.usedWeekStart === last.start) {
    out.push({
      tone: "shield",
      text: `🛡️ La semana pasada hiciste ${last.done} de ${last.offered}. Usamos tu protector de ${monthOf(last.start)} y tu racha sigue viva.`,
    });
  } else if (last?.status === "failed" && s.current === 0) {
    out.push({
      tone: "lost",
      text: `💤 La semana pasada hiciste ${last.done} de ${last.offered} y ya habías usado el protector del mes. Arrancá una racha nueva esta semana.`,
    });
  }

  if (w.status === "met") {
    out.push({ tone: "good", text: `✅ Semana cumplida. Tu racha va en ${s.current} ${weeks(s.current)}.` });
  } else if (w.status === "pending") {
    const missing = w.needed - w.done;
    out.push({
      tone: "warn",
      text: `⚠️ Te ${missing === 1 ? "falta" : "faltan"} ${missing} ${trainings(missing)} para sumar la semana ${s.current + 1}. Tenés tiempo hasta el ${longDate(w.closesOn)}.`,
    });
  } else if (w.status === "empty") {
    out.push({ tone: "info", text: "Esta semana no hay entrenamientos programados: tu racha no cambia." });
  }
  return out;
}

const MILESTONE_KEY = "runtrack_streak_milestone";

function MilestoneModal({ current, milestones }: { current: number; milestones: number[] }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!milestones.includes(current)) return;
    try {
      if (localStorage.getItem(`${MILESTONE_KEY}_${current}`)) return;
      localStorage.setItem(`${MILESTONE_KEY}_${current}`, "1");
    } catch {
      /* sin almacenamiento: se muestra igual */
    }
    setOpen(true);
  }, [current, milestones]);

  if (!open) return null;
  const months = Math.round(current / 4);
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-sm rounded-3xl border border-amber-600/60 bg-slate-900 p-7 text-center shadow-2xl">
        <div className="text-6xl">🔥</div>
        <h2 className="mt-3 text-2xl font-bold text-white">¡{current} semanas seguidas!</h2>
        <p className="mt-2 text-sm text-slate-300">
          {current >= 52 ? "Un año entero sin cortar la racha. Enorme." : `${months === 1 ? "Un mes" : `${months} meses`} sin cortar la racha. Seguí así.`}
        </p>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="mt-5 w-full rounded-xl bg-amber-500 px-4 py-2.5 font-bold text-slate-950 hover:bg-amber-400"
        >
          ¡Vamos!
        </button>
      </div>
    </div>,
    document.body
  );
}

/** Racha por semanas en Mi Plan. */
export default function StreakCard({ dni }: { dni: string | null }) {
  const q = useQuery({
    queryKey: ["my-streak", dni],
    queryFn: () => apiClient.getMyStreak(),
    enabled: !!dni,
    retry: false,
    refetchOnMount: "always",
  });

  if (q.isLoading) {
    return <div className="h-40 animate-pulse rounded-3xl border border-slate-800 bg-slate-900/60" />;
  }
  if (q.isError || !q.data) {
    return (
      <div className="rounded-3xl border border-slate-800 bg-slate-900/80 p-4 text-sm text-slate-400">
        No pudimos cargar tu racha. Probá actualizar en un rato.
      </div>
    );
  }

  const s = q.data;
  const w = s.thisWeek;
  const today = todayISO();
  const alive = s.current > 0;
  const pct = w.needed > 0 ? Math.min(100, Math.round((w.done / w.needed) * 100)) : 0;

  return (
    <div className="rounded-3xl border border-slate-800 bg-slate-900/80 p-4 shadow-sm sm:p-5">
      <MilestoneModal current={s.current} milestones={s.milestones} />

      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className={`text-5xl leading-none ${alive ? "" : "opacity-40 grayscale"}`} aria-hidden>
            🔥
          </div>
          <div>
            <div className="text-4xl font-extrabold leading-none text-white">{s.current}</div>
            <div className="mt-1 text-sm font-medium text-slate-400">
              {weeks(s.current)} {alive ? "seguidas" : ""}
            </div>
          </div>
        </div>
        <div className="text-right text-xs text-slate-400">
          Mejor racha
          <div className="text-base font-bold text-white">
            {s.best} {weeks(s.best)}
          </div>
        </div>
      </div>

      {/* Días de esta semana */}
      <div className="mt-4 grid grid-cols-7 gap-1.5" aria-label="Entrenamientos de esta semana">
        {s.days.map((d, i) => {
          const hasEvents = d.events.length > 0;
          const allDone = hasEvents && d.events.every((e) => e.done);
          const past = d.date < today;
          const isToday = d.date === today;
          const canStillLoad = addDaysISO(d.date, 2) >= today;

          let cls = "bg-slate-800/40 text-slate-600";
          let label = "·";
          let title = "Sin entrenamiento";
          if (hasEvents) {
            title = d.events.map((e) => `${hourMinute(e.time)} ${e.title}${e.done ? " ✓" : ""}`).join("\n");
            if (allDone) {
              cls = "bg-emerald-700/80 text-emerald-50";
              label = "✓";
            } else if (past && !canStillLoad) {
              cls = "bg-rose-950/80 text-rose-300";
              label = "✗";
            } else if (past || isToday) {
              cls = "border border-dashed border-amber-500/70 text-amber-300";
              label = past ? "!" : hourMinute(d.events[0].time).replace(":00", "h");
            } else {
              cls = "border border-dashed border-slate-600 text-slate-400";
              label = hourMinute(d.events[0].time).replace(":00", "h");
            }
          }
          return (
            <div key={d.date} className="text-center" title={title}>
              <div className={`flex h-9 items-center justify-center rounded-xl text-sm font-semibold ${cls} ${isToday ? "ring-2 ring-primary-500/60" : ""}`}>
                {label}
              </div>
              <div className={`mt-1 text-[10.5px] font-bold ${isToday ? "text-primary-400" : "text-slate-500"}`}>{WEEKDAYS[i]}</div>
            </div>
          );
        })}
      </div>

      {w.offered > 0 && (
        <>
          <div className="mt-3 flex items-center justify-between text-sm">
            <span className="text-slate-300">
              Esta semana: <b className="text-white">{w.done} de {w.offered}</b>
            </span>
            <span className={w.status === "met" ? "font-semibold text-emerald-400" : "text-slate-400"}>
              {w.status === "met" ? "¡cumplida!" : `necesitás ${w.needed}`}
            </span>
          </div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-800">
            <div
              className={`h-full rounded-full ${w.status === "met" ? "bg-emerald-500" : "bg-gradient-to-r from-emerald-500 to-amber-400"}`}
              style={{ width: `${pct}%` }}
            />
          </div>
        </>
      )}

      <div className="mt-3 space-y-2">
        {messages(s).map((m, i) => (
          <div key={i} className={`rounded-2xl border px-3 py-2.5 text-sm font-medium ${toneClass[m.tone]}`}>
            {m.text}
          </div>
        ))}
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <div className="rounded-2xl border border-slate-800 px-3 py-2 text-xs text-slate-400">
          Protector de {MONTHS[new Date().getMonth()]}
          <div className="text-sm font-bold text-white">{s.shield.availableThisMonth ? "🛡️ Disponible" : "🛡️ Usado"}</div>
        </div>
        <div className="rounded-2xl border border-slate-800 px-3 py-2 text-xs text-slate-400">
          Próximo logro
          <div className="text-sm font-bold text-white">{s.nextMilestone ? `🏅 ${s.nextMilestone} semanas` : "🏆 ¡Todos!"}</div>
        </div>
      </div>

      <details className="mt-3 text-xs text-slate-500">
        <summary className="cursor-pointer select-none text-slate-400">¿Cómo funciona la racha?</summary>
        <p className="mt-2 leading-relaxed">
          Cada semana (de lunes a domingo) suma 1 si cargás al menos 2 de cada 3 entrenamientos de tu categoría: con 3 por semana
          necesitás 2, con 4 necesitás 3 y con 6 necesitás 4. Tenés hasta 2 días después de cada entrenamiento para cargarlo. Los
          entrenamientos libres no cuentan. Una vez por mes, si no llegás, el protector 🛡️ cuida tu racha.
        </p>
      </details>
    </div>
  );
}
