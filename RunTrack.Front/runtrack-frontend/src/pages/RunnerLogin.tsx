import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { apiClient, apiErrorInfo, clearSession, startRunnerSession, warmUpApi } from "../services/api";
import { SlowServerHint } from "../components/LoginNotices";
import { peekPendingGoogleEmail, takePendingGoogle, useSlowHint } from "../utils/loginHelpers";
import AuthCard, { Field, inputClass, linkButtonClass, primaryButtonClass } from "../components/AuthCard";
import PasswordInput from "../components/account/PasswordInput";
import { useFinishLogin } from "../utils/useFinishLogin";

const INACTIVE = "Runner fuera de actividad, contactarse con su profesor para más info.";

/**
 * Primera vez: el runner que todavía no vinculó Google entra con su DNI (y su contraseña,
 * si había creado una) solo para vincularlo. Después entra siempre con Google.
 */
export default function RunnerLogin() {
  const nav = useNavigate();
  const finish = useFinishLogin();
  const [dni, setDni] = useState("");
  const [password, setPassword] = useState("");
  const [needsPassword, setNeedsPassword] = useState(false);
  const [alreadyLinked, setAlreadyLinked] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const qc = useQueryClient();
  const slow = useSlowHint(loading);
  // Cuenta de Google que eligió en "Iniciar sesión con Google" y todavía no estaba vinculada.
  const [pendingEmail] = useState(() => peekPendingGoogleEmail());

  useEffect(() => warmUpApi(), []);

  /** Si ya había elegido su Google, lo vincula directo y lo lleva a su plan. */
  async function linkPendingGoogle(token: string, dniValue: string): Promise<boolean> {
    const credential = takePendingGoogle();
    if (!credential) return false;
    await startRunnerSession(token, dniValue, true);
    try {
      const account = await apiClient.linkGoogle(credential);
      if (!account.token) return false;
      qc.removeQueries({ queryKey: ["account-me"], exact: false });
      await startRunnerSession(account.token);
      toast.success("¡Google vinculado! Desde ahora entrás con Google.");
      nav("/runner/plan", { replace: true });
      return true;
    } catch (err) {
      // Por ejemplo, esa cuenta de Google ya es de otro runner: sigue en el paso 2 para elegir otra.
      toast.error(apiErrorInfo(err).message, { duration: 8000 });
      return false;
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;

    const cleaned = dni.replace(/\D/g, "");
    if (!cleaned) return setErrorMsg("Ingresá tu DNI");
    if (cleaned.length < 7 || cleaned.length > 9) return setErrorMsg("DNI inválido");
    if (needsPassword && !password) return setErrorMsg("Ingresá tu contraseña");

    setErrorMsg(null);
    setAlreadyLinked(false);
    setLoading(true);
    try {
      clearSession();
      const res = needsPassword ? await apiClient.login(cleaned, password) : await apiClient.runnerLogin(cleaned);
      if (res.linkOnly && res.token && (await linkPendingGoogle(res.token, cleaned))) return;
      await finish(res, cleaned);
    } catch (err) {
      clearSession();
      const info = apiErrorInfo(err);
      if (info.code === "PASSWORD_REQUIRED") {
        setNeedsPassword(true);
        setErrorMsg(info.message);
      } else if (info.code === "GOOGLE_REQUIRED") {
        takePendingGoogle();
        setAlreadyLinked(true);
      } else {
        setErrorMsg(info.status === 403 ? INACTIVE : info.message);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthCard
      title="Primera vez"
      subtitle={
        pendingEmail ? (
          <>
            Tu cuenta de Google <span className="text-slate-200">{pendingEmail}</span> todavía no está vinculada. Ingresá tu
            DNI y la vinculamos. Lo hacés una sola vez.
          </>
        ) : (
          "Ingresá con tu DNI para vincular tu cuenta de Google. Lo hacés una sola vez."
        )
      }
      footer={
        <button onClick={() => nav("/runner/login", { replace: true })} className={linkButtonClass} type="button">
          ← Volver
        </button>
      }
    >
      <ol className="grid grid-cols-2 gap-2 text-xs">
        <li className="rounded-xl border border-primary-500/40 bg-primary-500/10 px-3 py-2 text-primary-100">
          <span className="font-bold">1.</span> Tu DNI
        </li>
        <li className="rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2 text-slate-400">
          <span className="font-bold">2.</span> Vincular Google
        </li>
      </ol>

      {alreadyLinked ? (
        <div className="space-y-3 text-center">
          <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-3 text-sm text-emerald-100">
            Tu DNI ya está vinculado a {pendingEmail ? "otra" : "una"} cuenta de Google. Entrá con el botón de Google usando
            esa cuenta.
          </p>
          <button type="button" className={primaryButtonClass} onClick={() => nav("/runner/login", { replace: true })}>
            Ir a ingresar con Google
          </button>
          <p className="text-xs text-slate-500">¿Perdiste el acceso a esa cuenta de Google? Pedile a tu coach que la desvincule.</p>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-3">
          <Field label="DNI">
            <input
              id="runner-dni"
              value={dni}
              onChange={(e) => {
                setDni(e.target.value.replace(/\D/g, ""));
                setNeedsPassword(false);
              }}
              placeholder="Ej: 40123456"
              inputMode="numeric"
              autoComplete="username"
              className={inputClass}
            />
          </Field>
          {needsPassword && (
            <Field label="Contraseña" hint="La que creaste antes en la app. Solo la usás esta vez.">
              <PasswordInput
                id="runner-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                autoComplete="current-password"
                className={inputClass}
              />
            </Field>
          )}
          {errorMsg && <div className="text-sm text-red-300">{errorMsg}</div>}
          <button type="submit" disabled={loading} className={primaryButtonClass}>
            {loading ? "Validando…" : "Continuar"}
          </button>
          <SlowServerHint show={slow} />
          {needsPassword && (
            <div className="text-center">
              <button type="button" onClick={() => nav("/recuperar-contrasena")} className={linkButtonClass}>
                Olvidé mi contraseña
              </button>
            </div>
          )}
        </form>
      )}
    </AuthCard>
  );
}
