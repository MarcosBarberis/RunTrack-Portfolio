/* eslint-disable @typescript-eslint/no-explicit-any -- los cuerpos de request simulados llegan como JSON sin tipar */
// Modo demo: simula la API de RunTrack en el navegador con datos ficticios.
// Se activa con VITE_DEMO_MODE=true (lo usa el deploy de GitHub Pages).
// Ningún dato de esta demo corresponde a personas reales.

export const isDemoMode = import.meta.env.VITE_DEMO_MODE === "true";

export const DEMO_COACH = { username: "coach", password: "demo1234" };
/** Runner que entra con el botón de Google de la demo. */
export const DEMO_RUNNER_NAME = "Lucía Fernández";
/** DNI de un runner que todavía no vinculó Google (flujo "Primera vez"). */
export const DEMO_FIRST_TIME_DNI = "28555444";

// ---------------------------------------------------------------------------
// Utilidades de fechas
// ---------------------------------------------------------------------------
const DAY = 24 * 60 * 60 * 1000;

function today(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}
function iso(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
function parse(s: string): Date {
  const [y, m, d] = s.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d);
}
function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}
function weekStart(d: Date): Date {
  const dow = (d.getDay() + 6) % 7; // lunes = 0
  return addDays(d, -dow);
}
function round(n: number, decimals = 2): number {
  const f = 10 ** decimals;
  return Math.round(n * f) / f;
}
function nowUtc(offsetMin = 0): string {
  return new Date(Date.now() - offsetMin * 60 * 1000).toISOString();
}

// PRNG determinista para que la demo se vea igual en cada visita
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Modelo en memoria
// ---------------------------------------------------------------------------
type Category = { id: number; name: string; description: string | null; isActive: boolean };

type Runner = {
  id: number;
  fullName: string;
  age: number;
  goal: string | null;
  isActive: boolean;
  dni: string;
  categoryId: number;
  birthDate: string | null;
  currentStreak: number;
  bestStreak: number;
  lastPaymentDate: string | null;
  waiverDeliveredAt: string | null;
  emacDeliveredAt: string | null;
  termsAccepted: boolean;
  email: string | null;
  emailVerified: boolean;
  hasPassword: boolean;
  googleLinked: boolean;
  lastLoginAtUtc: string | null;
};

type TrainingEvent = {
  id: number;
  date: string;
  time: string;
  title: string | null;
  location: string | null;
  notes: string | null;
  categoryId: number | null;
  isActive: boolean;
};

type Attendance = { id: number; trainingEventId: number; runnerId: number; status: number; note: string | null };

type WorkoutLog = {
  id: number;
  date: string;
  runnerId: number;
  trainingEventId: number | null;
  distanceKm: number;
  durationMin: number;
  rpe: number;
  hadPain: boolean;
  notes: string | null;
  isSelfRegistered: boolean;
  selfRegisteredTitle: string | null;
};

type CoachNotification = {
  id: number;
  createdAtUtc: string;
  runnerId: number | null;
  title: string;
  message: string;
  hadPain: boolean;
  trainingEventId: number | null;
  isRead: boolean;
};

type Campaign = {
  id: number;
  subject: string;
  body: string;
  audience: string;
  categoryId: number | null;
  createdAtUtc: string;
  finishedAtUtc: string | null;
  recipients: { runnerId: number; fullName: string; email: string; status: "sent" | "failed"; error: string | null; sentAtUtc: string | null }[];
};

type CoachAccount = { name: string; email: string | null; hasPassword: boolean; googleLinked: boolean };

type Db = {
  categories: Category[];
  runners: Runner[];
  events: TrainingEvent[];
  attendances: Attendance[];
  logs: WorkoutLog[];
  notifications: CoachNotification[];
  campaigns: Campaign[];
  coach: CoachAccount;
  seq: number;
};

const STATUS_TEXT: Record<number, string> = {
  0: "Unknown",
  1: "Confirmed",
  2: "Attended",
  3: "NoShow",
  4: "Solo",
};

function slugEmail(name: string): string {
  return (
    name
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z ]/g, "")
      .trim()
      .replace(/\s+/g, ".") + "@ejemplo.com"
  );
}

function seed(): Db {
  const rand = rng(20260115);
  const t = today();

  const categories: Category[] = [
    { id: 1, name: "Inicial", description: "Primeros pasos: caminata y trote", isActive: true },
    { id: 2, name: "Intermedio", description: "Objetivo 10K", isActive: true },
    { id: 3, name: "Avanzado", description: "Media maratón y más", isActive: true },
  ];

  const people: Array<[string, number, string, number]> = [
    [DEMO_RUNNER_NAME, 29, "10K", 2],
    ["Martín Gómez", 34, "Media maratón", 3],
    ["Sofía Ramírez", 26, "5K", 1],
    ["Diego Herrera", 41, "Salud", 1],
    ["Valentina Castro", 31, "10K", 2],
    ["Tomás Medina", 38, "Maratón", 3],
    ["Camila Suárez", 24, "5K", 1],
    ["Joaquín Rojas", 45, "10K", 2],
    ["Florencia Díaz", 33, "Media maratón", 3],
    ["Nicolás Acosta", 28, "10K", 2],
    ["Agustina Molina", 36, "Salud", 1],
    ["Federico Ortiz", 30, "Media maratón", 3],
    ["Julieta Navarro", 27, "10K", 2],
    ["Ramiro Paz", 52, "5K", 1],
  ];

  // Días desde el último pago: hay runners al día, por vencer, vencidos y uno sin pagos
  const paymentOffsets = [5, 12, 26, 33, 2, 27, 40, 8, 28, 15, null, 21, 9, 36];
  // Cuentas: casi todos ya vincularon Google; Martín (DNI de "Primera vez") y otros dos todavía no
  const notLinked = new Set([1, 6, 10]);

  const runners: Runner[] = people.map(([fullName, age, goal, categoryId], i) => {
    const isDemoRunner = i === 0;
    // Algunos cumpleaños caen este mes para que se vea la tarjeta de cumpleaños
    const birth = isDemoRunner
      ? new Date(t.getFullYear() - age, t.getMonth() + 4, 12)
      : i % 4 === 1
        ? new Date(t.getFullYear() - age, t.getMonth(), Math.min(28, t.getDate() + 3 + i))
        : addDays(t, -(age * 365 + Math.floor(rand() * 300)));
    const pay = paymentOffsets[i];
    const emacDelivered = isDemoRunner
      ? iso(addDays(t, -30))
      : i % 5 === 3
        ? null
        : iso(addDays(t, -Math.floor(40 + rand() * 300)));
    const linked = !notLinked.has(i);
    return {
      id: i + 1,
      fullName,
      age,
      goal,
      isActive: i !== 13,
      dni: i === 1 ? DEMO_FIRST_TIME_DNI : String(30111222 + (i + 1) * 104729),
      categoryId,
      birthDate: iso(birth),
      currentStreak: 0,
      bestStreak: 0,
      lastPaymentDate: pay === null ? null : iso(addDays(t, -pay)),
      waiverDeliveredAt: i % 6 === 4 ? null : iso(addDays(t, -120 - i * 3)),
      emacDeliveredAt: emacDelivered,
      termsAccepted: true,
      email: linked ? slugEmail(fullName) : null,
      emailVerified: linked,
      hasPassword: false,
      googleLinked: linked,
      lastLoginAtUtc: linked ? nowUtc(60 * (6 + Math.floor(rand() * 200))) : null,
    };
  });

  // Entrenamientos: lunes, miércoles y viernes de las últimas 16 semanas + próximas 2
  const events: TrainingEvent[] = [];
  const plans: Record<number, Array<[string, string]>> = {
    0: [["Fondo suave", "Parque Sarmiento"], ["Técnica de carrera", "Pista municipal"]],
    2: [["Pasadas 6 x 400 m", "Pista municipal"], ["Cambios de ritmo", "Costanera"]],
    4: [["Fartlek 30'", "Costanera"], ["Cuestas", "Cerro de la Cruz"]],
  };
  let eventId = 1;
  const start = weekStart(addDays(t, -7 * 16));
  for (let d = start; d <= addDays(t, 14); d = addDays(d, 1)) {
    const dow = (d.getDay() + 6) % 7;
    if (!(dow in plans)) continue;
    const variant = plans[dow][Math.floor(rand() * plans[dow].length)];
    events.push({
      id: eventId++,
      date: iso(d),
      time: dow === 4 ? "08:00:00" : "19:00:00",
      title: variant[0],
      location: variant[1],
      notes: dow === 0 ? "Entrada en calor 10' + elongación al final" : null,
      categoryId: null,
      isActive: true,
    });
  }

  // Asistencias y entrenamientos cargados de eventos pasados (hasta ayer)
  const attendances: Attendance[] = [];
  const logs: WorkoutLog[] = [];
  let attId = 1;
  let logId = 1;
  const pastEvents = events.filter((e) => parse(e.date) < t);
  for (const ev of pastEvents) {
    for (const r of runners) {
      if (!r.isActive) continue;
      const commitment = r.id === 1 ? 0.9 : r.categoryId === 3 ? 0.85 : r.categoryId === 2 ? 0.72 : 0.6;
      if (rand() >= commitment) continue;
      const solo = rand() < 0.15;
      attendances.push({ id: attId++, trainingEventId: ev.id, runnerId: r.id, status: solo ? 4 : 2, note: null });

      const baseKm = r.categoryId === 3 ? 11 : r.categoryId === 2 ? 7.5 : 4.5;
      const basePace = r.categoryId === 3 ? 5.1 : r.categoryId === 2 ? 5.9 : 7.2;
      const km = round(baseKm * (0.75 + rand() * 0.5), 1);
      const pace = basePace * (0.92 + rand() * 0.16);
      logs.push({
        id: logId++,
        date: ev.date,
        runnerId: r.id,
        trainingEventId: ev.id,
        distanceKm: km,
        durationMin: Math.round(km * pace),
        rpe: Math.min(5, Math.max(1, Math.round(2 + rand() * 3))),
        hadPain: rand() < 0.08,
        notes: null,
        isSelfRegistered: false,
        selfRegisteredTitle: null,
      });
    }
  }

  // Algunos entrenamientos libres de la runner de la demo
  for (let w = 1; w <= 6; w++) {
    const d = addDays(weekStart(t), -7 * w + 5);
    logs.push({
      id: logId++,
      date: iso(d),
      runnerId: 1,
      trainingEventId: null,
      distanceKm: round(6 + rand() * 4, 1),
      durationMin: Math.round((6 + rand() * 4) * 5.8),
      rpe: 3,
      hadPain: false,
      notes: "Rodaje del fin de semana",
      isSelfRegistered: true,
      selfRegisteredTitle: "Rodaje libre",
    });
  }

  // Mensajes que los runners dejaron al cargar entrenamientos (campanita del coach)
  const notes: Array<[number, string, boolean, number]> = [
    [5, "Me molestó un poco el gemelo derecho en las últimas pasadas.", true, 20],
    [8, "Muy buen fartlek, terminé con energía.", false, 95],
    [3, "Hoy hice la mitad caminando, venía cansado del trabajo.", false, 200],
    [12, "Dolor leve en la rodilla al bajar la cuesta.", true, 1500],
  ];
  const notifications: CoachNotification[] = notes.map(([runnerId, message, hadPain, minutesAgo], i) => {
    const log = [...logs].reverse().find((l) => l.runnerId === runnerId && l.trainingEventId != null);
    const ev = events.find((e) => e.id === log?.trainingEventId);
    if (log) {
      log.notes = message;
      log.hadPain = hadPain || log.hadPain;
    }
    return {
      id: i + 1,
      createdAtUtc: nowUtc(minutesAgo),
      runnerId,
      title: ev ? eventTitle(ev) : "Entrenamiento",
      message,
      hadPain,
      trainingEventId: ev?.id ?? null,
      isRead: false,
    };
  });

  const campaigns: Campaign[] = [
    {
      id: 1,
      subject: "Cambio de horario del viernes",
      body: "Hola **{nombre}**:\n\nEste viernes entrenamos a las **8:30** en la Costanera.\n\n¡Nos vemos!",
      audience: "all",
      categoryId: null,
      createdAtUtc: nowUtc(60 * 24 * 6),
      finishedAtUtc: nowUtc(60 * 24 * 6 - 2),
      recipients: runners
        .filter((r) => r.isActive && r.emailVerified && r.email)
        .map((r) => ({ runnerId: r.id, fullName: r.fullName, email: r.email!, status: "sent" as const, error: null, sentAtUtc: nowUtc(60 * 24 * 6 - 1) })),
    },
  ];

  const db: Db = {
    categories,
    runners,
    events,
    attendances,
    logs,
    notifications,
    campaigns,
    coach: { name: "Coach Demo", email: "coach@ejemplo.com", hasPassword: true, googleLinked: true },
    seq: 100000,
  };
  db.runners.forEach((r) => computeStreak(db, r));
  return db;
}

