import { useParams, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createPortal } from "react-dom";
import toast from "react-hot-toast";
import Loading from "../components/Loading";
import RunnerHeader from "../components/RunnerHeader";
import {
  apiErrorInfo,
  apiClient,
  getRunnerUsername,
  RunnerTrainingSubmissionDto,
  TrainingEvent,
} from "../services/api";
import { useState, useEffect, useMemo, type ReactNode } from "react";
import { dayMonth, hourMinute, longDay, todayISO, addDaysISO } from "../utils/runnerDates";

/** 2 = fui al entrenamiento, 4 = lo hice solo (mismos valores que la API). */
type Status = 2 | 4;

const STATUS_OPTIONS: { value: Status; icon: string; label: string; hint: string }[] = [
  { value: 2, icon: "👟", label: "Fui al entreno", hint: "Con el grupo" },
  { value: 4, icon: "🏃", label: "Lo hice solo", hint: "Por mi cuenta" },
];

const RPE_OPTIONS = [
  { value: 1, icon: "😌", label: "Muy suave" },
  { value: 2, icon: "🙂", label: "Suave" },
  { value: 3, icon: "😤", label: "Moderado" },
  { value: 4, icon: "🥵", label: "Duro" },
  { value: 5, icon: "🔥", label: "Máximo" },
];

// Mismos límites que valida la API
const MIN_KM = 0.5;
const MAX_KM = 60;
const MIN_MINUTES = 5;
const MAX_MINUTES = 480;
const MIN_PACE = 2.5;
const MAX_PACE = 20;
const MAX_NOTES = 500;

interface MyAttendanceResponse {
  exists: boolean;
  status?: number;
}

interface MyWorkoutLogResponse {
  exists: boolean;
  distanceKm?: number;
  durationMin?: number;
  rpe?: number;
  hadPain?: boolean;
  notes?: string;
}

/** "10,5" o "10.5" → 10.5 (null si no es un número válido). */
function parseKm(value: string): number | null {
  const v = value.trim().replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(v)) return null;
  return Number(v);
}

/** Solo dígitos, como máximo `max` caracteres. */
const digits = (v: string, max: number) => v.replace(/\D/g, "").slice(0, max);

/** "1:02:30" o "45:10" a partir de minutos. */
function clock(minutes: number): string {
  const total = Math.round(minutes * 60);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mmss = `${String(m).padStart(h ? 2 : 1, "0")}:${String(s).padStart(2, "0")}`;
  return h ? `${h}:${mmss}` : mmss;
}

