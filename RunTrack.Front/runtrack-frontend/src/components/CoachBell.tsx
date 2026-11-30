import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, Check } from "lucide-react";
import { apiClient, type CoachNotification } from "../services/api";

const QUERY_KEY = ["coach-notifications"];

function timeAgo(iso: string): string {
  const diff = Math.max(0, Date.now() - new Date(iso.endsWith("Z") ? iso : `${iso}Z`).getTime());
  const min = Math.round(diff / 60000);
  if (min < 1) return "recién";
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.round(h / 24);
  return d === 1 ? "ayer" : `hace ${d} días`;
}

/** Campanita del coach: mensajes nuevos que dejan los runners al cargar un entrenamiento. */
export default function CoachBell() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement | null>(null);

  const q = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => apiClient.getCoachNotifications(),
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    retry: false,
  });

  const readOne = useMutation({
    mutationFn: (id: number) => apiClient.markCoachNotificationRead(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: QUERY_KEY }),
  });
  const readAll = useMutation({
    mutationFn: () => apiClient.markAllCoachNotificationsRead(),
    onSuccess: () => qc.invalidateQueries({ queryKey: QUERY_KEY }),
  });

  // Cerrar al tocar afuera
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const unread = q.data?.unread ?? 0;
  const items: CoachNotification[] = q.data?.items ?? [];

  return (
    <div className="relative" ref={panelRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={unread ? `Notificaciones: ${unread} sin leer` : "Notificaciones"}
        className="relative rounded-xl p-2 text-slate-300 hover:bg-slate-800 hover:text-white"
      >
        <Bell className="h-6 w-6" />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1 text-[11px] font-bold text-white">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-x-3 top-20 z-50 sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-96">
          <div className="overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
              <div className="font-semibold text-white">Mensajes de los runners</div>
              {unread > 0 && (
                <button
                  type="button"
                  onClick={() => readAll.mutate()}
                  disabled={readAll.isPending}
                  className="text-xs font-semibold text-primary-400 hover:text-primary-300 disabled:opacity-50"
                >
                  Marcar todas como leídas
                </button>
              )}
            </div>
            <div className="max-h-[70vh] overflow-y-auto">
              {q.isError ? (
                <div className="px-4 py-6 text-sm text-red-300">No se pudieron cargar las notificaciones.</div>
              ) : items.length === 0 ? (
                <div className="px-4 py-8 text-center text-sm text-slate-400">No hay mensajes nuevos.</div>
              ) : (
                items.map((n) => (
                  <div key={n.id} className="border-b border-slate-800/80 px-4 py-3 last:border-0">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-white">{n.runnerName}</div>
                        <div className="text-xs text-slate-400">
                          {n.title} · {timeAgo(n.createdAtUtc)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => readOne.mutate(n.id)}
                        title="Marcar como leída"
                        aria-label="Marcar como leída"
                        className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                      >
                        <Check className="h-4 w-4" />
                      </button>
                    </div>
                    {n.hadPain && (
                      <span className="mt-2 inline-block rounded-md bg-rose-900/70 px-2 py-0.5 text-[11px] font-bold uppercase text-rose-200">
                        Marcó dolor
                      </span>
                    )}
                    <p className="mt-2 whitespace-pre-line text-sm text-slate-200">{n.message}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
