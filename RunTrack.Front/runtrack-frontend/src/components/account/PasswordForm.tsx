import { useState } from "react";
import toast from "react-hot-toast";
import { apiClient, apiErrorInfo, type AccountInfo } from "../../services/api";
import { Field, inputClass, primaryButtonClass } from "../AuthCard";
import PasswordInput from "./PasswordInput";
import PasswordChecklist from "./PasswordChecklist";
import { passwordIsValid } from "../../utils/passwordRules";

/** Crea o cambia la contraseña. Si ya tiene una, pide la actual. */
export default function PasswordForm({ account, onSaved }: { account: AccountInfo; onSaved: (a: AccountInfo) => void }) {
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const min = account.minPasswordLength;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (account.hasPassword && !current) return setErrorMsg("Ingresá tu contraseña actual");
    if (!passwordIsValid(password, min)) return setErrorMsg("La contraseña no cumple los requisitos mínimos");
    if (password !== confirm) return setErrorMsg("Las contraseñas no coinciden");

    setErrorMsg(null);
    setLoading(true);
    try {
      const updated = await apiClient.setPassword(password, account.hasPassword ? current : undefined);
      toast.success(account.hasPassword ? "Contraseña cambiada" : "Contraseña creada");
      setCurrent("");
      setPassword("");
      setConfirm("");
      onSaved(updated);
    } catch (err) {
      setErrorMsg(apiErrorInfo(err).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      {/* Ayuda a que el celular guarde la contraseña junto al correo */}
      <input type="email" autoComplete="username" value={account.email ?? ""} readOnly hidden />
      {account.hasPassword && (
        <Field label="Contraseña actual">
          <PasswordInput
            id="password-current"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            autoComplete="current-password"
            className={inputClass}
          />
        </Field>
      )}
      <Field label={account.hasPassword ? "Nueva contraseña" : "Contraseña"}>
        <PasswordInput
          id="password-new"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="new-password"
          className={inputClass}
        />
      </Field>
      <PasswordChecklist password={password} minLength={min} />
      <Field label="Repetí la contraseña">
        <PasswordInput
          id="password-confirm"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          autoComplete="new-password"
          className={inputClass}
        />
      </Field>
      {errorMsg && <div className="text-red-300 text-sm">{errorMsg}</div>}
      <button type="submit" disabled={loading} className={primaryButtonClass}>
        {loading ? "Guardando…" : account.hasPassword ? "Cambiar contraseña" : "Crear contraseña"}
      </button>
    </form>
  );
}
