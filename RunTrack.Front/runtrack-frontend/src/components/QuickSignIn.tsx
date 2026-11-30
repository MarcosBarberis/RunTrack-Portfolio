import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiClient, apiErrorInfo, clearSession, warmUpApi } from "../services/api";
import GoogleSignInButton, { isGoogleConfigured } from "./GoogleSignInButton";
import { InAppBrowserWarning, SlowServerHint } from "./LoginNotices";
import { useFinishLogin } from "../utils/useFinishLogin";
import { savePendingGoogle, useSlowHint } from "../utils/loginHelpers";

const INACTIVE = "Runner fuera de actividad, contactarse con su profesor para más info.";

/**
 * Ingreso con Google. Cada cuenta va a su pantalla según su rol, aunque haya entrado por el otro perfil.
 * Si es un runner cuyo Google todavía no está vinculado, lo lleva a ingresar su DNI y lo vincula ahí mismo.
 */
export default function QuickSignIn({ variant }: { variant: "runner" | "coach" }) {
  const nav = useNavigate();
  const finish = useFinishLogin();
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const slow = useSlowHint(loading);

  useEffect(() => warmUpApi(), []);

  async function onGoogle(credential: string) {
    setErrorMsg(null);
    setLoading(true);
    try {
      clearSession();
      await finish(await apiClient.googleLogin(credential));
    } catch (err) {
      clearSession();
      const info = apiErrorInfo(err);
      if (info.code === "GOOGLE_NOT_LINKED" && variant === "runner") {
        savePendingGoogle(credential);
        nav("/vincular");
        return;
      }
      if (info.code === "GOOGLE_NOT_LINKED") {
        setErrorMsg("Esta cuenta de Google no está vinculada a tu usuario de coach. Entrá con tu usuario y contraseña y vinculala desde Mi cuenta.");
      } else if (info.status === null || (info.status >= 500 && !info.code)) {
        setErrorMsg("No pudimos comunicarnos con el servidor. Revisá tu conexión y probá de nuevo.");
      } else {
        setErrorMsg(info.status === 403 && !info.code ? INACTIVE : info.message);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <InAppBrowserWarning />
      <GoogleSignInButton onCredential={onGoogle} text="signin_with" disabled={loading} demoAs={variant} />
      {!isGoogleConfigured && <p className="text-center text-sm text-slate-500">El ingreso con Google no está disponible en este momento.</p>}
      {loading && <p className="text-center text-sm text-slate-400">Ingresando…</p>}
      <SlowServerHint show={slow} />
      {errorMsg && (
        <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">
          {errorMsg}
        </div>
      )}
    </>
  );
}