// ---------------------------------------------------------------------------
// Persistencia por pestaña (se reinicia al cerrar el navegador)
// ---------------------------------------------------------------------------
const STORAGE_KEY = "runtrack_demo_db_v2";

function load(): Db {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as Db;
  } catch {
    /* sin almacenamiento */
  }
  return seed();
}

let db: Db | null = null;
function getDb(): Db {
  if (!db) db = load();
  return db;
}
function save() {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    /* sin almacenamiento */
  }
}
function nextId(): number {
  const d = getDb();
  d.seq += 1;
  return d.seq;
}

// ---------------------------------------------------------------------------
// Reglas de negocio (espejo simplificado de la API)
// ---------------------------------------------------------------------------
const BILLING_CYCLE_DAYS = 30;
const GRACE_DAYS = 0; // la cuota se bloquea al día siguiente del vencimiento
const DUE_SOON_DAYS = 5;
const SUBMIT_GRACE_DAYS = 2;
const RUNNER_FUTURE_DAYS = 15;
const EMAC_WARNING_DAYS = 30;
const MIN_PASSWORD_LENGTH = 8;

function billing(r: Runner) {
  const t = today();
  if (!r.lastPaymentDate) {
    return { feeStatus: 3, dueDate: null, hardBlockDate: null, planVisible: false, daysToDue: null };
  }
  const due = addDays(parse(r.lastPaymentDate), BILLING_CYCLE_DAYS);
  const blockFrom = addDays(due, GRACE_DAYS + 1);
  const daysToDue = Math.round((due.getTime() - t.getTime()) / DAY);
  const feeStatus = t > due ? 2 : daysToDue <= DUE_SOON_DAYS ? 1 : 0;
  return { feeStatus, dueDate: iso(due), hardBlockDate: iso(blockFrom), planVisible: t < blockFrom, daysToDue };
}

function emacValidUntil(r: Runner): string | null {
  if (!r.emacDeliveredAt || !r.birthDate) return null;
  const delivered = parse(r.emacDeliveredAt);
  const birth = parse(r.birthDate);
  let next = new Date(delivered.getFullYear(), birth.getMonth(), birth.getDate());
  if (next <= delivered) next = new Date(delivered.getFullYear() + 1, birth.getMonth(), birth.getDate());
  return iso(next);
}

function docStatus(r: Runner) {
  const waiverStatus = r.waiverDeliveredAt ? 1 : 0;
  const until = emacValidUntil(r);
  const emacStatus = !r.emacDeliveredAt ? 0 : until && parse(until) < today() ? 2 : 1;
  return { waiverStatus, emacStatus, emacValidUntil: until };
}

function hasDocsPending(r: Runner): boolean {
  if (!r.waiverDeliveredAt) return true;
  const until = emacValidUntil(r);
  return !until || parse(until) <= addDays(today(), EMAC_WARNING_DAYS);
}

function eventTitle(e: TrainingEvent): string {
  const [, m, d] = e.date.split("-");
  return `${e.title ?? "Entrenamiento"} (${d}/${m})`;
}

// --- Racha por semanas (igual que WeeklyStreak en la API) ---------------------
const MILESTONES = [4, 8, 12, 26, 52];
type WeekStatus = "met" | "failed" | "shielded" | "pending" | "empty";
type WeekResult = { start: Date; offered: number; needed: number; done: number; status: WeekStatus };

const needed = (offered: number) => (offered <= 0 ? 0 : Math.ceil((offered * 2) / 3));
const monthKey = (d: Date) => d.getFullYear() * 100 + d.getMonth();

function runnerEvents(d: Db, r: Runner, doneIds: Set<number>) {
  return d.events.filter((e) => e.isActive && (e.categoryId == null || e.categoryId === r.categoryId || doneIds.has(e.id)));
}

