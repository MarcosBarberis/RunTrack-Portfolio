import { useState } from "react";
import toast from "react-hot-toast";
import { apiClient, apiErrorInfo, type AccountInfo } from "../../services/api";
import { Field, inputClass, linkButtonClass, primaryButtonClass } from "../AuthCard";

/** Carga o cambia el correo: envía un código y lo confirma. */
export default function EmailForm({
  account,
  onSaved,
  submitLabel = "Enviar código",
}: {
  account: AccountInfo;
  onSaved: (a: AccountInfo) => void;
  submitLabel?: string;
}) {
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim()) return setErrorMsg("Ingresá tu correo");
    setErrorMsg(null);
    setLoading(true);
    try {
      const res = await apiClient.startEmailVerification(email.trim());
      setSentTo(res.sentTo);
      setCode("");
    } catch (err) {
      setErrorMsg(apiErrorInfo(err).message);
    } finally {
      setLoading(false);
    }
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    if (!sentTo) return;
    if (code.length !== 6) return setErrorMsg("El código tiene 6 números");
    setErrorMsg(null);
    setLoading(true);
    try {
      const updated = await apiClient.verifyEmail(sentTo, code);
      toast.success("Correo confirmado");
      setSentTo(null);
      setEmail("");
      onSaved(updated);
    } catch (err) {
      setErrorMsg(apiErrorInfo(err).message);
    } finally {
      setLoading(false);
    }
  }

  if (sentTo) {
    return (
      <form onSubmit={verify} className="space-y-3">
        <p className="text-sm text-slate-300">
          Te enviamos un código a <span className="font-semibold text-white">{sentTo}</span>. Revisá también la carpeta de spam.
        </p>
        <Field label="Código">
          <input
            id="email-code"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            placeholder="123456"
            inputMode="numeric"
            autoComplete="one-time-code"
            className={`${inputClass} tracking-[0.4em] text-center text-lg`}
          />
        </Field>
        {errorMsg && <div className="text-red-300 text-sm">{errorMsg}</div>}
        <button type="submit" disabled={loading} className={primaryButtonClass}>
          {loading ? "Confirmando…" : "Confirmar correo"}
        </button>
        <div className="text-center">
          <button type="button" onClick={() => setSentTo(null)} className={linkButtonClass}>
            Usar otro correo o pedir otro código
          </button>
        </div>
      </form>
    );
  }

  return (
    <form onSubmit={send} className="space-y-3">
      <Field label={account.emailVerified ? "Nuevo correo" : "Correo"}>
        <input
          id="email-address"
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
        {loading ? "Enviando…" : submitLabel}
      </button>
    </form>
  );
}
