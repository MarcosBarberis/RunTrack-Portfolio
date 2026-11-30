import { useState } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { useQueryClient } from "@tanstack/react-query";
import { apiClient, setSession, clearSession, startRunnerSession, type LoginResponse } from "../services/api";
import AuthCard, { Field, inputClass, linkButtonClass, primaryButtonClass } from "../components/AuthCard";
import PasswordInput from "../components/account/PasswordInput";
import QuickSignIn from "../components/QuickSignIn";
import { OrDivider } from "../components/GoogleSignInButton";

export default function CoachLogin() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const nav = useNavigate();
  const qc = useQueryClient();

  async function finish(res: LoginResponse) {
    if (!res.token) throw new Error("El servidor no emitió un token.");
    qc.removeQueries({ queryKey: ["account-me"], exact: false });
    if (res.role === "Runner") {
      // Un runner usó el ingreso del coach con Google: lo llevamos a su plan.
      await startRunnerSession(res.token);
      nav("/runner/plan", { replace: true });
      return;
    }
    setSession(res.token, "coach");
    toast.success("Bienvenido coach");
    nav("/coach", { replace: true });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;

    const u = username.trim();
    if (!u) return setErrorMsg("Ingresá tu usuario o correo");
    if (!password) return setErrorMsg("Ingresá tu contraseña");

    setErrorMsg(null);
    setLoading(true);
    try {
      clearSession();
      await finish(await apiClient.coachLogin(u, password));
    } catch {
      clearSession();
      setErrorMsg("Usuario o contraseña incorrectos");
      toast.error("Usuario o contraseña incorrectos");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthCard
      title="Coach"
      subtitle="Ingresá con Google o con tu usuario y contraseña"
      footer={
        <button onClick={() => nav("/login", { replace: true })} className={linkButtonClass} type="button">
          ← Volver
        </button>
      }
    >
      <QuickSignIn variant="coach" />
      <OrDivider />

      <form onSubmit={submit} className="space-y-3">
        <Field label="Usuario o correo">
          <input
            id="coach-username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Usuario o correo"
            autoComplete="username"
            autoCapitalize="none"
            className={inputClass}
          />
        </Field>
        <Field label="Contraseña">
          <PasswordInput
            id="coach-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            autoComplete="current-password"
            className={inputClass}
          />
        </Field>

        {errorMsg && <div className="text-red-300 text-sm">{errorMsg}</div>}

        <button type="submit" disabled={loading} className={primaryButtonClass}>
          {loading ? "Validando…" : "Entrar"}
        </button>
        <div className="text-center">
          <button type="button" onClick={() => nav("/recuperar-contrasena")} className={linkButtonClass}>
            Olvidé mi contraseña
          </button>
        </div>
      </form>
    </AuthCard>
  );
}
