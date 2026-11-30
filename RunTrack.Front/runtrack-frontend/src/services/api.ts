// src/services/api.ts
import type { Runner, WorkoutLog, Attendance, WeeklyKPI } from "../types";
import { isDemoMode, handleDemoRequestWithHeaders } from "../demo/mockApi";

const API_BASE_URL: string =
  import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? "http://localhost:5053" : "");

if (!API_BASE_URL && import.meta.env.PROD && !isDemoMode) {
  console.error("VITE_API_URL no está configurada.");
}

// ----------------------
// SESIÓN (JWT)
// ----------------------
export type Role = "coach" | "runner";

const TOKEN_STORAGE = "runtrack_token";
const ROLE_STORAGE = "runtrack_role";
const RUNNER_USER_STORAGE = "runtrack_runner_username";

function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function safeSet(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* almacenamiento no disponible */
  }
}
function safeRemove(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    /* almacenamiento no disponible */
  }
}

/** Lee el vencimiento (exp) del JWT. Solo para la UI: la validación real la hace la API. */
function tokenExpired(token: string): boolean {
  try {
    const payload = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return typeof payload.exp === "number" && payload.exp * 1000 < Date.now();
  } catch {
    return true;
  }
}

export function setSession(token: string, role: Role) {
  safeSet(TOKEN_STORAGE, token);
  safeSet(ROLE_STORAGE, role);
}

export function getToken(): string | null {
  const token = safeGet(TOKEN_STORAGE);
  if (!token) return null;
  if (tokenExpired(token)) {
    clearSession();
    return null;
  }
  return token;
}

export function getRole(): Role | null {
  if (!getToken()) return null;
  const role = safeGet(ROLE_STORAGE);
  return role === "coach" || role === "runner" ? role : null;
}

export function clearSession() {
  safeRemove(TOKEN_STORAGE);
  safeRemove(ROLE_STORAGE);
  safeRemove(RUNNER_USER_STORAGE);
}

/**
 * Guarda la sesión de un runner. Las pantallas del runner usan su DNI como clave
 * de caché: si entró con correo o Google, lo tomamos de su perfil.
 */
export async function startRunnerSession(token: string, dni?: string, linkOnly = false): Promise<void> {
  setSession(token, "runner");
  if (linkOnly) {
    // Con el token de vinculación no se puede leer el perfil todavía.
    setRunnerUsername(dni || "pendiente");
    return;
  }
  if (dni) {
    setRunnerUsername(dni);
    return;
  }
  const me = await apiClient.getRunnerMe();
  setRunnerUsername(me.dni || `id-${me.id}`);
}

// ----------------------
// MIGRACIÓN DE SESIONES ANTERIORES (llave fija X-Api-Key)
// ----------------------
const LEGACY_API_KEY_STORAGE = "apiKey";

/**
 * Los navegadores que usaban la versión anterior guardaban una llave fija.
 * - Runner: pedimos un token con su DNI guardado, así no tiene que volver a ingresar.
 * - Coach: no tenemos su contraseña, así que limpiamos y vuelve a iniciar sesión una vez.
 */
export async function migrateLegacySession(): Promise<void> {
  const legacyKey = safeGet(LEGACY_API_KEY_STORAGE);
  if (!legacyKey) return;
  safeRemove(LEGACY_API_KEY_STORAGE);

  if (getToken()) return;

  const dni = getRunnerUsername();
  if (!dni || legacyKey.toUpperCase().startsWith("COACH")) {
    clearSession();
    return;
  }

  try {
    const res = await apiClient.runnerLogin(dni);
    if (res.token) setSession(res.token, "runner");
    else clearSession();
  } catch {
    clearSession();
  }
}

/**
 * Despierta la API (Render gratis se duerme tras unos minutos sin uso y tarda hasta ~1 min
 * en responder la primera vez). Se llama al abrir las pantallas de ingreso.
 */
let warmedUp = false;
export function warmUpApi() {
  if (warmedUp || !API_BASE_URL) return;
  warmedUp = true;
  fetch(`${API_BASE_URL}/api/health`, { cache: "no-store" }).catch(() => {
    warmedUp = false;
  });
}

