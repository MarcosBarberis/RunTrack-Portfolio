import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { Copy, Mail, Send, Users, X } from "lucide-react";
import MarkupEditor from "../components/emails/MarkupEditor";
import RunnerPicker from "../components/emails/RunnerPicker";
import { emailMarkupToHtml } from "../utils/emailMarkup";
import {
  apiClient,
  apiErrorInfo,
  type EmailAudience,
  type EmailCampaignStatus,
  type EmailCampaignSummary,
} from "../services/api";

const AUDIENCES: { value: EmailAudience; label: string; hint: string }[] = [
  { value: "all", label: "Todos los runners", hint: "Todos los runners activos" },
  { value: "category", label: "Una categoría", hint: "Solo los runners de la categoría elegida" },
  { value: "fee_overdue", label: "Cuota vencida o sin pago", hint: "Ideal para recordar el pago" },
  { value: "fee_due_soon", label: "Cuota por vencer", hint: "Vence en los próximos 5 días" },
  { value: "docs_pending", label: "Documentación pendiente", hint: "Falta el deslinde, o el EMMAC está vencido o vence en 30 días" },
  { value: "selected", label: "Elegir runners", hint: "Marcá uno por uno a quién mandarlo" },
];

const STARTER = "Hola {nombre},\n\n";

const STATUS: Record<EmailCampaignStatus, { label: string; className: string }> = {
  sending: { label: "Enviando…", className: "bg-sky-500/15 text-sky-300" },
  sent: { label: "Enviado", className: "bg-emerald-500/15 text-emerald-300" },
  partial: { label: "Con errores", className: "bg-amber-500/15 text-amber-300" },
  failed: { label: "Falló", className: "bg-red-500/15 text-red-300" },
};

const inputClass =
  "w-full px-4 py-3 bg-slate-800 border border-slate-700 rounded-xl text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-primary-500/40";

