import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { RefreshCw } from "lucide-react";

import Loading from "../Loading";
import SelfWorkoutModal from "../SelfWorkoutModal";
import {
  apiClient,
  apiErrorInfo,
  type SelfWorkoutCreateDto,
  type SelfWorkoutResponseDto,
  type TrainingEvent,
} from "../../services/api";
import {
  addDaysISO,
  dayMonth,
  daysBetween,
  hourMinute,
  longDay,
  resultLine,
  shortDay,
  todayISO,
} from "../../utils/runnerDates";

type Tab = "next" | "past";
type Preset = "7" | "30" | "90" | "custom";
type Show = "all" | "done" | "missing" | "free";

const PRESETS: { id: Preset; label: string }[] = [
  { id: "7", label: "7 días" },
  { id: "30", label: "30 días" },
  { id: "90", label: "3 meses" },
  { id: "custom", label: "Elegir fechas" },
];

const SHOWS: { id: Show; label: string }[] = [
  { id: "all", label: "Todos" },
  { id: "done", label: "Completados" },
  { id: "missing", label: "Sin cargar" },
  { id: "free", label: "Libres" },
];

/** Días hacia adelante en "Próximos": la semana que viene (la API permite hasta 15). */
const NEXT_DAYS = 7;
/** Días hacia atrás que se muestran en "Para cargar" (igual al plazo de carga de la API). */
const PENDING_DAYS = 2;
/** Largo máximo de un rango personalizado (igual que la API). */
const MAX_RANGE_DAYS = 366;
const PAGE_SIZE = 20;

// ---------------------------------------------------------------- piezas visuales

const badgeTone = {
  today: "bg-primary-600 text-white",
  pending: "bg-amber-500 text-slate-950",
  upcoming: "bg-slate-700 text-slate-200",
  done: "bg-blue-900/80 text-blue-200",
  missing: "bg-red-900/80 text-red-200",
  free: "bg-emerald-900/80 text-emerald-200",
} as const;

function Badge({ tone, children }: { tone: keyof typeof badgeTone; children: ReactNode }) {
  return (
    <span className={`inline-block rounded-md px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide ${badgeTone[tone]}`}>
      {children}
    </span>
  );
}

function SectionTitle({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 px-1 pt-2">
      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">{title}</h3>
      {hint && <span className="text-xs text-slate-500">{hint}</span>}
    </div>
  );
}

const cardTone = {
  normal: "border-slate-700 bg-slate-900/50",
  today: "border-primary-600/70 bg-slate-900/60",
  pending: "border-amber-500/70 bg-amber-950/40",
} as const;

function TrainingCard({
  tone = "normal",
  badges,
  title,
  detail,
  action,
}: {
  tone?: keyof typeof cardTone;
  badges: ReactNode;
  title: string;
  detail?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className={`flex items-center gap-3 rounded-2xl border p-4 ${cardTone[tone]}`}>
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap gap-1.5">{badges}</div>
        <div className="font-semibold text-white">{title}</div>
        {detail && <div className="text-sm text-slate-400 line-clamp-2">{detail}</div>}
      </div>
      {action}
    </div>
  );
}

function ActionButton({ primary, onClick, children }: { primary?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={
        primary
          ? "h-11 shrink-0 rounded-xl bg-primary-600 px-4 text-sm font-semibold text-white hover:bg-primary-500"
          : "h-11 shrink-0 rounded-xl bg-slate-800 px-4 text-sm font-semibold text-slate-200 hover:bg-slate-700"
      }
    >
      {children}
    </button>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`rounded-full border px-3 py-1.5 text-sm font-semibold transition ${
        active
          ? "border-primary-500 bg-primary-900/40 text-primary-100"
          : "border-slate-700 bg-slate-900/60 text-slate-300 hover:bg-slate-800"
      }`}
    >
      {children}
    </button>
  );
}

function ErrorBox({ error }: { error: unknown }) {
  return <div className="rounded-2xl border border-red-800/60 bg-red-950/30 p-4 text-sm text-red-200">{apiErrorInfo(error).message}</div>;
}

