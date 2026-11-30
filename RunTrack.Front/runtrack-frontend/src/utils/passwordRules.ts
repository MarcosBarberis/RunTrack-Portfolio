/**
 * Requisitos mínimos de contraseña que se muestran en pantalla.
 * La API valida lo mismo (y además rechaza contraseñas muy comunes o que contengan el DNI o el correo).
 */
export type PasswordCheck = { label: string; ok: boolean };

export function passwordChecks(password: string, minLength = 8): PasswordCheck[] {
  return [
    { label: `Al menos ${minLength} caracteres`, ok: password.length >= minLength },
    { label: "Una letra mayúscula", ok: /\p{Lu}/u.test(password) },
    { label: "Una letra minúscula", ok: /\p{Ll}/u.test(password) },
    { label: "Un número", ok: /\d/.test(password) },
  ];
}

export function passwordIsValid(password: string, minLength = 8): boolean {
  return passwordChecks(password, minLength).every((c) => c.ok) && password.trim() === password;
}
