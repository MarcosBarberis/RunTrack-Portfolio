import type { ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient, type AccountInfo } from "../services/api";
import EmailForm from "../components/account/EmailForm";
import PasswordForm from "../components/account/PasswordForm";
import GoogleLink from "../components/account/GoogleLink";
import Loading from "../components/Loading";
import RunnerHeader from "../components/RunnerHeader";

function Section({ title, description, children }: { title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-white">{title}</h2>
        {description && <p className="mt-1 text-sm text-slate-400">{description}</p>}
      </div>
      {children}
    </section>
  );
}

/** "Mi cuenta": Google, correo y (coach) contraseña. */
export default function AccountSettings({ variant }: { variant: "coach" | "runner" }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["account-me"], queryFn: () => apiClient.getAccount(), retry: false });
  const onSaved = (a: AccountInfo) => qc.setQueryData(["account-me"], a);

  const content = q.isLoading ? (
    <Loading />
  ) : !q.data ? (
    <p className="text-red-300">No pudimos cargar tu cuenta. Probá recargar la página.</p>
  ) : (
    <div className="space-y-5">
      <Section title="Google" description="Tu forma de entrar a la app.">
        <GoogleLink account={q.data} onSaved={onSaved} />
      </Section>

      <Section
        title="Correo"
        description={
          q.data.emailVerified ? (
            <>
              Confirmado: <span className="text-slate-200">{q.data.email}</span>
              {variant === "runner" ? ". Ahí te llegan los avisos del grupo." : ""}
            </>
          ) : variant === "runner" ? (
            "Cargá un correo para recibir los avisos del grupo."
          ) : (
            "Cargá un correo para recuperar tu contraseña de emergencia."
          )
        }
      >
        <EmailForm account={q.data} onSaved={onSaved} submitLabel={q.data.emailVerified ? "Cambiar correo" : "Enviar código"} />
      </Section>

      {variant === "coach" && (
        <Section
          title="Contraseña de emergencia"
          description={
            q.data.hasPassword
              ? "Para entrar con \"Ingresar como Coach\" usando tu usuario o correo. Podés cambiarla cuando quieras."
              : "Creá una contraseña para entrar también con tu usuario o correo."
          }
        >
          <PasswordForm account={q.data} onSaved={onSaved} />
        </Section>
      )}
    </div>
  );

  if (variant === "coach") {
    return (
      <div className="max-w-xl space-y-6">
        <div>
          <h1 className="text-3xl font-display font-bold bg-gradient-to-r from-primary-400 to-accent-500 bg-clip-text text-transparent">
            Mi cuenta
          </h1>
          <p className="mt-1 text-slate-400">Tu acceso al panel del coach.</p>
        </div>
        {content}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-white">
      <header className="sticky top-0 z-40 bg-slate-950/90 backdrop-blur border-b border-slate-800">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <RunnerHeader hideAccount />
        </div>
      </header>
      <main className="mx-auto max-w-xl px-4 pb-24 pt-6 space-y-6">
        <div>
          <h1 className="text-2xl font-semibold text-white">Mi cuenta</h1>
          <p className="mt-1 text-sm text-slate-400">Cómo entrás a la app.</p>
        </div>
        {content}
      </main>
    </div>
  );
}