function computeStreak(d: Db, r: Runner) {
  const t = today();
  const thisWeek = weekStart(t);
  const doneIds = new Set(
    d.logs.filter((l) => l.runnerId === r.id && l.trainingEventId != null && !l.isSelfRegistered).map((l) => l.trainingEventId!)
  );
  const evs = runnerEvents(d, r, doneIds).filter((e) => parse(e.date) <= addDays(thisWeek, 6));
  const byWeek = new Map<number, TrainingEvent[]>();
  for (const e of evs) {
    const k = weekStart(parse(e.date)).getTime();
    byWeek.set(k, [...(byWeek.get(k) ?? []), e]);
  }
  const doneStarts = evs.filter((e) => doneIds.has(e.id)).map((e) => weekStart(parse(e.date)).getTime());
  const firstDone = doneStarts.length ? Math.min(...doneStarts) : null;

  const weeks: WeekResult[] = [];
  const shieldUsed = new Map<number, Date>();
  let current = 0;
  let best = 0;
  if (firstDone != null) {
    for (let w = new Date(firstDone); w <= thisWeek; w = addDays(w, 7)) {
      const list = byWeek.get(w.getTime()) ?? [];
      const offered = list.length;
      const done = list.filter((e) => doneIds.has(e.id)).length;
      const need = needed(offered);
      const closed = t > addDays(w, 6 + SUBMIT_GRACE_DAYS);
      let status: WeekStatus;
      if (offered === 0) status = "empty";
      else if (done >= need) status = "met";
      else if (!closed) status = "pending";
      else if (!shieldUsed.has(monthKey(w))) {
        status = "shielded";
        shieldUsed.set(monthKey(w), w);
      } else status = "failed";
      if (status === "met") best = Math.max(best, ++current);
      else if (status === "failed") current = 0;
      weeks.push({ start: w, offered, needed: need, done, status });
    }
  }

  const currentEvents = (byWeek.get(thisWeek.getTime()) ?? []).sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
  const thisWeekResult: WeekResult =
    weeks.find((w) => w.start.getTime() === thisWeek.getTime()) ?? {
      start: thisWeek,
      offered: currentEvents.length,
      needed: needed(currentEvents.length),
      done: currentEvents.filter((e) => doneIds.has(e.id)).length,
      status: currentEvents.length === 0 ? "empty" : "pending",
    };
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = iso(addDays(thisWeek, i));
    return {
      date,
      events: currentEvents
        .filter((e) => e.date === date)
        .map((e) => ({ id: e.id, title: e.title ?? "Entrenamiento", time: e.time, done: doneIds.has(e.id) })),
    };
  });
  const lastWeek = [...weeks].reverse().find((w) => w.start < thisWeek && w.status !== "empty") ?? null;
  const usedThisMonth = shieldUsed.get(monthKey(t)) ?? null;

  const closedWeeks = weeks.filter((w) => w.status === "met" || w.status === "failed" || w.status === "shielded").slice(-8);
  const offeredSum = closedWeeks.reduce((s, w) => s + w.offered, 0);
  const attendancePercent = offeredSum === 0 ? null : Math.round((100 * closedWeeks.reduce((s, w) => s + Math.min(w.done, w.offered), 0)) / offeredSum);

  r.currentStreak = current;
  r.bestStreak = best;
  return {
    current,
    best,
    thisWeek: weekDto(thisWeekResult),
    days,
    lastWeek: lastWeek ? weekDto(lastWeek) : null,
    shield: { availableThisMonth: usedThisMonth == null, usedWeekStart: usedThisMonth ? iso(usedThisMonth) : null },
    nextMilestone: MILESTONES.find((m) => m > current) ?? null,
    milestones: MILESTONES,
    attendancePercent,
  };
}

function weekDto(w: WeekResult) {
  return {
    start: iso(w.start),
    end: iso(addDays(w.start, 6)),
    offered: w.offered,
    needed: w.needed,
    done: w.done,
    status: w.status,
    closesOn: iso(addDays(w.start, 6 + SUBMIT_GRACE_DAYS)),
  };
}

function categoryName(id: number | null | undefined): string {
  return getDb().categories.find((c) => c.id === id)?.name ?? "";
}

function eventDto(e: TrainingEvent) {
  const c = getDb().categories.find((x) => x.id === e.categoryId);
  return { ...e, category: c ? { id: c.id, name: c.name, description: c.description } : null };
}

function myEventDto(e: TrainingEvent, runnerId: number) {
  const log = getDb().logs.find((l) => l.runnerId === runnerId && l.trainingEventId === e.id);
  const submitUntil = addDays(parse(e.date), SUBMIT_GRACE_DAYS);
  const t = today();
  return {
    ...eventDto(e),
    completed: !!log,
    submitUntil: iso(submitUntil),
    canSubmit: !log && parse(e.date) <= t && t <= submitUntil,
    myResult: log ? { distanceKm: log.distanceKm, durationMin: log.durationMin, rpe: log.rpe, hadPain: log.hadPain } : null,
  };
}

function logDto(l: WorkoutLog) {
  const r = getDb().runners.find((x) => x.id === l.runnerId);
  return {
    id: l.id,
    date: l.date,
    runnerId: l.runnerId,
    runnerName: r?.fullName ?? "",
    plannedWorkoutId: null,
    plannedType: null,
    distanceKm: l.distanceKm,
    durationMin: l.durationMin,
    paceMinPerKm: l.distanceKm > 0 ? round(l.durationMin / l.distanceKm) : 0,
    rpe: l.rpe,
    hadPain: l.hadPain,
    notes: l.notes,
    isSelfRegistered: l.isSelfRegistered,
    selfRegisteredTitle: l.selfRegisteredTitle,
  };
}

function summarize(start: Date, end: Date, items: WorkoutLog[]) {
  const sessions = items.length;
  const totalKm = items.reduce((s, x) => s + x.distanceKm, 0);
  const totalMin = items.reduce((s, x) => s + x.durationMin, 0);
  return {
    weekStart: iso(start),
    weekEnd: iso(end),
    sessions,
    totalKm: round(totalKm),
    totalMinutes: totalMin,
    activeRunners: new Set(items.map((x) => x.runnerId)).size,
    avgPaceMinPerKm: totalKm > 0 ? round(totalMin / totalKm) : 0,
    painRate: sessions ? round(items.filter((x) => x.hadPain).length / sessions, 3) : 0,
    avgRpe: sessions ? round(items.reduce((s, x) => s + x.rpe, 0) / sessions) : 0,
  };
}

// ---------------------------------------------------------------------------
// Sesión simulada
// ---------------------------------------------------------------------------
function fakeToken(sub: string): string {
  const enc = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, "");
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600;
  return `${enc({ alg: "none", typ: "JWT" })}.${enc({ sub, exp, demo: true })}.demo`;
}

/** "coach", "runner:ID" o "link:ID" (token que solo sirve para vincular Google). */
function currentSubject(): string | null {
  try {
    const token = localStorage.getItem("runtrack_token");
    if (!token) return null;
    return JSON.parse(atob(token.split(".")[1])).sub ?? null;
  } catch {
    return null;
  }
}

function subjectRunnerId(): { id: number; linkOnly: boolean } | null {
  const m = /^(runner|link):(\d+)$/.exec(currentSubject() ?? "");
  return m ? { id: Number(m[2]), linkOnly: m[1] === "link" } : null;
}

function currentRunnerId(): number | null {
  const s = subjectRunnerId();
  return s && !s.linkOnly ? s.id : null;
}

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------
class DemoHttpError extends Error {
  constructor(status: number, message: string | object) {
    super(`API Error (${status}): ${typeof message === "string" ? message : JSON.stringify(message)}`);
  }
}

type Ctx = { method: string; path: string; query: URLSearchParams; body: any };
type Handler = (ctx: Ctx, params: string[]) => unknown;

const routes: Array<[string, RegExp, Handler]> = [];
function route(method: string, pattern: string, handler: Handler) {
  const re = new RegExp("^" + pattern.replace(/:\w+/g, "(\\d+)") + "$");
  routes.push([method, re, handler]);
}

/** Respuesta paginada: el total viaja en la cabecera X-Total-Count. */
class Paged {
  constructor(public items: unknown[], public total: number) {}
}

function requireCoach() {
  if (currentSubject() !== "coach") throw new DemoHttpError(403, "Solo el coach puede hacer esto.");
}

function me(): Runner {
  const s = subjectRunnerId();
  if (s?.linkOnly) throw new DemoHttpError(403, { code: "GOOGLE_LINK_REQUIRED", message: "Vinculá tu cuenta de Google para continuar." });
  const r = getDb().runners.find((x) => x.id === s?.id);
  if (!r) throw new DemoHttpError(401, "Sesión de runner inválida.");
  if (!r.isActive) throw new DemoHttpError(403, "Runner fuera de actividad, contactarse con su profesor para más info.");
  return r;
}

function inRange(date: string, from?: string | null, to?: string | null) {
  return (!from || date >= from.slice(0, 10)) && (!to || date <= to.slice(0, 10));
}

function runnerSession(r: Runner) {
  r.lastLoginAtUtc = nowUtc();
  save();
  const linkOnly = !r.googleLinked;
  return {
    token: fakeToken(`${linkOnly ? "link" : "runner"}:${r.id}`),
    role: "Runner",
    linkOnly,
    account: { mustLinkGoogle: linkOnly, needsEmail: !r.emailVerified, hasPassword: r.hasPassword },
  };
}