function formatDateTime(iso: string) {
  const d = new Date(iso.endsWith("Z") ? iso : iso + "Z");
  return d.toLocaleString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function audienceLabel(c: EmailCampaignSummary) {
  if (c.audience === "category") return `Categoría ${c.categoryName ?? ""}`.trim();
  return AUDIENCES.find((a) => a.value === c.audience)?.label ?? c.audience;
}

export default function Emails() {
  const qc = useQueryClient();
  const [audience, setAudience] = useState<EmailAudience>("all");
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState(STARTER);
  const [runnerIds, setRunnerIds] = useState<number[]>([]);
  const [confirming, setConfirming] = useState(false);
  const [detailId, setDetailId] = useState<number | null>(null);
  const [showMissing, setShowMissing] = useState(false);

  const categoriesQ = useQuery({ queryKey: ["categories"], queryFn: () => apiClient.getCategories() });
  const activeCategories = useMemo(() => (categoriesQ.data ?? []).filter((c) => c.isActive), [categoriesQ.data]);

  const audienceReady = (audience !== "category" || categoryId != null) && (audience !== "selected" || runnerIds.length > 0);
  const audienceQ = useQuery({
    queryKey: ["email-audience", audience, categoryId, audience === "selected" ? runnerIds.slice().sort().join(",") : ""],
    queryFn: () =>
      apiClient.getEmailAudience(audience, audience === "category" ? categoryId : null, audience === "selected" ? runnerIds : undefined),
    enabled: audienceReady,
  });

  const historyQ = useQuery({
    queryKey: ["email-campaigns"],
    queryFn: () => apiClient.getEmailCampaigns(),
    refetchInterval: (q) => ((q.state.data ?? []).some((c) => c.status === "sending") ? 3000 : false),
  });

  const testM = useMutation({
    mutationFn: () => apiClient.sendTestEmail(subject, body),
    onSuccess: (r) => toast.success(`Prueba enviada a ${r.sentTo}`),
    onError: (err) => toast.error(apiErrorInfo(err).message),
  });

  const sendM = useMutation({
    mutationFn: () =>
      apiClient.createEmailCampaign({
        subject,
        body,
        audience,
        categoryId: audience === "category" ? categoryId : null,
        runnerIds: audience === "selected" ? runnerIds : undefined,
      }),
    onSuccess: (r) => {
      toast.success(`Enviando a ${r.recipientsCount} runners`);
      setConfirming(false);
      setSubject("");
      setBody(STARTER);
      setRunnerIds([]);
      qc.invalidateQueries({ queryKey: ["email-campaigns"] });
    },
    onError: (err) => {
      setConfirming(false);
      toast.error(apiErrorInfo(err).message);
    },
  });

  const withEmail = audienceQ.data?.withEmail ?? 0;
  const missing = audienceQ.data?.withoutEmail ?? [];
  const canSend = audienceReady && subject.trim().length > 0 && body.trim().length > 0 && withEmail > 0;

  return (
    <div className="space-y-8 animate-fadeIn">
      <div>
        <h1 className="text-4xl font-bold font-display bg-gradient-to-r from-primary-400 via-accent-500 to-highlight-400 bg-clip-text text-transparent">
          Comunicados
        </h1>
        <p className="mt-2 text-slate-400 font-body">Escribí un anuncio y llega al correo de los runners</p>
      </div>

      <div className="grid gap-6">
        {/* ------------------------------------------------------------------ redactar */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 space-y-5 min-w-0">
          <div className="space-y-2">
            <label htmlFor="email-audience" className="block text-sm text-slate-300">
              Para
            </label>
            <select
              id="email-audience"
              value={audience}
              onChange={(e) => {
                setAudience(e.target.value as EmailAudience);
                setConfirming(false);
              }}
              className={inputClass}
            >
              {AUDIENCES.map((a) => (
                <option key={a.value} value={a.value}>
                  {a.label}
                </option>
              ))}
            </select>
            <p className="text-xs text-slate-500">{AUDIENCES.find((a) => a.value === audience)?.hint}</p>

            {audience === "category" && (
              <select
                id="email-category"
                value={categoryId ?? ""}
                onChange={(e) => {
                  setCategoryId(e.target.value ? Number(e.target.value) : null);
                  setConfirming(false);
                }}
                className={inputClass}
              >
                <option value="">Elegí una categoría</option>
                {activeCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}

            {audience === "selected" && (
              <RunnerPicker
                selected={runnerIds}
                onChange={(ids) => {
                  setRunnerIds(ids);
                  setConfirming(false);
                }}
              />
            )}

            {audienceReady && audienceQ.data && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-800/60 px-4 py-3 text-sm">
                <Users className="h-4 w-4 text-primary-400" />
                <span className="text-slate-200">
                  Lo van a recibir <strong className="text-white">{withEmail}</strong> runners
                </span>
                {missing.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowMissing((v) => !v)}
                    className="text-amber-300 hover:text-amber-200 underline-offset-2 hover:underline"
                  >
                    · {missing.length} sin correo cargado
                  </button>
                )}
              </div>
            )}
            {showMissing && missing.length > 0 && (
              <p className="text-xs text-slate-400">
                No lo reciben porque todavía no confirmaron su correo: {missing.join(", ")}.
              </p>
            )}
          </div>

          <div className="space-y-2">
            <label htmlFor="email-subject" className="block text-sm text-slate-300">
              Asunto
            </label>
            <input
              id="email-subject"
              value={subject}
              maxLength={200}
              onChange={(e) => {
                setSubject(e.target.value);
                setConfirming(false);
              }}
              placeholder="Ej: Fondo del sábado en la costanera"
              className={inputClass}
            />
          </div>

          <div className="space-y-2">
            <label htmlFor="email-body" className="block text-sm text-slate-300">
              Mensaje
            </label>
            <MarkupEditor
              value={body}
              subject={subject}
              onChange={(v) => {
                setBody(v);
                setConfirming(false);
              }}
            />
          </div>

          {confirming ? (
            <div className="rounded-xl border border-primary-500/40 bg-primary-500/10 p-4 space-y-3">
              <p className="text-sm text-slate-100">
                ¿Enviar <strong>"{subject.trim()}"</strong> a <strong>{withEmail}</strong> runners? No se puede deshacer.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => sendM.mutate()}
                  disabled={sendM.isPending}
                  className="inline-flex items-center gap-2 rounded-xl bg-primary-600 px-4 py-2 font-semibold text-white hover:bg-primary-500 disabled:opacity-60"
                >
                  <Send className="h-4 w-4" />
                  {sendM.isPending ? "Enviando…" : "Sí, enviar"}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirming(false)}
                  className="rounded-xl border border-slate-700 px-4 py-2 text-slate-200 hover:bg-slate-800"
                >
                  Cancelar
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setConfirming(true)}
                disabled={!canSend}
                className="inline-flex items-center gap-2 rounded-xl bg-primary-600 px-4 py-2 font-semibold text-white hover:bg-primary-500 disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
                Enviar
              </button>
              <button
                type="button"
                onClick={() => testM.mutate()}
                disabled={!subject.trim() || !body.trim() || testM.isPending}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-700 px-4 py-2 text-slate-200 hover:bg-slate-800 disabled:opacity-50"
              >
                <Mail className="h-4 w-4" />
                {testM.isPending ? "Enviando prueba…" : "Enviarme una prueba"}
              </button>
            </div>
          )}
        </section>

        {/* ------------------------------------------------------------------ historial */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 min-w-0">
          <h2 className="text-lg font-semibold text-white">Enviados</h2>
          {historyQ.isLoading ? (
            <p className="mt-4 text-sm text-slate-400">Cargando…</p>
          ) : (historyQ.data ?? []).length === 0 ? (
            <p className="mt-4 text-sm text-slate-400">Todavía no enviaste correos. Los que envíes van a aparecer acá.</p>
          ) : (
            <ul className="mt-4 divide-y divide-slate-800">
              {(historyQ.data ?? []).map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => setDetailId(c.id)}
                    className="w-full py-3 text-left hover:bg-slate-800/40 rounded-lg px-2 -mx-2 transition"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <span className="min-w-0 truncate font-medium text-white">{c.subject}</span>
                      <span className={`shrink-0 rounded-lg px-2 py-0.5 text-xs font-semibold ${STATUS[c.status].className}`}>
                        {STATUS[c.status].label}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-slate-400">
                      {formatDateTime(c.createdAtUtc)} · {audienceLabel(c)} · {c.sentCount}/{c.recipientsCount} enviados
                      {c.failedCount > 0 ? ` · ${c.failedCount} con error` : ""}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {detailId != null && (
        <CampaignDetail
          id={detailId}
          onClose={() => setDetailId(null)}
          onReuse={(subj, txt) => {
            setSubject(subj);
            setBody(txt);
            setConfirming(false);
            setDetailId(null);
            window.scrollTo({ top: 0, behavior: "smooth" });
            toast.success("Copiado al editor: revisalo y envialo");
          }}
        />
      )}
    </div>
  );
}

function CampaignDetail({ id, onClose, onReuse }: { id: number; onClose: () => void; onReuse: (subject: string, body: string) => void }) {
  const q = useQuery({
    queryKey: ["email-campaign", id],
    queryFn: () => apiClient.getEmailCampaign(id),
    refetchInterval: (query) => (query.state.data?.status === "sending" ? 3000 : false),
  });
  const c = q.data;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-lg max-h-[85vh] overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-xl font-bold text-white">{c?.subject ?? "Correo"}</h2>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white" aria-label="Cerrar">
            <X className="h-5 w-5" />
          </button>
        </div>

        {!c ? (
          <p className="mt-4 text-sm text-slate-400">Cargando…</p>
        ) : (
          <>
            <p className="mt-1 text-xs text-slate-400">
              {formatDateTime(c.createdAtUtc)} · {c.sentCount}/{c.recipientsCount} enviados
              {c.failedCount > 0 ? ` · ${c.failedCount} con error` : ""}
            </p>
            <div
              className="mt-4 rounded-xl bg-white p-4"
              style={{ fontFamily: "Arial, Helvetica, sans-serif" }}
              dangerouslySetInnerHTML={{ __html: emailMarkupToHtml(c.body) }}
            />
            <button
              type="button"
              onClick={() => onReuse(c.subject, c.body)}
              className="mt-3 inline-flex items-center gap-2 rounded-xl border border-slate-700 px-3 py-2 text-sm text-slate-200 hover:bg-slate-800"
            >
              <Copy className="h-4 w-4" />
              Reutilizar este comunicado
            </button>
            <ul className="mt-4 divide-y divide-slate-800">
              {c.recipients.map((r) => (
                <li key={r.runnerId} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <div className="min-w-0">
                    <div className="truncate text-white">{r.fullName}</div>
                    <div className="truncate text-xs text-slate-500">{r.error ?? r.email}</div>
                  </div>
                  <span
                    className={`shrink-0 rounded-lg px-2 py-0.5 text-xs font-semibold ${
                      r.status === "sent"
                        ? "bg-emerald-500/15 text-emerald-300"
                        : r.status === "failed"
                          ? "bg-red-500/15 text-red-300"
                          : "bg-slate-800 text-slate-300"
                    }`}
                  >
                    {r.status === "sent" ? "Enviado" : r.status === "failed" ? "Error" : "Pendiente"}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
