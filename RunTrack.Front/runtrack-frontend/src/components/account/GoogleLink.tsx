import { useState } from "react";
import toast from "react-hot-toast";
import { apiClient, apiErrorInfo, type AccountInfo } from "../../services/api";
import GoogleSignInButton, { isGoogleConfigured } from "../GoogleSignInButton";

/**
 * Cuenta de Google vinculada. El runner no puede quedarse sin Google (es su forma de entrar):
 * solo puede cambiarla por otra. El coach puede desvincularla si tiene contraseña.
 */
export default function GoogleLink({ account, onSaved }: { account: AccountInfo; onSaved: (a: AccountInfo) => void }) {
  const [loading, setLoading] = useState(false);
  const [changing, setChanging] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const isRunner = account.role === "Runner";

  if (!isGoogleConfigured || !account.googleEnabled) {
    return <p className="text-sm text-slate-500">El ingreso con Google todavía no está habilitado.</p>;
  }

  async function link(credential: string) {
    setErrorMsg(null);
    setLoading(true);
    try {
      onSaved(await apiClient.linkGoogle(credential));
      setChanging(false);
      toast.success(account.googleLinked ? "Cuenta de Google cambiada" : "Cuenta de Google vinculada");
    } catch (err) {
      setErrorMsg(apiErrorInfo(err).message);
    } finally {
      setLoading(false);
    }
  }

  async function unlink() {
    setErrorMsg(null);
    setLoading(true);
    try {
      onSaved(await apiClient.unlinkGoogle());
      toast.success("Cuenta de Google desvinculada");
    } catch (err) {
      setErrorMsg(apiErrorInfo(err).message);
    } finally {
      setLoading(false);
    }
  }

  const secondary =
    "shrink-0 rounded-xl border border-slate-700 px-3 py-2 text-sm text-slate-300 hover:bg-slate-800 disabled:opacity-60";

  return (
    <div className="space-y-3">
      {account.googleLinked ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm text-slate-300">✅ Vinculada. Entrás con el botón de Google.</span>
          <div className="flex gap-2">
            <button type="button" onClick={() => setChanging((v) => !v)} disabled={loading} className={secondary}>
              {changing ? "Cancelar" : "Cambiar de cuenta"}
            </button>
            {!isRunner && (
              <button type="button" onClick={unlink} disabled={loading} className={secondary}>
                Desvincular
              </button>
            )}
          </div>
        </div>
      ) : null}
      {(!account.googleLinked || changing) && (
        <>
          {changing && <p className="text-xs text-slate-400">Elegí la nueva cuenta. La anterior deja de servir para entrar.</p>}
          <GoogleSignInButton onCredential={link} text="continue_with" disabled={loading} />
        </>
      )}
      {errorMsg && <div className="text-red-300 text-sm">{errorMsg}</div>}
    </div>
  );
}