// --- Auth
route("POST", "/api/auth/coach-login", ({ body }) => {
  if (body?.username?.trim() !== DEMO_COACH.username || body?.password !== DEMO_COACH.password)
    throw new DemoHttpError(401, "Usuario o contraseña incorrectos.");
  return { token: fakeToken("coach"), role: "Coach" };
});

route("POST", "/api/auth/login", ({ body }) => {
  const id = String(body?.identifier ?? "").trim().toLowerCase();
  const coach = getDb().coach;
  if ((id === DEMO_COACH.username || id === coach.email) && body?.password === DEMO_COACH.password)
    return { token: fakeToken("coach"), role: "Coach" };
  throw new DemoHttpError(401, "Usuario o contraseña incorrectos.");
});

route("POST", "/api/auth/google", ({ body }) => {
  const credential = String(body?.credential ?? "");
  if (credential === "demo-google-coach") return { token: fakeToken("coach"), role: "Coach" };
  if (credential === "demo-google-runner") {
    const r = getDb().runners.find((x) => x.fullName === DEMO_RUNNER_NAME)!;
    return runnerSession(r);
  }
  throw new DemoHttpError(404, { code: "GOOGLE_NOT_LINKED", message: "Esa cuenta de Google no está vinculada." });
});

route("POST", "/api/auth/runner-login", ({ body }) => {
  const dni = String(body?.dni ?? "").replace(/\D/g, "");
  if (dni.length < 7 || dni.length > 9) throw new DemoHttpError(400, "DNI inválido.");
  const r = getDb().runners.find((x) => x.dni === dni);
  if (!r) throw new DemoHttpError(401, "No encontramos un runner con ese DNI.");
  if (!r.isActive) throw new DemoHttpError(403, "Runner fuera de actividad, contactarse con su profesor para más info.");
  if (r.googleLinked)
    throw new DemoHttpError(403, { code: "GOOGLE_REQUIRED", message: "Tu cuenta ya está vinculada a Google. Entrá con el botón de Google." });
  return runnerSession(r);
});

route("POST", "/api/auth/password/forgot", () => ({ ok: true }));
route("POST", "/api/auth/password/reset", () => {
  throw new DemoHttpError(400, "En la demo no se envían correos: el código no es válido.");
});

// --- Mi cuenta
function accountView(token: string | null = null) {
  const d = getDb();
  const s = subjectRunnerId();
  if (currentSubject() === "coach") {
    return {
      role: "Coach",
      name: d.coach.name,
      email: d.coach.email,
      emailVerified: !!d.coach.email,
      hasPassword: d.coach.hasPassword,
      googleLinked: d.coach.googleLinked,
      googleEnabled: true,
      dniOnlyLoginUntil: null,
      mustLinkGoogle: false,
      mustCompleteAccount: false,
      minPasswordLength: MIN_PASSWORD_LENGTH,
      token,
    };
  }
  const r = d.runners.find((x) => x.id === s?.id);
  if (!r) throw new DemoHttpError(401, "Sesión inválida.");
  return {
    role: "Runner",
    name: r.fullName,
    email: r.emailVerified ? r.email : null,
    emailVerified: r.emailVerified,
    hasPassword: r.hasPassword,
    googleLinked: r.googleLinked,
    googleEnabled: true,
    dniOnlyLoginUntil: null,
    mustLinkGoogle: !r.googleLinked,
    mustCompleteAccount: !r.googleLinked,
    minPasswordLength: MIN_PASSWORD_LENGTH,
    token,
  };
}

function accountTarget(): { coach: CoachAccount | null; runner: Runner | null } {
  const d = getDb();
  if (currentSubject() === "coach") return { coach: d.coach, runner: null };
  const s = subjectRunnerId();
  const r = d.runners.find((x) => x.id === s?.id) ?? null;
  if (!r) throw new DemoHttpError(401, "Sesión inválida.");
  return { coach: null, runner: r };
}

route("GET", "/api/account/me", () => accountView());

route("POST", "/api/account/email", ({ body }) => {
  const email = String(body?.email ?? "").trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new DemoHttpError(400, "Ingresá un correo válido.");
  return { sentTo: email, validMinutes: 15 };
});

route("POST", "/api/account/email/verify", ({ body }) => {
  const code = String(body?.code ?? "").trim();
  if (!/^\d{6}$/.test(code)) throw new DemoHttpError(400, "En la demo, cualquier código de 6 números sirve.");
  const { coach, runner } = accountTarget();
  const email = String(body?.email ?? "").trim().toLowerCase();
  if (coach) coach.email = email;
  if (runner) {
    runner.email = email;
    runner.emailVerified = true;
  }
  save();
  return accountView();
});

route("PUT", "/api/account/password", ({ body }) => {
  const pwd = String(body?.newPassword ?? "");
  if (pwd.length < MIN_PASSWORD_LENGTH) throw new DemoHttpError(400, `La contraseña tiene que tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`);
  const { coach, runner } = accountTarget();
  if (coach) coach.hasPassword = true;
  if (runner) runner.hasPassword = true;
  save();
  return accountView();
});

route("POST", "/api/account/google", () => {
  const { coach, runner } = accountTarget();
  let token: string | null = null;
  if (coach) coach.googleLinked = true;
  if (runner) {
    const wasLinkOnly = subjectRunnerId()?.linkOnly ?? false;
    runner.googleLinked = true;
    if (!runner.emailVerified) {
      runner.email = slugEmail(runner.fullName);
      runner.emailVerified = true;
    }
    if (wasLinkOnly) token = fakeToken(`runner:${runner.id}`);
  }
  save();
  return accountView(token);
});

route("DELETE", "/api/account/google", () => {
  const { coach, runner } = accountTarget();
  if (runner) throw new DemoHttpError(400, "Necesitás Google para entrar a la app. Si querés usar otra cuenta, vinculala y reemplaza a la actual.");
  if (coach && !coach.hasPassword) throw new DemoHttpError(400, "Creá una contraseña antes de desvincular Google, así no perdés el acceso.");
  if (coach) coach.googleLinked = false;
  save();
  return accountView();
});

// --- Coach: cuentas de los runners
route("GET", "/api/accounts/runners", () => {
  requireCoach();
  const rows = getDb()
    .runners.filter((r) => r.isActive)
    .sort((a, b) => a.fullName.localeCompare(b.fullName))
    .map((r) => ({
      id: r.id,
      fullName: r.fullName,
      categoryName: categoryName(r.categoryId),
      email: r.emailVerified ? r.email : null,
      emailVerified: r.emailVerified,
      hasPassword: r.hasPassword,
      googleLinked: r.googleLinked,
      lastLoginAtUtc: r.lastLoginAtUtc,
    }));
  return {
    total: rows.length,
    withEmail: rows.filter((r) => r.emailVerified).length,
    withPassword: rows.filter((r) => r.hasPassword).length,
    withGoogle: rows.filter((r) => r.googleLinked).length,
    complete: rows.filter((r) => r.googleLinked).length,
    dniOnlyLoginUntil: null,
    runners: rows,
  };
});

route("DELETE", "/api/accounts/runners/:id/google", (_c, [id]) => {
  requireCoach();
  const r = getDb().runners.find((x) => x.id === Number(id));
  if (!r) throw new DemoHttpError(404, "Runner no existe.");
  r.googleLinked = false;
  save();
});

// --- Runner (me)
route("GET", "/api/runners/me", () => {
  const r = me();
  computeStreak(getDb(), r);
  return {
    id: r.id,
    fullName: r.fullName,
    dni: r.dni,
    birthDate: r.birthDate,
    currentStreak: r.currentStreak,
    bestStreak: r.bestStreak,
  };
});

route("PATCH", "/api/runners/me/birthdate", ({ body }) => {
  me().birthDate = body?.birthDate ?? null;
  save();
});

route("GET", "/api/membership/my-status", () => {
  const r = me();
  return {
    ...billing(r),
    lastPaymentDate: r.lastPaymentDate,
    ...docStatus(r),
    termsAccepted: r.termsAccepted,
    termsVersion: r.termsAccepted ? "v1" : null,
  };
});

const acceptTerms = () => {
  me().termsAccepted = true;
  save();
};
route("POST", "/api/membership/accept-terms", acceptTerms);
route("POST", "/api/terms/accept", acceptTerms);

function myEvents(r: Runner) {
  return getDb().events.filter((e) => e.isActive && (e.categoryId == null || e.categoryId === r.categoryId));
}

