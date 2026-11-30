import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { apiClient, apiErrorInfo, type RunnerAccountRow } from "../services/api";

type Tab = "pending" | "linked";

/** Para el coach: quiénes ya vincularon Google (la única forma de entrar) y quiénes faltan. */
export default function AccountsSummaryCard() {
  const qc = useQueryClient();
  const [open, setOpen] = useState<Tab | null>(null);
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const q = useQuery({ queryKey: ["accounts-summary"], queryFn: () => apiClient.getAccountsSummary(), retry: false });

  if (!q.data) return null;
  const s = q.data;
  const pct = s.total ? Math.round((s.withGoogle / s.total) * 100) : 0;
  const pending = s.runners.filter((r) => !r.googleLinked);
  const linked = s.runners.filter((r) => r.googleLinked);
  const rows: RunnerAccountRow[] = open === "pending" ? pending : open === "linked" ? linked : [];

  async function reset(r: RunnerAccountRow) {
    setBusy(true);
    try {
      await apiClient.resetRunnerGoogle(r.id);
      toast.success(`${r.fullName}: Google desvinculado. Vuelve a entrar con su DNI para vincular otro.`);
      setConfirmId(null);
      await qc.invalidateQueries({ queryKey: ["accounts-summary"] });
    } catch (err) {
      toast.error(apiErrorInfo(err).message);
    } finally {
      setBusy(false);
    }
  }

  const tabButton = (tab: Tab, label: string) => (
    <button
      type="button"
      onClick={() => {
        setOpen((v) => (v === tab ? null : tab));
        setConfirmId(null);
      }}
      aria-pressed={open === tab}
      className={`rounded-xl border px-3 py-2 text-sm transition ${
        open === tab ? "border-primary-500 bg-primary-900/40 text-primary-100" : "border-slate-700 text-slate-200 hover:bg-slate-800"
      }`}
    >
      {label}
    </button>
  );

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-sm text-slate-400">Cuentas de runners</div>
          <div className="mt-1 text-2xl font-semibold text-white">
            {s.withGoogle} <span className="text-base font-normal text-slate-400">de {s.total} con Google</span>
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Los que faltan entran una vez con su DNI para vincularlo
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {pending.length > 0 && tabButton("pending", `Faltan ${pending.length}`)}
          {linked.length > 0 && tabButton("linked", `Con Google ${linked.length}`)}
        </div>
      </div>

      <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-slate-800" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full rounded-full bg-primary-500" style={{ width: `${pct}%` }} />
      </div>

      {open && (
        <ul className="mt-4 max-h-96 divide-y divide-slate-800 overflow-y-auto">
          {rows.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-3 py-2 text-sm">
              <div className="min-w-0">
                <div className="truncate font-medium text-white">{r.fullName}</div>
                <div className="truncate text-xs text-slate-500">
                  {r.categoryName}
                  {r.googleLinked && r.email ? ` · ${r.email}` : ""}
                </div>
              </div>
              {!r.googleLinked ? (
                <span className="shrink-0 rounded-lg bg-slate-800 px-2 py-1 text-xs font-semibold text-slate-300">Sin Google</span>
              ) : confirmId === r.id ? (
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => reset(r)}
                    className="rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-60"
                  >
                    Sí, desvincular
                  </button>
                  <button type="button" onClick={() => setConfirmId(null)} className="rounded-lg px-2 py-1.5 text-xs text-slate-400 hover:text-slate-200">
                    No
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmId(r.id)}
                  title="Si perdió su cuenta de Google o vinculó una equivocada"
                  className="shrink-0 rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
                >
                  Desvincular Google
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
