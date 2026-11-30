// src/pages/RunnerPlan.tsx
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";

import Card from "../components/Card";
import Loading from "../components/Loading";
import RunnerHeader from "../components/RunnerHeader";
import RunnerMembershipBanner from "../components/RunnerMembershipBanner";
import RunnerTermsModal from "../components/RunnerTermsModal";
import RunnerBirthDateModal from "../components/RunnerBirthDateModal";
import RunnerTrainings from "../components/runner/RunnerTrainings";
import StreakCard from "../components/runner/StreakCard";

import { apiClient, getRunnerUsername } from "../services/api";


export default function RunnerPlan() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const dni = getRunnerUsername(); // clave para cache


  // 0) Runner me (para birthDate)
  const meQ = useQuery({
    queryKey: ['runner-me', dni],
    queryFn: () => apiClient.getRunnerMe(),
    retry: false,
    enabled: !!dni,
    refetchOnMount: 'always',
  });

  const setBirthM = useMutation({
    mutationFn: (birthDate: string) => apiClient.setMyBirthDate({ birthDate }),
    onSuccess: async () => {
      toast.success("Fecha guardada ✅");
      if (dni) await qc.invalidateQueries({ queryKey: ['runner-me', dni] });
    },
  });

  const needBirthDate = !!dni && !!meQ.data && !meQ.data.birthDate;

  // 1) Estado de membresía
  const statusQ = useQuery({
    queryKey: ["membership", "my-status", dni],
    queryFn: () => apiClient.getMyMembershipStatus(),
    retry: false,
    enabled: !!dni,
  });

  const mustAcceptTerms = statusQ.data?.termsAccepted === false;

  // ✅ plan habilitado solo si:
  // - hay DNI
  // - no está bloqueado por cuota
  // - y términos aceptados
  // - y ya cargó fecha de nacimiento (si faltaba)
  const planEnabled =
    !!dni &&
    statusQ.data?.planVisible !== false &&
    !mustAcceptTerms &&
    !needBirthDate;

  // Consideramos “boot” mientras carga membresía o runnerMe (para no parpadear UI)
  const isBootLoading = statusQ.isLoading || meQ.isLoading;

  return (
    <div className="min-h-screen bg-slate-950 text-white">
      {/* ✅ Modal obligatorio: si falta fecha de nacimiento */}
      <RunnerBirthDateModal
        open={needBirthDate}
        isSaving={setBirthM.isPending}
        onSave={(birthDate) => setBirthM.mutate(birthDate)}
      />

      {/* ✅ Modal obligatorio: si no aceptó términos */}
      <RunnerTermsModal open={mustAcceptTerms} />


      {/* HEADER */}
      <header className="sticky top-0 z-40 bg-slate-950/90 backdrop-blur border-b border-slate-800">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <RunnerHeader hideBack />
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 pb-24 pt-6 space-y-6">
        <div>
          <h1 className="text-2xl font-semibold text-white">Mi Plan</h1>
          <p className="mt-1 text-sm text-slate-400">Tus entrenamientos según tu categoría</p>
        </div>

        <RunnerMembershipBanner />


        <StreakCard dni={dni} />

        <div className="flex flex-col gap-4">
          {isBootLoading ? (
            <Card gradient>
              <Loading />
            </Card>
          ) : meQ.isError ? (
            <Card>
              <div className="space-y-4 text-slate-200">
                <div className="text-red-300 font-semibold">No se pudo cargar tu perfil.</div>
                <div className="text-slate-400 text-sm">
                  {String((meQ.error as any)?.message ?? "")}
                </div>
                <button
                  onClick={() => nav("/runner/login", { replace: true })}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900/50 px-4 py-3 text-sm font-semibold text-slate-100 hover:bg-slate-900"
                  type="button"
                >
                  Volver a ingresar DNI
                </button>
              </div>
            </Card>
          ) : statusQ.isError ? (
            <Card>
              <div className="space-y-3 text-slate-200">
                <div className="text-red-300 font-semibold">
                  No se pudo verificar tu estado de membresía.
                </div>
                <div className="text-slate-400 text-sm">
                  {String((statusQ.error as any)?.message ?? "")}
                </div>
              </div>
            </Card>
          ) : statusQ.data?.planVisible === false ? (
            <Card>
              <div className="text-slate-200">
                Tu cuota está vencida y el plan quedó bloqueado. Contactá al coach para
                regularizar.
              </div>
            </Card>
          ) : mustAcceptTerms ? (
            <Card>
              <div className="text-slate-200">
                Para continuar, debés aceptar los Términos y Condiciones.
              </div>
            </Card>
          ) : needBirthDate ? (
            <Card>
              <div className="text-slate-200">
                Para continuar, tenés que cargar tu fecha de nacimiento.
              </div>
            </Card>
          ) : (
            planEnabled && <RunnerTrainings dni={dni} />
          )}
        </div>
      </main>
    </div>
  );
}