route("GET", "/api/training-events/my", ({ query }) => {
  const r = me();
  const t = today();
  const maxTo = addDays(t, RUNNER_FUTURE_DAYS);
  let to = query.get("to") ? parse(query.get("to")!) : maxTo;
  if (to > maxTo) to = maxTo;
  const from = query.get("from") ? parse(query.get("from")!) : addDays(t, -15);
  if (from > to) throw new DemoHttpError(400, 'La fecha "desde" tiene que ser anterior a la fecha "hasta".');
  if ((to.getTime() - from.getTime()) / DAY > 366) throw new DemoHttpError(400, "Elegí un rango de hasta un año.");
  return myEvents(r)
    .filter((e) => inRange(e.date, iso(from), iso(to)))
    .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time))
    .map((e) => myEventDto(e, r.id));
});

route("GET", "/api/training-events/my/:id", (_c, [id]) => {
  const r = me();
  const e = myEvents(r).find((x) => x.id === Number(id));
  if (!e) throw new DemoHttpError(404, "El entrenamiento no existe o no es de tu categoría.");
  return myEventDto(e, r.id);
});

route("GET", "/api/attendance/my/:id", (_c, [eid]) => {
  const r = me();
  const a = getDb().attendances.find((x) => x.trainingEventId === Number(eid) && x.runnerId === r.id);
  if (!a) return { exists: false };
  return {
    exists: true,
    id: a.id,
    trainingEventId: a.trainingEventId,
    runnerId: a.runnerId,
    status: a.status,
    statusText: STATUS_TEXT[a.status],
  };
});

route("GET", "/api/workout-logs/my/:id", (_c, [eid]) => {
  const r = me();
  const l = getDb().logs.find((x) => x.trainingEventId === Number(eid) && x.runnerId === r.id);
  if (!l) return null;
  return { distanceKm: l.distanceKm, durationMin: l.durationMin, rpe: l.rpe, hadPain: l.hadPain, notes: l.notes, exists: true };
});

route("POST", "/api/runner-training/:id", ({ body }, [eid]) => {
  const r = me();
  const d = getDb();
  const ev = d.events.find((e) => e.id === Number(eid) && e.isActive);
  if (!ev) throw new DemoHttpError(404, "TrainingEvent no existe.");
  const t = today();
  if (parse(ev.date) > t) throw new DemoHttpError(400, "Todavía no podés cargar un entrenamiento futuro.");
  if (t > addDays(parse(ev.date), SUBMIT_GRACE_DAYS))
    throw new DemoHttpError(400, "Pasó el plazo para cargar este entrenamiento (2 días).");
  if (d.attendances.some((a) => a.runnerId === r.id && a.trainingEventId === ev.id) || d.logs.some((l) => l.runnerId === r.id && l.trainingEventId === ev.id))
    throw new DemoHttpError(409, "Ya cargaste este entrenamiento. No se puede modificar.");
  const status = Number(body?.status);
  if (status !== 2 && status !== 4) throw new DemoHttpError(400, "Solo podés cargar resultados si el estado es Attended o Solo.");
  if (!(Number(body?.distanceKm) > 0)) throw new DemoHttpError(400, "La distancia debe ser mayor a 0.");
  if (!(Number(body?.durationMin) > 0)) throw new DemoHttpError(400, "La duración debe ser mayor a 0.");
  const rpe = Number(body?.rpe);
  if (rpe < 1 || rpe > 5) throw new DemoHttpError(400, "El esfuerzo debe estar entre 1 y 5.");

  d.attendances.push({ id: nextId(), trainingEventId: ev.id, runnerId: r.id, status, note: body?.note ?? null });
  d.logs.push({
    id: nextId(),
    date: ev.date,
    runnerId: r.id,
    trainingEventId: ev.id,
    distanceKm: Number(body.distanceKm),
    durationMin: Number(body.durationMin),
    rpe,
    hadPain: !!body.hadPain,
    notes: body?.notes ?? null,
    isSelfRegistered: false,
    selfRegisteredTitle: null,
  });
  const message = [...new Set([body?.note, body?.notes].map((x) => (x ?? "").trim()).filter(Boolean))].join("\n");
  if (message) {
    d.notifications.push({
      id: nextId(),
      createdAtUtc: nowUtc(),
      runnerId: r.id,
      title: eventTitle(ev),
      message,
      hadPain: !!body.hadPain,
      trainingEventId: ev.id,
      isRead: false,
    });
  }
  computeStreak(d, r);
  save();
  return { message: "Entrenamiento registrado correctamente." };
});

route("GET", "/api/workout-logs", ({ query }) => {
  const runnerId = currentRunnerId() ?? (query.get("runnerId") ? Number(query.get("runnerId")) : null);
  return getDb()
    .logs.filter((l) => runnerId == null || l.runnerId === runnerId)
    .filter((l) => inRange(l.date, query.get("dateFrom"), query.get("dateTo")))
    .sort((a, b) => b.date.localeCompare(a.date))
    .map(logDto);
});

route("POST", "/api/workout-logs/self", ({ body }) => {
  const r = me();
  if (!body?.title?.trim()) throw new DemoHttpError(400, "Title es requerido.");
  if (body.date > iso(today())) throw new DemoHttpError(400, "No puede crear entrenamiento para una fecha futura.");
  const l: WorkoutLog = {
    id: nextId(),
    date: body.date,
    runnerId: r.id,
    trainingEventId: null,
    distanceKm: Number(body.distanceKm),
    durationMin: Number(body.durationMin),
    rpe: Number(body.rpe),
    hadPain: !!body.hadPain,
    notes: body.notes ?? null,
    isSelfRegistered: true,
    selfRegisteredTitle: body.title,
  };
  getDb().logs.push(l);
  save();
  return { id: l.id };
});

route("DELETE", "/api/workout-logs/self/:id", (_c, [id]) => {
  const r = me();
  const d = getDb();
  d.logs = d.logs.filter((l) => !(l.id === Number(id) && l.runnerId === r.id && l.isSelfRegistered));
  save();
});

// --- Rachas por semana
route("GET", "/api/streaks/me", () => {
  const r = me();
  const { attendancePercent: _omit, ...res } = computeStreak(getDb(), r);
  void _omit;
  save();
  return res;
});

route("GET", "/api/streaks", () => {
  requireCoach();
  const d = getDb();
  const rows = d.runners
    .filter((r) => r.isActive)
    .map((r) => {
      const s = computeStreak(d, r);
      return {
        runnerId: r.id,
        fullName: r.fullName,
        categoryName: categoryName(r.categoryId),
        current: s.current,
        best: s.best,
        attendancePercent: s.attendancePercent,
        shieldUsedThisMonth: !s.shield.availableThisMonth,
        thisWeek: s.thisWeek,
      };
    })
    .sort(
      (a, b) =>
        b.current - a.current ||
        (b.attendancePercent ?? -1) - (a.attendancePercent ?? -1) ||
        b.best - a.best ||
        a.fullName.localeCompare(b.fullName)
    );
  save();
  return rows;
});

// --- Campanita del coach
route("GET", "/api/coach/notifications", () => {
  requireCoach();
  const d = getDb();
  const unread = d.notifications.filter((n) => !n.isRead).sort((a, b) => b.createdAtUtc.localeCompare(a.createdAtUtc));
  return {
    unread: unread.length,
    items: unread.slice(0, 50).map((n) => ({
      id: n.id,
      createdAtUtc: n.createdAtUtc,
      runnerId: n.runnerId,
      runnerName: d.runners.find((r) => r.id === n.runnerId)?.fullName ?? "Runner eliminado",
      title: n.title,
      message: n.message,
      hadPain: n.hadPain,
      trainingEventId: n.trainingEventId,
    })),
  };
});
route("POST", "/api/coach/notifications/:id/read", (_c, [id]) => {
  const n = getDb().notifications.find((x) => x.id === Number(id));
  if (!n) throw new DemoHttpError(404, "No existe.");
  n.isRead = true;
  save();
});
route("POST", "/api/coach/notifications/read-all", () => {
  const list = getDb().notifications.filter((n) => !n.isRead);
  list.forEach((n) => (n.isRead = true));
  save();
  return { marked: list.length };
});

// --- Correos del coach
const AUDIENCES = ["all", "category", "fee_overdue", "fee_due_soon", "docs_pending", "selected"];

function audienceRunners(audience: string, categoryId: number | null, runnerIds: number[]) {
  let list = getDb().runners.filter((r) => r.isActive);
  if (audience === "category") list = list.filter((r) => r.categoryId === categoryId);
  if (audience === "selected") list = list.filter((r) => runnerIds.includes(r.id));
  if (audience === "fee_overdue") list = list.filter((r) => billing(r).feeStatus >= 2);
  if (audience === "fee_due_soon") list = list.filter((r) => billing(r).feeStatus === 1);
  if (audience === "docs_pending") list = list.filter(hasDocsPending);
  return list.sort((a, b) => a.fullName.localeCompare(b.fullName));
}

