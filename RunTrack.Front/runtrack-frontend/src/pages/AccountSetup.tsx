import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { apiClient, apiErrorInfo, clearSession, startRunnerSession } from "../services/api";
import AuthCard, { linkButtonClass, primaryButtonClass } from "../components/AuthCard";
import GoogleSignInButton, { isGoogleConfigured } from "../components/GoogleSignInButton";
import Loading from "../components/Loading";
import { InAppBrowserWarning, SlowServerHint } from "../components/LoginNotices";
import { useSlowHint } from "../utils/loginHelpers";

/**
 * Después de entrar con el DNI: vincular Google (obligatorio).
 */
export default function AccountSetup() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["account-me"], queryFn: () => apiClient.getAccount(), retry: false });
  const [loading, setLoading] = useState(false);
  const slow = useSlowHint(loading);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const goToPlan = () => nav("/runner/plan", { replace: true });

  function leave() {
    clearSession();
    qc.clear();
    nav("/runner/login", { replace: true });
  }

  async function link(credential: string) {
    setErrorMsg(null);
    setLoading(true);
    try {
      const res = await apiClient.linkGoogle(credential);
      if (res.token) await startRunnerSession(res.token);
      qc.setQueryData(["account-me"], { ...res, token: null });
      qc.removeQueries({ queryKey: ["runner-me"], exact: false });
      toast.success("¡Google vinculado!");
      goToPlan();
    } catch (err) {
      const info = apiErrorInfo(err);
      setErrorMsg(
        info.status === 401
          ? "Pasó mucho tiempo desde que ingresaste tu DNI. Tocá \"Salir\" y volvé a ingresarlo."
          : info.status === null
            ? "No pudimos comunicarnos con el servidor. Revisá tu conexión y probá de nuevo."
            : info.message
      );
    } finally {
      setLoading(false);
    }
  }

  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) {
    return (
      <AuthCard title="Tu cuenta" subtitle="No pudimos cargar tu cuenta.">
        <button className={primaryButtonClass} type="button" onClick={() => q.refetch()}>
          Reintentar
        </button>
        <button className={linkButtonClass + " w-full"} type="button" onClick={leave}>
          Volver al inicio de sesión
        </button>
      </AuthCard>
    );
  }

  const a = q.data;

  if (!a.mustLinkGoogle) {
    return (
      <AuthCard title="¡Cuenta lista!" subtitle="Ya entrás con Google.">
        <button type="button" className={primaryButtonClass} onClick={goToPlan}>
          Ir a mi plan
        </button>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Vinculá tu Google"
      subtitle={<>Hola {a.name.split(" ")[0]}. Desde ahora se entra a la app solo con Google: elegí la cuenta que vas a usar.</>}
      footer={
        <>
          <button type="button" className={linkButtonClass} onClick={leave}>
            Salir
          </button>
          <a href={`${import.meta.env.BASE_URL}privacidad`} target="_blank" rel="noreferrer" className="block text-xs text-slate-500 hover:text-slate-300">
            Cómo usamos tus datos
          </a>
        </>
      }
    >
      <ol className="grid grid-cols-2 gap-2 text-xs">
        <li className="rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2 text-slate-400">
          <span className="font-bold">1.</span> Tu DNI ✓
        </li>
        <li className="rounded-xl border border-primary-500/40 bg-primary-500/10 px-3 py-2 text-primary-100">
          <span className="font-bold">2.</span> Vincular Google
        </li>
      </ol>

      {isGoogleConfigured && a.googleEnabled ? (
        <>
          <InAppBrowserWarning />
          <GoogleSignInButton onCredential={link} text="continue_with" disabled={loading} />
          {loading && <p className="text-center text-sm text-slate-400">Vinculando…</p>}
          <SlowServerHint show={slow} />
        </>
      ) : (
        <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-100">
          El ingreso con Google no está disponible en este momento. Probá más tarde.
        </p>
      )}
      {errorMsg && <div className="text-sm text-red-300">{errorMsg}</div>}

      <p className="text-xs text-slate-500">
        ¿No tenés cuenta de Google? Podés crear una gratis con tu correo de siempre (no hace falta que sea Gmail) desde{" "}
        <a className="underline hover:text-slate-300" href="https://accounts.google.com/signup" target="_blank" rel="noreferrer">
          accounts.google.com
        </a>
        .
      </p>
    </AuthCard>
  );
}