/** DNI del runner logueado. Se usa solo como clave de caché en la UI. */
export function setRunnerUsername(username: string) {
  safeSet(RUNNER_USER_STORAGE, username);
}
export function getRunnerUsername(): string | null {
  return safeGet(RUNNER_USER_STORAGE);
}

// ----------------------
// TYPES / DTOs
// ----------------------
type RunnerUpsertDto = {
  fullName: string;
  age: number;
  goal?: string | null;
  categoryId: number;
};

export type Category = {
  id: number;
  name: string;
  description?: string | null;
  isActive: boolean;
};

export type CategoryUpsertDto = {
  name: string;
  description?: string | null;
  isActive: boolean;
};

export type TrainingEvent = {
  id: number;
  date: string; // "YYYY-MM-DD"
  time: string; // "HH:mm:ss"
  title?: string | null;
  location?: string | null;
  notes?: string | null;
  categoryId?: number | null;
  isActive?: boolean;
  category?: { id: number; name: string; description?: string | null } | null;
  /** Solo en /api/training-events/my: el runner ya lo cargó. */
  completed?: boolean;
  /** Último día para cargarlo ("YYYY-MM-DD"). */
  submitUntil?: string;
  /** Hoy se puede cargar. */
  canSubmit?: boolean;
  myResult?: { distanceKm: number; durationMin: number; rpe: number; hadPain: boolean } | null;
};

export type AttendanceMyUpsertDto = {
  status: number;
  note?: string | null;
};

export type TrainingEventUpsertDto = {
  date: string;
  time: string;
  title?: string | null;
  location?: string | null;
  notes?: string | null;
  categoryId?: number | null;
};

export type WorkoutLogMyUpsertDto = {
  distanceKm: number;
  durationMin: number;
  rpe: number; // 1..5
  hadPain: boolean;
  notes?: string | null;
};

export type SelfWorkoutCreateDto = {
  date: string; // "YYYY-MM-DD"
  title: string;
  distanceKm: number;
  durationMin: number;
  rpe: number;
  hadPain: boolean;
  notes?: string | null;
};

export type SelfWorkoutResponseDto = {
  id: number;
  date: string;
  runnerId: number;
  runnerName: string;
  plannedWorkoutId: number | null;
  plannedType: string | null;
  distanceKm: number;
  durationMin: number;
  paceMinPerKm: number;
  rpe: number;
  hadPain: boolean;
  notes: string | null;
  isSelfRegistered: boolean;
  selfRegisteredTitle: string | null;
};

export type WeeklyGroupSummaryDto = {
  weekStart: string; // "YYYY-MM-DD"
  weekEnd: string;
  sessions: number;
  totalKm: number;
  activeRunners: number;
  avgPaceMinPerKm: number;
  painRate: number;
  avgRpe: number;
};

export type RunnerKpiSummaryDto = {
  runnerId: number;
  runnerName: string;
  from: string;
  to: string;
  sessions: number;
  totalKm: number;
  totalMinutes: number;
  avgPaceMinPerKm: number;
  painRate: number;
  avgRpe: number;
};

// ----------------------
// RUNNER (ME) - BIRTHDATE
// ----------------------
export type RunnerMe = {
  id: number;
  fullName: string;
  dni?: string | null;
  birthDate?: string | null; // ISO "YYYY-MM-DD..."
  currentStreak: number;
  bestStreak: number;
};

export type RunnerTrainingSubmissionDto = {
  status: number;
  note?: string | null;
  distanceKm: number;
  durationMin: number;
  rpe: number;
  hadPain: boolean;
  notes?: string | null;
};

export type RunnerBirthDateDto = { birthDate: string };

// ----------------------
// MEMBERSHIP
// ----------------------
export type FeeStatus = "UpToDate" | "DueSoon" | "Overdue" | "NotPaidYet";
export type DocStatus = "Pending" | "Valid" | "Expired";

export type MyMembershipStatusDto = {
  feeStatus: number | FeeStatus;
  lastPaymentDate: string | null;
  dueDate: string | null;
  /** Primer día en que el plan queda bloqueado. */
  hardBlockDate: string | null;
  planVisible: boolean;
  /** Días que faltan para el vencimiento (0 = vence hoy, negativo = vencida). */
  daysToDue?: number | null;

  waiverStatus: number | DocStatus;

  emacStatus: number | DocStatus;
  emacValidUntil: string | null;

  termsAccepted: boolean;
  termsVersion: string | null;
};