function campaignSummary(c: Campaign) {
  const sent = c.recipients.filter((r) => r.status === "sent").length;
  const failed = c.recipients.filter((r) => r.status === "failed").length;
  return {
    id: c.id,
    subject: c.subject,
    audience: c.audience,
    categoryId: c.categoryId,
    categoryName: c.categoryId ? categoryName(c.categoryId) : null,
    status: failed === 0 ? "sent" : sent === 0 ? "failed" : "partial",
    recipientsCount: c.recipients.length,
    sentCount: sent,
    failedCount: failed,
    createdAtUtc: c.createdAtUtc,
    finishedAtUtc: c.finishedAtUtc,
  };
}

function validateCampaign(body: any): { audience: string; categoryId: number | null; runnerIds: number[] } {
  const audience = String(body?.audience ?? "");
  const categoryId = body?.categoryId != null ? Number(body.categoryId) : null;
  const runnerIds: number[] = Array.isArray(body?.runnerIds) ? body.runnerIds.map(Number) : [];
  if (audience === "selected" && runnerIds.length === 0) throw new DemoHttpError(400, "Elegí al menos un runner.");
  if (!String(body?.subject ?? "").trim()) throw new DemoHttpError(400, "Escribí un asunto.");
  if (!String(body?.body ?? "").trim()) throw new DemoHttpError(400, "Escribí el mensaje.");
  if (!AUDIENCES.includes(audience)) throw new DemoHttpError(400, "Elegí a quién enviarlo.");
  if (audience === "category" && categoryId == null) throw new DemoHttpError(400, "Elegí una categoría.");
  return { audience, categoryId, runnerIds };
}

route("GET", "/api/coach/emails/audience", ({ query }) => {
  requireCoach();
  const audience = query.get("audience") ?? "";
  if (!AUDIENCES.includes(audience)) throw new DemoHttpError(400, "Elegí a quién enviarlo.");
  const categoryId = query.get("categoryId") ? Number(query.get("categoryId")) : null;
  if (audience === "category" && categoryId == null) throw new DemoHttpError(400, "Elegí una categoría.");
  const ids = (query.get("runnerIds") ?? "").split(",").filter(Boolean).map(Number);
  const list = audienceRunners(audience, categoryId, ids);
  return {
    total: list.length,
    withEmail: list.filter((r) => r.emailVerified && r.email).length,
    withoutEmail: list.filter((r) => !(r.emailVerified && r.email)).map((r) => r.fullName),
  };
});

route("POST", "/api/coach/emails/test", ({ body }) => {
  requireCoach();
  validateCampaign({ ...body, audience: "all" });
  const email = getDb().coach.email;
  if (!email) throw new DemoHttpError(400, 'Para enviarte una prueba, primero confirmá tu correo en "Mi cuenta".');
  return { sentTo: email };
});

route("POST", "/api/coach/emails", ({ body }) => {
  requireCoach();
  const { audience, categoryId, runnerIds } = validateCampaign(body);
  const recipients = audienceRunners(audience, categoryId, runnerIds).filter((r) => r.emailVerified && r.email);
  if (recipients.length === 0) throw new DemoHttpError(400, "Ningún runner de ese grupo tiene un correo confirmado todavía.");
  const c: Campaign = {
    id: nextId(),
    subject: String(body.subject).trim(),
    body: String(body.body),
    audience,
    categoryId: audience === "category" ? categoryId : null,
    createdAtUtc: nowUtc(),
    finishedAtUtc: nowUtc(),
    recipients: recipients.map((r) => ({ runnerId: r.id, fullName: r.fullName, email: r.email!, status: "sent", error: null, sentAtUtc: nowUtc() })),
  };
  getDb().campaigns.push(c);
  save();
  return { id: c.id, recipientsCount: c.recipients.length };
});

route("GET", "/api/coach/emails", () => {
  requireCoach();
  return [...getDb().campaigns].sort((a, b) => b.createdAtUtc.localeCompare(a.createdAtUtc)).map(campaignSummary);
});

route("GET", "/api/coach/emails/:id", (_c, [id]) => {
  requireCoach();
  const c = getDb().campaigns.find((x) => x.id === Number(id));
  if (!c) throw new DemoHttpError(404, "No existe.");
  return { ...campaignSummary(c), body: c.body, recipients: c.recipients };
});

// --- Coach: categorías
route("GET", "/api/categories", () => getDb().categories);
route("POST", "/api/categories", ({ body }) => {
  const c: Category = { id: nextId(), name: body.name, description: body.description ?? null, isActive: body.isActive ?? true };
  getDb().categories.push(c);
  save();
  return c;
});
route("PUT", "/api/categories/:id", ({ body }, [id]) => {
  const c = getDb().categories.find((x) => x.id === Number(id));
  if (!c) throw new DemoHttpError(404, "Categoría inexistente.");
  Object.assign(c, { name: body.name, description: body.description ?? null, isActive: body.isActive ?? c.isActive });
  save();
  return c;
});
route("PATCH", "/api/categories/:id/status", ({ body }, [id]) => {
  const c = getDb().categories.find((x) => x.id === Number(id));
  if (!c) throw new DemoHttpError(404, "Categoría inexistente.");
  c.isActive = !!body.isActive;
  save();
  return { id: c.id, isActive: c.isActive };
});

