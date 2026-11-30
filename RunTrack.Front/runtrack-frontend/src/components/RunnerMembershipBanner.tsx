import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiClient, getRunnerUsername, MyMembershipStatusDto } from "../services/api";
import { getEmacStatus, formatDateAR } from "../utils/helpers";
import { todayISO } from "../utils/runnerDates";

/** "vence hoy" / "vence mañana (27/05)" / "vence en 3 días (27/05)" */
function dueSoonText(daysToDue: number | null | undefined, dueDate: string | null) {
  const date = dueDate ? formatDateAR(dueDate).slice(0, 5) : "";
  if (daysToDue == null) return "está por vencer";
  if (daysToDue <= 0) return "vence hoy";
  if (daysToDue === 1) return `vence mañana (${date})`;
  return `vence en ${daysToDue} días (${date})`;
}

function isDueSoon(s: MyMembershipStatusDto) {
  return s.feeStatus === 1 || s.feeStatus === "DueSoon";
}

function feeLabel(s: MyMembershipStatusDto) {
  const feeStatus = s.feeStatus;
  const n = typeof feeStatus === "number" ? feeStatus : null;

  if (n === 0 || feeStatus === "UpToDate") return { tone: "ok", text: "✅ Estás al día con la cuota." };
  if (n === 1 || feeStatus === "DueSoon") return { tone: "warn", text: `⚠️ Tu cuota ${dueSoonText(s.daysToDue, s.dueDate)}.` };
  if (n === 2 || feeStatus === "Overdue") return { tone: "bad", text: "🔴 Tu cuota está vencida." };
  return { tone: "warn", text: "🟡 Aún no registrás un pago." };
}

const WARNING_KEY = "runtrack_fee_warning_shown";

/** Ventana de aviso de vencimiento, una vez por día mientras la cuota esté por vencer. */
function DueSoonModal({ s }: { s: MyMembershipStatusDto }) {
  const [open, setOpen] = useState(false);
  const today = todayISO();

  useEffect(() => {
    if (!isDueSoon(s) || !s.planVisible) return;
    try {
      if (localStorage.getItem(WARNING_KEY) === today) return;
      localStorage.setItem(WARNING_KEY, today);
    } catch {
      /* sin almacenamiento: se muestra igual */
    }
    setOpen(true);
  }, [s, today]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-sm rounded-2xl border border-amber-600/50 bg-slate-900 p-6 shadow-xl">
        <div className="text-3xl">⚠️</div>
        <h2 className="mt-2 text-xl font-bold text-white">Tu cuota {dueSoonText(s.daysToDue, s.dueDate)}</h2>
        <p className="mt-2 text-sm text-slate-300">
          Aboná antes del vencimiento para seguir viendo tu plan.
          {s.hardBlockDate && (
            <>
              {" "}
              Desde el <span className="font-semibold text-white">{formatDateAR(s.hardBlockDate)}</span> el plan queda bloqueado
              hasta que el coach registre el pago.
            </>
          )}
        </p>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="mt-5 w-full rounded-xl bg-amber-500 px-4 py-2.5 font-semibold text-slate-950 hover:bg-amber-400"
        >
          Entendido
        </button>
      </div>
    </div>
  );
}

export default function RunnerMembershipBanner() {
  const dni = getRunnerUsername();

  const q = useQuery({
    queryKey: ["membership", "my-status", dni],
    queryFn: () => apiClient.getMyMembershipStatus(),
    enabled: !!dni,
    retry: false,
  });

  if (!dni) return null;

  // Mostramos un mini placeholder mientras carga (así "aparece algo")
  if (q.isLoading) {
    return (
      <div className="rounded-2xl border border-slate-700 bg-slate-900/40 px-4 py-3 mb-4 text-sm text-slate-300">
        Verificando estado de membresía...
      </div>
    );
  }

  if (q.isError || !q.data) {
    return (
      <div className="rounded-2xl border border-rose-700/40 bg-rose-900/20 px-4 py-3 mb-4 text-sm text-rose-200">
        No se pudo cargar tu estado de membresía.
      </div>
    );
  }

  const s = q.data;
  const fee = feeLabel(s);

  const emac = getEmacStatus(undefined, s.emacValidUntil);
  const emacDate = s.emacValidUntil ? formatDateAR(s.emacValidUntil) : undefined;

  const base = "rounded-2xl border px-4 py-3 mb-4 text-sm flex flex-col gap-1";
  const toneClass =
    fee.tone === "ok"
      ? "border-emerald-700/50 bg-emerald-900/20 text-emerald-100"
      : fee.tone === "warn"
      ? "border-amber-700/50 bg-amber-900/20 text-amber-100"
      : "border-rose-700/50 bg-rose-900/20 text-rose-100";

  const showEmacWarning = emac.status === "near-expiry" || emac.status === "expired";
  const emacMessage =
    emac.status === "near-expiry"
      ? `Tu EMMAC vence el ${emacDate}${
          emac.daysRemaining != null ? ` (en ${emac.daysRemaining} días)` : ""
        }. Renovalo antes de tu cumpleaños para evitar inconvenientes.`
      : emac.status === "expired"
      ? `Tu EMMAC está vencido desde el ${emacDate}. Regularizalo para evitar bloqueos.`
      : null;

  return (
    <div className={`${base} ${toneClass}`}>
      <DueSoonModal s={s} />

      <div className="font-semibold">{fee.text}</div>

      {s.dueDate && (
        <div className="opacity-90">
          Vence el <span className="font-semibold">{formatDateAR(s.dueDate)}</span>
          {s.hardBlockDate && s.planVisible && (
            <>
              {" "}
              · Bloqueo desde <span className="font-semibold">{formatDateAR(s.hardBlockDate)}</span>
            </>
          )}
        </div>
      )}

      {isDueSoon(s) && s.planVisible && (
        <div className="opacity-90">Aboná antes del vencimiento para no perder el acceso a tu plan.</div>
      )}

      {showEmacWarning && emacMessage && (
        <div
          className={`mt-2 rounded-xl px-4 py-3 text-sm font-semibold ${
            emac.status === "expired"
              ? "bg-rose-900/30 text-rose-200 border border-rose-500/40"
              : "bg-amber-900/30 text-amber-100 border border-amber-500/40"
          }`}
        >
          {emacMessage}
        </div>
      )}

      {!s.planVisible && (
        <div className="mt-2 font-semibold">
          Tu acceso al plan está bloqueado. Contactá al coach para regularizar.
        </div>
      )}
    </div>
  );
}
