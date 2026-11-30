import { useState } from "react";
import { createPortal } from "react-dom";
import { Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import { apiErrorInfo } from "../services/api";

type Props = {
  /** "el corredor", "el entrenamiento", "la categoría" */
  what: string;
  /** Nombre que el coach tiene que escribir para confirmar. */
  name: string;
  onDelete: () => Promise<unknown>;
  onDeleted?: () => void | Promise<void>;
  /** En tablas anchas: solo el ícono hasta pantallas muy grandes. */
  compact?: boolean;
};

const normalize = (s: string) => s.trim().replace(/\s+/g, " ").toLocaleLowerCase("es-AR");

/**
 * Botón "Eliminar" con confirmación: hay que escribir el nombre. Si la API no lo permite
 * (tiene historial), muestra el motivo sin borrar nada.
 */
export default function DeleteButton({ what, name, onDelete, onDeleted, compact }: Props) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const matches = normalize(typed) === normalize(name);

  function close() {
    setOpen(false);
    setTyped("");
    setError(null);
  }

  async function confirm() {
    if (!matches || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onDelete();
      toast.success(`Se eliminó ${what} "${name}"`);
      close();
      await onDeleted?.();
    } catch (e) {
      setError(apiErrorInfo(e).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Eliminar definitivamente"
        aria-label="Eliminar"
        className="inline-flex items-center gap-2 rounded-xl border border-red-800/60 px-2.5 py-2 text-red-300 hover:bg-red-900/30"
      >
        <Trash2 className="h-4 w-4" />
        <span className={compact ? "hidden 2xl:inline" : undefined}>Eliminar</span>
      </button>

      {open && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center whitespace-normal bg-black/60 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-2xl border border-red-800/60 bg-slate-900 p-6 text-left shadow-xl">
            <h2 className="text-xl font-bold text-white">Eliminar {what}</h2>
            <p className="mt-2 text-sm text-slate-300">
              Se va a borrar <span className="font-semibold text-white">"{name}"</span> de forma definitiva. Esto no se puede deshacer.
              Si tiene historial, el sistema no lo va a permitir y te va a sugerir desactivarlo.
            </p>
            <label className="mt-4 block text-sm text-slate-300" htmlFor="delete-confirm">
              Para confirmar, escribí el nombre:
            </label>
            <input
              id="delete-confirm"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && confirm()}
              autoFocus
              autoComplete="off"
              placeholder={name}
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-red-500/40"
            />
            {error && <div className="mt-3 rounded-xl border border-amber-700/60 bg-amber-950/40 p-3 text-sm text-amber-200">{error}</div>}
            <div className="mt-5 flex justify-end gap-3">
              <button type="button" onClick={close} className="rounded-xl border border-slate-700 px-4 py-2 text-slate-200 hover:bg-slate-800">
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirm}
                disabled={!matches || busy}
                className="rounded-xl bg-red-600 px-4 py-2 font-semibold text-white hover:bg-red-500 disabled:opacity-40"
              >
                {busy ? "Eliminando…" : "Eliminar definitivamente"}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