/** "5:32" a partir de minutos por km. */
function formatPace(minPerKm: number): string {
  const total = Math.round(minPerKm * 60);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

function SectionTitle({ children }: { children: ReactNode }) {
  return <h3 className="mb-2 px-1 text-xs font-bold uppercase tracking-wider text-slate-400">{children}</h3>;
}

function Notice({ tone, icon, title, children }: { tone: "info" | "warn" | "bad"; icon: string; title: string; children: ReactNode }) {
  const cls = {
    info: "border-sky-600/30 bg-sky-900/20",
    warn: "border-amber-600/30 bg-amber-900/20",
    bad: "border-red-600/30 bg-red-900/20",
  }[tone];
  return (
    <div className={`flex items-start gap-3 rounded-2xl border p-4 ${cls}`}>
      <span className="text-xl">{icon}</span>
      <div>
        <div className="font-semibold text-white">{title}</div>
        <div className="text-sm text-slate-200">{children}</div>
      </div>
    </div>
  );
}

export default function RunnerEvent() {
  const { id } = useParams();
  const trainingEventId = Number(id);
  const nav = useNavigate();
  const qc = useQueryClient();
  const dni = getRunnerUsername();
  const enabledEvent = Number.isFinite(trainingEventId) && trainingEventId > 0;

  const [status, setStatus] = useState<Status>(2);
  const [km, setKm] = useState("");
  const [hh, setHh] = useState("");
  const [mm, setMm] = useState("");
  const [ss, setSs] = useState("");
  const [rpe, setRpe] = useState<number | null>(null);
  const [hadPain, setHadPain] = useState(false);
  const [notes, setNotes] = useState("");
  const [triedSave, setTriedSave] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [hasSubmitted, setHasSubmitted] = useState(false);

  const evQ = useQuery({
    queryKey: ["training-event", dni, trainingEventId],
    queryFn: async () => {
      try {
        return await apiClient.getMyTrainingEvent(trainingEventId);
      } catch (e) {
        if (apiErrorInfo(e).status === 404) return null;
        throw e;
      }
    },
    enabled: enabledEvent && !!dni,
    retry: false,
    refetchOnMount: "always",
  });

  const myAttQ = useQuery({
    queryKey: ["my-attendance", dni, trainingEventId],
    queryFn: () => apiClient.getMyAttendance(trainingEventId),
    enabled: enabledEvent && !!dni,
    retry: false,
    refetchOnMount: "always",
  });

  const myLogQ = useQuery({
    queryKey: ["my-workout-log", dni, trainingEventId],
    queryFn: () => apiClient.getMyWorkoutLog(trainingEventId),
    enabled: enabledEvent && !!dni,
    retry: false,
    refetchOnMount: "always",
  });

  const event = evQ.data as TrainingEvent | null | undefined;
  const today = todayISO();
  const isFutureEvent = !!event?.date && event.date > today;
  const isExpired = !!event?.date && addDaysISO(event.date, 2) < today;

  const myAtt = myAttQ.data as MyAttendanceResponse | undefined;
  const myLog = myLogQ.data as MyWorkoutLogResponse | undefined;
  const alreadySubmitted = !!myAtt?.exists || !!myLog?.exists || hasSubmitted;
  const readOnly = isFutureEvent || alreadySubmitted || isExpired;

  // Precarga de lo ya cargado
  useEffect(() => {
    if (myAtt?.exists && (myAtt.status === 2 || myAtt.status === 4)) setStatus(myAtt.status);
  }, [myAtt?.exists, myAtt?.status]);

  useEffect(() => {
    if (!myLog?.exists) return;
    setKm(myLog.distanceKm != null ? String(myLog.distanceKm).replace(".", ",") : "");
    if (myLog.durationMin != null) {
      const totalSec = Math.round(Number(myLog.durationMin) * 60);
      setHh(String(Math.floor(totalSec / 3600)));
      setMm(String(Math.floor((totalSec % 3600) / 60)).padStart(2, "0"));
      setSs(String(totalSec % 60).padStart(2, "0"));
    }
    setRpe(typeof myLog.rpe === "number" ? myLog.rpe : null);
    setHadPain(!!myLog.hadPain);
    setNotes(myLog.notes ?? "");
  }, [myLog?.exists, myLog?.distanceKm, myLog?.durationMin, myLog?.rpe, myLog?.hadPain, myLog?.notes]);

  // ---------- validación en vivo
  const check = useMemo(() => {
    const kmValue = parseKm(km);
    const h = Number(hh || 0);
    const m = Number(mm || 0);
    const s = Number(ss || 0);
    const minutes = h * 60 + m + s / 60;

    const errors: Partial<Record<"km" | "time" | "rpe" | "notes" | "pace", string>> = {};
    if (!km.trim()) errors.km = "Ingresá la distancia.";
    else if (kmValue === null) errors.km = "Usá un número, por ejemplo 10,5.";
    else if (kmValue < MIN_KM || kmValue > MAX_KM) errors.km = `La distancia va de ${MIN_KM.toString().replace(".", ",")} a ${MAX_KM} km.`;

    if (m > 59) errors.time = "Los minutos van de 0 a 59. Si fueron más, sumá una hora.";
    else if (s > 59) errors.time = "Los segundos van de 0 a 59. Revisá el número.";
    else if (!hh && !mm && !ss) errors.time = "Ingresá el tiempo.";
    else if (minutes < MIN_MINUTES || minutes > MAX_MINUTES) errors.time = `El tiempo va de ${MIN_MINUTES} minutos a ${MAX_MINUTES / 60} horas.`;

    if (rpe === null) errors.rpe = "Elegí cómo te sentiste.";
    if (notes.trim().length > MAX_NOTES) errors.notes = `Máximo ${MAX_NOTES} caracteres.`;

    const pace = kmValue && minutes > 0 ? minutes / kmValue : null;
    if (!errors.km && !errors.time && pace !== null && (pace < MIN_PACE || pace > MAX_PACE))
      errors.pace = `Un ritmo de ${formatPace(pace)} /km no parece real. Revisá la distancia y el tiempo.`;

    return { kmValue, minutes, pace, errors, valid: Object.keys(errors).length === 0 };
  }, [km, hh, mm, ss, rpe, notes]);

  const submitMut = useMutation({
    mutationFn: (dto: RunnerTrainingSubmissionDto) => apiClient.submitRunnerTraining(trainingEventId, dto),
    onSuccess: async () => {
      toast.success("Entrenamiento guardado ✅");
      setHasSubmitted(true);
      setConfirmOpen(false);
      for (const key of ["my-attendance", "my-workout-log", "weekly-kpis", "workout-logs", "my-training-events", "training-event", "my-streak"])
        await qc.invalidateQueries({ queryKey: [key], exact: false });
    },
    onError: (err: unknown) => {
      setConfirmOpen(false);
      toast.error(apiErrorInfo(err).message || "No se pudo guardar el entrenamiento");
    },
  });

  function save() {
    if (readOnly) return;
    setTriedSave(true);
    if (!check.valid) {
      toast.error("Revisá los datos marcados en rojo");
      return;
    }
    setConfirmOpen(true);
  }

  function confirmSave() {
    submitMut.mutate({
      status,
      distanceKm: check.kmValue ?? 0,
      durationMin: Math.round(check.minutes * 100) / 100,
      rpe: rpe ?? 3,
      hadPain,
      notes: notes.trim() || null,
    });
  }

  if (evQ.isLoading) return <Loading />;
  if (!event) return <div className="p-6 text-white">Entrenamiento no encontrado.</div>;

  const show = (field: keyof typeof check.errors) => (triedSave || field === "pace" || field === "notes" ? check.errors[field] : undefined);
  const timeError = triedSave ? check.errors.time : check.errors.time?.includes("van de 0 a 59") ? check.errors.time : undefined;
  const fieldBorder = (bad?: string) => (bad ? "border-rose-500/80" : "border-slate-700 focus-within:border-primary-500");

  const timeBox = (value: string, set: (v: string) => void, label: string, max: number, id: string, invalid: boolean) => (
    <label className={`flex flex-col items-center rounded-2xl border bg-slate-900/70 py-2 ${invalid ? "border-rose-500/80" : "border-slate-700 focus-within:border-primary-500"}`}>
      <input
        id={id}
        value={value}
        onChange={(e) => set(digits(e.target.value, max))}
        onBlur={() => id !== "time-h" && value.length === 1 && set(value.padStart(2, "0"))}
        inputMode="numeric"
        placeholder={id === "time-h" ? "0" : "00"}
        disabled={readOnly}
        className="w-full bg-transparent text-center text-3xl font-bold text-white placeholder:text-slate-700 focus:outline-none disabled:opacity-80"
        aria-label={label}
      />
      <span className="text-[11px] font-bold uppercase text-slate-500">{label}</span>
    </label>
  );

  const resultsCard = (
    <div className="space-y-5 rounded-3xl border border-slate-800 bg-slate-900/50 p-4 sm:p-5">
      <div>
        <SectionTitle>¿Cómo lo hiciste?</SectionTitle>
        <div className="grid grid-cols-2 gap-2">
          {STATUS_OPTIONS.map((o) => (
            <button
              key={o.value}
              type="button"
              onClick={() => setStatus(o.value)}
              disabled={readOnly}
              aria-pressed={status === o.value}
              className={`rounded-2xl border px-3 py-3 text-center transition disabled:cursor-default ${
                status === o.value ? "border-primary-500 bg-primary-900/40 text-white" : "border-slate-700 bg-slate-900/70 text-slate-300 hover:bg-slate-800"
              }`}
            >
              <div className="text-2xl">{o.icon}</div>
              <div className="text-sm font-bold">{o.label}</div>
              <div className="text-xs text-slate-400">{o.hint}</div>
            </button>
          ))}
        </div>
      </div>

      <div>
        <SectionTitle>Distancia</SectionTitle>
        <label className={`flex items-baseline justify-center gap-2 rounded-2xl border bg-slate-900/70 px-4 py-3 ${fieldBorder(show("km"))}`}>
          <input
            id="distance-km"
            value={km}
            onChange={(e) => setKm(e.target.value.replace(/[^\d.,]/g, "").slice(0, 6))}
            inputMode="decimal"
            placeholder="0,0"
            disabled={readOnly}
            style={{ width: `${Math.max(3, km.length) + 0.5}ch` }}
            className="bg-transparent text-center text-4xl font-bold text-white placeholder:text-slate-700 focus:outline-none disabled:opacity-80"
            aria-label="Distancia en kilómetros"
          />
          <span className="text-lg font-semibold text-slate-400">km</span>
        </label>
        {show("km") && <p className="mt-1.5 px-1 text-sm text-rose-300">{show("km")}</p>}
      </div>

      <div>
        <SectionTitle>Tiempo</SectionTitle>
        <div className="grid grid-cols-[1fr_auto_1fr_auto_1fr] items-center gap-1.5">
          {timeBox(hh, setHh, "Horas", 1, "time-h", !!timeError && !!triedSave && !mm && !ss && !hh)}
          <span className="text-2xl font-bold text-slate-600">:</span>
          {timeBox(mm, setMm, "Min", 2, "time-m", Number(mm || 0) > 59 || (!!triedSave && !!timeError && !(Number(ss || 0) > 59)))}
          <span className="text-2xl font-bold text-slate-600">:</span>
          {timeBox(ss, setSs, "Seg", 2, "time-s", Number(ss || 0) > 59)}
        </div>
        {timeError && <p className="mt-1.5 px-1 text-sm text-rose-300">{timeError}</p>}
        {check.pace !== null && !check.errors.km && !check.errors.time && (
          <div className={`mt-2 flex items-center justify-between rounded-xl px-3 py-2 text-sm ${check.errors.pace ? "bg-rose-950/40" : "bg-slate-950/60"}`}>
            <span className="text-slate-400">
              Ritmo promedio · {clock(check.minutes)}
            </span>
            <span className={`text-base font-bold ${check.errors.pace ? "text-rose-300" : "text-primary-400"}`}>{formatPace(check.pace)} /km</span>
          </div>
        )}
        {check.errors.pace && <p className="mt-1.5 px-1 text-sm text-rose-300">{check.errors.pace}</p>}
      </div>
    </div>
  );

  const feelingCard = (
    <div className="space-y-5 rounded-3xl border border-slate-800 bg-slate-900/50 p-4 sm:p-5">
      <div>
        <SectionTitle>Esfuerzo</SectionTitle>
        <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label="Esfuerzo">
          {RPE_OPTIONS.map((o) => (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={rpe === o.value}
              onClick={() => setRpe(o.value)}
              disabled={readOnly}
              className={`rounded-2xl border px-1 py-2.5 text-center transition disabled:cursor-default ${
                rpe === o.value ? "border-purple-500 bg-purple-900/40 text-white" : "border-slate-700 bg-slate-900/70 text-slate-400 hover:bg-slate-800"
              } ${show("rpe") ? "border-rose-500/60" : ""}`}
            >
              <div className="text-xl leading-none">{o.icon}</div>
              <div className="mt-1 text-[11px] font-bold leading-tight">
                {o.value}
                <br />
                {o.label}
              </div>
            </button>
          ))}
        </div>
        {show("rpe") && <p className="mt-1.5 px-1 text-sm text-rose-300">{show("rpe")}</p>}
      </div>

      <div>
        <SectionTitle>¿Tuviste dolor o molestia?</SectionTitle>
        <button
          type="button"
          role="switch"
          aria-checked={hadPain}
          onClick={() => setHadPain((v) => !v)}
          disabled={readOnly}
          className="flex w-full items-center justify-between rounded-2xl border border-slate-700 bg-slate-900/70 px-4 py-3 text-left disabled:cursor-default"
        >
          <span className="text-slate-200">{hadPain ? "Sí, tuve dolor" : "No, me sentí bien"}</span>
          <span className={`relative h-7 w-12 rounded-full transition ${hadPain ? "bg-rose-600" : "bg-slate-700"}`}>
            <span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition-all ${hadPain ? "left-6" : "left-1"}`} />
          </span>
        </button>
      </div>

      <div>
        <SectionTitle>Mensaje para el coach (opcional)</SectionTitle>
        <textarea
          id="workout-notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={4}
          disabled={readOnly}
          placeholder={hadPain ? "Contale dónde te dolió y cuándo empezó…" : "Cómo te sentiste, el clima, lo que quieras contarle…"}
          className={`w-full resize-none rounded-2xl border bg-slate-900/70 px-4 py-3 text-white placeholder:text-slate-500 focus:outline-none ${fieldBorder(show("notes"))}`}
        />
        <div className="mt-1 flex justify-between px-1 text-xs text-slate-500">
          <span>🔔 Le llega al coach como notificación</span>
          <span className={notes.trim().length > MAX_NOTES ? "text-rose-300" : ""}>
            {notes.trim().length}/{MAX_NOTES}
          </span>
        </div>
      </div>
    </div>
  );

  const saveLabel = submitMut.isPending ? "Guardando…" : alreadySubmitted ? "Guardado" : "Guardar entrenamiento";

  return (
    <div className="min-h-screen bg-slate-950 text-white">
      <header className="sticky top-0 z-40 border-b border-slate-800 bg-slate-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <RunnerHeader onBack={() => nav("/runner/plan")} />
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-4 px-4 pb-28 pt-5 md:pb-10">
        {/* Entrenamiento */}
        <div className="rounded-3xl border border-slate-800 bg-slate-900/80 p-4 sm:p-5">
          <span className="rounded-md bg-primary-900/70 px-2 py-0.5 text-xs font-bold uppercase text-primary-200">
            {longDay(event.date)} · {hourMinute(event.time)}
          </span>
          <h1 className="mt-2 text-xl font-bold text-white sm:text-2xl">{event.title ?? "Entrenamiento"}</h1>
          {event.location && <div className="mt-0.5 text-sm text-slate-400">📍 {event.location}</div>}
          {event.notes && <div className="mt-3 whitespace-pre-line rounded-2xl bg-slate-950/50 p-3 text-sm leading-relaxed text-slate-200">{event.notes}</div>}
        </div>

        {isFutureEvent && (
          <Notice tone="info" icon="ℹ️" title="Entrenamiento futuro">
            Podés verlo, pero vas a poder cargarlo desde el {dayMonth(event.date)}.
          </Notice>
        )}
        {alreadySubmitted && (
          <Notice tone="warn" icon="✅" title="Ya lo cargaste">
            Este entrenamiento ya está registrado y no se puede modificar.
          </Notice>
        )}
        {!alreadySubmitted && isExpired && (
          <Notice tone="bad" icon="⏰" title="Se venció el plazo">
            Pasaron más de 2 días desde el entrenamiento y ya no se puede cargar.
          </Notice>
        )}
        {!readOnly && event.submitUntil && (
          <p className="px-1 text-sm text-slate-400">Tenés tiempo de cargarlo hasta el {longDay(event.submitUntil)}.</p>
        )}

        <div className="grid gap-4 lg:grid-cols-2">
          {resultsCard}
          {feelingCard}
        </div>

        {!readOnly || alreadySubmitted ? (
          <div className="hidden justify-center md:flex">
            <button
              onClick={save}
              disabled={readOnly || submitMut.isPending}
              className="w-full max-w-md rounded-2xl bg-primary-600 px-6 py-4 text-lg font-semibold text-white transition hover:bg-primary-500 disabled:opacity-60"
              type="button"
            >
              {saveLabel}
            </button>
          </div>
        ) : null}
      </main>

      {!readOnly && (
        <div className="fixed bottom-0 left-0 right-0 z-40 border-t border-slate-800 bg-slate-950/90 p-4 backdrop-blur md:hidden">
          <button
            onClick={save}
            disabled={submitMut.isPending}
            className="w-full rounded-2xl bg-primary-600 px-5 py-3.5 text-base font-semibold text-white transition hover:bg-primary-500 disabled:opacity-60"
            type="button"
          >
            {saveLabel}
          </button>
        </div>
      )}

      {confirmOpen &&
        createPortal(
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true">
            <div className="w-full max-w-sm rounded-3xl border border-slate-700 bg-slate-900 p-6 shadow-xl">
              <h2 className="text-xl font-bold text-white">¿Guardamos el entrenamiento?</h2>
              <p className="mt-1 text-sm text-slate-400">Revisá los datos: después de guardar no se pueden cambiar.</p>
              <dl className="mt-4 space-y-2 rounded-2xl bg-slate-950/60 p-4 text-sm">
                {[
                  ["Cómo", STATUS_OPTIONS.find((o) => o.value === status)?.label],
                  ["Distancia", `${km.replace(".", ",")} km`],
                  ["Tiempo", clock(check.minutes)],
                  ["Ritmo", check.pace ? `${formatPace(check.pace)} /km` : "—"],
                  ["Esfuerzo", RPE_OPTIONS.find((o) => o.value === rpe)?.label],
                  ["Dolor", hadPain ? "Sí" : "No"],
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-3">
                    <dt className="text-slate-400">{k}</dt>
                    <dd className="font-semibold text-white">{v}</dd>
                  </div>
                ))}
                {notes.trim() && <div className="border-t border-slate-800 pt-2 text-slate-300">“{notes.trim()}”</div>}
              </dl>
              <div className="mt-5 grid grid-cols-2 gap-3">
                <button onClick={() => setConfirmOpen(false)} type="button" className="rounded-xl border border-slate-700 px-4 py-2.5 text-slate-200 hover:bg-slate-800">
                  Revisar
                </button>
                <button
                  onClick={confirmSave}
                  disabled={submitMut.isPending}
                  type="button"
                  className="rounded-xl bg-primary-600 px-4 py-2.5 font-semibold text-white hover:bg-primary-500 disabled:opacity-60"
                >
                  {submitMut.isPending ? "Guardando…" : "Guardar"}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
