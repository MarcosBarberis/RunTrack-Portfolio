import { useNavigate } from "react-router-dom";
import AuthCard, { linkButtonClass } from "../components/AuthCard";
import QuickSignIn from "../components/QuickSignIn";

/** Ingreso del runner: Google, o la primera vez con DNI para vincular Google. */
export default function RunnerSignIn() {
  const nav = useNavigate();

  return (
    <AuthCard
      title="Runner"
      subtitle="Ingresá con tu cuenta de Google"
      footer={
        <button onClick={() => nav("/login", { replace: true })} className={linkButtonClass} type="button">
          ← Volver
        </button>
      }
    >
      <QuickSignIn variant="runner" />

      <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4 text-center">
        <p className="text-sm font-semibold text-white">¿Es tu primera vez?</p>
        <p className="mt-1 text-xs text-slate-400">Si todavía no vinculaste tu Google, ingresá con tu DNI una única vez para hacerlo.</p>
        <button
          type="button"
          onClick={() => nav("/vincular")}
          className="mt-3 w-full rounded-xl border border-primary-500/40 px-4 py-2 text-sm font-semibold text-primary-200 transition hover:bg-primary-500/10"
        >
          Todavía no vinculé mi Google
        </button>
      </div>
    </AuthCard>
  );
}
