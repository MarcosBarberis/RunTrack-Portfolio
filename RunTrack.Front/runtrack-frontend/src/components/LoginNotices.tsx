import { useState } from "react";
import { inAppBrowserName } from "../utils/loginHelpers";

/** Aviso si la página se abrió dentro de Instagram, Facebook, etc. (Google no deja entrar ahí). */
export function InAppBrowserWarning() {
  const app = inAppBrowserName();
  const [copied, setCopied] = useState(false);
  if (!app) return null;

  const isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent);
  async function copy() {
    try {
      await navigator.clipboard.writeText(location.origin + location.pathname);
      setCopied(true);
    } catch {
      /* sin portapapeles */
    }
  }

  return (
    <div role="alert" className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-3 text-sm text-amber-100">
      <p className="font-semibold">Abrí la app en {isIOS ? "Safari" : "Chrome"}</p>
      <p className="mt-1 text-amber-100/90">
        Estás dentro de {app}, y Google no permite iniciar sesión desde ahí (se queda cargando). Tocá los tres puntos (⋯) y
        elegí “Abrir en {isIOS ? "Safari" : "Chrome"}” o “Abrir en el navegador”.
      </p>
      <button
        type="button"
        onClick={copy}
        className="mt-2 rounded-lg border border-amber-400/40 px-3 py-1.5 text-xs font-semibold text-amber-100 hover:bg-amber-500/10"
      >
        {copied ? "¡Link copiado! Pegalo en el navegador" : "Copiar link"}
      </button>
    </div>
  );
}

/** Mientras se espera la respuesta de la API: si tarda, explica por qué. */
export function SlowServerHint({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <p role="status" className="rounded-xl border border-slate-700 bg-slate-950/60 px-3 py-2 text-center text-xs text-slate-300">
      El servidor se está despertando y puede tardar hasta un minuto. No cierres la página.
    </p>
  );
}
