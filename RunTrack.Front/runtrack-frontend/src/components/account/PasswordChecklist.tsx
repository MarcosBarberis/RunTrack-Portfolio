import { passwordChecks } from "../../utils/passwordRules";

/** Lista de requisitos que se va tildando mientras se escribe la contraseña. */
export default function PasswordChecklist({ password, minLength = 8 }: { password: string; minLength?: number }) {
  return (
    <ul className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs" aria-live="polite">
      {passwordChecks(password, minLength).map((c) => (
        <li key={c.label} className={c.ok ? "text-emerald-300" : "text-slate-500"}>
          <span aria-hidden="true">{c.ok ? "✓" : "○"}</span> {c.label}
        </li>
      ))}
      <li className="col-span-2 text-slate-500">Que no contenga tu DNI ni tu correo</li>
    </ul>
  );
}