const plural = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`);

route("DELETE", "/api/categories/:id", (_c, [id]) => {
  requireCoach();
  const d = getDb();
  const runners = d.runners.filter((r) => r.categoryId === Number(id)).length;
  const events = d.events.filter((e) => e.categoryId === Number(id)).length;
  const parts = [];
  if (runners) parts.push(plural(runners, "corredor", "corredores") + " (activos o inactivos)");
  if (events) parts.push(plural(events, "entrenamiento", "entrenamientos"));
  if (parts.length)
    throw new DemoHttpError(409, `No se puede eliminar: tiene ${parts.join(", ")}. Pasalos a otra categoría o desactivala.`);
  d.categories = d.categories.filter((c) => c.id !== Number(id));
  save();
});

// --- Coach: runners
function runnerListDto(r: Runner) {
  return {
    id: r.id,
    fullName: r.fullName,
    age: r.age,
    goal: r.goal,
    isActive: r.isActive,
    dni: r.dni,
    categoryId: r.categoryId,
    categoryName: categoryName(r.categoryId),
    birthDate: r.birthDate,
    currentStreak: r.currentStreak,
    bestStreak: r.bestStreak,
  };
}

route("GET", "/api/runners", () => {
  const d = getDb();
  d.runners.forEach((r) => computeStreak(d, r));
  return d.runners.map(runnerListDto);
});
route("GET", "/api/runners/top-streaks", () =>
  getDb()
    .runners.filter((r) => r.isActive)
    .sort((a, b) => b.bestStreak - a.bestStreak)
    .slice(0, 5)
    .map((r) => ({ runnerId: r.id, fullName: r.fullName, bestStreak: r.bestStreak }))
);
route("POST", "/api/runners", ({ body }) => {
  const dni = String(body.dni ?? "").replace(/\D/g, "");
  if (dni && getDb().runners.some((r) => r.dni === dni)) throw new DemoHttpError(409, "Ya existe un runner con ese DNI.");
  const r: Runner = {
    id: nextId(),
    fullName: body.fullName,
    age: Number(body.age ?? 0),
    goal: body.goal ?? null,
    isActive: true,
    dni,
    categoryId: Number(body.categoryId),
    birthDate: body.birthDate ?? null,
    currentStreak: 0,
    bestStreak: 0,
    lastPaymentDate: null,
    waiverDeliveredAt: null,
    emacDeliveredAt: null,
    termsAccepted: false,
    email: null,
    emailVerified: false,
    hasPassword: false,
    googleLinked: false,
    lastLoginAtUtc: null,
  };
  getDb().runners.push(r);
  save();
  return runnerListDto(r);
});
route("PUT", "/api/runners/:id", ({ body }, [id]) => {
  const r = getDb().runners.find((x) => x.id === Number(id));
  if (!r) throw new DemoHttpError(404, "Runner no existe.");
  Object.assign(r, {
    fullName: body.fullName ?? r.fullName,
    age: body.age != null ? Number(body.age) : r.age,
    goal: body.goal ?? r.goal,
    categoryId: body.categoryId != null ? Number(body.categoryId) : r.categoryId,
    dni: body.dni != null ? String(body.dni) : r.dni,
    birthDate: body.birthDate ?? r.birthDate,
  });
  save();
  return runnerListDto(r);
});
route("PATCH", "/api/runners/:id/status", ({ body }, [id]) => {
  const r = getDb().runners.find((x) => x.id === Number(id));
  if (!r) throw new DemoHttpError(404, "Runner no existe.");
  r.isActive = !!body.isActive;
  save();
  return { id: r.id, isActive: r.isActive };
});
route("DELETE", "/api/runners/:id", (_c, [id]) => {
  requireCoach();
  const d = getDb();
  const rid = Number(id);
  if (!d.runners.some((r) => r.id === rid)) throw new DemoHttpError(404, "Runner no existe.");
  const logs = d.logs.filter((l) => l.runnerId === rid).length;
  const atts = d.attendances.filter((a) => a.runnerId === rid).length;
  const parts = [];
  if (logs) parts.push(plural(logs, "entrenamiento cargado", "entrenamientos cargados"));
  if (atts) parts.push(plural(atts, "asistencia registrada", "asistencias registradas"));
  if (parts.length)
    throw new DemoHttpError(409, `No se puede eliminar: tiene ${parts.join(", ")}. Desactivalo para conservar su historial.`);
  d.runners = d.runners.filter((r) => r.id !== rid);
  d.notifications = d.notifications.filter((n) => n.runnerId !== rid);
  save();
});

route("GET", "/api/runners/billing", () =>
  getDb()
    .runners.filter((r) => r.isActive)
    .sort((a, b) => a.fullName.localeCompare(b.fullName))
    .map((r) => ({ id: r.id, fullName: r.fullName, dni: r.dni, isActive: r.isActive, lastPaymentDate: r.lastPaymentDate, ...billing(r) }))
);
route("PATCH", "/api/runners/:id/payment", ({ body }, [id]) => {
  const r = getDb().runners.find((x) => x.id === Number(id));
  if (!r) throw new DemoHttpError(404, "Runner not found.");
  const paidAt = body?.paidAt ? parse(body.paidAt) : today();
  const months = Math.min(12, Math.max(1, Number(body?.months ?? 1)));
  r.lastPaymentDate = iso(addDays(paidAt, BILLING_CYCLE_DAYS * (months - 1)));
  save();
});

route("GET", "/api/runners/documents", () =>
  getDb()
    .runners.filter((r) => r.isActive)
    .sort((a, b) => a.fullName.localeCompare(b.fullName))
    .map((r) => ({
      id: r.id,
      fullName: r.fullName,
      dni: r.dni,
      isActive: r.isActive,
      waiverDeliveredAt: r.waiverDeliveredAt,
      emacDeliveredAt: r.emacDeliveredAt,
      emacValidUntil: emacValidUntil(r),
    }))
);
route("PATCH", "/api/runners/:id/documents", ({ body }, [id]) => {
  const r = getDb().runners.find((x) => x.id === Number(id));
  if (!r) throw new DemoHttpError(404, "Runner not found.");
  if ("waiverDeliveredAt" in body) r.waiverDeliveredAt = body.waiverDeliveredAt;
  if ("emacDeliveredAt" in body) r.emacDeliveredAt = body.emacDeliveredAt;
  save();
});

// --- Coach: entrenamientos
route("GET", "/api/training-events", ({ query }) =>
  getDb()
    .events.filter((e) => inRange(e.date, query.get("from"), query.get("to")))
    .sort((a, b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time))
    .map(eventDto)
);
route("GET", "/api/training-events/:id", (_c, [id]) => {
  const e = getDb().events.find((x) => x.id === Number(id));
  if (!e) throw new DemoHttpError(404, "Entrenamiento inexistente.");
  return eventDto(e);
});
route("POST", "/api/training-events", ({ body }) => {
  const e: TrainingEvent = {
    id: nextId(),
    date: body.date,
    time: body.time?.length === 5 ? `${body.time}:00` : body.time,
    title: body.title ?? null,
    location: body.location ?? null,
    notes: body.notes ?? null,
    categoryId: body.categoryId ?? null,
    isActive: true,
  };
  getDb().events.push(e);
  save();
  return { id: e.id };
});
route("PUT", "/api/training-events/:id", ({ body }, [id]) => {
  const e = getDb().events.find((x) => x.id === Number(id));
  if (!e) throw new DemoHttpError(404, "Entrenamiento inexistente.");
  Object.assign(e, {
    date: body.date ?? e.date,
    time: body.time ? (body.time.length === 5 ? `${body.time}:00` : body.time) : e.time,
    title: body.title ?? null,
    location: body.location ?? null,
    notes: body.notes ?? null,
    categoryId: body.categoryId ?? null,
  });
  save();
});
route("PATCH", "/api/training-events/:id/status", ({ body }, [id]) => {
  const e = getDb().events.find((x) => x.id === Number(id));
  if (!e) throw new DemoHttpError(404, "Entrenamiento inexistente.");
  e.isActive = !!body.isActive;
  save();
  return { id: e.id, isActive: e.isActive };
});
route("DELETE", "/api/training-events/:id", (_c, [id]) => {
  requireCoach();
  const d = getDb();
  const eid = Number(id);
  if (!d.events.some((e) => e.id === eid)) throw new DemoHttpError(404, "Entrenamiento inexistente.");
  const loaded = Math.max(d.logs.filter((l) => l.trainingEventId === eid).length, d.attendances.filter((a) => a.trainingEventId === eid).length);
  if (loaded)
    throw new DemoHttpError(409, `No se puede eliminar: ${plural(loaded, "runner ya lo cargó", "runners ya lo cargaron")}. Desactivalo para que no se vea.`);
  d.events = d.events.filter((e) => e.id !== eid);
  d.notifications.forEach((n) => {
    if (n.trainingEventId === eid) n.trainingEventId = null;
  });
  save();
});

// --- Coach: analítica y reportes
function filteredLogs(query: URLSearchParams, fromKey = "from", toKey = "to") {
  const d = getDb();
  const runnerId = query.get("runnerId");
  const categoryId = query.get("categoryId");
  return d.logs
    .filter((l) => inRange(l.date, query.get(fromKey), query.get(toKey)))
    .filter((l) => !runnerId || l.runnerId === Number(runnerId))
    .filter(
      (l) => runnerId || !categoryId || d.runners.find((r) => r.id === l.runnerId)?.categoryId === Number(categoryId)
    );
}

route("GET", "/api/analytics/kpi-series", ({ query }) => {
  const to = query.get("to") ? parse(query.get("to")!) : today();
  const weeks = Number(query.get("weeks") ?? 12);
  const from = query.get("from") ? parse(query.get("from")!) : addDays(to, -weeks * 7);
  const q = new URLSearchParams(query);
  q.set("from", iso(from));
  q.set("to", iso(to));
  const logs = filteredLogs(q);

  if (query.get("groupBy") === "month") {
    const out = [];
    for (let m = new Date(from.getFullYear(), from.getMonth(), 1); m <= to; m = new Date(m.getFullYear(), m.getMonth() + 1, 1)) {
      const end = addDays(new Date(m.getFullYear(), m.getMonth() + 1, 1), -1);
      out.push(summarize(m, end, logs.filter((l) => inRange(l.date, iso(m), iso(end)))));
    }
    return out;
  }

  const out = [];
  for (let ws = weekStart(from); ws <= to; ws = addDays(ws, 7)) {
    const we = addDays(ws, 6);
    out.push(summarize(ws, we, logs.filter((l) => inRange(l.date, iso(ws), iso(we)))));
  }
  return out;
});

route("GET", "/api/analytics/runner-summary", ({ query }) => {
  const runnerId = Number(query.get("runnerId"));
  const to = query.get("to") ? parse(query.get("to")!) : today();
  const from = query.get("from") ? parse(query.get("from")!) : addDays(to, -Number(query.get("weeks") ?? 4) * 7);
  const logs = getDb().logs.filter((l) => l.runnerId === runnerId && inRange(l.date, iso(from), iso(to)));
  const s = summarize(from, to, logs);
  return {
    runnerId,
    runnerName: getDb().runners.find((r) => r.id === runnerId)?.fullName ?? "",
    from: iso(from),
    to: iso(to),
    sessions: s.sessions,
    totalKm: s.totalKm,
    totalMinutes: s.totalMinutes,
    avgPaceMinPerKm: s.avgPaceMinPerKm,
    painRate: s.painRate,
    avgRpe: s.avgRpe,
  };
});

route("GET", "/api/reports/workout-logs", ({ query }) => {
  const d = getDb();
  const all = filteredLogs(query)
    .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id)
    .map((l) => {
      const r = d.runners.find((x) => x.id === l.runnerId)!;
      return {
        workoutLogId: l.id,
        id: l.id,
        date: l.date,
        runnerId: r?.id ?? l.runnerId,
        runnerName: r?.fullName ?? "",
        categoryId: r?.categoryId ?? null,
        categoryName: categoryName(r?.categoryId),
        distanceKm: l.distanceKm,
        durationMin: l.durationMin,
        paceMinPerKm: l.distanceKm > 0 ? round(l.durationMin / l.distanceKm) : 0,
        rpe: l.rpe,
        hadPain: l.hadPain,
        notes: l.notes,
        type: l.isSelfRegistered ? l.selfRegisteredTitle : "Entrenamiento grupal",
      };
    });
  const skip = Number(query.get("skip") ?? 0);
  const take = Number(query.get("take") ?? 500);
  return new Paged(all.slice(skip, skip + take), all.length);
});

route("GET", "/api/reports/attendance-summary", ({ query }) => {
  const d = getDb();
  const from = query.get("from") ?? iso(addDays(today(), -30));
  const to = query.get("to") ?? iso(today());
  if (to < from) throw new DemoHttpError(400, 'La fecha "hasta" tiene que ser posterior a "desde".');
  const categoryId = query.get("categoryId") ? Number(query.get("categoryId")) : null;

  const events = d.events
    .filter((e) => e.isActive && inRange(e.date, from, to))
    .filter((e) => categoryId == null || e.categoryId == null || e.categoryId === categoryId);
  const eventById = new Map(events.map((e) => [e.id, e]));

  const rows = d.attendances
    .filter((a) => eventById.has(a.trainingEventId) && (a.status === 2 || a.status === 4))
    .map((a) => {
      const r = d.runners.find((x) => x.id === a.runnerId);
      const ev = eventById.get(a.trainingEventId)!;
      const log = d.logs.find((l) => l.runnerId === a.runnerId && l.trainingEventId === a.trainingEventId);
      return {
        eventId: ev.id,
        date: ev.date,
        eventTitle: ev.title ?? "",
        runnerId: a.runnerId,
        runnerName: r?.fullName ?? "",
        categoryId: r?.categoryId ?? null,
        categoryName: categoryName(r?.categoryId),
        withGroup: a.status === 2,
        distanceKm: log?.distanceKm ?? null,
        durationMin: log?.durationMin ?? null,
        rpe: log?.rpe ?? null,
        hadPain: log?.hadPain ?? false,
      };
    })
    .filter((x) => categoryId == null || x.categoryId === categoryId);

  const byEvent = [...events]
    .sort((a, b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time))
    .map((e) => {
      const r = rows.filter((x) => x.eventId === e.id).sort((a, b) => a.runnerName.localeCompare(b.runnerName));
      const withKm = r.filter((x) => x.distanceKm != null);
      return {
        eventId: e.id,
        date: e.date,
        time: e.time,
        title: e.title ?? "",
        categoryName: e.categoryId ? categoryName(e.categoryId) : "Todas",
        loaded: r.length,
        withGroup: r.filter((x) => x.withGroup).length,
        solo: r.filter((x) => !x.withGroup).length,
        avgKm: withKm.length ? round(withKm.reduce((s, x) => s + x.distanceKm!, 0) / withKm.length, 1) : null,
        pain: r.filter((x) => x.hadPain).length,
        runners: r.map((x) => ({
          runnerId: x.runnerId,
          runnerName: x.runnerName,
          withGroup: x.withGroup,
          distanceKm: x.distanceKm,
          durationMin: x.durationMin,
          rpe: x.rpe,
          hadPain: x.hadPain,
        })),
      };
    });

  const groups = new Map<number, typeof rows>();
  for (const x of rows) groups.set(x.runnerId, [...(groups.get(x.runnerId) ?? []), x]);
  const byRunner = [...groups.values()]
    .map((g) => ({
      runnerId: g[0].runnerId,
      runnerName: g[0].runnerName,
      categoryName: g[0].categoryName,
      loaded: g.length,
      withGroup: g.filter((x) => x.withGroup).length,
      solo: g.filter((x) => !x.withGroup).length,
      totalKm: round(g.reduce((s, x) => s + (x.distanceKm ?? 0), 0), 1),
      pain: g.filter((x) => x.hadPain).length,
      lastDate: g.map((x) => x.date).sort().reverse()[0],
      trainings: [...g]
        .sort((a, b) => b.date.localeCompare(a.date))
        .map((x) => ({ eventId: x.eventId, date: x.date, eventTitle: x.eventTitle, withGroup: x.withGroup, distanceKm: x.distanceKm, hadPain: x.hadPain })),
    }))
    .sort((a, b) => b.loaded - a.loaded || a.runnerName.localeCompare(b.runnerName));

  const dow = (s: string) => (parse(s).getDay() + 6) % 7;
  const byWeekday = Array.from({ length: 7 }, (_, i) => ({
    weekday: i,
    events: events.filter((e) => dow(e.date) === i).length,
    loads: rows.filter((x) => dow(x.date) === i).length,
  }));

  return {
    totals: {
      events: events.length,
      loads: rows.length,
      runners: byRunner.length,
      withGroup: rows.filter((x) => x.withGroup).length,
      solo: rows.filter((x) => !x.withGroup).length,
      avgPerEvent: events.length ? round(rows.length / events.length, 1) : 0,
    },
    byEvent,
    byRunner,
    byWeekday,
  };
});

route("GET", "/api/reports/attendance", ({ query }) => {
  const d = getDb();
  const runnerId = query.get("runnerId");
  const categoryId = query.get("categoryId");
  const eventId = query.get("trainingEventId");
  const out = [];
  const events = d.events
    .filter((e) => e.isActive && parse(e.date) < today())
    .filter((e) => inRange(e.date, query.get("from"), query.get("to")))
    .filter((e) => !eventId || e.id === Number(eventId));
  for (const ev of events) {
    for (const r of d.runners) {
      if (!r.isActive) continue;
      if (runnerId && r.id !== Number(runnerId)) continue;
      if (categoryId && r.categoryId !== Number(categoryId)) continue;
      if (ev.categoryId != null && ev.categoryId !== r.categoryId) continue;
      const a = d.attendances.find((x) => x.trainingEventId === ev.id && x.runnerId === r.id);
      const status = a && a.status !== 0 ? a.status : 3;
      out.push({
        attendanceId: a?.id ?? 0,
        trainingEventId: ev.id,
        eventDate: ev.date,
        eventTime: ev.time,
        eventTitle: ev.title,
        location: ev.location,
        runnerId: r.id,
        runnerName: r.fullName,
        categoryId: r.categoryId,
        categoryName: categoryName(r.categoryId),
        status,
        statusText: status === 3 ? "Ausente" : STATUS_TEXT[status],
      });
    }
  }
  return out.sort((a, b) => b.eventDate.localeCompare(a.eventDate));
});

route("GET", "/api/reports/weekly-kpis", ({ query }) => {
  const from = parse(query.get("from") ?? iso(addDays(today(), -84)));
  const to = parse(query.get("to") ?? iso(today()));
  const logs = filteredLogs(query);
  const out = [];
  for (let ws = weekStart(from); ws <= to; ws = addDays(ws, 7)) {
    const we = addDays(ws, 6);
    const items = logs.filter((l) => inRange(l.date, iso(ws), iso(we)));
    if (items.length) out.push(summarize(ws, we, items));
  }
  return out;
});

route("GET", "/api/health", () => ({ status: "ok" }));

// ---------------------------------------------------------------------------
// Punto de entrada
// ---------------------------------------------------------------------------
export async function handleDemoRequestWithHeaders<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<{ data: T; headers: Headers }> {
  const method = (options.method ?? "GET").toUpperCase();
  const [path, qs = ""] = endpoint.split("?");
  const body = typeof options.body === "string" && options.body ? JSON.parse(options.body) : undefined;

  // Pequeña latencia para que los estados de carga se vean naturales
  await new Promise((r) => setTimeout(r, 150 + Math.random() * 150));

  for (const [m, re, handler] of routes) {
    if (m !== method) continue;
    const match = re.exec(path);
    if (!match) continue;
    let result = handler({ method, path, query: new URLSearchParams(qs), body }, match.slice(1));
    const headers = new Headers();
    if (result instanceof Paged) {
      headers.set("X-Total-Count", String(result.total));
      result = result.items;
    }
    // Copia profunda para que la UI no mute el estado interno
    const data = (result === undefined ? undefined : JSON.parse(JSON.stringify(result))) as T;
    return { data, headers };
  }

  throw new DemoHttpError(404, `Endpoint no disponible en la demo: ${method} ${path}`);
}

export async function handleDemoRequest<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  return (await handleDemoRequestWithHeaders<T>(endpoint, options)).data;
}