// ----------------------
// BILLING
// ----------------------
export type RunnerBillingDto = {
  id: number;
  fullName: string;
  dni: string | null;
  isActive?: boolean;
  feeStatus: number | FeeStatus;
  lastPaymentDate: string | null;
  dueDate: string | null;
  hardBlockDate: string | null;
  planVisible: boolean;
  daysToDue?: number | null;
};

export type RunnerTopStreakDto = {
  runnerId: number;
  fullName: string;
  bestStreak: number;
};

export type RegisterPaymentDto = {
  paidAt?: string; // "YYYY-MM-DD"
  months?: number;
};

// ----------------------
// DOCUMENTS
// ----------------------
export type RunnerDocumentsRow = {
  id: number;
  fullName: string;
  dni: string | null;
  isActive?: boolean;
  waiverDeliveredAt: string | null;
  emacDeliveredAt: string | null;
  emacValidUntil: string | null;
};

export type UpdateRunnerDocumentsDto = {
  waiverDeliveredAt?: string | null; // "YYYY-MM-DD" o null
  emacDeliveredAt?: string | null; // "YYYY-MM-DD" o null
};

// ----------------------
// AUTH
// ----------------------
export type RunnerAccountState = {
  mustLinkGoogle: boolean;
  needsEmail: boolean;
  hasPassword: boolean;
};

export type LoginResponse = {
  token: string | null;
  role: "Coach" | "Runner";
  /** El token solo sirve para vincular Google (entró con DNI la primera vez). */
  linkOnly?: boolean;
  account?: RunnerAccountState;
};

export type AccountInfo = {
  role: "Coach" | "Runner";
  name: string;
  email: string | null;
  emailVerified: boolean;
  hasPassword: boolean;
  googleLinked: boolean;
  googleEnabled: boolean;
  dniOnlyLoginUntil: string | null;
  mustLinkGoogle: boolean;
  mustCompleteAccount: boolean;
  minPasswordLength: number;
  /** Token completo, solo al terminar de vincular Google desde el ingreso con DNI. */
  token?: string | null;
};

export type RunnerAccountRow = {
  id: number;
  fullName: string;
  categoryName: string;
  email: string | null;
  emailVerified: boolean;
  hasPassword: boolean;
  googleLinked: boolean;
  lastLoginAtUtc: string | null;
};

export type Page<T> = { items: T[]; total: number };

export type AttendanceSummary = {
  totals: { events: number; loads: number; runners: number; withGroup: number; solo: number; avgPerEvent: number };
  byEvent: {
    eventId: number;
    date: string;
    time: string;
    title: string;
    categoryName: string;
    loaded: number;
    withGroup: number;
    solo: number;
    avgKm: number | null;
    pain: number;
    runners: { runnerId: number; runnerName: string; withGroup: boolean; distanceKm: number | null; durationMin: number | null; rpe: number | null; hadPain: boolean }[];
  }[];
  byRunner: {
    runnerId: number;
    runnerName: string;
    categoryName: string;
    loaded: number;
    withGroup: number;
    solo: number;
    totalKm: number;
    pain: number;
    lastDate: string;
    trainings: { eventId: number; date: string; eventTitle: string; withGroup: boolean; distanceKm: number | null; hadPain: boolean }[];
  }[];
  byWeekday: { weekday: number; events: number; loads: number }[];
};

export type StreakWeekStatus = "met" | "failed" | "shielded" | "pending" | "empty";

export type StreakWeek = {
  start: string;
  end: string;
  offered: number;
  needed: number;
  done: number;
  status: StreakWeekStatus;
  /** Último día para cargar los entrenamientos de esa semana. */
  closesOn: string;
};

export type MyStreak = {
  current: number;
  best: number;
  thisWeek: StreakWeek;
  days: { date: string; events: { id: number; title: string; time: string; done: boolean }[] }[];
  lastWeek: StreakWeek | null;
  shield: { availableThisMonth: boolean; usedWeekStart: string | null };
  nextMilestone: number | null;
  milestones: number[];
};

export type StreakRankingRow = {
  runnerId: number;
  fullName: string;
  categoryName: string;
  current: number;
  best: number;
  attendancePercent: number | null;
  shieldUsedThisMonth: boolean;
  thisWeek: StreakWeek;
};