function deadlineText(ev: TrainingEvent, today: string): string {
  if (!ev.submitUntil) return "";
  const left = daysBetween(today, ev.submitUntil);
  if (left <= 0) return "Hoy es el último día para cargarlo";
  if (left === 1) return "Tenés tiempo hasta mañana";
  return `Tenés tiempo hasta el ${dayMonth(ev.submitUntil)}`;
}

function eventDetail(ev: TrainingEvent): string | undefined {
  if (ev.completed && ev.myResult) return resultLine(ev.myResult);
  return [ev.location, ev.notes].filter(Boolean).join(" · ") || undefined;
}

function sortByDateTime(a: TrainingEvent, b: TrainingEvent) {
  return a.date === b.date ? a.time.localeCompare(b.time) : a.date.localeCompare(b.date);
}

// ---------------------------------------------------------------- componente

/** Lista de entrenamientos de "Mi Plan": Próximos (con los pendientes de cargar) y Anteriores con filtros. */
export default function RunnerTrainings({ dni }: { dni: string | null }) {
  const nav = useNavigate();
  const qc = useQueryClient();
  const today = todayISO();

  const [tab, setTab] = useState<Tab>("next");
  const [preset, setPreset] = useState<Preset>("30");
  const [customFrom, setCustomFrom] = useState(addDaysISO(today, -30));
  const [customTo, setCustomTo] = useState(addDaysISO(today, -1));
  const [show, setShow] = useState<Show>("all");
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [showAllFree, setShowAllFree] = useState(false);
  const [freeModalOpen, setFreeModalOpen] = useState(false);

  // ---------- rango de "Anteriores"
  const range = useMemo(() => {
    if (preset !== "custom") return { from: addDaysISO(today, -Number(preset)), to: addDaysISO(today, -1), error: null };
    if (!customFrom || !customTo) return { from: customFrom, to: customTo, error: "Elegí las dos fechas." };
    if (customFrom > customTo) return { from: customFrom, to: customTo, error: "La fecha \"desde\" tiene que ser anterior a \"hasta\"." };
    if (customTo > today) return { from: customFrom, to: customTo, error: "La fecha \"hasta\" no puede ser posterior a hoy." };
    if (daysBetween(customFrom, customTo) > MAX_RANGE_DAYS) return { from: customFrom, to: customTo, error: "Elegí un rango de hasta un año." };
    return { from: customFrom, to: customTo, error: null };
  }, [preset, customFrom, customTo, today]);

  useEffect(() => setVisible(PAGE_SIZE), [preset, customFrom, customTo, show, tab]);

  // ---------- datos
  const nextQ = useQuery({
    queryKey: ["my-training-events", dni, "next", today],
    queryFn: () => apiClient.getMyTrainingEvents({ from: addDaysISO(today, -PENDING_DAYS), to: addDaysISO(today, NEXT_DAYS) }),
    enabled: !!dni,
    retry: false,
    refetchOnMount: "always",
  });

  const pastQ = useQuery({
    queryKey: ["my-training-events", dni, "past", range.from, range.to],
    queryFn: () => apiClient.getMyTrainingEvents({ from: range.from, to: range.to }),
    enabled: !!dni && tab === "past" && !range.error,
    retry: false,
  });

  const freeQ = useQuery({
    queryKey: ["my-self-workouts", dni],
    queryFn: () => apiClient.getMyWorkoutLogs(),
    enabled: !!dni,
    refetchOnMount: "always",
  });

  const freeWorkouts = useMemo(
    () =>
      (freeQ.data ?? [])
        .filter((w) => w.isSelfRegistered)
        .sort((a, b) => (a.date === b.date ? b.id - a.id : b.date.localeCompare(a.date))),
    [freeQ.data]
  );

  const createFreeM = useMutation({
    mutationFn: (dto: SelfWorkoutCreateDto) => apiClient.createSelfWorkout(dto),
    onSuccess: async () => {
      toast.success("Entrenamiento guardado ✅");
      setFreeModalOpen(false);
      await qc.invalidateQueries({ queryKey: ["my-self-workouts", dni] });
    },
    onError: (e) => toast.error(apiErrorInfo(e).message),
  });

  const deleteFreeM = useMutation({
    mutationFn: (id: number) => apiClient.deleteSelfWorkout(id),
    onSuccess: async () => {
      toast.success("Entrenamiento eliminado");
      await qc.invalidateQueries({ queryKey: ["my-self-workouts", dni] });
    },
    onError: (e) => toast.error(apiErrorInfo(e).message),
  });

  function deleteFree(w: SelfWorkoutResponseDto) {
    if (confirm(`¿Eliminar "${w.selfRegisteredTitle ?? "entrenamiento libre"}" del ${dayMonth(w.date)}?`)) deleteFreeM.mutate(w.id);
  }

  function refresh() {
    void qc.invalidateQueries({ queryKey: ["my-training-events", dni], exact: false });
    void qc.invalidateQueries({ queryKey: ["my-self-workouts", dni] });
  }

  // ---------- Próximos
  const next = useMemo(() => {
    const all = [...(nextQ.data ?? [])].sort(sortByDateTime);
    return {
      pending: all.filter((e) => e.date < today && !e.completed && e.canSubmit !== false).reverse(),
      today: all.filter((e) => e.date === today),
      upcoming: all.filter((e) => e.date > today),
    };
  }, [nextQ.data, today]);

  // ---------- Anteriores
  type PastItem = { kind: "event"; date: string; ev: TrainingEvent } | { kind: "free"; date: string; w: SelfWorkoutResponseDto };

  const past = useMemo(() => {
    const events = pastQ.data ?? [];
    const free = freeWorkouts.filter((w) => w.date >= range.from && w.date <= range.to);
    const items: PastItem[] = [];
    if (show !== "free")
      for (const ev of events) {
        if (show === "done" && !ev.completed) continue;
        if (show === "missing" && ev.completed) continue;
        items.push({ kind: "event", date: ev.date, ev });
      }
    if (show === "all" || show === "free") for (const w of free) items.push({ kind: "free", date: w.date, w });
    items.sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      const ta = a.kind === "event" ? a.ev.time : "";
      const tb = b.kind === "event" ? b.ev.time : "";
      return tb.localeCompare(ta);
    });
    return {
      items,
      total: events.length,
      completed: events.filter((e) => e.completed).length,
      free: free.length,
    };
  }, [pastQ.data, freeWorkouts, range.from, range.to, show]);

  const open = (ev: TrainingEvent) => nav(`/runner/event/${ev.id}`);

  // ---------------------------------------------------------------- render

  return (
    <div className="space-y-4">
      <SelfWorkoutModal
        open={freeModalOpen}
        onClose={() => setFreeModalOpen(false)}
        onSave={(dto) => createFreeM.mutate(dto)}
        isSaving={createFreeM.isPending}
      />

      <div className="flex items-center gap-2">
        <div role="tablist" aria-label="Entrenamientos" className="flex flex-1 gap-1 rounded-2xl border border-slate-800 bg-slate-900/80 p-1">
          {(["next", "past"] as Tab[]).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={`flex-1 rounded-xl py-2.5 text-sm font-bold transition ${
                tab === t ? "bg-primary-600 text-white" : "text-slate-400 hover:text-white"
              }`}
            >
              {t === "next" ? "Próximos" : "Anteriores"}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={refresh}
          aria-label="Actualizar"
          title="Actualizar"
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-slate-800 bg-slate-900/80 text-slate-300 hover:text-white"
        >
          <RefreshCw size={18} className={nextQ.isFetching || pastQ.isFetching ? "animate-spin" : ""} />
        </button>
      </div>

      {tab === "next" ? (
        <div className="space-y-3">
          {nextQ.isLoading ? (
            <Loading />
          ) : nextQ.isError ? (
            <ErrorBox error={nextQ.error} />
          ) : (
            <>
              {next.pending.length > 0 && (
                <>
                  <SectionTitle title="Para cargar" hint={`Tenés hasta ${PENDING_DAYS} días`} />
                  {next.pending.map((ev) => {
                    const ago = daysBetween(ev.date, today);
                    return (
                      <TrainingCard
                        key={ev.id}
                        tone="pending"
                        badges={<Badge tone="pending">{ago === 1 ? "Ayer" : "Anteayer"} · {longDay(ev.date)}</Badge>}
                        title={ev.title ?? "Entrenamiento"}
                        detail={deadlineText(ev, today)}
                        action={<ActionButton primary onClick={() => open(ev)}>Cargar</ActionButton>}
                      />
                    );
                  })}
                </>
              )}

              <SectionTitle title="Hoy" hint={longDay(today)} />
              {next.today.length === 0 ? (
                <div className="px-1 text-sm text-slate-400">Hoy no hay entrenamiento programado.</div>
              ) : (
                next.today.map((ev) => (
                  <TrainingCard
                    key={ev.id}
                    tone="today"
                    badges={
                      <>
                        <Badge tone="today">Hoy {hourMinute(ev.time)}</Badge>
                        {ev.completed && <Badge tone="done">✓ Completado</Badge>}
                      </>
                    }
                    title={ev.title ?? "Entrenamiento"}
                    detail={eventDetail(ev)}
                    action={<ActionButton primary onClick={() => open(ev)}>Abrir</ActionButton>}
                  />
                ))
              )}

              <SectionTitle title="Próximos días" hint={`hasta el ${dayMonth(addDaysISO(today, NEXT_DAYS))}`} />
              {next.upcoming.length === 0 ? (
                <div className="px-1 text-sm text-slate-400">No hay entrenamientos cargados para los próximos días.</div>
              ) : (
                next.upcoming.map((ev) => (
                  <TrainingCard
                    key={ev.id}
                    badges={
                      <Badge tone="upcoming">
                        {daysBetween(today, ev.date) === 1 ? `Mañana · ${shortDay(ev.date)}` : shortDay(ev.date)} {hourMinute(ev.time)}
                      </Badge>
                    }
                    title={ev.title ?? "Entrenamiento"}
                    detail={eventDetail(ev)}
                    action={<ActionButton onClick={() => open(ev)}>Ver</ActionButton>}
                  />
                ))
              )}
            </>
          )}

          <SectionTitle title="Entrenamiento libre" />
          <button
            type="button"
            onClick={() => setFreeModalOpen(true)}
            className="w-full rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-500"
          >
            + Cargar entrenamiento libre
          </button>
          {freeQ.isLoading ? (
            <Loading />
          ) : freeWorkouts.length === 0 ? (
            <div className="px-1 text-sm text-slate-400">Todavía no cargaste entrenamientos libres.</div>
          ) : (
            <div className="space-y-2 rounded-2xl border border-dashed border-slate-700 p-3">
              {(showAllFree ? freeWorkouts : freeWorkouts.slice(0, 1)).map((w, i) => (
                <div key={w.id} className="flex items-start justify-between gap-3 rounded-xl p-1">
                  <div className="min-w-0 space-y-0.5">
                    <div className="font-semibold text-white">
                      {!showAllFree && i === 0 ? "Último: " : ""}
                      {shortDay(w.date)} — {w.selfRegisteredTitle ?? "Entrenamiento libre"}
                    </div>
                    <div className="text-sm text-slate-400">{resultLine(w)}</div>
                    {w.notes && <div className="text-sm text-slate-500 line-clamp-2">{w.notes}</div>}
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteFree(w)}
                    disabled={deleteFreeM.isPending}
                    className="shrink-0 rounded-lg border border-red-700/50 bg-red-900/20 px-2.5 py-1 text-xs text-red-200 hover:bg-red-900/40 disabled:opacity-50"
                  >
                    Eliminar
                  </button>
                </div>
              ))}
              {freeWorkouts.length > 1 && (
                <button
                  type="button"
                  onClick={() => setShowAllFree((v) => !v)}
                  className="px-1 text-sm font-semibold text-primary-400 hover:text-primary-300"
                >
                  {showAllFree ? "Mostrar solo el último" : `Ver todos mis libres (${freeWorkouts.length}) ›`}
                </button>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2" aria-label="Período">
            {PRESETS.map((p) => (
              <Chip key={p.id} active={preset === p.id} onClick={() => setPreset(p.id)}>
                {p.label}
              </Chip>
            ))}
          </div>

          {preset === "custom" && (
            <div className="grid grid-cols-2 gap-2">
              <label className="rounded-xl border border-slate-700 bg-slate-900/60 px-3 py-2">
                <span className="block text-[11px] font-bold uppercase text-slate-500">Desde</span>
                <input
                  id="past-from"
                  type="date"
                  value={customFrom}
                  max={today}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  className="w-full bg-transparent text-sm font-semibold text-white [color-scheme:dark] focus:outline-none"
                />
              </label>
              <label className="rounded-xl border border-slate-700 bg-slate-900/60 px-3 py-2">
                <span className="block text-[11px] font-bold uppercase text-slate-500">Hasta</span>
                <input
                  id="past-to"
                  type="date"
                  value={customTo}
                  max={today}
                  onChange={(e) => setCustomTo(e.target.value)}
                  className="w-full bg-transparent text-sm font-semibold text-white [color-scheme:dark] focus:outline-none"
                />
              </label>
            </div>
          )}

          <div className="flex flex-wrap gap-2" aria-label="Mostrar">
            {SHOWS.map((s) => (
              <Chip key={s.id} active={show === s.id} onClick={() => setShow(s.id)}>
                {s.label}
              </Chip>
            ))}
          </div>

          {range.error ? (
            <div className="rounded-2xl border border-amber-700/60 bg-amber-950/30 p-4 text-sm text-amber-200">{range.error}</div>
          ) : pastQ.isLoading ? (
            <Loading />
          ) : pastQ.isError ? (
            <ErrorBox error={pastQ.error} />
          ) : (
            <>
              <SectionTitle
                title={`${dayMonth(range.from)} al ${dayMonth(range.to)}`}
                hint={`${past.total} ${past.total === 1 ? "entrenamiento" : "entrenamientos"} · ${past.completed} ${
                  past.completed === 1 ? "completado" : "completados"
                }${past.free ? ` · ${past.free} ${past.free === 1 ? "libre" : "libres"}` : ""}`}
              />
              {past.items.length === 0 ? (
                <div className="px-1 text-sm text-slate-400">No hay entrenamientos para mostrar en este período.</div>
              ) : (
                past.items.slice(0, visible).map((it) =>
                  it.kind === "free" ? (
                    <TrainingCard
                      key={`free-${it.w.id}`}
                      badges={<Badge tone="free">✓ Libre</Badge>}
                      title={`${shortDay(it.w.date)} · ${it.w.selfRegisteredTitle ?? "Entrenamiento libre"}`}
                      detail={resultLine(it.w)}
                    />
                  ) : (
                    <TrainingCard
                      key={`ev-${it.ev.id}`}
                      tone={it.ev.canSubmit ? "pending" : "normal"}
                      badges={
                        it.ev.completed ? (
                          <Badge tone="done">✓ Completado</Badge>
                        ) : it.ev.canSubmit ? (
                          <Badge tone="pending">Para cargar</Badge>
                        ) : (
                          <Badge tone="missing">Sin cargar</Badge>
                        )
                      }
                      title={`${shortDay(it.ev.date)} · ${it.ev.title ?? "Entrenamiento"}`}
                      detail={
                        it.ev.completed
                          ? eventDetail(it.ev)
                          : it.ev.canSubmit
                          ? deadlineText(it.ev, today)
                          : "Plazo de carga vencido"
                      }
                      action={
                        <ActionButton primary={!!it.ev.canSubmit} onClick={() => open(it.ev)}>
                          {it.ev.canSubmit ? "Cargar" : "Ver"}
                        </ActionButton>
                      }
                    />
                  )
                )
              )}
              {past.items.length > visible && (
                <button
                  type="button"
                  onClick={() => setVisible((v) => v + PAGE_SIZE)}
                  className="w-full py-2 text-sm font-semibold text-primary-400 hover:text-primary-300"
                >
                  Ver más ({past.items.length - visible}) ›
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
