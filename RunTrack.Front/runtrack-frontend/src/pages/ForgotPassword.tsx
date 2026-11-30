import { useState } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { apiClient, apiErrorInfo } from "../services/api";
import AuthCard, { Field, inputClass, linkButtonClass, primaryButtonClass } from "../components/AuthCard";
import PasswordInput from "../components/account/PasswordInput";
import PasswordChecklist from "../components/account/PasswordChecklist";
import { passwordIsValid } from "../utils/passwordRules";

type Step = "email" | "code" | "done";

export default function ForgotPassword() {
  const nav = useNavigate();
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function sendCode(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim()) return setErrorMsg("Ingresá tu correo");
    setErrorMsg(null);
    setLoading(true);
    try {
      await apiClient.forgotPassword(email.trim());
      setStep("code");
    } catch (err) {
      setErrorMsg(apiErrorInfo(err).message);
    } finally {
      setLoading(false);
    }
  }

  async function reset(e: React.FormEvent) {
    e.preventDefault();
    if (code.replace(/\D/g, "").length !== 6) return setErrorMsg("El código tiene 6 números");
    if (!passwordIsValid(password)) return setErrorMsg("La contraseña no cumple los requisitos mínimos");
    if (password !== confirm) return setErrorMsg("Las contraseñas no coinciden");
    setErrorMsg(null);
    setLoading(true);
    try {
      await apiClient.resetPassword(email.trim(), code, password);
      toast.success("Contraseña actualizada");
      setStep("done");
    } catch (err) {
      setErrorMsg(apiErrorInfo(err).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthCard
      title="Recuperar contraseña"
      subtitle={
        step === "email"
          ? "Te enviamos un código al correo de tu cuenta"
          : step === "code"
            ? <>Si <span className="text-slate-200">{email.trim()}</span> tiene una cuenta, te llegó un código. Revisá también la carpeta de spam.</>
            : "Ya podés ingresar con tu nueva contraseña"
      }
      footer={
        <button onClick={() => nav("/login", { replace: true })} className={linkButtonClass} type="button">
          ← Volver al login
        </button>
      }
    >
      {step === "email" && (
        <form onSubmit={sendCode} className="space-y-3">
          <Field label="Correo">
            <input
              id="forgot-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="tucorreo@gmail.com"
              autoComplete="email"
              className={inputClass}
            />
          </Field>
          {errorMsg && <div className="text-red-300 text-sm">{errorMsg}</div>}
          <button type="submit" disabled={loading} className={primaryButtonClass}>
            {loading ? "Enviando…" : "Enviar código"}
          </button>
        </form>
      )}

      {step === "code" && (
        <form onSubmit={reset} className="space-y-3">
          <Field label="Código">
            <input
              id="forgot-code"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="123456"
              inputMode="numeric"
              autoComplete="one-time-code"
              className={`${inputClass} tracking-[0.4em] text-center text-lg`}
            />
          </Field>
          <Field label="Nueva contraseña">
            <PasswordInput
              id="forgot-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              className={inputClass}
            />
          </Field>
          <PasswordChecklist password={password} />
          <Field label="Repetí la contraseña">
            <PasswordInput
              id="forgot-confirm"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              autoComplete="new-password"
              className={inputClass}
            />
          </Field>
          {errorMsg && <div className="text-red-300 text-sm">{errorMsg}</div>}
          <button type="submit" disabled={loading} className={primaryButtonClass}>
            {loading ? "Guardando…" : "Cambiar contraseña"}
          </button>
          <div className="text-center">
            <button type="button" onClick={() => setStep("email")} className={linkButtonClass}>
              Usar otro correo o pedir otro código
            </button>
          </div>
        </form>
      )}

      {step === "done" && (
        <button type="button" onClick={() => nav("/login", { replace: true })} className={primaryButtonClass}>
          Ir a ingresar
        </button>
      )}
    </AuthCard>
  );
}