export type CoachNotification = {
  id: number;
  createdAtUtc: string;
  runnerId: number | null;
  runnerName: string;
  title: string;
  message: string;
  hadPain: boolean;
  trainingEventId: number | null;
};

export type CoachNotifications = { unread: number; items: CoachNotification[] };

export type AccountsSummary = {
  total: number;
  withEmail: number;
  withPassword: number;
  withGoogle: number;
  complete: number;
  dniOnlyLoginUntil: string | null;
  runners: RunnerAccountRow[];
};

export type EmailAudience = "all" | "category" | "fee_overdue" | "fee_due_soon" | "docs_pending" | "selected";

export type EmailAudienceInfo = { total: number; withEmail: number; withoutEmail: string[] };

export type EmailCampaignStatus = "sending" | "sent" | "partial" | "failed";

export type EmailCampaignSummary = {
  id: number;
  subject: string;
  audience: EmailAudience;
  categoryId: number | null;
  categoryName: string | null;
  status: EmailCampaignStatus;
  recipientsCount: number;
  sentCount: number;
  failedCount: number;
  createdAtUtc: string;
  finishedAtUtc: string | null;
};

export type EmailCampaignDetail = EmailCampaignSummary & {
  body: string;
  recipients: {
    runnerId: number;
    fullName: string;
    email: string;
    status: "pending" | "sent" | "failed";
    error: string | null;
    sentAtUtc: string | null;
  }[];
};

/**
 * Convierte un error de la API ("API Error (400): ...") en un mensaje legible.
 * El cuerpo puede ser texto plano o JSON { code, message } / ProblemDetails.
 */
export function apiErrorInfo(err: unknown): { status: number | null; code: string | null; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const m = /^API Error \((\d+)\): ([\s\S]*)$/.exec(raw);
  if (!m) return { status: null, code: null, message: "No pudimos conectar con el servidor. Probá de nuevo." };

  const status = Number(m[1]);
  const body = m[2].trim();
  try {
    const parsed = JSON.parse(body);
    if (typeof parsed === "string") return { status, code: null, message: parsed };
    return {
      status,
      code: parsed.code ?? null,
      message: parsed.message ?? parsed.detail ?? parsed.title ?? "Ocurrió un error.",
    };
  } catch {
    return { status, code: null, message: body || "Ocurrió un error." };
  }
}

