import { useEffect, useRef, useState } from "react";
import { isDemoMode } from "../demo/mockApi";

/** Tipos mínimos de Google Identity Services ("Iniciar sesión con Google"). */
type GoogleCredentialResponse = { credential: string };
type GoogleAccounts = {
  accounts: {
    id: {
      initialize: (options: {
        client_id: string;
        callback: (res: GoogleCredentialResponse) => void;
        ux_mode?: "popup" | "redirect";
        auto_select?: boolean;
      }) => void;
      renderButton: (el: HTMLElement, options: Record<string, unknown>) => void;
    };
  };
};
declare global {
  interface Window {
    google?: GoogleAccounts;
  }
}

const CLIENT_ID: string = import.meta.env.VITE_GOOGLE_CLIENT_ID ?? "";
const SCRIPT_SRC = "https://accounts.google.com/gsi/client";

// En la demo no hay Google real: se muestra un botón que simula el ingreso.
export const isGoogleConfigured = CLIENT_ID.length > 0 || isDemoMode;

let scriptPromise: Promise<void> | null = null;
function loadScript(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const el = document.createElement("script");
      el.src = SCRIPT_SRC;
      el.async = true;
      el.defer = true;
      el.onload = () => resolve();
      el.onerror = () => {
        scriptPromise = null;
        reject(new Error("No se pudo cargar Google"));
      };
      document.head.appendChild(el);
    });
  }
  return scriptPromise;
}

type Props = {
  onCredential: (credential: string) => void;
  text?: "signin_with" | "continue_with" | "signup_with";
  disabled?: boolean;
  /** Solo demo: con qué perfil ficticio entra el botón simulado. */
  demoAs?: "coach" | "runner";
};

/** Botón oficial de Google. No se muestra si falta VITE_GOOGLE_CLIENT_ID. */
export default function GoogleSignInButton({ onCredential, text = "continue_with", disabled, demoAs }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const callbackRef = useRef(onCredential);
  const [failed, setFailed] = useState(false);
  callbackRef.current = onCredential;

  useEffect(() => {
    if (!isGoogleConfigured || isDemoMode) return;
    let cancelled = false;

    loadScript()
      .then(() => {
        if (cancelled || !ref.current || !window.google) return;
        window.google.accounts.id.initialize({
          client_id: CLIENT_ID,
          callback: (res) => callbackRef.current(res.credential),
          ux_mode: "popup",
        });
        window.google.accounts.id.renderButton(ref.current, {
          type: "standard",
          theme: "filled_black",
          size: "large",
          shape: "pill",
          text,
          width: Math.min(ref.current.offsetWidth || 320, 400),
          locale: "es",
        });
      })
      .catch(() => !cancelled && setFailed(true));

    return () => {
      cancelled = true;
    };
  }, [text]);

  if (!isGoogleConfigured) return null;
  if (isDemoMode) {
    const label = text === "signin_with" ? "Iniciar sesión con Google" : "Continuar con Google";
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={() => onCredential(`demo-google-${demoAs ?? "link"}`)}
        className="w-full min-h-[44px] rounded-full bg-slate-950 border border-slate-600 hover:border-slate-400 text-white text-sm font-medium inline-flex items-center justify-center gap-3 transition disabled:opacity-60"
      >
        <svg aria-hidden="true" viewBox="0 0 48 48" className="w-5 h-5">
          <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
          <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
          <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
          <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
        </svg>
        {label} <span className="text-slate-400">(demo)</span>
      </button>
    );
  }
  if (failed) return <p className="text-xs text-slate-500 text-center">No se pudo cargar el botón de Google.</p>;

  return (
    <div
      ref={ref}
      aria-busy={disabled}
      className={`flex justify-center min-h-[44px] w-full ${disabled ? "pointer-events-none opacity-60" : ""}`}
    />
  );
}

/** Separador "o" entre el formulario y el botón de Google. */
export function OrDivider() {
  if (!isGoogleConfigured) return null;
  return (
    <div className="flex items-center gap-3 text-xs text-slate-500">
      <span className="h-px flex-1 bg-slate-800" />
      o
      <span className="h-px flex-1 bg-slate-800" />
    </div>
  );
}