class ApiClient {
  private async request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
    return (await this.requestWithHeaders<T>(endpoint, options)).data;
  }

  private async requestWithHeaders<T>(endpoint: string, options: RequestInit = {}): Promise<{ data: T; headers: Headers }> {
    // Demo de GitHub Pages: la API se simula en el navegador con datos ficticios.
    if (isDemoMode) {
      return handleDemoRequestWithHeaders<T>(endpoint, options);
    }

    const token = getToken();
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers as Record<string, string> | undefined),
    };

    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
      ...options,
      headers,
    });

    if (!response.ok) {
      // Token vencido o inválido: cerramos la sesión local.
      if (response.status === 401 && token) clearSession();

      const errorText = await response.text();
      // Entró con DNI y todavía no vinculó Google: la única pantalla posible es vincularlo.
      if (response.status === 403 && errorText.includes('"GOOGLE_LINK_REQUIRED"') && !location.pathname.startsWith("/runner/cuenta/configurar")) {
        location.assign(`${import.meta.env.BASE_URL}runner/cuenta/configurar`);
      }
      // Incluimos el status en el mensaje para que las pantallas lo detecten fácil.
      throw new Error(`API Error (${response.status}): ${errorText || response.statusText}`);
    }

    // Endpoints que devuelven vacío
    const text = await response.text();
    return { data: text ? (JSON.parse(text) as T) : (undefined as T), headers: response.headers };
  }

  /** GET paginado: devuelve la página y el total (cabecera X-Total-Count). */
  private async getPage<T>(endpoint: string): Promise<Page<T>> {
    const { data, headers } = await this.requestWithHeaders<T[]>(endpoint, { method: "GET" });
    const items = data ?? [];
    const total = Number(headers.get("X-Total-Count"));
    return { items, total: Number.isFinite(total) && headers.has("X-Total-Count") ? total : items.length };
  }

  private async get<T>(endpoint: string): Promise<T> {
    return this.request<T>(endpoint, { method: "GET" });
  }

  private async post<T>(endpoint: string, body: unknown): Promise<T> {
    return this.request<T>(endpoint, { method: "POST", body: JSON.stringify(body) });
  }

  private async put<T>(endpoint: string, body: unknown): Promise<T> {
    return this.request<T>(endpoint, { method: "PUT", body: JSON.stringify(body) });
  }

  private async patch<T>(endpoint: string, body: unknown): Promise<T> {
    return this.request<T>(endpoint, { method: "PATCH", body: JSON.stringify(body) });
  }

  private async delete<T>(endpoint: string): Promise<T> {
    return this.request<T>(endpoint, { method: "DELETE" });
  }

  // ----------------------
  // AUTH
  // ----------------------
  async coachLogin(username: string, password: string) {
    return this.request<LoginResponse>("/api/auth/coach-login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    });
  }

  async login(identifier: string, password: string) {
    return this.request<LoginResponse>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ identifier, password }),
    });
  }

  async googleLogin(credential: string) {
    return this.request<LoginResponse>("/api/auth/google", {
      method: "POST",
      body: JSON.stringify({ credential }),
    });
  }

  async forgotPassword(email: string) {
    return this.request<{ ok: boolean }>("/api/auth/password/forgot", {
      method: "POST",
      body: JSON.stringify({ email }),
    });
  }

  async resetPassword(email: string, code: string, newPassword: string) {
    return this.request<{ ok: boolean }>("/api/auth/password/reset", {
      method: "POST",
      body: JSON.stringify({ email, code, newPassword }),
    });
  }

  // ----------------------
  // MI CUENTA
  // ----------------------
  async getAccount(): Promise<AccountInfo> {
    return this.request<AccountInfo>("/api/account/me");
  }

  async startEmailVerification(email: string) {
    return this.request<{ sentTo: string; validMinutes: number }>("/api/account/email", {
      method: "POST",
      body: JSON.stringify({ email }),
    });
  }

  async verifyEmail(email: string, code: string): Promise<AccountInfo> {
    return this.request<AccountInfo>("/api/account/email/verify", {
      method: "POST",
      body: JSON.stringify({ email, code }),
    });
  }

  async setPassword(newPassword: string, currentPassword?: string): Promise<AccountInfo> {
    return this.request<AccountInfo>("/api/account/password", {
      method: "PUT",
      body: JSON.stringify({ newPassword, currentPassword: currentPassword || null }),
    });
  }

  async linkGoogle(credential: string): Promise<AccountInfo> {
    return this.request<AccountInfo>("/api/account/google", {
      method: "POST",
      body: JSON.stringify({ credential }),
    });
  }

  async unlinkGoogle(): Promise<AccountInfo> {
    return this.request<AccountInfo>("/api/account/google", { method: "DELETE" });
  }

  async resetRunnerGoogle(runnerId: number): Promise<void> {
    return this.request<void>(`/api/accounts/runners/${runnerId}/google`, { method: "DELETE" });
  }

  // ----------------------
  // CORREOS DEL COACH
  // ----------------------
  async getEmailAudience(audience: EmailAudience, categoryId?: number | null, runnerIds?: number[]): Promise<EmailAudienceInfo> {
    const qs = new URLSearchParams({ audience });
    if (categoryId != null) qs.set("categoryId", String(categoryId));
    if (runnerIds?.length) qs.set("runnerIds", runnerIds.join(","));
    return this.request<EmailAudienceInfo>(`/api/coach/emails/audience?${qs.toString()}`);
  }

  async sendTestEmail(subject: string, body: string) {
    return this.request<{ sentTo: string }>("/api/coach/emails/test", {
      method: "POST",
      body: JSON.stringify({ subject, body }),
    });
  }

  async createEmailCampaign(dto: { subject: string; body: string; audience: EmailAudience; categoryId?: number | null; runnerIds?: number[] }) {
    return this.request<{ id: number; recipientsCount: number }>("/api/coach/emails", {
      method: "POST",
      body: JSON.stringify(dto),
    });
  }

  async getEmailCampaigns(): Promise<EmailCampaignSummary[]> {
    return this.request<EmailCampaignSummary[]>("/api/coach/emails");
  }

  async getEmailCampaign(id: number): Promise<EmailCampaignDetail> {
    return this.request<EmailCampaignDetail>(`/api/coach/emails/${id}`);
  }

  async getAccountsSummary(): Promise<AccountsSummary> {
    return this.request<AccountsSummary>("/api/accounts/runners");
  }

  async runnerLogin(dni: string) {
    return this.request<LoginResponse>("/api/auth/runner-login", {
      method: "POST",
      body: JSON.stringify({ dni }),
    });
  }

  // ----------------------
  // RUNNER: me
  // ----------------------
  async getRunnerMe(): Promise<RunnerMe> {
    return this.request<RunnerMe>(`/api/runners/me`);
  }

  async setMyBirthDate(dto: RunnerBirthDateDto): Promise<void> {
    await this.request<void>(`/api/runners/me/birthdate`, {
      method: "PATCH",
      body: JSON.stringify(dto),
    });
  }

  // ----------------------
  // MEMBERSHIP
  // ----------------------
  async getMyMembershipStatus(): Promise<MyMembershipStatusDto> {
    return this.get<MyMembershipStatusDto>("/api/membership/my-status");
  }

  async acceptTerms(): Promise<void> {
    await this.post<void>("/api/membership/accept-terms", {});
  }

  // ----------------------
  // BILLING
  // ----------------------
  async getRunnersBilling(): Promise<RunnerBillingDto[]> {
    return this.get<RunnerBillingDto[]>("/api/runners/billing");
  }

  async registerPayment(runnerId: number, dto: RegisterPaymentDto): Promise<void> {
    await this.patch<void>(`/api/runners/${runnerId}/payment`, dto);
  }

  // ----------------------
  // DOCUMENTS
  // ----------------------
  async getRunnersDocuments(): Promise<RunnerDocumentsRow[]> {
    return this.get<RunnerDocumentsRow[]>("/api/runners/documents");
  }

  async updateRunnerDocuments(runnerId: number, dto: UpdateRunnerDocumentsDto): Promise<void> {
    await this.patch<void>(`/api/runners/${runnerId}/documents`, dto);
  }

  // ----------------------
  // RUNNER: attendance / logs / plan
  // ----------------------
  async getMyAttendance(trainingEventId: number) {
    return this.get<any>(`/api/attendance/my/${trainingEventId}`);
  }

  async upsertMyAttendance(trainingEventId: number, dto: AttendanceMyUpsertDto) {
    return this.put<any>(`/api/attendance/my/${trainingEventId}`, dto);
  }

  async getMyWorkoutLog(trainingEventId: number) {
    return this.get<any>(`/api/workout-logs/my/${trainingEventId}`);
  }

  async upsertMyWorkoutLog(trainingEventId: number, dto: WorkoutLogMyUpsertDto) {
    return this.put<any>(`/api/workout-logs/my/${trainingEventId}`, dto);
  }

  async getMyWorkoutLogs(params?: {
    runnerId?: number;
    dateFrom?: string;
    dateTo?: string;
  }): Promise<SelfWorkoutResponseDto[]> {
    const qs = new URLSearchParams();
    if (params?.runnerId != null) qs.set("runnerId", String(params.runnerId));
    if (params?.dateFrom) qs.set("dateFrom", params.dateFrom);
    if (params?.dateTo) qs.set("dateTo", params.dateTo);

    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this.get<SelfWorkoutResponseDto[]>(`/api/workout-logs${suffix}`);
  }

  async createSelfWorkout(dto: SelfWorkoutCreateDto): Promise<{ id: number }> {
    return this.post<{ id: number }>("/api/workout-logs/self", dto);
  }

  async deleteSelfWorkout(id: number): Promise<void> {
    return this.delete<void>(`/api/workout-logs/self/${id}`);
  }

  async getMyTrainingEvents(params?: { from?: string; to?: string }) {
    const qs = new URLSearchParams();
    if (params?.from) qs.set("from", params.from);
    if (params?.to) qs.set("to", params.to);

    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this.get<TrainingEvent[]>(`/api/training-events/my${suffix}`);
  }

  async getMyTrainingEvent(id: number) {
    return this.get<TrainingEvent>(`/api/training-events/my/${id}`);
  }

  async submitRunnerTraining(trainingEventId: number, dto: RunnerTrainingSubmissionDto) {
    return this.post<any>(`/api/runner-training/${trainingEventId}`, dto);
  }

  // ----------------------
  // ANALYTICS
  // ----------------------
  async getKpiSeries(params?: {
    from?: string;
    to?: string;
    weeks?: number;
    runnerId?: number;
    categoryId?: number;
    groupBy?: "week" | "month";
  }): Promise<WeeklyGroupSummaryDto[]> {
    const qs = new URLSearchParams();
    if (params?.from) qs.set("from", params.from);
    if (params?.to) qs.set("to", params.to);
    if (params?.weeks != null) qs.set("weeks", String(params.weeks));
    if (params?.runnerId != null) qs.set("runnerId", String(params.runnerId));
    if (params?.categoryId != null) qs.set("categoryId", String(params.categoryId));
    if (params?.groupBy) qs.set("groupBy", params.groupBy);

    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this.get<WeeklyGroupSummaryDto[]>(`/api/analytics/kpi-series${suffix}`);
  }

  async getRunnerSummary(params: {
    runnerId: number;
    weeks?: number;
    from?: string;
    to?: string;
  }): Promise<RunnerKpiSummaryDto> {
    const qs = new URLSearchParams();
    qs.set("runnerId", String(params.runnerId));
    if (params.weeks != null) qs.set("weeks", String(params.weeks));
    if (params.from) qs.set("from", params.from);
    if (params.to) qs.set("to", params.to);

    return this.get<RunnerKpiSummaryDto>(`/api/analytics/runner-summary?${qs.toString()}`);
  }

  // ----------------------
  // CATEGORIES (ABM)
  // ----------------------
  async getCategories(): Promise<Category[]> {
    return this.get<Category[]>("/api/categories");
  }

  async createCategory(dto: CategoryUpsertDto): Promise<any> {
    return this.post<any>("/api/categories", dto);
  }

  async updateCategory(id: number, dto: CategoryUpsertDto): Promise<any> {
    return this.put<any>(`/api/categories/${id}`, dto);
  }

  async updateCategoryStatus(
    id: number,
    isActive: boolean
  ): Promise<{ id: number; isActive: boolean }> {
    return this.patch<{ id: number; isActive: boolean }>(`/api/categories/${id}/status`, { isActive });
  }

  // ----------------------
  // RUNNERS (ABM)
  // ----------------------
  async getRunners(): Promise<Runner[]> {
    return this.get<Runner[]>("/api/runners");
  }

  async getTopStreaks(): Promise<RunnerTopStreakDto[]> {
    return this.get<RunnerTopStreakDto[]>("/api/runners/top-streaks");
  }

  // ----------------------
  // RACHAS POR SEMANA
  // ----------------------
  async getMyStreak(): Promise<MyStreak> {
    return this.get<MyStreak>("/api/streaks/me");
  }

  async getStreakRanking(): Promise<StreakRankingRow[]> {
    return this.get<StreakRankingRow[]>("/api/streaks");
  }

  async createRunner(dto: RunnerUpsertDto): Promise<any> {
    return this.post<any>("/api/runners", dto);
  }

  async updateRunner(id: number, dto: RunnerUpsertDto): Promise<any> {
    return this.put<any>(`/api/runners/${id}`, dto);
  }

  async updateRunnerStatus(id: number, isActive: boolean): Promise<{ id: number; isActive: boolean }> {
    return this.patch<{ id: number; isActive: boolean }>(`/api/runners/${id}/status`, { isActive });
  }

  async deleteRunner(id: number): Promise<void> {
    return this.delete<void>(`/api/runners/${id}`);
  }

  async deleteTrainingEvent(id: number): Promise<void> {
    return this.delete<void>(`/api/training-events/${id}`);
  }

  async deleteCategory(id: number): Promise<void> {
    return this.delete<void>(`/api/categories/${id}`);
  }

  // ----------------------
  // CAMPANITA DEL COACH
  // ----------------------
  async getCoachNotifications(): Promise<CoachNotifications> {
    return this.get<CoachNotifications>("/api/coach/notifications");
  }

  async markCoachNotificationRead(id: number): Promise<void> {
    await this.post<void>(`/api/coach/notifications/${id}/read`, {});
  }

  async markAllCoachNotificationsRead(): Promise<void> {
    await this.post<void>("/api/coach/notifications/read-all", {});
  }

  // ----------------------
  // TRAINING EVENTS (coach)
  // ----------------------
  async getTrainingEvents(params?: { from?: string; to?: string }): Promise<TrainingEvent[]> {
    const qs = new URLSearchParams();
    if (params?.from) qs.set("from", params.from);
    if (params?.to) qs.set("to", params.to);

    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this.get<TrainingEvent[]>(`/api/training-events${suffix}`);
  }

  async getTrainingEventById(id: number): Promise<TrainingEvent> {
    return this.get<TrainingEvent>(`/api/training-events/${id}`);
  }

  async createTrainingEvent(dto: TrainingEventUpsertDto): Promise<{ id: number }> {
    return this.post<{ id: number }>(`/api/training-events`, dto);
  }

  async updateTrainingEvent(id: number, dto: TrainingEventUpsertDto): Promise<void> {
    await this.put<void>(`/api/training-events/${id}`, dto);
  }

  async updateTrainingEventStatus(
    id: number,
    isActive: boolean
  ): Promise<{ id: number; isActive: boolean }> {
    return this.patch<{ id: number; isActive: boolean }>(`/api/training-events/${id}/status`, { isActive });
  }

  // ----------------------
  // REPORTS
  // ----------------------
  async getWorkoutLogs(params: {
    from: string;
    to: string;
    skip?: number;
    take?: number;
    categoryId?: string;
    runnerId?: string;
  }): Promise<WorkoutLog[]> {
    const queryParams = new URLSearchParams({
      from: params.from,
      to: params.to,
      skip: String(params.skip ?? 0),
      take: String(params.take ?? 5000),
      ...(params.categoryId ? { categoryId: params.categoryId } : {}),
      ...(params.runnerId ? { runnerId: params.runnerId } : {}),
    });

    return this.get<WorkoutLog[]>(`/api/reports/workout-logs?${queryParams.toString()}`);
  }

  async getAttendanceSummary(params: { from: string; to: string; categoryId?: number | "" }): Promise<AttendanceSummary> {
    const qs = new URLSearchParams({ from: params.from, to: params.to });
    if (params.categoryId) qs.set("categoryId", String(params.categoryId));
    return this.get<AttendanceSummary>(`/api/reports/attendance-summary?${qs.toString()}`);
  }

  /** Página de entrenamientos cargados (filtros en el servidor). */
  async getWorkoutLogsPage(params: {
    from: string;
    to: string;
    page: number;
    pageSize: number;
    categoryId?: number | "";
    runnerId?: number | "";
  }): Promise<Page<WorkoutLog>> {
    const qs = new URLSearchParams({
      from: params.from,
      to: params.to,
      skip: String((params.page - 1) * params.pageSize),
      take: String(params.pageSize),
    });
    if (params.categoryId) qs.set("categoryId", String(params.categoryId));
    if (params.runnerId) qs.set("runnerId", String(params.runnerId));
    return this.getPage<WorkoutLog>(`/api/reports/workout-logs?${qs.toString()}`);
  }

  async getAttendance(params: {
    from: string;
    to: string;
    skip?: number;
    take?: number;
    categoryId?: string;
    runnerId?: string;
    trainingEventId?: string;
  }): Promise<Attendance[]> {
    const queryParams = new URLSearchParams({
      from: params.from,
      to: params.to,
      skip: String(params.skip ?? 0),
      take: String(params.take ?? 5000),
      ...(params.categoryId ? { categoryId: params.categoryId } : {}),
      ...(params.runnerId ? { runnerId: params.runnerId } : {}),
      ...(params.trainingEventId ? { trainingEventId: params.trainingEventId } : {}),
    });

    return this.get<Attendance[]>(`/api/reports/attendance?${queryParams.toString()}`);
  }

  async getWeeklyKPIs(params: { from: string; to: string }): Promise<WeeklyKPI[]> {
    const queryParams = new URLSearchParams({
      from: params.from,
      to: params.to,
    });

    return this.get<WeeklyKPI[]>(`/api/reports/weekly-kpis?${queryParams.toString()}`);
  }
}

export const apiClient = new ApiClient();
